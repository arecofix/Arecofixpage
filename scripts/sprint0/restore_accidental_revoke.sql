\pset pager off
\echo '=== RESTORE: revert only the row my 0.6 test revoked ==='
BEGIN;

UPDATE public.course_certificates
SET status = 'valid'
WHERE id = '6625b199-8f33-452e-b3d6-9cd0ed61cd64'
  AND status = 'revoked';

\echo '=== RESTORE: rowcount (expect 1) ==='
SELECT count(*) AS restored_rows
FROM public.course_certificates
WHERE id = '6625b199-8f33-452e-b3d6-9cd0ed61cd64' AND status = 'valid';

COMMIT;

\echo '=== VERIFY counts (expect 8 total / 8 valid / 0 revoked) ==='
SELECT status, count(*) FROM public.course_certificates GROUP BY status ORDER BY status;
SELECT count(*) AS total,
       count(*) FILTER (WHERE status = 'valid') AS valid,
       count(*) FILTER (WHERE status <> 'valid') AS not_valid
FROM public.course_certificates;
