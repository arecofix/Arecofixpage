-- Habilita Realtime para la tabla pública de cursos (/academy).
-- Sin esta publicación, los canales postgres_changes sobre `courses`
-- se suscriben pero nunca reciben INSERT/UPDATE/DELETE.
-- Idempotente: seguro de re-ejecutar.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'courses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.courses;
  END IF;
END $$;

-- REPLICA IDENTITY FULL incluye las columnas previas en payloads DELETE/UPDATE,
-- permitiendo filtrar por tenant_id y detectar despublicaciones en el cliente.
ALTER TABLE public.courses REPLICA IDENTITY FULL;
