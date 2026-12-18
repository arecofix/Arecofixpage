#!/usr/bin/env bash
set -euo pipefail
set -a
. /home/ubuntu/arecofix/.env
set +a
base="${SUPABASE_URL%/}"
anon="${ANON_KEY:-$SUPABASE_KEY}"
cert="6625b199-8f33-452e-b3d6-9cd0ed61cd64"
echo "== RPC as anon (valid cert)"
curl -s -X POST "$base/rest/v1/rpc/get_public_certificate_data" \
  -H "apikey: $anon" -H "Content-Type: application/json" \
  -d "{\"p_cert_id\":\"$cert\"}"
echo
echo "== RPC as anon (unknown)"
curl -s -X POST "$base/rest/v1/rpc/get_public_certificate_data" \
  -H "apikey: $anon" -H "Content-Type: application/json" \
  -d '{"p_cert_id":"00000000-0000-0000-0000-000000000000"}'
echo
echo "== direct table as anon (must be denied/empty)"
curl -s -o /tmp/t3_direct.out -w "http=%{http_code}\n" \
  "$base/rest/v1/course_certificates?id=eq.$cert&select=id,email,student_dni" \
  -H "apikey: $anon"
head -c 300 /tmp/t3_direct.out; echo
