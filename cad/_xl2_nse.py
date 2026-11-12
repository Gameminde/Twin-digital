import openpyxl, os
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
ws = openpyxl.load_workbook(os.path.join(base,"Resultat de l'etude de la propagation de la houle.xlsx"), data_only=True)["Feuil1"]
print("=== VERIF : la ligne d'entete A96/A126 est-elle la MEME valeur Excel (fusion / recopie) ? ===")
for cell in ("A36","A66","A96","A126","A240","A268","A412"):
    print(f"  {cell} = {ws[cell].value!r}   type={type(ws[cell].value)}")
print()
print("=== On RELIT la feuille SANS data_only (formules brutes) ===")
wf = openpyxl.load_workbook(os.path.join(base,"Resultat de l'etude de la propagation de la houle.xlsx"), data_only=False)["Feuil1"]
for cell in ("A36","A66","A96","A126","C8","G8","K14","O14","AA14","AE14","C68","C96","C126"):
    print(f"  {cell} brut = {wf[cell].value!r}")
print()
print("=== BLOC N50 (retour 50 ans) : lignes 126-152, colonnes AA-AD (Hs, Tp, A.Arrivee, Kr) ===")
for r in range(126,153):
    vals=[ws.cell(row=r,column=c).value for c in range(27,32)]  # AA..AE
    if any(v is not None for v in vals):
        print(f"  L{r}: " + " | ".join("" if v is None else (f"{v:.6g}" if isinstance(v,float) else str(v)) for v in vals))
print()
print("=== BLOC N30 (retour 50 ans) : lignes 96-124, colonnes W-Z ===")
for r in range(96,125):
    vals=[ws.cell(row=r,column=c).value for c in range(23,27)]  # W..Z
    if any(v is not None for v in vals):
        print(f"  L{r}: " + " | ".join("" if v is None else (f"{v:.6g}" if isinstance(v,float) else str(v)) for v in vals))
