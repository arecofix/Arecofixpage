#!/usr/bin/env bash
set -euo pipefail
f=/home/ubuntu/arecofix/.env
echo "keys:"
cut -d= -f1 "$f" | sort | tr '\n' ' '
echo
for k in CERTIFICATE_TEMPLATE_URL SUPABASE_URL MP_WEBHOOK_SECRET SUPABASE_ANON_KEY SUPABASE_KEY SUPABASE_SERVICE_ROLE_KEY; do
  line="$(grep -E "^${k}=" "$f" || true)"
  if [ -z "$line" ]; then echo "$k MISSING"; else
    v="${line#*=}"; v="${v%\"}"; v="${v#\"}"
    echo "$k PRESENT len=${#v}"
  fi
done
