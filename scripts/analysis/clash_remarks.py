"""Cartographie des Remarks de la base CLASH."""
import re
import collections
import xlrd

PATH = r"data/clash/Database_20050101.xls"
b = xlrd.open_workbook(PATH)
s = b.sheet_by_index(0)

cnt = collections.Counter()
per_ref = collections.Counter()
for r in range(2, s.nrows):
    v = s.cell_value(r, 31)
    if v in ("", None):
        continue
    key = re.sub(r"[-+\d.,]+", "#", str(v).strip())
    cnt[key] += 1
    per_ref[str(s.cell_value(r, 0))[:3]] += 1

print("--- Remark distincts (nombres normalises) ---")
for k, v in cnt.most_common(25):
    print("%6d  %s" % (v, k[:105]))

print()
print("total Remark non vide :", sum(cnt.values()))
nn = sum(
    1
    for r in range(2, s.nrows)
    if "neural network" in str(s.cell_value(r, 31)).lower()
)
print('mentionnant "neural network" :', nn)

print()
print("--- references concernees par les Remarks ---")
for k, v in per_ref.most_common(15):
    print("  ref", k, ":", v)
