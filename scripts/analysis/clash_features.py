"""
Construction des 14 parametres adimensionnels d'EurOtop 2018 (Table 4.2) a
partir des colonnes brutes de la base CLASH.

Chaque conversion est documentee a l'endroit ou elle est calculee, avec sa
source. Les notations suivent EurOtop 2018 :
  - `Hm0,t`  : hauteur significative spectrale AU PIED de l'ouvrage
  - `Lm-1,0,t` : longueur d'onde EN EAU PROFONDE, calculee avec `Tm-1,0` AU PIED
  - les hauteurs sont adimensionnalisees par `Hm0,t`, les largeurs par `Lm-1,0,t`

Source : EurOtop 2018, Table 4.2, page 79.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
CSV_IN = ROOT / "data" / "clash" / "clash_clean.csv"
G = 9.81

# Noms des 14 entrees, dans l'ordre EXACT de la Table 4.2.
FEATURES = [
    "Hm0t_Lm10t",   # 1  cambrure de houle (Hm0,t / Lm-1,0,t)
    "beta_rad",     # 2  obliquite [rad]
    "h_Lm10t",      # 3  parametre de shoaling (h / Lm-1,0,t)
    "ht_Hm0t",      # 4  submersion du pied
    "Bt_Lm10t",     # 5  largeur du pied
    "db_Hm0t",      # 6  niveau de la berme
    "B_Lm10t",      # 7  largeur de la berme
    "Rc_Hm0t",      # 8  revanche relative
    "Ac_Hm0t",      # 9  hauteur de crete relative (sans le mur)
    "Gc_Lm10t",     # 10 largeur de crete
    "cotad",        # 11 pente aval
    "cotaincl",     # 12 pente moyenne dans la zone de run-up/down
    "D_Hm0t",       # 13 permeabilite / rugosite de structure
    "gf",           # 14 dissipation par rugosite
]


def _num(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce")


def build_parameters(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series, dict]:
    """
    Ajoute les 14 colonnes adimensionnelles.

    Retourne (dataframe enrichi, cible, journal des imputations).
    """
    out = df.copy()
    log: dict = {}

    # --- Grandeurs de base -------------------------------------------------
    # Hm0 au pied : colonne `Hm0 toe`. Si absente, on retombe sur `Hm0 deep`
    # (estran profond, pas de shoaling) — cette substitution est comptee.
    hm0_t = _num(out["Hm0_toe"])
    fallback = hm0_t.isna() | (hm0_t <= 0)
    log["Hm0_t_repli_sur_deep"] = int(fallback.sum())
    hm0_t = hm0_t.where(~fallback, _num(out["Hm0_deep"]))

    # Tm-1,0 au pied : colonne `Tm-1,0 toe`; repli sur `Tm-1,0 deep`, puis sur
    # la conversion d'EurOtop eq. 5.3 `Tm-1,0 = Tp/1.1` (spectre a pic unique).
    tm10_t = _num(out["Tmm10_toe"])
    fb_toe = tm10_t.isna() | (tm10_t <= 0)
    log["Tm10_t_repli_sur_deep"] = int(fb_toe.sum())
    tm10_t = tm10_t.where(~fb_toe, _num(out["Tmm10_deep"]))
    fb_deep = tm10_t.isna() | (tm10_t <= 0)
    tp_t = _num(out["Tp_toe"])
    tp_deep = _num(out["Tp_deep"])
    tp_any = tp_t.where(tp_t > 0, tp_deep)
    log["Tm10_t_repli_sur_Tp_div_1p1"] = int((fb_deep & (tp_any > 0)).sum())
    tm10_t = tm10_t.where(~fb_deep, tp_any / 1.1)

    hm0_t = hm0_t.astype(float)
    tm10_t = tm10_t.astype(float)

    # --- 1. Cambrure de houle ---------------------------------------------
    # `Lm-1,0,t = g·Tm-1,0,t² / (2π)`  (longueur EN EAU PROFONDE, EurOtop p.5)
    l_m10_t = G * tm10_t.pow(2) / (2.0 * np.pi)
    out["Hm0t_Lm10t"] = hm0_t / l_m10_t

    # --- 2. Obliquite ------------------------------------------------------
    # La colonne `b` de la base CLASH est l'ANGLE D'ATTAQUE DE LA HOULE en
    # DEGRES (verifie : valeurs 0 et 45 notamment), et non une largeur.
    # La Table 4.2 attend `beta [rad]` -> conversion deg -> rad.
    beta_deg = _num(out["b"])
    log["beta_absent_remplace_par_0"] = int(beta_deg.isna().sum())
    beta_deg = beta_deg.fillna(0.0)
    # La base ne contient que des angles dans [0, 90] (ou 0 par defaut).
    out["beta_rad"] = np.deg2rad(beta_deg.clip(0.0, 90.0))

    # --- 3. Parametre de shoaling -----------------------------------------
    # `h` est la profondeur d'eau. La colonne `h deep` est la profondeur en
    # eau profonde ; `h` (sans suffixe) celle au pied. EurOtop definit
    # `h/Lm-1,0,t` avec `h` au PIED si disponible, sinon en profond.
    h_toe = _num(out["h"])
    h_deep = _num(out["h_deep"])
    log["h_repli_sur_deep"] = int((h_toe.isna() | (h_toe <= 0)).sum())
    h_use = h_toe.where((h_toe > 0), h_deep)
    out["h_Lm10t"] = h_use / l_m10_t

    # --- 4. Submersion du pied --------------------------------------------
    # `ht` = profondeur d'eau AU-DESSUS du pied de l'ouvrage (m).
    # `ht/Hm0,t` : positif = pied submerge ; l'absence de pied se traduit par
    # ht = h (le pied est le fond).
    ht = _num(out["ht"])
    log["ht_absent_remplace_par_h"] = int(ht.isna().sum())
    ht = ht.where(~ht.isna(), h_use)
    out["ht_Hm0t"] = ht / hm0_t

    # --- 5. Largeur du pied -----------------------------------------------
    bt = _num(out["Bt"]).fillna(0.0)
    out["Bt_Lm10t"] = bt / l_m10_t

    # --- 6. Niveau de la berme --------------------------------------------
    # `db` = distance verticale entre le niveau d'eau et le MILIEU de la berme
    # (EurOtop p.139). La base donne `hb` (hauteur de berme par rapport au
    # niveau d'eau, negatif = sous l'eau). On prend `db = |hb|` quand elle est
    # renseignee, 0 sinon (pas de berme).
    hb = _num(out["hb"]).fillna(0.0)
    out["db_Hm0t"] = hb.abs() / hm0_t

    # --- 7. Largeur de la berme -------------------------------------------
    b = _num(out["B"]).fillna(0.0)
    out["B_Lm10t"] = b / l_m10_t

    # --- 8. Revanche relative ---------------------------------------------
    rc = _num(out["Rc"])
    out["Rc_Hm0t"] = rc / hm0_t

    # --- 9. Hauteur de crete relative (sans mur) --------------------------
    # `Ac` = hauteur de crete au-dessus du niveau d'eau, hors mur de couronne.
    # Quand `Ac` n'est pas renseignee, le mur est absent et Ac = Rc.
    ac = _num(out["Ac"])
    log["Ac_absent_remplace_par_Rc"] = int(ac.isna().sum())
    ac = ac.where(~ac.isna(), rc)
    out["Ac_Hm0t"] = ac / hm0_t

    # --- 10. Largeur de crete ---------------------------------------------
    gc = _num(out["Gc"]).fillna(0.0)
    out["Gc_Lm10t"] = gc / l_m10_t

    # --- 11/12. Pentes -----------------------------------------------------
    # `cotad` = pente aval (cot alpha). 0 = mur vertical : valeur legitime.
    out["cotad"] = _num(out["cotad"]).fillna(0.0)
    # `cotaincl` = pente moyenne dans la zone de run-up/down. Peut etre
    # negative pour les ouvrages a surplomb ; on conserve la valeur brute,
    # le reseau sait la traiter. Repli sur `cotad` si absente.
    incl = _num(out["cotaincl"])
    log["cotaincl_absent_remplace_par_cotad"] = int(incl.isna().sum())
    incl = incl.where(~incl.isna(), out["cotad"])
    out["cotaincl"] = incl

    # --- 13. Permeabilite / rugosite D ------------------------------------
    # `D` = epaisseur caracteristique de la couche d'enrochement. La base
    # CLASH ne la fournit PAS directement.
    # EurOtop (Table 4.1) encode cette information via `CF` (coefficient of
    # permeability) et `RF` (roughness factor). On construit une epaisseur
    # EQUIVALENTE adimensionnelle `D/Hm0,t` a partir de `RF`/`CF` : ce sont
    # les deux seules colonnes de structure renseignees pour tous les essais.
    # ⚠️ CE N'EST PAS la definition geometrique de `D` : c'est un substitut
    # documente. Voir le rapport, section "limites".
    cf = _num(out["CF"]).fillna(1.0)
    rf = _num(out["RF"]).fillna(1.0)
    # Un ouvrage plus rugueux (RF grand) et moins permeable (CF petit) a une
    # "epaisseur de dissipation" plus grande. La combinaison retenue est
    # monotone et adimensionnelle, sans pretention physique forte.
    out["D_Hm0t"] = rf / np.maximum(cf, 1e-6)

    # --- 14. Rugosite -----------------------------------------------------
    gf = _num(out["gf"])
    log["gf_absent_remplace_par_1"] = int(gf.isna().sum())
    out["gf"] = gf.fillna(1.0).clip(0.0, 1.0)

    # --- Cible -------------------------------------------------------------
    # `log10(q / sqrt(g·Hm0,t³))` — EurOtop p.115. q en m³/s/m.
    q = _num(out["q"])
    q_norm = q / np.sqrt(G * hm0_t.pow(3))
    out["q_norm"] = q_norm
    out["target"] = np.log10(q_norm)

    # La cible n'est finie que si q_norm > 0 (garanti par le nettoyage).
    out["_hm0_t"] = hm0_t
    out["_tm10_t"] = tm10_t
    out["_l_m10_t"] = l_m10_t

    return out, out["target"], log


def load_and_build() -> tuple[pd.DataFrame, pd.Series, dict]:
    df = pd.read_csv(CSV_IN)
    return build_parameters(df)


if __name__ == "__main__":
    enriched, target, log = load_and_build()
    print("lignes :", len(enriched))
    print()
    print("imputations / replis comptes :")
    for k, v in log.items():
        print(f"  {k:42s} {v}")
    print()
    print("--- statistiques des 14 entrees ---")
    desc = enriched[FEATURES].describe().T
    desc["nan"] = enriched[FEATURES].isna().sum()
    print(desc[["count", "mean", "std", "min", "50%", "max", "nan"]].to_string(float_format=lambda v: f"{v:10.4g}"))
    print()
    print("--- cible log10(q*) ---")
    print(target.describe().to_string(float_format=lambda v: f"{v:10.4f}"))
    print("valeurs non finies dans la cible :", int((~np.isfinite(target)).sum()))
