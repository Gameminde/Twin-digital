import openpyxl, os, re
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
f = os.path.join(base, "Resultat de l'etude de la propagation de la houle.xlsx")
wb = openpyxl.load_workbook(f, data_only=True)
ws = wb["Feuil1"]
print("=== structure : lignes 'Periode de retour' et en-tetes de secteur ===")
for i, row in enumerate(ws.iter_rows(min_row=1, max_row=ws.max_row), start=1):
    for c in row:
        if isinstance(c.value, str) and ("riode de retour" in c.value or re.match(r"^N\d+", c.value.strip())):
            print(f"  L{i} {c.coordinate}: {c.value}")
print()
print("=== toutes les valeurs non vides des colonnes H/I/V/Q (annotations hors tableau) ===")
for i in range(1, ws.max_row+1):
    for col in ("H","I","Q","V","R","W","Y","AF","AG"):
        v = ws[f"{col}{i}"].value
        if v is not None and not isinstance(v,(int,float)):
            print(f"  {col}{i}: {v}")
