import re, sys, pathlib
sys.stdout.reconfigure(encoding="utf-8")
p = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\trondheim_pmc")
raw = p.read_text(encoding="utf-8", errors="ignore")
m = re.search(r"<title>(.*?)</title>", raw, flags=re.S)
print("TITRE:", re.sub(r"\s+"," ",m.group(1))[:200] if m else "?")
print("contient 'Trondheim':", "Trondheim" in raw)
print("contient 'Fjord':", "Fjord" in raw)
print("contient 'digital twin':", "digital twin" in raw.lower())
