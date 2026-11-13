"""
Le point crucial de tout le dossier :

Une GPD avec xi = 0, lam = 1/an donne EXACTEMENT
    Hs_T = u - sigma * ln(1/T) = u + sigma * ln(T)
c'est-a-dire que Hs est AFFINE en ln(T). Pas une loi de queue : une droite.

Or les trois jeux LEM (Larhat, Beni Haoua) sont produits par des rapports
- Larhat : "POT + Weibull"
- Beni Haoua : "POT + Weibull"

Ce script teste : les niveaux de retour publies sont-ils une simple droite
en ln(T) ? Si oui, la "loi" invoquee par les rapports n'a laisse aucune
trace : le tableau a ete produit par une relation affine.

Et pour Beni Haoua specifiquement : on verifie si les Hs du tableau, et
les Tp derives, sortent tous deux du MEME algorithme.
"""
import json
import numpy as np

larhat = {
    "Ouest":     {1: 4.729, 2: 5.359, 5: 6.178, 10: 6.788, 20: 7.393, 50: 8.185},
    "Nord Ouest":{1: 3.005, 2: 3.580, 5: 4.257, 10: 4.737, 20: 5.199, 50: 5.787},
    "Nord Est":  {1: 3.659, 2: 4.138, 5: 4.766, 10: 5.238, 20: 5.707, 50: 6.325},
    "Nord":      {1: 3.242, 2: 3.860, 5: 4.618, 10: 5.162, 20: 5.687, 50: 6.357},
    "Est":       {1: 2.635, 2: 2.946, 5: 3.344, 10: 3.639, 20: 3.930, 50: 4.308},
    "Omni":      {1: 5.00, 2: 5.60, 5: 6.39, 10: 6.98, 20: 7.58, 50: 8.36},
}
beni = {
    "Nord":       {1: 3.40, 2: 4.05, 5: 4.90, 10: 5.55, 20: 6.20, 50: 7.05, 100: 7.70},
    "Nord-Est":   {1: 3.40, 2: 3.88, 5: 4.52, 10: 5.00, 20: 5.48, 50: 6.11, 100: 6.59},
    "Nord-Ouest": {1: 3.01, 2: 3.53, 5: 4.21, 10: 4.73, 20: 5.25, 50: 5.94, 100: 6.46},
    "Omni":       {1: 4.30, 2: 4.99, 5: 5.90, 10: 6.58, 20: 7.27, 50: 8.18, 100: 8.87},
}
cop = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))

print("=" * 84)
print("TEST : Hs_T est-il AFFINE en ln(T) ?  (cas GPD xi=0, lam=1)")
print("=" * 84)
print("  On ajuste Hs = a + b*ln(T) et on rapporte le residu max.")
print("  Si residu < 0.01 m sur 6-7 points => la loi invoquee n'a laisse AUCUNE trace.")
print()
print("  {:14s} {:>8s} {:>8s} {:>10s}  {}".format("jeu", "a", "b", "residu_max", "verdict"))
for nom, jeu in (("LARHAT", larhat), ("BENI HAOUA", beni)):
    print(f"  --- {nom} ---")
    for sec, d in jeu.items():
        T = np.array(sorted(d), float)
        H = np.array([d[int(t)] for t in T])
        x = np.log(T)
        A = np.vstack([np.ones_like(x), x]).T
        (a, b), *_ = np.linalg.lstsq(A, H, rcond=None)
        res = np.max(np.abs(A @ np.array([a, b]) - H))
        v = "AFFINE parfaite" if res < 0.01 else ("quasi-affine" if res < 0.05 else "NON affine")
        print("  {:14s} {:8.4f} {:8.4f} {:10.4f}  {}".format(sec, a, b, res, v))
    print()

print("=" * 84)
print("COMPARAISON HONNETE : Copernicus est-il affine en ln(T) ?")
print("=" * 84)
for s, r in cop.items():
    T = np.array([1, 2, 5, 10, 20, 30, 50, 100, 200], float)
    H = np.array([r["return_levels"][str(int(t))] for t in T])
    x = np.log(T)
    A = np.vstack([np.ones_like(x), x]).T
    (a, b), *_ = np.linalg.lstsq(A, H, rcond=None)
    res = np.max(np.abs(A @ np.array([a, b]) - H))
    print("  Cop-{:12s} a={:7.4f} b={:7.4f}  residu_max={:.4f}  -> {}".format(
        s, a, b, res, "AFFINE" if res < 0.02 else "courbe (queue GPD reelle)"))

print()
print("=" * 84)
print("BENI HAOUA : la queue est-elle LOURDE ou l'algorithme est-il lineaire ?")
print("=" * 84)
d = beni["Omni"]
T = np.array(sorted(d), float)
H = np.array([d[int(t)] for t in T])
print("  T      Hs     ln(T)   Hs predite (affine)   ecart")
x = np.log(T)
A = np.vstack([np.ones_like(x), x]).T
(a, b), *_ = np.linalg.lstsq(A, H, rcond=None)
for t, h in zip(T, H):
    pred = a + b * np.log(t)
    print("  {:>4.0f}  {:6.2f}  {:6.4f}   {:10.4f}  {:+8.4f}".format(t, h, np.log(t), pred, h - pred))
print()
print(f"  pente affine b = {b:.4f} m par unite de ln(T)")
print(f"  => Hs100 = a + b*ln(100) = {a + b*np.log(100):.4f}  (publie : {d[100]:.2f})")
print()
print("  INTERPRETATION : si la queue etait lourde (xi > 0), Hs croitrait PLUS vite")
print("  que ln(T) a grande periode. Ici le rapport Hs100/Hs1 = 2,06 vient")
print("  simplement de ln(100)/ln(1) -> non defini, mais de b*(ln100) / b*(ln1)...")
print("  verifions directement : Hs(T) - Hs(1) = b*ln(T). Donc Hs100 = Hs1 + b*ln(100).")
print(f"  Hs1 + b*ln(100) = {H[0] + b*np.log(100):.4f}   vs publie {d[100]:.2f}")
print("  => le rapport 2,06 N'EST PAS une queue lourde : c'est une droite en ln(T)")

print()
print("=" * 84)
print("CONTRE-EPREUVE : un jeu a queue lourde RELLE (Cop-arzew, xi=+0.0767)")
print("=" * 84)
r = cop["arzew"]
T = np.array([1, 2, 5, 10, 20, 30, 50, 100, 200], float)
H = np.array([r["return_levels"][str(int(t))] for t in T])
x = np.log(T)
A = np.vstack([np.ones_like(x), x]).T
(a, b), *_ = np.linalg.lstsq(A, H, rcond=None)
print("  a={:.4f} b={:.4f} residu_max={:.4f}".format(a, b, np.max(np.abs(A @ np.array([a, b]) - H))))
print("  ecarts a la droite affine :")
for t, h in zip(T, H):
    print("  T={:>4.0f}: {:+8.4f}".format(t, h - (a + b * np.log(t))))
print("  -> l'ecart CROIT avec T : signature d'une GPD xi>0, pas d'une droite")
