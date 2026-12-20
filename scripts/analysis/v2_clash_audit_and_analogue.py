"""
Wave 1 Non-Destructive Audit & Benchmark (CLASH):
  Part A: Reproduce clash_model_v2.json (R2=-0.3268, b2=+0.6674) & verify clash_residual.onnx + perceptron_clash.onnx.
          Decompose root causes (1e-30 tail collapse, domain shift across Reference split, omitted gamma_b/gamma_f_mod/gamma_v, row vs ref split leakage).
  Part B: Benchmark pure EurOtop 2018 equations (slope Eq 5.10/5.11/5.29/6.7/5.45 + steep Eq 5.18 + vertical Ch.7 Eq 7.1/7.4/7.5/7.7/7.8/7.16-7.19 + overflow Eq 5.20)
          across ALL 8,864 clean rows broken down by structure family (smooth, rubble, vertical, steep, oblique b>0 & angle bins, shallow toe, bermed, WF>0).
  Part C: Design & benchmark a provably leak-free Empirical CLASH Analogue Matcher under BOTH:
          (1) Exact SEED=20261112 70/30 Reference split (100% comparable to clash_model_v2.json),
          (2) Full 158-fold Leave-One-Reference-Out (LORO) cross-validation over all 8,864 clean CLASH rows,
          with quantile calibration ([q10, q90], [q25, q75]), distance OOD envelope, latency & Rust Wave 2 JSON sizing.
"""
from __future__ import annotations

import hashlib
import json
import sys
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
import pandas as pd
from sklearn.preprocessing import RobustScaler, StandardScaler

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "analysis"))
from clash_features import FEATURES, G, load_and_build  # noqa: E402

SEED = 20261112


def v2_formula_qnorm(df: pd.DataFrame) -> np.ndarray:
    """q/sqrt(g*Hm0^3) par EurOtop 2018 eq. 5.10 et 5.11, minimum."""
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


def v2_metrics(y_true_log: np.ndarray, y_pred_log: np.ndarray) -> dict:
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

MODEL_V2_JSON = ROOT / "data" / "clash" / "clash_model_v2.json"
RESIDUAL_ONNX = ROOT / "data" / "clash" / "clash_residual.onnx"
PERCEPTRON_ONNX = ROOT / "data" / "clash" / "perceptron_clash.onnx"
PERCEPTRON_REPORT = ROOT / "data" / "clash" / "perceptron_clash_report.json"
OUT_JSON = ROOT / "scripts" / "analysis" / "v2_clash_audit_report.json"


def extended_metrics(
    y_true_log: np.ndarray,
    y_pred_log: np.ndarray,
    q_lo_log: np.ndarray | None = None,
    q_hi_log: np.ndarray | None = None,
    q25_log: np.ndarray | None = None,
    q75_log: np.ndarray | None = None,
) -> dict:
    mask = np.isfinite(y_true_log) & np.isfinite(y_pred_log)
    yt = np.asarray(y_true_log[mask], float)
    yp = np.asarray(y_pred_log[mask], float)
    n = int(len(yt))
    if n == 0:
        return {"n": 0}
    r = yp - yt
    ss = float(np.sum((yt - yt.mean()) ** 2))
    qt = np.power(10.0, yt)
    qp = np.power(10.0, np.clip(yp, -30.0, 5.0))
    ratio = qp / qt
    mean_qt = float(np.mean(qt))
    out = {
        "n": n,
        "rmse_log10": float(np.sqrt(np.mean(r**2))),
        "mae_log10": float(np.mean(np.abs(r))),
        "bias_log10": float(np.mean(r)),
        "median_err_log10": float(np.median(r)),
        "r2_log10": float(1.0 - np.sum(r**2) / ss) if ss > 0 else None,
        "scatter_index": float(np.sqrt(np.mean((qp - qt) ** 2)) / mean_qt) if mean_qt > 0 else None,
        "factor_median": float(np.median(ratio)),
        "factor_p10": float(np.percentile(ratio, 10)),
        "factor_p90": float(np.percentile(ratio, 90)),
        "within_factor_2": float(np.mean((ratio >= 0.5) & (ratio <= 2.0))),
        "within_factor_3": float(np.mean((ratio >= 1.0 / 3.0) & (ratio <= 3.0))),
        "within_factor_5": float(np.mean((ratio >= 0.2) & (ratio <= 5.0))),
        "within_factor_10": float(np.mean((ratio >= 0.1) & (ratio <= 10.0))),
        "pct_pred_below_1e12": float(np.mean(yp <= -12.0)),
        "pct_pred_at_1e30_floor": float(np.mean(yp <= -29.99)),
    }
    if q_lo_log is not None and q_hi_log is not None:
        lo = q_lo_log[mask]
        hi = q_hi_log[mask]
        valid_band = np.isfinite(lo) & np.isfinite(hi)
        if valid_band.any():
            out["cov_10_90"] = float(np.mean((yt[valid_band] >= lo[valid_band]) & (yt[valid_band] <= hi[valid_band])))
            out["width_10_90_med_dec"] = float(np.median(hi[valid_band] - lo[valid_band]))
    if q25_log is not None and q75_log is not None:
        q25 = q25_log[mask]
        q75 = q75_log[mask]
        valid_iqr = np.isfinite(q25) & np.isfinite(q75)
        if valid_iqr.any():
            out["cov_25_75"] = float(np.mean((yt[valid_iqr] >= q25[valid_iqr]) & (yt[valid_iqr] <= q75[valid_iqr])))
            out["width_25_75_med_dec"] = float(np.median(q75[valid_iqr] - q25[valid_iqr]))
    return out


