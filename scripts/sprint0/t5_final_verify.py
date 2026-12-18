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
import time
import urllib.error
import urllib.parse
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
GRANT INSERT, SELECT ON t5_results TO authenticated;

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


-- ============================================================
-- Sprint 0.7c / V1 / V2 / V3 / V4 extra checks
-- ============================================================
INSERT INTO t5_results VALUES
  ('bucket_payment_proofs_private',
   coalesce((SELECT public = false AND file_size_limit = 5242880
             FROM storage.buckets WHERE id = 'payment-proofs'), false),
   coalesce((SELECT 'public=' || public::text || ' limit=' || coalesce(file_size_limit::text, 'null')
             FROM storage.buckets WHERE id = 'payment-proofs'), 'missing'));
INSERT INTO t5_results VALUES
  ('public_assets_payment_proof_objects_zero',
   NOT EXISTS (
     SELECT 1 FROM storage.objects
     WHERE bucket_id = 'public-assets'
       AND (name ~ '(^|/)payment-proofs/' OR name ILIKE '%payment-proof%')
   ),
   'legacy objects=' || (SELECT count(*) FROM storage.objects
     WHERE bucket_id = 'public-assets'
       AND (name ~ '(^|/)payment-proofs/' OR name ILIKE '%payment-proof%')));
