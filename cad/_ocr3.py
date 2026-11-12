import pymupdf
p = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Refraction Beni haoua.pdf"
d = pymupdf.open(p)
pg = d[13]
r = pymupdf.Rect(380, 358, 600, 400)
pix = pg.get_pixmap(dpi=400, clip=r)
pix.save(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\_bh_form.png")
print("ecrit", pix.width, "x", pix.height)
# et aussi le tableau p.13 (Hs par secteur) pour verif Ouest
pg13 = d[12]
r2 = pymupdf.Rect(40, 150, 570, 420)
pix2 = pg13.get_pixmap(dpi=200, clip=r2)
pix2.save(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\_bh_tab13.png")
print("ecrit tab13", pix2.width, "x", pix2.height)
