\pset pager off
BEGIN;

\echo '=== 0.8 FUNC TEST: baseline inside txn ==='
SELECT count(*) AS certs_before FROM public.course_certificates;
SELECT count(*) AS progress_rows_before
FROM public.course_progress
WHERE email = 'maxilubreze@gmail.com'
  AND content_id = 'fc652685-1a95-416b-99c1-677ed93a5612';

\echo '=== 0.8 FUNC TEST: simulate student JWT claims (local to txn) ==='
SELECT set_config('request.jwt.claims', '{"email":"maxilubreze@gmail.com"}', true) IS NOT NULL AS claims_set;

\echo '=== 0.8 FUNC TEST: call public.mark_content_completed ==='
SELECT public.mark_content_completed('fc652685-1a95-416b-99c1-677ed93a5612'::uuid) AS payload;

\echo '=== 0.8 FUNC TEST: payload keys (expect progress/completed/total only, NO certificate_id) ==='
WITH p AS (
    SELECT public.mark_content_completed('fc652685-1a95-416b-99c1-677ed93a5612'::uuid) AS v
)
SELECT jsonb_object_keys(v) AS key FROM p ORDER BY 1;

\echo '=== 0.8 FUNC TEST: payload contains certificate_id? (expect f) ==='
WITH p AS (
    SELECT public.mark_content_completed('fc652685-1a95-416b-99c1-677ed93a5612'::uuid) AS v
)
SELECT (v ? 'certificate_id') AS has_certificate_id FROM p;

\echo '=== 0.8 FUNC TEST: certificates after call, inside txn (expect 8) ==='
SELECT count(*) AS certs_after_call FROM public.course_certificates;

\echo '=== 0.8 FUNC TEST: progress row written inside txn (expect 1) ==='
SELECT count(*) AS progress_rows_after
FROM public.course_progress
WHERE email = 'maxilubreze@gmail.com'
  AND content_id = 'fc652685-1a95-416b-99c1-677ed93a5612';

ROLLBACK;

\echo '=== 0.8 FUNC TEST: after ROLLBACK (expect certs 8, progress back to baseline) ==='
SELECT count(*) AS certs_final FROM public.course_certificates;
SELECT count(*) AS progress_rows_final
FROM public.course_progress
WHERE email = 'maxilubreze@gmail.com'
  AND content_id = 'fc652685-1a95-416b-99c1-677ed93a5612';

\echo '=== 0.8 FUNC TEST: certificate counts by status (expect 8/8/0) ==='
SELECT count(*) AS total,
       count(*) FILTER (WHERE status = 'valid') AS valid,
       count(*) FILTER (WHERE status <> 'valid') AS not_valid
FROM public.course_certificates;
