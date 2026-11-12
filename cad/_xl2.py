import openpyxl, os
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
f = os.path.join(base, "Resultat de l'etude de la propagation de la houle.xlsx")
print("=== FICHIER: Resultat de l'etude... | taille:", os.path.getsize(f), "===")
wb = openpyxl.load_workbook(f, data_only=True)
print("feuilles:", wb.sheetnames)
for ws in wb.worksheets:
    print()
    print(f"--- '{ws.title}'  dims={ws.dimensions} ---")
    n = 0
    for row in ws.iter_rows():
        vals = []
        for c in row:
            if c.value is not None:
                v = c.value
                if isinstance(v,float): v = round(v,6)
                vals.append(f"{c.coordinate}={v}")
        if vals:
            print("  " + " | ".join(vals)); n += 1
        if n > 80: print("  ...(tronque)"); break