def make_subset_masks(df: pd.DataFrame) -> dict[str, np.ndarray]:
    b_raw = pd.to_numeric(df["b"], errors="coerce").to_numpy(float)
    b_deg = np.rad2deg(df["beta_rad"].to_numpy(float))
    cotad = df["cotad"].to_numpy(float)
    gf = df["gf"].to_numpy(float)
    ht_hm0 = df["ht_Hm0t"].to_numpy(float)
    B = pd.to_numeric(df["B"], errors="coerce").fillna(0.0).to_numpy(float)
    Rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0.0).to_numpy(float)
    Ac = pd.to_numeric(df["Ac"], errors="coerce").fillna(0.0).to_numpy(float)
    RF = pd.to_numeric(df["RF"], errors="coerce").fillna(4.0).to_numpy(float)
    CF = pd.to_numeric(df["CF"], errors="coerce").fillna(4.0).to_numpy(float)
    WF = (4.0 - RF) * (4.0 - CF)

    masks = {
        "all": np.ones(len(df), dtype=bool),
        "wf_gt_0": WF > 0,
        "rf4_or_cf4": WF <= 0,
        "rc_ge_0": Rc >= 0.0,
        "rc_lt_0_submerged": Rc < 0.0,
        "smooth_slope": (cotad > 0.5) & (gf >= 0.95),
        "rubble_slope": (cotad > 0.5) & (gf < 0.95),
        "steep_0p05_to_0p5": (cotad > 0.05) & (cotad <= 0.5),
        "vertical_cotad_le_0p05": cotad <= 0.05,
        "normal_b_eq_0": b_deg == 0.0,
        "oblique_b_gt_0": np.isfinite(b_raw) & (b_raw > 0.0),
        "oblique_0_15": np.isfinite(b_raw) & (b_raw > 0.0) & (b_raw <= 15.0),
        "oblique_15_30": np.isfinite(b_raw) & (b_raw > 15.0) & (b_raw <= 30.0),
        "oblique_30_45": np.isfinite(b_raw) & (b_raw > 30.0) & (b_raw <= 45.0),
        "oblique_45_60": np.isfinite(b_raw) & (b_raw > 45.0) & (b_raw <= 60.0),
        "oblique_gt_60": np.isfinite(b_raw) & (b_raw > 60.0),
        "oblique_smooth": np.isfinite(b_raw) & (b_raw > 0.0) & (cotad > 0.5) & (gf >= 0.95),
        "oblique_rubble": np.isfinite(b_raw) & (b_raw > 0.0) & (cotad > 0.5) & (gf < 0.95),
        "oblique_vertical": np.isfinite(b_raw) & (b_raw > 0.0) & (cotad <= 0.05),
        "shallow_toe_le_1p5": ht_hm0 <= 1.5,
        "interm_toe_1p5_to_3": (ht_hm0 > 1.5) & (ht_hm0 <= 3.0),
        "deep_toe_gt_3": ht_hm0 > 3.0,
        "bermed_B_gt_0": B > 0.0,
        "unbermed_B_eq_0": B <= 0.0,
        "crown_wall_Ac_lt_Rc": (Ac < Rc) & (Rc > 0.0),
    }
    return masks


def subset_breakdown(
    df: pd.DataFrame,
    y_true: np.ndarray,
    y_pred: np.ndarray,
    masks: dict[str, np.ndarray],
    q_lo: np.ndarray | None = None,
    q_hi: np.ndarray | None = None,
    q25: np.ndarray | None = None,
    q75: np.ndarray | None = None,
) -> dict[str, dict]:
    out = {}
    for name, m in masks.items():
        idx = m & np.isfinite(y_pred)
        if not idx.any():
            out[name] = {"n_total_subset": int(m.sum()), "n": 0}
            continue
        em = extended_metrics(y_true[idx], y_pred[idx],
                              q_lo[idx] if q_lo is not None else None,
                              q_hi[idx] if q_hi is not None else None,
                              q25[idx] if q25 is not None else None,
                              q75[idx] if q75 is not None else None)
        em["n_total_subset"] = int(m.sum())
        out[name] = em
    return out


