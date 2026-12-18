#!/usr/bin/env bash
set -uo pipefail
set -a
. /home/ubuntu/arecofix/.env
set +a
base="${SUPABASE_URL%/}"
key="${SUPABASE_SERVICE_ROLE_KEY:-$SUPABASE_KEY}"
for path in \
  "/storage/v1/object/authenticated/academy_certificates/template/certificado.pdf" \
  "/storage/v1/object/academy_certificates/template/certificado.pdf" \
  "/storage/v1/object/public/academy_certificates/template/certificado.pdf"; do
  echo "== $path"
  curl -s -o /dev/null -w "anon   http=%{http_code} type=%{content_type} size=%{size_download}\n" "$base$path"
  curl -s -o /dev/null -w "svc    http=%{http_code} type=%{content_type} size=%{size_download}\n" \
    -H "apikey: $key" -H "Authorization: Bearer $key" "$base$path"
done
