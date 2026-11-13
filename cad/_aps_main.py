import pymupdf, re, os
p = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Mission 02 Rapport APS - FInale .pdf"
print("taille:", round(os.path.getsize(p)/1e6,1), "Mo")
d = pymupdf.open(p)
print("pages:", d.page_count)
txt=[]
for i,pg in enumerate(d):
    txt.append(pg.get_text())
full="\n".join(txt)
open("data/_aps_main.txt","w",encoding="utf-8").write(full)
print("caracteres:", len(full))
print()
for mot in ("Weibull","Gumbel","POT","seuil","centenn","100 ans","1958","1984","2025","2026","SIMAR","2101079","Hs ","période de retour"):
    print(f"  '{mot}': {len(re.findall(re.escape(mot), full))}")
print()
for mot in ("Weibull","Gumbel","centenn","période de retour"):
    for m in list(re.finditer(re.escape(mot), full))[:3]:
        s=max(0,m.start()-300); e=min(len(full),m.end()+300)
        print(f"--- {mot} ---")
        print(full[s:e].replace("\n"," "))
        print()
