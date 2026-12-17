-- Sprint 0.6 — RPC pública de certificados: sin PII y solo certificados válidos.
--
-- Hallazgos de auditoría:
--   #4  certificados revocados seguían siendo consultables/descargables
--   #13 course_certificates_public_verify expone PII (se trata en Sprint 0.5)
--
-- Antes:
--   private.get_public_certificate_data devolvía success:true para CUALQUIER
--   estado e incluía pdf_url, instructor_name y demás datos no necesarios.
-- Ahora:
--   - Solo responde para status = 'valid'. Cualquier otro estado (revoked,
--     pending, etc.) o inexistente -> {success:false, status:'not_found'}.
--   - Solo devuelve campos no sensibles:
--       success, id, course_name, student_name, issued_at, status
--     SIN email, student_dni, user_id, tenant_id, pdf_url, instructor_name.
--   - Se conserva el patrón del proyecto: la lógica real vive en `private`
--     (SECURITY DEFINER, search_path fijado) y el wrapper `public` es
--     SECURITY INVOKER delegando en `private`. PostgREST expone solo `public`.
--
-- IMPORTANTE: se mantiene el nombre de parámetro `p_cert_id` porque PostgREST
-- resuelve los argumentos por nombre y los clientes envían { p_cert_id: ... }.
-- Renombrarlo rompería el RPC y el endpoint PDF.

CREATE OR REPLACE FUNCTION private.get_public_certificate_data(p_cert_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE
    v_record RECORD;
BEGIN
    IF p_cert_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'status', 'invalid_id'
        );
    END IF;

    SELECT cc.id,
           c.title AS course_title,
           cc.student_name,
           cc.issued_at,
           cc.status
    INTO v_record
    FROM public.course_certificates cc
    JOIN public.courses c ON c.id = cc.course_id
    WHERE cc.id = p_cert_id
      AND cc.status = 'valid'
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'status', 'not_found'
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'id', v_record.id,
        'course_name', v_record.course_title,
        'student_name', v_record.student_name,
        'issued_at', v_record.issued_at,
        'status', v_record.status
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_certificate_data(p_cert_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY INVOKER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
    SELECT private.get_public_certificate_data(p_cert_id);
$function$;

REVOKE ALL ON FUNCTION private.get_public_certificate_data(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.get_public_certificate_data(uuid) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_public_certificate_data(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_certificate_data(uuid) TO anon, authenticated, service_role;
