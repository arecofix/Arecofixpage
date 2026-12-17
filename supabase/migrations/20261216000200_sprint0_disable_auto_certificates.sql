-- Migración Sprint 0.2 — deshabilitar emisión automática de certificados
-- Se reemplazan private.mark_content_completed y private.submit_exam.
--  * mark_content_completed: se elimina la emisión automática de certificados
--    (sin aprobación docente). Se conserva el progreso en course_progress y ya
--    no se devuelve certificate_id.
--  * submit_exam: se elimina la llamada a private.mark_content_completed
--    al aprobar; al aprobar el examen el progreso se actualiza
--    directamente en course_progress y el retorno ya no incluye 'progress'.
-- private.mark_content_completed(uuid)
CREATE OR REPLACE FUNCTION private.mark_content_completed(p_content_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE
    v_email TEXT;
    v_uid UUID;
    v_tenant_id UUID;
    v_course_id UUID;
    v_total_contents INTEGER := 0;
    v_completed_contents INTEGER := 0;
    v_progress NUMERIC := 0.0;
    v_student_name TEXT := 'Estudiante Arecofix';
    v_sub_status TEXT;
BEGIN
    v_email := auth.jwt() ->> 'email';
    v_uid := auth.uid();

    IF v_email IS NULL AND v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF v_email IS NULL THEN
        RAISE EXCEPTION 'user_email_required' USING ERRCODE = '23502';
    END IF;

    IF v_uid IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = v_uid AND role IN ('admin', 'staff', 'super_admin', 'tenant_owner')
    ) THEN
        SELECT status INTO v_sub_status
        FROM public.academy_subscriptions
        WHERE user_id = v_uid
        LIMIT 1;

        IF v_sub_status IS NOT NULL AND v_sub_status IN ('suspended', 'expired') THEN
            RAISE EXCEPTION 'Membership expired. Cannot complete lessons.' USING ERRCODE = '42501';
        END IF;
    END IF;

    SELECT c.tenant_id, m.course_id INTO v_tenant_id, v_course_id
    FROM public.course_lessons c
    JOIN public.course_modules m ON m.id = c.module_id
    WHERE c.id = p_content_id;

    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'Content not found';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.course_enrollments
        WHERE course_id = v_course_id 
          AND (
            (v_email IS NOT NULL AND lower(email) = lower(v_email))
            OR (user_id IS NOT NULL AND user_id = v_uid)
          )
          AND status = 'confirmed'
    ) AND NOT EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE id = v_uid 
          AND role IN ('admin', 'staff', 'super_admin', 'tenant_owner')
    ) THEN
        RAISE EXCEPTION 'Not enrolled in this course';
    END IF;

    SELECT COALESCE(full_name, v_student_name) INTO v_student_name
    FROM public.course_enrollments
    WHERE course_id = v_course_id
      AND (
        (v_email IS NOT NULL AND lower(email) = lower(v_email))
        OR (user_id IS NOT NULL AND user_id = v_uid)
      )
    LIMIT 1;

    INSERT INTO public.course_progress (tenant_id, email, course_id, content_id, user_id)
    VALUES (v_tenant_id, v_email, v_course_id, p_content_id, v_uid)
    ON CONFLICT (email, content_id) DO UPDATE
    SET completed_at = now(),
        user_id = COALESCE(public.course_progress.user_id, EXCLUDED.user_id);

    SELECT COUNT(*) INTO v_total_contents
    FROM public.course_lessons c
    JOIN public.course_modules m ON m.id = c.module_id
    WHERE m.course_id = v_course_id;

    SELECT COUNT(*) INTO v_completed_contents
    FROM public.course_progress
    WHERE course_id = v_course_id 
      AND (
        (v_email IS NOT NULL AND lower(email) = lower(v_email))
        OR (user_id IS NOT NULL AND user_id = v_uid)
      );

    v_progress := (v_completed_contents::NUMERIC / NULLIF(v_total_contents, 0)::NUMERIC) * 100.0;


    RETURN jsonb_build_object(
        'progress', v_progress,
        'completed', v_completed_contents,
        'total', v_total_contents
    );
END;
$function$;

