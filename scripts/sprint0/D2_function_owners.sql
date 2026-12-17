\pset pager off
\echo '=== CURRENT USER ==='
SELECT current_user AS current_user,
       (SELECT usesuper FROM pg_user WHERE usename = current_user) AS is_superuser;

\echo '=== OWNERS OF TARGET FUNCTIONS (private) ==='
SELECT n.nspname AS schema,
       p.proname AS function_name,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS security_definer,
       pg_get_userbyid(p.proowner) = current_user AS owned_by_me
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('private', 'public')
  AND p.proname IN ('mark_content_completed',
                    'submit_exam',
                    'get_public_certificate_data',
                    'get_exam_questions')
ORDER BY n.nspname, p.proname;

\echo '=== ALL FUNCTIONS IN private SCHEMA (name + owner) ==='
SELECT p.proname AS function_name,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS secdef
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'private'
ORDER BY p.proname;
