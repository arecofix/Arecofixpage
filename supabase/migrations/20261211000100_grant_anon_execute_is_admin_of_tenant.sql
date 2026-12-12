-- Fix: grant EXECUTE on public.is_admin_of_tenant(uuid) back to anon.
--
-- Context
-- -------
-- The R3 hardening pass (2026-10-20) revoked EXECUTE on several SECURITY DEFINER
-- helpers, including public.is_admin_of_tenant(uuid), from the `anon` role.
-- Two policies that are still granted to `anon` call that helper:
--   * public.course_modules  -> course_modules_select_policy
--   * public.course_lessons  -> course_lessons_select_policy
-- Since PostgreSQL does not guarantee short-circuit evaluation of OR branches,
-- anonymous reads of course_modules / course_lessons failed with
--   42501 permission denied for function is_admin_of_tenant
-- which broke the public Academy/campus pages (the SSR pass and any visitor
-- without an active session).
--
-- The helper is SECURITY DEFINER but derives everything from auth.uid(), which
-- is NULL for anon, so it always returns false for anonymous callers and leaks
-- nothing. Granting it to anon keeps parity with is_admin() and
-- is_super_admin(), which anon already holds.
--
-- Idempotent and safe to re-run.
BEGIN;

REVOKE ALL ON FUNCTION public.is_admin_of_tenant(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_of_tenant(uuid)
  TO anon, authenticated, service_role;

DO $verify$
BEGIN
  IF NOT has_function_privilege('anon', 'public.is_admin_of_tenant(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon still cannot EXECUTE public.is_admin_of_tenant(uuid)';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.is_admin_of_tenant(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated cannot EXECUTE public.is_admin_of_tenant(uuid)';
  END IF;
  RAISE NOTICE 'is_admin_of_tenant(uuid) executable by anon + authenticated';
END
$verify$;

COMMIT;
