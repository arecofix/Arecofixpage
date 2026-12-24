-- Align stale SEO metadata of the television repair service with its current
-- admin-managed name and short description (it previously referenced consoles).
UPDATE public.services
SET seo_title = left(btrim(name), 60) || ' | Arecofix',
    seo_description = left(btrim(short_description), 160),
    updated_at = now()
WHERE slug = 'reparacion-de-consolas-de-videojuegos'
  AND name ILIKE '%televis%'
  AND (
    seo_title ILIKE '%consolas%'
    OR seo_description ILIKE '%consolas%'
  );
