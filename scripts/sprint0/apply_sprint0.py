#!/usr/bin/env python3
"""
Sprint 0.2 - PASO 4 (apply) + PASO 5 (post-apply verification in a fresh session).

Apply is wrapped in BEGIN ... COMMIT so the two CREATE OR REPLACE are atomic.
Verification runs in a NEW connection, so it proves the change persisted.

Runs as supabase_admin over 127.0.0.1 (pg_hba trust). No password used or printed.
"""
import hashlib
import json
import pathlib
import re
import subprocess
import sys

SQL_PATH = pathlib.Path(
    r"supabase\migrations\20261216000200_sprint0_disable_auto_certificates.sql"
)
SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
DB_USER = "supabase_admin"
DB_HOST = "127.0.0.1"
REMOTE_PATH = "/home/ubuntu/mig_sprint0_fixed.sql"
CONTAINER = "supabase-db"
CONTAINER_PATH = "/tmp/mig_sprint0_fixed.sql"

PSQL = (
    f"docker exec -i {CONTAINER} psql -U {DB_USER} -h {DB_HOST} -d postgres "
    f"-v ON_ERROR_STOP=1 -X -q -f -"
)

VERIFY = r"""
\echo '=== POST-APPLY: definitions ==='
SELECT pg_get_functiondef('private.mark_content_completed(uuid)'::regprocedure)
         LIKE '%INSERT INTO public.course_certificates%'            AS still_has_insert_mcc,
       pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure)
         LIKE '%private.mark_content_completed%'                     AS still_calls_mcc,
       pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure)
         LIKE '%course_enrollments%'                                 AS submit_has_enrollment_check,
       pg_get_functiondef('private.mark_content_completed(uuid)'::regprocedure)
         LIKE '%user_email_required%'                                AS has_email_validation,
       pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure)
         LIKE '%ON CONFLICT (email, content_id)%'                    AS submit_has_upsert;

\echo '=== POST-APPLY: any OTHER function still inserting certificates? ==='
SELECT n.nspname AS schema, p.proname AS function_name
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public','private')
  AND p.prokind = 'f'
  AND pg_get_functiondef(p.oid) LIKE '%INSERT INTO public.course_certificates%'
ORDER BY 1, 2;

\echo '=== POST-APPLY: triggers touching course_certificates ==='
SELECT tgname, pg_get_triggerdef(t.oid) AS def
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND (c.relname = 'course_certificates' OR c.relname = 'course_progress')
ORDER BY c.relname, tgname;

\echo '=== POST-APPLY: certificate baseline (expect 8 / 8 valid) ==='
SELECT count(*) AS total,
       count(*) FILTER (WHERE status = 'valid') AS valid,
       count(*) FILTER (WHERE status <> 'valid') AS not_valid
FROM public.course_certificates;

\echo '=== POST-APPLY: ownership / acl preserved ==='
SELECT p.proname,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS secdef,
       p.proconfig,
       p.proacl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'private'
  AND p.proname IN ('mark_content_completed','submit_exam')
ORDER BY p.proname;

\echo '=== POST-APPLY: RPC callable (business error expected) ==='
DO $$
DECLARE v_msg TEXT; v_state TEXT;
BEGIN
    PERFORM public.mark_content_completed('00000000-0000-0000-0000-000000000000'::uuid);
    RAISE NOTICE 'MCC_CALL: no_exception';
EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE; v_msg := SQLERRM;
    RAISE NOTICE 'MCC_CALL: sqlstate=% message=%', v_state, v_msg;
END;
$$;

DO $$
DECLARE v_msg TEXT; v_state TEXT;
BEGIN
    PERFORM public.submit_exam('00000000-0000-0000-0000-000000000000'::uuid, '[]'::jsonb);
    RAISE NOTICE 'SUBMIT_CALL: no_exception';
EXCEPTION WHEN OTHERS THEN
    v_state := SQLSTATE; v_msg := SQLERRM;
    RAISE NOTICE 'SUBMIT_CALL: sqlstate=% message=%', v_state, v_msg;
END;
$$;

\echo '=== POST-APPLY: migration tracking table? ==='
SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS has_tracking_table;

\echo '=== POST-APPLY: machine summary ==='
SELECT json_build_object(
  'still_has_insert_mcc', pg_get_functiondef('private.mark_content_completed(uuid)'::regprocedure)
                            LIKE '%INSERT INTO public.course_certificates%',
  'still_calls_mcc',      pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure)
                            LIKE '%private.mark_content_completed%',
  'submit_has_enrollment_check', pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure)
                            LIKE '%course_enrollments%',
  'has_email_validation', pg_get_functiondef('private.mark_content_completed(uuid)'::regprocedure)
                            LIKE '%user_email_required%',
  'submit_has_upsert',    pg_get_functiondef('private.submit_exam(uuid,jsonb)'::regprocedure)
                            LIKE '%ON CONFLICT (email, content_id)%',
  'owner_mcc',            (SELECT pg_get_userbyid(proowner) FROM pg_proc
                            WHERE oid = 'private.mark_content_completed(uuid)'::regprocedure),
  'owner_submit',         (SELECT pg_get_userbyid(proowner) FROM pg_proc
                            WHERE oid = 'private.submit_exam(uuid,jsonb)'::regprocedure),
  'certificates',         (SELECT count(*) FROM public.course_certificates),
  'certificates_valid',   (SELECT count(*) FROM public.course_certificates WHERE status = 'valid'),
  'other_cert_inserters', (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                            WHERE n.nspname IN ('public','private') AND p.prokind = 'f'
                              AND p.proname NOT IN ('mark_content_completed','submit_exam')
                              AND pg_get_functiondef(p.oid) LIKE '%INSERT INTO public.course_certificates%')
)::text AS machine_summary;
"""


