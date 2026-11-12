import docx, os
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
p = os.path.join(base, "Etude de la propagation de la houle avec modèle numérique _Site Larhat.docx")
print("="*72); print("FICHIER:", os.path.basename(p), "|", os.path.getsize(p), "octets"); print("="*72)
d = docx.Document(p)
print(f"[paragraphes: {len(d.paragraphs)}, tableaux: {len(d.tables)}]")
print("--- TEXTE COMPLET ---")
for i, par in enumerate(d.paragraphs):
    t = par.text.strip()
    if t:
        st = par.style.name if par.style else ""
        print(f"[{i:03d}|{st}] {t}")
