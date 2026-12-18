-- Sprint 0.7 (T1): Lock down storage buckets academy_certificates + public-assets
-- Applied as supabase_admin over 127.0.0.1 (trust).
--
-- Changes:
--   1. storage.buckets: academy_certificates -> private (public = false).
--      Certificates are served ONLY via /api/academy/certificates/:id/pdf (Sprint 0.6)
--      or service-role signed URLs. public-assets remains public for real public
--      assets (products, courses, posts, brands, logo, etc.).
--   2. storage.objects policies:
--      - Drop anon INSERT on public-assets for %/payment-proofs/% (guest proof uploads
--        are closed fail-closed; authenticated uploads with owner scoping remain).
--      - academy_certificates: INSERT/UPDATE restricted to authenticated with
--        owner = auth.uid() (or admin/super_admin). No DELETE policy. SELECT stays
--        owner/admin scoped (certificates_select_scoped).
--      - public-assets: INSERT/UPDATE/DELETE restricted to authenticated with
--        owner = auth.uid() (or admin/super_admin). No anon policy remains.
--
-- Snapshots BEFORE this migration:
--   backups/<ts>/storage_policies_before.sql
--   backups/<ts>/storage_objects_before.json   (8 objects, metadata md5)

-- 1. Buckets
UPDATE storage.buckets
SET public = false
WHERE id = 'academy_certificates';

-- 2. Drop anon guest INSERT on public-assets payment-proofs
DROP POLICY IF EXISTS "Permitir a invitados subir comprobantes" ON storage.objects;

-- 3. academy_certificates: replace unscoped authenticated write policies
DROP POLICY IF EXISTS "Authenticated Uploads" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Updates" ON storage.objects;

CREATE POLICY academy_certificates_insert_own
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'academy_certificates'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  );

CREATE POLICY academy_certificates_update_own
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'academy_certificates'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'academy_certificates'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  );

-- Note: certificates_select_scoped (SELECT, authenticated, owner/admin) is kept intact.

-- 4. public-assets: replace unscoped authenticated write policies
DROP POLICY IF EXISTS "Authenticated Upload" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Update" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated Delete" ON storage.objects;

CREATE POLICY public_assets_insert_own
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'public-assets'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  );

CREATE POLICY public_assets_update_own
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'public-assets'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'public-assets'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  );

CREATE POLICY public_assets_delete_own
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'public-assets'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  );

-- SELECT scoped for authenticated (needed for RLS UPDATE/DELETE visibility and
-- storage API listing). Public HTTP reads continue via the public bucket flag.
CREATE POLICY public_assets_select_scoped
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'public-assets'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_admin()
      OR public.is_super_admin()
    )
  );

-- 5. Post-conditions (assertions; abort transaction on any failure)
DO $$
DECLARE
  v_public boolean;
  v_cnt integer;
  v_bad integer;
BEGIN
  SELECT public INTO v_public FROM storage.buckets WHERE id = 'academy_certificates';
  IF v_public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'ASSERT FAILED: academy_certificates.public = % (expected false)', v_public;
  END IF;

  SELECT public INTO v_public FROM storage.buckets WHERE id = 'public-assets';
  IF v_public IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ASSERT FAILED: public-assets.public = % (expected true)', v_public;
  END IF;

  SELECT count(*) INTO v_cnt FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'Permitir a invitados subir comprobantes';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'ASSERT FAILED: anon payment-proofs policy still present';
  END IF;

  -- No policy on storage.objects may target anon for academy_certificates/public-assets
  SELECT count(*) INTO v_bad FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND 'anon' = ANY(roles)
    AND (coalesce(qual,'') ILIKE '%academy_certificates%' OR coalesce(with_check,'') ILIKE '%academy_certificates%'
         OR coalesce(qual,'') ILIKE '%public-assets%' OR coalesce(with_check,'') ILIKE '%public-assets%');
  IF v_bad <> 0 THEN
    RAISE EXCEPTION 'ASSERT FAILED: % anon policies still reference academy_certificates/public-assets', v_bad;
  END IF;

  -- Old unscoped policy names must be gone
  SELECT count(*) INTO v_cnt FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname IN ('Authenticated Uploads','Authenticated Updates','Authenticated Upload','Authenticated Update','Authenticated Delete');
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'ASSERT FAILED: unscoped legacy policies still present (% )', v_cnt;
  END IF;

  -- New owner-scoped policies must exist
  SELECT count(*) INTO v_cnt FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname IN ('academy_certificates_insert_own','academy_certificates_update_own',
                       'public_assets_insert_own','public_assets_update_own','public_assets_delete_own',
                       'public_assets_select_scoped');
  IF v_cnt <> 6 THEN
    RAISE EXCEPTION 'ASSERT FAILED: expected 6 owner-scoped policies, found %', v_cnt;
  END IF;

  -- Every new policy must reference auth.uid() (rendered as uid()) owner scoping
  SELECT count(*) INTO v_bad FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname IN ('academy_certificates_insert_own','academy_certificates_update_own',
                       'public_assets_insert_own','public_assets_update_own','public_assets_delete_own',
                       'public_assets_select_scoped')
    AND (
      coalesce(with_check, qual, '') NOT LIKE '%owner%'
      OR (coalesce(with_check, qual, '') NOT LIKE '%auth.uid()%' AND coalesce(with_check, qual, '') NOT LIKE '%( SELECT uid()%')
    );
  IF v_bad <> 0 THEN
    RAISE EXCEPTION 'ASSERT FAILED: % new policies lack auth.uid() owner scoping', v_bad;
  END IF;

  RAISE NOTICE 'T1 migration assertions PASS';
END $$;
