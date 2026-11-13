import sys, io
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
from pypdf import PdfReader
from PIL import Image
r = PdfReader(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\_src\egu_pres.pdf")
base = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\docs\design\refs"
n=0
for i, p in enumerate(r.pages):
    try: imgs = p.images
    except Exception: continue
    for j, im in enumerate(imgs):
        data = im.data
        # garder uniquement les images > 200 Ko (les captures, pas les logos)
        if len(data) < 200_000: continue
        try:
            img = Image.open(io.BytesIO(data))
            img = img.convert("RGB")
            nom = f"northsea_cap_{i+1:02d}.png"
            img.save(f"{base}\\{nom}", "PNG")
            print(nom, img.size, len(data))
            n+=1
        except Exception as e:
            print("skip", im.name if hasattr(im,'name') else '?', type(e).__name__)
print("captures:", n)
