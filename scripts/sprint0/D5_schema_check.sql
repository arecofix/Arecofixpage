\pset pager off
\echo '=== UNIQUE INDEXES / CONSTRAINTS ON course_progress ==='
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'course_progress'
ORDER BY indexname;

\echo '=== COLUMNS: course_progress, course_enrollments, course_certificates, course_exam_questions, course_exam_submissions, course_lessons, course_modules, courses ==='
SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('course_progress','course_enrollments','course_certificates',
                     'course_exam_questions','course_exam_submissions',
                     'course_lessons','course_modules','courses')
ORDER BY table_name, ordinal_position;

\echo '=== CURRENT FUNCTION DEFS: has INSERT certificate? calls mcc? ==='
SELECT 'private.mark_content_completed' AS fn,
       pg_get_functiondef('private.mark_content_completed(uuid)'::regprocedure) LIKE '%INSERT INTO public.course_certificates%' AS has_insert_certs,
       pg_get_functiondef('private.mark_content_completed(uuid)'::regprocedure) LIKE '%user_email_required%' AS has_email_validation
UNION ALL
SELECT 'private.submit_exam',
       pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure) LIKE '%private.mark_content_completed%' AS calls_mcc,
       pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure) LIKE '%public.course_progress%' AS touches_course_progress
UNION ALL
SELECT 'private.get_public_certificate_data',
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure) LIKE '%pdf_url%' AS returns_pdf_url,
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure) LIKE '%status = ''valid''%' AS filters_valid;

\echo '=== certificate baseline ==='
SELECT count(*) AS total,
       count(*) FILTER (WHERE status = 'valid') AS valid,
       count(*) FILTER (WHERE status <> 'valid') AS not_valid
FROM public.course_certificates;

\echo '=== public wrappers for these functions ==='
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('mark_content_completed','submit_exam','get_exam_questions','get_public_certificate_data')
ORDER BY p.proname;
