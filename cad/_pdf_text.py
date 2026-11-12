import pymupdf
p = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Refraction Beni haoua.pdf"
d = pymupdf.open(p)
out = []
for i, pg in enumerate(d):
    out.append(f"\n{'='*70}\n=== PAGE {i+1} ===\n{'='*70}")
    out.append(pg.get_text())
open("data/_beni_haoua.txt","w",encoding="utf-8").write("\n".join(out))
print("ecrit data/_beni_haoua.txt")
print()
# affiche les pages les plus riches en tableaux/chiffres
import re
for i, pg in enumerate(d):
    t = pg.get_text()
    nb = len(re.findall(r"\d+[.,]\d+", t))
    tbl = pg.find_tables()
    if nb > 15 or len(tbl.tables) > 0:
        print(f"  p{i+1:02d}: {nb} nombres, {len(tbl.tables)} tableau(x) detecte(s)")
