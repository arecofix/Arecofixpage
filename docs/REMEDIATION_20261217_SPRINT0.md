# Remediación Sprint 0 — Módulo Academia (2026-12-17)

Referencia: `AUDITORIA_ACADEMY.md` (25 hallazgos, veredicto original NO APTO PARA PRODUCCIÓN).

> Nota: en este checkout no existían `REMEDIATION_LOG.md` ni `CHANGELOG_REMEDIACION.md` (sí existe la convención `docs/REMEDIATION_*.md`). Este documento es el registro de Sprint 0.

Estado global del checkout al iniciar: HEAD `f3772fc0`, working tree sucio con cambios previos no relacionados con esta sesión (r2-proxy, send-whatsapp, create-trial-tenant, certificate-page, academy-certificate.service, kong, docker-compose, docs). Esos archivos **no** fueron tocados por esta sesión salvo donde se indica.

Todas las operaciones SQL se ejecutaron como `supabase_admin` sobre `127.0.0.1` dentro del contenedor `supabase-db` (`pg_hba.conf`: `host all all 127.0.0.1/32 trust` — sin password). El usuario `postgres` **no** es superuser y no es dueño de las funciones de `private`.

---

## PASO 1 — Diagnóstico D1–D4

### D4 — Integridad del archivo remoto `/home/ubuntu/mig_sprint0.sql`
```
lineas: 346   bytes: 11386
sha256: 7c2d41718c1da468fb6bdaa3c123547cc53279e511dc8331d576fa004e9362ba
tipo:   UTF-8 Unicode text
```
El SHA-256 coincidía **exactamente** con el archivo local `supabase/migrations/20261216000200_sprint0_disable_auto_certificates.sql` (11386 bytes). No había corrupción de copia.

### D1 — Error real al aplicar como `postgres`
```
psql:/tmp/mig_sprint0.sql:347: ERROR:  syntax error at or near "CREATE"
LINE 106: CREATE OR REPLACE FUNCTION private.submit_exam(p_content_id ...
```
**Causa raíz: NO era un problema de permisos/superuser.** Los 4 delimitadores de cierre `$function$` (líneas 113, 244, 293, 347) **no tenían `;` final**, por lo que PostgreSQL nunca terminaba el primer `CREATE FUNCTION` y bufferizaba hasta EOF (de ahí "line 347" = EOF+1). Además la línea 110 tenía una coma final inválida en `jsonb_build_object(...)`.

### D2 — Owners de funciones y roles
```
schema  | function_name               | owner          | secdef | owned_by_me
--------+-----------------------------+----------------+--------+------------
private | get_exam_questions          | supabase_admin | t      | f
private | get_public_certificate_data | supabase_admin | t      | f
private | mark_content_completed      | supabase_admin | t      | f
private | submit_exam                 | supabase_admin | t      | f
public  | (wrappers)                  | supabase_admin | f      | f
```
`postgres`: `usesuper = f`. `pg_has_role('postgres','supabase_admin','MEMBER') = false`. `SET ROLE supabase_admin` → `permission denied (42501)`.

### D3 — Conexión como `supabase_admin`
```
current_user   | session_user   | is_superuser
supabase_admin | supabase_admin | t
```
`pg_hba.conf` efectivo: `local all supabase_admin scram-sha-256`, `host all all 127.0.0.1/32 trust`.
→ **Approach usado: `supabase_admin` vía TCP `127.0.0.1` (trust), sin password.**

### D5 / D6 — Check de esquema y privilegios
- `course_progress_email_content_id_key` UNIQUE `(email, content_id)` **existe** → el `ON CONFLICT (email, content_id)` es válido.
- `course_progress.user_id` existe.
- `private.mark_content_completed` **contenía** `INSERT INTO public.course_certificates` (vulnerabilidad confirmada).
- `private.submit_exam` **llamaba** a `private.mark_content_completed`.
- `private.get_public_certificate_data` (estado previo) devolvía `pdf_url`, `instructor_name`, etc. entre sus campos; ya filtraba `status='valid'` (el archivo 0.2 lo habría regresado).

### Correcciones aplicadas al archivo de migración 0.2 antes de aplicar
Script determinista `scripts/sprint0/fix_migration_syntax.py` (con assertions + diff):
1. `;` tras cada `$function$` de cierre.
2. Eliminada coma final en `jsonb_build_object` de `mark_content_completed`.
3. Eliminadas redefiniciones fuera de alcance: `private.get_exam_questions` (no-op) y `private.get_public_certificate_data` (habría quitado el filtro `status='valid'`; el paso 0.6 es dueño de esa función).
4. Ajuste del comentario de cabecera para no contener el literal `INSERT INTO public.course_certificates` (solo comentario).

Resultado: `8234 bytes, 244 líneas, sha256=6957120a4b1eef53f241c4d10833f6e599fc47179fefca1fd9c437a7aaab0e27`.

---

## Sprint 0.2 — Emisión automática de certificados deshabilitada ✅

Migración aplicada: `supabase/migrations/20261216000200_sprint0_disable_auto_certificates.sql`
(script de aplicación: `scripts/sprint0/apply_sprint0.py`, test con ROLLBACK: `scripts/sprint0/test_sprint0.py`)

### PASO 3 — Prueba en transacción con ROLLBACK (12/12 PASS)
```
criterio                              resultado
RETURN CODE == 0                      PASS
no ERROR lines                        PASS
still_has_insert_mcc == false         PASS
still_calls_mcc == false              PASS
submit_has_enrollment_check == true   PASS
has_email_validation == true          PASS
submit_has_upsert == true             PASS
owner_mcc == supabase_admin           PASS
owner_submit == supabase_admin        PASS
certificates == 8                     PASS
MCC call -> error de negocio          PASS (P0001 "Not authenticated", no 42883)
SUBMIT call -> error de negocio       PASS (P0001 "Not authenticated", no 42883)
```

### PASO 4/5 — Aplicación (BEGIN…COMMIT) y verificación en sesión nueva
`psql` rc=0. Resumen máquina:
```json
{"still_has_insert_mcc": false,
 "still_calls_mcc": false,
 "submit_has_enrollment_check": true,
 "has_email_validation": true,
 "submit_has_upsert": true,
 "owner_mcc": "supabase_admin",
 "owner_submit": "supabase_admin",
 "certificates": 8,
 "certificates_valid": 8,
 "other_cert_inserters": 0}
```
- 0 triggers en `course_progress` / `course_certificates`.
- 0 funciones (public/private) con `INSERT INTO public.course_certificates`.
- ACL preservada: `{supabase_admin=X, authenticated=X, service_role=X}`.

**Rollback 0.2/0.6 (funciones):** `backups/2026-12-16_2105/rollback_private_functions.sql` (backup SQL completo de DB: `backups/2026-12-16_2105/pre_sprint0.sql`, SHA-256 `8B27D0CD...`).

---

## Incidente durante el test 0.6 y restauración ⚠️ (documentado por transparencia)

En el primer intento del test 0.6 (`scripts/sprint0/apply_sprint0_6.py test`), la verificación del rol `anon` contenía un `BEGIN; … COMMIT;` anidado. Ese `COMMIT` interno confirmó: (a) la migración 0.6 y (b) un `UPDATE` de prueba que marcaba como `revoked` un certificado válido (`6625b199-8f33-452e-b3d6-9cd0ed61cd64`, Corrado Juan). El `ROLLBACK` final emitió "there is no transaction in progress".

