#!/usr/bin/env bash
set -u
F=/home/ubuntu/arecofix/dist/arecofix/server/server.mjs
python3 - "$F" <<'PY'
import sys, re
data = open(sys.argv[1], 'r', encoding='utf-8', errors='replace').read()
for m in re.finditer(r'inline; filename', data):
    s = max(0, m.start()-1400)
    e = min(len(data), m.end()+500)
    print('=== snippet around offset', m.start(), '===')
    print(data[s:e])
    print('=== end ===')
PY
