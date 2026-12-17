#!/usr/bin/env python3
"""
Sprint 0.2 - fix migration syntax defects found in D1/D4/D5.

Defects fixed:
  1. Every closing `$function$` delimiter is missing its terminating semicolon,
     so psql never terminates the first CREATE FUNCTION and buffers to EOF
     (error reported at line 347 = EOF+1).
  2. Trailing comma before `)` in jsonb_build_object of mark_content_completed.
  3. Out-of-scope rewrites: the file also redefined private.get_exam_questions
     (no-op) and private.get_public_certificate_data WITHOUT the `status='valid'`
     filter that the live definition currently has (regression). Sprint 0.2 must
     only touch mark_content_completed + submit_exam; 0.6 owns the certificate RPC.

Idempotent: safe to re-run.
"""
import difflib
import hashlib
import pathlib
import re
import sys

PATH = pathlib.Path(
    r"supabase\migrations\20261216000200_sprint0_disable_auto_certificates.sql"
)
MARKER = "-- private.get_exam_questions(uuid)"

original = PATH.read_text(encoding="utf-8")
before_sha = hashlib.sha256(original.encode("utf-8")).hexdigest()
print(f"[before] bytes={len(original.encode('utf-8'))} sha256={before_sha}")

text = original

# --- 3) drop out-of-scope functions -----------------------------------------
if MARKER in text:
    text = text.split(MARKER, 1)[0].rstrip() + "\n"
    print(f"[step3] truncated at marker {MARKER!r}")

# --- 2) trailing comma before closing paren ---------------------------------
text, n_comma = re.subn(r",(\s*\n\s*)\)", r"\1)", text)
print(f"[step2] removed {n_comma} trailing comma(s) before ')'")

# --- 1) terminate closing $function$ delimiters ------------------------------
text, n_semis = re.subn(r"(?m)^\$function\$[ \t]*$", "$function$;", text)
print(f"[step1] added semicolon to {n_semis} closing $function$ delimiter(s)")

# normalise to exactly one trailing newline
text = text.rstrip("\n") + "\n"

# --- assertions -------------------------------------------------------------
errors = []

def check(cond: bool, msg: str) -> None:
    print(("  OK   " if cond else "  FAIL ") + msg)
    if not cond:
        errors.append(msg)

check("\r" not in text, "no CR characters (LF-only preserved)")
check(text.count("CREATE OR REPLACE FUNCTION") == 2,
      f"exactly 2 CREATE OR REPLACE FUNCTION (got {text.count('CREATE OR REPLACE FUNCTION')})")
check(text.count("AS $function$") == 2,
      f"exactly 2 opening delimiters 'AS $function$' (got {text.count('AS $function$')})")
check(text.count("$function$;") == 2,
      f"exactly 2 terminated delimiters '$function$;' (got {text.count('$function$;')})")
check(re.search(r",\s*\)", text) is None, "no remaining ', )' pattern")
check("get_public_certificate_data" not in text, "out-of-scope get_public_certificate_data removed")
check("get_exam_questions" not in text, "out-of-scope get_exam_questions removed")
check("INSERT INTO public.course_certificates" not in text,
      "no INSERT INTO public.course_certificates anywhere in file")
check("user_email_required" in text, "email validation present")
check("ON CONFLICT (email, content_id)" in text, "upsert on (email, content_id) present")
check(text.count("SECURITY DEFINER") == 2, "both functions keep SECURITY DEFINER")
check(text.count("SET search_path TO 'public', 'private', 'pg_temp'") == 2,
      "both functions keep hardened search_path")

# submit_exam must not call mark_content_completed from its body
submit_body = text.split("CREATE OR REPLACE FUNCTION private.submit_exam", 1)[1]
check("private.mark_content_completed(" not in submit_body,
      "submit_exam body does not call private.mark_content_completed()")

if errors:
    print(f"\nABORT: {len(errors)} assertion(s) failed; file NOT written.")
    sys.exit(1)

PATH.write_text(text, encoding="utf-8", newline="\n")

after = PATH.read_text(encoding="utf-8")
print(f"[after]  bytes={len(after.encode('utf-8'))} "
      f"sha256={hashlib.sha256(after.encode('utf-8')).hexdigest()} "
      f"lines={len(after.splitlines())}")

print("\n=== DIFF ===")
for line in difflib.unified_diff(
    original.splitlines(keepends=True),
    after.splitlines(keepends=True),
    fromfile="before",
    tofile="after",
    n=2,
):
    print(line, end="")
