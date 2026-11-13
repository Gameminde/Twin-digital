import sys, glob
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
f = glob.glob(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\vliz*")[0]
r = PdfReader(f)
print("fichier:", f)
print("pages:", len(r.pages))
t = (r.pages[0].extract_text() or "")
print("PAGE 1:", t[:1000].replace("\n"," "))
print()
t2 = (r.pages[1].extract_text() or "") if len(r.pages)>1 else ""
print("PAGE 2:", t2[:800].replace("\n"," "))
