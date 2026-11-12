"""
Quelle colonne de pente est la bonne pour la formule de talus ?

EurOtop distingue :
  - cotaincl : pente moyenne dans la zone de run-up/down  <- celle des formules 5.10
  - cotad    : pente aval (cote terre)
  - cotau    : pente amont

Le manuel (Table 4.2, p.79) est explicite :
  #11 cot alpha_d   -> "Downstream slope"
  #12 cot alpha_incl-> "Average slope in the run-up/down area"

C'est donc **cotaincl** qui doit entrer dans xi pour le depassement cote mer.
Ce script le verifie numeriquement en comparant les deux choix.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clash_features import G, load_and_build  # noqa: E402


def eval_formula(df: pd.DataFrame, slope_col: str, label: str) -> None:
    hm0 = df["_hm0_t"].to_numpy(float)
    l_m10 = df["_l_m10_t"].to_numpy(float)
    rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0.0).to_numpy(float)
    q = pd.to_numeric(df["q"], errors="coerce").to_numpy(float)
    gf = df["gf"].to_numpy(float)
    beta_deg = np.rad2deg(df["beta_rad"].to_numpy(float))

    cot = df[slope_col].to_numpy(float)
    # Pente cote mer : cot >= 0. Un mur vertical (cot = 0) n'est PAS un talus.
    is_talus = cot > 0.01
    cot_eff = np.where(is_talus, cot, np.nan)
    tan_a = 1.0 / cot_eff
    s = hm0 / l_m10
    xi = tan_a / np.sqrt(np.maximum(s, 1e-12))

    gb = np.where(beta_deg <= 80.0, 1.0 - 0.0033 * beta_deg, 0.736)
    denom = xi * hm0 * gf * np.maximum(gb, 1e-6)
    arg = np.maximum(2.7 * rc / np.maximum(denom, 1e-12), 0.0)
    q_break = (0.023 / np.sqrt(tan_a)) * xi * np.exp(-np.power(arg, 1.3))
    denom_max = hm0 * gf * np.maximum(gb, 1e-6)
    arg_max = np.maximum(1.5 * rc / np.maximum(denom_max, 1e-12), 0.0)
    q_max = 0.09 * np.exp(-np.power(arg_max, 1.3))
    qn = np.minimum(q_break, q_max)

    q_obs_norm = q / np.sqrt(G * hm0**3)
    ok = is_talus & np.isfinite(qn) & (qn > 0) & (q_obs_norm > 0)
    yt = np.log10(q_obs_norm[ok])
    yp = np.log10(qn[ok])
    r = yp - yt
    ratio = np.power(10.0, r)
    print(f"{label} (colonne {slope_col})")
    print(f"   n talus = {ok.sum()} / {len(df)}  (murs exclus : {(~is_talus).sum()})")
    print(f"   xi median = {np.median(xi[ok]):.3f}  p90 = {np.percentile(xi[ok],90):.2f}")
    print(f"   RMSE(log) = {np.sqrt(np.mean(r**2)):.3f}   biais = {np.mean(r):+.3f}   R2 = {1-np.sum(r**2)/np.sum((yt-yt.mean())**2):.3f}")
    print(f"   facteur median = {np.median(ratio):.3f}   |dans x2| = {np.mean((ratio>=0.5)&(ratio<=2))*100:.1f}%")
    print()


def main() -> None:
    df, target, _ = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)

    eval_formula(df, "cotaincl", "A. Pente de la zone de run-up/down")
    eval_formula(df, "cotad", "B. Pente aval")
    eval_formula(df, "cotau", "C. Pente amont")

    print("=== Distribution des deux colonnes ===")
    for c in ("cotad", "cotau", "cotaincl"):
        v = df[c].to_numpy(float)
        print(f"  {c:10s} : <=0 -> {(v<=0).sum():5d} | 0<cot<=1 -> {((v>0)&(v<=1)).sum():5d} | >1 -> {(v>1).sum():5d}")

    print()
    print("=== Quand cotad <= 0, que vaut cotaincl ? ===")
    sub = df[df["cotad"] <= 0.05]
    print("  n =", len(sub))
    print("  cotaincl > 0.01 :", int((sub["cotaincl"] > 0.01).sum()))
    print(sub[["Name", "cotad", "cotaincl", "Rc", "q"]].head(8).to_string())


if __name__ == "__main__":
    main()
