import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\egu_pres.pdf")
print("pages:", len(r.pages))
for i, p in enumerate(r.pages):
    t = p.extract_text() or ""
    print(f"--- slide {i+1} ---")
    print(t[:700])
