\pset pager off
CREATE TEMP TABLE t7c_results (name text PRIMARY KEY, ok boolean NOT NULL, detail text);
GRANT INSERT, SELECT ON t7c_results TO anon, authenticated;

-- ── bucket / helper / policies ───────────────────────────────────────────────
INSERT INTO t7c_results
SELECT 'bucket_payment_proofs_private',
       coalesce((SELECT public = false AND file_size_limit = 5242880
                 FROM storage.buckets WHERE id = 'payment-proofs'), false),
       coalesce((SELECT 'public=' || public::text || ' limit=' || coalesce(file_size_limit::text, 'null')
                 FROM storage.buckets WHERE id = 'payment-proofs'), 'missing');

INSERT INTO t7c_results
SELECT 'helper_is_storage_admin_for_object_exists',
       to_regprocedure('public.is_storage_admin_for_object(text,text,uuid)') IS NOT NULL,
       'to_regprocedure';

INSERT INTO t7c_results
SELECT 'no_global_admin_checks_left_in_storage_policies',
       NOT EXISTS (
         SELECT 1 FROM pg_policies
         WHERE schemaname = 'storage' AND tablename = 'objects'
           AND (coalesce(qual, '') ~* '(^|[^_])is_admin\s*\('
                OR coalesce(with_check, '') ~* '(^|[^_])is_admin\s*\('
                OR coalesce(qual, '') ~* '(^|[^_])is_super_admin\s*\('
                OR coalesce(with_check, '') ~* '(^|[^_])is_super_admin\s*\(')
       ),
       'policies still using global is_admin()/is_super_admin()';

INSERT INTO t7c_results
SELECT 'payment_proofs_4_policies_present',
       (SELECT count(*) FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname IN ('payment_proofs_insert_own',
                             'payment_proofs_select_own_or_admin',
                             'payment_proofs_update_own_or_admin',
                             'payment_proofs_delete_own_or_admin')) = 4,
       'expected 4';

INSERT INTO t7c_results
SELECT 'payment_proofs_policies_use_tenant_helper',
       (SELECT count(*) FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname LIKE 'payment_proofs_%'
          AND (coalesce(qual, '') || coalesce(with_check, '')) ILIKE '%is_storage_admin_for_object%') = 4,
       'expected 4 referencing helper';

-- ── helper tenant matrix ─────────────────────────────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"3d027aa6-d59a-4b04-aa38-38c8d263c877","role":"authenticated"}', true);
SET ROLE authenticated;
INSERT INTO t7c_results VALUES
  ('helper_adminA_same_tenant_payment_proof',
   public.is_storage_admin_for_object('payment-proofs',
     '550e8400-e29b-41d4-a716-446655440000/payment-proofs/x.webp', NULL),
   'tenant A admin -> tenant A proof'),
  ('helper_adminA_cross_tenant_payment_proof_denied',
   NOT public.is_storage_admin_for_object('payment-proofs',
     'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/x.webp', NULL),
   'tenant A admin -> tenant B proof'),
  ('helper_adminA_cross_tenant_certificate_denied',
   NOT public.is_storage_admin_for_object('academy_certificates',
     '6625b199.pdf', NULL),
   'tenant A admin -> tenant B certificate'),
  ('helper_adminA_certificate_template_denied',
   NOT public.is_storage_admin_for_object('academy_certificates',
     'template/certificado.pdf', NULL),
   'template has no tenant');
RESET ROLE;

SELECT set_config('request.jwt.claims',
  '{"sub":"147d8218-5720-4f4b-8b03-363a70ade514","role":"authenticated"}', true);
SET ROLE authenticated;
INSERT INTO t7c_results VALUES
  ('helper_adminB_same_tenant_payment_proof',
   public.is_storage_admin_for_object('payment-proofs',
     'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/x.webp', NULL),
   'tenant B admin -> tenant B proof'),
  ('helper_adminB_cross_tenant_payment_proof_denied',
   NOT public.is_storage_admin_for_object('payment-proofs',
     '550e8400-e29b-41d4-a716-446655440000/payment-proofs/x.webp', NULL),
   'tenant B admin -> tenant A proof'),
  ('helper_adminB_same_tenant_certificate',
   public.is_storage_admin_for_object('academy_certificates',
     '6625b199.pdf', NULL),
   'certificate prefix -> tenant B');
RESET ROLE;

SELECT set_config('request.jwt.claims',
  '{"sub":"9da10a3a-e000-4a5e-8671-4f4c55266dbe","role":"authenticated"}', true);
