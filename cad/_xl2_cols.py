import openpyxl, os
from collections import defaultdict
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
p = os.path.join(base,"Resultat de l'etude de la propagation de la houle.xlsx")
wf = openpyxl.load_workbook(p, data_only=False)["Feuil1"]
wv = openpyxl.load_workbook(p, data_only=True)["Feuil1"]
cnt = defaultdict(int); form = defaultdict(int)
for i in range(1, wf.max_row+1):
    for j in range(1, wf.max_column+1):
        v = wf.cell(row=i,column=j).value
        if v is not None:
            cnt[j]+=1
            if isinstance(v,str) and v.startswith("="): form[j]+=1
print("=== colonnes : nb valeurs / nb formules / lettre ===")
for j in sorted(cnt):
    L = openpyxl.utils.get_column_letter(j)
    print(f"  col {L:2s} (idx {j:2d}) : {cnt[j]:4d} valeurs, {form[j]:4d} formules")
print()
print("=== formules distinctes utilisees (echantillon) ===")
seen=set()
for i in range(1, wf.max_row+1):
    for j in range(1, wf.max_column+1):
        v = wf.cell(row=i,column=j).value
        if isinstance(v,str) and v.startswith("=") and v not in seen:
            seen.add(v); print(f"  {openpyxl.utils.get_column_letter(j)}{i}: {v}")
        if len(seen)>25: break
    if len(seen)>25: break
print()
print("=== colonne AA a la ligne 14 et suivantes (bloc N50 vs N30) ===")
for r in range(12,22):
    print(f"  L{r}: J={wv.cell(row=r,column=10).value} K(hs)={wv.cell(row=r,column=11).value} O(hs)={wv.cell(row=r,column=15).value} S(hs)={wv.cell(row=r,column=19).value} W(hs)={wv.cell(row=r,column=23).value} AA(hs)={wv.cell(row=r,column=27).value}")
