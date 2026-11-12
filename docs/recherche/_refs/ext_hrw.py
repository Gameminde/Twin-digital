import sys, re
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\hrw_meta.php.pdf")
out=[]
for i,p in enumerate(r.pages):
    try: t=p.extract_text() or ""
    except Exception: t=""
    out.append(t)
txt="\n".join(out)
open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\recherche\_refs\hrw_meta.txt","w",encoding="utf-8").write(txt)
print("pages", len(r.pages), "chars", len(txt))
for kw in ["range of applicability","extrapolat","meta-model","RMSE","overfit","confidence interval","outside"]:
    idxs=[m.start() for m in re.finditer(kw, txt, flags=re.I)][:3]
    for i in idxs:
        seg = re.sub(r"\s+"," ", txt[max(0,i-320):i+420])
        print("--", kw, "::", seg[:700])
        print()
