import pymupdf
p = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Refraction Beni haoua.pdf"
d = pymupdf.open(p)
pg = d[13]
# localiser precisement le bloc de la formule
for b in pg.get_text("dict")["blocks"]:
    for l in b.get("lines", []):
        for s in l.get("spans", []):
            if "6,3786" in s["text"] or "0,3208" in s["text"]:
                print("SPAN:", repr(s["text"]), "bbox=", [round(x) for x in s["bbox"]])
                r = pymupdf.Rect(s["bbox"])
                pix = pg.get_pixmap(dpi=300, clip=r + (-20,-14,20,14))
                pix.save(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\_bh_form.png")
                print("  -> ecrit data/_bh_form.png", pix.width, "x", pix.height)
