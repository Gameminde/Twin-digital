import json, sys, subprocess, pathlib
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard")
imgs = json.load(open(base/"docs/design/_src/edito_imgs.json"))
sel = imgs[:10]
for k, x in enumerate(sel):
    nom = f"edito_viewer_{k+1:02d}.png"
    out = base/"docs/design/refs"/nom
    r = subprocess.run(["curl.exe","-k","-s","-L","--max-time","60","-A",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
        "-o", str(out), x["u"]], capture_output=True)
    sz = out.stat().st_size if out.exists() else 0
    print(nom, sz)
