from pathlib import Path

gen = Path("scripts/sprint0/_gen_7c.py")
s = gen.read_text(encoding="utf-8")
start = s.index("WITH normalized AS (")
end = s.index('"""\nPath(', start)
new_tail = r'''WITH normalized AS (
  SELECT id,
         CASE
           WHEN payment_proof_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
             THEN regexp_replace(payment_proof_url, '^https?://[^/]+/storage/v1/object/public/public-assets/', '')
           WHEN payment_proof_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
             THEN regexp_replace(payment_proof_url, '^https?://worker\.arecofix\.com\.ar/public-assets/', '')
           WHEN payment_proof_url LIKE 'public-assets/%'
             THEN substr(payment_proof_url, length('public-assets/') + 1)
           WHEN payment_proof_url !~* '^https?://' AND payment_proof_url ~* 'payment-proofs/'
             THEN ltrim(payment_proof_url, '/')
           ELSE payment_proof_url
         END AS new_key
  FROM public.orders
  WHERE payment_proof_url IS NOT NULL
    AND (payment_proof_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
         OR payment_proof_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
         OR payment_proof_url LIKE 'public-assets/%'
         OR (payment_proof_url !~* '^https?://' AND payment_proof_url ~* 'payment-proofs/'))
)
UPDATE public.orders o
SET payment_proof_url = 'https://db.arecofix.com.ar/storage/v1/object/authenticated/payment-proofs/' || n.new_key,
    updated_at = now()
FROM normalized n
WHERE o.id = n.id;

WITH normalized AS (
  SELECT id,
         CASE
           WHEN file_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
             THEN regexp_replace(file_url, '^https?://[^/]+/storage/v1/object/public/public-assets/', '')
           WHEN file_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
             THEN regexp_replace(file_url, '^https?://worker\.arecofix\.com\.ar/public-assets/', '')
           WHEN file_url LIKE 'public-assets/%'
             THEN substr(file_url, length('public-assets/') + 1)
           WHEN file_url !~* '^https?://' AND file_url ~* 'payment-proofs/'
             THEN ltrim(file_url, '/')
           ELSE file_url
         END AS new_key
  FROM public.academy_payment_proofs
  WHERE file_url ~* '^https?://[^/]+/storage/v1/object/public/public-assets/'
     OR file_url ~* '^https?://worker\.arecofix\.com\.ar/public-assets/'
     OR file_url LIKE 'public-assets/%'
     OR (file_url !~* '^https?://' AND file_url ~* 'payment-proofs/')
)
UPDATE public.academy_payment_proofs a
SET file_url = n.new_key,
    updated_at = now()
FROM normalized n
WHERE a.id = n.id
  AND a.file_url IS DISTINCT FROM n.new_key;
'''
gen.write_text(s[:start] + new_tail + s[end:], encoding="utf-8")
print("generator updated")
