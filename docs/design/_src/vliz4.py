import sys, re
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\vliz_419527.pdf")
full = "\n".join((p.extract_text() or "") for p in r.pages)
open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\vliz.txt","w",encoding="utf-8").write(full)
print("chars:", len(full))
for kw in ["GUI","colour","color","interactive","dashboard","uncertainty","slider","map","3D","figure","Figure 1","Figure 2"]:
    idx = full.find(kw)
    if idx >= 0:
        seg = re.sub(r"\s+"," ", full[max(0,idx-300):idx+500])
        print(f"--- [{kw}] ---"); print(seg[:800]); print()
