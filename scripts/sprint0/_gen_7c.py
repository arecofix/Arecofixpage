from pathlib import Path
sql = r"""-- Sprint 0.7c (Critical 2): payment proofs leave public-assets for a private bucket.
--
-- Decision: Option A.
--   1. New private bucket payment-proofs (public=false, 5 MiB, PDF/JPEG/PNG/WebP).
--   2. Tenant-aware storage admin helper; existing owner-scoped policies no longer
--      grant cross-tenant admin access via global is_admin()/is_super_admin().
--   3. Owner/admin-tenant scoped policies on payment-proofs.
--   4. Rewrite legacy public-assets / worker payment-proof URLs in orders and
--      academy_payment_proofs to the private authenticated endpoint.
--
-- Binary object migration (copy bytes, delete legacy storage object, mapping +
-- rollback) is done by scripts/sprint0/migrate_payment_proofs_7c.py.

CREATE OR REPLACE FUNCTION public.is_storage_admin_for_object(
  p_bucket_id text,
  p_name text,
  p_owner uuid
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'private', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_actor_tenant uuid;
  v_actor_role text;
  v_object_tenant uuid;
  v_seg text;
BEGIN
  SELECT p.tenant_id, p.role INTO v_actor_tenant, v_actor_role
  FROM public.profiles p WHERE p.id = auth.uid();
  IF NOT FOUND OR v_actor_tenant IS NULL THEN RETURN false; END IF;
  IF v_actor_role NOT IN ('admin', 'staff', 'tenant_owner', 'super_admin') THEN
    RETURN false;
  END IF;

  -- Path-tenant resolution first (tenant-prefixed buckets such as payment-proofs).
  IF p_name IS NOT NULL THEN
    v_seg := split_part(p_name, '/', 1);
    IF v_seg ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
      IF EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = v_seg::uuid) THEN
        v_object_tenant := v_seg::uuid;
      END IF;
    END IF;
  END IF;

  -- Otherwise derive the tenant from the object owner profile.
  IF v_object_tenant IS NULL AND p_owner IS NOT NULL THEN
    SELECT p.tenant_id INTO v_object_tenant FROM public.profiles p WHERE p.id = p_owner;
  END IF;

  -- Certificates bucket filenames start with the certificate UUID prefix.
  IF v_object_tenant IS NULL AND p_bucket_id = 'academy_certificates' AND p_name IS NOT NULL THEN
    SELECT cc.tenant_id INTO v_object_tenant
    FROM public.course_certificates cc
    WHERE cc.id::text LIKE split_part(p_name, '.', 1) || '-%'
    LIMIT 1;
  END IF;

  RETURN v_object_tenant IS NOT NULL AND v_object_tenant = v_actor_tenant;
END;
$function$;

COMMENT ON FUNCTION public.is_storage_admin_for_object(text, text, uuid) IS
  'Sprint 0.7c: storage admin check scoped to the actor profile tenant_id. Super_admin is also tenant-scoped here (no cross-tenant storage access).';

-- ?? payment-proofs bucket ????????????????????????????????????????????????????
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('payment-proofs', 'payment-proofs', false, 5242880,
        ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']::text[])
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name,
      public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ?? payment-proofs policies (authenticated owner or same-tenant admin) ???????
DROP POLICY IF EXISTS payment_proofs_insert_own ON storage.objects;
CREATE POLICY payment_proofs_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND (
      (owner = (SELECT auth.uid())
       AND (storage.foldername(name))[1] = (SELECT get_my_tenant())::text)
      OR public.is_storage_admin_for_object(bucket_id, name, owner)
    )
  );

DROP POLICY IF EXISTS payment_proofs_select_own_or_admin ON storage.objects;
CREATE POLICY payment_proofs_select_own_or_admin ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'payment-proofs'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_storage_admin_for_object(bucket_id, name, owner)
    )
  );

DROP POLICY IF EXISTS payment_proofs_update_own_or_admin ON storage.objects;
CREATE POLICY payment_proofs_update_own_or_admin ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'payment-proofs'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_storage_admin_for_object(bucket_id, name, owner)
    )
  )
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND (
      (owner = (SELECT auth.uid())
       AND (storage.foldername(name))[1] = (SELECT get_my_tenant())::text)
      OR public.is_storage_admin_for_object(bucket_id, name, owner)
    )
  );

DROP POLICY IF EXISTS payment_proofs_delete_own_or_admin ON storage.objects;
CREATE POLICY payment_proofs_delete_own_or_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'payment-proofs'
    AND (
      owner = (SELECT auth.uid())
      OR public.is_storage_admin_for_object(bucket_id, name, owner)
    )
  );

-- ?? Replace global admin clauses with tenant-scoped helper ????????????????????
-- public-assets (4 policies)
DROP POLICY IF EXISTS public_assets_insert_own ON storage.objects;
CREATE POLICY public_assets_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'public-assets'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS public_assets_update_own ON storage.objects;
CREATE POLICY public_assets_update_own ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'public-assets'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  )
  WITH CHECK (
    bucket_id = 'public-assets'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS public_assets_delete_own ON storage.objects;
CREATE POLICY public_assets_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'public-assets'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS public_assets_select_scoped ON storage.objects;
CREATE POLICY public_assets_select_scoped ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'public-assets'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );

-- academy_certificates (3 policies)
DROP POLICY IF EXISTS academy_certificates_insert_own ON storage.objects;
CREATE POLICY academy_certificates_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'academy_certificates'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS academy_certificates_update_own ON storage.objects;
CREATE POLICY academy_certificates_update_own ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'academy_certificates'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  )
  WITH CHECK (
    bucket_id = 'academy_certificates'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS certificates_select_scoped ON storage.objects;
CREATE POLICY certificates_select_scoped ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'academy_certificates'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );

-- comprobantes (private bucket already used by academy_payment_proofs)
DROP POLICY IF EXISTS comprobantes_read_own_or_admin ON storage.objects;
CREATE POLICY comprobantes_read_own_or_admin ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'comprobantes'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR public.is_storage_admin_for_object(bucket_id, name, owner)
    )
  );

-- other existing owner/admin scoped buckets: replace cross-tenant admin checks
DROP POLICY IF EXISTS avatars_select_scoped ON storage.objects;
CREATE POLICY avatars_select_scoped ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS cvs_select_scoped ON storage.objects;
CREATE POLICY cvs_select_scoped ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'cv-generados'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS evidence_select_scoped ON storage.objects;
CREATE POLICY evidence_select_scoped ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'evidence'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );
DROP POLICY IF EXISTS receipts_select_scoped ON storage.objects;
CREATE POLICY receipts_select_scoped ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'receipts'
    AND ((owner = (SELECT auth.uid())) OR public.is_storage_admin_for_object(bucket_id, name, owner))
  );

-- ?? URL migration (no-op today: orders.payment_proof_url=0, academy_payment_proofs=0) ??
WITH normalized AS (
  SELECT id,
         CASE
           WHEN payment_proof_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
             THEN regexp_replace(payment_proof_url, '^https?://[^/]+/storage/v1/object/public/public-assets/', '')
           WHEN payment_proof_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
             THEN regexp_replace(payment_proof_url, '^https?://worker\.arecofix\.com\.ar/public-assets/', '')
           WHEN payment_proof_url LIKE 'public-assets/%'
             THEN substr(payment_proof_url, length('public-assets/') + 1)
           WHEN payment_proof_url !~* '^https?://' AND payment_proof_url ~* 'payment-proofs/'
             THEN ltrim(payment_proof_url, '/')
           ELSE payment_proof_url
         END AS new_key
  FROM public.orders
  WHERE payment_proof_url IS NOT NULL
    AND (payment_proof_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
         OR payment_proof_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
         OR payment_proof_url LIKE 'public-assets/%'
         OR (payment_proof_url !~* '^https?://' AND payment_proof_url ~* 'payment-proofs/'))
)
UPDATE public.orders o
SET payment_proof_url = 'https://db.arecofix.com.ar/storage/v1/object/authenticated/payment-proofs/' || n.new_key,
    updated_at = now()
FROM normalized n
WHERE o.id = n.id;

WITH normalized AS (
  SELECT id,
         CASE
           WHEN file_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
             THEN regexp_replace(file_url, '^https?://[^/]+/storage/v1/object/public/public-assets/', '')
           WHEN file_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
             THEN regexp_replace(file_url, '^https?://worker\.arecofix\.com\.ar/public-assets/', '')
           WHEN file_url LIKE 'public-assets/%'
             THEN substr(file_url, length('public-assets/') + 1)
           WHEN file_url !~* '^https?://' AND file_url ~* 'payment-proofs/'
             THEN ltrim(file_url, '/')
           ELSE file_url
         END AS new_key
  FROM public.academy_payment_proofs
  WHERE file_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
     OR file_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
     OR file_url LIKE 'public-assets/%'
     OR (file_url !~* '^https?://' AND file_url ~* 'payment-proofs/')
)
UPDATE public.academy_payment_proofs a
SET file_url = n.new_key,
    updated_at = now()
FROM normalized n
WHERE a.id = n.id
  AND a.file_url IS DISTINCT FROM n.new_key;
"""
Path('supabase/migrations/20261217000300_sprint0_7c_payment_proofs_private.sql').write_text(sql, encoding='utf-8')
print(len(sql))
