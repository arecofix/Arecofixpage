#!/usr/bin/env python3
"""
Sprint 0.6 - test in transaction (ROLLBACK) -> apply -> verify.

Migration: supabase/migrations/20261216000300_sprint0_public_certificate_no_pii.sql
Runs as supabase_admin over 127.0.0.1 (trust auth), no password.

Usage:
  python scripts/sprint0/apply_sprint0_6.py test   # BEGIN + verify + ROLLBACK
  python scripts/sprint0/apply_sprint0_6.py apply  # BEGIN + COMMIT + verify
"""
import hashlib
import json
import pathlib
import re
import subprocess
import sys

MODE = sys.argv[1] if len(sys.argv) > 1 else "test"
SQL_PATH = pathlib.Path(
    r"supabase\migrations\20261216000300_sprint0_public_certificate_no_pii.sql"
)
SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
DB_USER = "supabase_admin"
DB_HOST = "127.0.0.1"
REMOTE_PATH = "/home/ubuntu/mig_sprint0_6.sql"
CONTAINER = "supabase-db"
CONTAINER_PATH = "/tmp/mig_sprint0_6.sql"

PSQL = (
    f"docker exec -i {CONTAINER} psql -U {DB_USER} -h {DB_HOST} -d postgres "
    f"-v ON_ERROR_STOP=1 -X -q -f -"
)

EXPECTED_KEYS = ["course_name", "id", "issued_at", "status", "student_name", "success"]

PRE = r"""
\pset pager off
\echo '=== 0.6 PRE: current function defs (markers) ==='
SELECT pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%pdf_url%'          AS private_returns_pdf_url,
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%instructor_name%'  AS private_returns_instructor,
       pg_get_functiondef('public.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%private.get_public_certificate_data%' AS public_delegates_to_private;

\echo '=== 0.6 PRE: current signatures + ACL ==='
SELECT n.nspname AS schema,
       p.proname,
       pg_get_function_identity_arguments(p.oid) AS identity_args,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS secdef,
       p.proconfig,
       p.proacl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.proname = 'get_public_certificate_data'
  AND n.nspname IN ('public','private')
ORDER BY n.nspname;
"""

# Read-only verification, valid in both the transaction test and post-apply.
VERIFY_RO = r"""
\pset pager off
\echo '=== 0.6 VERIFY: definitions (markers) ==='
SELECT pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%pdf_url%'         AS private_returns_pdf_url,
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%student_dni%'     AS private_returns_dni,
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%tenant_id%'       AS private_returns_tenant_id,
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%user_id%'         AS private_returns_user_id,
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%instructor%'      AS private_returns_instructor,
       pg_get_functiondef('private.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%status = ''valid''%' AS filters_valid,
       pg_get_functiondef('public.get_public_certificate_data(uuid)'::regprocedure)
         LIKE '%private.get_public_certificate_data%' AS public_delegates;

\echo '=== 0.6 VERIFY: valid certificate payload ==='
WITH target AS (
    SELECT id FROM public.course_certificates WHERE status = 'valid' ORDER BY id LIMIT 1
)
SELECT public.get_public_certificate_data(id) AS valid_payload
FROM target;

\echo '=== 0.6 VERIFY: unknown id ==='
SELECT public.get_public_certificate_data('00000000-0000-0000-0000-000000000000'::uuid) AS unknown_payload;

\echo '=== 0.6 VERIFY: callable as anon (invoker wrapper -> private definer) ==='
-- NOTE: read-only. Do NOT open a nested BEGIN/COMMIT here: this file is also
-- embedded inside the BEGIN...ROLLBACK test and a nested COMMIT would persist
-- everything. SET ROLE (non-LOCAL) works inside and outside a transaction.
SELECT id AS cert_id
FROM public.course_certificates
WHERE status = 'valid'
ORDER BY id
LIMIT 1
\gset

SET ROLE anon;
SELECT current_user AS role_seen,
       public.get_public_certificate_data(:'cert_id'::uuid) AS anon_payload;
RESET ROLE;

\echo '=== 0.6 VERIFY: machine summary ==='
WITH target AS (
    SELECT id FROM public.course_certificates WHERE status = 'valid' ORDER BY id LIMIT 1
),
payload AS (
    SELECT public.get_public_certificate_data(t.id) AS p FROM target t
),
keys AS (
    SELECT jsonb_object_keys(p) AS k FROM payload
)
SELECT json_build_object(
    'keys_sorted', (SELECT to_jsonb(array_agg(k ORDER BY k)) FROM keys),
    'valid_payload', (SELECT p FROM payload),
    'unknown_payload', public.get_public_certificate_data('00000000-0000-0000-0000-000000000000'::uuid),
    'certificates_total', (SELECT count(*) FROM public.course_certificates),
    'certificates_valid', (SELECT count(*) FROM public.course_certificates WHERE status = 'valid'),
    'has_forbidden_key', EXISTS (
        SELECT 1
        FROM public.course_certificates cc
        CROSS JOIN LATERAL jsonb_object_keys(public.get_public_certificate_data(cc.id)) AS k
        WHERE cc.status = 'valid'
          AND k IN ('email','student_dni','user_id','tenant_id','pdf_url')
    )
)::text AS machine_summary;
"""

