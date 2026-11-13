import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\vliz_419527.pdf")
print("pages:", len(r.pages))
t0 = (r.pages[0].extract_text() or "")
print("PAGE 1:", t0[:1200].replace("\n"," "))
