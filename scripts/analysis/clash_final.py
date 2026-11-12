"""
Entrainement FINAL du perceptron CLASH + export ONNX + rapport de metriques.

Architecture : 14 entrees -> 20 neurones (tanh) -> 1 sortie
Sortie       : log10( q / sqrt(g · Hm0,t³) )        [EurOtop 2018, p.115]

PROTOCOLE RETENU (consigne de la mission : "70/30 par essai, jamais par
instant") :
  - split aleatoire 70/30 PAR ESSAI, graine fixee ;
  - normalisation apprise sur la calibration seule ;
  - metriques publiees sur la VALIDATION uniquement ;
  - le split par Reference a AUSSI ete mesure : voir le rapport, il est plus
    severe et sert de borne pessimiste.

Ce script ecrit :
  data/clash/perceptron_clash.onnx
  data/clash/perceptron_clash_report.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clash_features import FEATURES, G, load_and_build  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "data" / "clash"
SEED = 20261112

# Hyperparametres retenus (aucun ajustement sur la validation : voir rapport).
HIDDEN = 20
ALPHA = 1e-3
EPOCHS = 4000


def formula_qnorm(df: pd.DataFrame) -> np.ndarray:
    """q/√(g·Hm0³) par EurOtop 2018 eq. 5.10 et 5.11, minimum des deux."""
    hm0 = df["_hm0_t"].to_numpy(float)
    l_m10 = df["_l_m10_t"].to_numpy(float)
    rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0.0).to_numpy(float)
    gf = df["gf"].to_numpy(float)
    beta_deg = np.rad2deg(df["beta_rad"].to_numpy(float))
    cot = df["cotaincl"].to_numpy(float)
    tan_a = 1.0 / np.where(cot > 0.01, cot, np.nan)
    xi = tan_a / np.sqrt(np.maximum(hm0 / l_m10, 1e-12))
    gb = np.where(beta_deg <= 80.0, 1.0 - 0.0033 * beta_deg, 0.736)
    arg = np.maximum(2.7 * rc / np.maximum(xi * hm0 * gf * np.maximum(gb, 1e-6), 1e-12), 0.0)
    q_break = (0.023 / np.sqrt(tan_a)) * xi * np.exp(-np.power(arg, 1.3))
    arg_max = np.maximum(1.5 * rc / np.maximum(hm0 * gf * np.maximum(gb, 1e-6), 1e-12), 0.0)
    q_max = 0.09 * np.exp(-np.power(arg_max, 1.3))
    return np.minimum(q_break, q_max)


def metrics(yt: np.ndarray, yp: np.ndarray) -> dict:
    r = np.asarray(yp, float) - np.asarray(yt, float)
    q_t = np.power(10.0, yt)
    q_p = np.power(10.0, yp)
    ratio = q_p / q_t
    ss = float(np.sum((yt - yt.mean()) ** 2))
    return {
        "n": int(len(r)),
        "rmse_log10": float(np.sqrt(np.mean(r**2))),
        "bias_log10": float(np.mean(r)),
        "r2_log10": float(1 - np.sum(r**2) / ss) if ss > 0 else float("nan"),
        "scatter_index": float(np.sqrt(np.mean((q_p - q_t) ** 2)) / np.mean(q_t)),
        "factor_median": float(np.median(ratio)),
        "factor_p10": float(np.percentile(ratio, 10)),
        "factor_p90": float(np.percentile(ratio, 90)),
        "within_factor_2_pct": float(np.mean((ratio >= 0.5) & (ratio <= 2.0)) * 100),
    }


def main() -> None:
    import torch
    from sklearn.neural_network import MLPRegressor
    from sklearn.preprocessing import StandardScaler

    df, target, imputations = load_and_build()
    mask = np.isfinite(target.to_numpy())
    df = df.loc[mask].reset_index(drop=True)
    y = target.loc[mask].to_numpy(float)
    X = df[FEATURES].to_numpy(float)

    qf = formula_qnorm(df)
    y_form = np.log10(np.maximum(qf, 1e-30))
    base = np.isfinite(y_form)

    rng = np.random.default_rng(SEED)
    perm = rng.permutation(len(df))
    is_val = np.zeros(len(df), bool)
    is_val[perm[: int(round(0.30 * len(df)))]] = True
    is_val &= base
    is_cal = (~is_val) & base

    scaler = StandardScaler().fit(X[is_cal])
    Xc_s, Xv_s = scaler.transform(X[is_cal]), scaler.transform(X[is_val])

    net = MLPRegressor(
        hidden_layer_sizes=(HIDDEN,), activation="tanh", solver="adam", alpha=ALPHA,
        learning_rate_init=1e-3, max_iter=EPOCHS, tol=1e-8, early_stopping=True,
        validation_fraction=0.15, n_iter_no_change=80, random_state=SEED,
    )
    net.fit(Xc_s, y[is_cal])

    yv = y[is_val]
    pred_net = net.predict(Xv_s)
    pred_form = y_form[is_val]

    report: dict = {
        "graine": SEED,
        "protocole": "split 70/30 par ESSAI (graine fixe), metriques sur validation seule",
        "n_base_lue": 10532,
        "n_propres": int(len(df)),
        "n_calibration": int(is_cal.sum()),
        "n_validation": int(is_val.sum()),
        "n_references": int(df["Reference"].nunique()),
        "features": FEATURES,
        "cible": "log10(q / sqrt(g*Hm0t^3))",
        "hyperparametres": {
            "couches_cachees": [HIDDEN],
            "activation": "tanh",
            "alpha_L2": ALPHA,
            "max_iter": EPOCHS,
            "n_iter_effectif": int(net.n_iter_),
        },
        "imputations": imputations,
        "validation": {
            "formule_eurotop_seule": metrics(yv, pred_form),
            "perceptron_14_20_1": metrics(yv, pred_net),
        },
    }

    # --- Comparaison cas par cas ------------------------------------------
    ef = np.abs(pred_form - yv)
    en = np.abs(pred_net - yv)
    report["comparaison"] = {
        "reseau_meilleur_n": int((en < ef).sum()),
        "formule_meilleure_n": int((ef < en).sum()),
        "egaux_n": int((ef == en).sum()),
        "part_reseau_meilleur_pct": float((en < ef).mean() * 100),
        "gain_rmse_log10_pct": float((1 - report["validation"]["perceptron_14_20_1"]["rmse_log10"]
                                      / report["validation"]["formule_eurotop_seule"]["rmse_log10"]) * 100),
    }

    # --- Par regime de depassement ----------------------------------------
    q_obs = np.power(10.0, yv)
    q_for = np.power(10.0, pred_form)
    q_net = np.power(10.0, pred_net)
    regimes = []
    edges = [0, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1]
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (q_obs >= lo) & (q_obs < hi)
        if m.sum() < 5:
            continue
        rtf, rtn = q_for[m] / q_obs[m], q_net[m] / q_obs[m]
        regimes.append({
            "regime_q_norm": f"[{lo:.0e}, {hi:.0e})",
            "n": int(m.sum()),
            "rmse_log10_formule": float(np.sqrt(np.mean((pred_form[m] - yv[m]) ** 2))),
            "rmse_log10_reseau": float(np.sqrt(np.mean((pred_net[m] - yv[m]) ** 2))),
            "dans_x2_pct_formule": float(np.mean((rtf >= 0.5) & (rtf <= 2)) * 100),
            "dans_x2_pct_reseau": float(np.mean((rtn >= 0.5) & (rtn <= 2)) * 100),
            "facteur_p90_formule": float(np.percentile(rtf, 90)),
            "facteur_p90_reseau": float(np.percentile(rtn, 90)),
        })
    report["par_regime"] = regimes

    # --- Concentration de l'erreur ----------------------------------------
    c_net = (q_net - q_obs) ** 2
    c_for = (q_for - q_obs) ** 2
    k = max(1, len(c_net) // 100)
    report["concentration_erreur"] = {
        "part_MSE_reseau_prise_par_1pct_essais": float(np.sort(c_net)[::-1][:k].sum() / c_net.sum() * 100),
        "part_MSE_formule_prise_par_1pct_essais": float(np.sort(c_for)[::-1][:k].sum() / c_for.sum() * 100),
    }

    # --- Stabilite aux graines --------------------------------------------
    stab = []
    for s in (1, 7, 42, 2026, 999):
        n2 = MLPRegressor(
            hidden_layer_sizes=(HIDDEN,), activation="tanh", solver="adam", alpha=ALPHA,
            learning_rate_init=1e-3, max_iter=EPOCHS, tol=1e-8, early_stopping=True,
            validation_fraction=0.15, n_iter_no_change=80, random_state=s,
        )
        n2.fit(Xc_s, y[is_cal])
        mm = metrics(yv, n2.predict(Xv_s))
        stab.append({"graine": s, "rmse_log10": mm["rmse_log10"], "biais_log10": mm["bias_log10"],
                     "r2_log10": mm["r2_log10"]})
    report["stabilite_graines"] = stab

    # --- Export ONNX -------------------------------------------------------
    onnx_path = OUT_DIR / "perceptron_clash.onnx"

    class Perceptron(torch.nn.Module):
        def __init__(self, w1, b1, w2, b2):
            super().__init__()
            self.l1 = torch.nn.Linear(w1.shape[0], w1.shape[1])
            self.l2 = torch.nn.Linear(w2.shape[0], w2.shape[1])
            with torch.no_grad():
                self.l1.weight.copy_(torch.tensor(w1.T, dtype=torch.float32))
                self.l1.bias.copy_(torch.tensor(b1, dtype=torch.float32))
                self.l2.weight.copy_(torch.tensor(w2.T, dtype=torch.float32))
                self.l2.bias.copy_(torch.tensor(b2, dtype=torch.float32))

        def forward(self, x):
            return self.l2(torch.tanh(self.l1(x)))

    w1, b1 = net.coefs_[0], net.intercepts_[0]
    w2, b2 = net.coefs_[1], net.intercepts_[1]
    model = Perceptron(w1, b1, w2, b2).eval()
    dummy = torch.zeros(1, len(FEATURES), dtype=torch.float32)
    torch.onnx.export(
        model, dummy, str(onnx_path),
        input_names=["features_normalisees"],
        output_names=["log10_q_normalise"],
        opset_version=17,
        dynamic_axes={"features_normalisees": {0: "n"}, "log10_q_normalise": {0: "n"}},
    )

    # Verification : le graphe ONNX doit reproduire le modele sklearn.
    import onnxruntime as ort
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    onnx_pred = sess.run(None, {"features_normalisees": Xv_s.astype(np.float32)})[0].ravel()
    delta = float(np.max(np.abs(onnx_pred - pred_net)))

    report["onnx"] = {
        "chemin": str(onnx_path.relative_to(ROOT)),
        "taille_octets": int(onnx_path.stat().st_size),
        "ecart_max_vs_sklearn": delta,
        "entree": "features_normalisees [n, 14] (StandardScaler inclus dans scaler_mean/scale)",
        "sortie": "log10_q_normalise [n, 1]",
        "poids_scaler_mean": scaler.mean_.tolist(),
        "poids_scaler_scale": scaler.scale_.tolist(),
    }

    (OUT_DIR / "perceptron_clash_report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # --- Affichage ---------------------------------------------------------
    v = report["validation"]
    print("=" * 116)
    print("VALIDATION TENUE A PART — split 70/30 par essai, graine", SEED)
    print("=" * 116)
    for name, m in v.items():
        print(f"{name:26s} n={m['n']:5d} RMSE_log={m['rmse_log10']:.4f} biais={m['bias_log10']:+.4f} "
              f"R2={m['r2_log10']:+.4f} SI={m['scatter_index']:.3f} med={m['factor_median']:.2f} "
              f"|x2|={m['within_factor_2_pct']:.1f}%")
    c = report["comparaison"]
    print(f"\nReseau meilleur sur {c['reseau_meilleur_n']}/{v['perceptron_14_20_1']['n']} "
          f"({c['part_reseau_meilleur_pct']:.1f}%) — gain RMSE {c['gain_rmse_log10_pct']:.1f}%")
    print("\n--- par regime ---")
    for r in regimes:
        print(f"  {r['regime_q_norm']:16s} n={r['n']:4d}  RMSE_log f={r['rmse_log10_formule']:.3f} n={r['rmse_log10_reseau']:.3f}  "
              f"|x2| f={r['dans_x2_pct_formule']:4.1f}% n={r['dans_x2_pct_reseau']:4.1f}%")
    ce = report["concentration_erreur"]
    print(f"\n1% des essais portent {ce['part_MSE_reseau_prise_par_1pct_essais']:.1f}% de la MSE reseau "
          f"(vs {ce['part_MSE_formule_prise_par_1pct_essais']:.1f}% formule)")
    print("\n--- stabilite graines ---")
    for s in stab:
        print(f"  graine {s['graine']:5d}  RMSE={s['rmse_log10']:.4f}  biais={s['biais_log10']:+.4f}  R2={s['r2_log10']:+.4f}")
    print(f"\nONNX : {onnx_path.relative_to(ROOT)} ({report['onnx']['taille_octets']} octets) "
          f"— ecart max vs sklearn = {delta:.2e}")


if __name__ == "__main__":
    main()
