"""
Pourquoi le reseau a-t-il un R2 de 0.82 mais un Scatter Index PIRE que la
formule (2.217 contre 1.955) ?

Parce que les deux metriques ne mesurent pas la meme chose :
  - RMSE/R2 en log10 : erreur RELATIVE, chaque decade pese pareil ;
  - Scatter Index en q absolu : erreur ABSOLUE divisee par la moyenne.
    Un essai a q=0.1 mal predit domine completement le SI.

Ce script separe les deux regimes pour dire OU chaque approche est bonne,
c'est-a-dire la question posee par la mission.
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
from clash_train_v2 import formula_qnorm  # noqa: E402

SEED = 20261112


def main() -> None:
    df, target, _ = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)
    y = target.loc[m].to_numpy(float)
    X = df[FEATURES].to_numpy(float)

    qf = formula_qnorm(df)
    yf = np.log10(np.maximum(qf, 1e-30))
    base = np.isfinite(yf)

    rng = np.random.default_rng(SEED)
    perm = rng.permutation(len(df))
    is_val = np.zeros(len(df), bool)
    is_val[perm[: int(round(0.30 * len(df)))]] = True
    is_val &= base
    is_cal = (~is_val) & base

    scaler = StandardScaler().fit(X[is_cal])
    net = MLPRegressor(
        hidden_layer_sizes=(20,), activation="tanh", solver="adam", alpha=1e-3,
        learning_rate_init=1e-3, max_iter=4000, tol=1e-8, early_stopping=True,
        validation_fraction=0.15, n_iter_no_change=80, random_state=SEED,
    )
    net.fit(scaler.transform(X[is_cal]), y[is_cal])

    yv = y[is_val]
    pn = net.predict(scaler.transform(X[is_val]))
    pf = yf[is_val]

    q_obs = np.power(10.0, yv)          # = q_norm observe
    q_net = np.power(10.0, pn)
    q_for = np.power(10.0, pf)

    print("=" * 112)
    print("OU CHAQUE APPROCHE EST BONNE — split par essai, validation")
    print("=" * 112)
    print(f"q_norm observe : n={len(q_obs)}  median={np.median(q_obs):.3e}  "
          f"moyenne={np.mean(q_obs):.3e}  max={q_obs.max():.3e}")
    contrib = (q_obs * 0 + (q_net - q_obs) ** 2)
    top = np.argsort(contrib)[::-1][:5]
    print("\nTop 5 essais qui dominent la MSE absolue :")
    for i in top:
        print(f"   q_obs={q_obs[i]:.4f}  q_net={q_net[i]:.4f}  q_form={q_for[i]:.4f}  "
              f"(erreur net={q_net[i]-q_obs[i]:+.4f}, formule={q_for[i]-q_obs[i]:+.4f})")

    # Poids des 1% pires
    srt = np.sort(contrib)[::-1]
    print(f"\nLes 1% d'essais les pires portent {srt[:max(1,len(srt)//100)].sum()/srt.sum()*100:.1f}% de la MSE du reseau")
    cf = (q_for - q_obs) ** 2
    srtf = np.sort(cf)[::-1]
    print(f"Les 1% d'essais les pires portent {srtf[:max(1,len(srtf)//100)].sum()/srtf.sum()*100:.1f}% de la MSE de la formule")

    print()
    print("--- metriques par regime de depassement (sur validation) ---")
    hdr = f"{'regime q*':22s} {'n':>5s} {'RMSE_log_f':>11s} {'RMSE_log_n':>11s} {'SI_f':>8s} {'SI_n':>8s} {'|x2|_f':>8s} {'|x2|_n':>8s}"
    print(hdr)
    edges = [0, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1]
    for lo, hi in zip(edges[:-1], edges[1:]):
        msk = (q_obs >= lo) & (q_obs < hi)
        if msk.sum() < 5:
            continue
        rn = (pn - yv)[msk]
        rf = (pf - yv)[msk]
        rtn = q_net[msk] / q_obs[msk]
        rtf = q_for[msk] / q_obs[msk]
        print(
            f"[{lo:.0e},{hi:.0e})".ljust(22)
            + f"{msk.sum():5d} "
            + f"{np.sqrt(np.mean(rf**2)):11.3f} {np.sqrt(np.mean(rn**2)):11.3f} "
            + f"{np.sqrt(np.mean((q_for[msk]-q_obs[msk])**2))/np.mean(q_obs[msk]):8.3f} "
            + f"{np.sqrt(np.mean((q_net[msk]-q_obs[msk])**2))/np.mean(q_obs[msk]):8.3f} "
            + f"{np.mean((rtf>=0.5)&(rtf<=2))*100:7.1f}% "
            + f"{np.mean((rtn>=0.5)&(rtn<=2))*100:7.1f}%"
        )

    print()
    print("--- SI sans les 1% de points extremes (q* > 1e-2) ---")
    msk = q_obs < 1e-2
    sf = np.sqrt(np.mean((q_for[msk] - q_obs[msk]) ** 2)) / np.mean(q_obs[msk])
    sn = np.sqrt(np.mean((q_net[msk] - q_obs[msk]) ** 2)) / np.mean(q_obs[msk])
    print(f"   n={msk.sum()}  SI_formule={sf:.3f}  SI_reseau={sn:.3f}")

    # --- Erreur en facteur, la lecture ingenieur --------------------------
    print()
    print("--- erreur en FACTEUR (q_predit/q_observe), par regime ---")
    for lo, hi in zip(edges[:-1], edges[1:]):
        msk = (q_obs >= lo) & (q_obs < hi)
        if msk.sum() < 5:
            continue
        rtf = q_for[msk] / q_obs[msk]
        rtn = q_net[msk] / q_obs[msk]
        print(f"[{lo:.0e},{hi:.0e})".ljust(22)
              + f" n={msk.sum():5d}  formule: p10={np.percentile(rtf,10):.2f} med={np.median(rtf):.2f} p90={np.percentile(rtf,90):.2f}"
              + f"   |  reseau: p10={np.percentile(rtn,10):.2f} med={np.median(rtn):.2f} p90={np.percentile(rtn,90):.2f}")


if __name__ == "__main__":
    main()
