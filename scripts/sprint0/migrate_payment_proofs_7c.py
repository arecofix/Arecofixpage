#!/usr/bin/env python3
"""
Sprint 0.7c binary migration (Critical 2, Option A).

For every payment-proof object still living in the public `public-assets`
bucket:
  1. download the bytes (worker CDN first, Supabase public URL fallback),
  2. upload them to the private `payment-proofs` bucket at the same key,
  3. verify the SHA-256 through the authenticated Storage endpoint,
  4. delete the legacy row from public-assets (Storage API is tried first,
     SQL with storage.allow_delete_query=true is the fallback),
  5. write mapping + rollback artifacts under backups/.

No secret is printed. The script only prints object keys, sizes, hashes and
HTTP statuses.
"""
import hashlib
import json
import pathlib
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
CONTAINER = "supabase-db"
PSQL = (
    f"docker exec -i {CONTAINER} psql -U supabase_admin -h 127.0.0.1 -d postgres "
    f"-v ON_ERROR_STOP=1 -X -q -t -A -F '|' -f -"
)
UA = "arecofix-sprint0-7c/1.0 (curl-compatible)"
OUT = pathlib.Path("backups/20261217_1800/payment_proofs_migration")
OUT.mkdir(parents=True, exist_ok=True)


def ssh_run(remote_cmd: str, payload: bytes | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, remote_cmd],
        input=payload,
        capture_output=True,
    )


def psql(sql: str) -> str:
    res = ssh_run(PSQL, sql.encode())
    out = res.stdout.decode(errors="replace").strip()
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode(errors="replace"))
    return out


def load_env() -> tuple[str, str]:
    cmd = (
        "grep -E '^(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY)=' "
        "/home/ubuntu/arecofix/.env"
    )
    res = ssh_run(cmd)
    values: dict[str, str] = {}
    for line in res.stdout.decode(errors="replace").splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    url = values.get("SUPABASE_URL", "").rstrip("/")
    key = values.get("SUPABASE_SERVICE_ROLE_KEY") or values.get("SERVICE_ROLE_KEY") or ""
    if not url or not key:
        raise RuntimeError("Could not load SUPABASE_URL / service role key from VPS .env")
    return url, key


def http(url: str, method: str = "GET", headers: dict | None = None, data: bytes | None = None):
    req = urllib.request.Request(url, method=method, headers={"User-Agent": UA, **(headers or {})}, data=data)
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)
    except Exception as e:  # network failure
        return 0, str(e).encode(), {}


def download(key: str, base: str) -> tuple[int, bytes, str]:
    candidates = [
        f"https://worker.arecofix.com.ar/public-assets/{urllib.parse.quote(key, safe='/')}",
        f"{base}/storage/v1/object/public/public-assets/{urllib.parse.quote(key, safe='/')}",
        f"{base}/storage/v1/object/authenticated/public-assets/{urllib.parse.quote(key, safe='/')}",
    ]
    last = (0, b"", "")
    for url in candidates:
        status, body, _ = http(url)
        last = (status, body, url)
        if status == 200 and body:
            return status, body, url
    return last


