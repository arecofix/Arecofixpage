#!/usr/bin/env python3
"""
Sprint 0.2 - PASO 3: apply migration inside BEGIN ... ROLLBACK and assert criteria.

Runs psql as supabase_admin over 127.0.0.1 (pg_hba: host all all 127.0.0.1/32 trust).
No password is used or printed.

Exit code 0 only if every criterion passes.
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
\echo '=== VERIFY: definitions ==='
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

\echo '=== VERIFY: ownership / acl preserved ==='
SELECT p.proname,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS secdef,
       p.proconfig
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'private'
  AND p.proname IN ('mark_content_completed','submit_exam')
ORDER BY p.proname;

\echo '=== VERIFY: RPC still callable (expect business error, not 42883) ==='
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

\echo '=== VERIFY: machine summary ==='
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
  'certificates',         (SELECT count(*) FROM public.course_certificates)
)::text AS machine_summary;
"""


def main() -> int:
    sql = SQL_PATH.read_bytes()
    digest = hashlib.sha256(sql).hexdigest()
    print(f"SQL size: {len(sql)} bytes")
    print(f"SQL sha256: {digest}")
    print(f"SQL lines: {len(sql.splitlines())}")

    scp = subprocess.run(
        ["scp", "-i", SSH_KEY, str(SQL_PATH), f"{SSH_TARGET}:{REMOTE_PATH}"],
        capture_output=True,
    )
    print(f"\n[scp] rc={scp.returncode} {scp.stderr.decode(errors='replace').strip()}")
    if scp.returncode != 0:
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

    remote_digest = cp_out.split()[0].strip() if cp_out else ""
    if remote_digest != digest:
        print(f"ABORT: digest mismatch remote={remote_digest!r} local={digest!r}")
        return 2

    wrapped = b"BEGIN;\n" + sql + b"\n" + VERIFY.encode() + b"\nROLLBACK;\n"

    result = subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL],
        input=wrapped,
        capture_output=True,
    )

    out = result.stdout.decode(errors="replace")
    err = result.stderr.decode(errors="replace")
    print("\n=== STDOUT ===")
    print(out)
    print("=== STDERR ===")
    print(err)
    print("=== RETURN CODE ===", result.returncode)

    m = re.search(r"^\s*(\{.*\})\s*$", out, re.MULTILINE)
    summary = json.loads(m.group(1)) if m else None
    if not summary:
        print("\nABORT: could not parse machine summary.")
        return 3

    print("\n=== CRITERIA ===")
    criteria = [
        ("RETURN CODE == 0", result.returncode == 0),
        ("no ERROR lines", "ERROR:" not in err),
        ("still_has_insert_mcc == false", summary["still_has_insert_mcc"] is False),
        ("still_calls_mcc == false", summary["still_calls_mcc"] is False),
        ("submit_has_enrollment_check == true", summary["submit_has_enrollment_check"] is True),
        ("has_email_validation == true", summary["has_email_validation"] is True),
        ("submit_has_upsert == true", summary["submit_has_upsert"] is True),
        ("owner_mcc == supabase_admin", summary["owner_mcc"] == "supabase_admin"),
        ("owner_submit == supabase_admin", summary["owner_submit"] == "supabase_admin"),
        ("certificates == 8", summary["certificates"] == 8),
        ("MCC call returns business error (not 42883)",
         "MCC_CALL:" in out + err and "42883" not in (out + err).split("MCC_CALL:")[1][:200]),
        ("SUBMIT call returns business error (not 42883)",
         "SUBMIT_CALL:" in out + err and "42883" not in (out + err).split("SUBMIT_CALL:")[1][:200]),
    ]
    failed = 0
    for label, ok in criteria:
        print(f"  {'PASS' if ok else 'FAIL'}  {label}")
        if not ok:
            failed += 1

    print(f"\nRESULT: {'ALL CRITERIA PASSED (rolled back)' if failed == 0 else f'{failed} FAILED'}")
    return 0 if failed == 0 else 4


if __name__ == "__main__":
    sys.exit(main())
