\pset pager off
WITH assertions(name, ok, detail) AS (
  VALUES
    ('bucket_payment_proofs_private',
     coalesce((SELECT public = false AND file_size_limit = 5242880
               FROM storage.buckets WHERE id = 'payment-proofs'), false),
     coalesce((SELECT 'public=' || public::text || ' limit=' || coalesce(file_size_limit::text, 'null')
               FROM storage.buckets WHERE id = 'payment-proofs'), 'missing')),
    ('helper_is_storage_admin_for_object_exists',
     to_regprocedure('public.is_storage_admin_for_object(text,text,uuid)') IS NOT NULL,
     'to_regprocedure'),
    ('payment_proofs_4_policies_present',
     (SELECT count(*) FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname IN ('payment_proofs_insert_own',
                           'payment_proofs_select_own_or_admin',
                           'payment_proofs_update_own_or_admin',
                           'payment_proofs_delete_own_or_admin')) = 4,
     'expected 4'),
    ('no_global_admin_checks_left_in_storage_policies',
     NOT EXISTS (
       SELECT 1 FROM pg_policies
       WHERE schemaname = 'storage' AND tablename = 'objects'
         AND (coalesce(qual, '') ~* '(^|[^_])is_admin\s*\('
              OR coalesce(with_check, '') ~* '(^|[^_])is_admin\s*\('
              OR coalesce(qual, '') ~* '(^|[^_])is_super_admin\s*\('
              OR coalesce(with_check, '') ~* '(^|[^_])is_super_admin\s*\(')
     ),
     'policies still using global is_admin()/is_super_admin()'),
    ('zero_legacy_public_payment_proof_urls',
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
     'legacy public URLs in orders/academy_payment_proofs'),
    ('zero_cert_pdf_url_pointing_to_private_bucket',
     NOT EXISTS (
       SELECT 1 FROM public.course_certificates
       WHERE pdf_url ~* '/storage/v1/object/(public|authenticated)/academy_certificates/'
          OR pdf_url LIKE '%academy\_certificates/%' ESCAPE '\'
     ),
     'certificates still pointing at private bucket')
)
SELECT json_build_object(
  't7c_verify', bool_and(ok),
  'checks_total', count(*),
  'failures', coalesce(json_agg(json_build_object('name', name, 'detail', detail)) FILTER (WHERE NOT ok), '[]'::json)
)::text AS t7c_verify_summary
FROM assertions;

SELECT name, ok, detail FROM (
  VALUES
    ('bucket_payment_proofs_private',
     coalesce((SELECT public = false FROM storage.buckets WHERE id = 'payment-proofs'), false),
     coalesce((SELECT 'public=' || public::text FROM storage.buckets WHERE id = 'payment-proofs'), 'missing')),
    ('helper_is_storage_admin_for_object_exists',
     to_regprocedure('public.is_storage_admin_for_object(text,text,uuid)') IS NOT NULL,
     'to_regprocedure'),
    ('zero_legacy_public_payment_proof_urls',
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
     'legacy public URLs'),
    ('zero_cert_pdf_url_pointing_to_private_bucket',
     NOT EXISTS (
       SELECT 1 FROM public.course_certificates
       WHERE pdf_url LIKE '%academy\_certificates/%' ESCAPE '\'
     ),
     'cert pdf_url')
) AS v(name, ok, detail);
