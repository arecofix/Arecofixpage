\pset pager off
\echo '=== ROLE MEMBERSHIP OF postgres ==='
SELECT r.rolname AS role_name,
       pg_has_role('postgres', r.oid, 'MEMBER') AS postgres_is_member,
       pg_has_role('postgres', r.oid, 'USAGE')  AS postgres_has_usage
FROM pg_roles r
WHERE r.rolname IN ('supabase_admin','supabase_auth_admin','supabase_storage_admin','postgres','authenticated','anon','service_role')
ORDER BY r.rolname;

\echo '=== CAN postgres SET ROLE supabase_admin? (try/catch) ==='
DO $$
BEGIN
    EXECUTE 'SET ROLE supabase_admin';
    RAISE NOTICE 'SET ROLE supabase_admin: OK (current_user=%)', current_user;
    RESET ROLE;
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'SET ROLE supabase_admin: FAILED -> % : %', SQLSTATE, SQLERRM;
END;
$$;

\echo '=== CURRENT PRIVATE FUNCTION SIGNATURES ==='
SELECT p.proname,
       pg_get_function_identity_arguments(p.oid) AS identity_args,
       pg_get_function_result(p.oid) AS returns,
       p.provolatile, p.prosecdef, p.proconfig,
       pg_get_userbyid(p.proowner) AS owner
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'private'
  AND p.proname IN ('mark_content_completed','submit_exam')
ORDER BY p.proname;

\echo '=== CURRENT ACL ON TARGET FUNCTIONS ==='
SELECT p.proname, p.proacl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'private'
  AND p.proname IN ('mark_content_completed','submit_exam')
ORDER BY p.proname;

\echo '=== PUBLIC WRAPPER SOURCE (to confirm they delegate to private) ==='
SELECT p.proname, pg_get_functiondef(p.oid) AS def
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('mark_content_completed','submit_exam')
ORDER BY p.proname;
