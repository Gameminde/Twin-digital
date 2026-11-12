import sys, re
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\hrw_meta.php.pdf")
txt = "\n".join((p.extract_text() or "") for p in r.pages)
# find the RMSE results table area
for m in re.finditer(r"Table 1", txt):
    seg = re.sub(r"\s+"," ", txt[m.start(): m.start()+1400])
    print(">>>", seg)
    print()
