import csv, collections, math, statistics
p="data/clash/clash_clean.csv"
with open(p,newline="",encoding="utf-8",errors="replace") as f:
    r=csv.reader(f); hdr=next(r); rows=list(r)
ix={h:i for i,h in enumerate(hdr)}
def col(n): return [row[ix[n]] for row in rows]
print("lignes:", len(rows))
refs = col("Reference")
print("references distinctes:", len(set(refs)))
c = collections.Counter(refs)
print("top 15 references (nb essais):")
for k,v in c.most_common(15): print(f"   ref {k:>6s}: {v:4d} essais")
print("references avec 1 seul essai:", sum(1 for k,v in c.items() if v==1))
print()
print("=== distribution de q ===")
q=[float(x) for x in col("q")]
qs=sorted(q)
print(f"  min={qs[0]:.3e}  max={qs[-1]:.3e}")
print(f"  median={statistics.median(qs):.3e}")
neg=sum(1 for x in q if x<=0); print("  q <= 0  :", neg)
print()
print("=== distribution de Rc ===")
rc=[float(x) for x in col("Rc")]
print(f"  min={min(rc):.4f} max={max(rc):.4f} median={statistics.median(rc):.4f}")
print(f"  Rc == 0 : {sum(1 for x in rc if abs(x)<1e-12)}  (plafond EurOtop q=0.09)")
print(f"  Rc < 0  : {sum(1 for x in rc if x<0)}")
print()
print("=== incidence beta (cotaincl) ===")
ci=[float(x) for x in col("cotaincl")]
nz=sum(1 for x in ci if abs(x)>1e-12)
print(f"  cotaincl != 0 : {nz} / {len(ci)} = {100*nz/len(ci):.2f} %   (goal dit 11,5 %)")
print()
print("=== Hm0_toe / Rc ratio ===")
h=[float(x) for x in col("Hm0_toe")]
print(f"  Hm0_toe min={min(h):.4f} max={max(h):.4f}")
print()
print("=== colonnes Sd / Dn50 / D50 present?" .upper())
for want in ("sd","dn50","d50","d n50","n","p","ns"):
    found=[k for k in hdr if k.lower()==want]
    print(f"   '{want}': {found if found else 'ABSENT'}")
print()
print("=== NaN utilisables pour un modele (features: Hm0_toe, Tmm10_toe, Rc, cotad, gf, q) ===")
feat=["Hm0_toe","Tmm10_toe","Rc","cotad","gf","B","ht","q"]
ok=0
for row in rows:
    try:
        v=[float(row[ix[k]]) for k in feat]
        if all(math.isfinite(x) for x in v): ok+=1
    except: pass
print(f"  lignes completes sur {feat} : {ok} / {len(rows)} = {100*ok/len(rows):.1f} %")
