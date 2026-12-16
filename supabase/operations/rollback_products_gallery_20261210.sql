-- Manual rollback only. Run before any later intentional edits to backed-up rows.
-- El snapshot vive en `private` desde 20261215000100 (schema no expuesto por
-- PostgREST). Ejecutar como owner/superusuario (postgres o supabase_admin).
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;

DO $verify_gallery_backup$
BEGIN
  IF to_regclass('private._backup_products_gallery_20261210') IS NULL THEN
    RAISE EXCEPTION 'Gallery backup table is missing';
  END IF;
END
$verify_gallery_backup$;

UPDATE public.products AS p
SET gallery_urls = b.gallery_urls
FROM private._backup_products_gallery_20261210 AS b
WHERE p.id = b.id
  AND p.tenant_id IS NOT DISTINCT FROM b.tenant_id
  AND p.image_url IS NOT DISTINCT FROM b.image_url;

DO $verify_gallery_rollback$
DECLARE
  v_mismatched bigint;
BEGIN
  SELECT COUNT(*) INTO v_mismatched
  FROM public.products AS p
  JOIN private._backup_products_gallery_20261210 AS b
    ON p.id = b.id
   AND p.tenant_id IS NOT DISTINCT FROM b.tenant_id
  WHERE p.gallery_urls IS DISTINCT FROM b.gallery_urls;

  IF v_mismatched <> 0 THEN
    RAISE EXCEPTION 'Gallery rollback verification failed for % rows', v_mismatched;
  END IF;
END
$verify_gallery_rollback$;

COMMIT;
