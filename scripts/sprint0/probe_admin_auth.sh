#!/usr/bin/env bash
# Diagnostic only: never prints secret values.
set -u

echo "=== pg_hba.conf location(s) ==="
docker exec supabase-db bash -c "find / -name 'pg_hba.conf' -not -path '*/pg_wal/*' 2>/dev/null | head -5"

echo
echo "=== pg_hba.conf effective rules ==="
docker exec supabase-db bash -c "F=\$(find / -name 'pg_hba.conf' -not -path '*/pg_wal/*' 2>/dev/null | head -1); echo \"file: \$F\"; grep -vE '^[[:space:]]*(#|\$)' \"\$F\""

echo
echo "=== supabase-db container ENV var NAMES (values masked) ==="
docker inspect supabase-db --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -E 's/=.*/=<masked>/' | sort

echo
echo "=== env files present on VPS (names only) ==="
for f in /home/ubuntu/arecofix/.env /home/ubuntu/supabase/docker/.env /home/ubuntu/supabase/.env /home/ubuntu/.env; do
  if [ -f "$f" ]; then
    echo "--- $f"
    sed -E 's/=.*/=<masked>/' "$f" | grep -iE 'postgres|admin|password|secret' || true
  fi
done

echo
echo "=== docker compose files referencing supabase-db (paths only) ==="
ls -1 /home/ubuntu/supabase*/docker-compose*.yml /home/ubuntu/arecofix/docker-compose*.yml 2>/dev/null || echo "(none in expected paths)"