# ---------------------------------------------------------------------------
# PART A: Reproduce clash_model_v2.json & diagnose root failure mechanisms
# ---------------------------------------------------------------------------
def audit_failed_onnx(df: pd.DataFrame, y: np.ndarray) -> dict:
    if not (RESIDUAL_ONNX.exists() and MODEL_V2_JSON.exists()):
        return {"skipped": "historical ONNX files deleted in Wave 2A cleanup"}
    model_v2 = json.loads(MODEL_V2_JSON.read_text(encoding="utf-8"))
    onnx_bytes = RESIDUAL_ONNX.read_bytes()
    onnx_sha256 = hashlib.sha256(onnx_bytes).hexdigest()

    X = df[FEATURES].to_numpy(float)
    refs = df["Reference"].astype(str).to_numpy()
    qf = v2_formula_qnorm(df)
    y_form = np.log10(np.maximum(qf, 1e-30))
    valid_form = np.isfinite(y_form)

    is_val_raw = split_by_reference(refs, SEED)
    is_val = valid_form & is_val_raw
    is_cal = valid_form & (~is_val_raw)

    # Run actual ONNX graph via onnxruntime
    sess = ort.InferenceSession(str(RESIDUAL_ONNX), providers=["CPUExecutionProvider"])
    in_name = sess.get_inputs()[0].name
    corr_onnx = sess.run(None, {in_name: X.astype(np.float32)})[0].reshape(-1).astype(float)

    # Compare ONNX vs JSON MLP manual evaluation
    sc_mean = np.array(model_v2["poids"]["scaler_mean"], float)
    sc_scale = np.array(model_v2["poids"]["scaler_scale"], float)
    W1 = np.array(model_v2["poids"]["coefs"][0], float)
    b1 = np.array(model_v2["poids"]["intercepts"][0], float)
    W2 = np.array(model_v2["poids"]["coefs"][1], float)
    b2 = np.array(model_v2["poids"]["intercepts"][1], float)
    z = np.tanh(((X - sc_mean) / sc_scale) @ W1 + b1)
    corr_json = (z @ W2 + b2).reshape(-1)
    max_diff_onnx_json = float(np.max(np.abs(corr_onnx - corr_json)))

    m_form_val = v2_metrics(y[is_val], y_form[is_val])
    m_net_val = v2_metrics(y[is_val], y_form[is_val] + corr_onnx[is_val])
    m_net_cal = v2_metrics(y[is_cal], y_form[is_cal] + corr_onnx[is_cal])

    # Decompose why R2 = -0.3268 & b2 = +0.6674
    resid_cal = y[is_cal] - y_form[is_cal]
    resid_val = y[is_val] - y_form[is_val]
    sq_err_val_form = (y_form[is_val] - y[is_val]) ** 2
    ss_tot_val = float(np.sum((y[is_val] - y[is_val].mean()) ** 2))

    # Tail clamp sensitivity (-30 vs experimental -8 vs removing qf < 1e-12)
    qf_v = qf[is_val]
    y_form_floor10 = np.log10(np.maximum(qf_v, 1e-10))
    y_form_floor8 = np.log10(np.maximum(qf_v, 1e-8))
    no_tail_mask = qf_v >= 1e-8

    # Top error contributors on validation
    order_err = np.argsort(-sq_err_val_form)
    top1pct_n = max(1, int(np.ceil(0.01 * len(sq_err_val_form))))
    top5pct_n = max(1, int(np.ceil(0.05 * len(sq_err_val_form))))
    pct_mse_top1 = float(np.sum(sq_err_val_form[order_err[:top1pct_n]]) / np.sum(sq_err_val_form))
    pct_mse_top5 = float(np.sum(sq_err_val_form[order_err[:top5pct_n]]) / np.sum(sq_err_val_form))
    worst_examples = []
    val_indices = np.where(is_val)[0]
    for idx in order_err[:8]:
        row_i = df.iloc[val_indices[idx]]
        worst_examples.append({
            "Name": str(row_i["Name"]),
            "Reference": str(row_i["Reference"]),
            "Rc_Hm0t": float(row_i["Rc_Hm0t"]),
            "gf": float(row_i["gf"]),
            "cotad": float(row_i["cotad"]),
            "cotaincl": float(row_i["cotaincl"]),
            "b_deg": float(np.rad2deg(row_i["beta_rad"])),
            "B_Lm10t": float(row_i["B_Lm10t"]),
            "y_true": float(y[val_indices[idx]]),
            "y_form_raw": float(y_form[val_indices[idx]]),
            "corr_onnx": float(corr_onnx[val_indices[idx]]),
            "sq_err": float(sq_err_val_form[idx]),
        })

    # Feature distribution shift cal vs val
    shift = {}
    for col in FEATURES + ["target"]:
        vc = df.loc[is_cal, col].to_numpy(float)
        vv = df.loc[is_val, col].to_numpy(float)
        shift[col] = {
            "cal_mean": float(np.mean(vc)),
            "val_mean": float(np.mean(vv)),
            "cal_med": float(np.median(vc)),
            "val_med": float(np.median(vv)),
            "cal_p10": float(np.percentile(vc, 10)),
            "val_p10": float(np.percentile(vv, 10)),
            "cal_p90": float(np.percentile(vc, 90)),
            "val_p90": float(np.percentile(vv, 90)),
        }

    # Check cotaincl exclusions (why 8864 -> 7454 = 1410 excluded)
    cotaincl_orig = pd.to_numeric(df["cotaincl"], errors="coerce").to_numpy(float)
    cotad_arr = df["cotad"].to_numpy(float)

    # Also evaluate perceptron_clash.onnx (note its leakage report vs ref split!)
    perc_rep = json.loads(PERCEPTRON_REPORT.read_text(encoding="utf-8")) if PERCEPTRON_ONNX.exists() else {}
    perc_val_check = {}
    if PERCEPTRON_ONNX.exists():
        psess = ort.InferenceSession(str(PERCEPTRON_ONNX), providers=["CPUExecutionProvider"])
        pin = psess.get_inputs()[0].name
        # perceptron_clash.onnx expects already standardized features using its saved weights
        pm = np.array(perc_rep["onnx"]["poids_scaler_mean"], float)
        ps = np.array(perc_rep["onnx"]["poids_scaler_scale"], float)
        Xs = ((X - pm) / ps).astype(np.float32)
        yp_perc = psess.run(None, {pin: Xs})[0].reshape(-1).astype(float)
        perc_val_check = {
            "reported_row_split_r2": perc_rep["validation"]["perceptron_14_20_1"]["r2_log10"],
            "eval_on_all_sloped_incl_train_rows_r2": extended_metrics(y[valid_form], yp_perc[valid_form])["r2_log10"],
            "eval_on_all_vertical_untrained_r2": extended_metrics(y[~valid_form], yp_perc[~valid_form]),
        }

    return {
        "onnx_sha256": onnx_sha256,
        "onnx_bytes": len(onnx_bytes),
        "max_abs_diff_onnxruntime_vs_json_mlp": max_diff_onnx_json,
        "n_clean": int(len(df)),
        "n_excluded_by_cotaincl_le_0p01": int((~valid_form).sum()),
        "n_excluded_cotad_le_0p01": int((cotad_arr <= 0.01).sum()),
        "n_excluded_cotaincl_lt_0_overhang": int((cotaincl_orig < 0).sum()),
        "n_form_defined": int(valid_form.sum()),
        "n_cal": int(is_cal.sum()),
        "n_val": int(is_val.sum()),
        "n_refs_cal": int(len(set(refs[is_cal]))),
        "n_refs_val": int(len(set(refs[is_val]))),
        "reproduced_formule_seule_val": m_form_val,
        "recorded_formule_seule_val": model_v2["formule_seule_validation"],
        "reproduced_reseau_20_val": m_net_val,
        "recorded_reseau_20_val": model_v2["reseau_20_validation"],
        "reproduced_reseau_20_cal": m_net_cal,
        "b2_intercept": float(b2[0]),
        "cal_residual_mean_y_minus_yform": float(np.mean(resid_cal)),
        "cal_residual_median_y_minus_yform": float(np.median(resid_cal)),
        "cal_residual_no_floor_mean": float(np.mean(resid_cal[qf[is_cal] >= 1e-8])),
        "val_residual_mean_y_minus_yform": float(np.mean(resid_val)),
        "val_residual_median_y_minus_yform": float(np.median(resid_val)),
        "tail_pathology": {
            "n_val_qf_below_1e12": int((qf_v < 1e-12).sum()),
            "n_val_qf_below_1e20": int((qf_v < 1e-20).sum()),
            "n_val_qf_at_1e30_floor": int((qf_v <= 1e-30).sum()),
            "pct_val_mse_from_top_1pct_rows": pct_mse_top1,
            "pct_val_mse_from_top_5pct_rows": pct_mse_top5,
            "val_metrics_raw_1e30_floor": extended_metrics(y[is_val], y_form[is_val]),
            "val_metrics_floor_1e10": extended_metrics(y[is_val], y_form_floor10),
            "val_metrics_floor_1e8": extended_metrics(y[is_val], y_form_floor8),
            "val_metrics_excluding_qf_lt_1e8": extended_metrics(y[is_val][no_tail_mask], y_form[is_val][no_tail_mask]),
            "worst_val_rows": worst_examples,
        },
        "distribution_shift_cal_vs_val": shift,
        "perceptron_v1_leakage_note": perc_val_check,
    }


# ---------------------------------------------------------------------------
# PART B: Pure EurOtop 2018 Benchmark across all 8,864 clean CLASH rows
# ---------------------------------------------------------------------------
def gamma_f_mod_array(gf: np.ndarray, xi: np.ndarray, permeable_thresh: float = 0.85) -> np.ndarray:
    """EurOtop 2018 Eq. 6.7: modified gamma_f for surging/non-breaking waves (xi > 1.8)."""
    val = np.where(xi <= 1.8, gf, gf + (xi - 1.8) * (1.0 - gf) / 8.2)
    cap = np.where(gf < permeable_thresh, np.maximum(0.60, gf), 1.0)
    return np.clip(val, gf, cap)


