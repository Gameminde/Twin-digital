"""
Test de la pente de queue annoncee (0.0990 Copernicus, 0.1312 Larhat, 0.1639 Beni Haoua).

Le goal affirme : 'L'ecart CROIT avec T : +5,4 % a 1 an -> +41,5 % a 100 ans'.
On verifie d'ou vient exactement chaque chiffre, et sur quelle plage.
"""
import json
import numpy as np

d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
r = d["bouismail"]

# --- 1. Les ecarts annonces dans la mission ---
print("=" * 78)
print("1. ECARTS ANNONCES : Copernicus vs Beni Haoua vs Larhat")
print("=" * 78)
cop = {"1": 4.079, "10": 5.333, "50": 6.016, "100": 6.269}
bh = {"1": 4.30, "10": 6.58, "50": 8.18, "100": 8.87}
lh = {"1": 5.00, "10": 6.98, "50": 8.36}
print("  {:>5s} {:>12s} {:>12s} {:>12s} {:>14s} {:>14s}".format("T", "Copernicus", "BeniHaoua", "Larhat", "BH/Cop -1", "Larhat/Cop -1"))
for T in ("1", "10", "50"):
    print("  {:>5s} {:12.3f} {:12.2f} {:12.2f} {:+13.1f}% {:+13.1f}%".format(
        T, cop[T], bh[T], lh[T], 100 * (bh[T] / cop[T] - 1), 100 * (lh[T] / cop[T] - 1)))
print("  {:>5s} {:12.3f} {:12.2f} {:>12s} {:+13.1f}% {:>14s}".format(
    "100", cop["100"], bh["100"], "n.d.", 100 * (bh["100"] / cop["100"] - 1), "-"))

# --- 2. Verification exacte avec les valeurs du JSON (non arrondies) ---
print()
print("=" * 78)
print("2. avec les valeurs EXACTES du JSON (bouismail)")
print("=" * 78)
for T in ("1", "10", "50", "100"):
    print(f"  T={T:>3s}: Copernicus exact = {r['return_levels'][T]:.6f}")

# --- 3. D'ou vient 0.0990 ? ---
print()
print("=" * 78)
print("3. RECONSTITUTION DE LA PENTE 0.0990 (Copernicus)")
print("=" * 78)
T_all = np.array([1, 2, 5, 10, 20, 30, 50, 100, 200], float)
hs_all = np.array([r["return_levels"][str(int(t))] for t in T_all])

def pente(T, hs):
    x = np.log(T); y = np.log(hs)
    A = np.vstack([x, np.ones_like(x)]).T
    (p, c), *_ = np.linalg.lstsq(A, y, rcond=None)
    return p, np.exp(c)

# toutes les plages contigues
print("  pente sur toutes les plages contigues (T=1,2,5,10,20,30,50,100,200):")
for i in range(len(T_all)):
    for j in range(i + 1, len(T_all)):
        p, a = pente(T_all[i:j + 1], hs_all[i:j + 1])
        if abs(p - 0.0990) < 0.002:
            print(f"     [{T_all[i]:.0f} ; {T_all[j]:.0f}] -> pente={p:.4f}  a={a:.4f}   <== CANDIDAT")
print()
print("  pente 'globale' 1->100 :", f"{pente(T_all[:8], hs_all[:8])[0]:.4f}")
print("  pente 'globale' 1->200 :", f"{pente(T_all, hs_all)[0]:.4f}")
print("  pente 1->10 :", f"{pente(T_all[:4], hs_all[:4])[0]:.4f}")
print("  pente 10->100 :", f"{pente(T_all[3:8], hs_all[3:8])[0]:.4f}")

# --- 4. Reconstitution 0.1312 (Larhat) et 0.1639 (Beni Haoua) ---
print()
print("=" * 78)
print("4. RECONSTITUTION DES PENTES LARHAT 0.1312 ET BENI HAOUA 0.1639")
print("=" * 78)
larhat = {1: 5.00, 2: 5.60, 5: 6.39, 10: 6.98, 20: 7.58, 50: 8.36}       # omni, tableau 2 docx
lahrat_ouest = {1: 4.73, 2: 5.36, 5: 6.18, 10: 6.79, 20: 7.39, 50: 8.19}
beni = {1: 4.30, 2: 4.99, 5: 5.90, 10: 6.58, 20: 7.27, 50: 8.18, 100: 8.87}
for nom, jeu in (("Larhat omni", larhat), ("Larhat Ouest", lahrat_ouest), ("Beni Haoua omni", beni)):
    T = np.array(sorted(jeu), float); H = np.array([jeu[int(t)] for t in T])
    p, a = pente(T, H)
    print(f"  {nom:16s}: T={T.astype(int).tolist()}")
    print(f"  {'':16s}  pente={p:.4f}  a={a:.4f}  ecart-type residus={np.std(np.log(H)-(np.log(a)+p*np.log(T))):.5f}")
    # pente sur la queue seule
    if len(T) >= 3:
        p2, _ = pente(T[-3:], H[-3:])
        print(f"  {'':16s}  pente sur les 3 derniers points ({T[-3]:.0f}-{T[-1]:.0f}) = {p2:.4f}")

# --- 5. Le test decisif : pente GPD theorique vs pente sur 1-100 ---
print()
print("=" * 78)
print("5. POURQUOI LA PENTE N'EST PAS UNE PROPRIETE DE LA LOI")
print("=" * 78)
print("  pour une GPD, d log(Hs)/d log(T) = (sigma*xi/(u*xi+sigma*(p^-xi-1))) ... depend de T.")
for s in ("bouismail", "arzew"):
    rr = d[s]
    u, xi, sig, lam = rr["threshold"], rr["xi"], rr["sigma"], rr["lam_annual"]
    print(f"\n  --- {s}: xi={xi:+.5f} ---")
    prev = None
    for T in (1, 2, 5, 10, 20, 50, 100, 200):
        p = 1.0 / (T * lam)
        h = u + sig / xi * (p ** (-xi) - 1)
        if prev is not None:
            dp = (np.log(h) - np.log(prev[1])) / (np.log(T) - np.log(prev[0]))
            print(f"    T={T:>4d}: Hs={h:6.3f}   pente locale={dp:.4f}")
        prev = (T, h)
