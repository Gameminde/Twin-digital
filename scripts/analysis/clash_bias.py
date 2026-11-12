"""
Pourquoi le reseau a-t-il un biais POSITIF (+0.42 a +0.63 en log10) ?

Un biais positif systematique = le reseau sur-predit q d'un facteur 2.6 a 4.3.
Sur un jeu d'entrainement il est centre ; sur la validation il ne l'est plus.
Causes possibles :
  (a) les references de validation sont systematiquement differentes
      (domaine plus raide, plus rugueux...) -> decalage de distribution ;
  (b) extrapolation hors enveloppe ;
  (c) la division par Reference regroupe mal les familles d'essais.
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


def main() -> None:
    df, target, _ = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)
    y = target.loc[m].to_numpy(float)
    X = df[FEATURES].to_numpy(float)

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
    pred_val = net.predict(scaler.transform(X[is_val]))
    pred_cal = net.predict(scaler.transform(X[is_cal]))

    print("=== Comparaison des distributions calibration vs validation ===")
    print(f"{'variable':16s} {'med_cal':>10s} {'med_val':>10s} {'ecart':>9s}")
    for i, f in enumerate(FEATURES):
        a, b = np.median(X[is_cal][:, i]), np.median(X[is_val][:, i])
        flag = " <== ECART" if abs(b - a) > (abs(a) * 0.25 + 1e-9) else ""
        print(f"{f:16s} {a:10.4g} {b:10.4g} {b-a:+9.3g}{flag}")

    print()
    print("=== Cible : log10(q*) ===")
    print(f"  calibration : moyenne={y[is_cal].mean():+.3f}  ecart-type={y[is_cal].std():.3f}")
    print(f"  validation  : moyenne={y[is_val].mean():+.3f}  ecart-type={y[is_val].std():.3f}")

    print()
    print("=== Biais du reseau, par reference de validation ===")
    r = pred_val - y[is_val]
    val_df = pd.DataFrame({
        "ref": refs[is_val],
        "residu": r,
        "y": y[is_val],
        "Rc_Hm0t": X[is_val][:, FEATURES.index("Rc_Hm0t")],
        "cotaincl": X[is_val][:, FEATURES.index("cotaincl")],
        "gf": X[is_val][:, FEATURES.index("gf")],
        "D_Hm0t": X[is_val][:, FEATURES.index("D_Hm0t")],
        "steep": X[is_val][:, FEATURES.index("Hm0t_Lm10t")],
    })
    g = val_df.groupby("ref").agg(n=("residu", "size"), biais=("residu", "mean"),
                                  rmse=("residu", lambda s: np.sqrt(np.mean(s**2))),
                                  steep=("steep", "median"), gf=("gf", "median"))
    g = g.sort_values("n", ascending=False)
    print(g.head(14).to_string(float_format=lambda v: f"{v:9.3f}"))
    print()
    print("  references avec |biais| > 1.0 log10 :",
          int((g["biais"].abs() > 1.0).sum()), "sur", len(g))
    print("  essais concernes :", int(g.loc[g["biais"].abs() > 1.0, "n"].sum()),
          "sur", int(g["n"].sum()))

    print()
    print("=== Le reseau extrapole-t-il ? (distance au centre de la calibration) ===")
    cal_mean = X[is_cal].mean(axis=0)
    cal_std = X[is_cal].std(axis=0) + 1e-12
    z_cal = np.abs((X[is_cal] - cal_mean) / cal_std).max(axis=1)
    z_val = np.abs((X[is_val] - cal_mean) / cal_std).max(axis=1)
    print(f"  z max calibration : median={np.median(z_cal):.2f}  p95={np.percentile(z_cal,95):.2f}")
    print(f"  z max validation  : median={np.median(z_val):.2f}  p95={np.percentile(z_val,95):.2f}")
    out = z_val > np.percentile(z_cal, 99)
    print(f"  essais de validation hors enveloppe (z > p99 cal) : {out.sum()} / {len(z_val)}")
    if out.sum():
        print(f"    biais sur ces essais      : {r[out].mean():+.3f} log10")
        print(f"    biais sur les autres      : {r[~out].mean():+.3f} log10")

    print()
    print("=== Biais en fonction de la cible ===")
    for lo, hi in [(-8, -5), (-5, -4), (-4, -3), (-3, -2), (-2, 0)]:
        msk = (y[is_val] >= lo) & (y[is_val] < hi)
        if msk.sum() < 5:
            continue
        print(f"  target dans [{lo},{hi}) : n={msk.sum():4d}  biais={r[msk].mean():+.3f}  "
              f"facteur={10**r[msk].mean():.2f}")


if __name__ == "__main__":
    main()
