-- Exposes only aggregate stock for an active product and active branches
-- belonging to that product's tenant. Direct table access remains unchanged.
BEGIN;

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

REVOKE ALL ON FUNCTION public.get_public_stock(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_stock(uuid, uuid) TO anon, authenticated;
COMMENT ON FUNCTION public.get_public_stock(uuid, uuid) IS
  'Public aggregate stock only. Owned by supabase_admin (BYPASSRLS); SECURITY DEFINER bypasses row policies, so tenant, product-active, branch-active, and stock-tenant predicates in this function are mandatory security boundaries. Review them before changing this function.';

COMMIT;
