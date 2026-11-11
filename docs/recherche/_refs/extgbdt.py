import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\gbdt_clash_2020.pdf")
out=[]
for i,p in enumerate(r.pages):
    try: t=p.extract_text() or ""
    except Exception: t=""
    out.append("\n\n===== PAGE %d =====\n"%(i+1)+t)
txt="".join(out)
open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\gbdt_clash_2020.txt","w",encoding="utf-8").write(txt)
print("pages",len(r.pages),"chars",len(txt))
