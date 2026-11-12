import openpyxl, os
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
wv = openpyxl.load_workbook(os.path.join(base,"Resultat de l'etude de la propagation de la houle.xlsx"), data_only=True)["Feuil1"]
wf = openpyxl.load_workbook(os.path.join(base,"Resultat de l'etude de la propagation de la houle.xlsx"), data_only=False)["Feuil1"]
print("=== BLOC 'N50' du tableau recapitulatif (lignes 14-21, col AA..AD) ===")
print("  L  | Hs(AA)      Tp(AB)    A.Arr(AC)  Kr(AD)")
for r in range(14,22):
    a=wv.cell(row=r,column=27).value; b=wv.cell(row=r,column=28).value
    c=wv.cell(row=r,column=29).value; d=wv.cell(row=r,column=30).value
    print(f"  {r:2d} | {a!s:11.11s} {b!s:9.9s} {c!s:10.10s} {d!s:.6s}   (formule AD{wf.cell(row=r,column=30).value})")
print()
print("=== Comparaison N30 (W..Z) vs N50 (AA..AD) pour les 8 premiers points ===")
same_hs=0; tot=0
for r in range(14,22):
    w=wv.cell(row=r,column=23).value; aa=wv.cell(row=r,column=27).value
    if isinstance(w,float) and isinstance(aa,float):
        tot+=1
        if abs(w-aa)<1e-9: same_hs+=1
        print(f"  L{r}: Hs_N30={w:.10f}  Hs_N50={aa:.10f}  delta={aa-w:+.6e}")
print(f"\n  -> {same_hs}/{tot} valeurs identiques au bit pres")
print()
print("=== Combien de blocs de detail existent reellement ? (lignes avec Radiale) ===")
n=0
for i in range(1, wv.max_row+1):
    v = wv.cell(row=i,column=1).value
    if isinstance(v,str) and v.startswith("Radiale"):
        n+=1
        print(f"  L{i}: {v}  -> col C = {wv.cell(row=i+1,column=3).value}")
print(f"  total blocs de detail : {n}")
