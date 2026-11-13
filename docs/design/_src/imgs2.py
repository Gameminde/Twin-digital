import re, sys, pathlib
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src")
for name in ["seascope.html","wavemaps_dt.html","seabim.html"]:
    raw = (base/name).read_text(encoding="utf-8", errors="ignore")
    imgs = re.findall(r'(?:src|srcset|data-src|data-bg)="([^"]*\.(?:png|jpg|jpeg|webp|avif)[^"]*)"', raw, flags=re.I)
    seen=[]
    for i in imgs:
        if any(x in i.lower() for x in ("logo","icon","favicon","avatar","flag")): continue
        if i not in seen: seen.append(i)
    print("=== ", name, len(seen))
    for i in seen[:8]: print("   ", i[:160])
