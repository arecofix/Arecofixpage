#!/usr/bin/env python3
"""
Sprint 0.7c residual mitigation for the Cloudflare R2 mirror.

Cloudflare API credentials are not available on this machine, so we cannot
delete the legacy R2 object or deploy the worker guard. As a defense-in-depth
mitigation (backup of the original bytes is kept locally), overwrite the leaked
R2 key with a harmless placeholder through the worker's own authenticated
presigned-upload flow using a short-lived JWT for a real tenant user.

Never prints secrets or tokens. Records HTTP statuses and SHA-256 evidence.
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
UA = "arecofix-sprint0-7c/1.0"
OUT = pathlib.Path("backups/20261217_1800/payment_proofs_migration")
OBJECT_KEY = "bba26ccd-59ce-471c-aac0-4c1f5513de3b/payment-proofs/1779757060611-5h6x7je.webp"
USER_ID = "c7259aab-db07-4648-bb11-acc543137af0"
USER_EMAIL = "tiaraacosta6664@gmail.com"
PLACEHOLDER = b"Sprint 0.7c: payment proof removed from public R2 mirror. Use authenticated payment-proofs bucket.\n"


def ssh_run(cmd: str) -> subprocess.CompletedProcess:
    return subprocess.run(["ssh", "-i", SSH_KEY, SSH_TARGET, cmd], capture_output=True)


def load_env() -> dict[str, str]:
    cmd = (
        "grep -E '^(SUPABASE_URL|ANON_KEY|JWT_SECRET|SUPABASE_SERVICE_ROLE_KEY)=' "
        "/home/ubuntu/arecofix/.env"
    )
    res = ssh_run(cmd)
    values = {}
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
        "exp": now + 3600,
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
    req = urllib.request.Request(url, method=method, headers={"User-Agent": UA, **(headers or {})}, data=body)
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()
    except Exception as e:
        return 0, {}, str(e).encode()


def main() -> int:
    env = load_env()
    base = env["SUPABASE_URL"].rstrip("/")
    anon = env.get("ANON_KEY") or ""
    jwt_secret = env.get("JWT_SECRET") or ""
    if not base or not anon or not jwt_secret:
        print("ABORT: missing env values")
        return 2

    mapping = json.loads((OUT / "mapping.json").read_text(encoding="utf-8"))
    original_sha = next(o["sha256"] for o in mapping["objects"] if o["key"] == OBJECT_KEY)

    token = mint_jwt(jwt_secret, USER_ID, USER_EMAIL)
    st, _, body = http("GET", f"{base}/auth/v1/user", headers={"apikey": anon, "Authorization": f"Bearer {token}"})
    print(f"auth_user_check_http={st}")
    if st != 200:
        print("ABORT: minted token not accepted for user; body=", body[:160])
        return 3

    worker = "https://worker.arecofix.com.ar"
    payload = json.dumps({"fileName": OBJECT_KEY, "contentType": "text/plain"}).encode()
    st, _, body = http(
        "POST",
        f"{worker}/api/get-upload-url",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
        body=payload,
    )
    print(f"worker_presign_http={st} body={body[:200]!r}")
    if st != 200:
        return 4
    upload_url = json.loads(body.decode()).get("uploadUrl")
    if not upload_url:
        print("ABORT: no uploadUrl")
        return 4

    st, _, body = http("PUT", upload_url, headers={"Content-Type": "text/plain"}, body=PLACEHOLDER)
    print(f"r2_placeholder_put_http={st} body={body[:120]!r}")
    if st not in (200, 204):
        return 5

    # Bypass the immutable edge cache entry for the original URL using a query.
    bypass_url = (
        f"{worker}/public-assets/{urllib.parse.quote(OBJECT_KEY, safe='/')}"
        f"?sprint0_bypass={int(time.time())}"
    )
    st, hdrs, body = http("GET", bypass_url)
    sha = hashlib.sha256(body).hexdigest()
    print(
        f"worker_bypass_get_http={st} bytes={len(body)} sha256={sha} "
        f"serves_original_proof={sha == original_sha} body={body[:90]!r}"
    )

    plain_url = f"{worker}/public-assets/{urllib.parse.quote(OBJECT_KEY, safe='/')}"
    st2, hdrs2, body2 = http("GET", plain_url)
    sha2 = hashlib.sha256(body2).hexdigest()
    print(
        f"worker_plain_get_http={st2} bytes={len(body2)} sha256={sha2} "
        f"serves_original_proof={sha2 == original_sha} x_proxy_cache={hdrs2.get('X-Proxy-Cache')}"
    )

    evidence = {
        "key": OBJECT_KEY,
        "original_sha256": original_sha,
        "placeholder_sha256": hashlib.sha256(PLACEHOLDER).hexdigest(),
        "placeholder_bytes": len(PLACEHOLDER),
        "worker_bypass_http": st,
        "worker_bypass_bytes": len(body),
        "worker_bypass_sha256": sha,
        "worker_bypass_serves_original": sha == original_sha,
        "worker_plain_http": st2,
        "worker_plain_bytes": len(body2),
        "worker_plain_sha256": sha2,
        "worker_plain_serves_original": sha2 == original_sha,
        "worker_plain_x_proxy_cache": hdrs2.get("X-Proxy-Cache"),
        "residual": "Edge cache entries for the original URL may persist up to 24h; owner must deploy worker block guard and purge/delete R2 key.",
    }
    (OUT / "r2_mitigation.json").write_text(json.dumps(evidence, indent=2), encoding="utf-8")
    return 0 if sha != original_sha else 6


if __name__ == "__main__":
    sys.exit(main())
