"""
Larhat / Beni Haoua : quelle loi reproduit les niveaux de retour ?

Note mathematique : pour T = 1 an, la probabilite de non-depassement
(1 - 1/T) vaut ZERO. Une Weibull y donne -infini, une Gumbel y donne
-infini aussi. Les jeux qui publient T=1 ne peuvent donc PAS etre ajustes
par ces lois sur l'ensemble de leurs points : il faut exclure T=1 du fit
et le garder comme point de controle.

Cela a une consequence importante pour la comparaison : le "Hs1" publie
par le LEM n'est pas un point ajuste, c'est une valeur lue.
"""
import json
import numpy as np
from scipy import optimize

larhat = {
    "Ouest":     {1: 4.729, 2: 5.359, 5: 6.178, 10: 6.788, 20: 7.393, 50: 8.185},
    "Nord Ouest":{1: 3.005, 2: 3.580, 5: 4.257, 10: 4.737, 20: 5.199, 50: 5.787},
    "Nord Est":  {1: 3.659, 2: 4.138, 5: 4.766, 10: 5.238, 20: 5.707, 50: 6.325},
    "Nord":      {1: 3.242, 2: 3.860, 5: 4.618, 10: 5.162, 20: 5.687, 50: 6.357},
    "Est":       {1: 2.635, 2: 2.946, 5: 3.344, 10: 3.639, 20: 3.930, 50: 4.308},
    "Omni(docx)":{1: 5.00, 2: 5.60, 5: 6.39, 10: 6.98, 20: 7.58, 50: 8.36},
}
beni = {
    "Nord":       {1: 3.40, 2: 4.05, 5: 4.90, 10: 5.55, 20: 6.20, 50: 7.05, 100: 7.70},
    "Nord-Est":   {1: 3.40, 2: 3.88, 5: 4.52, 10: 5.00, 20: 5.48, 50: 6.11, 100: 6.59},
    "Nord-Ouest": {1: 3.01, 2: 3.53, 5: 4.21, 10: 4.73, 20: 5.25, 50: 5.94, 100: 6.46},
    "Omni":       {1: 4.30, 2: 4.99, 5: 5.90, 10: 6.58, 20: 7.27, 50: 8.18, 100: 8.87},
}
cop = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))


def fit_weibull3(T, H):
    """Weibull 3p sur T > 1 seulement : H = c + w*(-ln(1-1/T))^(1/k)."""
    T = np.asarray(T, float); H = np.asarray(H, float)
    m = T > 1.0 + 1e-9
    T, H = T[m], H[m]
    if len(T) < 3:
        return None
    y = (-np.log1p(-1.0 / T))

    def res(p):
        c, w, k = p
        if w <= 0 or k <= 0:
            return np.full_like(H, 1e6)
        return c + w * y ** (1.0 / k) - H

    best = None
    for k0 in (0.8, 1.0, 1.5, 2.0, 3.0, 4.0, 6.0):
        c0 = float(min(H)) - 0.5
        w0 = float(max(H) - c0)
        for c_try in (c0, float(min(H)) - 0.05, 0.0, float(min(H)) * 0.5):
            try:
                r = optimize.least_squares(res, [c_try, max(w0, 0.1), k0],
                                           bounds=([-200, 1e-6, 1e-3], [200, 500, 50]), max_nfev=20000)
                if best is None or r.cost < best.cost:
                    best = r
            except Exception:
                pass
    if best is None:
        return None
    c, w, k = best.x
    return float(c), float(w), float(k), float(np.max(np.abs(res(best.x))))


def fit_gpd_rl(T, H, lam=1.0):
    """GPD+Poisson sur les niveaux de retour, a lam impose."""
    T = np.asarray(T, float); H = np.asarray(H, float)

    def res(p):
        u, xi, sig = p
        pr = 1.0 / (T * lam)
        if abs(xi) < 1e-9:
            m = u - sig * np.log(pr)
        else:
            m = u + sig / xi * (pr ** (-xi) - 1.0)
        return m - H

    best = None
    for xi0 in (-0.3, -0.15, 0.0, 0.15, 0.3, 0.5):
        try:
            r = optimize.least_squares(res, [float(np.min(H)) * 0.6, xi0, float(np.min(H)) * 0.3],
                                       bounds=([0.01, -0.49, 1e-4], [50, 5.0, 100]), max_nfev=20000)
            if best is None or r.cost < best.cost:
                best = r
        except Exception:
            pass
    u, xi, sig = best.x
    return float(u), float(xi), float(sig), float(np.max(np.abs(res(best.x))))