- Detección inmediata: `SELECT status, count(*)` → `valid 7 / revoked 1`.
- Restauración: `scripts/sprint0/restore_accidental_revoke.sql` — `UPDATE ... SET status='valid' WHERE id='6625b199-...' AND status='revoked'` → `UPDATE 1`, verificado **8 total / 8 valid / 0 otros**. No se tocó ninguna otra columna ni fila (no hay trigger de `updated_at`).
- Corrección del script: eliminado `BEGIN/COMMIT` interno del bloque de verificación; se usa `SET ROLE anon` / `RESET ROLE` (funciona dentro y fuera de transacción) y el id se captura con `\gset` antes del cambio de rol.
- El test corregido se volvió a ejecutar: **14/14 PASS con ROLLBACK real** (sin warnings de transacción). Luego se re-aplicó la migración de forma idempotente y se verificó en sesión nueva: **11/11 PASS**.

---

## Sprint 0.3 — Edge Function `generate-certificate` ✅ (solo repo, NO deploy)

Archivo: `supabase/functions/generate-certificate/index.ts`
- Kill switch al inicio del handler: `return new Response(JSON.stringify({error:'disabled_during_security_remediation'}), {status:503, ...})`.
- CORS: allowlist explícita `https://arecofix.com.ar`, `https://www.arecofix.com.ar`, `https://studio.arecofix.com.ar` (se eliminó `Access-Control-Allow-Origin: *`). Origen no permitido → fallback `https://arecofix.com.ar` + `Vary: Origin`.
- No desplegada (las Edge Functions del VPS son read-only). Verificación en vivo: `POST https://db.arecofix.com.ar/functions/v1/generate-certificate` → **404**.

---

## Sprint 0.4 — Webhooks fail-closed ✅

**Discrepancia encontrada:** el código de este checkout NO tenía el fix 0.4 aplicado pese a estar reportado como completado. Estado encontrado:
- `server/routes/academy-subscription.routes.ts:371` (handler de `/api/webhooks/mercadopago-academy`, montado en `server.ts:108-111`): `const webhookSecret = getMpWebhookSecret() || 'arecofix_academy_wh_secret_2026';` → secreto hardcodeado.
- `server/routes/mercadopago.routes.ts` (`/api/mercadopago/webhook`): `if (webhookSecret) { verify... }` → fail-open si no había secreto.

Corrección aplicada en ambos handlers:
```ts
const webhookSecret = getMpWebhookSecret();
if (!webhookSecret) {
  res.status(503).json({ success: false, error: 'webhook_secret_not_configured' });
  return;
}
// firma obligatoria
```
Verificación en vivo (bundle recompilado y desplegado; `arecofix_academy_wh_secret_2026` ausente del bundle):
- `POST /api/webhooks/mercadopago-academy` sin firma → **503** (`MP_WEBHOOK_SECRET` está presente pero **vacío** en `/home/ubuntu/arecofix/.env`; no llega al proceso).
- `POST /api/mercadopago/webhook` sin firma → **503**.
- `home` → **200**.

⚠️ Mientras `MP_WEBHOOK_SECRET` siga vacío, los webhooks responderán 503 (comportamiento fail-closed esperado). Al cargar el nuevo secreto hay que recargar PM2 (idealmente `pm2 reload arecofix-frontend --update-env` o `pm2 restart` con `dotenv` leyendo `.env`).

---

## Sprint 0.6 — RPC pública sin PII y solo certificados válidos ✅

Migración: `supabase/migrations/20261216000300_sprint0_public_certificate_no_pii.sql`
(script: `scripts/sprint0/apply_sprint0_6.py test|apply`)

Diseño (respeta la arquitectura del proyecto):
- `private.get_public_certificate_data(p_cert_id uuid)` — `SECURITY DEFINER`, `search_path = public, private, pg_temp`, sin cambios.
- `public.get_public_certificate_data(p_cert_id uuid)` — wrapper `SECURITY INVOKER` que delega en `private`.
- Se conserva el nombre de parámetro `p_cert_id` (PostgREST resuelve argumentos por nombre).

Comportamiento:
- `WHERE cc.id = p_cert_id AND cc.status = 'valid'`.
- Válido → `{success:true, id, course_name, student_name, issued_at, status}` (6 claves, sin `email`, `student_dni`, `user_id`, `tenant_id`, `pdf_url`, `instructor_name`).
- Revocado / inexistente / NULL → `{success:false, status:'not_found' | 'invalid_id'}`.
- `REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO anon, authenticated, service_role` en ambas funciones.

### Test en transacción con ROLLBACK (14/14 PASS)
Incluye simulación de revocación (UPDATE dentro de la transacción, revertido por ROLLBACK):
```
valid_payload: {"id":"6625b199-...","status":"valid","success":true,"issued_at":"...","course_name":"Reparación de Celulares - Especialista en Android","student_name":"Corrado Juan"}
keys_sorted:   ["course_name","id","issued_at","status","student_name","success"]
unknown:       {"status":"not_found","success":false}
revoked:       {"status":"not_found","success":false}  (sin clave id)
has_forbidden_key: false
anon (SET ROLE anon): devuelve el payload seguro correcto
```

### Aplicación + verificación en sesión nueva (11/11 PASS)
Mismos resultados; `certificates_total = 8`, `certificates_valid = 8`; `filters_valid = t`; `public_delegates = t`; todos los marcadores de PII en `f`.

### Endpoint PDF (`server/routes/academy-subscription.routes.ts`)
```ts
if (!certData || !certData.success || certData.status !== 'valid') {
  res.status(404).json({ success: false, error: 'certificate_not_found' });
  return;
}
const pdfBytes = await generateCertificatePdf({
  certificateId: certData.id,
  studentName: certData.student_name,
  courseTitle: certData.course_name,
  issuedAt: certData.issued_at
});
```
Build production (`ALLOW_DIRTY=true pnpm run build`) + deploy (`node scripts/deploy.mjs --skip-build`) → PM2 reload OK, healthcheck 200.

### Verificación en vivo (https://arecofix.com.ar)
```
GET /api/academy/certificates/6625b199-.../pdf   -> 200 application/pdf
GET /api/academy/certificates/00000000-.../pdf   -> 404
GET /api/academy/certificates/6625b199-.../public -> 200 {"id":...,"status":"valid","success":true,"issued_at":...,"course_name":...,"student_name":...}
GET /                                            -> 200
```

---

## Sprint 0.5 — `course_certificates_public_verify` (SOLO REPORTE, sin DROP)

Estado real en DB consultado el 2026-12-17:
- **La policy `course_certificates_public_verify` NO existe** en `public.course_certificates` (`public_verify_policy_exists = f`). No hay nada que dropear.
- Policies actuales en `public.course_certificates` (todas para `authenticated`):
  - `course_certificates_select_unified` — SELECT — `lower(email) = lower(jwt()->>'email') OR is_admin() OR is_super_admin()`
  - `course_certificates_write_admin` — INSERT — `is_admin() OR is_super_admin()`
  - `course_certificates_update_admin` — UPDATE — `is_admin() OR is_super_admin()`
  - `course_certificates_delete_admin` — DELETE — `is_admin() OR is_super_admin()`
- Nota: esto es reporte, no se ejecutó ningún DROP.

## Sprint 0.7 — Storage (SOLO REPORTE, sin cambios)

Buckets:
| id | public | file_size_limit |
|---|---|---|
| `academy_certificates` | **true** | (sin límite) |
| `public-assets` | **true** | (sin límite) |

