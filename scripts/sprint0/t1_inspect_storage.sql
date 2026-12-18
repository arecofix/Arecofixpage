\pset pager off
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema='storage' AND table_name='objects'
ORDER BY ordinal_position;
SELECT grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_schema='storage' AND table_name='objects' AND grantee IN ('anon','authenticated','service_role')
ORDER BY grantee, privilege_type;
SELECT p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN ('is_admin','is_super_admin');
