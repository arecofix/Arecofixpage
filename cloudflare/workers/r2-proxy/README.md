# R2 asset proxy

## Product image browser

`GET /api/product-images` accepts a Supabase access token in `Authorization: Bearer …`. The Worker validates the token through Supabase Auth, reads that user's `profiles` row using the same JWT, and derives the R2 prefix from the row's `tenant_id`. It does not accept a tenant ID from the request. The profile query must be allowed by the database's self-read policy; do not replace the user JWT with a service-role key.

The list is paginated with `limit` (capped at 100) and the opaque `cursor` returned as `nextCursor`. Results are private and are not cached by the Worker.

## Upload authorization

`POST /api/get-upload-url` validates the Supabase session and checks that the object key belongs to the authenticated profile's tenant. `super_admin` may upload under a UUID tenant prefix. It rejects anonymous requests.

The public trial form uses `POST /api/trial-logo`, which writes through the R2 binding instead of issuing an unrestricted presigned URL. The Worker accepts only JPEG, PNG, or WebP, streams at most 2 MB, and generates a random key under `public-trials/logos/`. It allows three uploads per Cloudflare client IP in a fixed one-hour window (up to 6 MiB/hour/IP), backed by a SQLite Durable Object. The endpoint returns `429` with `Retry-After` when exceeded and fails closed with `503` if the rate limiter binding or Cloudflare client IP is missing or malformed.

## Worker configuration

`SUPABASE_URL` is configured in `wrangler.toml`. Configure credentials as Cloudflare Worker secrets, never as `[vars]` or committed source:

```sh
wrangler secret put R2_ACCESS_KEY_ID
wrangler secret put R2_SECRET_ACCESS_KEY
wrangler secret put SUPABASE_ANON_KEY
```

The R2 credentials previously present in the tracked config must be rotated before deploying this change. Removing them from the current file does not remove them from Git history. Use a restricted R2 token with access only to the assets bucket.

## Checks

Run the Worker tests with `pnpm --dir cloudflare/workers/r2-proxy test`. Unit tests mock Supabase Auth and R2; the staging validation uses real Auth JWTs and real profile reads while mocking R2 object listing.
