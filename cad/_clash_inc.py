import csv, collections
p="data/clash/clash_clean.csv"
with open(p,newline="",encoding="utf-8",errors="replace") as f:
    r=csv.reader(f); hdr=next(r); rows=list(r)
ix={h:i for i,h in enumerate(hdr)}
def f(row,n):
    v=row[ix[n]].strip()
    try: return float(v)
    except: return None
print("=== cotaincl : c'est une COTANGENTE d'angle d'incidence ===")
ci=[f(x,"cotaincl") for x in rows]
ci=[c for c in ci if c is not None]
print(f"  n={len(ci)} min={min(ci)} max={max(ci)}")
import math
# cotaincl = cot(alpha_inclinaison) ? ou cot(angle incidence beta) ?
# Si c'est cot(beta), beta = atan(1/cot) ... mais cot peut etre 0 -> beta=90
nz=[c for c in ci if abs(c)>1e-12]
print(f"  non nuls (|x|>1e-12): {len(nz)} = {100*len(nz)/len(ci):.2f} %")
print(f"  exactement 0 : {sum(1 for c in ci if abs(c)<=1e-12)}")
print(f"  negatifs : {sum(1 for c in ci if c<0)}")
print()
print("=== valeurs cotaincl non nulles : distribution ===")
vals_sorted=sorted(nz)
for pct in (0,5,25,50,75,95,100):
    i=int(round(pct/100*(len(vals_sorted)-1)))
    print(f"   p{pct:>3d} = {vals_sorted[i]:.4f}   -> angle atan(cot)= {math.degrees(math.atan(vals_sorted[i])):.2f} deg")
print()
print("=== hypothese : cotaincl est la cotangente de la pente d'un talus incliné, pas beta ===")
print("   Verif : si cotaincl etait beta>0, le goal dirait 11,5%. On est a 88%.")
print("   Verif : combien de lignes ont cotaincl == cotad ? (talus non incliné)")
same=sum(1 for row in rows if f(row,'cotaincl') is not None and f(row,'cotad') is not None and abs(f(row,'cotaincl')-f(row,'cotad'))<1e-9)
print(f"   cotaincl == cotad : {same} / {len(rows)}")
print()
print("=== les 4 rapports JSON : cles ===")
import json, os
for fn in ("clash_clean_report.json","perceptron_clash_report.json","clash_model_report.json","clash_model_v2.json"):
    path=os.path.join("data/clash",fn)
    try:
        d=json.load(open(path,encoding="utf-8"))
        print(f"\n--- {fn} ({os.path.getsize(path)} o) ---")
        if isinstance(d,dict):
            for k,v in list(d.items())[:12]:
                s=str(v); print(f"   {k}: {s[:150]}")
        else: print(str(d)[:300])
    except Exception as e: print(f"   ERR {e}")
