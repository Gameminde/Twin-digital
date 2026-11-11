import re, sys
sys.stdout.reconfigure(encoding="utf-8")
for f in ["saha2024.html","proarmour.html","jumelet2024.html"]:
    raw = open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\%s" % f, encoding="utf-8", errors="ignore").read()
    txt = re.sub(r"<script.*?</script>|<style.*?</style>", " ", raw, flags=re.S|re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = re.sub(r"&nbsp;?", " ", txt); txt = re.sub(r"&amp;", "&", txt)
    txt = re.sub(r"\s+", " ", txt)
    print("=====", f, len(txt))
    print(txt[:2600])
    print()
