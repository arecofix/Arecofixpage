-- Temporary production-safe fixture: every inserted stock row is rolled back.
-- Run only after checking that these product/branch pairs do not already exist.
BEGIN;

DO $fixture$
DECLARE
  v_product_id uuid;
  v_tenant_id uuid;
  v_own_branch_id uuid;
  v_foreign_branch_id uuid;
  v_inactive_branch_id uuid;
  v_existing_pair_count integer;
BEGIN
  SELECT p.id, p.tenant_id, b.id
    INTO v_product_id, v_tenant_id, v_own_branch_id
  FROM public.products p
  JOIN public.product_stock_per_branch s ON s.product_id = p.id
  JOIN public.branches b ON b.id = s.branch_id AND b.tenant_id = p.tenant_id
  WHERE p.is_active = true
    AND p.deleted_at IS NULL
    AND b.is_active = true
    AND s.tenant_id = p.tenant_id
    AND s.quantity > 0
  ORDER BY p.id
  LIMIT 1;

  SELECT b.id INTO v_foreign_branch_id
  FROM public.branches b
  WHERE b.tenant_id <> v_tenant_id
    AND b.is_active = true
  ORDER BY b.id
  LIMIT 1;

  SELECT b.id INTO v_inactive_branch_id
  FROM public.branches b
  WHERE b.tenant_id = v_tenant_id
    AND b.is_active = false
  ORDER BY b.id
  LIMIT 1;

  IF v_product_id IS NULL OR v_own_branch_id IS NULL
     OR v_foreign_branch_id IS NULL OR v_inactive_branch_id IS NULL THEN
    RAISE EXCEPTION 'Missing positive-stock/product branch fixtures';
  END IF;

  SELECT COUNT(*) INTO v_existing_pair_count
  FROM public.product_stock_per_branch s
  WHERE s.product_id = v_product_id
    AND s.branch_id IN (v_foreign_branch_id, v_inactive_branch_id);
  IF v_existing_pair_count <> 0 THEN
    RAISE EXCEPTION 'Fixture pairs already exist; refusing to modify existing stock';
  END IF;

  INSERT INTO public.product_stock_per_branch (tenant_id, product_id, branch_id, quantity)
  VALUES
    (v_tenant_id, v_product_id, v_foreign_branch_id, 99),
    (v_tenant_id, v_product_id, v_inactive_branch_id, 77);

  IF (SELECT total_quantity FROM public.get_public_stock(v_product_id)) <>
     (SELECT quantity FROM public.product_stock_per_branch
      WHERE product_id = v_product_id AND branch_id = v_own_branch_id) THEN
    RAISE EXCEPTION 'Public total included foreign/inactive branch stock';
  END IF;

  IF EXISTS (SELECT 1 FROM public.get_public_stock(v_product_id, v_foreign_branch_id)) THEN
    RAISE EXCEPTION 'Public RPC returned a foreign-tenant branch';
  END IF;

  IF EXISTS (SELECT 1 FROM public.get_public_stock(v_product_id, v_inactive_branch_id)) THEN
    RAISE EXCEPTION 'Public RPC returned an inactive branch';
  END IF;
END
$fixture$;

ROLLBACK;
