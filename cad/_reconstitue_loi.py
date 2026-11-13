"""
Reconstitution de la loi de Copernicus depuis les parametres stockes.

Le JSON ne NOMME pas la loi. On teste laquelle reproduit exactement les
`return_levels`, puis on en deduit le modele d'extremes retenu.

Candidats :
  A. GPD seule, taux de depassement par heure       P(H>h) = lam_u * (1+xi(h-u)/sig)^(-1/xi)
  B. GPD + Poisson, T_R = 1/(lam_annuel * P(H>h|H>u))
  C. Weibull 3 parametres
  D. Gumbel
"""
import json
import numpy as np
from scipy import stats

d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
LEVELS = ["1", "2", "5", "10", "20", "30", "50", "100", "200"]


def gpd_rl(u, xi, sigma, prob_exc):
    """Niveau de retour GPD pour une probabilite d'exces conditionnelle donnee."""
    if xi == 0:
        return u - sigma * np.log(prob_exc)
    return u + sigma / xi * (prob_exc ** (-xi) - 1.0)


print("=" * 78)
print("TEST A/B : GPD + Poisson -> T_R = 1 / (lam_annuel * P(H>h|H>u))")
print("=" * 78)
for s, r in d.items():
    u, xi, sig, lam = r["threshold"], r["xi"], r["sigma"], r["lam_annual"]
    print(f"\n--- {s} : u={u:.4f}  xi={xi:+.6f}  sigma={sig:.4f}  lam={lam:.4f} /an ---")
    print("   T      stocke      reconstitue   ecart")
    err = 0.0
    for T in LEVELS:
        stocke = r["return_levels"][T]
        p = 1.0 / (float(T) * lam)          # proba d'exces conditionnelle
        calc = gpd_rl(u, xi, sig, p)
        e = calc - stocke
        err = max(err, abs(e))
        print(f"  {T:>4s}  {stocke:9.5f}   {calc:11.5f}   {e:+.3e}")
    print(f"   -> ecart max = {err:.3e}  {'EXACT' if err < 1e-9 else 'NON' if err>1e-6 else 'OK'}")

print()
print("=" * 78)
print("TEST : le taux est-il bien lam_annuel et non le taux horaire ?")
print("=" * 78)
r = d["bouismail"]
u, xi, sig, lam = r["threshold"], r["xi"], r["sigma"], r["lam_annual"]
for T in ("1", "100"):
    p_ok = 1.0 / (float(T) * lam)
    # variante 'taux horaire' : lam_horaire = n_pics / (n_years*8766)
    lam_h = r["n_peaks"] / (r["n_years"] * 365.25 * 24)
    p_h = 1.0 / (float(T) * lam_h)
    print(f"  T={T:>3s}: stocke={r['return_levels'][T]:.5f} | lam/an -> {gpd_rl(u,xi,sig,p_ok):.5f} | lam/h -> {gpd_rl(u,xi,sig,p_h):.5f}")

print()
print("=" * 78)
print("TEST C : Weibull 3 parametres ajustee sur les 9 niveaux ?")
print("=" * 78)
for s, r in d.items():
    T = np.array([float(t) for t in LEVELS])
    hs = np.array([r["return_levels"][t] for t in LEVELS])
    # Pour une Weibull min (3 par.), h_T = c + w*(-ln(1-1/T))^(1/k)
    try:
        c, w, k = stats.weibull_min.fit(hs, floc=np.min(hs) - 1.0)
        print(f"  {s:12s}: c={c:.3f} w={w:.3f} k={k:.3f}")
    except Exception as e:
        print(f"  {s}: echec {e}")

print()
print("=" * 78)
print("TEST : pente log-log de la queue  d log(Hs) / d log(T)")
print("=" * 78)
print("  Plages testees : T in 1..10, 10..100, 1..100, 2..50")
for s, r in d.items():
    out = []
    for lo, hi in (("1", "10"), ("10", "100"), ("1", "100"), ("2", "50")):
        x = np.log([float(lo), float(hi)])
        y = np.log([r["return_levels"][lo], r["return_levels"][hi]])
        pente = (y[1] - y[0]) / (x[1] - x[0])
        out.append(f"{lo}-{hi}: {pente:.4f}")
    print(f"  {s:12s}: " + "  ".join(out))

# profils larges pour comparaison
print()
print("=" * 78)
print("PROFILS LARGES (bouismail_profiles.json) : pente de queue")
print("=" * 78)
p = json.load(open("data/houle/bouismail_profiles.json", encoding="utf-8"))
for k, v in p.items():
    rl = v["rl"]
    if len(rl) >= 2:
        ts = sorted(float(t) for t in rl)
        A = np.vstack([np.log(ts), np.ones_like(ts)]).T
        ys = np.log([rl[str(int(t))] for t in ts])
        (pente, icept), *_ = np.linalg.lstsq(A, ys, rcond=None)
        print(f"  {k:22s}: T={ts}  pente log-log={pente:.4f}  a={np.exp(icept):.4f}")
