import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
import xlrd, collections
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\Database_20050101.xls"
wb = xlrd.open_workbook(p); sh = wb.sheet_by_name("20050101")
hdr=[sh.cell_value(0,c) for c in range(sh.ncols)]
rows=[]
for r in range(2, sh.nrows):
    d={hdr[c]: sh.cell_value(r,c) for c in range(sh.ncols)}
    if any(str(v).strip() for v in d.values()): rows.append(d)
def f(v):
    try:
        x=float(v); return x if x==x else None
    except Exception: return None
neg=[r for r in rows if (f(r["q"]) is not None and f(r["q"])<0)]
zero=[r for r in rows if (f(r["q"]) is not None and f(r["q"])==0)]
print("q<0 :", len(neg), "| ex:", [f(r["q"]) for r in neg[:3]])
print("q==0:", len(zero))
use=[r for r in rows if "do not use" not in str(r["Remark"]).lower()]
print("rows without 'do not use':", len(use))
# replicate Van Gent filter: WF=(4-RF)(4-CF), excludes RF=4 or CF=4
keep=[r for r in use if f(r["RF"]) not in (4.0,) and f(r["CF"]) not in (4.0,)]
print("after RF/CF=4 exclusion:", len(keep))
keep2=[r for r in keep if f(r["q"]) is not None]
print("with numeric q:", len(keep2))
# key feature availability
for c in ("Hm0 toe","Tm-1,0 toe","h","cotad","cotau","Rc","gf","Ac","Gc","B","hb","tanaB","Bt","ht","m","b"):
    n=sum(1 for r in keep2 if f(r[c]) is not None)
    print("  %-12s non-null: %d / %d" % (c, n, len(keep2)))
