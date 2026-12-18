\pset pager off
WITH assertions(name, ok, detail) AS (
  VALUES
    ('all_cert_pdf_urls_are_public_endpoint',
     (SELECT count(*) FROM public.course_certificates
      WHERE pdf_url = 'https://arecofix.com.ar/api/academy/certificates/' || id::text || '/pdf') = 8,
     'endpoint rows=' || (SELECT count(*) FROM public.course_certificates
      WHERE pdf_url = 'https://arecofix.com.ar/api/academy/certificates/' || id::text || '/pdf')),
    ('zero_cert_pdf_urls_point_to_private_bucket',
     NOT EXISTS (
       SELECT 1 FROM public.course_certificates
       WHERE pdf_url ~* '/storage/v1/object/(public|authenticated)/academy_certificates/'
          OR pdf_url ~* '(^|/)academy_certificates/'
     ),
     'storage URLs'),
    ('cert_total_unchanged_8',
     (SELECT count(*) FROM public.course_certificates) = 8,
     'count=' || (SELECT count(*) FROM public.course_certificates))
)
SELECT json_build_object(
  'v1_verify', bool_and(ok),
  'checks_total', count(*),
  'failures', coalesce(json_agg(json_build_object('name', name, 'detail', detail)) FILTER (WHERE NOT ok), '[]'::json)
)::text AS v1_verify_summary
FROM assertions;
