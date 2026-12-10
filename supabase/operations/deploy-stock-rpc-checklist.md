# Arecofix product save and stock RPC rollout

This rollout contains two frontend changes with separate verification blocks.
A5 is a later database permission change and must not run during the frontend deploy.

## Pre-deploy gates

- [ ] Isolate the incident files from unrelated working-tree changes and review the final deploy diff.
- [ ] Confirm both PostgREST RPCs respond HTTP 200.
- [ ] Confirm anon has no INSERT, UPDATE, or DELETE privilege on product_stock_per_branch.
- [ ] Confirm the staging PostgreSQL isolation test passes, including positive cross-tenant stock for both RPCs.
- [ ] Run the full Jest suite, TypeScript check, and production build.
- [ ] Have the previous frontend artifact available for rollback.

## Block 1 — Product save fix (409 / branch FK)

Files: admin-product.service.ts, base.repository.ts, product.mapper.ts,
admin-product-import.service.ts and their focused specs.

- [ ] Edit a product with a branch; save and confirm branch_id is preserved.
- [ ] Edit a product without a branch; confirm no branch_id is invented and DEFAULT_BRANCH_ID is not assigned.
- [ ] Create a product; confirm the selected valid branch is saved, or NULL remains NULL when intended.
- [ ] Import with a branch in the same tenant; confirm it succeeds.
- [ ] Import with an invalid or foreign-tenant branch; confirm a clear validation error.
- [ ] Confirm no new products_branch_id_fkey 409 appears in application/PostgREST logs.

Rollback for Block 1: restore the previous frontend artifact. This release has no feature flag, so rollback restores the whole previous frontend bundle.

## Block 2 — Public stock RPC frontend migration (RLS preparation)

Files: product.service.ts, product.repository.ts, supabase-product.repository.ts,
supabase-cart.repository.ts, supabase-product-stock.repository.ts,
product.interface.ts and focused specs.

- [ ] Public catalog list, filters, pagination, and displayed availability work.
- [ ] Product detail by slug shows stock through get_public_stock.
- [ ] Guest cart shows stock for its selected branch through get_public_stock_batch.
- [ ] Authenticated cart shows stock for its selected branch through get_public_stock_batch.
- [ ] Checkout ValidateStockUseCase accepts available stock and reports real conflicts without submitting an order.
- [ ] Admin product edit, stock adjustment, import, and inventory summary still work through authenticated table access and tenant RLS.
- [ ] Verify both RPCs return HTTP 200 through PostgREST.
- [ ] Check logs for RPC errors, 5xx, and unexpected stock differences.

Do not revoke anon SELECT in this block. Rollback for Block 2: restore the previous frontend artifact. Do not execute A5 if any Block 1 or Block 2 check fails.

## Block 3 — A5 policy revocation (separate database operation)

Run only after the frontend deploy passes Blocks 1 and 2 and the functional staging isolation test passes.

- [ ] Create policy and grant backups from runbook-a5-stock-select-revocation-20261210.sql.
- [ ] Execute the A5 transaction: drop Public View - Stock and revoke SELECT from anon.
- [ ] Verify anon cannot read product_stock_per_branch.
- [ ] Verify anon can still call both stock RPCs through PostgREST.
- [ ] Verify authenticated tenant stock reads still work.
- [ ] Repeat storefront, guest/authenticated cart, checkout, and admin smoke checks.

Rollback for Block 3: restore the saved policy and SELECT grant from the runbook. Keep backups until incident closure.

## Stop and rollback conditions

- Product save/import regression or new products_branch_id_fkey errors.
- Catalog, detail, guest/authenticated cart, or checkout shows incorrect availability.
- Admin stock operations fail under tenant RLS.
- Either RPC fails or any new stock-related 5xx occurs.
- Any check fails in Blocks 1 or 2: roll back the frontend and do not execute A5.
- Any check fails after A5: restore policy/grant immediately, then verify RPC and tenant access.
