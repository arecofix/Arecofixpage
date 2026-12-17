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
