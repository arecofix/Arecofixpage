-- Fix public services catalog data/RLS support and child tenant ownership.

-- 1. Backfill tenant_id on child rows from their parent service.
UPDATE public.service_features sf
SET tenant_id = s.tenant_id
FROM public.services s
WHERE sf.service_id = s.id
  AND (sf.tenant_id IS NULL OR sf.tenant_id <> s.tenant_id);

UPDATE public.service_blocks sb
SET tenant_id = s.tenant_id
FROM public.services s
WHERE sb.owner_type = 'service'
  AND sb.owner_id = s.id
  AND (sb.tenant_id IS NULL OR sb.tenant_id <> s.tenant_id);

-- 2. Expand malformed JSON-array feature labels into individual feature rows.
DO $$
DECLARE
  r RECORD;
  item RECORD;
  v_json jsonb;
  v_base integer;
BEGIN
  FOR r IN
    SELECT id, service_id, tenant_id, label, icon, order_index
    FROM public.service_features
    WHERE btrim(label) LIKE '[%]'
  LOOP
    BEGIN
      v_json := btrim(r.label)::jsonb;
    EXCEPTION WHEN others THEN
      v_json := NULL;
    END;

    IF v_json IS NOT NULL AND jsonb_typeof(v_json) = 'array' THEN
      v_base := COALESCE(r.order_index, 0) * 100;
      FOR item IN
        SELECT value AS label, ord::int AS pos
        FROM jsonb_array_elements_text(v_json) WITH ORDINALITY AS t(value, ord)
      LOOP
        IF btrim(COALESCE(item.label, '')) <> '' THEN
          INSERT INTO public.service_features (service_id, tenant_id, label, icon, order_index)
          VALUES (
            r.service_id,
            r.tenant_id,
            left(btrim(item.label), 120),
            COALESCE(r.icon, 'fa-check'),
            v_base + item.pos
          );
        END IF;
      END LOOP;
      DELETE FROM public.service_features WHERE id = r.id;
    END IF;
  END LOOP;
END $$;

-- 3. Normalize invalid icon classes.
UPDATE public.services
SET icon = btrim(icon)
WHERE icon IS NOT NULL
  AND btrim(icon) <> icon
  AND btrim(icon) ~* '^fa-[a-z0-9-]{2,}$';

UPDATE public.services
SET icon = 'fa-tools'
WHERE icon IS NOT NULL
  AND (
    btrim(icon) = ''
    OR btrim(icon) !~* '^fa-[a-z0-9-]{2,}$'
    OR lower(btrim(icon)) IN ('fa-solid', 'fa-regular', 'fa-brands', 'fas', 'far', 'fab')
  );

UPDATE public.service_features
SET icon = 'fa-check'
WHERE icon IS NOT NULL
  AND (
    btrim(icon) = ''
    OR btrim(icon) !~* '^fa-[a-z0-9-]{2,}$'
    OR lower(btrim(icon)) IN ('fa-solid', 'fa-regular', 'fa-brands', 'fas', 'far', 'fab')
  );

-- 4. Migrate legacy service_list block content key `limit` to `maxItems`.
UPDATE public.service_blocks
SET content = (content - 'limit') || jsonb_build_object('maxItems', content->'limit')
WHERE block_type = 'service_list'
  AND content ? 'limit'
  AND NOT (content ? 'maxItems');

-- 5. Ensure child rows always inherit tenant_id from the parent service.
CREATE OR REPLACE FUNCTION public.set_service_child_tenant_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'service_features' THEN
    SELECT s.tenant_id INTO v_tenant_id
    FROM public.services s
    WHERE s.id = NEW.service_id;
    IF v_tenant_id IS NOT NULL THEN
      NEW.tenant_id := v_tenant_id;
    END IF;
  ELSIF TG_TABLE_NAME = 'service_blocks' THEN
    IF NEW.owner_type = 'service' THEN
      SELECT s.tenant_id INTO v_tenant_id
      FROM public.services s
      WHERE s.id = NEW.owner_id;
      IF v_tenant_id IS NOT NULL THEN
        NEW.tenant_id := v_tenant_id;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_service_features_set_tenant ON public.service_features;
CREATE TRIGGER trg_service_features_set_tenant
BEFORE INSERT OR UPDATE ON public.service_features
FOR EACH ROW EXECUTE FUNCTION public.set_service_child_tenant_id();

DROP TRIGGER IF EXISTS trg_service_blocks_set_tenant ON public.service_blocks;
CREATE TRIGGER trg_service_blocks_set_tenant
BEFORE INSERT OR UPDATE ON public.service_blocks
FOR EACH ROW EXECUTE FUNCTION public.set_service_child_tenant_id();

-- 6. Remove overly permissive legacy policies that bypass tenant checks.
DROP POLICY IF EXISTS "Permitir insert a authenticated" ON public.service_features;
DROP POLICY IF EXISTS "Permitir select a authenticated" ON public.service_features;
DROP POLICY IF EXISTS "Allow authenticated insert on service_blocks" ON public.service_blocks;
DROP POLICY IF EXISTS "Allow authenticated select on service_blocks" ON public.service_blocks;

-- 7. Public services RPC returns the full service row plus category name.
DROP FUNCTION IF EXISTS public.get_public_services(text);
CREATE OR REPLACE FUNCTION public.get_public_services(p_tenant_slug text)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  description text,
  estimated_time text,
  image_url text,
  is_active boolean,
  created_at timestamptz,
  duration_minutes integer,
  price numeric,
  category_id uuid,
  tenant_id uuid,
  updated_at timestamptz,
  branch_id uuid,
  short_description text,
  long_description text,
  base_price numeric,
  price_currency text,
  icon text,
  is_quotable boolean,
  is_bookable boolean,
  is_published boolean,
  template_slug text,
  hero_image_url text,
  seo_title text,
  seo_description text,
  canonical_url text,
  og_image_url text,
  published_at timestamptz,
  deleted_at timestamptz,
  category_name text
)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT
    s.id,
    s.name,
    s.slug,
    s.description,
    s.estimated_time,
    s.image_url,
    s.is_active,
    s.created_at,
    s.duration_minutes,
    s.price,
    s.category_id,
    s.tenant_id,
    s.updated_at,
    s.branch_id,
    s.short_description::text,
    s.long_description,
    s.base_price,
    s.price_currency::text,
    s.icon::text,
    s.is_quotable,
    s.is_bookable,
    s.is_published,
    s.template_slug::text,
    s.hero_image_url,
    s.seo_title::text,
    s.seo_description::text,
    s.canonical_url,
    s.og_image_url,
    s.published_at,
    s.deleted_at,
    c.name::text AS category_name
  FROM public.services s
  JOIN public.tenants t ON t.id = s.tenant_id
  LEFT JOIN public.categories c ON c.id = s.category_id AND c.deleted_at IS NULL
  WHERE t.slug = p_tenant_slug
    AND t.is_active = true
    AND s.deleted_at IS NULL
    AND s.is_published = true
  ORDER BY s.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_services(text) TO anon, authenticated;