# Transaction-only: simulate revocation, verify hidden, then ROLLBACK.
VERIFY_REVOKED = r"""
\pset pager off
\echo '=== 0.6 TEST-ONLY: simulate revoked certificate (will be rolled back) ==='
UPDATE public.course_certificates
SET status = 'revoked'
WHERE id = (SELECT id FROM public.course_certificates WHERE status = 'valid' ORDER BY id LIMIT 1);

SELECT public.get_public_certificate_data(
           (SELECT id FROM public.course_certificates WHERE status = 'revoked' ORDER BY id LIMIT 1)
       ) AS revoked_payload;

\echo '=== 0.6 TEST-ONLY: revoked machine summary ==='
SELECT json_build_object(
    'revoked_payload', public.get_public_certificate_data(
        (SELECT id FROM public.course_certificates WHERE status = 'revoked' ORDER BY id LIMIT 1)
    ),
    'revoked_count', (SELECT count(*) FROM public.course_certificates WHERE status = 'revoked')
)::text AS revoked_summary;
"""


def run_sql(payload: bytes) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL], input=payload, capture_output=True
    )


def parse_json(out: str, key: str):
    lines = [l.strip() for l in out.splitlines() if l.strip().startswith("{") and l.strip().endswith("}")]
    for l in lines:
        try:
            d = json.loads(l)
        except json.JSONDecodeError:
            continue
        if key in d:
            return d
    return None


def check_criteria(summary: dict, revoked_summary: dict | None):
    vp = summary.get("valid_payload") or {}
    up = summary.get("unknown_payload") or {}
    checks = [
        ("keys exactly safe set", summary.get("keys_sorted") == EXPECTED_KEYS),
        ("valid payload success == true", vp.get("success") is True),
        ("valid payload status == valid", vp.get("status") == "valid"),
        ("no forbidden key present", summary.get("has_forbidden_key") is False),
        ("unknown id -> success false", up.get("success") is False),
        ("unknown id -> status not_found", up.get("status") == "not_found"),
        ("certificates_total == 8", summary.get("certificates_total") == 8),
        ("certificates_valid == 8", summary.get("certificates_valid") == 8),
    ]
    if revoked_summary is not None:
        rp = revoked_summary.get("revoked_payload") or {}
        checks += [
            ("revoked payload success == false", rp.get("success") is False),
            ("revoked payload status == not_found", rp.get("status") == "not_found"),
            ("revoked not exposed (no id key)", "id" not in rp),
        ]
    return checks


