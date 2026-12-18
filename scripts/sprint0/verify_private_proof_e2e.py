#!/usr/bin/env python3
"""
Sprint 0.7c - E2E HTTP verification of the private payment-proof flow.

Uses short-lived user JWTs minted from the VPS .env (never printed) to:
  1. upload a real PNG to the private `payment-proofs` bucket as tenant B user;
  2. verify the storage.objects metadata row (owner + tenant-prefixed path);
  3. GET the object with the owner JWT (200) and tenant B admin JWT (200);
  4. deny anonymous, public-bucket and cross-tenant admin access;
  5. DELETE the object as owner (cleanup) and verify stock count restored.

Writes JSON evidence next to existing backups. Never prints secrets/tokens.
"""
import base64
import hashlib
import hmac
import json
import pathlib
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
UA = "arecofix-t5-e2e/1.0 (curl-compatible)"
OUT = pathlib.Path("backups/20261217_1800/private_proof_e2e.json")

TENANT_B = "bba26ccd-59ce-471c-aac0-4c1f5513de3b"
TENANT_B_USER = ("c7259aab-db07-4648-bb11-acc543137af0", "tiaraacosta6664@gmail.com")
TENANT_B_ADMIN = ("147d8218-5720-4f4b-8b03-363a70ade514", "zaora@arecofix.com.ar")
TENANT_A_ADMIN = ("3d027aa6-d59a-4b04-aa38-38c8d263c877", "zaona@arecofix.com.ar")

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk"
    "+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


def ssh_run(cmd: str) -> subprocess.CompletedProcess:
    return subprocess.run(["ssh", "-i", SSH_KEY, SSH_TARGET, cmd], capture_output=True)


def load_env() -> dict[str, str]:
    cmd = "grep -E '^(SUPABASE_URL|ANON_KEY|JWT_SECRET)=' /home/ubuntu/arecofix/.env"
    res = ssh_run(cmd)
    values: dict[str, str] = {}
    for line in res.stdout.decode(errors="replace").splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def mint_jwt(secret: str, sub: str, email: str) -> str:
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "aud": "authenticated",
        "exp": now + 1800,
        "iat": now,
        "sub": sub,
        "email": email,
        "phone": "",
        "app_metadata": {"provider": "email", "providers": ["email"]},
        "user_metadata": {},
        "role": "authenticated",
        "aal": "aal1",
        "is_anonymous": False,
    }
    signing_input = b64url(json.dumps(header, separators=(",", ":")).encode()) + "." + b64url(
        json.dumps(payload, separators=(",", ":")).encode()
    )
    sig = hmac.new(secret.encode(), signing_input.encode(), hashlib.sha256).digest()
    return signing_input + "." + b64url(sig)


