import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\vliz_419527.pdf")
print("pages:", len(r.pages))
for i in range(min(3, len(r.pages))):
    t = (r.pages[i].extract_text() or "")
    print(f"--- p{i+1} ---")
    print(t[:900].replace("\n"," "))
