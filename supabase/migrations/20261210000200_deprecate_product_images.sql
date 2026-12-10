-- Deprecate product_images while retaining the empty table for compatibility.
-- Remove anonymous access and restrict any remaining authenticated reads to the
-- caller's tenant. products.image_url + products.gallery_urls are canonical.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.product_images IN ACCESS EXCLUSIVE MODE;

CREATE TABLE public._backup_product_images_security_20261210 AS
SELECT
  'policy'::text AS record_type,
  policyname AS record_name,
  jsonb_build_object(
    'permissive', permissive,
    'roles', roles,
    'cmd', cmd,
    'qual', qual,
    'with_check', with_check
  ) AS definition
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'product_images'
UNION ALL
SELECT
  'grant'::text,
  grantee || ':' || privilege_type,
  jsonb_build_object(
    'grantee', grantee,
    'privilege_type', privilege_type,
    'is_grantable', is_grantable
  )
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'product_images'
UNION ALL
SELECT
  'table'::text,
  'comment',
  jsonb_build_object(
    'comment', obj_description('public.product_images'::regclass, 'pg_class'),
    'rls_enabled', c.relrowsecurity,
    'rls_forced', c.relforcerowsecurity
  )
FROM pg_class AS c
WHERE c.oid = 'public.product_images'::regclass;

DO $verify_backup$
DECLARE
  v_policy_count bigint;
  v_grant_count bigint;
BEGIN
  SELECT COUNT(*) INTO v_policy_count
  FROM public._backup_product_images_security_20261210
  WHERE record_type = 'policy';
  SELECT COUNT(*) INTO v_grant_count
  FROM public._backup_product_images_security_20261210
  WHERE record_type = 'grant';
  IF v_policy_count = 0 OR v_grant_count = 0 THEN
    RAISE EXCEPTION 'Product image security backup is incomplete (policies %, grants %)',
      v_policy_count, v_grant_count;
  END IF;
  RAISE NOTICE 'product_images security backup rows: policies %, grants %',
    v_policy_count, v_grant_count;
END
$verify_backup$;

REVOKE ALL PRIVILEGES ON TABLE public.product_images FROM anon;
DROP POLICY IF EXISTS pi_select ON public.product_images;
CREATE POLICY pi_select ON public.product_images
  FOR SELECT TO authenticated
  USING (tenant_id = get_current_tenant_id() OR is_super_admin());
COMMENT ON TABLE public.product_images IS
  'DEPRECATED: no application consumers; use products.image_url and products.gallery_urls as the product image source of truth.';

DO $verify_deprecation$
DECLARE
  v_anon_select boolean;
  v_anon_insert boolean;
  v_anon_update boolean;
  v_anon_delete boolean;
  v_anon_other_privileges boolean;
  v_public_policy_count bigint;
  v_wrong_select_count bigint;
BEGIN
  SELECT has_table_privilege('anon', 'public.product_images', 'SELECT'),
         has_table_privilege('anon', 'public.product_images', 'INSERT'),
         has_table_privilege('anon', 'public.product_images', 'UPDATE'),
         has_table_privilege('anon', 'public.product_images', 'DELETE')
  INTO v_anon_select, v_anon_insert, v_anon_update, v_anon_delete;

  SELECT has_table_privilege('anon', 'public.product_images', 'TRUNCATE')
      OR has_table_privilege('anon', 'public.product_images', 'REFERENCES')
      OR has_table_privilege('anon', 'public.product_images', 'TRIGGER')
  INTO v_anon_other_privileges;

  SELECT COUNT(*) INTO v_public_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'product_images'
    AND 'public' = ANY(roles);

  SELECT COUNT(*) INTO v_wrong_select_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'product_images'
    AND policyname = 'pi_select'
    AND NOT ('authenticated' = ANY(roles));

  IF v_anon_select OR v_anon_insert OR v_anon_update OR v_anon_delete OR v_anon_other_privileges
     OR v_public_policy_count <> 0 OR v_wrong_select_count <> 0 THEN
    RAISE EXCEPTION 'product_images deprecation verification failed';
  END IF;
END
$verify_deprecation$;

COMMIT;