def eurotop_2018_predictions(df: pd.DataFrame) -> dict[str, np.ndarray]:
    hm0 = df["_hm0_t"].to_numpy(float)
    tm10 = df["_tm10_t"].to_numpy(float)
    l_m10 = df["_l_m10_t"].to_numpy(float)
    s_m10 = hm0 / np.maximum(l_m10, 1e-12)
    rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0.0).to_numpy(float)
    ac = pd.to_numeric(df["Ac"], errors="coerce").to_numpy(float)
    ac = np.where(np.isfinite(ac), ac, rc)
    gf_raw = df["gf"].to_numpy(float)
    beta_deg = np.rad2deg(df["beta_rad"].to_numpy(float))
    cotad = df["cotad"].to_numpy(float)
    cotau_raw = pd.to_numeric(df["cotau"], errors="coerce").to_numpy(float)
    cotau = np.where(np.isfinite(cotau_raw), cotau_raw, cotad)
    cotaincl = df["cotaincl"].to_numpy(float)
    h = pd.to_numeric(df["h"], errors="coerce").to_numpy(float)
    h_deep = pd.to_numeric(df["h_deep"], errors="coerce").to_numpy(float)
    h_use = np.where(np.isfinite(h) & (h > 0), h, h_deep)
    ht = pd.to_numeric(df["ht"], errors="coerce").to_numpy(float)
    ht_use = np.where(np.isfinite(ht), ht, h_use)
    B = pd.to_numeric(df["B"], errors="coerce").fillna(0.0).to_numpy(float)
    hb = pd.to_numeric(df["hb"], errors="coerce").fillna(0.0).to_numpy(float)

    # 1) Exact v2 formula (reproduced on cotaincl > 0.01)
    y_v2 = np.log10(np.maximum(v2_formula_qnorm(df), 1e-30))

    # 2) Slope EurOtop 2018 with physical improvements (Eq 5.10/5.11 + Eq 5.29 + Eq 6.7 + Eq 5.45 gamma_v + Eq 5.18 steep smooth + Eq 5.20 Rc<0)
    # Using effective run-up slope cot_eff = cotaincl if > 0.36 else (cotad if > 0.36 else NaN)
    gb_slope = np.where(beta_deg <= 80.0, 1.0 - 0.0033 * beta_deg, 0.736)

    def calc_slope_branch(use_gf_mod: bool, use_gv: bool, use_berm: bool, use_518: bool) -> np.ndarray:
        q_out = np.full(len(df), np.nan, dtype=float)
        # Identify slope regime: cotad > 0.05 (or cotaincl > 0.05 when battered)
        slope_mask = cotad > 0.05
        cot_use = np.where(cotaincl > 0.05, cotaincl, cotad)
        tan_a = 1.0 / np.maximum(cot_use, 0.05)
        xi = tan_a / np.sqrt(np.maximum(s_m10, 1e-12))
        gf_eff = gamma_f_mod_array(gf_raw, xi) if use_gf_mod else gf_raw

        # Crown wall Eq 5.45 (where Ac < Rc and Rc > 0): hwall = Rc - Ac
        hwall = np.maximum(rc - ac, 0.0)
        gv = np.where(use_gv & (rc > 0) & (hwall > 0), np.exp(-0.56 * np.clip(hwall / np.maximum(rc, 1e-9), 0.0, 1.0)), 1.0)

        # Berm gamma_b sensitivity (Fig 5.40 / Eq 5.40-5.42): LBerm approx B + Hm0 * (max(cotad,0) + max(cotau,0)) clamped to >= B + 1e-6
        gb_berm = np.ones(len(df), dtype=float)
        if use_berm:
            # First estimate of Ru2% = 1.65 * gf_eff * gb_slope * xi * hm0 capped at 1.0 * gf_eff * gb_slope * (4 - 1.5/sqrt(xi)) * hm0
            ru2_b = 1.65 * gf_eff * gb_slope * xi * hm0
            ru2_nb = 1.00 * gf_eff * gb_slope * np.maximum(4.0 - 1.5 / np.sqrt(np.maximum(xi, 1e-6)), 0.0) * hm0
            ru2_est = np.maximum(np.minimum(ru2_b, ru2_nb), 0.1 * hm0)
            lberm = B + hm0 * (np.clip(cotad, 0.2, 20.0) + np.clip(cotau, 0.2, 20.0))
            rB = np.where(B > 0, np.clip(B / np.maximum(lberm, 1e-9), 0.0, 1.0), 0.0)
            # hb in CLASH: negative below water, positive above water -> db = |hb|
            db = np.abs(hb)
            rdb = np.ones(len(df), dtype=float)
            above = (B > 0) & (hb >= 0) & (db <= ru2_est)
            below = (B > 0) & (hb < 0) & (db <= 2.0 * hm0)
            rdb[above] = 0.5 - 0.5 * np.cos(np.pi * db[above] / np.maximum(ru2_est[above], 1e-9))
            rdb[below] = 0.5 - 0.5 * np.cos(np.pi * db[below] / (2.0 * np.maximum(hm0[below], 1e-9)))
            gb_berm = np.where(B > 0, np.clip(1.0 - rB * (1.0 - rdb), 0.6, 1.0), 1.0)

        rc_pos = np.maximum(rc, 0.0)
        denom_b = np.maximum(xi * hm0 * gb_berm * gf_eff * gb_slope * gv, 1e-12)
        q_break = (0.023 / np.sqrt(tan_a)) * gb_berm * xi * np.exp(-np.power(2.7 * rc_pos / denom_b, 1.3))
        denom_max = np.maximum(hm0 * gf_eff * gb_slope * gv, 1e-12)
        q_max = 0.09 * np.exp(-np.power(1.5 * rc_pos / denom_max, 1.3))
        q_slope = np.minimum(q_break, q_max)

        # Eq 5.18 for steep smooth slopes (0.36 <= cotad < 2.0 & gf >= 0.95)
        if use_518:
            m518 = (cotad >= 0.36) & (cotad < 2.0) & (gf_raw >= 0.95)
            a518 = 0.09 - 0.01 * np.power(np.maximum(2.0 - cotad, 0.0), 2.1)
            b518 = np.minimum(1.5 + 0.42 * np.power(np.maximum(2.0 - cotad, 0.0), 1.5), 2.35)
            q518 = a518 * np.exp(-np.power(b518 * rc_pos / np.maximum(hm0 * gb_slope, 1e-12), 1.3))
            q_slope = np.where(m518, q518, q_slope)

        # Negative freeboard Eq 5.20: add weir overflow 0.54 * sqrt(g * (-Rc)^3) / sqrt(g * Hm0^3) = 0.54 * (-Rc/Hm0)^1.5
        q_over = np.where(rc < 0.0, 0.54 * np.power(np.maximum(-rc, 0.0) / np.maximum(hm0, 1e-9), 1.5), 0.0)
        q_slope_tot = q_slope + q_over

        # Steep intermediate walls (0.05 < cotad < 0.36): test Eq 5.18 clamped vs Ch.7 later
        q_out[slope_mask] = q_slope_tot[slope_mask]
        return q_out

    def calc_vertical_ch7(oblique_mode: str = "ch7_mur_vert") -> np.ndarray:
        """EurOtop 2018 Chapter 7 plain & composite vertical walls (cotad <= 0.05 or battered)."""
        q_v = np.full(len(df), np.nan, dtype=float)
        # Use cotad <= 0.5 to compare on vertical & very steep walls too
        vert_mask = cotad <= 0.5
        rc_pos = np.maximum(rc, 0.0)
        # Obliquity factor gamma_beta
        if oblique_mode == "none":
            gbeta_v = np.ones(len(df), dtype=float)
        elif oblique_mode == "eq529_slope":
            gbeta_v = gb_slope
        else:
            # Eq 7.17: 1 - 0.0062*beta floored at 0.72
            gbeta_v = np.where(beta_deg >= 45.0, 0.72, 1.0 - 0.0062 * beta_deg)

        # Step 1: No influencing foreshore when h_use / hm0 > 4.0 (or deep toe ht/hm0 > 3.0 & flat bottom m==0) -> Eq 7.1
        # Wait: let's check both h/hm0 > 4 (no foreshore -> Eq 7.1) and foreshore Step 2/3/4
        imp_param = (h_use**2) / np.maximum(hm0 * l_m10, 1e-12)
        d_over_h = ht_use / np.maximum(h_use, 1e-9)

        # Eq 7.1 (deep water / no influencing foreshore: 0.047 * exp(-(2.35 * Rc / (Hm0 * gbeta))^1.3))
        q_71 = 0.047 * np.exp(-np.power(2.35 * rc_pos / np.maximum(hm0 * gbeta_v, 1e-12), 1.3))
        # Eq 7.5 (non-impulsive: imp_param > 0.23): 0.05 * exp(-2.78 / gbeta * Rc / Hm0)
        q_75 = 0.05 * np.exp(-2.78 * rc_pos / np.maximum(hm0 * gbeta_v, 1e-12))
        # Eq 7.7 / 7.8 (impulsive: imp_param <= 0.23)
        pref = np.sqrt(np.maximum(hm0 / np.maximum(h_use * s_m10, 1e-12), 0.0))
        q_77 = 0.011 * pref * np.exp(-2.2 * rc_pos / np.maximum(hm0, 1e-12))
        q_78 = 0.0014 * pref * np.power(np.maximum(rc_pos / np.maximum(hm0, 1e-12), 0.1), -3.0)
        q_imp = np.where(rc_pos / np.maximum(hm0, 1e-12) < 1.35, q_77, q_78)
        # Composite mound (d/h < 0.6): Eq 7.14/7.15 scales impulsive by 1.3 * (d/h)^0.5
        comp_mask = d_over_h < 0.6
        q_imp = np.where(comp_mask, 1.3 * np.sqrt(np.maximum(d_over_h, 0.01)) * q_imp, q_imp)

        # Oblique impulsive reduction Eq 7.18 / 7.19 / p.211 beta>=60 -> Eq 7.16
        if oblique_mode in ("ch7_mur_vert", "eq529_slope"):
            # For beta >= 60, EurOtop p.211 switches to non-impulsive Eq 7.16
            # For 15 <= beta < 60, interpolate/apply k_beta bounds on impulsive Rc/Hm0 >= 1.35
            rel_rc = rc_pos / np.maximum(hm0, 1e-12)
            k15 = np.minimum(1.0, 0.375 * np.power(np.maximum(imp_param * rel_rc, 1e-6), -0.46) * np.exp(-0.267 * rel_rc))
            k30 = np.minimum(1.0, 0.0454 * np.power(np.maximum(imp_param * rel_rc, 1e-6), -0.96) * np.exp(-0.495 * rel_rc))
            k_imp = np.where(beta_deg < 7.5, 1.0,
                             np.where(beta_deg < 22.5, k15,
                             np.where(beta_deg < 45.0, k30, 1.0)))
            # Apply k_imp when Rc/Hm0 >= 1.35 and 7.5 <= beta < 45; switch >= 45 or >= 60 to non-impulsive
            q_imp_obl = np.where((beta_deg >= 60.0), q_75,
                                 np.where((beta_deg >= 7.5) & (rel_rc >= 1.35), q_imp * k_imp, q_imp))
        else:
            q_imp_obl = q_imp

        no_foreshore = (ht_use / np.maximum(hm0, 1e-9) > 4.0) & (pd.to_numeric(df["m"], errors="coerce").fillna(0.0).to_numpy(float) == 0.0)
        q_chosen = np.where(no_foreshore, q_71, np.where(imp_param > 0.23, q_75, q_imp_obl))
        q_over = np.where(rc < 0.0, 0.54 * np.power(np.maximum(-rc, 0.0) / np.maximum(hm0, 1e-9), 1.5), 0.0)
        q_v[vert_mask] = (q_chosen + q_over)[vert_mask]
        return q_v

    q_slope_phys = calc_slope_branch(use_gf_mod=True, use_gv=True, use_berm=True, use_518=True)
    q_slope_no518_noberm = calc_slope_branch(use_gf_mod=True, use_gv=True, use_berm=False, use_518=False)
    q_vert_ch7_mur = calc_vertical_ch7("ch7_mur_vert")
    q_vert_ch7_eq529 = calc_vertical_ch7("eq529_slope")
    q_vert_ch7_no_obl = calc_vertical_ch7("none")

    # Unified router (cotad > 0.36 -> slope Eq 5.10/5.11/5.18; cotad <= 0.36 -> Ch.7)
    q_unified_mur = np.where(cotad > 0.36, q_slope_phys, q_vert_ch7_mur)
    q_unified_eq529 = np.where(cotad > 0.36, q_slope_phys, q_vert_ch7_eq529)
    # Clean unified router without double-counting berm gamma_b on top of cotaincl or Eq 5.18 outside non-breaking smooth bounds
    q_unified_clean = np.where(cotad > 0.36, q_slope_no518_noberm, q_vert_ch7_eq529)

    return {
        "v2_baseline_floor1e30": y_v2,
        "slope_phys_floor1e8": np.where(np.isfinite(q_slope_phys), np.log10(np.maximum(q_slope_phys, 1e-8)), np.nan),
        "slope_phys_no518_noberm_raw": np.where(np.isfinite(q_slope_no518_noberm), np.log10(np.maximum(q_slope_no518_noberm, 1e-30)), np.nan),
        "unified_ch5_ch7_murvert_raw": np.log10(np.maximum(q_unified_mur, 1e-30)),
        "unified_ch5_ch7_murvert_floor1e8": np.log10(np.maximum(q_unified_mur, 1e-8)),
        "unified_ch5_ch7_eq529_floor1e8": np.log10(np.maximum(q_unified_eq529, 1e-8)),
        "unified_ch5_ch7_clean_floor1e8": np.log10(np.maximum(q_unified_clean, 1e-8)),
        "vertical_ch7_murvert_floor1e8": np.where(np.isfinite(q_vert_ch7_mur), np.log10(np.maximum(q_vert_ch7_mur, 1e-8)), np.nan),
        "vertical_ch7_eq529_floor1e8": np.where(np.isfinite(q_vert_ch7_eq529), np.log10(np.maximum(q_vert_ch7_eq529, 1e-8)), np.nan),
        "vertical_ch7_no_obl_floor1e8": np.where(np.isfinite(q_vert_ch7_no_obl), np.log10(np.maximum(q_vert_ch7_no_obl, 1e-8)), np.nan),
    }


