import sys
sys.stdout.reconfigure(encoding="utf-8")
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\lib.rs"
t = open(p, encoding='utf-8').read()
pairs = [
    ("â€”", "—"), ("â€“", "–"), ("â€œ", "\u201c"), ("â€\x9d", "\u201d"),
    ("â€™", "’"), ("âš ï¸\x8f", "⚠️"), ("âš ï¸", "⚠️"),
    ("âœ…", "✅"), ("Ã‰", "É"), ("Ã©", "é"), ("Ã¨", "è"), ("Ã ", "à"),
    ("Ã´", "ô"), ("Ã»,", "û"), ("Ã§", "ç"), ("Ã®", "î"), ("Â«", "«"), ("Â»", "»"),
    ("\u00a0", " "),
]
for a,b in pairs: t = t.replace(a,b)
open(p, 'w', encoding='utf-8', newline='\n').write(t)
resid = sum(t.count(c) for c in ["Ã","â€","Â","âš","âœ"])
print("residuel mojibake :", resid)