SET ROLE authenticated;
INSERT INTO t7c_results VALUES
  ('helper_super_adminB_cross_tenant_payment_proof_denied',
   NOT public.is_storage_admin_for_object('payment-proofs',
     '550e8400-e29b-41d4-a716-446655440000/payment-proofs/x.webp', NULL),
   'super_admin is tenant-bound for storage'),
  ('helper_super_adminB_same_tenant_payment_proof',
   public.is_storage_admin_for_object('payment-proofs',
     'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/x.webp', NULL),
   'tenant B super_admin -> tenant B proof');
RESET ROLE;

SELECT set_config('request.jwt.claims',
  '{"sub":"5f6f311f-009e-45d1-af64-09c06b7b219f","role":"authenticated"}', true);
SET ROLE authenticated;
INSERT INTO t7c_results VALUES
  ('helper_regular_user_not_admin',
   NOT public.is_storage_admin_for_object('payment-proofs',
     'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/x.webp', NULL),
   'role user is not admin');
RESET ROLE;

-- ── synthetic objects for RLS tests ──────────────────────────────────────────
INSERT INTO storage.objects (id, bucket_id, name, owner) VALUES
  ('b0000001-0000-4000-8000-000000000001', 'payment-proofs',
   'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/7c-test-owned-by-adminB.webp',
   '147d8218-5720-4f4b-8b03-363a70ade514'),
  ('b0000002-0000-4000-8000-000000000002', 'payment-proofs',
   'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/7c-test-owned-by-userB.webp',
   '5f6f311f-009e-45d1-af64-09c06b7b219f'),
  ('a0000001-0000-4000-8000-000000000001', 'payment-proofs',
   '550e8400-e29b-41d4-a716-446655440000/payment-proofs/7c-test-owned-by-adminA.webp',
   '3d027aa6-d59a-4b04-aa38-38c8d263c877');

-- ── tenant A admin cannot read/modify tenant B ───────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"3d027aa6-d59a-4b04-aa38-38c8d263c877","role":"authenticated"}', true);
SET ROLE authenticated;
INSERT INTO t7c_results VALUES
  ('adminA_sees_only_own_tenant_proof',
   (SELECT count(*) FROM storage.objects WHERE bucket_id = 'payment-proofs') = 1,
   'visible=' || (SELECT count(*) FROM storage.objects WHERE bucket_id = 'payment-proofs')),
  ('adminA_cannot_select_tenantB_proofs',
   (SELECT count(*) FROM storage.objects
    WHERE bucket_id = 'payment-proofs'
      AND name LIKE 'bba26ccd-59ce-471c-aac0-4c1f5513de3b/%') = 0,
   'tenant B rows visible to tenant A admin');
DO $$
DECLARE n integer;
BEGIN
  UPDATE storage.objects SET metadata = '{"t7c":"denied"}'::jsonb
  WHERE id = 'b0000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t7c_results VALUES
    ('adminA_cannot_update_tenantB_proof', n = 0, 'rows=' || n);
END $$;
DO $$
DECLARE n integer;
BEGIN
  DELETE FROM storage.objects
  WHERE id = 'b0000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t7c_results VALUES
    ('adminA_cannot_delete_tenantB_proof', n = 0, 'rows=' || n);
END $$;
INSERT INTO t7c_results VALUES
  ('adminA_cannot_select_tenantB_certificates',
   (SELECT count(*) FROM storage.objects WHERE bucket_id = 'academy_certificates') = 0,
   'visible certs=' || (SELECT count(*) FROM storage.objects WHERE bucket_id = 'academy_certificates'));
RESET ROLE;

-- ── tenant B admin can read/modify its own tenant ────────────────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"147d8218-5720-4f4b-8b03-363a70ade514","role":"authenticated"}', true);
SET ROLE authenticated;
INSERT INTO t7c_results VALUES
  ('adminB_sees_two_own_tenant_proofs',
   (SELECT count(*) FROM storage.objects WHERE bucket_id = 'payment-proofs') = 2,
   'visible=' || (SELECT count(*) FROM storage.objects WHERE bucket_id = 'payment-proofs')),
  ('adminB_sees_7_tenant_certificate_pdfs_template_hidden',
   (SELECT count(*) FROM storage.objects WHERE bucket_id = 'academy_certificates') = 7,
   'visible certs=' || (SELECT count(*) FROM storage.objects WHERE bucket_id = 'academy_certificates'));