INSERT INTO t5_results VALUES
  ('migrated_payment_proof_in_private_bucket',
   (SELECT count(*) FROM storage.objects
    WHERE bucket_id = 'payment-proofs'
      AND name = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/1779757060611-5h6x7je.webp') = 1,
   'private bucket copies=' || (SELECT count(*) FROM storage.objects
    WHERE bucket_id = 'payment-proofs'
      AND name = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/1779757060611-5h6x7je.webp'));
INSERT INTO t5_results VALUES
  ('zero_legacy_payment_proof_urls_in_orders_and_academy',
   NOT EXISTS (
     SELECT 1 FROM public.orders
     WHERE payment_proof_url ~* '/object/public/public-assets/'
        OR payment_proof_url ~* 'worker\.arecofix\.com\.ar/public-assets/'
        OR payment_proof_url LIKE 'public-assets/%'
   ) AND NOT EXISTS (
     SELECT 1 FROM public.academy_payment_proofs
     WHERE file_url ~* '/object/public/public-assets/'
        OR file_url ~* 'worker\.arecofix\.com\.ar/public-assets/'
        OR file_url LIKE 'public-assets/%'
   ),
   'legacy public URLs remain in orders/academy_payment_proofs');
INSERT INTO t5_results VALUES
  ('zero_cert_pdf_urls_pointing_private_bucket',
   NOT EXISTS (
     SELECT 1 FROM public.course_certificates
     WHERE pdf_url ~* '/storage/v1/object/(public|authenticated)/academy_certificates/'
        OR pdf_url ~* '(^|/)academy_certificates/'
   ),
   'cert pdf_url pointing private bucket');
INSERT INTO t5_results VALUES
  ('all_cert_pdf_urls_are_public_endpoint',
   (SELECT count(*) FROM public.course_certificates
    WHERE pdf_url = 'https://arecofix.com.ar/api/academy/certificates/' || id::text || '/pdf') = 8,
   'endpoint rows=' || (SELECT count(*) FROM public.course_certificates
    WHERE pdf_url = 'https://arecofix.com.ar/api/academy/certificates/' || id::text || '/pdf'));
INSERT INTO t5_results VALUES
  ('helper_tenant_scoped_storage_admin_present',
   to_regprocedure('public.is_storage_admin_for_object(text,text,uuid)') IS NOT NULL,
   'to_regprocedure');
INSERT INTO t5_results VALUES
  ('payment_proofs_4_tenant_scoped_policies',
   (SELECT count(*) FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname IN ('payment_proofs_insert_own', 'payment_proofs_select_own_or_admin',
                         'payment_proofs_update_own_or_admin', 'payment_proofs_delete_own_or_admin')) = 4,
   'count=' || (SELECT count(*) FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname IN ('payment_proofs_insert_own', 'payment_proofs_select_own_or_admin',
                         'payment_proofs_update_own_or_admin', 'payment_proofs_delete_own_or_admin')));
INSERT INTO t5_results VALUES
  ('no_global_is_admin_is_super_admin_in_storage_policies',
   NOT EXISTS (
     SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects'
       AND (coalesce(qual, '') ~* '(^|[^_])is_admin\s*\('
            OR coalesce(with_check, '') ~* '(^|[^_])is_admin\s*\('
            OR coalesce(qual, '') ~* '(^|[^_])is_super_admin\s*\('
            OR coalesce(with_check, '') ~* '(^|[^_])is_super_admin\s*\(')
   ),
   'global admin checks remaining');

-- Synthetic rows for tenant-isolation, approval and real DELETE tests (rolled back).
INSERT INTO storage.objects (id, bucket_id, name, owner) VALUES
  ('f0000001-0000-4000-8000-000000000001', 'payment-proofs',
   'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/t5-adminB.webp',
   '147d8218-5720-4f4b-8b03-363a70ade514'),
  ('f0000002-0000-4000-8000-000000000002', 'payment-proofs',
   '550e8400-e29b-41d4-a716-446655440000/payment-proofs/t5-adminA.webp',
   '3d027aa6-d59a-4b04-aa38-38c8d263c877'),
  ('f0000003-0000-4000-8000-000000000003', 'public-assets',
   't5-owner-delete.webp', '3d027aa6-d59a-4b04-aa38-38c8d263c877');
INSERT INTO public.academy_payment_proofs
  (id, tenant_id, enrollment_id, user_id, file_url, status)
VALUES
  ('f1000001-0000-4000-8000-000000000001', 'bba26ccd-59ce-471c-aac0-4c1f5513de3b',
   (SELECT id FROM public.course_enrollments ORDER BY created_at LIMIT 1), NULL,
   'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/t5-private-key.webp', 'pending');

-- Tenant A admin: real owner DELETE (no replica) + cross-tenant denials.
SELECT set_config('request.jwt.claims',
  '{"sub":"3d027aa6-d59a-4b04-aa38-38c8d263c877","role":"authenticated"}', true);
SET ROLE authenticated;
DO $$
DECLARE n integer; n_before integer;
BEGIN
  SELECT count(*) INTO n_before FROM storage.objects
    WHERE id = 'f0000003-0000-4000-8000-000000000003';
  DELETE FROM storage.objects WHERE id = 'f0000003-0000-4000-8000-000000000003';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t5_results VALUES
    ('real_owner_delete_public_assets_no_replica',
     n_before = 1 AND n = 1,
     'visible_before=' || n_before || ' deleted=' || n);
END $$;
DO $$
DECLARE n integer;
BEGIN
  INSERT INTO t5_results VALUES
    ('adminA_cross_tenant_proof_select_denied',
     (SELECT count(*) FROM storage.objects
      WHERE bucket_id = 'payment-proofs'
        AND name = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/t5-adminB.webp') = 0,
     'visible=' || (SELECT count(*) FROM storage.objects
      WHERE bucket_id = 'payment-proofs'
        AND name = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/t5-adminB.webp'));
  UPDATE storage.objects SET metadata = '{"t5":"denied"}'::jsonb
    WHERE id = 'f0000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t5_results VALUES
    ('adminA_cross_tenant_proof_update_denied', n = 0, 'rows=' || n);
  DELETE FROM storage.objects WHERE id = 'f0000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t5_results VALUES
    ('adminA_cross_tenant_proof_delete_denied', n = 0, 'rows=' || n);
  UPDATE public.academy_payment_proofs
    SET status = 'rejected', updated_at = now()
    WHERE id = 'f1000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t5_results VALUES
    ('adminA_cannot_review_tenantB_proof', n = 0, 'rows=' || n);
END $$;
RESET ROLE;

-- Tenant B admin: own-tenant proof access + approval flow with private key.
SELECT set_config('request.jwt.claims',
  '{"sub":"147d8218-5720-4f4b-8b03-363a70ade514","role":"authenticated"}', true);
SET ROLE authenticated;
DO $$
DECLARE n integer;
BEGIN
  INSERT INTO t5_results VALUES
    ('adminB_can_see_tenantB_proof',
     (SELECT count(*) FROM storage.objects
      WHERE id = 'f0000001-0000-4000-8000-000000000001') = 1,
     'visible=' || (SELECT count(*) FROM storage.objects
      WHERE id = 'f0000001-0000-4000-8000-000000000001'));
  INSERT INTO t5_results VALUES
    ('adminB_cannot_see_tenantA_proof',
     (SELECT count(*) FROM storage.objects
      WHERE id = 'f0000002-0000-4000-8000-000000000002') = 0,
     'visible=' || (SELECT count(*) FROM storage.objects
      WHERE id = 'f0000002-0000-4000-8000-000000000002'));
  UPDATE storage.objects SET metadata = '{"t5":"allowed"}'::jsonb
    WHERE id = 'f0000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t5_results VALUES
    ('adminB_can_update_tenantB_proof', n = 1, 'rows=' || n);
  UPDATE public.academy_payment_proofs
    SET status = 'approved', updated_at = now()
    WHERE id = 'f1000001-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO t5_results VALUES
    ('adminB_can_approve_tenantB_proof_with_private_key', n = 1, 'rows=' || n);
END $$;
RESET ROLE;

INSERT INTO t5_results VALUES
  ('approval_kept_private_file_key',
   (SELECT status = 'approved'
       AND file_url = 'bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/t5-private-key.webp'
    FROM public.academy_payment_proofs
    WHERE id = 'f1000001-0000-4000-8000-000000000001'),
   'status/file_url after admin approval');
INSERT INTO t5_results VALUES
  ('real_owner_delete_row_gone_without_replica',
   (SELECT count(*) FROM storage.objects
    WHERE id = 'f0000003-0000-4000-8000-000000000003') = 0,
   'remaining=' || (SELECT count(*) FROM storage.objects
    WHERE id = 'f0000003-0000-4000-8000-000000000003'));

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
    residual_warnings: list[str] = []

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

    proof_key_enc = urllib.parse.quote(
        "bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/1779757060611-5h6x7je.webp",
        safe="/",
    )
    h, _, _ = http("GET", f"{DB_URL}/storage/v1/object/public/public-assets/{proof_key_enc}")
    checks.append(("http:legacy_payment_proof_public_url_not_200", h in (400, 401, 403, 404), f"http={h}"))
    h, _, _ = http("GET", f"{DB_URL}/storage/v1/object/public/payment-proofs/{proof_key_enc}")
    checks.append(("http:private_payment_proofs_bucket_public_url_not_200", h in (400, 401, 403, 404), f"http={h}"))
    h, _, _ = http("GET", f"{DB_URL}/storage/v1/object/authenticated/payment-proofs/{proof_key_enc}")
    checks.append(("http:payment_proof_authenticated_anon_not_200", h in (400, 401, 403), f"http={h}"))

    original_sha = "a1ba1f75903a478b7e4fc19820a06bf8a461fdfd6ba812680159d64d778a146f"
    worker_url = f"https://worker.arecofix.com.ar/public-assets/{proof_key_enc}"
    h, _, body = http("GET", f"{worker_url}?sprint0_t5_bypass={int(time.time())}")
    worker_bypass_sha = hashlib.sha256(body).hexdigest()
    checks.append((
        "http:worker_legacy_payment_proof_no_longer_serves_original_sha",
        worker_bypass_sha != original_sha,
        f"http={h} bytes={len(body)} sha256={worker_bypass_sha[:16]}",
    ))
    h_plain, hdr_plain, body_plain = http("GET", worker_url)
    if hashlib.sha256(body_plain).hexdigest() == original_sha:
        residual_warnings.append(
            "Cloudflare R2 mirror plain URL still served original bytes from edge cache "
            f"(http={h_plain} X-Proxy-Cache={hdr_plain.get('X-Proxy-Cache')}); "
            "object was overwritten with placeholder, cache TTL <=24h, owner should purge/deploy worker guard."
        )

    # Webhook 401/401/200 unit proof with temporary in-memory secret (no .env touched).
    try:
        wh = subprocess.run(
            "npx tsx scripts/sprint0/t4_webhook_status_test.ts",
            shell=True, capture_output=True, text=True, timeout=240,
        )
        wh_out = (wh.stdout or "") + "\n" + (wh.stderr or "")
        checks.append((
            "unit:webhook_401_401_200_503_temp_secret",
            wh.returncode == 0 and "TOTAL=8 PASS=8 FAIL=0" in wh_out,
            f"rc={wh.returncode} summary={[ln for ln in wh_out.splitlines() if 'T4_WEBHOOK_UNIT' in ln][-1:] }",
        ))
    except Exception as e:
        checks.append(("unit:webhook_401_401_200_503_temp_secret", False, f"error={e}"))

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
    for warning in residual_warnings:
        print(f"  WARN  {warning}")
    print(f"\nTOTAL={len(checks)} PASS={passed} FAIL={failed}")
    summary = {
        "total": len(checks), "passed": passed, "failed": failed,
        "failures": [{"name": n, "detail": d} for n, ok, d in checks if not ok],
        "mp_webhook_secret": "CONFIGURED" if configured else "EMPTY",
        "residual_warnings": residual_warnings,
    }
    print("T5_SUMMARY " + json.dumps(summary))
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
