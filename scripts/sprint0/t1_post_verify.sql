\pset pager off
WITH assertions(name, ok, detail) AS (
  VALUES
    ('bucket_academy_certificates_private',
     (SELECT public = false FROM storage.buckets WHERE id='academy_certificates'),
     'public=' || coalesce((SELECT public::text FROM storage.buckets WHERE id='academy_certificates'),'missing')),
    ('bucket_public_assets_public',
     (SELECT public = true FROM storage.buckets WHERE id='public-assets'),
     'public=' || coalesce((SELECT public::text FROM storage.buckets WHERE id='public-assets'),'missing')),
    ('anon_payment_proofs_policy_removed',
     NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
                 AND policyname='Permitir a invitados subir comprobantes'),
     'policy absent'),
    ('no_anon_policy_on_target_buckets',
     NOT EXISTS (
       SELECT 1 FROM pg_policies
       WHERE schemaname='storage' AND tablename='objects' AND 'anon' = ANY(roles)
         AND (coalesce(qual,'') ILIKE '%academy_certificates%' OR coalesce(with_check,'') ILIKE '%academy_certificates%'
           OR coalesce(qual,'') ILIKE '%public-assets%' OR coalesce(with_check,'') ILIKE '%public-assets%')
     ), 'anon policies on target buckets'),
    ('owner_scoped_policies_present',
     (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname IN ('academy_certificates_insert_own','academy_certificates_update_own',
                         'public_assets_insert_own','public_assets_update_own','public_assets_delete_own',
                         'public_assets_select_scoped')) = 6,
     'count=' || (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
      AND policyname IN ('academy_certificates_insert_own','academy_certificates_update_own',
                         'public_assets_insert_own','public_assets_update_own','public_assets_delete_own',
                         'public_assets_select_scoped'))),
    ('legacy_unscoped_policies_gone',
     NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
                 AND policyname IN ('Authenticated Uploads','Authenticated Updates',
                                    'Authenticated Upload','Authenticated Update','Authenticated Delete')),
     'legacy names absent'),
    ('objects_academy_certificates_8',
     (SELECT count(*) FROM storage.objects WHERE bucket_id='academy_certificates') = 8,
     'count=' || (SELECT count(*) FROM storage.objects WHERE bucket_id='academy_certificates')),
    ('certificates_8_valid_8_other_0',
     (SELECT count(*) FROM public.course_certificates) = 8
     AND (SELECT count(*) FROM public.course_certificates WHERE status='valid') = 8
     AND (SELECT count(*) FROM public.course_certificates WHERE status <> 'valid') = 0,
     'total=' || (SELECT count(*) FROM public.course_certificates) ||
     ' valid=' || (SELECT count(*) FROM public.course_certificates WHERE status='valid'))
),
failed AS (
  SELECT name, detail FROM assertions WHERE ok IS NOT TRUE
)
SELECT json_build_object(
  't1_post_verify', CASE WHEN NOT EXISTS (SELECT 1 FROM failed) THEN true ELSE false END,
  'checks_total', (SELECT count(*) FROM assertions),
  'failures', coalesce((SELECT json_agg(json_build_object('name', name, 'detail', detail)) FROM failed), '[]'::json)
)::text AS t1_post_verify_summary;

\echo '--- Buckets ---'
SELECT id, public, file_size_limit, allowed_mime_types FROM storage.buckets
WHERE id IN ('academy_certificates','public-assets') ORDER BY id;

\echo '--- Policies on target buckets ---'
SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname='storage' AND tablename='objects'
  AND (coalesce(qual,'') ILIKE '%academy_certificates%' OR coalesce(with_check,'') ILIKE '%academy_certificates%'
    OR coalesce(qual,'') ILIKE '%public-assets%' OR coalesce(with_check,'') ILIKE '%public-assets%')
ORDER BY policyname;