def run_psql(payload: bytes) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL],
        input=payload,
        capture_output=True,
    )


def main() -> int:
    sql = SQL_PATH.read_bytes()
    digest = hashlib.sha256(sql).hexdigest()
    print(f"SQL size: {len(sql)} bytes | lines: {len(sql.splitlines())}")
    print(f"SQL sha256: {digest}")

    # ship + verify digest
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
    if cp.returncode != 0:
        print(cp.stderr.decode(errors="replace"))
        return cp.returncode
    if not cp_out.startswith(digest):
        print("ABORT: digest mismatch")
        return 2

    # ---- PASO 4: apply atomically -----------------------------------------
    print("\n=== PASO 4: APPLY (BEGIN ... COMMIT) ===")
    applied = run_psql(b"BEGIN;\n" + sql + b"\nCOMMIT;\n")
    a_out = applied.stdout.decode(errors="replace")
    a_err = applied.stderr.decode(errors="replace")
    print(a_out)
    print("STDERR:", a_err)
    print("RETURN CODE:", applied.returncode)
    if applied.returncode != 0 or "ERROR:" in a_err:
        print("ABORT: apply failed; nothing committed (single transaction).")
        return 3
    print("APPLY: committed OK")

    # ---- PASO 5: verify in a fresh connection ------------------------------
    print("\n=== PASO 5: POST-APPLY VERIFICATION (new session) ===")
    ver = run_psql(VERIFY.encode())
    v_out = ver.stdout.decode(errors="replace")
    v_err = ver.stderr.decode(errors="replace")
    print(v_out)
    print("STDERR:", v_err)
    print("RETURN CODE:", ver.returncode)

    m = re.search(r"^\s*(\{.*\})\s*$", v_out, re.MULTILINE)
    if not m:
        print("ABORT: could not parse machine summary")
        return 4
    s = json.loads(m.group(1))

    checks = [
        ("return code == 0", ver.returncode == 0),
        ("no ERROR lines", "ERROR:" not in v_err),
        ("still_has_insert_mcc == false", s["still_has_insert_mcc"] is False),
        ("still_calls_mcc == false", s["still_calls_mcc"] is False),
        ("submit_has_enrollment_check == true", s["submit_has_enrollment_check"] is True),
        ("has_email_validation == true", s["has_email_validation"] is True),
        ("submit_has_upsert == true", s["submit_has_upsert"] is True),
        ("owner preserved (supabase_admin)", s["owner_mcc"] == "supabase_admin" and s["owner_submit"] == "supabase_admin"),
        ("certificates == 8", s["certificates"] == 8),
        ("certificates_valid == 8", s["certificates_valid"] == 8),
        ("no other function inserts certificates", s["other_cert_inserters"] == 0),
        ("MCC call -> business error", "MCC_CALL:" in v_out + v_err and "42883" not in (v_out + v_err).split("MCC_CALL:")[1][:200]),
        ("SUBMIT call -> business error", "SUBMIT_CALL:" in v_out + v_err and "42883" not in (v_out + v_err).split("SUBMIT_CALL:")[1][:200]),
    ]
    print("\n=== POST-APPLY CRITERIA ===")
    failed = 0
    for label, ok in checks:
        print(f"  {'PASS' if ok else 'FAIL'}  {label}")
        failed += 0 if ok else 1

    print(f"\nRESULT: {'ALL POST-APPLY CHECKS PASSED' if failed == 0 else f'{failed} FAILED'}")
    return 0 if failed == 0 else 5


if __name__ == "__main__":
    sys.exit(main())
