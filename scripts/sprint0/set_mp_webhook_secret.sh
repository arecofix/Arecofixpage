#!/usr/bin/env bash
# Sprint 0.4 / T4 — Carga segura de MP_WEBHOOK_SECRET en el VPS.
#
# Uso (en el VPS o desde cualquier host con acceso al .env y PM2):
#   ssh ubuntu@ssh.arecofix.com.ar 'bash /home/ubuntu/scripts/set_mp_webhook_secret.sh' < <(printf '%s' "$SECRET")
# o bien:
#   printf '%s' "$SECRET" | bash scripts/sprint0/set_mp_webhook_secret.sh
#
# El secreto se lee SIEMPRE por stdin (nunca por argumento ni variable de entorno
# visible en `ps`/historial). No se imprime en consola.
#
# Comportamiento:
#   1. Valida que el secreto no esté vacío y no contenga saltos de línea.
#   2. Actualiza/inserta MP_WEBHOOK_SECRET en ENV_FILE de forma atómica y
#      garantiza permisos 600 (sin alterar el resto de las líneas).
#   3. Recarga PM2 (reload --update-env) y espera healthcheck HTTP 200.
#   4. Smoke test fail-closed:
#      - Sin firma -> rechazado (401 si el secreto está cargado; 503 si no lo está)
#      - Firma HMAC-SHA256 válida (manifest Mercado Pago) -> 200 en ambos webhooks.
#
# Variables opcionales (para pruebas o entornos alternativos):
#   ENV_FILE=/home/ubuntu/arecofix/.env     (default)
#   PM2_APP=arecofix-frontend               (default)
#   BASE_URL=https://arecofix.com.ar        (default)
#   SKIP_PM2=1 / SKIP_SMOKE=1               (solo tests locales; NO usar en prod)
#   EXPECT_HTTP_200_ON_VALID=1              (default 1)

set -euo pipefail

ENV_FILE="${ENV_FILE:-/home/ubuntu/arecofix/.env}"
PM2_APP="${PM2_APP:-arecofix-frontend}"
BASE_URL="${BASE_URL:-https://arecofix.com.ar}"
BASE_URL="${BASE_URL%/}"
SKIP_PM2="${SKIP_PM2:-0}"
SKIP_SMOKE="${SKIP_SMOKE:-0}"
EXPECT_HTTP_200_ON_VALID="${EXPECT_HTTP_200_ON_VALID:-1}"

fail() { echo "ERROR: $*" >&2; exit 1; }

[ -f "$ENV_FILE" ] || fail "ENV_FILE no existe: $ENV_FILE"
command -v python3 >/dev/null 2>&1 || fail "python3 requerido"
command -v openssl >/dev/null 2>&1 || fail "openssl requerido"
command -v curl >/dev/null 2>&1 || fail "curl requerido"

# Leer secreto por stdin (sin newline final; rechazar vacío o multilinea)
secret="$(cat)"
secret="${secret%$'\r'}"
secret="${secret%$'\n'}"
[ -n "$secret" ] || fail "secreto vacío por stdin (abortado, no se modificó $ENV_FILE)"
case "$secret" in
  *$'\n'*|*$'\r'*) fail "el secreto contiene saltos de línea internos (abortado)" ;;
esac
if [ "$secret" = "arecofix_academy_wh_secret_2026" ]; then
  fail "el secreto provisto es el valor hardcodeado público anterior; use el secreto real de Mercado Pago"
fi

# --- 1. Actualizar .env atómicamente con permisos 600 ---
ENV_FILE="$ENV_FILE" MP_SECRET="$secret" python3 - <<'PY'
import os, pathlib, tempfile, re, sys

env_path = pathlib.Path(os.environ["ENV_FILE"])
secret = os.environ["MP_SECRET"]

# dotenv: si el valor tiene espacios/#/comillas, entrecomillar con comillas dobles
if re.fullmatch(r"[^\s#'\"`]+", secret):
    rendered = secret
else:
    rendered = '"' + secret.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n") + '"'

lines = env_path.read_text(encoding="utf-8").splitlines()
found = False
new_lines = []
for line in lines:
    if re.match(r"^\s*(?:export\s+)?MP_WEBHOOK_SECRET\s*=", line):
        if not found:
            new_lines.append(f"MP_WEBHOOK_SECRET={rendered}")
            found = True
        # si hubiera duplicados, se eliminan
    else:
        new_lines.append(line)
