import sys, codecs
sys.stdout.reconfigure(encoding="utf-8")
# Reparation robuste : on re-encode les caracteres non-ASCII en cp1252/latin1
# quand ils forment un mojibake UTF-8 reconnaissable, ligne par ligne via ftfy-like.
def fix_line(line: str) -> str:
    if not any(c > '\x7f' for c in line):
        return line
    out = []
    buf = bytearray()
    def flush():
        if not buf: return
        b = bytes(buf); buf.clear()
        try:
            out.append(b.decode('utf-8'))
        except UnicodeDecodeError:
            out.append(b.decode('latin-1'))
    for ch in line:
        try:
            buf.extend(ch.encode('latin-1', errors='strict'))
        except UnicodeEncodeError:
            # caractere deja correct (ex: vrai é)
            flush()
            out.append(ch)
    flush()
    return ''.join(out)

for path in [r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\residu.rs",
             r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\tests\garde_fous_residu.rs"]:
    txt = open(path, encoding='utf-8').read()
    before = txt.count('\u00c3')
    fixed = "\n".join(fix_line(l) for l in txt.split("\n"))
    after = fixed.count('\u00c3')
    open(path, 'w', encoding='utf-8', newline='\n').write(fixed)
    print(f"{path.split(chr(92))[-1]}: 'Ã' {before} -> {after}  |  'é' present: {'é' in fixed}")
