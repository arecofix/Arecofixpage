\pset pager off

\echo '=== 0.8: certificate baseline (expect 8 / 8 valid / 0 other) ==='
SELECT count(*) AS total,
       count(*) FILTER (WHERE status = 'valid') AS valid,
       count(*) FILTER (WHERE status <> 'valid') AS not_valid
FROM public.course_certificates;

\echo '=== 0.5 REPORT: RLS policies on public.course_certificates ==='
SELECT policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'course_certificates'
ORDER BY policyname;

\echo '=== 0.5 REPORT: does course_certificates_public_verify exist? ==='
SELECT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'course_certificates'
      AND policyname = 'course_certificates_public_verify'
) AS public_verify_policy_exists;

\echo '=== 0.7 REPORT: storage buckets ==='
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY name;

\echo '=== 0.7 REPORT: RLS enabled on storage.objects? ==='
SELECT relrowsecurity AS storage_objects_rls
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'storage' AND c.relname = 'objects';

\echo '=== 0.7 REPORT: storage.objects policies touching academy_certificates / public-assets ==='
SELECT policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
  AND (
    coalesce(qual, '') || coalesce(with_check, '')
  ) ~ '(academy_certificates|public-assets)'
ORDER BY policyname;

\echo '=== 0.7 REPORT: ALL storage.objects policies (count by cmd/roles) ==='
SELECT cmd, array_to_string(roles, ',') AS roles, count(*) AS n
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
GROUP BY cmd, roles
ORDER BY cmd, roles;

\echo '=== 0.7 REPORT: objects in academy_certificates bucket (by name prefix) ==='
SELECT count(*) AS total_objects,
       count(*) FILTER (WHERE name LIKE 'template/%') AS template_objects,
       count(*) FILTER (WHERE name NOT LIKE 'template/%') AS certificate_objects
FROM storage.objects
WHERE bucket_id = 'academy_certificates';

\echo '=== 0.8: no function can INSERT certificates ==='
SELECT n.nspname AS schema, p.proname
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public','private')
  AND p.prokind = 'f'
  AND pg_get_functiondef(p.oid) LIKE '%INSERT INTO public.course_certificates%'
ORDER BY 1,2;

\echo '=== 0.8: RPC public payload keys for valid cert ==='
WITH target AS (
    SELECT id FROM public.course_certificates WHERE status = 'valid' ORDER BY id LIMIT 1
)
SELECT public.get_public_certificate_data(id) AS payload FROM target;