DO $$
DECLARE n integer;
BEGIN
  UPDATE storage.objects SET metadata = '{"t7c":"allowed"}'::jsonb
  WHERE id = 'b0000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t7c_results VALUES
    ('adminB_can_update_tenantB_proof', n = 1, 'rows=' || n);
END $$;
DO $$
DECLARE n integer;
BEGIN
  DELETE FROM storage.objects
  WHERE id = 'b0000002-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t7c_results VALUES
    ('adminB_can_delete_tenantB_proof', n = 1, 'rows=' || n);
END $$;
RESET ROLE;

-- ── regular user: own path allowed, cross-tenant path denied ─────────────────
SELECT set_config('request.jwt.claims',
  '{"sub":"5f6f311f-009e-45d1-af64-09c06b7b219f","role":"authenticated"}', true);
SET ROLE authenticated;
INSERT INTO storage.objects (id, bucket_id, name, owner) VALUES
  ('b0000003-0000-4000-8000-000000000003', 'payment-proofs',
   'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/7c-test-userB-upload.webp',
   '5f6f311f-009e-45d1-af64-09c06b7b219f');
INSERT INTO t7c_results VALUES
  ('userB_can_upload_to_own_tenant_path', true, 'inserted');
DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (id, bucket_id, name, owner) VALUES
      ('b0000004-0000-4000-8000-000000000004', 'payment-proofs',
       '550e8400-e29b-41d4-a716-446655440000/payment-proofs/7c-test-userB-cross.webp',
       '5f6f311f-009e-45d1-af64-09c06b7b219f');
    INSERT INTO t7c_results VALUES
      ('userB_cannot_upload_to_cross_tenant_path', false, 'unexpected success');
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO t7c_results VALUES
      ('userB_cannot_upload_to_cross_tenant_path', true, 'denied sqlstate=' || SQLSTATE);
  END;
END $$;
INSERT INTO t7c_results VALUES
  ('userB_cannot_read_other_users_proof',
   (SELECT count(*) FROM storage.objects
    WHERE id = 'b0000001-0000-4000-8000-000000000001') = 0,
   'rows visible=' || (SELECT count(*) FROM storage.objects
                       WHERE id = 'b0000001-0000-4000-8000-000000000001'));
RESET ROLE;

-- ── URL rewrite assertions (fixtures inserted before migration) ──────────────
INSERT INTO t7c_results VALUES
  ('order_legacy_worker_url_rewritten_to_authenticated_endpoint',
   (SELECT count(*) FROM public.orders
    WHERE payment_proof_url =
      'https://db.arecofix.com.ar/storage/v1/object/authenticated/payment-proofs/bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/7c-legacy-order.webp') = 1,
   'rewritten order rows=' || (SELECT count(*) FROM public.orders
    WHERE payment_proof_url LIKE '%/authenticated/payment-proofs/%7c-legacy-order.webp')),
  ('academy_proof_legacy_public_url_rewritten_to_private_key',
   (SELECT count(*) FROM public.academy_payment_proofs
    WHERE id = 'c0000001-0000-4000-8000-000000000001'
      AND file_url = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/7c-legacy-proof.webp') = 1,
   'rewritten proof rows=' || (SELECT count(*) FROM public.academy_payment_proofs
    WHERE id = 'c0000001-0000-4000-8000-000000000001'));

INSERT INTO t7c_results VALUES
  ('zero_legacy_public_payment_proof_urls_after_migration',
   NOT EXISTS (
     SELECT 1 FROM public.orders
     WHERE payment_proof_url ~* '/object/public/public-assets/'
        OR payment_proof_url ~* 'worker\.arecofix\.com\.ar/public-assets/'
        OR payment_proof_url LIKE 'public-assets/%'
   ) AND NOT EXISTS (
     SELECT 1 FROM public.academy_payment_proofs
     WHERE file_url ~* '/object/public/public-assets/'
        OR file_url ~* 'worker\.arecofix\.com\.ar/public-assets/'
        OR file_url LIKE 'public-assets/%'
   ),
   'legacy public URLs remain');

SELECT json_build_object(
  'total', count(*),
  'passed', count(*) FILTER (WHERE ok),
  'failed', count(*) FILTER (WHERE NOT ok),
  'failures', coalesce(json_agg(json_build_object('name', name, 'detail', detail)) FILTER (WHERE NOT ok), '[]'::json)
)::text AS t7c_test_summary
FROM t7c_results;
