\pset pager off
\pset format unaligned
\pset tuples_only on
\o /tmp/storage_policies_before.sql
\echo '-- Sprint 0.7 T1 snapshot BEFORE changes (2026-12-17)'
\echo '-- Buckets:'
\echo 'SELECT id, public, file_size_limit, allowed_mime_types, created_at, updated_at FROM storage.buckets WHERE id IN (''academy_certificates'',''public-assets'') ORDER BY id;'
SELECT id || ' | public=' || public || ' | file_size_limit=' || coalesce(file_size_limit::text,'') || ' | allowed_mime_types=' || coalesce(allowed_mime_types::text,'') FROM storage.buckets WHERE id IN ('academy_certificates','public-assets') ORDER BY id;
\echo ''
\echo '-- CREATE POLICY statements (all policies on storage.objects):'
SELECT format('CREATE POLICY %I ON storage.objects AS %s FOR %s TO %s%s%s;',
  policyname, lower(permissive), cmd, array_to_string(roles, ', '),
  CASE WHEN qual IS NULL THEN '' ELSE ' USING (' || qual || ')' END,
  CASE WHEN with_check IS NULL THEN '' ELSE ' WITH CHECK (' || with_check || ')' END)
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects'
ORDER BY policyname;
\echo ''
\echo '-- Bucket restore:'
SELECT format('UPDATE storage.buckets SET public = %s WHERE id = %L;', public, id)
FROM storage.buckets WHERE id IN ('academy_certificates','public-assets') ORDER BY id;
\o
-- JSON metadata of the 8 objects in academy_certificates
\pset format unaligned
\pset tuples_only on
\o /tmp/storage_objects_before.json
SELECT jsonb_pretty(jsonb_agg(row_to_json(t)::jsonb ORDER BY name))
FROM (
  SELECT bucket_id, name, owner, owner_id, metadata, created_at, updated_at, last_accessed_at,
         md5(coalesce(metadata::text,'')) AS metadata_md5
  FROM storage.objects
  WHERE bucket_id='academy_certificates'
) t;
\o
\pset format aligned
\pset tuples_only off
\echo 'snapshots done'
