\pset pager off
\echo '=== FUNCTIONS WITH INSERT INTO course_certificates ==='
SELECT n.nspname, p.proname, pg_get_userbyid(p.proowner) AS owner
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('public','private') AND p.prokind='f'
  AND p.prosrc ILIKE '%INSERT INTO public.course_certificates%';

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

\echo '=== public-assets owner distribution ==='
SELECT coalesce(owner::text,'(null)') AS owner, count(*) FROM storage.objects WHERE bucket_id='public-assets' GROUP BY 1 ORDER BY 2 DESC LIMIT 20;

\echo '=== payment-proofs objects sample ==='
SELECT name, owner, created_at FROM storage.objects WHERE bucket_id='public-assets' AND name LIKE '%payment-proofs%' ORDER BY created_at DESC LIMIT 20;

\echo '=== public-assets top-level prefixes ==='
SELECT split_part(name,'/',1) AS prefix, count(*) FROM storage.objects WHERE bucket_id='public-assets' GROUP BY 1 ORDER BY 2 DESC LIMIT 40;
