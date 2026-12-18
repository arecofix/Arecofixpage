#!/usr/bin/env python3
"""
Sprint 0.7c (Critical 2) - test in transaction (ROLLBACK) -> apply -> verify.

Migration: supabase/migrations/20261217000300_sprint0_7c_payment_proofs_private.sql
Fixtures : scripts/sprint0/s0c_7c_fixtures.sql  (test mode only)
Tests    : scripts/sprint0/s0c_7c_tests.sql
Verify   : scripts/sprint0/s0c_7c_verify.sql

Usage:
  python scripts/sprint0/apply_sprint0_7c.py test
  python scripts/sprint0/apply_sprint0_7c.py apply
  python scripts/sprint0/apply_sprint0_7c.py verify
"""
import hashlib
import json
import pathlib
import subprocess
import sys

MODE = sys.argv[1] if len(sys.argv) > 1 else "test"
MIGRATION = pathlib.Path("supabase/migrations/20261217000300_sprint0_7c_payment_proofs_private.sql")
FIXTURES = pathlib.Path("scripts/sprint0/s0c_7c_fixtures.sql")
TESTS = pathlib.Path("scripts/sprint0/s0c_7c_tests.sql")
VERIFY = pathlib.Path("scripts/sprint0/s0c_7c_verify.sql")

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
        print("usage: apply_sprint0_7c.py [test|apply|verify]")
        return 1

    sql = MIGRATION.read_bytes()
    digest = hashlib.sha256(sql).hexdigest()
    print(f"MIGRATION: {len(sql)} bytes, {len(sql.splitlines())} lines, sha256={digest}")

    if MODE == "test":
        pre = run_sql(b"SELECT count(*)::text FROM storage.objects;\n")
        pre_out = pre.stdout.decode(errors="replace").strip()
        import re
        nums = re.findall(r"^\s*(\d+)\s*$", pre_out, re.M)
        try:
            objects_before = int(nums[-1])
        except (ValueError, IndexError):
            print("ABORT: could not read pre-test object count:", pre_out)
            return 3
        print(f"PRE-TEST storage.objects={objects_before}")
        payload = (
            b"BEGIN;\n" + FIXTURES.read_bytes() + b"\n" + sql + b"\n" +
            TESTS.read_bytes() +
            b"\nROLLBACK;\n"
            b"SELECT json_build_object('post_rollback_bucket_exists',"
            b"(SELECT count(*) FROM storage.buckets WHERE id='payment-proofs'),"
            b"'post_rollback_objects', (SELECT count(*) FROM storage.objects),"
            b"'post_rollback_certs', (SELECT count(*) FROM public.course_certificates),"
            b"'post_rollback_orders_with_proof', (SELECT count(*) FROM public.orders WHERE payment_proof_url IS NOT NULL),"
            b"'post_rollback_academy_proofs', (SELECT count(*) FROM public.academy_payment_proofs))::text AS post_check;\n"
        )
        res = run_sql(payload)
        out = res.stdout.decode(errors="replace")
        err = res.stderr.decode(errors="replace")
        print(out)
        print("STDERR:", err)
        print("RC:", res.returncode)
        summary = parse_last_json(out, "total")
        failed = 0
        for label, ok in [("rc == 0", res.returncode == 0), ("no ERROR lines", "ERROR:" not in err)]:
            print(f"  {'PASS' if ok else 'FAIL'}  {label}")
            failed += 0 if ok else 1
        if not summary:
            print("ABORT: could not parse t7c_test_summary")
            return 3
        print(f"  PASS={summary['passed']} FAIL={summary['failed']} TOTAL={summary['total']}")
        if summary["failed"]:
            print("FAILURES:", json.dumps(summary["failures"], indent=2))
            failed += 1
        post = parse_last_json(out, "post_rollback_bucket_exists")
        expected = {
            "post_rollback_bucket_exists": 0,
            "post_rollback_certs": 8,
            "post_rollback_orders_with_proof": 0,
            "post_rollback_academy_proofs": 0,
        }
        if not post or any(post.get(k) != v for k, v in expected.items()) or post.get("post_rollback_objects") != objects_before:
            print("FAIL: rollback state mismatch:", post, "objects_before=", objects_before)
            failed += 1
        else:
            print(f"  PASS  rollback restored bucket absent, objects={objects_before}, certs=8, proofs=0")
        return 0 if failed == 0 else 4

    if MODE == "verify":
        res = run_sql(VERIFY.read_bytes())
        out = res.stdout.decode(errors="replace")
        err = res.stderr.decode(errors="replace")
        print(out)
        print("STDERR:", err, "RC:", res.returncode)
        summary = parse_last_json(out, "t7c_verify")
        if not summary:
            print("ABORT: no t7c_verify summary")
            return 3
        ok = summary.get("t7c_verify") is True
        print(f"  {'PASS' if ok else 'FAIL'}  verify checks_total={summary.get('checks_total')} failures={summary.get('failures')}")
        return 0 if ok and res.returncode == 0 else 4

    payload = b"BEGIN;\n" + sql + b"\nCOMMIT;\n"
    res = run_sql(payload)
    out = res.stdout.decode(errors="replace")
    err = res.stderr.decode(errors="replace")
    print(out)
    print("STDERR:", err)
    print("RC:", res.returncode)
    if res.returncode != 0 or "ERROR:" in err:
        print("ABORT: apply failed; transaction rolled back")
        return 2
    res2 = run_sql(VERIFY.read_bytes())
    out2 = res2.stdout.decode(errors="replace")
    print("--- fresh-session verify ---")
    print(out2)
    print("STDERR:", res2.stderr.decode(errors="replace"), "RC:", res2.returncode)
    summary = parse_last_json(out2, "t7c_verify")
    if not summary:
        print("ABORT: no summary")
        return 3
    ok = summary.get("t7c_verify") is True
    print(f"  {'PASS' if ok else 'FAIL'}  post_apply checks_total={summary.get('checks_total')} failures={summary.get('failures')}")
    return 0 if ok and res2.returncode == 0 else 4


if __name__ == "__main__":
    sys.exit(main())
