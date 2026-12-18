\pset pager off
CREATE TEMP TABLE t1_results (name text PRIMARY KEY, ok boolean NOT NULL, detail text);
GRANT INSERT, SELECT ON t1_results TO anon, authenticated;

-- Sprint 0.7b: NO session_replication_role=replica. The real protect_delete()
-- trigger stays active; authenticated DELETE reaches RLS by design (migration 7b).
-- anon direct DELETE remains blocked by the trigger.

-- ============================================================
-- Post-migration assertions (run inside the test transaction)
-- ============================================================
INSERT INTO t1_results
SELECT 'bucket_academy_certificates_private',
       coalesce((SELECT public = false FROM storage.buckets WHERE id='academy_certificates'), false),
       'public=' || coalesce((SELECT public::text FROM storage.buckets WHERE id='academy_certificates'),'missing');

INSERT INTO t1_results
SELECT 'bucket_public_assets_public',
       coalesce((SELECT public = true FROM storage.buckets WHERE id='public-assets'), false),
       'public=' || coalesce((SELECT public::text FROM storage.buckets WHERE id='public-assets'),'missing');

INSERT INTO t1_results
SELECT 'anon_payment_proofs_policy_removed',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
                   AND policyname='Permitir a invitados subir comprobantes'),
       'pg_policies check';

INSERT INTO t1_results
SELECT 'no_anon_policy_on_target_buckets',
       NOT EXISTS (
         SELECT 1 FROM pg_policies
         WHERE schemaname='storage' AND tablename='objects' AND 'anon' = ANY(roles)
           AND (coalesce(qual,'') ILIKE '%academy_certificates%' OR coalesce(with_check,'') ILIKE '%academy_certificates%'
             OR coalesce(qual,'') ILIKE '%public-assets%' OR coalesce(with_check,'') ILIKE '%public-assets%')
       ),
       'anon policies referencing target buckets';

INSERT INTO t1_results
SELECT 'owner_scoped_policies_present',
       (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
        AND policyname IN ('academy_certificates_insert_own','academy_certificates_update_own',
                           'public_assets_insert_own','public_assets_update_own','public_assets_delete_own',
                           'public_assets_select_scoped')) = 6,
       'expected 6';

INSERT INTO t1_results
SELECT 'legacy_unscoped_policies_gone',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
                   AND policyname IN ('Authenticated Uploads','Authenticated Updates',
                                      'Authenticated Upload','Authenticated Update','Authenticated Delete')),
       'legacy names check';

INSERT INTO t1_results
SELECT 'objects_academy_certificates_unchanged_8',
       (SELECT count(*) FROM storage.objects WHERE bucket_id='academy_certificates') = 8,
       'count=' || (SELECT count(*) FROM storage.objects WHERE bucket_id='academy_certificates');

-- ============================================================
-- ANON tests
-- ============================================================
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SET ROLE anon;

DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (id, bucket_id, name, owner)
    VALUES (gen_random_uuid(), 'public-assets', 'test/payment-proofs/anon-denied.webp', NULL);
    INSERT INTO t1_results VALUES ('anon_insert_payment_proofs_denied', false, 'unexpected success');
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO t1_results VALUES ('anon_insert_payment_proofs_denied', true, 'denied sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  WHEN OTHERS THEN
    INSERT INTO t1_results VALUES ('anon_insert_payment_proofs_denied', false, 'other sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  END;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (id, bucket_id, name, owner)
    VALUES (gen_random_uuid(), 'public-assets', 'products/anon-denied.webp', NULL);
    INSERT INTO t1_results VALUES ('anon_insert_public_assets_denied', false, 'unexpected success');
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO t1_results VALUES ('anon_insert_public_assets_denied', true, 'denied sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  WHEN OTHERS THEN
    INSERT INTO t1_results VALUES ('anon_insert_public_assets_denied', false, 'other sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  END;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (id, bucket_id, name, owner)
    VALUES (gen_random_uuid(), 'academy_certificates', 'anon-denied.pdf', NULL);
    INSERT INTO t1_results VALUES ('anon_insert_academy_certificates_denied', false, 'unexpected success');
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO t1_results VALUES ('anon_insert_academy_certificates_denied', true, 'denied sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  WHEN OTHERS THEN
    INSERT INTO t1_results VALUES ('anon_insert_academy_certificates_denied', false, 'other sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  END;
END $$;

DO $$
DECLARE n integer;
BEGIN
  UPDATE storage.objects SET metadata = '{"t1":true}'::jsonb
  WHERE bucket_id='public-assets' AND name='products/000c2719-e4bb-46ce-92e2-bed4f6ad1e57.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('anon_update_public_asset_denied', n = 0, 'rows=' || n);
END $$;

DO $$
DECLARE n integer;
BEGIN
  BEGIN
    DELETE FROM storage.objects
    WHERE bucket_id='public-assets' AND name='products/000c2719-e4bb-46ce-92e2-bed4f6ad1e57.webp';
    GET DIAGNOSTICS n = ROW_COUNT;
    INSERT INTO t1_results VALUES ('anon_delete_public_asset_denied', n = 0, 'rows=' || n);
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO t1_results VALUES ('anon_delete_public_asset_denied', true, 'blocked by protect_delete/RLS sqlstate=' || SQLSTATE);
  END;
END $$;

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id='public-assets';
  INSERT INTO t1_results VALUES ('anon_select_storage_objects_zero', n = 0, 'rows=' || n);
END $$;

RESET ROLE;

-- ============================================================
-- AUTHENTICATED user A tests
-- ============================================================
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
SET ROLE authenticated;

DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (id, bucket_id, name, owner)
    VALUES (gen_random_uuid(), 'public-assets', 'test/owner-mismatch.webp', '22222222-2222-4222-8222-222222222222');
    INSERT INTO t1_results VALUES ('auth_insert_public_asset_owner_mismatch_denied', false, 'unexpected success');
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO t1_results VALUES ('auth_insert_public_asset_owner_mismatch_denied', true, 'denied sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  WHEN OTHERS THEN
    INSERT INTO t1_results VALUES ('auth_insert_public_asset_owner_mismatch_denied', false, 'other sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  END;
END $$;

INSERT INTO storage.objects (id, bucket_id, name, owner)
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'public-assets', 'test/payment-proofs/auth-owned.webp',
        '11111111-1111-4111-8111-111111111111');
INSERT INTO t1_results VALUES ('auth_insert_public_asset_owner_self_allowed', true, 'inserted id=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

DO $$
DECLARE n integer;
BEGIN
  UPDATE storage.objects SET metadata = '{"t1":true}'::jsonb
  WHERE bucket_id='public-assets' AND name='products/000c2719-e4bb-46ce-92e2-bed4f6ad1e57.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('auth_update_unowned_public_asset_denied', n = 0, 'rows=' || n);
END $$;

DO $$
DECLARE n integer;
BEGIN
  DELETE FROM storage.objects
  WHERE bucket_id='public-assets' AND name='products/000c2719-e4bb-46ce-92e2-bed4f6ad1e57.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('auth_delete_unowned_public_asset_denied', n = 0, 'rows=' || n);
END $$;

DO $$
DECLARE n integer;
BEGIN
  UPDATE storage.objects SET metadata = '{"t1":true}'::jsonb
  WHERE bucket_id='public-assets' AND name='test/payment-proofs/auth-owned.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('auth_update_own_public_asset_allowed', n = 1, 'rows=' || n);
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (id, bucket_id, name, owner)
    VALUES (gen_random_uuid(), 'academy_certificates', 'test/owner-mismatch.pdf', '22222222-2222-4222-8222-222222222222');
    INSERT INTO t1_results VALUES ('auth_insert_academy_cert_owner_mismatch_denied', false, 'unexpected success');
  EXCEPTION WHEN insufficient_privilege THEN
    INSERT INTO t1_results VALUES ('auth_insert_academy_cert_owner_mismatch_denied', true, 'denied sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  WHEN OTHERS THEN
    INSERT INTO t1_results VALUES ('auth_insert_academy_cert_owner_mismatch_denied', false, 'other sqlstate=' || SQLSTATE || ' ' || SQLERRM);
  END;
END $$;

INSERT INTO storage.objects (id, bucket_id, name, owner)
VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'academy_certificates', 'test/auth-owned.pdf',
        '11111111-1111-4111-8111-111111111111');
INSERT INTO t1_results VALUES ('auth_insert_academy_cert_owner_self_allowed', true, 'inserted id=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM storage.objects
  WHERE bucket_id='academy_certificates' AND name='test/auth-owned.pdf';
  INSERT INTO t1_results VALUES ('auth_select_own_certificate_allowed', n = 1, 'rows=' || n);
END $$;

RESET ROLE;

-- ============================================================
-- AUTHENTICATED user B tests (cannot touch user A rows)
-- ============================================================
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
SET ROLE authenticated;

DO $$
DECLARE n integer;
BEGIN
  UPDATE storage.objects SET metadata = '{"t1":true}'::jsonb
  WHERE bucket_id='public-assets' AND name='test/payment-proofs/auth-owned.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('other_user_update_public_asset_denied', n = 0, 'rows=' || n);
END $$;

DO $$
DECLARE n integer;
BEGIN
  DELETE FROM storage.objects
  WHERE bucket_id='public-assets' AND name='test/payment-proofs/auth-owned.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('other_user_delete_public_asset_denied', n = 0, 'rows=' || n);
END $$;

DO $$
DECLARE n integer;
BEGIN
  UPDATE storage.objects SET metadata = '{"t1":true}'::jsonb
  WHERE bucket_id='academy_certificates' AND name='test/auth-owned.pdf';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('other_user_update_certificate_denied', n = 0, 'rows=' || n);
END $$;

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM storage.objects
  WHERE bucket_id='academy_certificates' AND name='test/auth-owned.pdf';
  INSERT INTO t1_results VALUES ('other_user_select_certificate_denied', n = 0, 'rows=' || n);
END $$;

DO $$
DECLARE n integer;
BEGIN
  DELETE FROM storage.objects
  WHERE bucket_id='academy_certificates' AND name='test/auth-owned.pdf';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('other_user_delete_certificate_denied', n = 0, 'rows=' || n);
END $$;

RESET ROLE;

-- ============================================================
-- Owner can delete own row
-- ============================================================
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
SET ROLE authenticated;

DO $$
DECLARE n integer;
BEGIN
  DELETE FROM storage.objects
  WHERE bucket_id='public-assets' AND name='test/payment-proofs/auth-owned.webp';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t1_results VALUES ('auth_delete_own_public_asset_allowed', n = 1, 'rows=' || n);
END $$;

RESET ROLE;

-- ============================================================
-- Machine summary (read as supabase_admin; ROLLBACK follows in test mode)
-- ============================================================
SELECT json_build_object(
  'total', count(*),
  'passed', count(*) FILTER (WHERE ok),
  'failed', count(*) FILTER (WHERE NOT ok),
  'failures', coalesce(json_agg(json_build_object('name', name, 'detail', detail)) FILTER (WHERE NOT ok), '[]'::json)
)::text AS t1_test_summary
FROM t1_results;

