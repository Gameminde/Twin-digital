import sys
sys.stdout.reconfigure(encoding="utf-8")
import pandas as pd
p = r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\Database_20050101.xls"
try:
    xl = pd.ExcelFile(p)
    print("SHEETS:", xl.sheet_names)
    for sh in xl.sheet_names:
        df = xl.parse(sh, nrows=5)
        print("== sheet:", sh, "| cols:", len(df.columns))
        print(list(df.columns))
except Exception as e:
    print("ERR", type(e).__name__, e)