# ---------------------------------------------------------------------------
# PART C: Provably Leak-Free Empirical CLASH Analogue Matcher
# ---------------------------------------------------------------------------
ANALOGUE_FEATURES = [
    "Rc_Hm0t",
    "Ac_Hm0t",
    "Hm0t_Lm10t",
    "gf",
    "cotad_log",
    "cotaincl_clip",
    "beta_deg",
    "h_Lm10t",
    "ht_Hm0t",
    "B_Lm10t",
    "db_Hm0t",
    "Gc_Lm10t",
    "Bt_Lm10t",
    "is_vertical",
    "is_rc_neg",
]

# Domain-physics weights grounded in EurOtop sensitivities (zero target peeking)
WEIGHTS_PHYSICS = np.array([
    3.0,  # Rc_Hm0t (dominant freeboard scaling)
    1.5,  # Ac_Hm0t (crown wall distinction)
    1.8,  # Hm0t_Lm10t (wave steepness)
    2.5,  # gf (roughness/permeability)
    2.5,  # cotad_log (structure slope family)
    1.2,  # cotaincl_clip
    1.5,  # beta_deg (obliquity)
    1.0,  # h_Lm10t
    1.2,  # ht_Hm0t (foreshore breaking)
    1.2,  # B_Lm10t (berm width)
    0.8,  # db_Hm0t (berm submergence)
    0.8,  # Gc_Lm10t (crest width)
    0.6,  # Bt_Lm10t (toe width)
    4.0,  # is_vertical (hard-ish physical regime separator: vertical vs sloped)
    5.0,  # is_rc_neg (overflow Rc<0 vs overtopping Rc>=0 separator)
], dtype=float)