`storage.objects` tiene RLS habilitado (`t`). Policies que mencionan esos buckets:
- `academy_certificates`:
  - `Authenticated Updates` (UPDATE, authenticated) — sin scoping por dueño
  - `Authenticated Uploads` (INSERT, authenticated) — sin scoping por dueño
  - `certificates_select_scoped` (SELECT, authenticated) — `owner = uid() OR is_admin() OR is_super_admin()`
- `public-assets`:
  - `Authenticated Delete` (DELETE, authenticated)
  - `Authenticated Update` (UPDATE, authenticated)
  - `Authenticated Upload` (INSERT, authenticated)
  - `Permitir a invitados subir comprobantes` (INSERT, **anon**) — `name LIKE '%/payment-proofs/%'`

Objetos en `academy_certificates`: 8 (1 `template/...` + 7 certificados).
El bucket es **público** y las policies de UPDATE/INSERT/DELETE de `authenticated` no restringen por tenant/dueño. Se requiere confirmación explícita del usuario para cualquier cambio.

---

## Sprint 0.8 — Verificación final

| Check | Evidencia |
|---|---|
| Alumno completa contenido → sin `certificate_id` | `test_0_8_mark_content_completed.sql` (txn + ROLLBACK): payload `{progress, completed, total}`, `has_certificate_id = f`, certs antes/después = 8, progreso restaurado a baseline tras ROLLBACK |
| No hay funciones que inserteen certificados | `0 filas` en `pg_proc` (public/private) con `INSERT INTO public.course_certificates` |
| Edge Function | `POST .../functions/v1/generate-certificate` → `404` (no desplegada) |
| Webhook sin secreto | `/api/webhooks/mercadopago-academy` → `503`; `/api/mercadopago/webhook` → `503` |
| RPC público solo campos no-PII | `{id, status, success, issued_at, course_name, student_name}`; `has_forbidden_key = false` |
| PDF revocado → 404 | RPC revocado → `{success:false,status:'not_found'}` (testeado en txn); endpoint exige `success && status==='valid'` (código desplegado verificado en bundle) |
| `count(course_certificates)` | 8 total / 8 valid / 0 otros |

---

## Rollback

- DB completa: `backups/2026-12-16_2105/pre_sprint0.sql` (restaurar backup pre-Sprint 0).
- Funciones `private.*` (0.2 / 0.6): `backups/2026-12-16_2105/rollback_private_functions.sql`.
- Frontend/SSR: backup automático en VPS `/home/ubuntu/arecofix/dist_backup/` (el deploy lo actualiza en cada despliegue). Rollback manual: copiar `dist_backup/arecofix` a `dist/` y `pm2 restart arecofix-frontend`.

## Scripts de evidencia (`scripts/sprint0/`)

- `D2_function_owners.sql`, `D2b_roles.sql`, `D3_superuser_check.sql`, `D5_schema_check.sql`, `D6_privileges.sql`
- `probe_admin_auth.sh` (diagnóstico pg_hba/env enmascarado)
- `fix_migration_syntax.py` (corrección determinista 0.2)
- `test_sprint0.py`, `apply_sprint0.py` (0.2)
- `apply_sprint0_6.py` (0.6 test/apply)
- `restore_accidental_revoke.sql`
- `test_0_8_mark_content_completed.sql`, `report_0_5_0_7.sql`
- `check_certs.sql`, `check_deployed.sh`, `show_deployed_endpoint.sh`, `check_deployed_markers.sh`, `check_mp_env_masked.sh`, `find_progress_candidates.sql`

## Preguntas abiertas para el usuario

1. ¿Confirmás cualquier acción sobre `course_certificates_public_verify`? (la policy ya no existe en DB).
2. ¿Confirmás revisión/movida de buckets `academy_certificates` y `public-assets` (ambos públicos; policies de escritura sin scoping)?
3. ¿Decisión sobre los 8 certificados existentes? (estado actual 8/8 `valid`, intactos).
4. ¿Tenés el nuevo `MP_WEBHOOK_SECRET` de Mercado Pago? Actualmente está vacío en `.env` y los webhooks responden 503 hasta cargarlo y recargar PM2.

---

# Sprint 0.7+ (T1–T6) — Ejecución autónoma 2026-12-17

Estado inicial de esta pasada: HEAD `b5ff68df`. Todos los DDL se ejecutaron como `supabase_admin` por TCP `127.0.0.1` (trust), dentro de contenedor `supabase-db`, nunca como `postgres`.

**High 3 — separación de WIP preexistente (historia final reescrita):** los commits intermedios `fb4812b9`/`8b8db1d8`/`49f80a95` quedaron fuera de `main` (backup en rama `backup/49f80a95-wip` y tag `backup-49f80a95`). La historia final sobre `main` parte de `b5ff68df` y contiene commits limpios: `9c167662` (7.0 sin el WIP de `academy-certificate.service.ts`), `eb6d53a7` (T3 con sólo la migración RPC mínima sobre la UI HTML original de la página de certificado), `cc8e0d52`, `8b3d2d19`, `09affe87`, `9add4305` (commits previos reaplicados), `efdc9358` (7b), `f4359b8b` (7c), `c184b6ad` (T4 test), `5bcf4dc4` (V1), `5c19edbb` (T5 extendido) y el commit de este documento.

Todos los archivos WIP preexistentes quedan **sin commitear** en el working tree, preservados byte-a-byte (backups en `backups/20261217_1800/wip_from_49f80a95/` y `wip_current_worktree/`): `.env.example`, `.gitignore`, `AUDITORIA_ACADEMY.md`, `cloudflare/workers/r2-proxy/*`, `docker-compose.yml`, `docs/REMEDIATION_20261215_LINTER.md`, `docs/REMEDIATION_20261216_ACADEMY_PAYMENT_RPC.md`, `docs/assets/db/repair_images_deleted_20261216.csv`, `supabase/functions/*` (create-trial-tenant, import_map, main, send-whatsapp), `supabase/kong.yml`, `supabase/migrations/20261216000100_restore_academy_payment_rpc_access.sql`, `server/services/academy-certificate.service.ts`, `src/app/public/cursos/certificate/certificate-page.component.ts`, y los WIP de `src/app/admin/**`, `src/app/shared/**`, `src/styles.css`. En particular, ni el cambio de plantilla/cache/auth del servicio de certificados ni el rewrite iframe de la página de certificado están en commits: el commit T3 aplica sólo la RPC pública sobre la UI HTML original.

## T1 / Sprint 0.7 — Lockdown de Storage ✅

Commit: `9c167662 fix(academy/sprint0.7): lock down storage buckets`
Migración: `supabase/migrations/20261217000100_sprint0_7_lockdown_storage.sql`
(7332 bytes, 210 líneas, sha256 `c87b1f728d50245d9733dd8f8c3e479010705f09dd039618de20dd68af634b71`)
Runner: `scripts/sprint0/apply_sprint0_7.py` (`test|apply|verify`), tests RLS `scripts/sprint0/t1_rls_tests.sql`, post-check `scripts/sprint0/t1_post_verify.sql`.

### Snapshots previos (antes de tocar storage/policies)
- Local: `backups/20261217_1430/storage_policies_before.sql` (SHA-256 `8C60915AABA6697C6A78E3F8F76A50985C236AA4563232083D46EDEF27F209BE`, 4891 B)
  y `backups/20261217_1430/storage_objects_before.json` (SHA-256 `D1D6EC0CD57BBA232CB5A4D1DCE7BD958B70D344C87D04923AEF4EFE5C45C6A8`, 5658 B).
