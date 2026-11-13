import sys, re
sys.stdout.reconfigure(encoding="utf-8")
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\lib.rs"
t = open(p, encoding='utf-8').read()
# tout ce qui reste de "âš ï¸\x8f" ou variantes -> ⚠️
t = re.sub(r'âš\s*ï¸\s*\x8f?', '\u26a0\ufe0f', t)
t = t.replace('âš', '\u26a0\ufe0f').replace('ï¸', '')
open(p, 'w', encoding='utf-8', newline='\n').write(t)
resid = sum(t.count(c) for c in ["Ã","â€","Â","âš","ï¸"])
print("residuel :", resid)