def build_analogue_matrix(df: pd.DataFrame) -> np.ndarray:
    cotad = df["cotad"].to_numpy(float)
    rc = df["Rc_Hm0t"].to_numpy(float)
    mat = np.column_stack([
        np.clip(rc, -3.0, 10.0),
        np.clip(df["Ac_Hm0t"].to_numpy(float), -3.0, 10.0),
        np.clip(df["Hm0t_Lm10t"].to_numpy(float), 0.0, 0.25),
        df["gf"].to_numpy(float),
        np.log1p(np.clip(cotad, 0.0, 25.0)),
        np.clip(df["cotaincl"].to_numpy(float), -5.0, 25.0),
        np.rad2deg(df["beta_rad"].to_numpy(float)),
        np.clip(df["h_Lm10t"].to_numpy(float), 0.0, 5.0),
        np.clip(df["ht_Hm0t"].to_numpy(float), -1.0, 30.0),
        np.clip(df["B_Lm10t"].to_numpy(float), 0.0, 1.5),
        np.clip(df["db_Hm0t"].to_numpy(float), 0.0, 10.0),
        np.clip(df["Gc_Lm10t"].to_numpy(float), 0.0, 1.5),
        np.clip(df["Bt_Lm10t"].to_numpy(float), 0.0, 1.5),
        (cotad <= 0.05).astype(float),
        (rc < 0.0).astype(float),
    ])
    return mat


def weighted_quantiles(values: np.ndarray, weights: np.ndarray, qs: tuple[float, ...]) -> np.ndarray:
    """Compute vectorized weighted linear quantiles along axis 1 (values [n, k], weights [n, k])."""
    order = np.argsort(values, axis=1)
    v_s = np.take_along_axis(values, order, axis=1)
    w_s = np.take_along_axis(weights, order, axis=1)
    w_s = w_s / np.maximum(w_s.sum(axis=1, keepdims=True), 1e-12)
    cdf = np.cumsum(w_s, axis=1) - 0.5 * w_s
    n, k = values.shape
    rows = np.arange(n)
    out = np.empty((n, len(qs)), dtype=float)
    for j, q in enumerate(qs):
        r = np.sum(cdf < q, axis=1)
        lo_mask = r == 0
        hi_mask = r >= k
        mid = (~lo_mask) & (~hi_mask)
        col = np.empty(n, dtype=float)
        col[lo_mask] = v_s[lo_mask, 0]
        col[hi_mask] = v_s[hi_mask, -1]
        if mid.any():
            rm = r[mid]
            lm = rm - 1
            rows_m = rows[mid]
            c_l = cdf[rows_m, lm]
            c_r = cdf[rows_m, rm]
            t = (q - c_l) / np.maximum(c_r - c_l, 1e-12)
            col[mid] = v_s[rows_m, lm] + t * (v_s[rows_m, rm] - v_s[rows_m, lm])
        out[:, j] = col
    return out


def topk_distances(
    X_pool: np.ndarray,
    X_query: np.ndarray,
    k_max: int,
    weights_vec: np.ndarray,
    scaler_mode: str = "std",
) -> tuple[np.ndarray, np.ndarray]:
    """Fit scaler strictly on X_pool and return (idx_top_kmax, d_top_kmax)."""
    if scaler_mode == "robust":
        sc = RobustScaler(quantile_range=(10.0, 90.0)).fit(X_pool)
        scale = np.maximum(sc.scale_, 1e-3)
        center = sc.center_
    else:
        center = X_pool.mean(axis=0)
        scale = np.maximum(X_pool.std(axis=0), 1e-3)
        scale[-2:] = 1.0

    Xp = ((X_pool - center) / scale) * weights_vec
    Xq = ((X_query - center) / scale) * weights_vec

    n_q = Xq.shape[0]
    xp_norm2 = np.sum(Xp * Xp, axis=1)
    idx_top = np.empty((n_q, k_max), dtype=np.int32)
    d_top = np.empty((n_q, k_max), dtype=float)

    chunk = 1024
    for s in range(0, n_q, chunk):
        e = min(n_q, s + chunk)
        xq_c = Xq[s:e]
        d2 = np.sum(xq_c * xq_c, axis=1)[:, None] + xp_norm2[None, :] - 2.0 * (xq_c @ Xp.T)
        d2 = np.maximum(d2, 0.0)
        part = np.argpartition(d2, kth=k_max - 1, axis=1)[:, :k_max]
        d_part = np.take_along_axis(d2, part, axis=1)
        ord_loc = np.argsort(d_part, axis=1)
        idx_top[s:e] = np.take_along_axis(part, ord_loc, axis=1)
        d_top[s:e] = np.sqrt(np.take_along_axis(d_part, ord_loc, axis=1))
    return idx_top, d_top


def quantiles_from_topk(y_k: np.ndarray, d_k: np.ndarray, dist_weight_mode: str) -> np.ndarray:
    if dist_weight_mode == "uniform":
        w_k = np.ones_like(d_k)
    elif dist_weight_mode == "inv_sq":
        w_k = 1.0 / np.power(d_k + 0.05, 2.0)
    else:
        bw = np.maximum(np.median(d_k, axis=1, keepdims=True), 0.25)
        w_k = np.exp(-0.5 * (d_k / bw) ** 2)
    return weighted_quantiles(y_k, w_k, (0.10, 0.25, 0.50, 0.75, 0.90))


