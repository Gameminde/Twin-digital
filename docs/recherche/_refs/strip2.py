import re, sys
sys.stdout.reconfigure(encoding="utf-8")
raw = open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\scarav_portal.html", encoding="utf-8", errors="ignore").read()
t = re.sub(r"<script.*?</script>|<style.*?</style>", " ", raw, flags=re.S|re.I)
t = re.sub(r"<[^>]+>", " ", t); t = re.sub(r"&nbsp;?", " ", t); t = re.sub(r"\s+", " ", t)
i = t.find("Abstract")
print(t[i:i+3000] if i>=0 else t[:3000])
