-- A5 runbook. DO NOT execute until the migrated frontend is deployed and
-- storefront, guest cart, checkout, and admin stock flows pass in production.
-- This script is intentionally a prepared runbook, not an applied migration.

-- Step 1: create durable logical backups outside the revocation transaction.
CREATE TABLE public._backup_policies_stock_20261210 AS
SELECT *
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'product_stock_per_branch';

CREATE TABLE public._backup_grants_stock_20261210 AS
SELECT grantee, privilege_type, is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'product_stock_per_branch';

-- Step 2: remove only the public SELECT policy and anon SELECT grant.
BEGIN;
DROP POLICY "Public View - Stock" ON public.product_stock_per_branch;
REVOKE SELECT ON public.product_stock_per_branch FROM anon;

DO $verify$
BEGIN
  IF has_table_privilege('anon', 'public.product_stock_per_branch', 'SELECT') THEN
    RAISE EXCEPTION 'A5 verification failed: anon retains SELECT';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.product_stock_per_branch', 'SELECT') THEN
    RAISE EXCEPTION 'A5 verification failed: authenticated lost SELECT grant';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_stock_per_branch'
      AND policyname = 'Stock_Tenant_Isolation'
      AND 'authenticated' = ANY(roles)
  ) THEN
    RAISE EXCEPTION 'A5 verification failed: authenticated tenant policy missing';
  END IF;
END
$verify$;
COMMIT;

-- Step 3: run after COMMIT in a new session and via PostgREST.
-- As anon, raw SELECT must fail/return zero and both RPCs must return 200:
--   SET LOCAL ROLE anon;
--   SELECT COUNT(*) FROM public.product_stock_per_branch;
--   SELECT * FROM public.get_public_stock('<active-product-uuid>', NULL);
--   SELECT * FROM public.get_public_stock_batch(ARRAY['<active-product-uuid>']::uuid[], NULL);
-- Verify authenticated tenant reads and public listing/cart/checkout/admin flows.

-- Rollback if post-deploy checks fail:
--   CREATE POLICY "Public View - Stock" ON public.product_stock_per_branch
--     FOR SELECT TO anon, authenticated USING (tenant_id IS NOT NULL);
--   GRANT SELECT ON public.product_stock_per_branch TO anon;
-- Keep the backup tables until the incident is closed.
