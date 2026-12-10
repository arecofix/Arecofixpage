# fix.py — v3
# Revierte mojibake UTF-8 -> CP1252, incluyendo los 5 bytes C1 no asignados.
# Uso:
#   python fix.py src/app/core/i18n/translations.data.ts          (dry-run)
#   python fix.py src/app/core/i18n/translations.data.ts --apply  (aplica)

import sys

CP1252_REVERSE = {}
for b in range(0x80):
    CP1252_REVERSE[chr(b)] = b
for b in range(0xA0, 0x100):
    CP1252_REVERSE[chr(b)] = b
CP1252_REVERSE.update({
    '\u20AC': 0x80, '\u201A': 0x82, '\u0192': 0x83, '\u201E': 0x84,
    '\u2026': 0x85, '\u2020': 0x86, '\u2021': 0x87, '\u02C6': 0x88,
    '\u2030': 0x89, '\u0160': 0x8A, '\u2039': 0x8B, '\u0152': 0x8C,
    '\u017D': 0x8E, '\u2018': 0x91, '\u2019': 0x92, '\u201C': 0x93,
    '\u201D': 0x94, '\u2022': 0x95, '\u2013': 0x96, '\u2014': 0x97,
    '\u02DC': 0x98, '\u2122': 0x99, '\u0161': 0x9A, '\u203A': 0x9B,
    '\u0153': 0x9C, '\u017E': 0x9E, '\u0178': 0x9F,
    # CLAVE: bytes C1 no asignados en CP1252.
    # Muchos archivos "guardados como CP1252" en realidad usan Latin-1 para estos.
    '\u0081': 0x81, '\u008D': 0x8D, '\u008F': 0x8F,
    '\u0090': 0x90, '\u009D': 0x9D,
})

def fix(path, apply_changes=False):
    # Detectar BOM original
    with open(path, 'rb') as f:
        raw = f.read()
    had_bom = raw.startswith(b'\xef\xbb\xbf')

    # Leer como UTF-8 (sin BOM, lo reconstruimos abajo si hace falta)
    with open(path, 'r', encoding='utf-8-sig') as f:
        content = f.read()

    out = bytearray()
    if had_bom:
        out.extend(b'\xef\xbb\xbf')

    unknown = []
    for i, ch in enumerate(content):
        if ch in CP1252_REVERSE:
            out.append(CP1252_REVERSE[ch])
        else:
            unknown.append((i, ch))
            try:
                out.extend(ch.encode('utf-8'))
            except UnicodeEncodeError:
                out.extend(b'?')

    if unknown:
        print(f"ADVERTENCIA: {len(unknown)} caracteres no reconocidos (se dejan como estan):")
        for i, u in unknown[:10]:
            start = max(0, i - 25)
            end = min(len(content), i + 25)
            ctx = content[start:end].replace('\n', '\\n')
            print(f"  pos {i}: U+{ord(u):04X} {u!r}  contexto: ...{ctx}...")
    else:
        print("Todos los caracteres mapeados correctamente.")

    # Validar que el resultado sea UTF-8 valido
    try:
        fixed_text = bytes(out).decode('utf-8-sig')
        print("\nValidacion UTF-8: OK")
        print("\nPreviews:")
        found = 0
        for line in fixed_text.split('\n'):
            if any(k in line for k in ('Gestion', 'Gestión', 'Celulares', 'Items', 'Ítems', 'Agregar')):
                print(f"  {line.strip()[:120]}")
                found += 1
                if found >= 4:
                    break
    except UnicodeDecodeError as e:
        print(f"\nERROR: el resultado no es UTF-8 valido: {e}")
        bad_start = max(0, e.start - 5)
        print(f"Bytes problematicos (hex): {bytes(out)[bad_start:e.end+5].hex()}")
        return

    if not apply_changes:
        new_path = path + '.fixed'
        with open(new_path, 'wb') as f:
            f.write(bytes(out))
        print(f"\n[DRY-RUN] escrito en: {new_path}")
        print(f"Revisalo:  git diff --no-index {path} {new_path}")
        print(f"Aplicar:   Move-Item -Force {new_path} {path}")
    else:
        with open(path, 'wb') as f:
            f.write(bytes(out))
        print(f"\nOK: {path} corregido y sobrescrito.")

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Uso: python fix.py <archivo> [--apply]")
        sys.exit(1)
    apply_changes = '--apply' in sys.argv
    fix(sys.argv[1], apply_changes=apply_changes)