DO $assertions$
DECLARE
  v_product_a uuid := 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1';
  v_product_b uuid := 'bbbbbbbb-1111-4111-8111-bbbbbbbbbbb1';
  v_own_branch uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  v_inactive_branch uuid := 'aaaaaaaa-0000-4000-8000-000000000002';
  v_foreign_branch uuid := 'bbbbbbbb-0000-4000-8000-000000000001';
  v_missing uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_total bigint;
  v_count bigint;
BEGIN
  IF (SELECT COUNT(*) FROM public.product_stock_per_branch
      WHERE product_id = v_product_a AND branch_id = v_foreign_branch AND quantity = 99) <> 1 THEN
    RAISE EXCEPTION 'Positive cross-tenant fixture was not present during the test';
  END IF;
  IF (SELECT COUNT(*) FROM public.product_stock_per_branch
      WHERE product_id = v_product_a AND branch_id = v_inactive_branch AND quantity = 77) <> 1 THEN
    RAISE EXCEPTION 'Positive inactive-branch fixture was not present during the test';
  END IF;

  SELECT total_quantity INTO v_total FROM public.get_public_stock(v_product_a);
  IF v_total <> 10 THEN RAISE EXCEPTION 'Individual aggregate expected 10, got %', v_total; END IF;

  SELECT total_quantity INTO v_total FROM public.get_public_stock(v_product_a, v_own_branch);
  IF v_total <> 10 THEN RAISE EXCEPTION 'Own active branch expected 10, got %', v_total; END IF;

  SELECT COUNT(*) INTO v_count FROM public.get_public_stock(v_product_a, v_foreign_branch);
  IF v_count <> 0 THEN RAISE EXCEPTION 'Individual RPC returned a foreign-tenant branch'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.get_public_stock(v_product_a, v_inactive_branch);
  IF v_count <> 0 THEN RAISE EXCEPTION 'Individual RPC returned an inactive branch'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.get_public_stock(v_product_a, v_missing);
  IF v_count <> 0 THEN RAISE EXCEPTION 'Individual RPC returned a nonexistent branch'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.get_public_stock(v_missing);
  IF v_count <> 0 THEN RAISE EXCEPTION 'Individual RPC returned a nonexistent product'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.get_public_stock('aaaaaaaa-1111-4111-8111-aaaaaaaaaaa2');
  IF v_count <> 0 THEN RAISE EXCEPTION 'Individual RPC returned an inactive product'; END IF;
  SELECT COUNT(*) INTO v_count FROM public.get_public_stock('aaaaaaaa-1111-4111-8111-aaaaaaaaaaa3');
  IF v_count <> 0 THEN RAISE EXCEPTION 'Individual RPC returned a deleted product'; END IF;

  SELECT total_quantity INTO v_total
  FROM public.get_public_stock_batch(ARRAY[v_product_a, v_product_b, v_missing]::uuid[])
  WHERE product_id = v_product_a;
  IF v_total <> 10 THEN RAISE EXCEPTION 'Batch aggregate expected 10, got %', v_total; END IF;

  SELECT total_quantity INTO v_total
  FROM public.get_public_stock_batch(ARRAY[v_product_a, v_product_b]::uuid[])
  WHERE product_id = v_product_b;
  IF v_total <> 5 THEN RAISE EXCEPTION 'Tenant B aggregate expected 5, got %', v_total; END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.get_public_stock_batch(ARRAY[v_product_a]::uuid[], v_foreign_branch);
  IF v_count <> 0 THEN RAISE EXCEPTION 'Batch RPC returned a foreign-tenant branch'; END IF;
  SELECT COUNT(*) INTO v_count
  FROM public.get_public_stock_batch(ARRAY[v_product_a]::uuid[], v_inactive_branch);
  IF v_count <> 0 THEN RAISE EXCEPTION 'Batch RPC returned an inactive branch'; END IF;

  IF NOT has_function_privilege('anon', 'public.get_public_stock(uuid,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_stock(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_public_stock(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Individual RPC role grants are incorrect';
  END IF;
  IF NOT has_function_privilege('anon', 'public.get_public_stock_batch(uuid[],uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_public_stock_batch(uuid[],uuid)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.get_public_stock_batch(uuid[],uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Batch RPC role grants are incorrect';
  END IF;
END
$assertions$;

SET ROLE anon;
SELECT * FROM public.get_public_stock('aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1');
SELECT * FROM public.get_public_stock_batch(ARRAY['aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1']::uuid[]);
RESET ROLE;

SET ROLE authenticated;
SELECT * FROM public.get_public_stock('aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1');
SELECT * FROM public.get_public_stock_batch(ARRAY['aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1']::uuid[]);
RESET ROLE;

SELECT
  (SELECT quantity FROM public.product_stock_per_branch
   WHERE product_id = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1'
     AND branch_id = 'bbbbbbbb-0000-4000-8000-000000000001') AS positive_cross_tenant_fixture_quantity,
  (SELECT total_quantity FROM public.get_public_stock('aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1')) AS individual_total,
  (SELECT total_quantity FROM public.get_public_stock_batch(ARRAY['aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1']::uuid[])) AS batch_total;
