\pset pager off
SELECT p.oid::regprocedure AS fn,
       pg_get_functiondef(p.oid) AS def
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('is_admin','is_super_admin','get_my_tenant','get_current_tenant_id','is_storage_admin_for_object'))
   OR (n.nspname = 'private' AND p.proname IN ('is_admin','is_super_admin','get_my_tenant','get_current_tenant_id'))
ORDER BY 1;
SELECT n.nspname, p.proname, p.prosecdef, pg_get_userbyid(p.proowner) AS owner, p.proconfig
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE p.proname IN ('is_admin','is_super_admin','get_my_tenant','get_current_tenant_id','is_storage_admin_for_object')
ORDER BY 1,2;