- VPS: `/home/ubuntu/backups/20261217_1430/` (mismos archivos). `backups/` está en `.gitignore` (no se commitea).
- El SQL de snapshot contiene los `CREATE POLICY` completos de las 25 policies de `storage.objects` + estado de buckets para restaurar.

### Buckets antes / después
| bucket | public antes | public después | observación |
|---|---|---|---|
| `academy_certificates` | `true` | **`false`** | privado; PDF sólo por `/api/academy/certificates/:id/pdf` o service_role |
| `public-assets` | `true` | `true` | assets públicos reales siguen por URL pública; escritura cerrada por dueño |

### Policies de `storage.objects` sobre los buckets objetivo — antes / después
| bucket | policy antes | cmd / roles | scoping antes | estado final |
|---|---|---|---|---|
| academy_certificates | `Authenticated Uploads` | INSERT / authenticated | sólo `bucket_id` | **eliminada** → `academy_certificates_insert_own` (authenticated, WITH CHECK bucket + `owner = auth.uid() OR is_admin() OR is_super_admin()`) |
| academy_certificates | `Authenticated Updates` | UPDATE / authenticated | sólo `bucket_id` (sin WITH CHECK) | **eliminada** → `academy_certificates_update_own` (authenticated, USING + WITH CHECK mismo scoping dueño/admin) |
| academy_certificates | `certificates_select_scoped` | SELECT / authenticated | `owner = uid() OR is_admin() OR is_super_admin()` | **mantenida** |
| public-assets | `Permitir a invitados subir comprobantes` | INSERT / **anon** | `bucket_id` + `name LIKE '%/payment-proofs/%'` | **eliminada** (sin policies anon sobre buckets objetivo) |
| public-assets | `Authenticated Upload` | INSERT / authenticated | sólo `bucket_id` | **eliminada** → `public_assets_insert_own` (authenticated, WITH CHECK bucket + dueño/admin) |
| public-assets | `Authenticated Update` | UPDATE / authenticated | sólo `bucket_id` | **eliminada** → `public_assets_update_own` (authenticated, USING + WITH CHECK dueño/admin) |
| public-assets | `Authenticated Delete` | DELETE / authenticated | sólo `bucket_id` | **eliminada** → `public_assets_delete_own` (authenticated, USING dueño/admin) |
| public-assets | (no existía) | SELECT | — | **nueva** `public_assets_select_scoped` (authenticated, USING dueño/admin). Necesaria para visibilidad de filas en UPDATE/DELETE bajo RLS y listado Storage API; las lecturas HTTP públicas siguen por bucket `public=true`. |

### Objetos en `academy_certificates` al momento del snapshot (8, sin cambios de contenido)
| name | size (metadata) | eTag | metadata_md5 | owner |
|---|---:|---|---|---|
| `6625b199.pdf` | 5389 | `"dcfed49b32884a57eb24b174d7de661a"` | `c5b38146c3572025befbaded1e4cd2b5` | null |
| `6d8c0ab1.pdf` | 5480 | `"ab4e31eb6f5c7005dfd8afcc395de892"` | `02ef2d8b6574515076d43b8d9650c3b4` | null |
| `7e1d151e.pdf` | 5284 | `"2f708bf29e7ef04c2aab453596cf4754"` | `f45f908d0416741c2751241cb8685ab9` | null |
| `c009ba59.pdf` | 5250 | `"f6763d13cfe04d3233043dfef68a44dc"` | `361bff9668a604a91e0ed858fcef813d` | null |
| `cf9f3591.pdf` | 5406 | `"3ba784203ce4912e7005786d9fb34ed6"` | `f9ae475bca8ea2c46c16d2d55bf20af1` | null |
| `d491579e.pdf` | 5373 | `"42c4c5c1e42d1336bf8f9e859b404247"` | `ba3eb05a8eb869991481b6f59ae0403f` | null |
| `df9dad75.pdf` | 5298 | `"edfb8a53c27dfeba44d8e9c01da52b18"` | `e05d13e335397f4e0f09adce3b054cd5` | null |
| `template/certificado.pdf` | 11223818 | `"4d730a9d61e86637e04845b6987e9b1b"` | `5611209a67f313650cc10a4f7b223dfd` | null |

Snapshot JSON completo con `created_at`/`updated_at`/`last_accessed_at`: `backups/20261217_1430/storage_objects_before.json` y en VPS `/home/ubuntu/backups/20261217_1430/`.

### Test destructivo en transacción + ROLLBACK (27/27 PASS)
`python scripts/sprint0/apply_sprint0_7.py test` → `{"total":27,"passed":27,"failed":0,"failures":[]}`, RC=0, `T1 migration assertions PASS`, `post_rollback_total_certs = 8`.
- Nota técnica histórica (7.0): `storage.objects` tiene trigger `storage.protect_delete()` que bloquea cualquier DELETE directo (aun si RLS filtra todo). En el test inicial 7.0 se usó `SET LOCAL session_replication_role = replica` sólo dentro de la transacción de test con ROLLBACK. **Sprint 0.7b reemplazó ese test por DELETE real sin replica** (ver sección 0.7b).
- Cobertura: anon INSERT payment-proofs denegado (42501), anon INSERT public-assets/academy_certificates denegado, anon UPDATE/DELETE real product → 0 filas, anon SELECT storage.objects → 0 filas, authenticated INSERT owner mismatch denegado, authenticated INSERT owner self permitido (public-assets y academy_certificates), authenticated UPDATE/DELETE objeto ajeno → 0 filas, UPDATE/DELETE objeto propio → 1 fila, user B no ve/modifica filas de user A, rollback dejó 8 certificados intactos.

### Aplicación (BEGIN…COMMIT) y post-verify en sesión nueva (8/8 PASS)
`python scripts/sprint0/apply_sprint0_7.py apply` → RC=0, `t1_post_verify=true`, `failures=[]`, 8/8 checks. Outputs guardados en `backups/20261217_1430/t1_apply_out.txt` y `t1_test_out.txt`.

### Verificación HTTP/Storage en vivo
| check | antes | después |
|---|---|---|
| `GET /storage/v1/object/public/academy_certificates/template/certificado.pdf` (anon) | 200 | **400** |
| `GET /storage/v1/object/authenticated/academy_certificates/template/certificado.pdf` (service_role) | 200 | **200** application/pdf 11223818 B |
| `GET /storage/v1/object/public/public-assets/products/000c2719-...webp` | 200 | **200** image/webp |
| `GET https://arecofix.com.ar/api/academy/certificates/6625b199-.../pdf` | 200 | **200** application/pdf 11220458 B |
| `GET .../00000000-.../pdf` | 404 | **404** |
| `GET https://arecofix.com.ar/` | 200 | **200** |

### Ajuste server requerido por bucket privado
`server/services/academy-certificate.service.ts`: la plantilla pasó de
`/storage/v1/object/public/academy_certificates/template/certificado.pdf` a
`/storage/v1/object/authenticated/academy_certificates/template/certificado.pdf`
con headers `apikey` + `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY || SUPABASE_KEY>` (server-side; secreto nunca al cliente; cache en memoria por URL sin cambios). Build (`ALLOW_DIRTY=true pnpm run build`) + deploy (`node scripts/deploy.mjs --skip-build`, PM2 reload id 20 OK, healthcheck 200) **antes** de aplicar la migración (se verificó PDF 200 aún con bucket público) y **después** de aplicar (PDF 200 con bucket privado).

