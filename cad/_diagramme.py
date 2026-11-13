"""Diagramme log-log des trois jeux + verification des pentes locales."""
import json
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

cop = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))

jeux = {
    "Copernicus Bou-Ismail (GPD+Poisson, 41,7 ans)": {
        1: 4.079170389381207, 2: 4.496095092078509, 5: 4.993712559978613,
        10: 5.333421898157457, 20: 5.644449365536766, 30: 5.814068639101864,
        50: 6.015673953006322, 100: 6.2690984548775335, 200: 6.50112616836,
    },
    "Copernicus Arzew (GPD, xi>0 -> queue lourde)": {
        1: 2.98091, 2: 3.39198, 5: 3.97005, 10: 4.43516, 20: 4.92567,
        30: 5.22494, 50: 5.61546, 100: 6.17046, 200: 6.75577,
    },
    "Beni Haoua omni (LEM, affine en ln T)": {
        1: 4.30, 2: 4.99, 5: 5.90, 10: 6.58, 20: 7.27, 50: 8.18, 100: 8.87,
    },
    "Larhat omni (LEM, affine en ln T)": {
        1: 5.00, 2: 5.60, 5: 6.39, 10: 6.98, 20: 7.58, 50: 8.36,
    },
}

fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(15, 6))
couleurs = ["#1f77b4", "#2ca02c", "#d62728", "#ff7f0e"]
marqueurs = ["o", "s", "^", "D"]

for (nom, d), c, m in zip(jeux.items(), couleurs, marqueurs):
    T = np.array(sorted(d), float)
    H = np.array([d[int(t)] for t in T])
    ax1.loglog(T, H, marker=m, color=c, label=nom, lw=2, ms=8)

# droite de reference de pente 1/7 (Miche, H ~ T^2 en profond) pour l'echelle
ax1.set_xlabel("Période de retour T (ans)")
ax1.set_ylabel("Hs (m)")
ax1.set_title("Niveaux de retour — échelle log-log\n(une pente constante = loi de puissance)")
ax1.grid(True, which="both", alpha=0.3)
ax1.legend(fontsize=8, loc="lower right")

# --- pente locale (dérivée) sur le panneau de droite ---
for (nom, d), c, m in zip(jeux.items(), couleurs, marqueurs):
    T = np.array(sorted(d), float)
    H = np.array([d[int(t)] for t in T])
    pentes = np.diff(np.log(H)) / np.diff(np.log(T))
    Tm = np.sqrt(T[:-1] * T[1:])
    ax2.semilogx(Tm, pentes, marker=m, color=c, label=nom, lw=2, ms=8)

ax2.set_xlabel("Période de retour T (ans)")
ax2.set_ylabel(r"pente locale  $\mathrm{d}\ln H_s / \mathrm{d}\ln T$")
ax2.set_title("Pente locale de la queue\n(décroissante = ξ<0 · constante = ξ=0 · croissante = ξ>0)")
ax2.grid(True, which="both", alpha=0.3)
ax2.axhline(0, color="k", lw=0.5)
ax2.legend(fontsize=8)

plt.tight_layout()
plt.savefig("docs/recherche/extrapolation_loglog.png", dpi=130)
print("ecrit docs/recherche/extrapolation_loglog.png")

# --- tableau des pentes locales pour le rapport ---
print()
print("PENTES LOCALES  d ln(Hs)/d ln(T)")
print("  {:50s} ".format("jeu") + "".join(f"{t:>14s}" for t in ("[1,2]", "[2,5]", "[5,10]", "[10,20]", "[20,50]", "[50,100]", "[100,200]")))
for nom, d in jeux.items():
    T = np.array(sorted(d), float)
    H = np.array([d[int(t)] for t in T])
    pl = np.diff(np.log(H)) / np.diff(np.log(T))
    lab = [f"[{int(T[i])},{int(T[i+1])}]" for i in range(len(T) - 1)]
    ligne = "  {:50s} ".format(nom[:50])
    for L, p_ in zip(lab, pl):
        if L in ("[1,2]", "[2,5]", "[5,10]", "[10,20]", "[20,50]", "[50,100]", "[100,200]"):
            ligne += f"{p_:14.4f}"
    print(ligne)
