#!/usr/bin/env python3
"""
T5 / Sprint 0 — Verificación final global (un solo script).

Ejecuta:
  1) Assertions SQL sobre la DB (psql como supabase_admin por 127.0.0.1/TCP trust vía SSH).
  2) Assertions HTTP en vivo (https://arecofix.com.ar y https://db.arecofix.com.ar).
  3) Estado de MP_WEBHOOK_SECRET (solo configurado/vacío; nunca imprime el valor).
  4) Genera y firma un webhook de smoke test solo si el secret está configurado.

Uso:
  python scripts/sprint0/t5_final_verify.py
Exit code 0 = todas las assertions PASS.
"""
import hmac
import hashlib
import json
import subprocess
import sys
import urllib.error
import urllib.request

SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
CONTAINER = "supabase-db"
PSQL = (
    f"docker exec -i {CONTAINER} psql -U supabase_admin -h 127.0.0.1 -d postgres "
    f"-v ON_ERROR_STOP=1 -X -q -t -A -f -"
)
BASE = "https://arecofix.com.ar"
DB_URL = "https://db.arecofix.com.ar"
VALID_CERT = "6625b199-8f33-452e-b3d6-9cd0ed61cd64"
UNKNOWN_CERT = "00000000-0000-0000-0000-000000000000"

SQL = r"""
\pset pager off
CREATE TEMP TABLE t5_results (name text PRIMARY KEY, ok boolean NOT NULL, detail text);

INSERT INTO t5_results
SELECT 'cert_total_8', (SELECT count(*) FROM public.course_certificates) = 8,
       'total=' || (SELECT count(*) FROM public.course_certificates);
INSERT INTO t5_results
SELECT 'cert_valid_8', (SELECT count(*) FROM public.course_certificates WHERE status='valid') = 8,
       'valid=' || (SELECT count(*) FROM public.course_certificates WHERE status='valid');
INSERT INTO t5_results
SELECT 'cert_other_0', (SELECT count(*) FROM public.course_certificates WHERE status <> 'valid') = 0,
       'other=' || (SELECT count(*) FROM public.course_certificates WHERE status <> 'valid');

INSERT INTO t5_results
SELECT 'functions_inserting_certs_0',
       (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname IN ('public','private') AND p.prokind='f'
          AND p.prosrc ILIKE '%INSERT INTO public.course_certificates%') = 0,
       'count=' || (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname IN ('public','private') AND p.prokind='f'
          AND p.prosrc ILIKE '%INSERT INTO public.course_certificates%');

INSERT INTO t5_results
SELECT 'triggers_active_on_course_certificates_0',
       (SELECT count(*) FROM pg_trigger
        WHERE tgrelid = 'public.course_certificates'::regclass
          AND NOT tgisinternal AND tgenabled <> 'D') = 0,
       'active=' || (SELECT count(*) FROM pg_trigger
        WHERE tgrelid = 'public.course_certificates'::regclass
          AND NOT tgisinternal AND tgenabled <> 'D');

INSERT INTO t5_results
SELECT 'bucket_academy_certificates_private',
       (SELECT public = false FROM storage.buckets WHERE id='academy_certificates'),
       'public=' || coalesce((SELECT public::text FROM storage.buckets WHERE id='academy_certificates'),'missing');
INSERT INTO t5_results
SELECT 'bucket_public_assets_public',
       (SELECT public = true FROM storage.buckets WHERE id='public-assets'),
       'public=' || coalesce((SELECT public::text FROM storage.buckets WHERE id='public-assets'),'missing');
INSERT INTO t5_results
SELECT 'anon_payment_proofs_policy_removed',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
                   AND policyname='Permitir a invitados subir comprobantes'), 'policy absent';
INSERT INTO t5_results
SELECT 'no_anon_policy_on_target_buckets',
       NOT EXISTS (
         SELECT 1 FROM pg_policies
         WHERE schemaname='storage' AND tablename='objects' AND 'anon' = ANY(roles)
           AND (coalesce(qual,'') ILIKE '%academy_certificates%' OR coalesce(with_check,'') ILIKE '%academy_certificates%'
             OR coalesce(qual,'') ILIKE '%public-assets%' OR coalesce(with_check,'') ILIKE '%public-assets%')
       ), 'anon policies closed';
INSERT INTO t5_results
SELECT 'owner_scoped_policies_6',
       (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
        AND policyname IN ('academy_certificates_insert_own','academy_certificates_update_own',
                           'public_assets_insert_own','public_assets_update_own','public_assets_delete_own',
                           'public_assets_select_scoped')) = 6,
       'count=' || (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
        AND policyname IN ('academy_certificates_insert_own','academy_certificates_update_own',
                           'public_assets_insert_own','public_assets_update_own','public_assets_delete_own',
                           'public_assets_select_scoped'));
INSERT INTO t5_results
SELECT 'academy_certificates_objects_8',
       (SELECT count(*) FROM storage.objects WHERE bucket_id='academy_certificates') = 8,
       'count=' || (SELECT count(*) FROM storage.objects WHERE bucket_id='academy_certificates');

WITH rpc AS (
  SELECT public.get_public_certificate_data(
    (SELECT id FROM public.course_certificates WHERE status='valid' ORDER BY id LIMIT 1)) AS p
),
keys AS (SELECT jsonb_object_keys(p) AS k FROM rpc)
INSERT INTO t5_results
SELECT 'public_rpc_safe_keys_only',
       (SELECT array_agg(k ORDER BY k) FROM keys) =
         ARRAY['course_name','id','issued_at','status','student_name','success'],
       'keys=' || (SELECT coalesce(array_agg(k ORDER BY k), '{}')::text FROM keys);
INSERT INTO t5_results
SELECT 'public_rpc_valid_success',
       (public.get_public_certificate_data(
          (SELECT id FROM public.course_certificates WHERE status='valid' ORDER BY id LIMIT 1))->>'success')::boolean = true
       AND (public.get_public_certificate_data(
          (SELECT id FROM public.course_certificates WHERE status='valid' ORDER BY id LIMIT 1))->>'status') = 'valid',
       'valid payload ok';
INSERT INTO t5_results
SELECT 'public_rpc_unknown_not_found',
       (public.get_public_certificate_data('00000000-0000-0000-0000-000000000000'::uuid)->>'success')::boolean = false
       AND (public.get_public_certificate_data('00000000-0000-0000-0000-000000000000'::uuid)->>'status') = 'not_found',
       'unknown -> not_found';

DO $$
DECLARE v_state text; v_msg text;
BEGIN
  BEGIN
    PERFORM public.mark_content_completed('00000000-0000-0000-0000-000000000000'::uuid);
    INSERT INTO t5_results VALUES ('mark_content_completed_p0001_not_authenticated', false, 'no exception raised');
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
    INSERT INTO t5_results VALUES ('mark_content_completed_p0001_not_authenticated',
      v_state = 'P0001' AND v_msg ILIKE '%Not authenticated%',
      'sqlstate=' || v_state || ' msg=' || v_msg);
  END;
END $$;

DO $$
DECLARE v_state text; v_msg text;
BEGIN
  BEGIN
    PERFORM public.submit_exam('00000000-0000-0000-0000-000000000000'::uuid, '{}'::jsonb);
    INSERT INTO t5_results VALUES ('submit_exam_p0001_not_authenticated', false, 'no exception raised');
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
    INSERT INTO t5_results VALUES ('submit_exam_p0001_not_authenticated',
      v_state = 'P0001' AND v_msg ILIKE '%Not authenticated%',
      'sqlstate=' || v_state || ' msg=' || v_msg);
  END;
END $$;

SELECT json_build_object(
  'db_ok', (SELECT bool_and(ok) FROM t5_results),
  'db_total', (SELECT count(*) FROM t5_results),
  'db_failed', coalesce((SELECT json_agg(json_build_object('name',name,'detail',detail)) FROM t5_results WHERE NOT ok), '[]'::json),
  'checks', (SELECT json_object_agg(name, json_build_object('ok', ok, 'detail', detail)) FROM t5_results)
)::text;
"""