-- private.submit_exam(uuid,jsonb)
CREATE OR REPLACE FUNCTION private.submit_exam(p_content_id uuid, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE
    v_email TEXT;
    v_uid UUID;
    v_tenant_id UUID;
    v_course_id UUID;
    v_passing_score NUMERIC := 60.0;
    v_total_questions INTEGER := 0;
    v_correct_answers INTEGER := 0;
    v_score NUMERIC := 0.0;
    v_passed BOOLEAN := false;
    v_metadata JSONB;
    v_answer JSONB;
    v_q_id UUID;
    v_q_idx INTEGER;
    v_real_idx INTEGER;
    v_has_access BOOLEAN := false;
    v_sub_status TEXT;
BEGIN
    v_email := auth.jwt() ->> 'email';
    v_uid := auth.uid();

    IF v_email IS NULL AND v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF v_email IS NULL THEN
        RAISE EXCEPTION 'user_email_required' USING ERRCODE = '23502';
    END IF;

    IF v_uid IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = v_uid AND role IN ('admin', 'staff', 'super_admin', 'tenant_owner')
    ) THEN
        SELECT status INTO v_sub_status
        FROM public.academy_subscriptions
        WHERE user_id = v_uid
        LIMIT 1;

        IF v_sub_status IS NOT NULL AND v_sub_status IN ('suspended', 'expired') THEN
            RAISE EXCEPTION 'Membership expired. Cannot submit exam.' USING ERRCODE = '42501';
        END IF;
    END IF;

    SELECT m.tenant_id, m.course_id, c.metadata INTO v_tenant_id, v_course_id, v_metadata
    FROM public.course_lessons c
    JOIN public.course_modules m ON m.id = c.module_id
    WHERE c.id = p_content_id;

    IF v_tenant_id IS NULL THEN
        RAISE EXCEPTION 'Exam content not found';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE id = v_uid 
          AND role IN ('admin', 'staff', 'super_admin', 'tenant_owner')
    ) THEN
        v_has_access := true;
    ELSE
        IF EXISTS (
            SELECT 1 FROM public.course_lessons c
            JOIN public.course_modules cm ON cm.id = c.module_id
            JOIN public.course_enrollments ce ON ce.course_id = cm.course_id
            WHERE c.id = p_content_id 
              AND ce.status = 'confirmed'
              AND (
                (v_email IS NOT NULL AND lower(ce.email) = lower(v_email))
                OR (ce.user_id IS NOT NULL AND ce.user_id = v_uid)
              )
        ) THEN 
            v_has_access := true; 
        END IF;
    END IF;

    IF NOT v_has_access THEN 
        RAISE EXCEPTION 'Access denied'; 
    END IF;

    v_passing_score := COALESCE((v_metadata->>'passing_score')::NUMERIC, 60.0);

    SELECT count(*) INTO v_total_questions 
    FROM public.course_exam_questions 
    WHERE content_id = p_content_id;

    IF v_total_questions = 0 THEN 
        RAISE EXCEPTION 'Exam has no questions'; 
    END IF;

    FOR v_answer IN SELECT * FROM jsonb_array_elements(p_answers)
    LOOP
        v_q_id := (v_answer->>'question_id')::UUID;
        v_q_idx := (v_answer->>'selected_index')::INTEGER;
        
        SELECT correct_option_index INTO v_real_idx 
        FROM public.course_exam_questions 
        WHERE id = v_q_id AND content_id = p_content_id;
        
        IF v_real_idx IS NOT NULL AND v_real_idx = v_q_idx THEN 
            v_correct_answers := v_correct_answers + 1; 
        END IF;
    END LOOP;

    v_score := (v_correct_answers::NUMERIC / v_total_questions::NUMERIC) * 100.0;
    v_passed := v_score >= v_passing_score;

    INSERT INTO public.course_exam_submissions (content_id, tenant_id, email, answers, score, passed)
    VALUES (p_content_id, v_tenant_id, v_email, p_answers, v_score, v_passed);

    IF v_passed THEN
        INSERT INTO public.course_progress (tenant_id, email, course_id, content_id, user_id)
        VALUES (v_tenant_id, v_email, v_course_id, p_content_id, v_uid)
        ON CONFLICT (email, content_id) DO UPDATE
        SET completed_at = now(),
            user_id = COALESCE(public.course_progress.user_id, EXCLUDED.user_id);
    END IF;

    RETURN jsonb_build_object(
        'score', v_score,
        'passed', v_passed,
        'correct_answers', v_correct_answers,
        'total_questions', v_total_questions
    );
END;
$function$;
