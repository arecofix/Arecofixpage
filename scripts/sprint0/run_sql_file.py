#!/usr/bin/env python3
"""Run a local .sql file against supabase-db as supabase_admin over 127.0.0.1 (trust)."""
import pathlib
import subprocess
import sys

SSH_KEY = "ssh-key-2026-08-30.key"
SSH_TARGET = "ubuntu@ssh.arecofix.com.ar"
CONTAINER = "supabase-db"
PSQL = (
    f"docker exec -i {CONTAINER} psql -U supabase_admin -h 127.0.0.1 -d postgres "
    f"-v ON_ERROR_STOP=1 -X -f -"
)

path = pathlib.Path(sys.argv[1])
payload = path.read_bytes()
res = subprocess.run(
    ["ssh", "-i", SSH_KEY, SSH_TARGET, PSQL], input=payload, capture_output=True
)
sys.stdout.write(res.stdout.decode(errors="replace"))
sys.stderr.write(res.stderr.decode(errors="replace"))
sys.exit(res.returncode)
