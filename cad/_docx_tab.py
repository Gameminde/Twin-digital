import docx, os
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
p = os.path.join(base, "Etude de la propagation de la houle avec modèle numérique _Site Larhat.docx")
d = docx.Document(p)
for ti, tb in enumerate(d.tables):
    print("="*72); print(f"TABLEAU {ti+1} : {len(tb.rows)} lignes x {len(tb.columns)} colonnes"); print("="*72)
    for ri, r in enumerate(tb.rows):
        cells = []
        prev = None
        for c in r.cells:
            t = c.text.strip().replace("\n"," ")
            if t == prev: cells.append("<<")   # fusion
            else: cells.append(t); prev = t
        print(f"  [{ri:02d}] " + " | ".join(cells))
