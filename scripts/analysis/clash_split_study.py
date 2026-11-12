"""
Le split par Reference est-il la cause du biais ?

Precaution methodologique : un split 70/30 par essence (essai) est ce que la
mission demande ("par essai, jamais par instant"). Le split par Reference est
PLUS STRICT (il empeche tout ouvrage de figurer des deux cotes).

On mesure les deux, pour savoir si la mauvaise performance est une
consequence du split ou une propriete reelle du modele.

Point de vigilance : le split par Reference laisse des familles entieres
(par ex. toutes les references de gf=0.4) d'un seul cote, ce qui cree un
decalage de domaine artificiel. Le split par essai respecte la consigne de la
mission et ne cree pas ce decalage.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clash_features import FEATURES, G, load_and_build  # noqa: E402
from clash_train_v2 import formula_qnorm, metrics  # noqa: E402

SEED = 20261112


def report(tag: str, mm: dict) -> str:
    return (
        f"  {tag:36s} n={mm['n']:5d} RMSE={mm['rmse_log10']:.4f} "
        f"biais={mm['bias_log10']:+.4f} R2={mm['r2_log10']:+.4f} "
        f"SI={mm['scatter_index']:.3f} med={mm['factor_median']:.2f} "
        f"|x2|={mm['within_factor_2']*100:4.1f}%"
    )


def run_split(name: str, is_val: np.ndarray, X, y, y_form, base) -> dict:
    is_val = is_val & base
    is_cal = (~is_val) & base
    print()
    print("=" * 118)
    print(f"{name}  ->  cal={is_cal.sum()}  val={is_val.sum()}")
    print("=" * 118)

    out = {}
    out["formule"] = metrics(y[is_val], y_form[is_val])
    print(report("Formula EurOtop seule", out["formule"]))

    scaler = StandardScaler().fit(X[is_cal])
    Xc_s = scaler.transform(X[is_cal])
    Xv_s = scaler.transform(X[is_val])

    # (a) regression directe du log
    net_dir = MLPRegressor(
        hidden_layer_sizes=(20,), activation="tanh", solver="adam", alpha=1e-3,
        learning_rate_init=1e-3, max_iter=4000, tol=1e-8, early_stopping=True,
        validation_fraction=0.15, n_iter_no_change=80, random_state=SEED,
    )
    net_dir.fit(Xc_s, y[is_cal])
    out["reseau_direct"] = metrics(y[is_val], net_dir.predict(Xv_s))
    print(report("Reseau direct (14-20-1)", out["reseau_direct"]))

    # (b) correction sur le residu, bornee
    res_c = y[is_cal] - y_form[is_cal]
    net_res = MLPRegressor(
        hidden_layer_sizes=(20,), activation="tanh", solver="adam", alpha=1e-3,
        learning_rate_init=1e-3, max_iter=4000, tol=1e-8, early_stopping=True,
        validation_fraction=0.15, n_iter_no_change=80, random_state=SEED,
    )
    net_res.fit(Xc_s, res_c)
    corr = np.clip(net_res.predict(Xv_s), -0.3, 0.3)
    out["reseau_correction"] = metrics(y[is_val], y_form[is_val] + corr)
    print(report("Formula + correction bornee +-0.3", out["reseau_correction"]))

    # (c) reference lineaire : combien d'explication lineaire y a-t-il ?
    lin = LinearRegression().fit(Xc_s, y[is_cal])
    out["lineaire"] = metrics(y[is_val], lin.predict(Xv_s))
    print(report("Regression lineaire (14 -> 1)", out["lineaire"]))
    return out


def main() -> None:
    df, target, _ = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)
    y = target.loc[m].to_numpy(float)
    X = df[FEATURES].to_numpy(float)
    refs = df["Reference"].astype(str).to_numpy()

    qf = formula_qnorm(df)
    y_form = np.log10(np.maximum(qf, 1e-30))
    base = np.isfinite(y_form)
    print(f"formule definie sur {base.sum()}/{len(df)} essais")

    # --- A. Split par ESSAI (la consigne de la mission) -------------------
    rng = np.random.default_rng(SEED)
    perm = rng.permutation(len(df))
    n_val = int(round(0.30 * len(df)))
    by_essai = np.zeros(len(df), bool)
    by_essai[perm[:n_val]] = True
    res_a = run_split("A. SPLIT PAR ESSAI (70/30)", by_essai, X, y, y_form, base)

    # --- B. Split par REFERENCE -------------------------------------------
    uniq = np.array(sorted(set(refs)))
    rng2 = np.random.default_rng(SEED)
    rng2.shuffle(uniq)
    val_refs = set(uniq[: max(1, int(round(0.30 * len(uniq))))])
    by_ref = np.array([r in val_refs for r in refs])
    res_b = run_split("B. SPLIT PAR REFERENCE (70/30)", by_ref, X, y, y_form, base)

    # --- C. Verdict chiffre ------------------------------------------------
    print()
    print("=" * 118)
    print("SYNTHESE")
    print("=" * 118)
    for tag, res in (("A. par essai", res_a), ("B. par reference", res_b)):
        f = res["formule"]["rmse_log10"]
        d = res["reseau_direct"]["rmse_log10"]
        c = res["reseau_correction"]["rmse_log10"]
        print(
            f"{tag:18s} RMSE formule={f:.4f} | reseau direct={d:.4f} "
            f"({(f-d)/f*100:+5.1f}%) | formule+corr={c:.4f} ({(f-c)/f*100:+5.1f}%)"
        )


if __name__ == "__main__":
    main()
