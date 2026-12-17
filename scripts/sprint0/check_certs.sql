\pset pager off
SELECT id, status, updated_at, issued_at, student_name
FROM public.course_certificates
ORDER BY updated_at DESC NULLS LAST, id;

SELECT status, count(*) FROM public.course_certificates GROUP BY status ORDER BY status;
