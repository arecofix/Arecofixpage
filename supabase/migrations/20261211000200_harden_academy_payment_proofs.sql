-- Hardening de comprobantes de pago (Academy)
--
-- Problemas corregidos:
--  1. El bucket `comprobantes` es privado, pero el cliente guardaba la URL
--     "pública" del archivo (inaccesible y con datos financieros expuestos si
--     el bucket se volvía público). Ahora se guarda la ruta interna.
--  2. Cualquier usuario autenticado podía subir a cualquier ruta del bucket y
--     leer los comprobantes de otros alumnos.
--  3. El INSERT en `academy_payment_proofs` no validaba titularidad: se podía
--     registrar un pago sobre una inscripción ajena.
--  4. No existía política de DELETE, por lo que la limpieza de archivos
--     huérfanos (compensación tras un INSERT fallido) era imposible.
--
-- Idempotente y seguro de re-ejecutar.

BEGIN;

-- ─── Bucket: límites alineados con la interfaz ───────────────────────────────
DO $bucket$
DECLARE
  v_has_size_limit boolean;
  v_has_mime_types boolean;
BEGIN
  SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'storage' AND table_name = 'buckets' AND column_name = 'file_size_limit'
    ),
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'storage' AND table_name = 'buckets' AND column_name = 'allowed_mime_types'
    )
    INTO v_has_size_limit, v_has_mime_types;

  IF v_has_size_limit AND v_has_mime_types THEN
    UPDATE storage.buckets
    SET file_size_limit = 5242880, -- 5 MB
        allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']
    WHERE id = 'comprobantes';
  ELSE
    -- Instalaciones de storage anteriores a los límites por bucket: la
    -- validación de tamaño/MIME queda a cargo del cliente y del backend.
    RAISE NOTICE 'storage.buckets sin columnas de límite: se omite el límite de tamaño/MIME.';
  END IF;
END
$bucket$;

-- ─── storage.objects: subida sólo en la carpeta propia ───────────────────────
DROP POLICY IF EXISTS "Allow upload to comprobantes bucket" ON storage.objects;
DROP POLICY IF EXISTS "comprobantes_upload_own" ON storage.objects;
CREATE POLICY "comprobantes_upload_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'comprobantes'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ─── storage.objects: lectura propia o de administración ─────────────────────
DROP POLICY IF EXISTS "Allow read comprobantes bucket" ON storage.objects;
DROP POLICY IF EXISTS "comprobantes_read_own_or_admin" ON storage.objects;
CREATE POLICY "comprobantes_read_own_or_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'comprobantes'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
      OR public.is_super_admin()
    )
  );

-- ─── storage.objects: borrado propio mientras el comprobante esté pendiente ──
-- Si la tabla de comprobantes no existe (esquema desactualizado), se permite el
-- borrado del objeto propio para no bloquear la limpieza de archivos huérfanos.
DO $proofs_delete$
BEGIN
  EXECUTE $sql$DROP POLICY IF EXISTS "comprobantes_delete_own_pending" ON storage.objects$sql$;

  IF to_regclass('public.academy_payment_proofs') IS NULL THEN
    RAISE NOTICE 'Sin public.academy_payment_proofs: la política de borrado no valida estado del comprobante.';
    EXECUTE $sql$
      CREATE POLICY "comprobantes_delete_own_pending" ON storage.objects
        FOR DELETE TO authenticated
        USING (
          bucket_id = 'comprobantes'
          AND (storage.foldername(name))[1] = auth.uid()::text
        )
    $sql$;
    RETURN;
  END IF;

  EXECUTE $sql$
    CREATE POLICY "comprobantes_delete_own_pending" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'comprobantes'
        AND (storage.foldername(name))[1] = auth.uid()::text
        AND NOT EXISTS (
          SELECT 1
          FROM public.academy_payment_proofs AS proof
          WHERE proof.file_url = storage.objects.name
            AND proof.status <> 'pending'
        )
      )
  $sql$;
END
$proofs_delete$;

-- ─── academy_payment_proofs: titularidad, tenant e importe ───────────────────
-- La tabla puede no existir todavía en entornos con el esquema desactualizado.
DO $proofs$
BEGIN
  IF to_regclass('public.academy_payment_proofs') IS NULL THEN
    RAISE NOTICE 'public.academy_payment_proofs no existe: se omiten sus políticas.';
    RETURN;
  END IF;

  EXECUTE $sql$DROP POLICY IF EXISTS "academy_payment_proofs_insert" ON public.academy_payment_proofs$sql$;
  EXECUTE $sql$
    CREATE POLICY "academy_payment_proofs_insert" ON public.academy_payment_proofs
      FOR INSERT TO authenticated
      WITH CHECK (
        user_id = auth.uid()
        AND tenant_id = public.get_my_tenant()
        AND amount IS NOT NULL
        AND amount > 0
        AND EXISTS (
          SELECT 1
          FROM public.course_enrollments AS enrollment
          WHERE enrollment.id = academy_payment_proofs.enrollment_id
            -- Calificado a propósito: sin el prefijo, `tenant_id` se resuelve
            -- contra la propia subconsulta y la comparación sería siempre cierta.
            AND enrollment.tenant_id = academy_payment_proofs.tenant_id
            AND (
              enrollment.user_id = auth.uid()
              OR (
                enrollment.user_id IS NULL
                AND lower(enrollment.email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
              )
            )
        )
      )
  $sql$;

  EXECUTE $sql$
    COMMENT ON COLUMN public.academy_payment_proofs.file_url IS
      'Ruta interna del objeto dentro del bucket privado `comprobantes` (ej. <user_id>/<timestamp>_<archivo>.pdf). No es una URL pública: la URL firmada se genera con createSignedUrl para usuarios autorizados.'
  $sql$;
END
$proofs$;

-- ─── Verificación ────────────────────────────────────────────────────────────
DO $verify$
DECLARE
  v_public boolean;
  v_policies integer;
  v_has_public_column boolean;
BEGIN
  SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'storage' AND table_name = 'buckets' AND column_name = 'public'
    )
    INTO v_has_public_column;

  IF v_has_public_column THEN
    SELECT public INTO v_public FROM storage.buckets WHERE id = 'comprobantes';
    IF v_public IS NULL THEN
      RAISE EXCEPTION 'El bucket comprobantes no existe';
    END IF;
    IF v_public THEN
      RAISE EXCEPTION 'El bucket comprobantes debe ser privado';
    END IF;
  END IF;

  SELECT count(*) INTO v_policies
  FROM pg_policy
  WHERE polrelid = 'storage.objects'::regclass
    AND polname IN (
      'comprobantes_upload_own',
      'comprobantes_read_own_or_admin',
      'comprobantes_delete_own_pending'
    );
  IF v_policies <> 3 THEN
    RAISE EXCEPTION 'Faltan políticas de storage para comprobantes (encontradas: %)', v_policies;
  END IF;

  RAISE NOTICE 'Comprobantes: bucket privado con políticas por usuario y validación de titularidad.';
END
$verify$;

COMMIT;
