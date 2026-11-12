import docx, os
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
for nom in ["point extraction.docx"]:
    p = os.path.join(base, nom)
    print("="*70); print("FICHIER:", nom, "|", os.path.getsize(p), "octets"); print("="*70)
    d = docx.Document(p)
    print(f"[paragraphes: {len(d.paragraphs)}, tableaux: {len(d.tables)}]")
    print("--- PARAGRAPHES ---")
    for i, par in enumerate(d.paragraphs):
        t = par.text.strip()
        if t: print(f"  [{i}] {t}")
    print()
    for ti, tb in enumerate(d.tables):
        print(f"--- TABLEAU {ti}: {len(tb.rows)}x{len(tb.columns)} ---")
        for r in tb.rows:
            print("  " + " | ".join(c.text.strip() for c in r.cells))
