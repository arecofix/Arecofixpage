\pset pager off
SELECT count(*) AS academy_payment_proofs_total,
       count(file_url) AS with_file_url,
       count(DISTINCT file_url) AS distinct_file_url,
       count(*) FILTER (WHERE file_url ~* '/object/public/public-assets/' OR file_url ~* 'worker\.arecofix\.com\.ar/public-assets/' OR file_url LIKE 'public-assets/%') AS legacy_public_urls
FROM public.academy_payment_proofs;
SELECT status, count(*) FROM public.academy_payment_proofs GROUP BY 1 ORDER BY 1;
SELECT count(*) AS orders_total,
       count(payment_proof_url) AS with_payment_proof_url,
       count(*) FILTER (WHERE payment_proof_url ~* '/object/public/public-assets/' OR payment_proof_url ~* 'worker\.arecofix\.com\.ar/public-assets/' OR payment_proof_url LIKE 'public-assets/%') AS legacy_public_urls
FROM public.orders;
SELECT * FROM public.storage.buckets LIMIT 0;
