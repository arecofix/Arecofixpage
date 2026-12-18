#!/usr/bin/env python3
"""Sprint 0 V1 - course_certificates.pdf_url migration test/apply/verify."""
import hashlib
import json
import pathlib
import re
import subprocess
import sys

MODE = sys.argv[1] if len(sys.argv) > 1 else "test"
MIGRATION = pathlib.Path("supabase/migrations/20261217000400_sprint0_v1_course_certificate_pdf_url.sql")
FIXTURES = pathlib.Path("scripts/sprint0/s0v1_fixtures.sql")
VERIFY = pathlib.Path("scripts/sprint0/s0v1_verify.sql")
OUT = pathlib.Path("backups/20261217_1800")

SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
CONTAINER = "supabase-db"
PSQL = (
    f"docker exec -i {CONTAINER} psql -U supabase_admin -h 127.0.0.1 -d postgres "
    f"-v ON_ERROR_STOP=1 -X -q -t -A -f -"
)


def run_sql(payload: bytes) -> subprocess.CompletedProcess:
    return subprocess.run(["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL], input=payload, capture_output=True)


def parse_json(out: str, key: str):
    for line in reversed(out.splitlines()):
        s = line.strip()
        if s.startswith("{") and s.endswith("}"):
            try:
                d = json.loads(s)
            except json.JSONDecodeError:
                continue
            if key in d:
                return d
    return None


def main() -> int:
    if MODE not in ("test", "apply", "verify"):
        print("usage: apply_sprint0_v1.py [test|apply|verify]")
        return 1
    sql = MIGRATION.read_bytes()
    print(f"MIGRATION: {len(sql)} bytes, sha256={hashlib.sha256(sql).hexdigest()}")

    if MODE == "test":
        payload = (
            b"BEGIN;\n" + FIXTURES.read_bytes() + b"\n" + sql + b"\n"
            b"SELECT json_build_object("
            b"'all_endpoint', (SELECT count(*) FROM public.course_certificates WHERE pdf_url = 'https://arecofix.com.ar/api/academy/certificates/' || id::text || '/pdf'),"
            b"'storage_urls', (SELECT count(*) FROM public.course_certificates WHERE pdf_url ~* 'academy_certificates/'),"
            b"'total', (SELECT count(*) FROM public.course_certificates))::text AS v1_test;\n"
            b"ROLLBACK;\n"
            b"SELECT json_build_object('post_certs', (SELECT count(*) FROM public.course_certificates),"
            b"'post_storage_urls', (SELECT count(*) FROM public.course_certificates WHERE pdf_url ~* 'academy_certificates/'))::text AS post_check;\n"
        )
        res = run_sql(payload)
        out = res.stdout.decode(errors="replace")
        err = res.stderr.decode(errors="replace")
        print(out)
        print("STDERR:", err, "RC:", res.returncode)
        t = parse_json(out, "all_endpoint")
        post = parse_json(out, "post_certs")
        ok = res.returncode == 0 and "ERROR:" not in err and t is not None and t.get("all_endpoint") == 8 and t.get("storage_urls") == 0 and post and post.get("post_certs") == 8 and post.get("post_storage_urls") == 0
        print("  PASS" if ok else "  FAIL", "V1 transaction test", t, post)
        return 0 if ok else 4

    if MODE == "verify":
        res = run_sql(VERIFY.read_bytes())
        out = res.stdout.decode(errors="replace")
        print(out)
        print("STDERR:", res.stderr.decode(errors="replace"), "RC:", res.returncode)
        summary = parse_json(out, "v1_verify")
        ok = summary is not None and summary.get("v1_verify") is True
        print(f"  {'PASS' if ok else 'FAIL'} verify checks_total={summary.get('checks_total') if summary else None}")
        return 0 if ok and res.returncode == 0 else 4

    OUT.mkdir(parents=True, exist_ok=True)
    snap_sql = (
        b"SELECT coalesce(json_agg(json_build_object('id', id, 'pdf_url', pdf_url) ORDER BY id), '[]')::text "
        b"FROM public.course_certificates;\n"
    )
    snap = run_sql(snap_sql)
    snap_text = snap.stdout.decode(errors="replace").strip()
    m = re.search(r"(\[.*\])", snap_text, re.S)
    if not m:
        print("ABORT: could not snapshot pdf_url", snap_text)
        return 3
    (OUT / "course_certificates_pdf_url_before.json").write_text(m.group(1), encoding="utf-8")
    print("snapshot written")

    payload = b"BEGIN;\n" + sql + b"\nCOMMIT;\n"
    res = run_sql(payload)
    print(res.stdout.decode(errors="replace"))
    print("STDERR:", res.stderr.decode(errors="replace"), "RC:", res.returncode)
    if res.returncode != 0 or "ERROR:" in res.stderr.decode(errors="replace"):
        return 2
    return main_verify()


def main_verify() -> int:
    res = run_sql(VERIFY.read_bytes())
    out = res.stdout.decode(errors="replace")
    print(out)
    summary = parse_json(out, "v1_verify")
    ok = summary is not None and summary.get("v1_verify") is True
    print(f"  {'PASS' if ok else 'FAIL'} post_apply checks_total={summary.get('checks_total') if summary else None}")
    return 0 if ok and res.returncode == 0 else 4


if __name__ == "__main__":
    sys.exit(main())
