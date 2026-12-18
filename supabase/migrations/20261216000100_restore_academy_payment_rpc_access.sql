-- Restore authenticated access to the Academy payment RPCs.
--
-- Context: 20261108000000_fix_linter_and_invoices_created_at.sql revoked EXECUTE
-- on register_academy_payment, register_enrollment_payment and
-- void_academy_payment from anon/authenticated to clear the
-- authenticated_security_definer_function_executable linter warning and left
-- them service_role-only. The admin Academy page calls register_academy_payment
-- and void_academy_payment directly with the user's Supabase session, so every
-- payment registration/void failed with 403 (permission denied for function).
--
-- Fix: follow the R3/R4 pattern used for the other business RPCs. Keep the
-- SECURITY DEFINER implementations in the private schema, add explicit
-- tenant-scoped admin authorization inside them, and expose SECURITY INVOKER
-- wrappers in public for authenticated and service_role. anon gets nothing.
-- The private schema already has USAGE grants for authenticated and
-- service_role from earlier hardening migrations.
-- register_enrollment_payment is an unused alias (and is owned by
-- supabase_admin), so it is intentionally left untouched.
--
-- Idempotent and safe to re-run.

BEGIN;

DO $migration$
BEGIN
  IF to_regprocedure('public.register_academy_payment(uuid,numeric,text,timestamptz,integer,text,uuid)') IS NULL
     OR to_regprocedure('public.void_academy_payment(uuid,uuid,text)') IS NULL THEN
    RAISE NOTICE 'Academy payment RPCs not present in this database; skipping.';
    RETURN;
  END IF;

  EXECUTE $sql$
    CREATE OR REPLACE FUNCTION private.register_academy_payment(
      p_enrollment_id uuid,
      p_amount numeric,
      p_payment_method text,
      p_paid_at timestamptz DEFAULT now(),
      p_period_number integer DEFAULT NULL,
      p_notes text DEFAULT NULL,
      p_created_by uuid DEFAULT NULL
    ) RETURNS public.academy_payments
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, private, pg_temp
    AS $fn$
    DECLARE
      v_enrollment public.course_enrollments;
      v_payment public.academy_payments;
      v_receipt text;
      v_new_due timestamptz;
      v_new_expires timestamptz;
      v_new_status text;
      v_new_paid_count int;
      v_creator_id uuid;
      v_tenant_id uuid;
      v_period int;
      v_jwt_role text;
    BEGIN
      v_jwt_role := COALESCE(auth.role(), '');

      -- Only authenticated users (authorized below per tenant), service_role
      -- backend callers, or direct owner sessions (migrations/tests) may run.
      IF v_jwt_role = 'authenticated' THEN
        IF auth.uid() IS NULL THEN
          RAISE EXCEPTION 'Autenticación requerida' USING ERRCODE = '42501';
        END IF;
      ELSIF v_jwt_role <> 'service_role'
            AND session_user NOT IN ('postgres', 'supabase_admin') THEN
        RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
      END IF;

      -- 1. Validar monto
      IF p_amount IS NULL OR p_amount <= 0 THEN
        RAISE EXCEPTION 'El monto del pago debe ser mayor a cero';
      END IF;

      -- 2. Validar enrollment y lock para update
      SELECT * INTO v_enrollment
      FROM public.course_enrollments
      WHERE id = p_enrollment_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Enrollment no encontrado';
      END IF;

      v_tenant_id := COALESCE(v_enrollment.tenant_id, public.get_my_tenant());

      -- 2b. Autorización: solo administración del tenant (o super_admin).
      IF v_jwt_role = 'authenticated' THEN
        IF NOT (
          public.is_admin_of_tenant(v_tenant_id)
          OR (public.is_admin() AND v_tenant_id = public.get_current_tenant_id())
        ) THEN
          RAISE EXCEPTION 'No autorizado para registrar pagos en esta matrícula'
            USING ERRCODE = '42501';
        END IF;
        v_creator_id := auth.uid();
      ELSE
        v_creator_id := COALESCE(p_created_by, auth.uid());
      END IF;

      IF v_enrollment.payment_plan_status IN ('cancelled', 'completed') THEN
        RAISE EXCEPTION 'Enrollment no admite pagos en estado %', v_enrollment.payment_plan_status;
      END IF;

      v_new_paid_count := COALESCE(v_enrollment.installments_paid, 0) + 1;
      v_period := COALESCE(p_period_number, v_new_paid_count);

      -- 3. Generar receipt_number único
      v_receipt := 'REC-ACAD-' || to_char(COALESCE(p_paid_at, now()), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6));

      -- 4. Insertar pago
      INSERT INTO public.academy_payments (
        tenant_id,
        user_id,
        enrollment_id,
        amount,
        currency_id,
        status,
        payment_method_id,
        paid_at,
        receipt_number,
        period_number,
        notes,
        created_by
      ) VALUES (
        v_tenant_id,
        v_enrollment.user_id,
        p_enrollment_id,
        p_amount,
        'ARS',
        'approved',
        COALESCE(p_payment_method, 'cash'),
        COALESCE(p_paid_at, now()),
        v_receipt,
        v_period,
        p_notes,
        v_creator_id
      ) RETURNING * INTO v_payment;

      -- 5. Insertar movimiento de caja
      INSERT INTO public.cash_movements (
        tenant_id,
        type,
        category,
        amount,
        payment_method,
        notes,
        reference_id,
        reference_type,
        created_by,
        created_at
      ) VALUES (
        v_tenant_id,
        'income',
        'academy',
        p_amount,
        COALESCE(p_payment_method, 'cash'),
        'Cobro academia — ' || v_receipt,
        v_payment.id,
        'academy_payment',
        v_creator_id,
        COALESCE(p_paid_at, now())
      );

      -- 6. Calcular nuevos vencimientos y estado del enrollment
      IF v_new_paid_count >= COALESCE(v_enrollment.installments_count, 1) THEN
        v_new_due := NULL;
        v_new_expires := COALESCE(v_enrollment.expires_at, COALESCE(p_paid_at, now())) + INTERVAL '1 year';
        v_new_status := 'completed';
      ELSE
        IF v_enrollment.next_due_date IS NOT NULL AND v_enrollment.next_due_date > COALESCE(p_paid_at, now()) THEN
          v_new_due := v_enrollment.next_due_date + INTERVAL '1 month';
        ELSE
          v_new_due := COALESCE(p_paid_at, now()) + INTERVAL '1 month';
        END IF;
        v_new_expires := v_new_due + INTERVAL '7 days';
        v_new_status := 'active';
      END IF;

      UPDATE public.course_enrollments
      SET installments_paid = v_new_paid_count,
          next_due_date = v_new_due,
          expires_at = v_new_expires,
          payment_plan_status = v_new_status,
          status = 'confirmed',
          updated_at = now()
      WHERE id = p_enrollment_id;

      RETURN v_payment;
    END;
    $fn$;

    REVOKE ALL ON FUNCTION private.register_academy_payment(uuid, numeric, text, timestamptz, integer, text, uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION private.register_academy_payment(uuid, numeric, text, timestamptz, integer, text, uuid) TO authenticated, service_role;

    CREATE OR REPLACE FUNCTION private.void_academy_payment(
      p_payment_id uuid,
      p_user_id_admin uuid,
      p_reason text DEFAULT 'Anulación solicitada por administración'
    ) RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, private, pg_temp
    AS $fn$
    DECLARE
      v_payment record;
      v_enrollment record;
      v_reverted_paid_count integer;
      v_reverted_due_date timestamptz;
      v_reverted_plan_status text;
      v_cash_movement_id uuid;
      v_admin_id uuid;
      v_jwt_role text;
    BEGIN
      v_jwt_role := COALESCE(auth.role(), '');

      IF v_jwt_role = 'authenticated' THEN
        IF auth.uid() IS NULL THEN
          RAISE EXCEPTION 'Autenticación requerida' USING ERRCODE = '42501';
        END IF;
      ELSIF v_jwt_role <> 'service_role'
            AND session_user NOT IN ('postgres', 'supabase_admin') THEN
        RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
      END IF;

      -- 1. Validar y bloquear el pago
      SELECT * INTO v_payment
      FROM public.academy_payments
      WHERE id = p_payment_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'El pago % no existe', p_payment_id;
      END IF;

      -- 1b. Autorización por tenant antes de mutar datos.
      IF v_jwt_role = 'authenticated' THEN
        IF NOT (
          public.is_admin_of_tenant(v_payment.tenant_id)
          OR (public.is_admin() AND v_payment.tenant_id = public.get_current_tenant_id())
        ) THEN
          RAISE EXCEPTION 'No autorizado para anular pagos en esta matrícula'
            USING ERRCODE = '42501';
        END IF;
        v_admin_id := auth.uid();
      ELSE
        v_admin_id := p_user_id_admin;
      END IF;

      IF v_payment.status <> 'approved' THEN
        RAISE EXCEPTION 'Solo se pueden anular pagos con estado approved. Estado actual: %', v_payment.status;
      END IF;

      IF v_payment.enrollment_id IS NULL THEN
        RAISE EXCEPTION 'El pago no está asociado a una matrícula de curso individual';
      END IF;

      -- 2. Validar y bloquear la matrícula
      SELECT * INTO v_enrollment
      FROM public.course_enrollments
      WHERE id = v_payment.enrollment_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'La matrícula % asociada al pago no existe', v_payment.enrollment_id;
      END IF;

      -- 3. Marcar pago como refunded
      -- academy_payments has no updated_at column (pre-existing bug in the
      -- original function definition).
      UPDATE public.academy_payments
      SET status = 'refunded',
          notes = TRIM(COALESCE(notes, '') || ' | Anulado: ' || COALESCE(p_reason, 'Sin motivo'))
      WHERE id = v_payment.id;

      -- 4. Registrar contra-movimiento de egreso en caja
      INSERT INTO public.cash_movements (
        tenant_id,
        type,
        category,
        amount,
        payment_method,
        notes,
        reference_id,
        reference_type,
        created_at
      ) VALUES (
        v_payment.tenant_id,
        'expense',
        'academy',
        v_payment.amount,
        COALESCE(v_payment.payment_method_id, 'cash'),
        'Anulación recibo ' || COALESCE(v_payment.receipt_number, v_payment.id::text) || ': ' || COALESCE(p_reason, 'Anulado'),
        v_payment.id,
        'academy_payment',
        now()
      ) RETURNING id INTO v_cash_movement_id;

      -- 5. Revertir cuotas y vencimiento en la matrícula
      v_reverted_paid_count := GREATEST(0, COALESCE(v_enrollment.installments_paid, 1) - 1);

      IF v_reverted_paid_count = 0 THEN
        v_reverted_plan_status := 'pending_payment';
        v_reverted_due_date := v_enrollment.created_at + INTERVAL '1 month';
      ELSE
        v_reverted_plan_status := 'active';
        v_reverted_due_date := CASE
          WHEN v_enrollment.next_due_date IS NOT NULL THEN v_enrollment.next_due_date - INTERVAL '1 month'
          ELSE now()
        END;
      END IF;

      UPDATE public.course_enrollments
      SET installments_paid = v_reverted_paid_count,
          next_due_date = v_reverted_due_date,
          payment_plan_status = v_reverted_plan_status,
          updated_at = now()
      WHERE id = v_enrollment.id;

      -- 6. Auditoría si existe tabla audit_logs
      BEGIN
        INSERT INTO public.audit_logs (
          tenant_id,
          table_name,
          record_id,
          action,
          old_data,
          new_data,
          changed_by
        ) VALUES (
          v_payment.tenant_id,
          'academy_payments',
          v_payment.id,
          'VOID_PAYMENT',
          jsonb_build_object(
            'payment_id', v_payment.id,
            'status', 'approved',
            'amount', v_payment.amount,
            'receipt_number', v_payment.receipt_number
          ),
          jsonb_build_object(
            'payment_id', v_payment.id,
            'status', 'refunded',
            'reason', p_reason,
            'reverted_installments_paid', v_reverted_paid_count
          ),
          v_admin_id
        );
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;

      RETURN jsonb_build_object(
        'payment_id', v_payment.id,
        'status', 'refunded',
        'enrollment_id', v_enrollment.id,
        'installments_paid', v_reverted_paid_count,
        'payment_plan_status', v_reverted_plan_status,
        'next_due_date', v_reverted_due_date,
        'cash_movement_id', v_cash_movement_id
      );
    END;
    $fn$;

    REVOKE ALL ON FUNCTION private.void_academy_payment(uuid, uuid, text) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION private.void_academy_payment(uuid, uuid, text) TO authenticated, service_role;

    -- Public SECURITY INVOKER wrappers (same contract/URLs as before).
    CREATE OR REPLACE FUNCTION public.register_academy_payment(
      p_enrollment_id uuid,
      p_amount numeric,
      p_payment_method text,
      p_paid_at timestamptz DEFAULT now(),
      p_period_number integer DEFAULT NULL,
      p_notes text DEFAULT NULL,
      p_created_by uuid DEFAULT NULL
    ) RETURNS public.academy_payments
    LANGUAGE sql
    SECURITY INVOKER
    SET search_path = public, private, pg_temp
    AS $fn$
      SELECT * FROM private.register_academy_payment(
        p_enrollment_id,
        p_amount,
        p_payment_method,
        p_paid_at,
        p_period_number,
        p_notes,
        p_created_by
      );
    $fn$;

    REVOKE ALL ON FUNCTION public.register_academy_payment(uuid, numeric, text, timestamptz, integer, text, uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.register_academy_payment(uuid, numeric, text, timestamptz, integer, text, uuid) TO authenticated, service_role;

    CREATE OR REPLACE FUNCTION public.void_academy_payment(
      p_payment_id uuid,
      p_user_id_admin uuid,
      p_reason text DEFAULT 'Anulación solicitada por administración'
    ) RETURNS jsonb
    LANGUAGE sql
    SECURITY INVOKER
    SET search_path = public, private, pg_temp
    AS $fn$
      SELECT private.void_academy_payment(p_payment_id, p_user_id_admin, p_reason);
    $fn$;

    REVOKE ALL ON FUNCTION public.void_academy_payment(uuid, uuid, text) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.void_academy_payment(uuid, uuid, text) TO authenticated, service_role;
  $sql$;

  IF NOT has_function_privilege('authenticated', 'public.register_academy_payment(uuid,numeric,text,timestamptz,integer,text,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.void_academy_payment(uuid,uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.register_academy_payment(uuid,numeric,text,timestamptz,integer,text,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.void_academy_payment(uuid,uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected EXECUTE privileges on academy payment RPCs after migration';
  END IF;

  RAISE NOTICE 'Academy payment RPCs restored for authenticated with tenant-scoped authorization';
END
$migration$;

COMMIT;

NOTIFY pgrst, 'reload schema';