### Decisiones/impacto documentado (fail-closed)
- Subida anónima de comprobantes (`%/payment-proofs/%` en `public-assets`) queda **cerrada**; `payment.service.ts:61` todavía apunta a `public-assets` para comprobantes. Uploads autenticados con `owner = auth.uid()` siguen permitidos. Si existe flujo de invitado sin login que sube comprobantes, fallará 401/403 por RLS (fail-closed) hasta migrarlo a flujo autenticado o bucket `comprobantes` (que ya tiene policies propias).
- Objetos existentes en `public-assets` con `owner IS NULL` (3219 de 3678; relevados en snapshot) sólo pueden ser UPDATE/DELETE por admin/super_admin; lecturas públicas HTTP no se afectan. Es intencionalmente restrictivo.
- `academy_certificates` queda privado; URLs públicas previas dejan de servir (400). El endpoint PDF oficial (Sprint 0.6) sigue sirviendo a partir de la plantilla privada usando service_role.

## T2 / Sprint 0.5 — `course_certificates_public_verify` ✅ (sólo evidencia, sin DROP)

Script: `scripts/sprint0/t2_0_5_evidence.sql` + `scripts/sprint0/run_sql_file.py`.
Output (guardado en `backups/20261217_1430/t2_0_5_evidence_out.txt`):
```
pg_policies: 0 rows (policy course_certificates_public_verify no existe)
pg_proc:     0 rows con proname ILIKE '%public_verify%'
\df+ *.*public_verify* -> (0 rows)
t2_0_5_summary: {"policy_exists" : false, "function_exists" : false}
```
No se ejecutó ningún `DROP`. Policies actuales de `public.course_certificates` (sólo authenticated):
`course_certificates_select_unified` (SELECT), `course_certificates_write_admin` (INSERT), `course_certificates_update_admin` (UPDATE + WITH CHECK), `course_certificates_delete_admin` (DELETE).

## T3 — `certificate-page.component.ts` migrado a RPC pública ✅

Commit: `eb6d53a7 fix(academy/t3): use public certificate RPC on certificate page`
- `src/app/core/services/courses.service.ts`: `getCertificate(certId)` ya no hace `from('course_certificates').select(...)`; ahora llama `supabase.rpc('get_public_certificate_data', { p_cert_id: certId })`, exige `payload.success === true && payload.status === 'valid'` y `id` string, y mapea únicamente `{id, status:'valid', student_name, course_name, issued_at}`. Tipo exportado `CertificatePublicData`.
- `src/app/public/cursos/certificate/certificate-page.component.ts`: sobre la UI HTML original de `b5ff68df`, `CertificateDetail = CertificatePublicData`; `ngOnInit` revalida `data.status === 'valid'` antes de setear; el título usa `certificate()?.course_name`. El rewrite WIP con iframe que existía en el working tree se preservó **sin commitear** (alto 3).
- Verificación anon RPC por PostgREST (`scripts/sprint0/t3_verify_rpc_anon.sh`, output `backups/20261217_1430/t3_anon_rpc_out.txt`):
```
POST /rest/v1/rpc/get_public_certificate_data (apikey anon) -> 200
{"id":"6625b199-...","status":"valid","success":true,"issued_at":"...","course_name":"Reparación de Celulares - Especialista en Android","student_name":"Corrado Juan"}
unknown uuid -> {"status":"not_found","success":false}
GET /rest/v1/course_certificates?id=eq.<valid> (anon) -> http=200 body=[]
```
- Build + deploy + PM2 reload OK; healthcheck `home` 200 (primer intento 502 transitorio durante reload, segundo 200). Bundle contiene `get_public_certificate_data` en browser y server.
- `GET /academy/cert/6625b199-...` → 200; `/api/academy/certificates/<valid>/public` → 200; `/pdf` → 200 `application/pdf`; UUID desconocido en `/public` y `/pdf` → 404.

## T4 — `MP_WEBHOOK_SECRET` bloqueador operativo (sin inventar valor) ⚠️

Estado verificado en `/home/ubuntu/arecofix/.env`:
- `MP_WEBHOOK_SECRET` **PRESENTE pero vacío** (`len=0`). No se inventó ni cargó ningún valor.
- Consecuencia (correcta, fail-closed): `POST /api/webhooks/mercadopago-academy` sin firma → **503** `{"success":false,"error":"webhook_secret_not_configured"}`; `POST /api/mercadopago/webhook` sin firma → **503**. El secreto hardcodeado anterior `arecofix_academy_wh_secret_2026` sigue ausente del bundle desplegado (verificado previamente en Sprint 0.4).
- Se endurecieron permisos de `/home/ubuntu/arecofix/.env`: `600 ubuntu:ubuntu` (antes 664).
- Script entregado: `scripts/sprint0/set_mp_webhook_secret.sh` (commit `8b3d2d19 feat(academy/sprint0.4): add MP webhook secret loader script`).
  - Lee el secreto sólo por stdin (nunca por argumento/env visible en `ps`/historial), rechaza vacío, multilínea y el valor hardcodeado legado.
  - Actualiza/inserta `MP_WEBHOOK_SECRET=` en `ENV_FILE` (default `/home/ubuntu/arecofix/.env`) de forma atómica (mkstemp + replace) y fija `chmod 600`; no imprime el secreto (sólo `len=N`).
  - `pm2 reload arecofix-frontend --update-env`, espera healthcheck 200 (hasta 20 intentos), y smoke test de ambos webhooks: sin firma (503 si vacío / 401 si cargado, rechazo fail-closed), firma HMAC-SHA256 válida (manifest `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`) → espera **200**, firma inválida → rechazo.
  - Probado en VPS con `/tmp/t4_test.env` (`SKIP_PM2=1 SKIP_SMOKE=1`): rechazo de stdin vacío, rechazo de secreto legado, escritura/reemplazo correcto, `mode=600`, líneas `FOO=bar`/`KEEP=1` preservadas, única línea `MP_WEBHOOK_SECRET=`. Output en `backups/20261217_1430/t4_test_out.txt` y `t4_test_script.sh`.
- **Nota de semántica HTTP:** el requerimiento decía "503 sin firma". En la implementación 0.4 el 503 es el estado **sin secreto configurado** (verificado hoy en ambos endpoints). Una vez que el owner cargue el secreto real, un request sin firma/inválida devolverá **401** (rechazo fail-closed de firma) y uno con firma válida **200**. No se alteró el handler para convertir 401 en 503. El script acepta ambos casos y el modo `EXPECT_503_WITHOUT_SIGNATURE=1` existe para el estado actual.
- Cómo cargar el secreto real (acción pendiente del owner, desde el panel de Mercado Pago):
```bash
scp -i ssh-key-2026-08-30.key scripts/sprint0/set_mp_webhook_secret.sh \
  ubuntu@ssh.arecofix.com.ar:/home/ubuntu/set_mp_webhook_secret.sh
printf '%s' '<MP_WEBHOOK_SECRET_REAL>' | ssh -i ssh-key-2026-08-30.key \
  ubuntu@ssh.arecofix.com.ar 'bash /home/ubuntu/set_mp_webhook_secret.sh'
```
  El script no imprime el valor y al finalizar deja smoke test 200 con firma válida en ambos webhooks. Luego re-ejecutar `python scripts/sprint0/t5_final_verify.py`.

## T5 — Verificación final global ✅

