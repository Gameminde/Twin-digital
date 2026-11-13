import csv, os, json, collections
p = "data/clash/clash_clean.csv"
print("taille:", os.path.getsize(p), "octets")
with open(p, newline="", encoding="utf-8", errors="replace") as f:
    r = csv.reader(f)
    hdr = next(r)
    rows = list(r)
print("colonnes (%d):" % len(hdr))
for i,h in enumerate(hdr): print(f"   [{i:2d}] {h!r}")
print()
print("lignes:", len(rows))
print("largeur des lignes (distinctes):", sorted(set(len(x) for x in rows)))
print()
print("=== 10 premieres lignes ===")
for row in rows[:10]:
    print("  " + " | ".join(f"{c}" for c in row))
print()
print("=== valeurs manquantes / vides par colonne ===")
for i,h in enumerate(hdr):
    vals = [row[i] for row in rows if i < len(row)]
    vides = sum(1 for v in vals if v.strip()=="" or v.strip().upper() in ("NA","N/A","NAN","-"))
    print(f"   {h:28s}: {vides:6d} vides / {len(vals)}")
