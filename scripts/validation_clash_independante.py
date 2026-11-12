"""Reimplementation INDEPENDANTE du banc CLASH — constat C-15.

Ce script ne lit PAS le code Rust : il reimplemente EurOtop 2018 eq. 5.10/5.11
depuis la formule documentee, et rejoue le meme filtre de lignes. Si les deux
donnent les memes nombres, le banc n'est pas une preuve circulaire.

Usage : cad/.venv/Scripts/python.exe scripts/validation_clash_independante.py

Resultat attendu (12/11/2026) :
    n=6057  biais=-0.0205  disp=1.2324  fact10=67.8%

⚠️ DEUX PIEGES, averes en les commettant :

1. eq. 5.11 est un PLAFOND, pas un plancher. `q = min(5.10, 5.11)`.
   Avec `max`, le biais passe de -0.02 a +1.286 (facteur 19 trop haut).

2. `gamma_f` depend de `xi` : pour `xi > 5`,
   `gf -> gf + (xi-5)*(1-gf)/5`, borne a 1.
   L'oublier decale la dispersion sur les houles courtes et raides.
"""

import csv
import math
import pathlib
import sys

TABLE_GF = {1.00, 0.60, 0.45, 0.55, 0.40, 0.47, 0.38, 0.43, 0.46}
G = 9.80665
TAU = 2.0 * math.pi

# Coefficients EurOtop 2018 p.115-116, niveau "moyenne"
C_QM_MEAN = 0.023
C_QE_MEAN = 2.7
C_QM_MAX = 0.09
C_QE_MAX = 1.5
EXPOSANT = 1.3


def nombre(ligne, colonne):
    valeur = ligne.get(colonne)
    if valeur in (None, "", "nan"):
        return None
    try:
        return float(valeur)
    except ValueError:
        return None


def gamma_f_avec_domaine(gf, xi):
    """EurOtop 2018 : `gamma_f` est corrige quand `xi > 5`."""
    if xi <= 5.0:
        return gf
    return min(gf + (xi - 5.0) * (1.0 - gf) / 5.0, 1.0)


def surverse_moyenne(hm0, tm_minus_1_0, tan_alpha, rc, gamma_f):
    """`q` en l/s/m — EurOtop eq. 5.10 et 5.11, niveau moyenne."""
    l0 = G * tm_minus_1_0 * tm_minus_1_0 / TAU
    xi = tan_alpha / math.sqrt(hm0 / l0)
    gf = gamma_f_avec_domaine(gamma_f, xi)

    # eq. 5.10 — gamma_b = gamma_beta = 1 (pas de berme, incidence normale)
    denominateur = xi * hm0 * 1.0 * gf * 1.0
    q_5_10 = (C_QM_MEAN / math.sqrt(tan_alpha)) * 1.0 * xi * math.exp(
        -((C_QE_MEAN * rc / denominateur) ** EXPOSANT)
    )

    # eq. 5.11 — PLAFOND
    q_5_11 = C_QM_MAX * math.exp(
        -((C_QE_MAX * rc / (hm0 * gf * 1.0)) ** EXPOSANT)
    )

    return min(q_5_10, q_5_11) * math.sqrt(G * hm0**3)


def main():
    depot = pathlib.Path(__file__).resolve().parent.parent
    chemin = depot / "data" / "clash" / "clash_clean.csv"
    if not chemin.exists():
        print(f"fichier absent : {chemin}")
        return 1

    with chemin.open(newline="", encoding="utf-8") as fichier:
        lignes = list(csv.DictReader(fichier))

    ecarts = []
    ignorees = 0
    for ligne in lignes:
        hm0 = nombre(ligne, "Hm0_toe")
        tm = nombre(ligne, "Tmm10_toe")
        cot = nombre(ligne, "cotad")
        rc = nombre(ligne, "Rc")
        gf = nombre(ligne, "gf")
        q = nombre(ligne, "q")

        if None in (hm0, tm, cot, rc, gf, q):
            ignorees += 1
            continue
        if not (hm0 > 0.0 and tm > 0.0 and cot > 0.0 and q > 0.0):
            ignorees += 1
            continue

        # Meme filtre que le code : uniquement les `gf` exactement dans la table.
        plus_proche = min(TABLE_GF, key=lambda t: abs(t - gf))
        if abs(plus_proche - gf) > 1e-6:
            ignorees += 1
            continue

        q_predit = surverse_moyenne(hm0, tm, 1.0 / cot, rc, gf)
        if not q_predit or q_predit <= 0.0:
            ignorees += 1
            continue

        ecarts.append(math.log10(q_predit / q))

    if not ecarts:
        print("aucune ligne exploitable")
        return 1

    n = len(ecarts)
    biais = sum(ecarts) / n
    dispersion = math.sqrt(sum((e - biais) ** 2 for e in ecarts) / n)
    dans_10 = 100.0 * sum(1 for e in ecarts if abs(e) <= 1.0) / n

    print(f"  lignes utilisees : {n}")
    print(f"  lignes ignorees  : {ignorees}")
    print(f"  biais      = {biais:+.4f}  (x{10**biais:.2f})")
    print(f"  dispersion = {dispersion:.4f} decades")
    print(f"  facteur 10 = {dans_10:.1f} %")

    attendu = (6057, -0.0205, 1.2324, 67.8)
    ok = (
        n == attendu[0]
        and abs(biais - attendu[1]) < 5e-5
        and abs(dispersion - attendu[2]) < 5e-5
        and abs(dans_10 - attendu[3]) < 0.1
    )
    print()
    print(f"  attendu : n={attendu[0]} biais={attendu[1]:+.4f} "
          f"disp={attendu[2]:.4f} fact10={attendu[3]:.1f}%")
    print("  -> " + ("IDENTIQUE" if ok else "ECART — le banc n'est plus le meme"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
