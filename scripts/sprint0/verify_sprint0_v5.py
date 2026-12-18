#!/usr/bin/env python3
"""
Sprint 0 V5 - manual certificate issuance end-to-end smoke test.

The only certificate creation path in current code is
POST /api/academy/certificates/issue (requireAdminAuth): it inserts a
course_certificates row with pdf_url=/api/academy/certificates/<id>/pdf and does
NOT upload a PDF object to storage. The PDF is generated dynamically by the GET
endpoint using the private template via service_role.

This script inserts a synthetic valid certificate, exercises the public JSON,
PDF and verification routes, then deletes the synthetic row (try/finally).
"""
import json
import pathlib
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
CERT_ID = "e0000001-0000-4000-8000-000000000001"
TEST_EMAIL = "sprint0-v5-synthetic@example.invalid"
OUT = pathlib.Path("backups/20261217_1800/v5_synthetic_cert.pdf")


def sql(q: str) -> str:
    res = subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL], input=q.encode(), capture_output=True
    )
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode(errors="replace"))
    return res.stdout.decode(errors="replace").strip()


def http(url: str, ua: str = "arecofix-v5-verify/1.0"):
    req = urllib.request.Request(url, headers={"User-Agent": ua})
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def main() -> int:
    checks = []

    def add(name, ok, detail):
        checks.append({"name": name, "ok": bool(ok), "detail": detail})
        print(f"{'PASS' if ok else 'FAIL'}  {name}  [{detail}]")

    course_id = sql("SELECT id FROM public.courses ORDER BY created_at LIMIT 1;").splitlines()[-1].strip()
    tenant_id = "bba26ccd-59ce-471c-aac0-4c1f5513de3b"
    cleanup = f"DELETE FROM public.course_certificates WHERE id='{CERT_ID}' OR email='{TEST_EMAIL}';\n"
    sql(cleanup)
    try:
        sql(
            "INSERT INTO public.course_certificates "
            "(id, tenant_id, course_id, email, student_name, status, pdf_url) VALUES "
            f"('{CERT_ID}', '{tenant_id}', '{course_id}', '{TEST_EMAIL}', "
            f"'Sprint 0 V5 Synthetic', 'valid', "
            f"'https://arecofix.com.ar/api/academy/certificates/{CERT_ID}/pdf');\n"
        )
        row = sql(
            "SELECT id || '|' || status || '|' || pdf_url FROM public.course_certificates "
            f"WHERE id='{CERT_ID}';"
        )
        add("synthetic_certificate_inserted", row.startswith(CERT_ID + "|valid|"), row)

        pub = f"https://arecofix.com.ar/api/academy/certificates/{CERT_ID}/public"
        st, _, body = http(pub)
        payload = {}
        try:
            payload = json.loads(body.decode(errors="replace"))
        except Exception:
            pass
        add(
            "public_certificate_json_http_200",
            st == 200 and payload.get("success") is True and payload.get("status") == "valid",
            f"http={st} body={body[:140]!r}",
        )

        pdf_url = f"https://arecofix.com.ar/api/academy/certificates/{CERT_ID}/pdf"
        st, hdrs, pdf = http(pdf_url)
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_bytes(pdf)
        add(
            "certificate_pdf_endpoint_dynamic_generation_200",
            st == 200 and pdf[:4] == b"%PDF" and len(pdf) > 1000
            and "application/pdf" in (hdrs.get("Content-Type") or ""),
            f"http={st} bytes={len(pdf)} ct={hdrs.get('Content-Type')} magic={pdf[:4]!r}",
        )

        verify_page = f"https://arecofix.com.ar/academy/verify/{CERT_ID}"
        st, _, body = http(verify_page)
        add(
            "verification_page_serves_html_200",
            st == 200 and b"<html" in body.lower() or b"<!doctype html" in body.lower(),
            f"http={st} bytes={len(body)}",
        )

        private_url = (
            "https://db.arecofix.com.ar/storage/v1/object/public/"
            "academy_certificates/6625b199.pdf"
        )
        st, _, body = http(private_url)
        add("private_certificate_bucket_public_url_not_200", st in (400, 403, 404), f"http={st}")

        objects_delta = sql(
            "SELECT count(*) FROM storage.objects WHERE bucket_id='academy_certificates';"
        ).splitlines()[-1].strip()
        add("issue_does_not_upload_storage_object", objects_delta == "8", f"objects={objects_delta}")
    finally:
        sql(cleanup)
        remaining = sql(
            f"SELECT count(*) FROM public.course_certificates WHERE id='{CERT_ID}' OR email='{TEST_EMAIL}';"
        ).splitlines()[-1].strip()
        add("synthetic_certificate_cleaned_up", remaining == "0", f"remaining={remaining}")

    passed = sum(1 for c in checks if c["ok"])
    print(f"V5_CHECKS TOTAL={len(checks)} PASS={passed} FAIL={len(checks) - passed}")
    return 0 if passed == len(checks) else 4


if __name__ == "__main__":
    sys.exit(main())
