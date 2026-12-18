# Remediación Database Linter — 2026-12-15

Migración aplicada: `supabase/migrations/20261215000100_fix_database_linter_findings.sql`.

## Hallazgos corregidos

| Lint | Nivel | Objeto | Corrección |
| --- | --- | --- | --- |
| `rls_disabled_in_public` | ERROR | `public._backup_products_gallery_20261210` | Movida a `private` + `REVOKE ALL` a `anon`/`authenticated` |
| `rls_disabled_in_public` | ERROR | `public._backup_product_images_security_20261210` | Movida a `private` + `REVOKE ALL` a `anon`/`authenticated` |
| `anon_security_definer_function_executable` | WARN | `public.get_public_stock(uuid, uuid)` | Implementación movida a `private`, wrapper `SECURITY INVOKER` en `public` |
| `authenticated_security_definer_function_executable` | WARN | `public.get_public_stock(uuid, uuid)` | Idem |
| `anon_security_definer_function_executable` | WARN | `public.get_public_stock_batch(uuid[], uuid)` | Idem |
| `authenticated_security_definer_function_executable` | WARN | `public.get_public_stock_batch(uuid[], uuid)` | Idem |
| `auth_rls_initplan` | WARN | policy `academy_payment_proofs_insert` | `auth.uid()`, `auth.jwt()` y `public.get_my_tenant()` envueltos en `(select ...)` |

## Decisiones

- **Snapshots de rollback**: no son datos de aplicación y no deben estar en un esquema
  expuesto por PostgREST. Se mueven a `private` conservando filas y datos. Los scripts
  `supabase/operations/rollback_*_20261210.sql` y `docs/database/product-media.md`
  fueron actualizados para apuntar a `private`. Se ejecutan como owner/superusuario,
  que no se ve afectado por RLS.
- **RPCs de stock público**: el contrato de la API (`/rest/v1/rpc/get_public_stock*`)
  no cambia. Los predicados de tenant/producto/sucursal siguen siendo la frontera de
  seguridad dentro de la función `SECURITY DEFINER`, ahora en `private`. El wrapper
  `public` es `SECURITY INVOKER` y sólo delega, por lo que el linter deja de marcar
  funciones `SECURITY DEFINER` ejecutables desde el esquema expuesto. Es el mismo
  patrón usado por R3/R4 (`private.get_public_certificate_data`, `private.get_my_tenant`, etc.).
- Se quitó `EXECUTE` a `service_role` en ambos RPC, alineado con
  `supabase/tests/public_stock_rpc_staging_assertions.sql` (el grant había derivado).

## Verificación (producción, 2026-12-15)

- `SET ROLE anon` + `get_public_stock`/`get_public_stock_batch`: mismos resultados que
  antes del cambio (`total_quantity = 2`, `in_stock = true`); sucursal inexistente y
  lote vacío devuelven 0 filas.
- `SET ROLE authenticated`: ejecuta correctamente.
- `SET ROLE service_role`: `permission denied for function get_public_stock_batch`.
- `POST https://db.arecofix.com.ar/rest/v1/rpc/get_public_stock_batch` con anon key: 200
  con los datos esperados. `.../rpc/get_public_stock`: 200.
- Consultas equivalentes al linter: 0 tablas sin RLS accesibles en `public`/`storage`/`graphql_public`/`zarx`,
  0 funciones `SECURITY DEFINER` ejecutables por `anon`/`authenticated` en esquemas expuestos,
  0 policies con `auth.*()` sin `InitPlan`.

## Storage: archivos faltantes y objetos huérfanos (mismo día)

El volumen de storage (`/home/ubuntu/arecofix/supabase/docker/volumes/storage`) fue
recreado el 2026-11-18: sólo sobrevivió `public-assets`. Quedaron 51 filas en
`storage.objects` apuntando a archivos inexistentes, que Storage respondía como
**500** (`ENOENT`/`ENOTDIR` sobre `.../stub/stub/<bucket>/<key>/<version>`).

- **Restaurado**: `academy_certificates/template/certificado.pdf` desde
  `supabase/functions/generate-certificate/certificado.pdf` (11.223.818 bytes, md5
  idéntico) usando la Storage API con `service_role` (no copia directa al volumen:
  el backend guarda metadata en xattrs y layout `<key>/<version>`).
- **Regenerados y re-subidos**: los 7 certificados con fila en `course_certificates`
  (`cf9f3591`, `6625b199`, `df9dad75`, `c009ba59`, `6d8c0ab1`, `7e1d151e`, `d491579e`),
  descargando `/api/academy/certificates/:id/pdf` y subiéndolos a
  `academy_certificates/<code>.pdf`. Se corrigió además `course_certificates.pdf_url`,
  que apuntaba al dominio muerto `api.arecofix.com.ar`, a
  `https://arecofix.com.ar/api/academy/certificates/<id>/pdf`.
- **Eliminados**: 43 objetos huérfanos (24 de `academy_certificates`, 19 de
  `repair-images`) mediante `DELETE /storage/v1/object/...`. El borrado directo por SQL
  está bloqueado por el trigger `storage.protect_delete()`. Listado completo en
  `docs/assets/db/orphan_storage_objects_deleted_20261215.tsv`.
- Resultado: `academy_certificates` = 8 objetos (7 certificados + plantilla), todos 200;
  `repair-images` = 0; los enlaces muertos pasan de 500 a 400 `NoSuchKey`.
- **2026-12-16 — `repair_images`**: se verificó archivo por archivo. Las 7 filas con URL
  `worker.arecofix.com.ar/public-assets/...` funcionan (200, las sirve el Worker). Las 5
  filas que apuntaban a `api.arecofix.com.ar/repair-images/...` tenían el archivo
  irrecuperable (búsqueda en todo el disco sin copias) y se eliminaron; respaldo en
  `docs/assets/db/repair_images_deleted_20261216.csv`. `repair_images` queda con 7 filas,
  todas con URL operativa, 0 referencias muertas.

## Rollback

```sql
-- Reponer las funciones en public (versiones originales) y borrar los wrappers.
-- 20261209000100_public_stock_rpc.sql y 20261209000200_public_stock_batch_rpc.sql
-- son idempotentes: reejecutarlos restaura la versión SECURITY DEFINER en public.

-- Snapshots de vuelta a public (sólo si se necesita explícitamente):
ALTER TABLE private._backup_products_gallery_20261210 SET SCHEMA public;
ALTER TABLE private._backup_product_images_security_20261210 SET SCHEMA public;
```

> Nota: volver a mover los snapshots a `public` reintroduce el hallazgo CRITICAL
> `rls_disabled_in_public` si no se habilita RLS o no se revocan los grants.
