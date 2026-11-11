"""Diagnostic des valeurs de pente (cotad/cotau/cotaincl) dans la base CLASH."""
import collections

import pandas as pd
import xlrd

PATH = r"data/clash/Database_20050101.xls"
book = xlrd.open_workbook(PATH)
sheet = book.sheet_by_index(0)
COLS = [
    "Name", "Hm0_deep", "Tp_deep", "Tm_deep", "Tmm10_deep", "h_deep", "m", "b",
    "h", "Hm0_toe", "Tp_toe", "Tm_toe", "Tmm10_toe", "ht", "Bt", "gf", "cotad",
    "cotau", "cotaexcl", "cotaincl", "Rc", "B", "hb", "tanaB", "Bh", "Ac", "Gc",
    "RF", "CF", "q", "Pow", "Remark", "Reference",
]
rows = []
for r in range(2, sheet.nrows):
    row = {}
    for c in range(sheet.ncols):
        t = sheet.cell_type(r, c)
        v = sheet.cell_value(r, c)
        row[COLS[c]] = float(v) if t == xlrd.XL_CELL_NUMBER else (str(v) if t == xlrd.XL_CELL_TEXT else None)
    rows.append(row)
df = pd.DataFrame(rows)

for col in ("cotad", "cotau", "cotaincl", "cotaexcl"):
    s = pd.to_numeric(df[col], errors="coerce")
    print(f"--- {col} ---")
    print("  NaN :", int(s.isna().sum()), "| ==0 :", int((s == 0).sum()), "| <0 :", int((s < 0).sum()), "| >0 :", int((s > 0).sum()))
    vals = s.dropna()
    print("  distinctes (hors 0) :", sorted(vals[vals != 0].unique())[:15])
    print()

print("=== Pour les lignes ou cotad == 0 ou NaN, que dit cotaincl / cotau ? ===")
sub = df.copy()
for c in ("cotad", "cotau", "cotaincl"):
    sub[c] = pd.to_numeric(sub[c], errors="coerce")
odd = sub[(sub["cotad"].isna()) | (sub["cotad"] <= 0)]
print("nombre de lignes concernees :", len(odd))
print("  avec cotaincl > 0 :", int((odd["cotaincl"] > 0).sum()))
print("  avec cotau > 0    :", int((odd["cotau"] > 0).sum()))
print()
print(odd[["Name", "cotad", "cotau", "cotaincl", "Rc", "q"]].head(12).to_string())
