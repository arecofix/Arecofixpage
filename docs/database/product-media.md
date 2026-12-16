# Product image data

`public.products.image_url` is the primary image for catalog compatibility and social previews. `public.products.gallery_urls` is the full ordered image set: the primary image first, followed by additional unique image URLs. The application mapper removes duplicates when reading legacy rows.

`public.product_images` is deprecated. The application has no active consumers and the table is empty with no inbound foreign keys. New code must use `products.image_url` and `products.gallery_urls`. The 2026-12-10 migration removes anonymous table privileges, replaces the broad public SELECT policy with tenant-scoped authenticated reads, and leaves the table in place for compatibility. Its security metadata is retained in `private._backup_product_images_security_20261210` (moved out of the exposed schema by `20261215000100_fix_database_linter_findings.sql`) for rollback review.

The 2026-12-10 gallery migration backs up only products with a non-empty `image_url` and an empty gallery, then sets `gallery_urls` to `[image_url]`. The corresponding rollback is `supabase/operations/rollback_products_gallery_20261210.sql`; it should be used only before later intentional edits to those backed-up rows.
