import sys
sys.path.insert(0, r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\.pylibs")
sys.stdout.reconfigure(encoding="utf-8")
import xlrd
print("xlrd", xlrd.__version__)
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\Database_20050101.xls"
wb = xlrd.open_workbook(p)
print("SHEETS:", wb.sheet_names())
for name in wb.sheet_names():
    sh = wb.sheet_by_name(name)
    print("== %s : %d rows x %d cols" % (name, sh.nrows, sh.ncols))
    for r in range(min(3, sh.nrows)):
        vals = [str(sh.cell_value(r,c))[:18] for c in range(min(sh.ncols, 36))]
        print("  r%d: %s" % (r, vals))
