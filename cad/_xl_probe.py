import openpyxl, os
base = r"C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat"
f = os.path.join(base, "Houles extrêmes Larhat.xlsx")
print("=== FICHIER:", "Houles extrêmes Larhat.xlsx", "| taille:", os.path.getsize(f), "octets ===")
wb = openpyxl.load_workbook(f, data_only=True)
print("feuilles:", wb.sheetnames)
for ws in wb.worksheets:
    print()
    print(f"--- FEUILLE '{ws.title}'  dims={ws.dimensions} ---")
    for row in ws.iter_rows():
        vals = [f"{c.coordinate}={c.value!r}" for c in row if c.value is not None]
        if vals:
            print("  " + " | ".join(vals))
