import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\egu_pres.pdf")
n=0
for i, p in enumerate(r.pages):
    try:
        imgs = p.images
    except Exception as e:
        print("ERR page", i+1, e); continue
    for j, im in enumerate(imgs):
        n += 1
        try:
            nom = f"northsea_slide{i+1:02d}_{j}.png"
            with open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\refs\%s" % nom, "wb") as f:
                f.write(im.data)
            print(nom, len(im.data))
        except Exception as e:
            print("skip", e)
print("total images:", n)
