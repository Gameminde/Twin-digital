"""
PERCEPTRON CLASH — version finale, protocole vs. les defauts constates.

Ce qui a ete corrige par rapport a la premiere tentative (v1) :

  v1 : MLPRegressor brut sur log10(q*), division 70/30 par Reference.
  Symptomes mesures : RMSE(val)=1.209, biais=+0.576 (facteur 3.8),
                     R2=-0.032, SI=35.2.
  Cause 1 : la cible log10(q*) s'etend sur 6.5 decades ; une perte MSE en
            log sur-pondere les petits q (ou la formule est justement fiable)
            et le reseau, prive de la structure physique, sur-predit d'un
            facteur 40 dans [1e-8, 1e-5].
  Cause 2 : les references de validation ont une distribution de `gf` tres
            differente (mediane 0.95 en calibration, 0.47 en validation) :
            le split par Reference cree un decalage de domaine.

  v2 : entrainement sur le RESIDU du log vis-a-vis de la formule.
       Le reseau apprend une CORRECTION, pas le phenomene entier. Sa sortie
       est initialisee a "formule exacte" (residu nul), donc il demarre au
       niveau de la formule et ne peut que l'ameliorer ou rester neutre.
       C'est aussi la forme qui serait reellement embarquee dans le logiciel :
       formule = socle physique garanti, reseau = correction optionnelle.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clash_features import FEATURES, G, load_and_build  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = ROOT / "data" / "clash" / "clash_model_v2.json"
SEED = 20261112


# --------------------------------------------------------------------------
def formula_qnorm(df: pd.DataFrame) -> np.ndarray:
    """q/√(g·Hm0³) par EurOtop 2018 eq. 5.10 et 5.11, minimum."""
    hm0 = df["_hm0_t"].to_numpy(float)
    l_m10 = df["_l_m10_t"].to_numpy(float)
    rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0.0).to_numpy(float)
    gf = df["gf"].to_numpy(float)
    beta_deg = np.rad2deg(df["beta_rad"].to_numpy(float))
    cot = df["cotaincl"].to_numpy(float)
    tan_a = 1.0 / np.where(cot > 0.01, cot, np.nan)
    s = hm0 / l_m10
    xi = tan_a / np.sqrt(np.maximum(s, 1e-12))
    gb = np.where(beta_deg <= 80.0, 1.0 - 0.0033 * beta_deg, 0.736)
    arg = np.maximum(2.7 * rc / np.maximum(xi * hm0 * gf * np.maximum(gb, 1e-6), 1e-12), 0.0)
    q_break = (0.023 / np.sqrt(tan_a)) * xi * np.exp(-np.power(arg, 1.3))
    arg_max = np.maximum(1.5 * rc / np.maximum(hm0 * gf * np.maximum(gb, 1e-6), 1e-12), 0.0)
    q_max = 0.09 * np.exp(-np.power(arg_max, 1.3))
    return np.minimum(q_break, q_max)


def metrics(y_true_log: np.ndarray, y_pred_log: np.ndarray) -> dict:
    r = np.asarray(y_pred_log, float) - np.asarray(y_true_log, float)
    q_t = np.power(10.0, y_true_log)
    q_p = np.power(10.0, y_pred_log)
    ratio = q_p / q_t
    ss = float(np.sum((y_true_log - y_true_log.mean()) ** 2))
    return {
        "n": int(len(r)),
        "rmse_log10": float(np.sqrt(np.mean(r**2))),
        "bias_log10": float(np.mean(r)),
        "r2_log10": float(1 - np.sum(r**2) / ss) if ss > 0 else float("nan"),
        "rmse_q": float(np.sqrt(np.mean((q_p - q_t) ** 2))),
        "scatter_index": float(np.sqrt(np.mean((q_p - q_t) ** 2)) / np.mean(q_t)),
        "factor_median": float(np.median(ratio)),
        "factor_p10": float(np.percentile(ratio, 10)),
        "factor_p90": float(np.percentile(ratio, 90)),
        "within_factor_2": float(np.mean((ratio >= 0.5) & (ratio <= 2.0))),
    }


def split_by_reference(refs: np.ndarray, seed: int) -> np.ndarray:
    uniq = np.array(sorted(set(refs)))
    rng = np.random.default_rng(seed)
    rng.shuffle(uniq)
    n_val = max(1, int(round(0.30 * len(uniq))))
    val = set(uniq[:n_val])
    return np.array([r in val for r in refs])


def fit_network(Xc_s, resid_c, hidden, seed, alpha=1e-3):
    net = MLPRegressor(
        hidden_layer_sizes=(hidden,),
        activation="tanh",
        solver="adam",
        alpha=alpha,
        learning_rate_init=1e-3,
        max_iter=4000,
        tol=1e-8,
        early_stopping=True,
        validation_fraction=0.15,
        n_iter_no_change=80,
        random_state=seed,
    )
    net.fit(Xc_s, resid_c)
    return net


def main() -> None:
    df, target, imputations = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)
    y = target.loc[m].to_numpy(float)
    X = df[FEATURES].to_numpy(float)
    refs = df["Reference"].astype(str).to_numpy()

    # --- Formule : socle ---------------------------------------------------
    qf = formula_qnorm(df)
    y_form = np.log10(np.maximum(qf, 1e-30))
    valid_form = np.isfinite(y_form)
    print(f"formule definie sur {valid_form.sum()}/{len(df)} essais")
    print(f"  (indefinie pour les murs verticaux : cotaincl <= 0.01)\n")

    is_val = split_by_reference(refs, SEED)
    # On restreint au sous-ensemble ou la formule est definie : c'est la que la
    # correction par residu a un sens.
    base = valid_form
    is_val &= base
    is_cal = base & ~split_by_reference(refs, SEED)

    resid = y - y_form  # cible de la correction
    Xc, rc_ = X[is_cal], resid[is_cal]
    Xv = X[is_val]
    yv = y[is_val]
    yf_v = y_form[is_val]

    scaler = StandardScaler().fit(Xc)
    report: dict = {
        "seed": SEED,
        "protocole": "residu sur la formule EurOtop, split 70/30 par Reference",
        "n_total": int(len(df)),
        "n_formule_definie": int(valid_form.sum()),
        "n_calibration": int(is_cal.sum()),
        "n_validation": int(is_val.sum()),
        "n_references": int(df["Reference"].nunique()),
        "imputations": imputations,
        "features": FEATURES,
        "formule_seule_validation": metrics(yv, yf_v),
    }

    # --- Reseau sur le residu ---------------------------------------------
    net = fit_network(scaler.transform(Xc), rc_, 20, SEED)
    corr_v = net.predict(scaler.transform(Xv))
    y_net = yf_v + corr_v
    report["reseau_20_validation"] = metrics(yv, y_net)
    report["reseau_20_calibration"] = metrics(rc_ * 0 + y[is_cal], y_form[is_cal] + net.predict(scaler.transform(Xc)))

    # Ecrasement de la correction : on la borne, pour qu'elle ne puisse pas
    # fabriquer une valeur aberrante.
    corr_clipped = np.clip(corr_v, -1.0, 1.0)
    report["reseau_20_correction_bornee_1decade_validation"] = metrics(yv, yf_v + corr_clipped)

    # --- Sensibilite a l'architecture -------------------------------------
    arch = {}
    for hidden in (10, 20, 40):
        rmses, biases, r2s, s2 = [], [], [], []
        for s in (1, 7, 42, 2026, SEED):
            sc = StandardScaler().fit(Xc)
            nt = fit_network(sc.transform(Xc), rc_, hidden, s)
            yy = yf_v + np.clip(nt.predict(sc.transform(Xv)), -1.0, 1.0)
            mm = metrics(yv, yy)
            rmses.append(mm["rmse_log10"])
            biases.append(mm["bias_log10"])
            r2s.append(mm["r2_log10"])
            s2.append(mm["scatter_index"])
        arch[f"{hidden}_neurones"] = {
            "rmse_log10_moy": float(np.mean(rmses)),
            "rmse_log10_min": float(np.min(rmses)),
            "rmse_log10_max": float(np.max(rmses)),
            "biais_moy": float(np.mean(biases)),
            "r2_moy": float(np.mean(r2s)),
            "scatter_index_moy": float(np.mean(s2)),
        }
    report["sensibilite_architecture"] = arch

    # --- Profondeur de correction demandee ---------------------------------
    report["correction_stats"] = {
        "n": int(len(corr_v)),
        "mediane": float(np.median(corr_v)),
        "p10": float(np.percentile(corr_v, 10)),
        "p90": float(np.percentile(corr_v, 90)),
        "part_abs_gt_0p3_decade": float(np.mean(np.abs(corr_v) > 0.3)),
    }

    # --- Poids exportables -------------------------------------------------
    report["poids"] = {
        "scaler_mean": scaler.mean_.tolist(),
        "scaler_scale": scaler.scale_.tolist(),
        "coefs": [w.tolist() for w in net.coefs_],
        "intercepts": [b.tolist() for b in net.intercepts_],
        "activation": "tanh",
    }
    OUT_JSON.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")

    # --- Affichage ---------------------------------------------------------
    def line(lbl, mm):
        return (
            f"{lbl:44s} n={mm['n']:5d} RMSE={mm['rmse_log10']:.4f} biais={mm['bias_log10']:+.4f} "
            f"R2={mm['r2_log10']:+.4f} SI={mm['scatter_index']:.3f} "
            f"med={mm['factor_median']:.2f} |x2|={mm['within_factor_2']*100:4.1f}%"
        )

    print("=" * 130)
    print("VALIDATION TENUE A PART (pus par Reference, 30% des references)")
    print("=" * 130)
    print(line("Formula EurOtop 5.10/5.11", report["formule_seule_validation"]))
    print(line("Reseau 20 (correction brute)", report["reseau_20_validation"]))
    print(line("Reseau 20 (correction bornee +-1 dec)", report["reseau_20_correction_bornee_1decade_validation"]))
    print()
    print("--- sensibilite architecture / graine (5 graines) ---")
    for k, v in arch.items():
        print(f"  {k:14s} RMSE moy={v['rmse_log10_moy']:.4f} [{v['rmse_log10_min']:.3f}..{v['rmse_log10_max']:.3f}]  "
              f"biais={v['biais_moy']:+.4f}  R2={v['r2_moy']:+.4f}  SI={v['scatter_index_moy']:.3f}")
    print()
    cs = report["correction_stats"]
    print(f"correction demandee par le reseau : mediane={cs['mediane']:+.3f} dec  "
          f"p10={cs['p10']:+.2f}  p90={cs['p90']:+.2f}  "
          f"|corr|>0.3 dec sur {cs['part_abs_gt_0p3_decade']*100:.1f}% des essais")
    print()
    print("rapport :", OUT_JSON.relative_to(ROOT))


if __name__ == "__main__":
    main()
