\pset pager off
SELECT p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='private' AND p.proname IN ('is_admin','is_super_admin');

SELECT bucket_id, name, owner FROM storage.objects
WHERE bucket_id='public-assets' AND name LIKE 'products/%'
ORDER BY name LIMIT 3;

SELECT bucket_id, name, owner FROM storage.objects
WHERE bucket_id='public-assets' AND name LIKE 'courses/%'
ORDER BY name LIMIT 2;
