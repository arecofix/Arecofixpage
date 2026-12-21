-- Permite la pre-inscripción pública anónima (y de usuarios logueados) en cursos activos,
-- sin abrir lectura/escritura del resto de las matrículas.
-- Idempotente: seguro de re-ejecutar.

-- 1. El rol anon solo puede INSERTAR las columnas mínimas del formulario público.
--    Se revocan privilegios amplios previos (SELECT/UPDATE/DELETE/INSERT total).
REVOKE ALL PRIVILEGES ON TABLE public.course_enrollments FROM anon;

GRANT INSERT (
  id,
  course_id,
  user_id,
  full_name,
  email,
  phone,
  status,
  tenant_id,
  created_at
) ON TABLE public.course_enrollments TO anon;

-- 2. Política permisiva acotada: la matrícula pública nace siempre `pending`,
--    sin usuario asignado (o el propio usuario autenticado), y debe apuntar a un
--    curso activo del tenant activo dueño del curso.
DROP POLICY IF EXISTS course_enrollments_insert_public_pending ON public.course_enrollments;

CREATE POLICY course_enrollments_insert_public_pending
ON public.course_enrollments
FOR INSERT
TO anon, authenticated
WITH CHECK (
  status = 'pending'
  AND (
    user_id IS NULL
    OR user_id = (SELECT auth.uid())
  )
  AND tenant_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.courses AS c
    JOIN public.tenants AS t ON t.id = c.tenant_id
    WHERE c.id = course_enrollments.course_id
      AND c.is_active = true
      AND c.tenant_id = course_enrollments.tenant_id
      AND t.is_active = true
  )
);
