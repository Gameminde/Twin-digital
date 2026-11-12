"""
EuOtop est-elle mieux citee sur son domaine PROPRE ?

Constat : la formule est centree (facteur median ~1.02) mais disperse
(RMSE 1.25 en log10). Une part de ce scatter vient des essais HORS du domaine
de validite de l'eq. 5.10 : murs verticaux, pentes hors [1:2, 1:8], obliquite
forte, Rc/Hm0 tres grand.

On decoupe pour voir si la formule recupere son efficacite dans son domaine.
Ne modifie pas le protocole de validation : c'est la MEME validation, filtree.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clash_features import FEATURES, G, load_and_build  # noqa: E402

SEED = 20261112


def formula_qnorm(df: pd.DataFrame, slope_col: str = "cotaincl") -> np.ndarray:
    hm0 = df["_hm0_t"].to_numpy(float)
    l_m10 = df["_l_m10_t"].to_numpy(float)
    rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0.0).to_numpy(float)
    gf = df["gf"].to_numpy(float)
    beta_deg = np.rad2deg(df["beta_rad"].to_numpy(float))
    cot = df[slope_col].to_numpy(float)
    tan_a = 1.0 / np.where(cot > 0.01, cot, np.nan)
    s = hm0 / l_m10
    xi = tan_a / np.sqrt(np.maximum(s, 1e-12))
    gb = np.where(beta_deg <= 80.0, 1.0 - 0.0033 * beta_deg, 0.736)
    denom = xi * hm0 * gf * np.maximum(gb, 1e-6)
    arg = np.maximum(2.7 * rc / np.maximum(denom, 1e-12), 0.0)
    q_break = (0.023 / np.sqrt(tan_a)) * xi * np.exp(-np.power(arg, 1.3))
    arg_max = np.maximum(1.5 * rc / np.maximum(hm0 * gf * np.maximum(gb, 1e-6), 1e-12), 0.0)
    q_max = 0.09 * np.exp(-np.power(arg_max, 1.3))
    return np.minimum(q_break, q_max)


def stats(yt, yp, label):
    r = yp - yt
    ratio = np.power(10.0, r)
    ss_tot = np.sum((yt - yt.mean()) ** 2)
    print(
        f"  {label:34s} n={len(yt):5d}  RMSE={np.sqrt(np.mean(r**2)):.3f}  "
        f"biais={np.mean(r):+.3f}  R2={1-np.sum(r**2)/ss_tot:6.3f}  "
        f"med={np.median(ratio):.2f}  |x2|={np.mean((ratio>=0.5)&(ratio<=2))*100:4.1f}%"
    )


def main() -> None:
    df, target, _ = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)
    y = target.loc[m].to_numpy(float)
    X = df[FEATURES].to_numpy(float)

    # MEME division que clash_train.py
    refs = df["Reference"].astype(str).to_numpy()
    uniq = np.array(sorted(set(refs)))
    rng = np.random.default_rng(SEED)
    rng.shuffle(uniq)
    n_val_refs = max(1, int(round(0.30 * len(uniq))))
    val_refs = set(uniq[:n_val_refs])
    is_val = np.array([r in val_refs for r in refs])
    is_cal = ~is_val

    scaler = StandardScaler().fit(X[is_cal])
    net = MLPRegressor(
        hidden_layer_sizes=(20,), activation="tanh", solver="adam", alpha=1e-4,
        learning_rate_init=1e-3, max_iter=3000, tol=1e-7, early_stopping=True,
        validation_fraction=0.15, n_iter_no_change=60, random_state=SEED,
    )
    net.fit(scaler.transform(X[is_cal]), y[is_cal])

    qf = formula_qnorm(df)
    cot_inc = df["cotaincl"].to_numpy(float)
    cot_d = df["cotad"].to_numpy(float)
    beta_deg = np.rad2deg(df["beta_rad"].to_numpy(float))
    Rc_Hm0 = df["Rc_Hm0t"].to_numpy(float)
    steep = df["Hm0t_Lm10t"].to_numpy(float)

    masks = {
        "TOUT (validation)": is_val,
        "+ talus (cotaincl>0.01)": is_val & (cot_inc > 0.01),
        "+ pente 1:1..1:8": is_val & (cot_inc >= 1.0) & (cot_inc <= 8.0),
        "+ incidence <= 45 deg": is_val & (beta_deg <= 45.0),
        "+ Rc/Hm0 <= 2": is_val & (Rc_Hm0 <= 2.0),
        "+ cambrure 0.01..0.06": is_val & (steep >= 0.01) & (steep <= 0.06),
        "++ TOUS les filtres ensemble": (
            is_val
            & (cot_inc >= 1.0) & (cot_inc <= 8.0)
            & (beta_deg <= 45.0)
            & (Rc_Hm0 <= 2.0)
            & (steep >= 0.01) & (steep <= 0.06)
        ),
    }

    q_obs = pd.to_numeric(df["q"], errors="coerce").to_numpy(float)
    hm0 = df["_hm0_t"].to_numpy(float)
    y_obs_safe = np.where(q_obs > 0, q_obs / np.sqrt(G * hm0**3), np.nan)

    print("=" * 122)
    print("FORMULE EurOtop 5.10 vs RESEAU — meme validation, filtres de domaine")
    print("=" * 122)
    print("  Filtre                               n     FORMULE                                  |  RESEAU")
    for label, msk in masks.items():
        msk_f = msk & np.isfinite(qf) & (qf > 0) & np.isfinite(y_obs_safe) & (y_obs_safe > 0)
        if msk_f.sum() < 10:
            continue
        yt = np.log10(y_obs_safe[msk_f])
        yp_f = np.log10(qf[msk_f])
        yp_n = net.predict(scaler.transform(X[msk_f]))
        r = yp_f - yt
        ratio = np.power(10.0, r)
        rn = yp_n - yt
        ratio_n = np.power(10.0, rn)
        ss = np.sum((yt - yt.mean()) ** 2)
        print(
            f"  {label:36s} {msk_f.sum():5d}  "
            f"RMSE={np.sqrt(np.mean(r**2)):.3f} R2={1-np.sum(r**2)/ss:6.3f} |x2|={np.mean((ratio>=0.5)&(ratio<=2))*100:4.1f}%"
            f"  |  RMSE={np.sqrt(np.mean(rn**2)):.3f} R2={1-np.sum(rn**2)/ss:6.3f} |x2|={np.mean((ratio_n>=0.5)&(ratio_n<=2))*100:4.1f}%"
        )

    print()
    print("=== Rappel : le reseau est-il stable quand on change la graine ? ===")
    for s in (1, 7, 42, 2026):
        net2 = MLPRegressor(
            hidden_layer_sizes=(20,), activation="tanh", solver="adam", alpha=1e-4,
            learning_rate_init=1e-3, max_iter=3000, tol=1e-7, early_stopping=True,
            validation_fraction=0.15, n_iter_no_change=60, random_state=s,
        )
        net2.fit(scaler.transform(X[is_cal]), y[is_cal])
        p = net2.predict(scaler.transform(X[is_val]))
        r = p - y[is_val]
        print(f"  seed={s:5d}  RMSE(val)={np.sqrt(np.mean(r**2)):.4f}  biais={np.mean(r):+.4f}")


if __name__ == "__main__":
    main()
