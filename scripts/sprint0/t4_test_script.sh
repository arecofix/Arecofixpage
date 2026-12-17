#!/usr/bin/env bash
set -euo pipefail
f=/tmp/t4_test.env
rm -f "$f"
printf 'FOO=bar\nMP_WEBHOOK_SECRET=\nKEEP=1\n' > "$f"
chmod 644 "$f"
echo "== empty stdin should abort"
if printf '' | ENV_FILE="$f" SKIP_PM2=1 SKIP_SMOKE=1 bash /tmp/set_mp_webhook_secret.sh >/tmp/t4_out1 2>&1; then
  echo "FAIL: empty secret accepted"; exit 1
else
  echo "PASS: empty secret rejected: $(cat /tmp/t4_out1)"
fi
echo "== hardcoded legacy secret should abort"
if printf 'arecofix_academy_wh_secret_2026' | ENV_FILE="$f" SKIP_PM2=1 SKIP_SMOKE=1 bash /tmp/set_mp_webhook_secret.sh >/tmp/t4_out2 2>&1; then
  echo "FAIL: legacy secret accepted"; exit 1
else
  echo "PASS: legacy secret rejected: $(cat /tmp/t4_out2)"
fi
echo "== write fake secret to temp env"
printf 'fake-test-only-value_123' | ENV_FILE="$f" SKIP_PM2=1 SKIP_SMOKE=1 bash /tmp/set_mp_webhook_secret.sh
echo "mode=$(stat -c '%a' "$f")"
echo "lines:"
grep -c '^MP_WEBHOOK_SECRET=fake-test-only-value_123$' "$f"
grep -c '^FOO=bar$' "$f"
grep -c '^KEEP=1$' "$f"
grep -c '^MP_WEBHOOK_SECRET=' "$f"
rm -f "$f" /tmp/t4_out1 /tmp/t4_out2
echo "== live webhooks without signature (secret still empty in prod)"
for ep in /api/webhooks/mercadopago-academy /api/mercadopago/webhook; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "https://arecofix.com.ar$ep" -H 'Content-Type: application/json' -d '{"data":{"id":"probe"}}' || true)"
  echo "$ep http=$code"
done
echo "== prod env MP_WEBHOOK_SECRET length (masked)"
v="$(grep -E '^MP_WEBHOOK_SECRET=' /home/ubuntu/arecofix/.env | head -1 | cut -d= -f2- | tr -d '\r' | sed -e 's/^"//' -e 's/"$//')"
echo "len=${#v}"
echo "== prod env mode"
stat -c '%a %U:%G' /home/ubuntu/arecofix/.env
