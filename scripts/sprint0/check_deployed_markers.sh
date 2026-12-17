#!/usr/bin/env bash
set -u
F=/home/ubuntu/arecofix/dist/arecofix/server/server.mjs
echo "webhook_secret_not_configured: $(grep -c webhook_secret_not_configured "$F")"
echo "certificate_not_found:         $(grep -c certificate_not_found "$F")"
echo "hardcoded_secret_in_bundle:    $(grep -c arecofix_academy_wh_secret_2026 "$F")"
echo "old certificate_id usage:      $(grep -c 'certificateId:o.certificate_id' "$F")"
stat -c 'bundle mtime: %y' "$F"
cd /home/ubuntu/arecofix && git rev-parse --short HEAD 2>/dev/null || echo "(not a git repo on VPS)"
