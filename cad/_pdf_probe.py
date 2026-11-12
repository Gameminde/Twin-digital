import pymupdf, os
p = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Refraction Beni haoua.pdf"
print("taille:", os.path.getsize(p), "octets")
d = pymupdf.open(p)
print("encrypte:", d.is_encrypted, "| pages:", d.page_count, "| metadata:", d.metadata)
print()
tot_txt = 0
for i, pg in enumerate(d):
    t = pg.get_text().strip()
    imgs = pg.get_images(full=True)
    tot_txt += len(t)
    print(f"  p{i+1:02d}: {len(t):5d} car. texte | {len(imgs):2d} image(s) | {pg.rect.width:.0f}x{pg.rect.height:.0f}")
print()
print(f"TOTAL texte extrait : {tot_txt} caracteres sur {d.page_count} pages")
print("=> ", "TEXTE NATIF (pas scanne)" if tot_txt > 500*d.page_count else "SCANNE / IMAGE -> rendu PNG requis")
