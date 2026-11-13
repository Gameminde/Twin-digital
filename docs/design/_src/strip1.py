import re, sys, pathlib
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src")
for name in ["iliad_wp6.html","cmcc_dt3.html","mercator.html"]:
    p = base/name
    if not p.exists(): continue
    raw = p.read_text(encoding="utf-8", errors="ignore")
    t = re.sub(r"<script.*?</script>|<style.*?</style>", " ", raw, flags=re.S|re.I)
    t = re.sub(r"<[^>]+>", " ", t); t = re.sub(r"&nbsp;?", " ", t)
    t = re.sub(r"&amp;","&",t); t = re.sub(r"&#\d+;"," ",t); t = re.sub(r"\s+"," ", t).strip()
    print("="*20, name, f"({len(t)} car.)")
    print(t[:2200])
    print()