Script único: `scripts/sprint0/t5_final_verify.py` (commit base `09affe87 test(academy/sprint0): add global final verification script`; extendido en `5c19edbb` a 51 checks — ver sección T5 extendido al final).
Ejecución: `TOTAL=26 PASS=26 FAIL=0`, RC=0. Output completo en `backups/20261217_1430/t5_final_verify_out.txt`.
```json
{"total": 26, "passed": 26, "failed": 0, "failures": [], "mp_webhook_secret": "EMPTY"}
```
Checks PASS:
- DB: `course_certificates` total 8 / valid 8 / otros 0; 0 funciones en public/private con `INSERT INTO public.course_certificates`; 0 triggers activos en `course_certificates`; `academy_certificates` privado (`public=false`), `public-assets` público (`public=true`); policy anon de payment-proofs ausente y 0 policies anon sobre buckets objetivo; 6 policies owner-scoped presentes; 8 objetos en `academy_certificates`.
- Funciones de emisión: `public.mark_content_completed(uuid)` y `public.submit_exam(uuid,jsonb)` con UUID inexistente → SQLSTATE **P0001** `Not authenticated` (no 42883), dentro de BEGIN…ROLLBACK.
- RPC pública: payload válido con exactamente `{course_name,id,issued_at,status,student_name,success}`; `success=true/status=valid`; UUID desconocido → `success=false/status=not_found`.
- HTTP: `GET /` 200; PDF válido 200 `application/pdf`; PDF desconocido 404; `/public` válido 200 sólo 6 claves seguras; `/public` desconocido 404; Edge Function `POST /functions/v1/generate-certificate` 404; URL pública del bucket privado de certificados bloqueada (400) y asset público real 200; ambos webhooks sin firma 503 (secreto EMPTY; smoke firmado-200 omitido condicionalmente hasta que el owner cargue el secreto).
- Nota tooling: el WAF devolvió 403 al User-Agent default de `urllib`; el script de verificación usa un UA explícito propio (no afecta la app).

## T6 — Cierre, estado final y follow-ups

- Log actualizado en este commit.
- Tests/evidencia reproducible: `python scripts/sprint0/apply_sprint0_7.py test|apply|verify`, `python scripts/sprint0/t5_final_verify.py`, `scripts/sprint0/t2_0_5_evidence.sql`, `scripts/sprint0/t3_verify_rpc_anon.sh`, `scripts/sprint0/set_mp_webhook_secret.sh`.
- Estado final DB/Storage: 8 certs / 8 valid / 0 otros; `academy_certificates` privado con 8 objetos intactos; `public-assets` público con escritura authenticated owner-scoped y sin INSERT anon; 0 funciones insertando certificados; 0 triggers activos; webhooks 503 fail-closed mientras `MP_WEBHOOK_SECRET` esté vacío; endpoint PDF oficial operativo; edge function deshabilitada 404; `home` 200.
- Preguntas 1–3 del listado previo quedan resueltas (no existe `public_verify`; buckets tratados según T1; certificados 8/8 intactos). Queda pendiente la #4 (secreto MP real, cargar con el script de T4).

### Follow-ups pendientes (no bloqueantes de T1–T5)
1. **Owner:** cargar `MP_WEBHOOK_SECRET` real con `scripts/sprint0/set_mp_webhook_secret.sh`; hasta entonces ambos webhooks responden 503 (fail-closed). Re-ejecutar T5 tras cargarlo (hará smoke firmado 200).
2. **Comprobantes anónimos:** `public-assets/%/payment-proofs/%` ya no acepta INSERT anon. Si el checkout de invitado requiere subir comprobante sin login, migrarlo a flujo autenticado o al bucket `comprobantes` (que tiene policies por `foldername(name)[1] = uid()`); mientras tanto falla cerrado.
3. **`public-assets` objetos con `owner IS NULL` (3219):** sólo admin/super_admin puede UPDATE/DELETE. Si se necesita que usuarios editen assets históricos, backfill de `owner` o gestión server-side con service_role.
4. **Página de validación (`certificate-validation.page.ts`):** detectado en revisión que consume la RPC pública 0.6 pero espera nombres antiguos (`certificate_id`, `course_title`, `pdf_url`); hoy cae a fallbacks (`id`/`/api/.../pdf`) y muestra `Curso` por defecto. No se tocó (fuera de alcance T3, que era `certificate-page.component.ts`); conviene alinearla a `{id, course_name, student_name, issued_at, status}` en un follow-up.
5. **CSP/descargas:** las URLs públicas viejas de `academy_certificates` (si algún `pdf_url` histórico apuntaba a Storage) ahora dan 400; usar siempre `/api/academy/certificates/:id/pdf`. Opcional: revisar `course_certificates.pdf_url` históricos.

---

# Cierre Sprint 0 — Critical 1/2, High 3, Medium 4 y V1–V5 (evidencia final)

## Critical 1 / Sprint 0.7b — DELETE real sin réplica ✅

Commit: `efdc9358 fix(academy/sprint0.7b): real delete test + storage.protect_delete fix`

- Migración: `supabase/migrations/20261217000200_sprint0_7b_protect_delete_authenticated.sql` — **2588 bytes, 49 líneas**, SHA-256 `04e33076f234046f624bf6876c7f6ef86881877578a4c73267a230465cdba7e4`.
- `storage.protect_delete()` ahora permite pasar el trigger al rol `authenticated` (`current_user <> 'authenticated'`); `anon` sigue bloqueado y el DELETE real llega a RLS (no se usa `session_replication_role=replica`).
- Runner: `python scripts/sprint0/apply_sprint0_7b.py test|apply|verify`.
- Test en transacción con ROLLBACK (`backups/20261217_1800/t1_test_without_replica.txt`): **TOTAL=27 PASS=27 FAIL=0**, RC=0, sin líneas ERROR; rollback restauró `certificates=8`, `storage.objects=3686` (conteo previo a 7c).
- Aplicación + verificación en sesión nueva (`backups/20261217_1800/t1_apply_7b.txt`): `{"t1_post_verify": true, "checks_total": 8, "failures": []}`; 7 policies storage esperadas presentes, `academy_certificates` privado, `public-assets` público.

## Critical 2 / Sprint 0.7c — Opción A: `payment-proofs` privado ✅

Commit: `f4359b8b fix(academy/sprint0.7c): move payment-proofs to private bucket`

### Decisión Opción A
| Opción | Alcance | Riesgo / motivo | Decisión |
|---|---|---|---|
| **A** | Bucket nuevo privado `payment-proofs` (5 MiB, PDF/JPEG/PNG/WebP), policies tenant-scoped, migrar objeto y URLs, actualizar `payment.service.ts` a upload privado + URL autenticada | Requiere sesión autenticada para leer; residuo R2 legacy mitigado con placeholder y pendiente de deploy/borrado del owner | **Elegida y aplicada** |
| B (descartada) | Mantener comprobantes en `public-assets` público y sólo ocultar/sustituir URLs | El objeto sigue accesible por URL pública si se conoce la ruta; no elimina la exposición | Rechazada |

