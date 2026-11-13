import pymupdf, re
p = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Mission 02 Note technique complémentaire_rév01.pdf"
d = pymupdf.open(p)
print("pages:", d.page_count, "| taille:", __import__("os").path.getsize(p))
txt = "\n".join(pg.get_text() for pg in d)
open("data/_aps02.txt","w",encoding="utf-8").write(txt)
print("caracteres:", len(txt))
print()
# chercher les mentions d'annees, de periode, de loi, de seuil
for mot in ("ans","années","année","1958","2026","Weibull","Gumbel","POT","seuil","100 ans","centenn","Hs","SIMAR","2101"):
    occ = [m.start() for m in re.finditer(mot, txt)]
    print(f"  '{mot}': {len(occ)} occurrences")
print()
print("=== extraits autour de 'ans' et 'Weibull'/'Gumbel' ===")
for mot in ("Weibull","Gumbel","centenn","100 ans"):
    for m in re.finditer(mot, txt):
        s=max(0,m.start()-220); e=min(len(txt),m.end()+220)
        print(f"--- {mot} ---")
        print(txt[s:e].replace("\n"," "))
        print()
