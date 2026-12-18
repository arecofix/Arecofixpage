\pset pager off
-- V2: admin helper function definitions (tenant scoping audit)
SELECT p.oid::regprocedure AS fn, pg_get_functiondef(p.oid) AS def
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname='public' AND p.proname IN ('is_admin','is_super_admin','get_my_tenant','get_current_tenant_id','is_storage_admin_for_object'))
   OR (n.nspname='private' AND p.proname IN ('is_admin','is_super_admin','get_my_tenant','get_current_tenant_id'))
ORDER BY 1;

-- V2: any storage.objects policy still using global is_admin()/is_super_admin()
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects'
  AND (coalesce(qual,'') ~* '(^|[^_])is_admin\s*\('
       OR coalesce(with_check,'') ~* '(^|[^_])is_admin\s*\('
       OR coalesce(qual,'') ~* '(^|[^_])is_super_admin\s*\('
       OR coalesce(with_check,'') ~* '(^|[^_])is_super_admin\s*\(')
ORDER BY policyname;

-- V2: storage objects policy inventory on target buckets
SELECT policyname, cmd, roles,
       (coalesce(qual,'') || ' ' || coalesce(with_check,'')) ILIKE '%is_storage_admin_for_object%' AS tenant_scoped_helper
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects'
  AND (coalesce(qual,'') ILIKE '%payment-proofs%' OR coalesce(with_check,'') ILIKE '%payment-proofs%'
       OR coalesce(qual,'') ILIKE '%public-assets%' OR coalesce(with_check,'') ILIKE '%public-assets%'
       OR coalesce(qual,'') ILIKE '%academy_certificates%' OR coalesce(with_check,'') ILIKE '%academy_certificates%')
ORDER BY policyname;

-- V3: academy_payment_proofs
SELECT count(*) AS total, count(file_url) AS with_file_url,
       count(DISTINCT file_url) AS distinct_urls,
       count(*) FILTER (WHERE file_url ~* '/object/public/public-assets/'
                          OR file_url ~* 'worker\.arecofix\.com\.ar/public-assets/'
                          OR file_url LIKE 'public-assets/%') AS legacy_public_urls,
       count(*) FILTER (WHERE status='pending') AS pending,
       count(*) FILTER (WHERE status='approved') AS approved,
       count(*) FILTER (WHERE status='rejected') AS rejected
FROM public.academy_payment_proofs;

-- V4: orders.payment_proof_url
SELECT count(*) AS orders_total, count(payment_proof_url) AS with_payment_proof_url,
       count(*) FILTER (WHERE payment_proof_url ~* '/object/public/public-assets/'
                          OR payment_proof_url ~* 'worker\.arecofix\.com\.ar/public-assets/'
                          OR payment_proof_url LIKE 'public-assets/%') AS legacy_public_urls
FROM public.orders;

-- storage inventory after 7c
SELECT bucket_id, count(*) FROM storage.objects GROUP BY 1 ORDER BY 1;
SELECT id, public, file_size_limit FROM storage.buckets WHERE id IN ('public-assets','academy_certificates','payment-proofs') ORDER BY id;
