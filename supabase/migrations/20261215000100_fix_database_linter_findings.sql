-- ============================================================================
-- Remediación de hallazgos del Supabase Database Linter (2026-12-15)
--
-- 1. `rls_disabled_in_public` (CRITICAL) en las tablas snapshot
--    _backup_products_gallery_20261210 y _backup_product_images_security_20261210.
--    Son respaldos de rollback, no datos de aplicación: se mueven al esquema
--    `private` (no expuesto por PostgREST) y se revocan los privilegios de
--    `anon` y `authenticated`. Los scripts de rollback fueron actualizados.
--
-- 2. `anon_security_definer_function_executable` y
--    `authenticated_security_definer_function_executable` en
--    public.get_public_stock / public.get_public_stock_batch.
--    La lógica (SECURITY DEFINER con los predicados de tenant) se mueve a
--    `private` y en `public` queda un wrapper SECURITY INVOKER con la misma
--    firma y contrato, por lo que el frontend no cambia. Mismo patrón que el
--    resto de RPCs sensibles (private.get_public_certificate_data, etc.).
--
-- 3. `auth_rls_initplan` en public.academy_payment_proofs (policy
--    academy_payment_proofs_insert): auth.uid()/auth.jwt() y
--    public.get_my_tenant() se envuelven en (select ...) para que se evalúen
--    una sola vez por consulta en lugar de una vez por fila.
--
-- Idempotente: seguro de re-ejecutar.
-- ============================================================================

BEGIN;

-- ─── 1. Snapshots de rollback fuera del esquema expuesto ─────────────────────
DO $backups$
BEGIN
  IF to_regclass('public._backup_products_gallery_20261210') IS NOT NULL
     AND to_regclass('private._backup_products_gallery_20261210') IS NULL THEN
    ALTER TABLE public._backup_products_gallery_20261210 SET SCHEMA private;
    RAISE NOTICE 'Movida _backup_products_gallery_20261210 a private.';
  END IF;

  IF to_regclass('public._backup_product_images_security_20261210') IS NOT NULL
     AND to_regclass('private._backup_product_images_security_20261210') IS NULL THEN
    ALTER TABLE public._backup_product_images_security_20261210 SET SCHEMA private;
    RAISE NOTICE 'Movida _backup_product_images_security_20261210 a private.';
  END IF;

  IF to_regclass('private._backup_products_gallery_20261210') IS NOT NULL THEN
    REVOKE ALL ON TABLE private._backup_products_gallery_20261210 FROM anon, authenticated;
    COMMENT ON TABLE private._backup_products_gallery_20261210 IS
      'Snapshot de products.image_urls previo a 20261210000100. Sólo para rollback manual por psql; no exponer vía API.';
  END IF;

  IF to_regclass('private._backup_product_images_security_20261210') IS NOT NULL THEN
    REVOKE ALL ON TABLE private._backup_product_images_security_20261210 FROM anon, authenticated;
    COMMENT ON TABLE private._backup_product_images_security_20261210 IS
      'Snapshot de policies/grants de product_images previo a 20261210000200. Sólo para rollback manual por psql; no exponer vía API.';
  END IF;
END
$backups$;