def run_db() -> dict:
    payload = ("BEGIN;\n" + SQL + "\nROLLBACK;\n").encode()
    res = subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL], input=payload, capture_output=True
    )
    out = res.stdout.decode(errors="replace")
    err = res.stderr.decode(errors="replace")
    if res.returncode != 0:
        print("DB psql stderr:", err)
    for line in reversed(out.splitlines()):
        s = line.strip()
        if s.startswith("{") and s.endswith("}"):
            try:
                return json.loads(s)
            except json.JSONDecodeError:
                pass
    raise RuntimeError(f"No DB summary. out={out[-2000:]} err={err[-2000:]}")


def http(method: str, url: str, headers=None, body: bytes | None = None):
    # Default urllib UA is blocked by the WAF (403); use an explicit UA like curl.
    hdrs = {"User-Agent": "arecofix-t5-verify/1.0 (curl-compatible)"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def ssh_secret_state() -> tuple[bool, str]:
    """Returns (configured, secret) without printing the secret."""
    cmd = (
        "v=\"$(grep -m1 '^MP_WEBHOOK_SECRET=' /home/ubuntu/arecofix/.env | cut -d= -f2-)\"; "
        "v=\"${v%$'\\r'}\"; v=\"${v%\\\"}\"; v=\"${v#\\\"}\"; "
        "if [ -n \"$v\" ]; then printf 'CONFIGURED\\n%s' \"$v\"; else printf 'EMPTY\\n'; fi"
    )
    res = subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, cmd], capture_output=True
    )
    out = res.stdout.decode(errors="replace")
    if out.startswith("CONFIGURED\n"):
        return True, out.split("\n", 1)[1]
    return False, ""


