\pset pager off
SELECT id, title FROM public.courses ORDER BY created_at LIMIT 3;
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.course_certificates'::regclass;
SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='course_certificates' ORDER BY ordinal_position;
