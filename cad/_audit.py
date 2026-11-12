# Audit automatique : verifie que chaque chiffre du .md existe dans le JSON source
import json, re, numpy as np
d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
md = open("docs/recherche/L_houle_algerie_1985_2026.md", encoding="utf-8").read()
err = []
def chk(label, val, txt, nd=2):
    s = f"{val:.{nd}f}"
    s2 = s.replace(".", ",")
    if s2 not in txt:
        err.append(f"MISSING {label}: {s} (cherche '{s2}')")
for s in ("bouismail","alger","arzew","djendjen"):
    r = d[s]
    for k in ("hs_mean","hs_max","tp_mean","hs_p90","hs_p99","xi","sigma","threshold"):
        chk(f"{s}.{k}", r[k], md, 2 if k!="xi" else 3)
    for T in ("1","10","30","100"):
        chk(f"{s}.Hs{T}", r['return_levels'][T], md)
        chk(f"{s}.Hs{T}.lo", r['ci95'][T][0], md)
        chk(f"{s}.Hs{T}.hi", r['ci95'][T][1], md)
        chk(f"{s}.Tp{T}", r['tp_at_return_level'][T], md)
print(f"chiffres verifies. {len(err)} manquants")
for e in err[:30]: print(" ", e)

# verif sensibilite
print()
for s in ("bouismail","alger","arzew","djendjen"):
    v = [row['100'] for row in d[s]['sensitivity']]
    pct = 100*(max(v)-min(v))/d[s]['return_levels']['100']
    print(f"  {s:10s} Hs100 range {min(v):.2f}-{max(v):.2f} etendue {max(v)-min(v):.2f} m = {pct:.1f}%")
print()
# verif nbootstrap
for s in ("bouismail","alger","arzew","djendjen"):
    print(f"  {s:10s} bootstrap ok = {d[s]['nboot_ok']}/2000   n_peaks={d[s]['n_peaks']}   n_years={d[s]['n_years']:.3f}")
print()
# verif comparaison large
p = json.load(open("data/houle/bouismail_profiles.json"))
ref = {"1":4.74,"10":6.06,"30":6.56,"100":7.03}
for lbl in p:
    print(f"  {lbl}: Hsmax={p[lbl]['hs_max']:.2f}  " + "  ".join(f"Hs{T}={p[lbl]['rl'][T]:.2f} ({(100*(p[lbl]['rl'][T]-ref[T])/ref[T]):+.1f}%)" for T in ("1","10","30","100")))