-- ─── 2. RPCs de stock público: definer en private, wrapper invoker en public ─
-- Misma firma, mismo resultado y mismos predicados de seguridad que
-- 20261209000100_public_stock_rpc.sql. Los predicados de tenant/producto/
-- sucursal siguen siendo la frontera de seguridad dentro de la función
-- DEFINER; no moverlos a políticas RLS.
CREATE OR REPLACE FUNCTION private.get_public_stock(
  p_product_id uuid,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(
  product_id uuid,
  branch_id uuid,
  total_quantity bigint,
  in_stock boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT
    p.id AS product_id,
    p_branch_id AS branch_id,
    COALESCE(SUM(s.quantity), 0)::bigint AS total_quantity,
    COALESCE(SUM(s.quantity), 0) > 0 AS in_stock
  FROM public.products AS p
  LEFT JOIN public.product_stock_per_branch AS s
    ON s.product_id = p.id
   AND s.tenant_id = p.tenant_id
   AND (p_branch_id IS NULL OR s.branch_id = p_branch_id)
   AND EXISTS (
     SELECT 1
     FROM public.branches AS stock_branch
     WHERE stock_branch.id = s.branch_id
       AND stock_branch.tenant_id = p.tenant_id
       AND stock_branch.is_active = true
   )
  WHERE p.id = p_product_id
    AND p.is_active = true
    AND p.deleted_at IS NULL
    AND (
      p_branch_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.branches AS requested_branch
        WHERE requested_branch.id = p_branch_id
          AND requested_branch.tenant_id = p.tenant_id
          AND requested_branch.is_active = true
      )
    )
  GROUP BY p.id;
$function$;

REVOKE ALL ON FUNCTION private.get_public_stock(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.get_public_stock(uuid, uuid) FROM service_role;
GRANT EXECUTE ON FUNCTION private.get_public_stock(uuid, uuid) TO anon, authenticated;

COMMENT ON FUNCTION private.get_public_stock(uuid, uuid) IS
  'Implementación SECURITY DEFINER del stock público agregado. Los predicados de tenant, producto activo, sucursal activa y tenant del stock son la frontera de seguridad: revisarlos antes de modificarla.';

CREATE OR REPLACE FUNCTION public.get_public_stock(
  p_product_id uuid,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(
  product_id uuid,
  branch_id uuid,
  total_quantity bigint,
  in_stock boolean
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
  SELECT *
  FROM private.get_public_stock(p_product_id, p_branch_id);
$function$;

REVOKE ALL ON FUNCTION public.get_public_stock(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_stock(uuid, uuid) FROM service_role;
GRANT EXECUTE ON FUNCTION public.get_public_stock(uuid, uuid) TO anon, authenticated;

COMMENT ON FUNCTION public.get_public_stock(uuid, uuid) IS
  'Wrapper SECURITY INVOKER del stock público (ver private.get_public_stock). Se mantiene en public para que /rest/v1/rpc/get_public_stock siga disponible.';

CREATE OR REPLACE FUNCTION private.get_public_stock_batch(
  p_product_ids uuid[],
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(
  product_id uuid,
  branch_id uuid,
  total_quantity bigint,
  in_stock boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT stock.product_id, stock.branch_id, stock.total_quantity, stock.in_stock
  FROM (
    SELECT DISTINCT requested.product_id
    FROM unnest(COALESCE(p_product_ids, ARRAY[]::uuid[])) AS requested(product_id)
    WHERE requested.product_id IS NOT NULL
  ) AS requested
  CROSS JOIN LATERAL private.get_public_stock(requested.product_id, p_branch_id) AS stock;
$function$;

REVOKE ALL ON FUNCTION private.get_public_stock_batch(uuid[], uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.get_public_stock_batch(uuid[], uuid) FROM service_role;
GRANT EXECUTE ON FUNCTION private.get_public_stock_batch(uuid[], uuid) TO anon, authenticated;

COMMENT ON FUNCTION private.get_public_stock_batch(uuid[], uuid) IS
  'Implementación SECURITY DEFINER del stock público por lote. Delega cada producto en private.get_public_stock.';

CREATE OR REPLACE FUNCTION public.get_public_stock_batch(
  p_product_ids uuid[],
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(
  product_id uuid,
  branch_id uuid,
  total_quantity bigint,
  in_stock boolean
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
  SELECT *
  FROM private.get_public_stock_batch(p_product_ids, p_branch_id);
$function$;

REVOKE ALL ON FUNCTION public.get_public_stock_batch(uuid[], uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_stock_batch(uuid[], uuid) FROM service_role;
GRANT EXECUTE ON FUNCTION public.get_public_stock_batch(uuid[], uuid) TO anon, authenticated;

COMMENT ON FUNCTION public.get_public_stock_batch(uuid[], uuid) IS
  'Wrapper SECURITY INVOKER del stock público por lote (ver private.get_public_stock_batch). Se mantiene en public para /rest/v1/rpc/get_public_stock_batch.';

-- ─── 3. academy_payment_proofs: InitPlan para auth.*() ───────────────────────
DROP POLICY IF EXISTS "academy_payment_proofs_insert" ON public.academy_payment_proofs;
CREATE POLICY "academy_payment_proofs_insert" ON public.academy_payment_proofs
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND tenant_id = (SELECT public.get_my_tenant())
    AND amount IS NOT NULL
    AND amount > 0
    AND EXISTS (
      SELECT 1
      FROM public.course_enrollments AS enrollment
      WHERE enrollment.id = academy_payment_proofs.enrollment_id
        -- Calificado a propósito (ver 20261211000200): sin el prefijo,
        -- `tenant_id` se resuelve contra la subconsulta y la comparación
        -- sería siempre cierta.
        AND enrollment.tenant_id = academy_payment_proofs.tenant_id
        AND (
          enrollment.user_id = (SELECT auth.uid())
          OR (
            enrollment.user_id IS NULL
            AND lower(enrollment.email) = lower(COALESCE(((SELECT auth.jwt()) ->> 'email'), ''))
          )
        )
    )
  );

-- ─── Verificación ────────────────────────────────────────────────────────────
DO $verify$
DECLARE
  v_definer boolean;
BEGIN
  IF to_regclass('public._backup_products_gallery_20261210') IS NOT NULL
     OR to_regclass('public._backup_product_images_security_20261210') IS NOT NULL THEN
    RAISE EXCEPTION 'Quedan tablas snapshot en el esquema public';
  END IF;

  SELECT prosecdef INTO v_definer FROM pg_proc WHERE oid = 'public.get_public_stock(uuid,uuid)'::regprocedure;
  IF v_definer THEN
    RAISE EXCEPTION 'public.get_public_stock debe ser SECURITY INVOKER';
  END IF;

  SELECT prosecdef INTO v_definer FROM pg_proc WHERE oid = 'public.get_public_stock_batch(uuid[],uuid)'::regprocedure;
  IF v_definer THEN
    RAISE EXCEPTION 'public.get_public_stock_batch debe ser SECURITY INVOKER';
  END IF;

  IF NOT has_function_privilege('anon', 'public.get_public_stock(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_stock_batch(uuid[],uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Faltan grants de EXECUTE para los wrappers públicos';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'academy_payment_proofs'
      AND p.polname = 'academy_payment_proofs_insert'
      -- pg_get_expr puede mostrar `auth.uid()` o `uid()` según el search_path
      -- de la sesión, por eso la verificación acepta ambas formas.
      AND pg_get_expr(p.polwithcheck, p.polrelid) ~* '\(\s*SELECT\s+(auth\.)?uid\(\)'
  ) THEN
    RAISE EXCEPTION 'La policy academy_payment_proofs_insert no usa (select auth.uid())';
  END IF;

  RAISE NOTICE 'Linter: snapshots en private, wrappers invoker creados, policy con InitPlan.';
END
$verify$;

COMMIT;

-- PostgREST cachea el esquema: forzar recarga para publicar los wrappers.
NOTIFY pgrst, 'reload schema';