def main() -> int:
    if MODE not in ("test", "apply"):
        print("usage: apply_sprint0_6.py [test|apply]")
        return 1

    sql = SQL_PATH.read_bytes()
    digest = hashlib.sha256(sql).hexdigest()
    print(f"SQL: {len(sql)} bytes, {len(sql.splitlines())} lines, sha256={digest}")

    # ---- PRE snapshot (fresh session) -------------------------------------
    print("\n########## 0.6 PRE ##########")
    pre = run_sql(PRE.encode())
    print(pre.stdout.decode(errors="replace"))
    print("STDERR:", pre.stderr.decode(errors="replace"), "rc=", pre.returncode)

    # ship
    scp = subprocess.run(
        ["scp", "-i", SSH_KEY, str(SQL_PATH), f"{SSH_TARGET}:{REMOTE_PATH}"],
        capture_output=True,
    )
    if scp.returncode != 0:
        print(scp.stderr.decode(errors="replace"))
        return scp.returncode
    cp = subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET,
         f"docker cp {REMOTE_PATH} {CONTAINER}:{CONTAINER_PATH} && "
         f"docker exec {CONTAINER} sha256sum {CONTAINER_PATH}"],
        capture_output=True,
    )
    cp_out = cp.stdout.decode(errors="replace").strip()
    print(f"[docker cp] rc={cp.returncode} {cp_out}")
    if cp.returncode != 0 or not cp_out.startswith(digest):
        print("ABORT: copy/digest failed")
        return 2

    if MODE == "test":
        print("\n########## 0.6 TEST (BEGIN ... ROLLBACK) ##########")
        payload = (
            b"BEGIN;\n" + sql + b"\n" + VERIFY_RO.encode() + VERIFY_REVOKED.encode()
            + b"\nROLLBACK;\n"
        )
        res = run_sql(payload)
        out = res.stdout.decode(errors="replace")
        err = res.stderr.decode(errors="replace")
        print(out)
        print("STDERR:", err)
        print("RC:", res.returncode)

        summary = parse_json(out, "keys_sorted")
        revoked = parse_json(out, "revoked_payload")
        if not summary or not revoked:
            print("ABORT: could not parse verification output")
            return 3
        checks = check_criteria(summary, revoked)
        checks += [
            ("rc == 0", res.returncode == 0),
            ("no ERROR lines", "ERROR:" not in err),
            ("anon call succeeded", "role_seen" in out),
        ]
        failed = 0
        print("\n=== 0.6 TEST CRITERIA ===")
        for label, ok in checks:
            print(f"  {'PASS' if ok else 'FAIL'}  {label}")
            failed += 0 if ok else 1
        # anon payload check
        if "anon_payload" not in out:
            print("  FAIL  anon payload present")
            failed += 1
        print(f"\nRESULT: {'ALL 0.6 TEST CRITERIA PASSED (rolled back)' if failed == 0 else f'{failed} FAILED'}")
        return 0 if failed == 0 else 4

    # ---- APPLY -------------------------------------------------------------
    print("\n########## 0.6 APPLY (BEGIN ... COMMIT) ##########")
    applied = run_sql(b"BEGIN;\n" + sql + b"\nCOMMIT;\n")
    a_err = applied.stderr.decode(errors="replace")
    print(applied.stdout.decode(errors="replace"))
    print("STDERR:", a_err, "RC:", applied.returncode)
    if applied.returncode != 0 or "ERROR:" in a_err:
        print("ABORT: apply failed; nothing committed")
        return 5
    print("APPLY: committed OK")

    print("\n########## 0.6 POST-APPLY VERIFY (fresh session) ##########")
    ver = run_sql(VERIFY_RO.encode())
    v_out = ver.stdout.decode(errors="replace")
    v_err = ver.stderr.decode(errors="replace")
    print(v_out)
    print("STDERR:", v_err)
    print("RC:", ver.returncode)

    summary = parse_json(v_out, "keys_sorted")
    if not summary:
        print("ABORT: could not parse verification output")
        return 6
    checks = check_criteria(summary, None)
    checks += [
        ("rc == 0", ver.returncode == 0),
        ("no ERROR lines", "ERROR:" not in v_err),
        ("anon call succeeded", "role_seen" in v_out),
    ]
    failed = 0
    print("\n=== 0.6 POST-APPLY CRITERIA ===")
    for label, ok in checks:
        print(f"  {'PASS' if ok else 'FAIL'}  {label}")
        failed += 0 if ok else 1
    print(f"\nRESULT: {'ALL 0.6 POST-APPLY CHECKS PASSED' if failed == 0 else f'{failed} FAILED'}")
    return 0 if failed == 0 else 7


if __name__ == "__main__":
    sys.exit(main())
