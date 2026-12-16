-- Manual rollback only. Restores the former public read policy and anonymous
-- grants recorded in private._backup_product_images_security_20261210.
-- This intentionally reopens public reads; review that exposure before running.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.product_images IN ACCESS EXCLUSIVE MODE;

DO $verify_backup$
BEGIN
  IF to_regclass('private._backup_product_images_security_20261210') IS NULL THEN
    RAISE EXCEPTION 'Product image security backup table is missing';
  END IF;
END
$verify_backup$;

DROP POLICY IF EXISTS pi_select ON public.product_images;
CREATE POLICY pi_select ON public.product_images
  FOR SELECT TO public
  USING (
    EXISTS (
      SELECT 1 FROM public.tenants t
      WHERE t.id = product_images.tenant_id AND t.is_active = true
    )
    OR tenant_id = get_current_tenant_id()
    OR is_super_admin()
  );

DO $restore_anon_grants_and_comment$
DECLARE
  v_row record;
  v_comment text;
  v_privilege text;
  v_grant_option text;
BEGIN
  FOR v_row IN
    SELECT definition
    FROM private._backup_product_images_security_20261210
    WHERE record_type = 'grant'
      AND definition->>'grantee' = 'anon'
  LOOP
    v_privilege := v_row.definition->>'privilege_type';
    IF v_privilege NOT IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER') THEN
      RAISE EXCEPTION 'Unexpected saved grant privilege: %', v_privilege;
    END IF;
    v_grant_option := CASE
      WHEN v_row.definition->>'is_grantable' = 'YES' THEN ' WITH GRANT OPTION'
      ELSE ''
    END;
    EXECUTE format('GRANT %s ON TABLE public.product_images TO %I%s', v_privilege, 'anon', v_grant_option);
  END LOOP;

  SELECT definition->>'comment' INTO v_comment
  FROM private._backup_product_images_security_20261210
  WHERE record_type = 'table' AND record_name = 'comment';
  IF v_comment IS NULL THEN
    COMMENT ON TABLE public.product_images IS NULL;
  ELSE
    EXECUTE format('COMMENT ON TABLE public.product_images IS %L', v_comment);
  END IF;
END
$restore_anon_grants_and_comment$;
COMMIT;
