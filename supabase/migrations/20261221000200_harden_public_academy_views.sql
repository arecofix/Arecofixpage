-- Endurece las vistas públicas de perfiles y limpia un trigger duplicado en courses.
-- Idempotente: seguro de re-ejecutar.

-- 1. `trg_update_courses_updated_at` duplicaba a `trg_courses_updated_at`.
--    Se conserva el trigger canónico (trigger_set_updated_at).
DROP TRIGGER IF EXISTS trg_update_courses_updated_at ON public.courses;

-- 2. `public_branch_profile` no tenía SELECT para anon; el resto de las vistas
--    públicas exponían INSERT/UPDATE/DELETE innecesarios a anon/authenticated.
--    Todas las vistas públicas de perfil quedan solo lectura para esos roles.
REVOKE ALL PRIVILEGES ON TABLE
  public.public_tenant_profile,
  public.public_branch_profile,
  public.public_brand_profile,
  public.public_category_profile
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
  public.public_tenant_profile,
  public.public_branch_profile,
  public.public_brand_profile,
  public.public_category_profile
TO anon, authenticated;