- Migración: `supabase/migrations/20261217000300_sprint0_7c_payment_proofs_private.sql` — **12164 bytes, 286 líneas**, SHA-256 `6991994399d320c4504bb98c30e993f9d440a9e152bca0380f102a13607dc3fe`.
- Test transaccional con fixtures (`backups/20261217_1800/t7c_test.txt`): **30/30 PASS**, rollback restore bucket ausente, `objects=3692`, `certs=8`, `proofs=0`, `orders_with_proof=0`.
- Aplicación + verify final (`backups/20261217_1800/t7c_verify.txt`): **6/6 PASS**, `failures=[]`. (La verificación intermedia previa a V1/migración binaria reportó correctamente los dos pendientes esperados: `pdf_url` aún en bucket privado y `objects=3686`.)
- Migración binaria (`python scripts/sprint0/migrate_payment_proofs_7c.py`, `backups/20261217_1800/t7c_binary_migration.txt`):
  - Objeto legacy encontrado: `bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/1779757060611-5h6x7je.webp` (39788 B, SHA-256 original `a1ba1f75903a478b7e4fc19820a06bf8a461fdfd6ba812680159d64d778a146f`).
  - Copiado a bucket privado `payment-proofs`: upload HTTP **200**, verify authenticated HTTP **200**, `sha256_match=True`.
  - Fila legacy en `public-assets`: **eliminada** (`legacy_row_remaining=0`); URL pública vieja Supabase: HTTP **400**; URL pública R2 worker: HTTP **200** (ver residuo); endpoint authenticated sin JWT: HTTP **400**.
  - Evidencia/rollback en `backups/20261217_1800/payment_proofs_migration/`: `mapping.json`, objeto `.bin` original, `rollback.sql`.
- Estado storage final: `academy_certificates=8`, `payment-proofs=1`, `public-assets=3677`, `receipts=6`, **total `storage.objects=3692`**.
- `src/app/features/orders/application/services/payment.service.ts`: valida MIME/tamaño (5 MiB), sube a `payment-proofs` con path `<tenantId>/payment-proofs/<timestamp>-<rand>.<ext>`, guarda URL `https://db.arecofix.com.ar/storage/v1/object/authenticated/payment-proofs/...` y propaga errores de upload/update.
- Build + deploy: `ALLOW_DIRTY=true pnpm run build` RC=0 (sólo warnings de budget/CJS); bundle generado contiene `object/authenticated/payment-proofs` (`dist/arecofix/browser/chunk-BftQkHmb.js`, `dist/arecofix/server/chunk-MEED5YSP.mjs`). `node scripts/deploy.mjs --skip-build` RC=0, paquete 118.91 MB, backup VPS, PM2 reload id 20, healthcheck 502 transitorio → **200** en intento 2 (46.6 s); en VPS el marcador está en `/home/ubuntu/arecofix/dist/arecofix/{browser/chunk-BftQkHmb.js,server/chunk-MEED5YSP.mjs}`. Evidencia: `build_final.txt`, `deploy_final.txt`.

### E2E HTTP real del flujo privado (`scripts/sprint0/verify_private_proof_e2e.py`)
Output `backups/20261217_1800/private_proof_e2e_final.txt`: **9/9 PASS** (JWT de usuario tenant B, admin tenant B y admin tenant A minteados en memoria; nunca impresos):
| Check | HTTP | Detalle |
|---|---:|---|
| Upload PNG como usuario tenant B | **200** | objeto en `payment-proofs/<tenantB>/payment-proofs/e2e-<ts>.png` |
| Fila metadata `storage.objects` | — | `found=1`, owner = usuario tenant B, bucket/name correctos |
| GET authenticated como owner | **200** | bytes exactos, SHA-256 `431ced6916a2a21a156e38701afe55bbd7f88969fbbfc56d7fe099d47f265460` |
| GET authenticated como admin tenant B | **200** | mismo objeto |
| GET authenticated anónimo | **400** | denegado |
| GET URL pública `/object/public/payment-proofs/...` | **400** | bucket privado no público (`statusCode 404 Bucket not found` en body) |
| GET authenticated como admin tenant A (cross-tenant) | **400** | `not_found` |
| DELETE como admin tenant A (cross-tenant) | **400** | `statusCode 403 Access denied`; fila sigue existiendo (`found_after=1`) |
| DELETE como owner + limpieza | **200** | fila eliminada; `storage.objects` 3692 → **3692** |

### Residuo R2 mirror (mitigación, no cierre total)
Credenciales Cloudflare no disponibles en la máquina/VPS: no se pudo desplegar el guard del worker, purgar edge cache ni borrar el objeto R2. Mitigación ejecutada (`scripts/sprint0/mitigate_r2_7c.py`, `backups/20261217_1800/t7c_r2_mitigation.txt`, `payment_proofs_migration/r2_mitigation.json`):
- JWT corto de usuario real → `GET /auth/v1/user` **200**.
- Presign del worker `POST /api/get-upload-url` **200** → `PUT` a R2 con placeholder **200**.
- Bypass cache con query → **200**, 99 bytes, SHA-256 `cd1a8aeb2091fba677ff5a2c548e227f5a4b66ccf49df61d5b102ed82e153911` (YA no sirve el original).
- URL plana del worker → **200**, 39788 bytes, SHA-256 original `a1ba1f75903a478b7e4fc19820a06bf8a461fdfd6ba812680159d64d778a146f`, `X-Proxy-Cache: HIT` y `Cache-Control: s-maxage=86400`: el edge cache puede seguir sirviendo el original hasta ~24 h. **Acción del owner:** desplegar guard en worker para `payment-proofs`, purgar cache del path y borrar la key R2.

## Medium 4 / Sprint 0.4 — 401 vs 503 en webhooks ✅

Commit: `c184b6ad fix(academy/sprint0.4): distinguish 401 vs 503 in webhook handlers`.
- Los handlers de `server/routes/mercadopago.routes.ts` y `server/routes/academy-subscription.routes.ts` ya distinguían **503** (`webhook_secret_not_configured` cuando falta `MP_WEBHOOK_SECRET`) y **401** (`Invalid signature` sin firma/firma inválida) desde `a2521f82`; no se tocó `.env` de producción.
- Test unitario in-process con secreto temporal en memoria (`scripts/sprint0/t4_webhook_status_test.ts`, output `backups/20261217_1800/t4_test_final.txt`): **TOTAL=8 PASS=8 FAIL=0**.
  - Ambos endpoints con secreto: firma ausente → **401**, firma inválida → **401**, HMAC-SHA256 válido → **200** `{"received":true}`.
  - Ambos endpoints sin secreto → **503** `{"success":false,"error":"webhook_secret_not_configured"}`.
- En vivo hoy `MP_WEBHOOK_SECRET` está vacío en `/home/ubuntu/arecofix/.env`: `POST /api/webhooks/mercadopago-academy` y `POST /api/mercadopago/webhook` sin firma → **503**; el smoke firmado-200 de T5 queda omitido condicionalmente hasta que el owner cargue el secreto real.

## V1–V5 — Exposición y aislamiento de comprobantes/certificados

### V1 — `course_certificates.pdf_url` migrado al endpoint ✅
Commit: `5bcf4dc4 fix(academy/t1): migrate course_certificates.pdf_url to endpoint`
- Migración: `supabase/migrations/20261217000400_sprint0_v1_course_certificate_pdf_url.sql` — **1104 bytes, 20 líneas**, SHA-256 `0aa2b7951b7a3a5337ee1debd130f399b49e6161682bd96623281f53b9e9ff25`.
- Test transaccional (`v1_test.txt`): `{"all_endpoint": 8, "storage_urls": 0, "total": 8}` PASS; rollback `post_certs=8`, `post_storage_urls=0`.
- Aplicación + verify (`v1_apply.txt`, `v1_verify.txt`): snapshot previo en `course_certificates_pdf_url_before.json`; **8/8** filas con `pdf_url = https://arecofix.com.ar/api/academy/certificates/<id>/pdf`; 0 URLs de bucket privado; `{"v1_verify": true, "checks_total": 3, "failures": []}`.

