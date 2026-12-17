\pset pager off
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_userbyid(p.proowner) AS owner, p.prosecdef
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('public','private')
  AND p.proname IN ('mark_content_completed','submit_exam','get_public_certificate_data')
ORDER BY n.nspname, p.proname;

SELECT n.nspname, p.proname
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('public','private') AND p.prokind='f'
  AND p.prosrc ILIKE '%INSERT INTO public.course_certificates%';
