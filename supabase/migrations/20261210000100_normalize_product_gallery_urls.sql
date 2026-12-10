-- Make gallery_urls the full ordered image set, with image_url as the primary alias.
-- Run against production only after confirming the backup table name is unused.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE public._backup_products_gallery_20261210 AS
SELECT id, tenant_id, image_url, gallery_urls
FROM public.products
WHERE image_url IS NOT NULL
  AND image_url <> ''
  AND (gallery_urls IS NULL OR gallery_urls = '[]'::jsonb);

DO $verify_gallery_normalization$
DECLARE
  v_backed_up bigint;
  v_updated bigint;
  v_remaining bigint;
  v_mismatched bigint;
BEGIN
  SELECT COUNT(*) INTO v_backed_up
  FROM public._backup_products_gallery_20261210;

  UPDATE public.products AS p
  SET gallery_urls = jsonb_build_array(p.image_url)
  FROM public._backup_products_gallery_20261210 AS b
  WHERE p.id = b.id
    AND p.tenant_id IS NOT DISTINCT FROM b.tenant_id
    AND p.image_url IS NOT DISTINCT FROM b.image_url
    AND (p.gallery_urls IS NULL OR p.gallery_urls = '[]'::jsonb);
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  SELECT COUNT(*) INTO v_remaining
  FROM public.products
  WHERE image_url IS NOT NULL
    AND image_url <> ''
    AND (gallery_urls IS NULL OR gallery_urls = '[]'::jsonb);

  SELECT COUNT(*) INTO v_mismatched
  FROM public.products AS p
  JOIN public._backup_products_gallery_20261210 AS b
    ON p.id = b.id
   AND p.tenant_id IS NOT DISTINCT FROM b.tenant_id
  WHERE p.image_url IS DISTINCT FROM b.image_url
     OR p.gallery_urls IS DISTINCT FROM jsonb_build_array(b.image_url);

  RAISE NOTICE 'gallery backup rows: %, updated rows: %, empty galleries remaining: %',
    v_backed_up, v_updated, v_remaining;

  IF v_backed_up <> v_updated OR v_remaining <> 0 OR v_mismatched <> 0 THEN
    RAISE EXCEPTION 'Gallery normalization verification failed (backup %, updated %, remaining %, mismatched %)',
      v_backed_up, v_updated, v_remaining, v_mismatched;
  END IF;
END
$verify_gallery_normalization$;

COMMIT;