print("=" * 82)
print("QUELLE LOI REPRODUIT LES NIVEAUX DE RETOUR PUBLIES ?")
print("=" * 82)
print("  Weibull 3p et GPD ajustees sur T in [2..50] ou [2..100] (T=1 exclu : non defini)")
print()
for nom, jeu in (("LARHAT", larhat), ("BENI HAOUA", beni)):
    print(f"--- {nom} ---")
    for sec, d in jeu.items():
        T = np.array(sorted(d), float)
        H = np.array([d[int(t)] for t in T])
        fw = fit_weibull3(T, H)
        fg = fit_gpd_rl(T, H, 1.0)
        wei_txt = f"c={fw[0]:7.3f} w={fw[1]:6.3f} k={fw[2]:6.3f} err={fw[3]:.4f}" if fw else "echec"
        gpd_txt = f"u={fg[0]:6.3f} xi={fg[1]:+.4f} sig={fg[2]:6.3f} err={fg[3]:.4f}"
        verdict = "-"
        if fw:
            verdict = "WEIBULL" if fw[3] < fg[3] else "GPD"
        print(f"  {sec:12s}: Weibull[{wei_txt}]")
        print(f"  {'':12s}  GPD    [{gpd_txt}]  -> {verdict}")
    print()

print("=" * 82)
print("RAPPORT Hs100/Hs1 — le chiffre qui revele la queue")
print("=" * 82)
print("  {:16s} {:>8s} {:>8s} {:>11s} {:>12s}".format("jeu", "Hs1", "Hs100", "Hs100/Hs1", "xi (si GPD)"))
for s, r in cop.items():
    h1, h100 = r["return_levels"]["1"], r["return_levels"]["100"]
    print("  {:16s} {:8.3f} {:8.3f} {:11.4f} {:+12.5f}".format("Cop-" + s, h1, h100, h100 / h1, r["xi"]))
h1, h100 = beni["Omni"][1], beni["Omni"][100]
print("  {:16s} {:8.3f} {:8.3f} {:11.4f}".format("BeniHaoua omni", h1, h100, h100 / h1))
print("  {:16s} {:8.3f} {:8s} {:11s}".format("Larhat omni", larhat["Omni(docx)"][1], "n.d.", "n.d."))
print()
print("  NOTE : Gumbel -> Hs100/Hs1 = ln(100)/ln(1) = INFINI (non defini).")
print("  Weibull 3p et GPD xi<0 -> rapport FINI.")

print()
print("=" * 82)
print("COHERENCE INTERNE : le xi stocke reproduit-il le rapport Hs100/Hs1 ?")
print("=" * 82)
for s, r in cop.items():
    u, xi, sig, lam = r["threshold"], r["xi"], r["sigma"], r["lam_annual"]
    ratio = r["return_levels"]["100"] / r["return_levels"]["1"]

    def h(T, x):
        p = 1.0 / (T * lam)
        return u + sig / x * (p ** (-x) - 1.0)

    def f(x):
        return h(100, x) / h(1, x) - ratio

    try:
        xs = optimize.brentq(f, -0.4999, 5.0)
        print(f"  {s:12s}: ratio={ratio:.5f}  xi stocke={xi:+.6f}  xi reproduit={xs:+.6f}  ecart={abs(xs-xi):.2e}")
    except Exception as e:
        print(f"  {s:12s}: echec {e}")

# Beni Haoua : xi implicite (demi-droite en log-log ne suffit pas, on fit la GPD)
print()
print("  Beni Haoua omni : on ajuste u/xi/sigma sur les 7 points pour voir")
T = np.array(sorted(beni["Omni"]), float)
H = np.array([beni["Omni"][int(t)] for t in T])
for lam in (0.5, 1.0, 2.0):
    u, xi, sig, err = fit_gpd_rl(T, H, lam)
    print(f"    lam={lam:3.1f}/an : u={u:6.3f} xi={xi:+.4f} sigma={sig:6.3f} err_max={err:.4f}")
