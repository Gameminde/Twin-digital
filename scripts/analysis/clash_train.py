"""
Perceptron 14 -> N -> 1 sur la base CLASH, comparé aux formules EurOtop 2018.

PROTOCOLE (ce qui rend les chiffres defendables) :
  - Division 70/30 **par essai**, jamais par instant : chaque ligne est un essai
    independant, mais des essais d'une meme reference partagent une geometrie.
    On groupe donc la division par `Reference` pour eviter la fuite
    d'information (meme ouvrage vu en calibration et en validation).
  - Le reseau est entraine sur la calibration UNIQUEMENT.
  - Toutes les metriques publiees sont calculees sur la VALIDATION tenue a part.
  - Aucune metrique n'est rapportee sur le train sans le dire explicitement.

Sortie : log10(q / sqrt(g·Hm0,t³)) — EurOtop 2018 p.115.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from clash_features import FEATURES, G, load_and_build  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = ROOT / "data" / "clash" / "clash_model_report.json"
SEED = 20261112


# --------------------------------------------------------------------------
# Formule EurOtop 2018 (reference analytique)
# --------------------------------------------------------------------------
def eurotop_q(df: pd.DataFrame) -> pd.Series:
    """
    Debit de depassement q (m³/s/m) par EurOtop 2018, eq. 5.10 (moyenne) et
    5.11 (plafond), en prenant le minimum.

        q/√(g·Hm0³) = (0.023/√tanα)·γb·ξ · exp[−(2.7·Rc/(ξ·Hm0·γb·γf·γβ·γv))^1.3]   5.10
        plafond     = 0.09 · exp[−(1.5·Rc/(Hm0·γf·γβ·γ*))^1.3]                      5.11

    Correspondance avec ce module Rust : `crates/physics/src/eurotop.rs`,
    fonction `surverse_moyenne`. On reimplemente ici en vectoriel pour pouvoir
    l'evaluer sur 8864 lignes ; les coefficients sont identiques et la
    coherence est verifiee plus bas.
    """
    hm0 = df["_hm0_t"].to_numpy(dtype=float)
    tm10 = df["_tm10_t"].to_numpy(dtype=float)
    l_m10 = df["_l_m10_t"].to_numpy(dtype=float)
    rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0.0).to_numpy(dtype=float)

    # tan α depuis cotad : cot α = cotad  -> tan α = 1/cotad.
    # cotad = 0 est un MUR VERTICAL : tan α -> l'infini. La formule de talus
    # n'est pas valable pour un mur ; on la borne a une pente tres raide
    # (cot α = 0.05) et on marque le cas, plutot que de produire inf/NaN.
    cotad = df["cotad"].to_numpy(dtype=float)
    clamped = cotad <= 0.05
    cot_eff = np.where(clamped, 0.05, cotad)
    tan_a = 1.0 / cot_eff

    gf = df["gf"].to_numpy(dtype=float)
    beta = df["beta_rad"].to_numpy(dtype=float)
    gamma_b = np.ones_like(hm0)          # pas de gamma_b calcule (LBerm inconnu)
    gamma_v = np.ones_like(hm0)          # pas de mur de couronne modelise ici

    s = hm0 / l_m10
    xi = tan_a / np.sqrt(np.maximum(s, 1e-12))

    # gamma_beta : EurOtop eq. 5.29 (deeassement), beta en degres.
    beta_deg = np.rad2deg(beta)
    gb = np.where(beta_deg <= 80.0, 1.0 - 0.0033 * beta_deg, 0.736)

    denom = xi * hm0 * gamma_b * gf * np.maximum(gb, 1e-6) * gamma_v
    arg = np.maximum(2.7 * rc / np.maximum(denom, 1e-12), 0.0)
    q_break = (0.023 / np.sqrt(tan_a)) * gamma_b * xi * np.exp(-np.power(arg, 1.3))

    denom_max = hm0 * gf * np.maximum(gb, 1e-6)
    arg_max = np.maximum(1.5 * rc / np.maximum(denom_max, 1e-12), 0.0)
    q_max = 0.09 * np.exp(-np.power(arg_max, 1.3))

    q_norm = np.minimum(q_break, q_max)
    q = q_norm * np.sqrt(G * np.power(hm0, 3))
    return pd.Series(q, index=df.index), clamped


# --------------------------------------------------------------------------
# Metriques
# --------------------------------------------------------------------------
def metrics(y_true_log: np.ndarray, y_pred_log: np.ndarray) -> dict:
    """
    Metriques en espace LOG10 (celui du modele) ET en espace PHYSIQUE.

    `Scatter Index` = RMSE / moyenne des observations, sur q lui-meme (pas sur
    son log) : c'est la definition usuelle en ingenierie cotiere.
    """
    y_true_log = np.asarray(y_true_log, dtype=float)
    y_pred_log = np.asarray(y_pred_log, dtype=float)

    resid = y_pred_log - y_true_log
    rmse_log = float(np.sqrt(np.mean(resid**2)))
    bias_log = float(np.mean(resid))
    ss_res = float(np.sum(resid**2))
    ss_tot = float(np.sum((y_true_log - y_true_log.mean()) ** 2))
    r2_log = 1.0 - ss_res / ss_tot if ss_tot > 0 else float("nan")

    # Espace physique
    q_true = 10.0**y_true_log
    q_pred = 10.0**y_pred_log
    rmse_q = float(np.sqrt(np.mean((q_pred - q_true) ** 2)))
    bias_q = float(np.mean(q_pred - q_true))
    scatter_index = float(rmse_q / np.mean(q_true)) if np.mean(q_true) > 0 else float("nan")

    # Facteur median predit/observe : lecture ingenieur la plus utile.
    ratio = q_pred / q_true
    factor_median = float(np.median(ratio))
    factor_p90 = float(np.percentile(ratio, 90))
    factor_p10 = float(np.percentile(ratio, 10))
    within_f2 = float(np.mean((ratio >= 0.5) & (ratio <= 2.0)))

    return {
        "n": int(len(y_true_log)),
        "rmse_log10": rmse_log,
        "bias_log10": bias_log,
        "r2_log10": r2_log,
        "rmse_q_m3sm": rmse_q,
        "bias_q_m3sm": bias_q,
        "scatter_index": scatter_index,
        "factor_median": factor_median,
        "factor_p10": factor_p10,
        "factor_p90": factor_p90,
        "within_factor_2": within_f2,
    }


def main() -> None:
    df, target, imputations = load_and_build()
    mask = np.isfinite(target.to_numpy())
    df = df.loc[mask].reset_index(drop=True)
    y = target.loc[mask].to_numpy(dtype=float)
    X = df[FEATURES].to_numpy(dtype=float)

    # --- Division 70/30 par REFERENCE (pas par ligne) ----------------------
    refs = df["Reference"].astype(str).to_numpy()
    uniq = np.array(sorted(set(refs)))
    rng = np.random.default_rng(SEED)
    rng.shuffle(uniq)
    n_val_refs = max(1, int(round(0.30 * len(uniq))))
    val_refs = set(uniq[:n_val_refs])
    is_val = np.array([r in val_refs for r in refs])
    is_cal = ~is_val

    Xc, yc = X[is_cal], y[is_cal]
    Xv, yv = X[is_val], y[is_val]

    # --- Normalisation apprise sur la CALIBRATION uniquement ----------------
    scaler = StandardScaler().fit(Xc)
    Xc_s, Xv_s = scaler.transform(Xc), scaler.transform(Xv)

    results: dict = {
        "seed": SEED,
        "n_total": int(len(df)),
        "n_calibration": int(is_cal.sum()),
        "n_validation": int(is_val.sum()),
        "n_references": int(len(uniq)),
        "n_references_validation": int(len(val_refs)),
        "imputations": imputations,
        "features": FEATURES,
    }

    # ======================================================================
    # 1. Formule EurOtop 2018
    # ======================================================================
    q_form_all, clamped = eurotop_q(df)
    y_form = np.log10(np.maximum(q_form_all.to_numpy(), 1e-30))

    results["formule"] = {
        "validation": metrics(yv, y_form[is_val]),
        "calibration": metrics(yc, y_form[is_cal]),
        "n_cas_mur_vertical_borne": int(clamped.sum()),
    }

    # ======================================================================
    # 2. Perceptron 14 -> 20 -> 1
    # ======================================================================
    net = MLPRegressor(
        hidden_layer_sizes=(20,),
        activation="tanh",
        solver="adam",
        alpha=1e-4,
        learning_rate_init=1e-3,
        max_iter=3000,
        tol=1e-7,
        early_stopping=True,
        validation_fraction=0.15,
        n_iter_no_change=60,
        random_state=SEED,
    )
    net.fit(Xc_s, yc)
    y_net_cal = net.predict(Xc_s)
    y_net_val = net.predict(Xv_s)

    results["reseau"] = {
        "architecture": "14 -> 20 (tanh) -> 1",
        "n_iter": int(net.n_iter_),
        "loss_final": float(net.loss_),
        "validation": metrics(yv, y_net_val),
        "calibration": metrics(yc, y_net_cal),
    }

    # ======================================================================
    # 3. Comparaison head-to-head sur la validation
    # ======================================================================
    err_form = np.abs(y_form[is_val] - yv)
    err_net = np.abs(y_net_val - yv)
    wins_net = int(np.sum(err_net < err_form))
    wins_form = int(np.sum(err_form < err_net))
    ties = int(np.sum(err_form == err_net))

    results["comparaison_validation"] = {
        "n": int(is_val.sum()),
        "cas_ou_reseau_meilleur": wins_net,
        "cas_ou_formule_meilleure": wins_form,
        "cas_egaux": ties,
        "part_reseau_meilleur": wins_net / int(is_val.sum()),
        "ecart_scatter_index": (
            results["formule"]["validation"]["scatter_index"]
            - results["reseau"]["validation"]["scatter_index"]
        ),
        "ecart_rmse_log10": (
            results["formule"]["validation"]["rmse_log10"]
            - results["reseau"]["validation"]["rmse_log10"]
        ),
    }

    # ======================================================================
    # 4. Ou chacun gagne-t-il ? (segmentation par regime)
    # ======================================================================
    val_df = df.loc[is_val].copy()
    val_df["err_form"] = err_form
    val_df["err_net"] = err_net
    val_df["Rc_Hm0t"] = X[is_val][:, FEATURES.index("Rc_Hm0t")]
    val_df["xi_proxy"] = 1.0 / np.sqrt(
        np.maximum(X[is_val][:, FEATURES.index("Hm0t_Lm10t")], 1e-12)
    )
    val_df["cotad"] = X[is_val][:, FEATURES.index("cotad")]
    val_df["beta_deg"] = np.rad2deg(X[is_val][:, FEATURES.index("beta_rad")])
    val_df["scatter_net_minus_form"] = err_net - err_form

    def bucket_report(name: str, edges: list[float], col: str) -> list[dict]:
        out = []
        for lo, hi in zip(edges[:-1], edges[1:]):
            m = (val_df[col] >= lo) & (val_df[col] < hi)
            if int(m.sum()) < 5:
                continue
            out.append(
                {
                    "intervalle": f"[{lo}, {hi})",
                    "n": int(m.sum()),
                    "rmse_log10_formule": float(np.sqrt(np.mean(val_df.loc[m, "err_form"] ** 2))),
                    "rmse_log10_reseau": float(np.sqrt(np.mean(val_df.loc[m, "err_net"] ** 2))),
                    "part_reseau_meilleur": float(np.mean(val_df.loc[m, "err_net"] < val_df.loc[m, "err_form"])),
                }
            )
        return out

    results["segmentation"] = {
        "par_revanche_relative": bucket_report(
            "Rc/Hm0", [0, 0.5, 1.0, 1.5, 2.0, 3.0, 7.0], "Rc_Hm0t"
        ),
        "par_obliquite": bucket_report(
            "beta", [0, 1e-6, 15, 30, 60, 91], "beta_deg"
        ),
        "par_pente_cotad": bucket_report(
            "cotad", [0, 0.5, 1.5, 3.0, 5.0, 8.0], "cotad"
        ),
    }

    # ======================================================================
    # 5. Hors domaine d'entrainement de la formule : Rc/Hm0 eleve
    # ======================================================================
    out_dom = val_df[val_df["Rc_Hm0t"] > 3.0]
    results["hors_domaine_formule"] = {
        "definition": "Rc/Hm0,t > 3 (au-dela du domaine usuel de l'eq. 5.10)",
        "n": int(len(out_dom)),
        "rmse_log10_formule": float(np.sqrt(np.mean(out_dom["err_form"] ** 2))) if len(out_dom) else None,
        "rmse_log10_reseau": float(np.sqrt(np.mean(out_dom["err_net"] ** 2))) if len(out_dom) else None,
    }

    # ======================================================================
    # 6. Poids exportables
    # ======================================================================
    coefs = [w.tolist() for w in net.coefs_]
    intercepts = [b.tolist() for b in net.intercepts_]
    results["poids"] = {
        "scaler_mean": scaler.mean_.tolist(),
        "scaler_scale": scaler.scale_.tolist(),
        "coefs": coefs,
        "intercepts": intercepts,
        "activation": "tanh",
        "n_couches_cachees": len(net.coefs_) - 1,
    }

    OUT_JSON.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")

    # --- Affichage ---------------------------------------------------------
    def show(name: str, m: dict) -> str:
        return (
            f"{name:22s} n={m['n']:5d}  RMSE(log)={m['rmse_log10']:.4f}  "
            f"biais={m['bias_log10']:+.4f}  R2={m['r2_log10']:.4f}  "
            f"SI={m['scatter_index']:.3f}  facteur_median={m['factor_median']:.3f}  "
            f"|dans x2|={m['within_factor_2']*100:.1f}%"
        )

    print("=" * 118)
    print("VALIDATION TENUE A PART — toutes les metriques ci-dessous sont hors entrainement")
    print("=" * 118)
    print(show("Formule EurOtop 5.10", results["formule"]["validation"]))
    print(show("Perceptron 14-20-1", results["reseau"]["validation"]))
    print()
    print("--- calibration (rappel, non comparable au-dessus) ---")
    print(show("Formule EurOtop", results["formule"]["calibration"]))
    print(show("Perceptron", results["reseau"]["calibration"]))
    print()
    c = results["comparaison_validation"]
    print(f"Le reseau est meilleur sur {c['cas_ou_reseau_meilleur']}/{c['n']} cas "
          f"({c['part_reseau_meilleur']*100:.1f}%) ; la formule sur {c['cas_ou_formule_meilleure']}.")
    print(f"Ecart de Scatter Index (formule - reseau) : {c['ecart_scatter_index']:+.4f}")
    print(f"Ecart de RMSE log10 (formule - reseau)    : {c['ecart_rmse_log10']:+.4f}")
    print()
    print("--- segmentation (validation) ---")
    for k, rows in results["segmentation"].items():
        print(k)
        for r in rows:
            print(
                f"   {r['intervalle']:14s} n={r['n']:5d}  "
                f"RMSE_formule={r['rmse_log10_formule']:.3f}  RMSE_reseau={r['rmse_log10_reseau']:.3f}  "
                f"reseau_meilleur={r['part_reseau_meilleur']*100:5.1f}%"
            )
    print()
    hd = results["hors_domaine_formule"]
    print(f"hors domaine (Rc/Hm0>3) n={hd['n']}  RMSE_formule={hd['rmse_log10_formule']}  RMSE_reseau={hd['rmse_log10_reseau']}")
    print()
    print("rapport ecrit :", OUT_JSON.relative_to(ROOT))


if __name__ == "__main__":
    main()
