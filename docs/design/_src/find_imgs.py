import re, sys, pathlib, json
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src")
out = {}
for name in ["mercator.html","iliad_wp6.html","cmcc_dt3.html","edito_help_viewer.html","edito_help_v17.html","edito_help_start.html","trondheim_pmc"]:
    p = base/name
    if not p.exists(): continue
    raw = p.read_text(encoding="utf-8", errors="ignore")
    imgs = re.findall(r'(?:src|srcset|content|data-src|href)="([^"]*\.(?:png|jpg|jpeg|webp|gif|svg)[^"]*)"', raw, flags=re.I)
    imgs = [i for i in imgs if not any(x in i.lower() for x in ("icon","logo","favicon","avatar","sprite","pixel","1x1"))]
    # dedupe
    seen=[]; 
    for i in imgs:
        if i not in seen: seen.append(i)
    out[name]=seen[:14]
    print("="*10, name, f"({len(seen)} images)")
    for i in seen[:14]: print("   ", i[:150])
json.dump(out, open(base/"imgs.json","w"), indent=1)
