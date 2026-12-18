-- Sprint 0.7c fixtures: run INSIDE the test transaction, BEFORE the migration.
-- These rows let us prove that the real URL-rewrite statements in the migration
-- convert legacy public URLs, without touching production data (ROLLBACK later).

UPDATE public.orders
SET payment_proof_url = 'https://worker.arecofix.com.ar/public-assets/bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/7c-legacy-order.webp'
WHERE id = (SELECT id FROM public.orders ORDER BY created_at LIMIT 1);

INSERT INTO public.academy_payment_proofs
  (id, tenant_id, enrollment_id, user_id, file_url, status)
VALUES
  ('c0000001-0000-4000-8000-000000000001',
   'bba26ccd-59ce-471c-aac0-4c1f5513de3b',
   (SELECT id FROM public.course_enrollments ORDER BY created_at LIMIT 1),
   NULL,
   'https://db.arecofix.com.ar/storage/v1/object/public/public-assets/bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/7c-legacy-proof.webp',
   'pending');
