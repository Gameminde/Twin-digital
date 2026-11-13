import re, sys, pathlib, json
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src")
out = []
for name in ["edito_help_viewer.html","edito_help_v17.html","edito_help_start.html"]:
    raw = (base/name).read_text(encoding="utf-8", errors="ignore")
    imgs = re.findall(r'src="(https://downloads\.intercomcdn\.com/[^"]+)"', raw)
    for i in imgs:
        i = i.replace("&amp;","&")
        if "ad1fb160df66548d7253de23198f80d5" in i: continue  # logo
        if i not in [x["u"] for x in out]:
            out.append({"u": i, "src": name})
print(len(out))
json.dump(out, open(base/"edito_imgs.json","w"), indent=1)
for x in out[:12]: print(x["src"], "|", x["u"][:140])
