-- Batch counterpart to get_public_stock to avoid one HTTP request per product.
BEGIN;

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
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  SELECT stock.product_id, stock.branch_id, stock.total_quantity, stock.in_stock
  FROM (
    SELECT DISTINCT requested.product_id
    FROM unnest(COALESCE(p_product_ids, ARRAY[]::uuid[])) AS requested(product_id)
    WHERE requested.product_id IS NOT NULL
  ) AS requested
  CROSS JOIN LATERAL public.get_public_stock(requested.product_id, p_branch_id) AS stock;
$function$;

REVOKE ALL ON FUNCTION public.get_public_stock_batch(uuid[], uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_stock_batch(uuid[], uuid) TO anon, authenticated;
COMMENT ON FUNCTION public.get_public_stock_batch(uuid[], uuid) IS
  'Batch public aggregate stock only. Owned by supabase_admin (BYPASSRLS); SECURITY DEFINER bypasses row policies, so isolation relies on the filters in get_public_stock. Keep this function aligned with that function and run the tenant-isolation regression test after changes.';

COMMIT;
