\pset pager off
\echo '=== ROLES (superuser / login) ==='
SELECT rolname,
       rolsuper,
       rolcanlogin,
       rolcreatedb,
       rolcreaterole
FROM pg_roles
WHERE rolname NOT LIKE 'pg\_%'
ORDER BY rolsuper DESC, rolname;

\echo '=== SCHEMA OWNERS ==='
SELECT nspname, pg_get_userbyid(nspowner) AS owner
FROM pg_namespace
WHERE nspname IN ('public', 'private', 'storage', 'auth')
ORDER BY nspname;

\echo '=== TABLE OWNERS (course_certificates, course_progress, course_enrollments) ==='
SELECT c.relname,
       pg_get_userbyid(c.relowner) AS owner
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('course_certificates', 'course_progress', 'course_enrollments', 'course_exam_attempts')
ORDER BY c.relname;