def http(method: str, url: str, headers=None, body: bytes | None = None):
    req = urllib.request.Request(
        url, method=method, headers={"User-Agent": UA, **(headers or {})}, data=body
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()
    except Exception as e:
        return 0, {}, str(e).encode()


def sql_json(payload: bytes, key: str):
    psql = (
        "docker exec -i supabase-db psql -U supabase_admin -h 127.0.0.1 -d postgres "
        "-v ON_ERROR_STOP=1 -X -q -t -A -f -"
    )
    res = subprocess.run(
        ["ssh", "-i", SSH_KEY, SSH_TARGET, psql], input=payload, capture_output=True
    )
    out = res.stdout.decode(errors="replace")
    if res.returncode != 0:
        raise RuntimeError(f"psql rc={res.returncode} err={res.stderr.decode(errors='replace')[:400]}")
    for line in reversed(out.splitlines()):
        s = line.strip()
        if s.startswith("{") and s.endswith("}"):
            try:
                d = json.loads(s)
            except json.JSONDecodeError:
                continue
            if key in d:
                return d
    raise RuntimeError(f"no JSON {key} in output: {out[-500:]}")


def main() -> int:
    env = load_env()
    base = env.get("SUPABASE_URL", "").rstrip("/")
    anon = env.get("ANON_KEY", "")
    jwt_secret = env.get("JWT_SECRET", "")
    if not base or not anon or not jwt_secret:
        print("ABORT: missing env values")
        return 2

    tokens = {
        "owner": mint_jwt(jwt_secret, *TENANT_B_USER),
        "admin_b": mint_jwt(jwt_secret, *TENANT_B_ADMIN),
        "admin_a": mint_jwt(jwt_secret, *TENANT_A_ADMIN),
    }
    auth_checks = {}
    for label, token in tokens.items():
        st, _, body = http(
            "GET", f"{base}/auth/v1/user",
            headers={"apikey": anon, "Authorization": f"Bearer {token}"},
        )
        auth_checks[label] = st
        if st != 200:
            print(f"ABORT: minted token rejected for {label} http={st} body={body[:120]!r}")
            return 3

    pre = sql_json(
        b"SELECT json_build_object('objects', (SELECT count(*) FROM storage.objects),"
        b"'payment_proofs_bucket', (SELECT count(*) FROM storage.objects WHERE bucket_id='payment-proofs'))::text;\n",
        "objects",
    )

    stamp = int(time.time())
    path = f"{TENANT_B}/payment-proofs/e2e-{stamp}.png"
    qpath = "/".join(urllib.parse.quote(part, safe="") for part in path.split("/"))
    checks: list[dict] = []

    def record(name: str, ok: bool, detail: str) -> None:
        checks.append({"name": name, "ok": bool(ok), "detail": detail})

    # 1. Authenticated upload as tenant B user (real storage service).
    st, _, body = http(
        "POST", f"{base}/storage/v1/object/payment-proofs/{qpath}",
        headers={
            "apikey": anon,
            "Authorization": f"Bearer {tokens['owner']}",
            "Content-Type": "image/png",
            "x-upsert": "false",
        },
        body=PNG,
    )
    record("owner_upload_png_http_200", st == 200, f"http={st} body={body[:120]!r}")

    # 2. DB metadata row exists with owner = tenant B user.
    meta = sql_json(
        (
            "SELECT json_build_object('found', count(*), 'bucket_id', min(bucket_id), "
            "'name', min(name), 'owner', min(owner::text))::text "
            "FROM storage.objects WHERE bucket_id='payment-proofs' AND name="
            f"'{path}';\n"
        ).encode(),
        "found",
    )
    meta_ok = (
        meta.get("found") == 1
        and meta.get("bucket_id") == "payment-proofs"
        and meta.get("name") == path
        and meta.get("owner") == TENANT_B_USER[0]
    )
    record("db_storage_metadata_row", meta_ok, f"found={meta.get('found')} owner={meta.get('owner')} name={meta.get('name')}")

    # 3. Owner GET authenticated endpoint -> 200 exact bytes.
    auth_url = f"{base}/storage/v1/object/authenticated/payment-proofs/{qpath}"
    st, _, body = http(
        "GET", auth_url,
        headers={"apikey": anon, "Authorization": f"Bearer {tokens['owner']}"},
    )
    record(
        "owner_get_authenticated_http_200_exact_bytes",
        st == 200 and hashlib.sha256(body).hexdigest() == hashlib.sha256(PNG).hexdigest(),
        f"http={st} bytes={len(body)} sha256={hashlib.sha256(body).hexdigest()}",
    )

    # 4. Tenant B admin GET authenticated endpoint -> 200.
    st, _, body = http(
        "GET", auth_url,
        headers={"apikey": anon, "Authorization": f"Bearer {tokens['admin_b']}"},
    )
    record(
        "tenantB_admin_get_authenticated_http_200",
        st == 200 and hashlib.sha256(body).hexdigest() == hashlib.sha256(PNG).hexdigest(),
        f"http={st} bytes={len(body)}",
    )

    # 5. Anonymous GET -> denied.
    st, _, body = http("GET", auth_url, headers={"apikey": anon})
    record("anon_get_authenticated_denied", st != 200, f"http={st} body={body[:80]!r}")

    # 6. Public endpoint on private bucket -> 400.
    public_url = f"{base}/storage/v1/object/public/payment-proofs/{qpath}"
    st, _, body = http("GET", public_url, headers={"apikey": anon})
    record("public_bucket_url_not_200", st != 200, f"http={st} body={body[:80]!r}")

    # 7. Cross-tenant admin GET -> denied.
    st, _, body = http(
        "GET", auth_url,
        headers={"apikey": anon, "Authorization": f"Bearer {tokens['admin_a']}"},
    )
    record("tenantA_admin_cross_tenant_get_denied", st != 200, f"http={st} body={body[:80]!r}")

    # 8. Cross-tenant admin DELETE -> denied, object remains.
    st, _, body = http(
        "DELETE", f"{base}/storage/v1/object/payment-proofs/{qpath}",
        headers={"apikey": anon, "Authorization": f"Bearer {tokens['admin_a']}"},
    )
    still = sql_json(
        (
            "SELECT json_build_object('found', count(*))::text FROM storage.objects "
            f"WHERE bucket_id='payment-proofs' AND name='{path}';\n"
        ).encode(),
        "found",
    )
    record(
        "tenantA_admin_cross_tenant_delete_denied",
        st != 200 and still.get("found") == 1,
        f"http={st} found_after={still.get('found')} body={body[:80]!r}",
    )

    # 9. Owner DELETE -> 200, row gone, count restored.
    st, _, body = http(
        "DELETE", f"{base}/storage/v1/object/payment-proofs/{qpath}",
        headers={"apikey": anon, "Authorization": f"Bearer {tokens['owner']}"},
    )
    post = sql_json(
        b"SELECT json_build_object('objects', (SELECT count(*) FROM storage.objects),"
        b"'payment_proofs_bucket', (SELECT count(*) FROM storage.objects WHERE bucket_id='payment-proofs'),"
        b"'row_found', (SELECT count(*) FROM storage.objects WHERE bucket_id='payment-proofs' AND name="
        + ("'" + path.replace("'", "''") + "'").encode()
        + b"))::text;\n",
        "objects",
    )
    record(
        "owner_delete_cleanup_http_200_count_restored",
        st == 200 and post.get("row_found") == 0 and post.get("objects") == pre.get("objects"),
        f"http={st} body={body[:80]!r} pre_objects={pre.get('objects')} post_objects={post.get('objects')} row_found={post.get('row_found')}",
    )

    passed = sum(1 for c in checks if c["ok"])
    failed = len(checks) - passed
    evidence = {
        "auth_checks_http": auth_checks,
        "pre_counts": pre,
        "post_counts": post,
        "uploaded_path": path,
        "png_sha256": hashlib.sha256(PNG).hexdigest(),
        "checks": checks,
        "total": len(checks),
        "passed": passed,
        "failed": failed,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(evidence, indent=2), encoding="utf-8")
    for c in checks:
        print(f"{'PASS' if c['ok'] else 'FAIL'}  {c['name']}  [{c['detail']}]")
    print(f"PRIVATE_PROOF_E2E TOTAL={len(checks)} PASS={passed} FAIL={failed}")
    return 0 if failed == 0 else 4


if __name__ == "__main__":
    sys.exit(main())
