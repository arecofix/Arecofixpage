\pset pager off
\echo '=== BUCKETS ==='
SELECT id, name, public, file_size_limit, allowed_mime_types, created_at, updated_at
FROM storage.buckets
WHERE id IN ('academy_certificates','public-assets')
ORDER BY id;

\echo '=== ALL POLICIES ON storage.objects ==='
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects'
ORDER BY policyname;

\echo '=== RLS ENABLED ON storage.objects ==='
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='storage' AND relname='objects';

\echo '=== AUTH FUNCTIONS USED BY POLICIES ==='
SELECT n.nspname, p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE (n.nspname,p.proname) IN (('auth','uid'),('auth','role'),('auth','jwt'),('storage','foldername'),('storage','filename'),('storage','extension'),('storage','can_insert_object'))
ORDER BY 1,2;

\echo '=== OBJECTS IN academy_certificates ==='
SELECT bucket_id, name, owner, owner_id, metadata, created_at, updated_at, last_accessed_at,
       (md5(coalesce(metadata::text,''))) AS metadata_md5
FROM storage.objects
WHERE bucket_id='academy_certificates'
ORDER BY name;

\echo '=== OBJECTS COUNTS BY BUCKET ==='
SELECT bucket_id, count(*) FROM storage.objects WHERE bucket_id IN ('academy_certificates','public-assets') GROUP BY bucket_id ORDER BY bucket_id;

\echo '=== FUNCTIONS WITH INSERT INTO course_certificates ==='
SELECT n.nspname, p.proname, pg_get_userbyid(p.proowner) AS owner
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('public','private')
  AND pg_get_functiondef(p.oid) ILIKE '%INSERT INTO public.course_certificates%';

\echo '=== TRIGGERS ON course_certificates / course_progress ==='
SELECT tgrelid::regclass, tgname, tgenabled, pg_get_triggerdef(oid)
FROM pg_trigger
WHERE tgrelid IN ('public.course_certificates'::regclass,'public.course_progress'::regclass)
  AND NOT tgisinternal
ORDER BY 1,2;

\echo '=== CERT COUNTS ==='
SELECT status, count(*) FROM public.course_certificates GROUP BY status ORDER BY status;
SELECT count(*) AS total FROM public.course_certificates;

\echo '=== course_certificates_public_verify (0.5) ==='
SELECT schemaname, tablename, policyname
FROM pg_policies
WHERE policyname ILIKE '%public_verify%';
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE p.proname ILIKE '%public_verify%';
\df+ *.*public_verify*
