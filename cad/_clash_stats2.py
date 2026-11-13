import csv, collections, math, statistics
p="data/clash/clash_clean.csv"
with open(p,newline="",encoding="utf-8",errors="replace") as f:
    r=csv.reader(f); hdr=next(r); rows=list(r)
ix={h:i for i,h in enumerate(hdr)}
def f(row,n):
    v=row[ix[n]].strip()
    try: return float(v)
    except: return None
print("=== incidence cotaincl ===")
ci=[f(x,"cotaincl") for x in rows]
ci=[c for c in ci if c is not None]
nz=sum(1 for c in ci if abs(c)>1e-12)
print(f"  valeurs valides {len(ci)}, non nulles {nz} = {100*nz/len(ci):.2f} % (goal annonce 11,5 %)")
print()
print("=== Sd / Dn50 : ABSENTS ? ===")
for want in ("Sd","Dn50","D50","n","P","Ns","d","hc","hcrest"):
    found=[k for k in hdr if k.lower()==want.lower()]
    print(f"   '{want:6s}' -> {'PRESENT '+str(found) if found else 'ABSENT'}")
print()
print("=== composition du CSV : features physiquement exploitables ===")
cand=["Hm0_toe","Tp_toe","Tm_toe","Tmm10_toe","Rc","cotad","cotau","cotaincl","gf","B","ht","Bt","cotad","q"]
for k in cand:
    vals=[f(x,k) for x in rows]; vals=[v for v in vals if v is not None]
    if vals:
        lo,hi=min(vals),max(vals)
        nd=sum(1 for v in vals if abs(v)>1e-12)
        print(f"   {k:10s}: n={len(vals):5d}  min={lo:+.5g}  max={hi:+.5g}  non-nuls={nd}")
print()
print("=== lignes completes pour un modele (features essentielles) ===")
feat=["Hm0_toe","Tmm10_toe","Rc","cotad","gf","q"]
ok=0; partiel=0
for row in rows:
    vs=[f(row,k) for k in feat]
    if all(v is not None and math.isfinite(v) for v in vs) and vs[-1]>0:
        ok+=1
    else: partiel+=1
print(f"  completes: {ok} / {len(rows)} = {100*ok/len(rows):.1f} %   incompletes: {partiel}")
print()
print("=== duplications exactes (Name) ===")
names=[r[ix["Name"]] for r in rows]
c=collections.Counter(names)
print(f"  noms distincts: {len(c)} / {len(rows)}   doublons: {len(rows)-len(c)}")
print()
print("=== q : order of magnitude ===")
qs=sorted(float(r[ix['q']]) for r in rows)
for pct in (0,1,5,25,50,75,95,99,100):
    i=int(round(pct/100*(len(qs)-1)))
    print(f"   p{pct:>3d} = {qs[i]:.4e} m3/s/m")
