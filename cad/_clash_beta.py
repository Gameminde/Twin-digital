import csv, collections, math
p="data/clash/clash_clean.csv"
with open(p,newline="",encoding="utf-8",errors="replace") as f:
    r=csv.reader(f); hdr=next(r); rows=list(r)
ix={h:i for i,h in enumerate(hdr)}
def f(row,n):
    v=row[ix[n]].strip()
    try: return float(v)
    except: return None

# tantanaB = tan(angle de la digue) ? cotad = cot(pente down) ? cotaincl = cot(pente inclinee)
# beta (angle d'incidence) n'a PAS de colonne dediee -> il est peut-etre derive.
# Verifions les cardinalites
print("=== cardinalites reelles ===")
for c in ("q","Rc","Hm0_toe","Tmm10_toe","cotad","cotaincl","gf","ht"):
    vals=[f(r,c) for r in rows]; vals=[v for v in vals if v is not None]
    u=set(round(v,9) for v in vals)
    print(f"   {c:10s}: {len(u):5d} valeurs distinctes / {len(vals)}")
print()
print("=== y a-t-il une colonne d'angle d'incidence beta ? ===")
print("   colonnes:", hdr)
print("   -> AUCUNE colonne 'beta' / 'Dir' / 'angle incidence' explicite")
print("   -> tantanaB = tan(angle de la digue par rapport a la normale) ?")
tb=[f(r,"tanaB") for r in rows]; tb=[v for v in tb if v is not None]
print(f"   tanaB: {len(set(round(v,9) for v in tb))} distinctes, min={min(tb)}, max={max(tb)}")
print()
print("=== si beta = atan(tanaB), combien de lignes ont beta > 0.5 deg ? ===")
n=sum(1 for v in tb if abs(math.degrees(math.atan(v)))>0.5)
print(f"   {n} / {len(tb)} = {100*n/len(tb):.2f} %")
print()
print("=== Rc=0 : combien et q median (test du plafond 0.09) ===")
rc0=[f(r,"q") for r in rows if f(r,"Rc") is not None and abs(f(r,"Rc"))<1e-12]
print(f"   n={len(rc0)}  q median={sorted(rc0)[len(rc0)//2]:.4e}  q max={max(rc0):.4e}")
print(f"   rappel: plafond EurOtop q = 0.09 m3/s/m")