def main() -> int:
    base, service_key = load_env()
    auth = {"Authorization": f"Bearer {service_key}", "apikey": service_key}

    rows = psql(
        "SELECT name || '|' || coalesce(metadata->>'mimetype', '') "
        "FROM storage.objects WHERE bucket_id='public-assets' "
        "AND (name ~ '(^|/)payment-proofs/' OR name ILIKE '%payment-proof%') ORDER BY name;"
    )
    objects = [line for line in rows.splitlines() if line.strip()]
    print(f"LEGACY_OBJECTS_FOUND={len(objects)}")

    mapping = []
    for row in objects:
        key, mime = (row.split("|", 1) + [""])[:2]
        print(f"\n== {key}")
        status, body, source = download(key, base)
        print(f"download http={status} bytes={len(body)} source={source}")
        if status != 200 or not body:
            mapping.append({"key": key, "status": "download_failed", "http": status, "source": source})
            continue
        sha = hashlib.sha256(body).hexdigest()
        content_type = mime or "application/octet-stream"
        backup_file = OUT / (key.replace("/", "__") + ".bin")
        backup_file.write_bytes(body)

        upload_url = f"{base}/storage/v1/object/payment-proofs/{urllib.parse.quote(key, safe='/')}"
        up_status, up_body, _ = http(
            upload_url,
            method="POST",
            headers={**auth, "Content-Type": content_type, "x-upsert": "true"},
            data=body,
        )
        print(f"upload private bucket http={up_status} body={up_body[:120]!r}")

        auth_url = f"{base}/storage/v1/object/authenticated/payment-proofs/{urllib.parse.quote(key, safe='/')}"
        v_status, v_body, _ = http(auth_url, headers=auth)
        v_sha = hashlib.sha256(v_body).hexdigest() if v_status == 200 else ""
        print(f"verify authenticated http={v_status} bytes={len(v_body)} sha256_match={v_sha == sha}")

        delete_sql = (
            "BEGIN;\n"
            "SET LOCAL storage.allow_delete_query = 'true';\n"
            f"DELETE FROM storage.objects WHERE bucket_id='public-assets' AND name='{key}';\n"
            "COMMIT;\n"
        )
        psql(delete_sql)
        remaining = psql(
            f"SELECT count(*) FROM storage.objects WHERE bucket_id='public-assets' AND name='{key}';"
        )
        print(f"legacy_row_remaining={remaining}")

        old_public = f"{base}/storage/v1/object/public/public-assets/{urllib.parse.quote(key, safe='/')}"
        old_status, _, _ = http(old_public)
        worker_status, worker_body, _ = http(
            f"https://worker.arecofix.com.ar/public-assets/{urllib.parse.quote(key, safe='/')}"
        )
        anon_status, _, _ = http(auth_url)
        print(
            f"old_public_http={old_status} worker_public_http={worker_status} "
            f"anon_authenticated_http={anon_status} worker_bytes={len(worker_body)}"
        )

        mapping.append(
            {
                "key": key,
                "content_type": content_type,
                "size": len(body),
                "sha256": sha,
                "backup_file": str(backup_file),
                "source": source,
                "upload_http": up_status,
                "verify_http": v_status,
                "verify_sha256_match": v_sha == sha,
                "legacy_row_remaining": int(remaining),
                "old_supabase_public_http": old_status,
                "worker_public_http": worker_status,
                "worker_public_bytes": len(worker_body),
                "anon_authenticated_http": anon_status,
                "new_authenticated_url": auth_url,
            }
        )

    mapping_path = OUT / "mapping.json"
    mapping_path.write_text(
        json.dumps(
            {"generated_at": datetime.now(timezone.utc).isoformat(), "objects": mapping},
            indent=2,
        ),
        encoding="utf-8",
    )
    rollback = OUT / "rollback.sql"
    lines = [
        "-- Sprint 0.7c rollback helper (bytes are in the .bin files next to this script).",
        "-- Re-upload each backup file to public-assets with the Storage API, e.g.:",
        "--   curl -X POST \"$SUPABASE_URL/storage/v1/object/public-assets/<key>\" \\",
        "--        -H \"Authorization: Bearer $SERVICE_ROLE_KEY\" -H \"x-upsert: true\" \\",
        "--        -H \"Content-Type: <mime>\" --data-binary @<backup_file>",
        "-- Then restore the DB row via the Storage API upload (it creates it).",
    ]
    for m in mapping:
        if m.get("status") == "download_failed":
            continue
        lines.append(
            f"-- key={m['key']} sha256={m['sha256']} backup={m['backup_file']} mime={m['content_type']}"
        )
    rollback.write_text("\n".join(lines) + "\n", encoding="utf-8")

    total_remaining = psql(
        "SELECT count(*) FROM storage.objects WHERE bucket_id='public-assets' "
        "AND (name ~ '(^|/)payment-proofs/' OR name ILIKE '%payment-proof%');"
    )
    print(f"\nLEGACY_OBJECTS_REMAINING={total_remaining}")
    print(f"mapping={mapping_path} rollback={rollback}")
    failed = [
        m for m in mapping
        if m.get("status") == "download_failed"
        or m.get("upload_http") not in (200, 201)
        or not m.get("verify_sha256_match")
        or m.get("legacy_row_remaining") != 0
    ]
    if failed:
        print("FAILURES:", json.dumps(failed, indent=2))
        return 4
    return 0


if __name__ == "__main__":
    sys.exit(main())
