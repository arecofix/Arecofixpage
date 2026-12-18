-- Sprint 0 V1: course_certificates.pdf_url must never point at the now-private
-- academy_certificates bucket. Canonical value is the public PDF endpoint
-- implemented in Sprint 0.6: /api/academy/certificates/<id>/pdf
--
-- Idempotent: only rewrites NULL or storage-bucket URLs. Existing endpoint URLs
-- (the current production state: 8/8) are left untouched.
--
-- Rollback: this migration is data-only and idempotent. To roll back, restore the
-- previous values from the backup table/file created before applying:
--   backups/20261217_1800/course_certificates_pdf_url_before.json
-- (no schema object is created or dropped).

UPDATE public.course_certificates
SET pdf_url = 'https://arecofix.com.ar/api/academy/certificates/' || id::text || '/pdf'
WHERE pdf_url IS NULL
   OR pdf_url ~* '/storage/v1/object/(public|authenticated)/academy_certificates/'
   OR pdf_url ~* '(^|/)academy_certificates/';

COMMENT ON COLUMN public.course_certificates.pdf_url IS
  'Public PDF endpoint (/api/academy/certificates/<id>/pdf). Never a direct link to the private academy_certificates bucket. Sprint 0 V1.';
