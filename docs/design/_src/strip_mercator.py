import re, sys, pathlib
sys.stdout.reconfigure(encoding="utf-8")
p = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\mercator.html")
raw = p.read_text(encoding="utf-8", errors="ignore")
t = re.sub(r"<script.*?</script>|<style.*?</style>", " ", raw, flags=re.S|re.I)
t = re.sub(r"<[^>]+>", "\n", t); t = re.sub(r"&nbsp;?", " ", t); t = re.sub(r"&amp;","&",t)
lines = [re.sub(r"\s+"," ",l).strip() for l in t.split("\n")]
lines = [l for l in lines if l]
txt = "\n".join(lines)
i = txt.find("Virtual Ocean, wireframe")
print(txt[i:i+6000])
