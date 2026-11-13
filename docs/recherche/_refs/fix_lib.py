import sys
sys.stdout.reconfigure(encoding="utf-8")
def fix_line(line):
    if not any(c > '\x7f' for c in line): return line
    out=[]; buf=bytearray()
    def flush():
        if not buf: return
        b=bytes(buf); buf.clear()
        try: out.append(b.decode('utf-8'))
        except UnicodeDecodeError: out.append(b.decode('latin-1'))
    for ch in line:
        try: buf.extend(ch.encode('latin-1'))
        except UnicodeEncodeError:
            flush(); out.append(ch)
    flush()
    return ''.join(out)
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\lib.rs"
t = open(p, encoding='utf-8').read()
avant = t.count('\u00c3')
fixed = "\n".join(fix_line(l) for l in t.split("\n"))
# garantir un retour a la ligne final
if not fixed.endswith("\n"): fixed += "\n"
open(p, 'w', encoding='utf-8', newline='\n').write(fixed)
print(f"lib.rs : 'Ã' {avant} -> {fixed.count(chr(0xc3))}")
