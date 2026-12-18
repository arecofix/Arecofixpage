\pset pager off
SELECT policyname, roles, cmd, qual, with_check FROM pg_policies WHERE schemaname='public' AND tablename='academy_payment_proofs';
SELECT policyname, roles, cmd, qual, with_check FROM pg_policies WHERE schemaname='public' AND tablename='orders' AND coalesce(qual,'') ILIKE '%is_admin%';
