import re, sys, pathlib
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src")
for name in ["a2d_rochelle.html","wavemaps_dt.html","seascope.html"]:
    p = base/name
    raw = p.read_text(encoding="utf-8", errors="ignore")
    t = re.sub(r"<script.*?</script>|<style.*?</style>"," ",raw,flags=re.S|re.I)
    t = re.sub(r"<[^>]+>","\n",t); t = re.sub(r"&nbsp;?"," ",t); t = re.sub(r"&amp;","&",t)
    t = re.sub(r"&#\d+;"," ",t)
    L=[re.sub(r"\s+"," ",x).strip() for x in t.split("\n")]; L=[x for x in L if len(x)>40]
    print("="*15, name, f"({len(L)} lignes utiles)")
    for x in L[:16]: print("  ", x[:230])
    print()
