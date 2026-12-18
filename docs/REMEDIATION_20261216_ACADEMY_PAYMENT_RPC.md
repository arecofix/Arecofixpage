# Remediación RPCs de pagos de Academia — 2026-12-16

Migración aplicada en producción: `supabase/migrations/20261216000100_restore_academy_payment_rpc_access.sql`.

## Causa del 403

`20261108000000_fix_linter_and_invoices_created_at.sql` revocó `EXECUTE` sobre
`register_academy_payment`, `register_enrollment_payment` y `void_academy_payment`
para `anon` y `authenticated`, dejándolas solo para `service_role`. La página
`/admin/courses/subscriptions` invoca `register_academy_payment` y
`void_academy_payment` directamente con el JWT del usuario, por lo que
PostgREST/Kong respondía `403`.

## Solución

Se siguió el patrón R3/R4 usado por el resto de RPCs de negocio:

- Implementaciones `SECURITY DEFINER` movidas a `private`:
  `private.register_academy_payment` y `private.void_academy_payment`.
- Autorización explícita por tenant dentro de las funciones:
  `admin` / `tenant_owner` del tenant, `staff` del tenant vía `is_admin()`,
  `super_admin`, y `service_role` para backend. Un usuario autenticado común o
  un admin de otro tenant recibe `42501`.
- `auth.uid()` se fuerza como `created_by` / `changed_by` para llamadas
  autenticadas (se ignora `p_created_by` / `p_user_id_admin` spoofeado).
- Wrappers `SECURITY INVOKER` en `public` para `register_academy_payment` y
  `void_academy_payment`, con `EXECUTE` solo para `authenticated` y
  `service_role` (`anon` sin privilegios).
- `public.register_enrollment_payment` (alias sin uso en la app, propiedad de
  `supabase_admin`) queda intacto y solo para `service_role`.

## Bugs latentes corregidos en `void_academy_payment`

La definición original de producción fallaba al anular un pago porque:

1. Actualizaba `academy_payments.updated_at`, columna que no existe.
2. Referenciaba `v_payment.payment_method`, columna inexistente; la columna real
   es `payment_method_id`.

Ambos se corrigieron en la nueva implementación `private.void_academy_payment`.

## Verificación

Pruebas ejecutadas en producción dentro de una transacción con `ROLLBACK`
(confirmado: `academy_payments` quedó con 1 fila original y la matrícula de
prueba sin cambios):

- Admin del mismo tenant: `register_academy_payment` y `void_academy_payment` OK,
  incluyendo actualización de matrícula, `cash_movements` y `audit_logs`.
- Super admin: registro OK.
- Admin de otro tenant y usuario regular: bloqueados con `42501`.
- JWT `authenticated` sin `sub`: bloqueado con `42501`.
- `service_role`: registro OK.
- `anon`: `42501 permission denied for function register_academy_payment`.
- Grants verificados: `authenticated` y `service_role` sí; `anon` no; wrappers
  `prosecdef = false`, implementaciones en `private` con `prosecdef = true`.

Backup previo en el VPS:
`/home/ubuntu/backups/20261216-academy-payment-rpc/{functions_before.sql,acl_before.txt}`.
