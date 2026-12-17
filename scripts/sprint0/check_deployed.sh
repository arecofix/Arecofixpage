#!/usr/bin/env bash
# Inspect the currently deployed SSR bundle for old vs new PDF endpoint code.
set -u
DIST=/home/ubuntu/arecofix/dist/arecofix/server

echo "=== locate chunk containing the PDF endpoint ==="
F=$(grep -rl "certificado-.*\.pdf\|inline; filename" "$DIST" 2>/dev/null | head -3)
echo "files: $F"

echo "=== markers across server dir ==="
for m in "certData.certificate_id" "certData.course_title" "certData.instructor_name" "certData.course_name" "certData.id" "disabled_during_security_remediation"; do
  hits=$(grep -rl "$m" "$DIST" 2>/dev/null | wc -l)
  echo "  $m -> $hits files"
done

echo "=== extract nearby snippet from the endpoint chunk ==="
F1=$(grep -rl "certificado-" "$DIST" 2>/dev/null | head -1)
if [ -n "$F1" ]; then
  echo "chunk: $F1"
  grep -o "certData[^)]\{0,160\}" "$F1" | head -5
fi

echo "=== bundle mtime ==="
stat -c '%y %s %n' /home/ubuntu/arecofix/dist/arecofix/server/server.mjs