def main() -> int:
    checks: list[tuple[str, bool, str]] = []

    # ---------- DB ----------
    db = run_db()
    for name, obj in sorted(db["checks"].items()):
        checks.append((f"db:{name}", bool(obj["ok"]), obj["detail"]))
    if db["db_failed"]:
        print("DB failures:", json.dumps(db["db_failed"], indent=2))

    # ---------- HTTP ----------
    h, _, _ = http("GET", f"{BASE}/")
    checks.append(("http:home_healthcheck_200", h == 200, f"http={h}"))

    h, hdr, _ = http("GET", f"{BASE}/api/academy/certificates/{VALID_CERT}/pdf")
    ct = (hdr.get("Content-Type") or hdr.get("content-type") or "")
    checks.append(("http:pdf_valid_200_application_pdf", h == 200 and ct.startswith("application/pdf"), f"http={h} ct={ct}"))

    h, _, _ = http("GET", f"{BASE}/api/academy/certificates/{UNKNOWN_CERT}/pdf")
    checks.append(("http:pdf_unknown_404", h == 404, f"http={h}"))

    h, _, body = http("GET", f"{BASE}/api/academy/certificates/{VALID_CERT}/public")
    expected_keys = {"id", "status", "success", "issued_at", "course_name", "student_name"}
    ok_pub = False
    detail_pub = f"http={h}"
    try:
        data = json.loads(body.decode())
        keys = set(data.keys())
        ok_pub = h == 200 and keys == expected_keys and data.get("status") == "valid" and data.get("success") is True
        detail_pub += f" keys={sorted(keys)}"
    except Exception as e:
        detail_pub += f" parse_error={e}"
    checks.append(("http:public_endpoint_safe_keys", ok_pub, detail_pub))

    h, _, _ = http("GET", f"{BASE}/api/academy/certificates/{UNKNOWN_CERT}/public")
    checks.append(("http:public_endpoint_unknown_404", h == 404, f"http={h}"))

    h, _, _ = http("POST", f"{DB_URL}/functions/v1/generate-certificate",
                   headers={"Content-Type": "application/json"}, body=b"{}")
    checks.append(("http:edge_generate_certificate_404", h == 404, f"http={h}"))

    # Storage HTTP
    h, _, _ = http("GET", f"{DB_URL}/storage/v1/object/public/academy_certificates/template/certificado.pdf")
    checks.append(("http:private_bucket_public_url_blocked", h in (400, 401, 403, 404), f"http={h}"))
    h, _, _ = http("GET", f"{DB_URL}/storage/v1/object/public/public-assets/products/000c2719-e4bb-46ce-92e2-bed4f6ad1e57.webp")
    checks.append(("http:public_asset_still_public_200", h == 200, f"http={h}"))

    # ---------- MP webhooks ----------
    configured, secret = ssh_secret_state()
    endpoints = ["/api/webhooks/mercadopago-academy", "/api/mercadopago/webhook"]
    unsigned_payload = b'{"action":"payment.created","type":"payment","data":{"id":"t5-verify"}}'
    if not configured:
        for ep in endpoints:
            h, _, _ = http("POST", f"{BASE}{ep}", headers={"Content-Type": "application/json"}, body=unsigned_payload)
            checks.append((f"http:webhook_unsigned_503{ep}", h == 503, f"http={h} secret=EMPTY"))
        print("INFO: MP_WEBHOOK_SECRET is EMPTY -> signed-200 smoke test skipped (conditional per T5).")
    else:
        ts = "1766000000"
        req_id = "t5-verify"
        data_id = "t5-verify"
        manifest = f"id:{data_id};request-id:{req_id};ts:{ts};"
        v1 = hmac.new(secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
        signed_headers = {
            "Content-Type": "application/json",
            "x-request-id": req_id,
            "x-signature": f"ts={ts},v1={v1}",
        }
        for ep in endpoints:
            h, _, _ = http("POST", f"{BASE}{ep}", headers={"Content-Type": "application/json"}, body=unsigned_payload)
            # Con secreto configurado, sin firma => 401 (rechazo fail-closed)
            checks.append((f"http:webhook_unsigned_rejected{ep}", h in (401, 503), f"http={h} secret=CONFIGURED"))
            h2, _, _ = http("POST", f"{BASE}{ep}", headers=signed_headers, body=unsigned_payload)
            checks.append((f"http:webhook_signed_200{ep}", h2 == 200, f"http={h2}"))

    # ---------- Output ----------
    passed = sum(1 for _, ok, _ in checks if ok)
    failed = len(checks) - passed
    print("\n=== T5 FINAL VERIFY ===")
    for name, ok, detail in checks:
        print(f"  {'PASS' if ok else 'FAIL'}  {name}  [{detail}]")
    print(f"\nTOTAL={len(checks)} PASS={passed} FAIL={failed}")
    summary = {
        "total": len(checks), "passed": passed, "failed": failed,
        "failures": [{"name": n, "detail": d} for n, ok, d in checks if not ok],
        "mp_webhook_secret": "CONFIGURED" if configured else "EMPTY",
    }
    print("T5_SUMMARY " + json.dumps(summary))
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
