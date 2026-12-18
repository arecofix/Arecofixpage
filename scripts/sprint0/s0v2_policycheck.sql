\pset pager off
SELECT policyname, roles, cmd, qual, with_check FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND (policyname ILIKE '%public_assets%' OR policyname ILIKE '%payment_proofs%' OR policyname ILIKE '%academy_certificates%') ORDER BY policyname;
SELECT policyname, roles, cmd, qual, with_check FROM pg_policies WHERE schemaname='public' AND tablename='academy_payment_proofs' ORDER BY policyname;