if not found:
    new_lines.append(f"MP_WEBHOOK_SECRET={rendered}")

mode = env_path.stat().st_mode & 0o777
fd, tmp = tempfile.mkstemp(prefix=".env.", dir=str(env_path.parent))
try:
    os.fchmod(fd, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(new_lines) + "\n")
    os.replace(tmp, env_path)
finally:
    if os.path.exists(tmp):
        os.unlink(tmp)

os.chmod(env_path, 0o600)
print(f"[set_mp_webhook_secret] {env_path} actualizado (MP_WEBHOOK_SECRET len={len(secret)}, permisos=600)")
PY

chmod 600 "$ENV_FILE"

# --- 2. Recargar PM2 y esperar healthcheck ---
if [ "$SKIP_PM2" != "1" ]; then
  command -v pm2 >/dev/null 2>&1 || fail "pm2 no encontrado en PATH"
  pm2 reload "$PM2_APP" --update-env >/dev/null
  echo "[set_mp_webhook_secret] PM2 reload $PM2_APP OK"
  ready=0
  for i in $(seq 1 20); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$BASE_URL/" || true)"
    if [ "$code" = "200" ]; then ready=1; break; fi
    sleep 1.5
  done
  [ "$ready" = "1" ] || fail "healthcheck $BASE_URL/ no respondió 200 tras reload"
  echo "[set_mp_webhook_secret] healthcheck 200 OK"
else
  echo "[set_mp_webhook_secret] SKIP_PM2=1 (sin reload)"
fi

# --- 3. Smoke test de ambos webhooks ---
if [ "$SKIP_SMOKE" != "1" ]; then
  ts="$(date +%s)"
  req_id="t4-smoke-$(date +%s)-$RANDOM"
  data_id="t4-smoke-$(date +%s)-$RANDOM"
  payload="{\"action\":\"payment.created\",\"type\":\"payment\",\"data\":{\"id\":\"$data_id\"}}"
  manifest="id:${data_id};request-id:${req_id};ts:${ts};"
  v1="$(printf '%s' "$manifest" | openssl dgst -sha256 -hmac "$secret" -hex | awk '{print $NF}')"
  x_sig="ts=${ts},v1=${v1}"

  for endpoint in "/api/webhooks/mercadopago-academy" "/api/mercadopago/webhook"; do
    # Sin firma: debe rechazar (503 si el secreto no está cargado; 401 si está cargado)
    code_no_sig="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 \
      -X POST "$BASE_URL$endpoint" -H 'Content-Type: application/json' \
      -d "$payload" || true)"
    if [ "$code_no_sig" != "401" ] && [ "$code_no_sig" != "503" ]; then
      fail "$endpoint sin firma devolvió HTTP $code_no_sig (esperado 401/503)"
    fi
    # Si esperamos 503 sin firma (secreto ausente/vacío), validar exactamente 503
    if [ "${EXPECT_503_WITHOUT_SIGNATURE:-0}" = "1" ] && [ "$code_no_sig" != "503" ]; then
      fail "$endpoint sin firma devolvió HTTP $code_no_sig (esperado 503 fail-closed)"
    fi

    # Con firma válida: 200
    code_valid="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 \
      -X POST "$BASE_URL$endpoint" -H 'Content-Type: application/json' \
      -H "x-request-id: $req_id" -H "x-signature: $x_sig" \
      -d "$payload" || true)"
    if [ "$EXPECT_HTTP_200_ON_VALID" = "1" ] && [ "$code_valid" != "200" ]; then
      fail "$endpoint con firma válida devolvió HTTP $code_valid (esperado 200)"
    fi

    # Firma inválida: rechazo (401)
    code_bad_sig="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 \
      -X POST "$BASE_URL$endpoint" -H 'Content-Type: application/json' \
      -H "x-request-id: $req_id" -H "x-signature: ts=${ts},v1=deadbeef" \
      -d "$payload" || true)"
    if [ "$code_bad_sig" != "401" ] && [ "$code_bad_sig" != "503" ]; then
      fail "$endpoint con firma inválida devolvió HTTP $code_bad_sig (esperado 401/503)"
    fi

    echo "[set_mp_webhook_secret] $endpoint -> sin_firma=$code_no_sig firma_valida=$code_valid firma_invalida=$code_bad_sig"
  done
else
  echo "[set_mp_webhook_secret] SKIP_SMOKE=1 (sin smoke test)"
fi

echo "[set_mp_webhook_secret] DONE"
