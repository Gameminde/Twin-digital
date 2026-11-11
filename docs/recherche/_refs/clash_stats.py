import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
import xlrd, collections, re
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\Database_20050101.xls"
wb = xlrd.open_workbook(p)
sh = wb.sheet_by_name("20050101")
hdr = [sh.cell_value(0,c) for c in range(sh.ncols)]
data = []
for r in range(2, sh.nrows):
    row = {}
    for c,h in enumerate(hdr):
        row[h] = sh.cell_value(r,c)
    if any(str(v).strip() for v in row.values()):
        data.append(row)
print("DATA ROWS:", len(data))
# Remarks column analysis
rem = collections.Counter()
for row in data:
    s = str(row.get("Remark","")).strip().lower()
    keys = set()
    for kw in ("neural","do not use","exclude","not use","model effect","scale","unreliable","invalid","problem"):
        if kw in s: keys.add(kw)
    for k in keys: rem[k]+=1
print("REMARK keyword counts:", dict(rem))
# RF / CF distribution
for col in ("RF","CF"):
    c = collections.Counter(row[col] for row in data)
    print(col, "->", dict(sorted(c.items(), key=lambda x: str(x[0]))))
# q distribution
qs = []
for row in data:
    try: qs.append(float(row["q"]))
    except Exception: pass
qs.sort()
print("q rows numeric:", len(qs), "min", qs[0], "median", qs[len(qs)//2], "max", qs[-1])
# count q<1e-6
print("q < 1e-6 m3/s/m :", sum(1 for v in qs if v < 1e-6))
print("q < 1e-5 :", sum(1 for v in qs if v < 1e-5))
# References
refs = set(str(row["Reference"]).strip() for row in data if str(row["Reference"]).strip())
print("UNIQUE REFERENCES:", len(refs))