def run_analogue_knn(
    X_pool: np.ndarray,
    y_pool: np.ndarray,
    X_query: np.ndarray,
    k: int,
    weights_vec: np.ndarray,
    scaler_mode: str = "std",
    dist_weight_mode: str = "inv_sq",
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    idx_top, d_top = topk_distances(X_pool, X_query, k, weights_vec, scaler_mode=scaler_mode)
    qs = quantiles_from_topk(y_pool[idx_top], d_top, dist_weight_mode)
    return qs, d_top[:, 0], d_top.mean(axis=1)


def compute_loro_topk_cache(
    df: pd.DataFrame,
    X_mat: np.ndarray,
    y: np.ndarray,
    k_max: int = 20,
    pool_filter: np.ndarray | None = None,
    scaler_mode: str = "std",
) -> dict:
    refs = df["Reference"].astype(str).to_numpy()
    uniq_refs = sorted(set(refs))
    n = len(df)
    y_all = np.full((n, k_max), np.nan, dtype=float)
    d_all = np.full((n, k_max), np.nan, dtype=float)
    t0 = time.perf_counter()
    for r in uniq_refs:
        is_q = refs == r
        is_p = ~is_q
        if pool_filter is not None:
            is_p &= pool_filter
        idx_top, d_top = topk_distances(X_mat[is_p], X_mat[is_q], k_max, WEIGHTS_PHYSICS, scaler_mode=scaler_mode)
        y_all[is_q] = y[is_p][idx_top]
        d_all[is_q] = d_top
    return {"y_top": y_all, "d_top": d_all, "cache_elapsed_s": time.perf_counter() - t0}


def main() -> None:
    df, target, imputations = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)
    y = target.loc[m].to_numpy(float)
    refs = df["Reference"].astype(str).to_numpy()
    masks = make_subset_masks(df)

    # Part A
    print("Running Part A: ONNX / model_v2 audit...")
    part_a = audit_failed_onnx(df, y)

    # Part B
    print("Running Part B: Pure EurOtop 2018 benchmarks...")
    preds_eu = eurotop_2018_predictions(df)
    part_b = {}
    for key, yp in preds_eu.items():
        part_b[key] = subset_breakdown(df, y, yp, masks)

    # Part C1: Exact SEED=20261112 70/30 Reference split (100% comparable to clash_model_v2.json!)
    print("Running Part C1: Leak-free Analogue Matcher on exact SEED=20261112 split...")
    X_ana = build_analogue_matrix(df)
    is_val_raw = split_by_reference(refs, SEED)
    # Also evaluate on exact same `valid_form` validation slice as clash_model_v2 (n=2376) AND full val (n=~2600+)
    qf_v2 = v2_formula_qnorm(df)
    valid_form = np.isfinite(np.log10(np.maximum(qf_v2, 1e-30)))

    val_seed_variants = {}
    seed_cache = {}
    for wf_pool_only in (False, True):
        is_pool = ~is_val_raw
        if wf_pool_only:
            is_pool &= masks["wf_gt_0"]
        idx_t20, d_t20 = topk_distances(X_ana[is_pool], X_ana[is_val_raw], 20, WEIGHTS_PHYSICS, scaler_mode="std")
        seed_cache[wf_pool_only] = (int(is_pool.sum()), y[is_pool][idx_t20], d_t20)

    for k in (5, 10, 15, 20):
        for wmode in ("uniform", "inv_sq", "gauss"):
            for wf_pool_only in (False, True):
                label = f"k{k}_{wmode}_{'wfpool' if wf_pool_only else 'allpool'}"
                n_pool_val, y_k20, d_k20 = seed_cache[wf_pool_only]
                qs_val = quantiles_from_topk(y_k20[:, :k], d_k20[:, :k], wmode)
                m_all_val = extended_metrics(
                    y[is_val_raw], qs_val[:, 2], qs_val[:, 0], qs_val[:, 4], qs_val[:, 1], qs_val[:, 3]
                )
                sub_v2_mask = valid_form[is_val_raw]
                m_v2_slice = extended_metrics(
                    y[is_val_raw][sub_v2_mask], qs_val[:, 2][sub_v2_mask],
                    qs_val[:, 0][sub_v2_mask], qs_val[:, 4][sub_v2_mask],
                    qs_val[:, 1][sub_v2_mask], qs_val[:, 3][sub_v2_mask],
                )
                val_seed_variants[label] = {
                    "n_pool": n_pool_val,
                    "val_all_structures": m_all_val,
                    "val_clash_v2_exact_slice": m_v2_slice,
                }

    # Part C2: Full 158-fold LORO benchmark (cached k_max=20)
    print("Running Part C2: Full 158-fold Leave-One-Reference-Out (LORO) Analogue benchmarks...")
    cache_all = compute_loro_topk_cache(df, X_ana, y, k_max=20, pool_filter=None, scaler_mode="std")
    cache_wf = compute_loro_topk_cache(df, X_ana, y, k_max=20, pool_filter=masks["wf_gt_0"], scaler_mode="std")
    loro_summary = {}
    best_loro_arrays = None
    best_label = "k10_gauss_allpool"
    for k in (5, 10, 15, 20):
        for wmode, wf_only in [("gauss", False), ("inv_sq", False), ("uniform", False), ("gauss", True)]:
            label = f"k{k}_{wmode}_{'wfpool' if wf_only else 'allpool'}"
            c_obj = cache_wf if wf_only else cache_all
            y_k = c_obj["y_top"][:, :k]
            d_k = c_obj["d_top"][:, :k]
            t_q0 = time.perf_counter()
            qs = quantiles_from_topk(y_k, d_k, wmode)
            q_el = time.perf_counter() - t_q0
            d1 = d_k[:, 0]
            dm = d_k.mean(axis=1)
            loro_summary[label] = {
                "elapsed_s": float(c_obj["cache_elapsed_s"] + q_el),
                "overall": extended_metrics(y, qs[:, 2], qs[:, 0], qs[:, 4], qs[:, 1], qs[:, 3]),
                "d1_quantiles": [float(np.percentile(d1, p)) for p in (50, 75, 90, 95, 99)],
                "dmean_quantiles": [float(np.percentile(dm, p)) for p in (50, 75, 90, 95, 99)],
            }
            if label == best_label:
                best_loro_arrays = {"qs": qs, "d1": d1, "dmean": dm}

    # Detailed subset breakdown + OOD distance calibration for best_label (k=10, gaussian, allpool)
    assert best_loro_arrays is not None
    qs_b = best_loro_arrays["qs"]
    d1_b = best_loro_arrays["d1"]
    dm_b = best_loro_arrays["dmean"]
    loro_subsets = subset_breakdown(
        df, y, qs_b[:, 2], masks,
        q_lo=qs_b[:, 0], q_hi=qs_b[:, 4], q25=qs_b[:, 1], q75=qs_b[:, 3],
    )
    # Also check WF>0 pool variant breakdown on LORO k10 gauss
    qs_wf10 = quantiles_from_topk(cache_wf["y_top"][:, :10], cache_wf["d_top"][:, :10], "gauss")
    loro_wfpool_subsets = subset_breakdown(
        df, y, qs_wf10[:, 2], masks,
        q_lo=qs_wf10[:, 0], q_hi=qs_wf10[:, 4], q25=qs_wf10[:, 1], q75=qs_wf10[:, 3],
    )

    # Distance vs error envelope analysis
    abs_err = np.abs(qs_b[:, 2] - y)
    d_bins = np.percentile(dm_b, [0, 50, 75, 90, 95, 100])
    envelope_calibration = []
    for i in range(len(d_bins) - 1):
        lo_d, hi_d = d_bins[i], d_bins[i + 1]
        in_bin = (dm_b >= lo_d) & (dm_b <= hi_d if i == len(d_bins) - 2 else dm_b < hi_d)
        em_b = extended_metrics(y[in_bin], qs_b[in_bin, 2], qs_b[in_bin, 0], qs_b[in_bin, 4], qs_b[in_bin, 1], qs_b[in_bin, 3])
        envelope_calibration.append({
            "d_mean_range": [float(lo_d), float(hi_d)],
            "quantile_band": ["p0", "p50", "p75", "p90", "p95"][i] + "-" + ["p50", "p75", "p90", "p95", "p100"][i],
            **em_b,
        })
    corr_dist_err = float(np.corrcoef(dm_b, abs_err)[0, 1])

    # Single-query latency & compact JSON size benchmark
    X_full = X_ana
    center_full = X_full.mean(axis=0)
    scale_full = np.maximum(X_full.std(axis=0), 1e-3)
    scale_full[-2:] = 1.0
    Xp_full = ((X_full - center_full) / scale_full) * WEIGHTS_PHYSICS
    t_lat0 = time.perf_counter()
    for i in range(200):
        qvec = Xp_full[i * 40]
        d2 = np.sum((Xp_full - qvec) ** 2, axis=1)
        _ = np.argpartition(d2, 10)[:10]
    lat_ms_per_query = (time.perf_counter() - t_lat0) / 200.0 * 1000.0

    # Estimate compact JSON artifact size for Wave 2 Rust corpus (20 fields per row vs full 30 cols)
    sample_records = []
    for i in range(min(50, len(df))):
        r = df.iloc[i]
        sample_records.append({
            "id": int(i),
            "name": str(r["Name"]),
            "ref": int(r["Reference"]),
            "hm0_t": round(float(r["_hm0_t"]), 4),
            "tm10_t": round(float(r["_tm10_t"]), 4),
            "b_deg": round(float(np.rad2deg(r["beta_rad"])), 2),
            "h": round(float(r["h"]) if pd.notna(r["h"]) else 0.0, 4),
            "ht": round(float(r["ht"]), 4),
            "bt": round(float(r["Bt"]), 4),
            "gf": round(float(r["gf"]), 3),
            "cotad": round(float(r["cotad"]), 3),
            "cotaincl": round(float(r["cotaincl"]), 3),
            "rc": round(float(r["Rc"]), 4),
            "b_berm": round(float(r["B"]), 4),
            "hb": round(float(r["hb"]), 4),
            "ac": round(float(r["Ac"]), 4),
            "gc": round(float(r["Gc"]), 4),
            "rf": int(r["RF"]),
            "cf": int(r["CF"]),
            "q": float(r["q"]),
            "q_norm": float(r["q_norm"]),
        })
    avg_rec_bytes = len(json.dumps(sample_records, separators=(",", ":"))) / len(sample_records)
    est_json_mb = avg_rec_bytes * len(df) / (1024 * 1024)

    report = {
        "imputations": imputations,
        "part_a_onnx_audit": part_a,
        "part_b_eurotop_2018": part_b,
        "part_c1_seed_20261112_split": val_seed_variants,
        "part_c2_loro_ablation": loro_summary,
        "part_c2_loro_k10_gauss_allpool_subsets": loro_subsets,
        "part_c2_loro_k10_gauss_wfpool_subsets": loro_wfpool_subsets,
        "part_c2_envelope_calibration": {
            "corr_dmean_vs_abs_err": corr_dist_err,
            "bins": envelope_calibration,
            "recommended_thresholds": {
                "d_in_domain_p90": float(np.percentile(dm_b, 90)),
                "d_marginal_p95": float(np.percentile(dm_b, 95)),
                "d_ood_p99": float(np.percentile(dm_b, 99)),
            },
        },
        "rust_wave2_sizing": {
            "n_rows": int(len(df)),
            "n_refs": int(len(set(refs))),
            "n_features": len(ANALOGUE_FEATURES),
            "analogue_features": ANALOGUE_FEATURES,
            "physics_weights": WEIGHTS_PHYSICS.tolist(),
            "python_single_query_ms": lat_ms_per_query,
            "est_compact_json_mb": round(est_json_mb, 3),
            "global_scaler_center": [round(float(v), 6) for v in center_full],
            "global_scaler_scale": [round(float(v), 6) for v in scale_full],
        },
    }
    OUT_JSON.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"WROTE {OUT_JSON}")
    print("\n=== SUMMARY SNAPSHOT ===")
    print("Part A v2 val form R2:", part_a["reproduced_formule_seule_val"]["r2_log10"], "| net R2:", part_a["reproduced_reseau_20_val"]["r2_log10"], "| b2:", part_a["b2_intercept"])
    print("Part B unified Ch5+Ch7 (floor 1e-8) all:", part_b["unified_ch5_ch7_murvert_floor1e8"]["all"])
    print("Part B unified Ch5+Ch7 (floor 1e-8) oblique:", part_b["unified_ch5_ch7_murvert_floor1e8"]["oblique_b_gt_0"])
    print("Part B vertical Ch7 murvert (floor 1e-8):", part_b["vertical_ch7_murvert_floor1e8"]["vertical_cotad_le_0p05"])
    print("Part C1 SEED split k10_gauss_allpool (exact v2 slice):", val_seed_variants["k10_gauss_allpool"]["val_clash_v2_exact_slice"])
    print("Part C2 LORO k10_gauss_allpool overall:", loro_summary["k10_gauss_allpool"]["overall"])
    print("Part C2 LORO k10_gauss_allpool oblique:", loro_subsets["oblique_b_gt_0"])
    print("Part C2 LORO k10_gauss_allpool vertical:", loro_subsets["vertical_cotad_le_0p05"])


if __name__ == "__main__":
    main()
