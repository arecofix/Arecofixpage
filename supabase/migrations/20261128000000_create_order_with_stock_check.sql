-- Migration: 20261128000000_create_order_with_stock_check.sql
-- Description: Server-side defensive validation of stock per branch prior to order confirmation

CREATE OR REPLACE FUNCTION public.create_order_with_stock_check(
  p_cart_id uuid,
  p_branch_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_conflict RECORD;
  v_order_id uuid;
BEGIN
  -- 1. Validate that all items in the cart have sufficient branch stock
  FOR v_conflict IN
    SELECT 
      oi.product_id,
      p.name AS product_name,
      oi.quantity AS requested,
      COALESCE(psb.quantity, 0) AS available
    FROM public.order_items oi
    JOIN public.products p ON p.id = oi.product_id
    LEFT JOIN public.product_stock_per_branch psb 
      ON psb.product_id = oi.product_id AND psb.branch_id = p_branch_id
    WHERE oi.order_id = p_cart_id
      AND COALESCE(psb.quantity, 0) < oi.quantity
  LOOP
    RAISE EXCEPTION 'stock_conflict: Stock insuficiente para "%" (disponible: %, solicitado: %)',
      v_conflict.product_name, v_conflict.available, v_conflict.requested;
  END LOOP;

  -- 2. Update order to pending_payment and link branch_id
  UPDATE public.orders
  SET 
    branch_id = p_branch_id,
    status = 'pending_payment',
    updated_at = NOW()
  WHERE id = p_cart_id
  RETURNING id INTO v_order_id;

  IF v_order_id IS NULL THEN
    RAISE EXCEPTION 'cart_not_found: No se encontró el carrito con ID %', p_cart_id;
  END IF;

  RETURN v_order_id;
END;
$$;
