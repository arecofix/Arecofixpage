#!/usr/bin/env bash
# Masked check: never prints secret values, only presence / length.
set -u

echo "=== .env line presence ==="
if grep -q '^MP_WEBHOOK_SECRET=' /home/ubuntu/arecofix/.env 2>/dev/null; then
  LEN=$(grep '^MP_WEBHOOK_SECRET=' /home/ubuntu/arecofix/.env | head -1 | cut -d= -f2- | tr -d '"'"'"'\r\n' | wc -c)
  echo "MP_WEBHOOK_SECRET line present in /home/ubuntu/arecofix/.env; stripped length=$((LEN-1))"
else
  echo "MP_WEBHOOK_SECRET line NOT present in /home/ubuntu/arecofix/.env"
fi
if grep -q '^MERCADOPAGO_WEBHOOK_SECRET=' /home/ubuntu/arecofix/.env 2>/dev/null; then
  echo "MERCADOPAGO_WEBHOOK_SECRET line present"
else
  echo "MERCADOPAGO_WEBHOOK_SECRET line NOT present"
fi

echo "=== cwd of pm2 app ==="
pm2 jlist 2>/dev/null | python3 -c "import sys,json; a=json.load(sys.stdin); print([(x['name'],x['pm2_env'].get('pm_cwd'),x['pm2_env'].get('status')) for x in a if x['name']=='arecofix-frontend'])" 2>/dev/null || echo "pm2 jlist unavailable"

echo "=== does pm2 env expose MP webhook vars? (names only) ==="
pm2 jlist 2>/dev/null | python3 -c "import sys,json; a=json.load(sys.stdin); e=[x['pm2_env'] for x in a if x['name']=='arecofix-frontend'][0]; print('MP_WEBHOOK_SECRET' in e, 'MERCADOPAGO_WEBHOOK_SECRET' in e, 'len=', len(e.get('MP_WEBHOOK_SECRET','') or ''))" 2>/dev/null

echo "=== how is the app started (start-pm2.mjs env loading) ==="
grep -nE 'dotenv|env|MP_WEBHOOK|MERCADOPAGO' /home/ubuntu/arecofix/start-pm2.mjs 2>/dev/null | head -20
grep -nE 'dotenv|\.env' /home/ubuntu/arecofix/server.ts 2>/dev/null | head -10
