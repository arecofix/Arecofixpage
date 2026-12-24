-- Fix: course_lessons SELECT for anon produced 42501 permission denied
-- on public.course_enrollments.
--
-- Root cause
-- ----------
-- public.course_lessons_select_policy was granted TO authenticated, anon and its
-- USING expression contains a subquery against public.course_enrollments.
-- PostgreSQL checks table privileges for every relation referenced by an
-- applicable RLS policy, even when auth.uid() is NULL and the branch can never
-- match. `anon` has no SELECT privilege on course_enrollments, so public reads
-- of course_lessons failed with:
--   42501 permission denied for table course_enrollments
-- (PostgREST surfaces this as HTTP 401). The public Academy course detail
-- requests lesson contents for every module, so each view generated one
-- production_error per module.
--
-- The policy never granted rows to anon anyway: every branch depends on an
-- authenticated identity (admin role, enrollment email/user, or course author).
-- Removing anon from the policy makes PostgreSQL return zero rows without
-- evaluating the course_enrollments subquery, while preserving the exact same
-- access rules for authenticated users.
--
-- Idempotent and safe to re-run.
BEGIN;

DROP POLICY IF EXISTS course_lessons_select_policy ON public.course_lessons;

CREATE POLICY course_lessons_select_policy
  ON public.course_lessons
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_of_tenant(tenant_id)
    OR public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
        AND profiles.role = ANY (
          ARRAY['admin'::text, 'staff'::text, 'super_admin'::text, 'tenant_owner'::text]
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.course_modules cm
      JOIN public.course_enrollments ce ON ce.course_id = cm.course_id
      WHERE cm.id = course_lessons.module_id
        AND ce.status = 'confirmed'::text
        AND (
          lower(ce.email) = lower(COALESCE(((SELECT auth.jwt()) ->> 'email'::text), ''::text))
          OR (ce.user_id IS NOT NULL AND ce.user_id = (SELECT auth.uid()))
        )
        AND (cm.unlock_date IS NULL OR cm.unlock_date <= now())
    )
    OR EXISTS (
      SELECT 1
      FROM public.course_modules cm
      JOIN public.courses c ON c.id = cm.course_id
      WHERE cm.id = course_lessons.module_id
        AND c.author_id = (SELECT auth.uid())
    )
  );

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'course_lessons'
      AND policyname = 'course_lessons_select_policy'
      AND 'anon' = ANY (roles)
  ) THEN
    RAISE EXCEPTION 'course_lessons_select_policy still applies to anon';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'course_lessons'
      AND policyname = 'course_lessons_select_policy'
      AND 'authenticated' = ANY (roles)
  ) THEN
    RAISE EXCEPTION 'course_lessons_select_policy does not apply to authenticated';
  END IF;

  IF NOT has_table_privilege('anon', 'public.course_lessons', 'SELECT') THEN
    RAISE EXCEPTION 'anon lacks SELECT on public.course_lessons';
  END IF;

  RAISE NOTICE 'course_lessons_select_policy now scoped to authenticated; anon reads return 0 rows without error';
END
$verify$;

COMMIT;
