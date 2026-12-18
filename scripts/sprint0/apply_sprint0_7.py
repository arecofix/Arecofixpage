#!/usr/bin/env python3
"""
Sprint 0.7 (T1) - test in transaction (ROLLBACK) -> apply -> verify.

Migration: supabase/migrations/20261217000100_sprint0_7_lockdown_storage.sql
RLS tests: scripts/sprint0/t1_rls_tests.sql
Runs as supabase_admin over 127.0.0.1 (trust auth), no password.

Usage:
  python scripts/sprint0/apply_sprint0_7.py test
  python scripts/sprint0/apply_sprint0_7.py apply
  python scripts/sprint0/apply_sprint0_7.py verify
"""
import hashlib
import json
import pathlib
import subprocess
import sys

MODE = sys.argv[1] if len(sys.argv) > 1 else "test"
MIGRATION = pathlib.Path("supabase/migrations/20261217000100_sprint0_7_lockdown_storage.sql")
TESTS = pathlib.Path("scripts/sprint0/t1_rls_tests.sql")
VERIFY = pathlib.Path("scripts/sprint0/t1_post_verify.sql")

SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
CONTAINER = "supabase-db"
PSQL = (
    f"docker exec -i {CONTAINER} psql -U supabase_admin -h 127.0.0.1 -d postgres "
    f"-v ON_ERROR_STOP=1 -X -q -f -"
)


def run_sql(payload: bytes) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL], input=payload, capture_output=True
    )


def parse_last_json(out: str, marker_key: str):
    for line in reversed(out.splitlines()):
        s = line.strip()
        if s.startswith("{") and s.endswith("}"):
            try:
                d = json.loads(s)
            except json.JSONDecodeError:
                continue
            if marker_key in d:
                return d
    return None


def main() -> int:
    if MODE not in ("test", "apply", "verify"):
        print("usage: apply_sprint0_7.py [test|apply|verify]")
        return 1

    sql = MIGRATION.read_bytes()
    tests = TESTS.read_bytes()
    digest = hashlib.sha256(sql).hexdigest()
    print(f"MIGRATION: {len(sql)} bytes, {len(sql.splitlines())} lines, sha256={digest}")

    if MODE == "test":
        payload = (
            b"BEGIN;\n" + sql + b"\n" + tests +
            b"\nROLLBACK;\n" +
            b"SELECT json_build_object('post_rollback_total_certs', (SELECT count(*) FROM public.course_certificates))::text AS post_check;\n"
        )
        res = run_sql(payload)
        out = res.stdout.decode(errors="replace")
        err = res.stderr.decode(errors="replace")
        print(out)
        print("STDERR:", err)
        print("RC:", res.returncode)
        summary = parse_last_json(out, "total")
        checks = [("rc == 0", res.returncode == 0), ("no ERROR lines", "ERROR:" not in err)]
        failed = 0
        if not summary:
            print("ABORT: could not parse t1_test_summary")
            return 3
        for label, ok in checks:
            print(f"  {'PASS' if ok else 'FAIL'}  {label}")
            failed += 0 if ok else 1
        print(f"  PASS={summary['passed']} FAIL={summary['failed']} TOTAL={summary['total']}")
        if summary["failed"]:
            print("FAILURES:", json.dumps(summary["failures"], indent=2))
            failed += 1
        post = parse_last_json(out, "post_rollback_total_certs")
        if not post or post.get("post_rollback_total_certs") != 8:
            print("FAIL: rollback did not restore 8 certificates:", post)
            failed += 1
        else:
            print("  PASS  rollback restored 8 certificates")
        return 0 if failed == 0 else 4

    if MODE == "verify":
        res = run_sql(VERIFY.read_bytes())
        print(res.stdout.decode(errors="replace"))
        print("STDERR:", res.stderr.decode(errors="replace"), "RC:", res.returncode)
        return res.returncode

    # apply: BEGIN + migration + post-verify before COMMIT + tests? No mutation tests in apply.
    payload = b"BEGIN;\n" + sql + b"\n" + VERIFY.read_bytes() + b"\nCOMMIT;\n"
    res = run_sql(payload)
    out = res.stdout.decode(errors="replace")
    err = res.stderr.decode(errors="replace")
    print(out)
    print("STDERR:", err)
    print("RC:", res.returncode)
    if res.returncode != 0 or "ERROR:" in err:
        print("ABORT: apply failed; transaction rolled back")
        return 2
    # fresh-session verify
    res2 = run_sql(VERIFY.read_bytes())
    out2 = res2.stdout.decode(errors="replace")
    print("--- fresh-session verify ---")
    print(out2)
    print("STDERR:", res2.stderr.decode(errors="replace"), "RC:", res2.returncode)
    summary = parse_last_json(out2, "t1_post_verify")
    if not summary:
        print("ABORT: no summary")
        return 3
    failed = 0
    if summary.get("t1_post_verify") is not True:
        print("  FAIL t1_post_verify summary failed")
        failed += 1
    print(f"  checks_total={summary.get('checks_total')}")
    print(f"  failures={summary.get('failures')}")
    print(f"POST-APPLY: failed={failed}")
    return 0 if failed == 0 else 4


if __name__ == "__main__":
    sys.exit(main())
