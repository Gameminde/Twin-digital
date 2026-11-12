import pymupdf
p = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Refraction Beni haoua.pdf"
d = pymupdf.open(p)
pg = d[13]  # page 14
print("=== blocs texte de la page 14 (extrait de la formule) ===")
for b in pg.get_text("blocks"):
    t = b[4].strip()
    if "Tp" in t or "6," in t or "Hs" in t:
        print(f"  y={b[1]:.0f}: {t[:200]!r}")
print()
print("=== rendu de la zone formule en PNG 170 dpi ===")
# la formule est en bas de page
clip = pymupdf.Rect(300, 560, 595, 700)
pix = pg.get_pixmap(dpi=170, clip=clip)
out = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\_bh_formule.png"
pix.save(out)
print("  ecrit:", out, pix.width, "x", pix.height)