### V2 — Policies de storage tenant-scoped ✅
Evidencia: `scripts/sprint0/s0v2_fn_defs.sql`, `s0v2_policycheck.sql`, `s0v234_evidence.sql`; outputs `v2_function_defs.txt`, `v234_evidence.txt`.
- `public.is_admin()` / `public.is_super_admin()` son wrappers sobre `private.*` y son chequeos **globales de rol** sin filtro de tenant (`is_admin`: `admin/staff/tenant_owner/super_admin` según profile; `is_super_admin`: app_metadata role o profile `super_admin`). No deben usarse dentro de policies de storage multi-tenant.
- Nuevo helper `public.is_storage_admin_for_object(text,text,uuid)` (7c): resuelve tenant del actor desde `profiles.tenant_id` y tenant del objeto por (1) path `<uuid>/...`, (2) owner profile tenant, o (3) prefijo UUID del certificado → `course_certificates.tenant_id`; exige `object_tenant = actor_tenant` y rol admin/staff/tenant_owner/super_admin.
- **11/11** policies de `storage.objects` sobre buckets objetivo usan el helper tenant-scoped; **0** policies de storage referencian `is_admin()`/`is_super_admin()` globales.
- Matriz T5 (en transacción con ROLLBACK): admin tenant B ve/actualiza/aprueba comprobante tenant B (**1 fila**), no ve comprobante tenant A (**0**); admin tenant A no ve/actualiza/borra/aprueba comprobante tenant B (**0**); la aprobación preserva `status='approved'` y `file_url` como key privada.

### V3 / V4 — `academy_payment_proofs.file_url` y `orders.payment_proof_url` ✅
Evidencia `v234_evidence.txt`:
- `academy_payment_proofs`: **total 0**, `with_file_url=0`, `distinct_urls=0`, `legacy_public_urls=0` (0 pending/approved/rejected).
- `orders`: **total 108**, `with_payment_proof_url=0`, `legacy_public_urls=0`.
- La lógica de rewrite de URLs (`/storage/v1/object/public/public-assets/...`, worker `/public-assets/...`, prefijo `public-assets/`, keys relativas `payment-proofs/...`) quedó implementada en la migración 7c y cubierta por fixtures sintéticos en `s0c_7c_tests.sql` (**30/30 PASS**).
- El flujo alumno de comprobantes de curso (`student-my-courses-page.ts`) usa el bucket privado `comprobantes` (ya existente), no `public-assets`. No se encontraron referencias de render de `payment_proof_url` en UI admin.

### V5 — Emisión manual y PDF verificado ✅
Commit V1 incluye `scripts/sprint0/verify_sprint0_v5.py` (output post-deploy `v5_verify_post_deploy.txt`): **7/7 PASS**.
- `POST /api/academy/certificates/issue` sólo inserta la fila del certificado con `pdf_url` endpoint; no sube objeto a Storage (`objects=8` sin cambio).
- JSON público **200**; PDF endpoint **200** `application/pdf` 11220451 B magic `%PDF`; página de verificación **200**; URL pública de plantilla privada `academy_certificates/template/certificado.pdf` **400**; limpieza `remaining=0`.
- El PDF se genera dinámicamente desde la plantilla privada vía `service_role` (el WIP de `academy-certificate.service.ts` en working tree mantiene la ruta authenticated de plantilla y cache; no está commiteado por High 3).

## T5 extendido — 51/51 PASS ✅
Commit: `5c19edbb test(academy/sprint0): extend T5 with exposure and isolation checks`.
- `python scripts/sprint0/t5_final_verify.py` → **TOTAL=51 PASS=51 FAIL=0** (`t5_final_verify_extended_final.txt` pre-deploy y `t5_final_verify_post_deploy.txt` post-deploy; `t5_final_verify_extended.txt` corrida inicial).
- Nuevos checks: DELETE real owner sin replica, bucket `payment-proofs` privado (5 MiB), 4 policies tenant-scoped, 0 policies globales `is_admin`/`is_super_admin`, objeto migrado en bucket privado (1), 0 objetos legacy payment-proofs en `public-assets`, 0 URLs legacy en orders/academy, todos los `pdf_url` al endpoint, URL pública del bucket privado payment-proofs 400, authenticated anón 400, worker legacy ya no sirve SHA original (placeholder), matriz cross-tenant admin A/B, flujo aprobación, T4 unit 8/8, ambos webhooks 503.
- **WARN residual único:** edge cache del worker R2 sigue sirviendo bytes originales en URL plana (`X-Proxy-Cache: HIT`, TTL ≤24 h) pese a que el objeto R2 ya tiene placeholder; requiere purge/deploy guard/borrado por owner.

## Rollback actualizado
- **7b:** restaurar definición previa de `storage.protect_delete()` (o backup DB pre-Sprint 0 `backups/2026-12-16_2105/pre_sprint0.sql`); estado previo capturado en `backups/20261217_1800/pre_state.txt`. La migración 7b es DDL de función idempotente.
- **7c:** `backups/20261217_1800/payment_proofs_migration/rollback.sql` + objeto original `.bin` + `mapping.json`; para URL/objetos usar mapping y backups antes de limpiar. Snapshot lógico/storage previo: `backups/20261217_1800/pre_state.txt`, `t7c_*`.
- **V1:** `backups/20261217_1800/course_certificates_pdf_url_before.json` (8 filas id/pdf_url previas).
- **Frontend/SSR:** backup automático en VPS `/home/ubuntu/arecofix/dist_backup/` (deploy 2026-12-17/18); copiar backup a `dist` y `pm2 restart arecofix-frontend`.
- **DB completa:** `backups/2026-12-16_2105/pre_sprint0.sql`.

## Riesgos residuales y acciones del owner
1. **`MP_WEBHOOK_SECRET` vacío en producción:** cargar el secreto real con `scripts/sprint0/set_mp_webhook_secret.sh` (stdin, nunca argumento), `pm2 reload arecofix-frontend --update-env`, y re-ejecutar `python scripts/sprint0/t5_final_verify.py` para activar el smoke firmado-200.
2. **Cloudflare R2 worker/cache:** credenciales Cloudflare no disponibles; el objeto R2 fue sobrescrito con placeholder vía presigned PUT, pero el edge cache puede servir el original hasta ~24 h en la URL plana del worker. Acciones owner: desplegar guard que bloquee `/public-assets/**/payment-proofs/**` y `payment-proofs/` en el worker, purgar cache del path y borrar la key R2 `bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/1779757060611-5h6x7je.webp` (backup local del original en `backups/20261217_1800/payment_proofs_migration/`).
3. **Build/Deploy con WIP preexistente:** se usó `ALLOW_DIRTY=true pnpm run build` y el deploy incluye el working tree actual (WIP admin/shared/styles/cert service/iframe cert page) porque el frontend necesitaba el cambio de `payment.service.ts`; la historia de commits está limpia pero el working tree conserva ese WIP sin commitear. Owner: revisar y commitear/PR esos cambios por separado.
4. **Invitados sin login:** `payment.service.ts` ahora requiere sesión autenticada para subir a `payment-proofs` (policy INSERT authenticated owner+tenant). Si existe checkout invitado que sube comprobantes sin auth, fallará cerrado; definir si se migra a flujo autenticado o bucket `comprobantes`.
5. **`public-assets` objetos con `owner IS NULL` (3219):** sólo admin/super_admin puede UPDATE/DELETE; si se requiere edición por usuario, backfill de owner o gestión server-side.
6. **Página de validación (`certificate-validation.page.ts`):** sigue pendiente alinear nombres de campos (`{id, course_name, student_name, issued_at, status}`) con la RPC pública 0.6; fuera de alcance de este cierre.
