\pset pager on
\echo '=== T2 / Sprint 0.5 evidence: course_certificates_public_verify ==='
\echo '--- Policy lookup (pg_policies) ---'
SELECT schemaname, tablename, policyname, roles, cmd
FROM pg_policies
WHERE policyname = 'course_certificates_public_verify';

\echo '--- Function lookup (pg_proc) ---'
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_userbyid(p.proowner) AS owner, p.prosecdef
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.proname ILIKE '%public_verify%';

\echo '--- psql \df+ *public_verify* ---'
\df+ *.*public_verify*

\echo '--- Summary ---'
SELECT json_build_object(
  'policy_exists', EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'course_certificates_public_verify'),
  'function_exists', EXISTS (SELECT 1 FROM pg_proc WHERE proname ILIKE '%public_verify%')
)::text AS t2_0_5_summary;

\echo '--- Current policies on public.course_certificates ---'
SELECT policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname='public' AND tablename='course_certificates'
ORDER BY policyname;
