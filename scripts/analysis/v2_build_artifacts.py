"""Build deterministic Wave 2A runtime artifacts & verify <= 1e-12 parity.

Generates:
  1. data/clash/clash_analogues_v2.json (8,864 rows, 73 cited / 85 un-cited refs,
     15 physics-weighted dimensionless features matching AUDIT_DATASETS_V2 §3.1/§3.3)
  2. data/houle/sites_v2_joint.json (5 valid Algerian Copernicus ports + larhat
     explicitly gated LandMaskedUnavailable [NV], conditional (Hm0, Tp, VMDR) tables,
     VTM02/VTM10 null until Wave 2B re-download via cad/dl_copernicus_v2.ps1)

Also executes strict round-trip verification from disk against:
  - scripts/analysis/v2_clash_audit_report.json (<= 1e-12 on global scaler, weighted_z,
    full 158-fold LORO k10_gauss_wfpool / k10_gauss_allpool metrics, and d_mean gates)
  - scripts/analysis/v2_metocean_audit_report.json & data/houle/extremes_results.json (<= 1e-12)
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import time
from pathlib import Path

import netCDF4 as nc
import numpy as np
import pandas as pd
import xarray as xr
import xlrd
from scipy import optimize

ROOT = Path(__file__).resolve().parents[2]
CLASH_CSV = ROOT / "data" / "clash" / "clash_clean.csv"
CLASH_XLS = ROOT / "data" / "clash" / "Database_20050101.xls"
CLASH_OUT = ROOT / "data" / "clash" / "clash_analogues_v2.json"
CLASH_AUDIT_REPORT = ROOT / "scripts" / "analysis" / "v2_clash_audit_report.json"

TMP_NC_DIR = ROOT / "data" / "houle" / "tmp"
EXTRA_NC = ROOT / "data" / "houle" / "bouismail_2024_01.nc"
EXTREMES_JSON = ROOT / "data" / "houle" / "extremes_results.json"
SITES_OUT = ROOT / "data" / "houle" / "sites_v2_joint.json"
METOCEAN_AUDIT_REPORT = ROOT / "scripts" / "analysis" / "v2_metocean_audit_report.json"

G_CLASH = 9.81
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
PHYSICS_WEIGHTS = np.array(
    [3.0, 1.5, 1.8, 2.5, 2.5, 1.2, 1.5, 1.0, 1.2, 1.2, 0.8, 0.8, 0.6, 4.0, 5.0],
    dtype=float,
)
FEATURE_CLIP_BOUNDS = {
    "Rc_Hm0t": [-3.0, 10.0],
    "Ac_Hm0t": [-3.0, 10.0],
    "Hm0t_Lm10t": [0.0, 0.25],
    "gf": None,
    "cotad_log": [0.0, 25.0],  # applied before ln(1 + cotad)
    "cotaincl_clip": [-5.0, 25.0],
    "beta_deg": None,
    "h_Lm10t": [0.0, 5.0],
    "ht_Hm0t": [-1.0, 30.0],
    "B_Lm10t": [0.0, 1.5],
    "db_Hm0t": [0.0, 10.0],
    "Gc_Lm10t": [0.0, 1.5],
    "Bt_Lm10t": [0.0, 1.5],
    "is_vertical": None,
    "is_rc_neg": None,
}
ENVELOPE_THRESHOLDS_ALLPOOL_DMEAN = {
    "in_domain_max_d_mean_p90": 3.514237217391204,
    "marginal_max_d_mean_p95": 4.27225458181754,
    "extrapolated_max_d_mean_p99": 6.577100855291596,
}

SITES = {
    "bouismail": {"lon": 2.72, "lat": 36.63, "label": "Bou-Ismail (LEM Hydra)"},
    "alger": {"lon": 3.06, "lat": 36.77, "label": "Port d'Alger"},
    "arzew": {"lon": -0.32, "lat": 35.85, "label": "Arzew"},
    "djendjen": {"lon": 5.77, "lat": 36.82, "label": "Djen Djen"},
    "larhat": {"lon": 1.80, "lat": 35.75, "label": "Larhat (El Marssa) — large"},
    "benihaoua": {"lon": 1.58326, "lat": 36.53607, "label": "Béni Haoua"},
}
SECTORS = [
    ("N", 337.5, 22.5),
    ("NE", 22.5, 67.5),
    ("E", 67.5, 112.5),
    ("SE", 112.5, 157.5),
    ("S", 157.5, 202.5),
    ("SO", 202.5, 247.5),
    ("O", 247.5, 292.5),
    ("NO", 292.5, 337.5),
]
HS_BINS = [(0.0, 1.0), (1.0, 2.0), (2.0, 3.0), (3.0, 4.0), (4.0, 5.0), (5.0, 99.0)]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _num(series: pd.Series) -> pd.Series:
    return pd.to_numeric(series, errors="coerce")


def _opt_float(val) -> float | None:
    if val is None:
        return None
    f = float(val)
    return f if np.isfinite(f) else None


def load_xls_citations() -> tuple[dict[str, str], dict[int, str], dict]:
    wb = xlrd.open_workbook(str(CLASH_XLS))
    sh = wb.sheet_by_name("20050101")
    hdr = [str(sh.cell_value(0, c)).strip() for c in range(sh.ncols)]
    ni = hdr.index("Name")
    ri = hdr.index("Reference")
    by_name: dict[str, str] = {}
    by_pref: dict[int, list[str]] = {}
    raw_non_null = 0
    for r in range(2, sh.nrows):
        name_val = str(sh.cell_value(r, ni)).strip()
        ref_val = sh.cell_value(r, ri)
        ref_str = str(ref_val).strip() if ref_val is not None else ""
        if ref_str:
            raw_non_null += 1
            by_name[name_val] = ref_str
            pref_tok = name_val.split("-")[0].strip()
            try:
                by_pref.setdefault(int(pref_tok), []).append(ref_str)
            except ValueError:
                pass
    pref_first = {k: vals[0] for k, vals in by_pref.items()}
    meta = {
        "xls_data_rows": int(sh.nrows - 2),
        "xls_reference_non_null_rows": int(raw_non_null),
        "xls_reference_null_rows": int((sh.nrows - 2) - raw_non_null),
        "xls_prefixes_with_reference": int(len(by_pref)),
    }
    return by_name, pref_first, meta


def build_clash_parameters_and_matrix(raw_csv: pd.DataFrame) -> tuple[pd.DataFrame, np.ndarray, np.ndarray, dict]:
    """Reproduce clash_features.build_parameters + build_analogue_matrix cleanly without missing-is-zero loss in raw metadata."""
    out = raw_csv.copy()
    log: dict[str, int] = {}

    hm0_raw = _num(out["Hm0_toe"])
    fb_hm0 = hm0_raw.isna() | (hm0_raw <= 0)
    log["Hm0_t_repli_sur_deep"] = int(fb_hm0.sum())
    hm0_t = hm0_raw.where(~fb_hm0, _num(out["Hm0_deep"])).astype(float)

    tm10_raw = _num(out["Tmm10_toe"])
    fb_toe = tm10_raw.isna() | (tm10_raw <= 0)
    log["Tm10_t_repli_sur_deep"] = int(fb_toe.sum())
    tm10_t = tm10_raw.where(~fb_toe, _num(out["Tmm10_deep"]))
    fb_deep = tm10_t.isna() | (tm10_t <= 0)
    tp_any = _num(out["Tp_toe"]).where(_num(out["Tp_toe"]) > 0, _num(out["Tp_deep"]))
    log["Tm10_t_repli_sur_Tp_div_1p1"] = int((fb_deep & (tp_any > 0)).sum())
    tm10_t = tm10_t.where(~fb_deep, tp_any / 1.1).astype(float)

    l_m10_t = G_CLASH * tm10_t.pow(2) / (2.0 * np.pi)
    out["Hm0t_Lm10t"] = hm0_t / l_m10_t

    b_raw = _num(out["b"])
    log["beta_absent_remplace_par_0"] = int(b_raw.isna().sum())
    beta_deg = b_raw.fillna(0.0).clip(0.0, 90.0)
    out["beta_rad"] = np.deg2rad(beta_deg)

    h_raw = _num(out["h"])
    h_deep = _num(out["h_deep"])
    log["h_repli_sur_deep"] = int((h_raw.isna() | (h_raw <= 0)).sum())
    h_use = h_raw.where((h_raw > 0), h_deep)
    out["h_Lm10t"] = h_use / l_m10_t

    ht_raw = _num(out["ht"])
    log["ht_absent_remplace_par_h"] = int(ht_raw.isna().sum())
    ht_use = ht_raw.where(~ht_raw.isna(), h_use)
    out["ht_Hm0t"] = ht_use / hm0_t

    bt = _num(out["Bt"]).fillna(0.0)
    out["Bt_Lm10t"] = bt / l_m10_t

    hb = _num(out["hb"]).fillna(0.0)
    out["db_Hm0t"] = hb.abs() / hm0_t

    b_berm = _num(out["B"]).fillna(0.0)
    out["B_Lm10t"] = b_berm / l_m10_t

    rc = _num(out["Rc"])
    out["Rc_Hm0t"] = rc / hm0_t

    ac_raw = _num(out["Ac"])
    log["Ac_absent_remplace_par_Rc"] = int(ac_raw.isna().sum())
    ac_use = ac_raw.where(~ac_raw.isna(), rc)
    out["Ac_Hm0t"] = ac_use / hm0_t

    gc = _num(out["Gc"]).fillna(0.0)
    out["Gc_Lm10t"] = gc / l_m10_t

    cotad = _num(out["cotad"]).fillna(0.0)
    out["cotad"] = cotad

    cotaincl_raw = _num(out["cotaincl"])
    log["cotaincl_absent_remplace_par_cotad"] = int(cotaincl_raw.isna().sum())
    cotaincl_use = cotaincl_raw.where(~cotaincl_raw.isna(), cotad)
    out["cotaincl"] = cotaincl_use

    gf_raw = _num(out["gf"])
    log["gf_absent_remplace_par_1"] = int(gf_raw.isna().sum())
    gf_use = gf_raw.fillna(1.0).clip(0.0, 1.0)
    out["gf"] = gf_use

    q = _num(out["q"]).astype(float)
    q_norm = q / np.sqrt(G_CLASH * hm0_t.pow(3))
    target = np.log10(q_norm)

    out["_hm0_t"] = hm0_t
    out["_tm10_t"] = tm10_t
    out["_l_m10_t"] = l_m10_t
    out["_h_use"] = h_use
    out["_ht_use"] = ht_use
    out["_ac_use"] = ac_use
    out["_beta_deg"] = beta_deg
    out["_q_obs"] = q
    out["q_norm"] = q_norm
    out["target"] = target

    # Store raw optional series for AG-04 strict null preservation
    out["_b_raw"] = b_raw
    out["_h_raw"] = h_raw
    out["_ht_raw"] = ht_raw
    out["_ac_raw"] = ac_raw
    out["_cotaincl_raw"] = cotaincl_raw
    out["_gf_raw"] = gf_raw

    valid_mask = np.isfinite(target.to_numpy())
    out = out.loc[valid_mask].reset_index(drop=True)
    y = out["target"].to_numpy(float)

    cotad_arr = out["cotad"].to_numpy(float)
    rc_arr = out["Rc_Hm0t"].to_numpy(float)
    X_raw = np.column_stack([
        np.clip(rc_arr, -3.0, 10.0),
        np.clip(out["Ac_Hm0t"].to_numpy(float), -3.0, 10.0),
        np.clip(out["Hm0t_Lm10t"].to_numpy(float), 0.0, 0.25),
        out["gf"].to_numpy(float),
        np.log1p(np.clip(cotad_arr, 0.0, 25.0)),
        np.clip(out["cotaincl"].to_numpy(float), -5.0, 25.0),
        np.rad2deg(out["beta_rad"].to_numpy(float)),
        np.clip(out["h_Lm10t"].to_numpy(float), 0.0, 5.0),
        np.clip(out["ht_Hm0t"].to_numpy(float), -1.0, 30.0),
        np.clip(out["B_Lm10t"].to_numpy(float), 0.0, 1.5),
        np.clip(out["db_Hm0t"].to_numpy(float), 0.0, 10.0),
        np.clip(out["Gc_Lm10t"].to_numpy(float), 0.0, 1.5),
        np.clip(out["Bt_Lm10t"].to_numpy(float), 0.0, 1.5),
        (cotad_arr <= 0.05).astype(float),
        (rc_arr < 0.0).astype(float),
    ])
    return out, X_raw, y, log


def build_clash_artifact() -> dict:
    raw_csv = pd.read_csv(CLASH_CSV)
    df, X_raw, y, imp_log = build_clash_parameters_and_matrix(raw_csv)
    by_name, _, xls_meta = load_xls_citations()

    center = X_raw.mean(axis=0)
    scale = np.maximum(X_raw.std(axis=0), 1e-3)
    scale[-2:] = 1.0
    Xp = ((X_raw - center) / scale) * PHYSICS_WEIGHTS

    rf = _num(df["RF"]).astype(int).to_numpy()
    cf = _num(df["CF"]).astype(int).to_numpy()
    wf = (4 - rf) * (4 - cf)
    wf_ok = wf > 0

    refs_int = _num(df["Reference"]).astype(int).to_numpy()
    names = df["Name"].astype(str).str.strip().tolist()

    records = []
    cited_refs = set()
    uncited_refs = set()
    n_cited_rows = 0
    for i in range(len(df)):
        nm = names[i]
        rid = int(refs_int[i])
        cit = by_name.get(nm)
        if cit is not None:
            n_cited_rows += 1
            cited_refs.add(rid)
        else:
            uncited_refs.add(rid)
        row = df.iloc[i]
        records.append({
            "id": i,
            "test_name": nm,
            "reference_id": rid,
            "reference_citation": cit,
            "hm0_toe_m": float(row["_hm0_t"]),
            "tm_m1_0_toe_s": float(row["_tm10_t"]),
            "beta_deg": float(row["_beta_deg"]),
            "beta_raw_deg": _opt_float(row["_b_raw"]),
            "h_m": float(row["_h_use"]),
            "h_raw_m": _opt_float(row["_h_raw"]),
            "ht_m": float(row["_ht_use"]),
            "ht_raw_m": _opt_float(row["_ht_raw"]),
            "bt_m": float(_num(pd.Series([row["Bt"]])).fillna(0.0).iloc[0]),
            "cotad": float(row["cotad"]),
            "cotau": float(_num(pd.Series([row["cotau"]])).fillna(0.0).iloc[0]),
            "cotaincl": float(row["cotaincl"]),
            "cotaincl_raw": _opt_float(row["_cotaincl_raw"]),
            "rc_m": float(_num(pd.Series([row["Rc"]])).iloc[0]),
            "ac_m": float(row["_ac_use"]),
            "ac_raw_m": _opt_float(row["_ac_raw"]),
            "b_berm_m": float(_num(pd.Series([row["B"]])).fillna(0.0).iloc[0]),
            "hb_m": float(_num(pd.Series([row["hb"]])).fillna(0.0).iloc[0]),
            "gc_m": float(_num(pd.Series([row["Gc"]])).fillna(0.0).iloc[0]),
            "gf": float(row["gf"]),
            "gf_raw": _opt_float(row["_gf_raw"]),
            "rf": int(rf[i]),
            "cf": int(cf[i]),
            "wf": int(wf[i]),
            "wf_pool_eligible": bool(wf_ok[i]),
            "q_obs_m3_s_m": float(row["_q_obs"]),
            "q_star": float(row["q_norm"]),
            "log10_q_star": float(y[i]),
            "raw_features": [float(v) for v in X_raw[i]],
            "weighted_z_features": [float(v) for v in Xp[i]],
        })

    audit_rep = json.loads(CLASH_AUDIT_REPORT.read_text(encoding="utf-8"))
    payload = {
        "schema_version": "clash_analogues_v2",
        "provenance": "[V]/[C]",
        "source_csv": "data/clash/clash_clean.csv",
        "source_xls": "data/clash/Database_20050101.xls",
        "gravity_m_s2": G_CLASH,
        "n_rows": len(records),
        "n_wf_pool": int(wf_ok.sum()),
        "n_wf_zero": int((~wf_ok).sum()),
        "n_references": len(set(int(r) for r in refs_int)),
        "n_references_with_citation": len(cited_refs),
        "n_references_without_citation": len(uncited_refs),
        "n_rows_with_citation": n_cited_rows,
        "n_rows_without_citation": len(records) - n_cited_rows,
        "xls_citation_meta": xls_meta,
        "n_features": len(ANALOGUE_FEATURES),
        "feature_names": ANALOGUE_FEATURES,
        "feature_clip_bounds": FEATURE_CLIP_BOUNDS,
        "physics_weights": PHYSICS_WEIGHTS.tolist(),
        "global_scaler_center": [float(v) for v in center],
        "global_scaler_scale": [float(v) for v in scale],
        "global_scaler_center_rounded6": [round(float(v), 6) for v in center],
        "global_scaler_scale_rounded6": [round(float(v), 6) for v in scale],
        "kernel_defaults": {
            "k_default": 10,
            "k_alt": 15,
            "primary_pool": "wf_gt_0",
            "gaussian_bandwidth_floor": 0.25,
            "inv_sq_offset": 0.05,
            "quantiles": [0.10, 0.25, 0.50, 0.75, 0.90],
        },
        "envelope_gates": {
            "gate_metric": "d_mean",
            "calibrated_on": "k10_gauss_allpool",
            "thresholds": ENVELOPE_THRESHOLDS_ALLPOOL_DMEAN,
            "reference_quantiles": {
                "percentiles": [50, 75, 90, 95, 99],
                "k10_gauss_allpool_d_mean": audit_rep["part_c2_loro_ablation"]["k10_gauss_allpool"]["dmean_quantiles"],
                "k10_gauss_allpool_d_min": audit_rep["part_c2_loro_ablation"]["k10_gauss_allpool"]["d1_quantiles"],
                "k10_gauss_wfpool_d_mean": audit_rep["part_c2_loro_ablation"]["k10_gauss_wfpool"]["dmean_quantiles"],
                "k10_gauss_wfpool_d_min": audit_rep["part_c2_loro_ablation"]["k10_gauss_wfpool"]["d1_quantiles"],
            },
        },
        "imputations_summary": imp_log,
        "records": records,
    }
    CLASH_OUT.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return {"bytes": CLASH_OUT.stat().st_size, "sha256": sha256_file(CLASH_OUT)}


# ---------------------------------------------------------------------------
# Metocean sites_v2_joint.json builder (self-contained, exact .nc math)
# ---------------------------------------------------------------------------
def _sector_labels(dm: np.ndarray) -> np.ndarray:
    out = np.full(dm.shape, "OTHER", dtype="<U8")
    for lbl, a, b in SECTORS:
        m = ((dm >= a) | (dm < b)) if a > b else ((dm >= a) & (dm < b))
        out[m] = lbl
    return out


def _read_masked_to_nan(var) -> np.ndarray:
    arr = var[:]
    if np.ma.isMaskedArray(arr):
        out = np.asarray(arr.data, dtype=np.float32)
        out[np.ma.getmaskarray(arr)] = np.nan
        return out
    return np.asarray(arr, dtype=np.float32)


def _decode_nc_times(t_var) -> np.ndarray:
    raw = np.asarray(t_var[:], dtype=np.float64)
    units = str(getattr(t_var, "units", "")).lower()
    if "hour" in units and "1950" in units:
        base = np.datetime64("1950-01-01T00:00:00", "h")
        return base + raw.astype(np.int64).astype("timedelta64[h]")
    if "second" in units and "1970" in units:
        return np.datetime64("1970-01-01T00:00:00", "s") + raw.astype(np.int64).astype("timedelta64[s]")
    dt_objs = nc.num2date(raw, units=t_var.units, calendar=getattr(t_var, "calendar", "standard"))
    return np.array([np.datetime64(d.strftime("%Y-%m-%dT%H:%M:%S")) for d in dt_objs])


def _load_site_nc(paths: list[Path]):
    t_list, hs_list, tp_list, dm_list, chunks = [], [], [], [], []
    lat_ref, lon_ref = None, None
    var_names_union: set[str] = set()
    for p in paths:
        with nc.Dataset(str(p), "r") as ds:
            var_names_union.update(ds.variables.keys())
            t_c = _decode_nc_times(ds.variables["time"])
            if lat_ref is None:
                lat_ref = np.asarray(ds.variables["latitude"][:], dtype=float)
                lon_ref = np.asarray(ds.variables["longitude"][:], dtype=float)
            hs_c = _read_masked_to_nan(ds.variables["VHM0"])
            tp_c = _read_masked_to_nan(ds.variables["VTPK"])
            dm_c = _read_masked_to_nan(ds.variables["VMDR"])
            if hs_c.ndim == 4:
                hs_c, tp_c, dm_c = hs_c[:, 0, :, :], tp_c[:, 0, :, :], dm_c[:, 0, :, :]
            chunks.append({"file": p.name, "n_time": int(len(t_c)), "t0": str(t_c[0])[:19], "t1": str(t_c[-1])[:19]})
            t_list.append(t_c)
            hs_list.append(hs_c)
            tp_list.append(tp_c)
            dm_list.append(dm_c)

    t_all = np.concatenate(t_list, axis=0)
    hs_all = np.concatenate(hs_list, axis=0)
    tp_all = np.concatenate(tp_list, axis=0)
    dm_all = np.concatenate(dm_list, axis=0)
    order = np.argsort(t_all, kind="stable")
    t_all, hs_all, tp_all, dm_all = t_all[order], hs_all[order], tp_all[order], dm_all[order]
    _, uniq_idx = np.unique(t_all, return_index=True)
    uniq_idx = np.sort(uniq_idx)
    return t_all[uniq_idx], lat_ref, lon_ref, hs_all[uniq_idx], tp_all[uniq_idx], dm_all[uniq_idx], chunks, sorted(var_names_union)


def _median_dt_hours(t: np.ndarray) -> float:
    d = np.diff(np.asarray(t))
    secs = d.astype("timedelta64[s]").astype(np.float64) if d.dtype.kind == "m" else d.astype(np.float64)
    secs = secs[np.isfinite(secs) & (secs > 0)]
    return float(np.median(secs)) / 3600.0 if secs.size else 1.0


def _independent_peaks(t: np.ndarray, hs: np.ndarray, threshold: float, window_h: float = 48.0):
    n = len(hs)
    above = np.where(hs > threshold)[0]
    if above.size == 0:
        return np.array([], dtype=int), np.array([])
    w = int(round(window_h / _median_dt_hours(t)))
    peaks_i, peaks_v = [], []
    used = np.zeros(n, dtype=bool)
    for i in above:
        if used[i]:
            continue
        lo, hi = max(0, i - w), min(n, i + w + 1)
        seg = np.where(used[lo:hi], -np.inf, hs[lo:hi])
        j = lo + int(np.argmax(seg))
        peaks_i.append(j)
        peaks_v.append(float(hs[j]))
        used[lo:hi] = True
    return np.array(peaks_i, dtype=int), np.array(peaks_v, dtype=float)


def _gpd_fit_mle(exc: np.ndarray):
    exc = exc[exc > 0]
    if exc.size < 10:
        return float("nan"), float("nan"), float("nan"), False

    def nll(p):
        xi, lsig = p
        sig = np.exp(lsig)
        y = exc / sig
        if xi == 0:
            return float(np.sum(np.log(sig) + y))
        s = 1 + xi * y
        if np.any(s <= 0):
            return 1e12
        return float(np.sum(np.log(sig) + (1 + 1 / xi) * np.log(s)))

    best = None
    lsig0 = np.log(exc.mean() * 0.5)
    for xi0 in (-0.3, -0.1, 0.0, 0.1, 0.2, 0.3):
        r = optimize.minimize(nll, [xi0, lsig0], method="Nelder-Mead", options={"maxiter": 20000, "xatol": 1e-10, "fatol": 1e-10})
        if best is None or r.fun < best.fun:
            best = r
    xi, lsig = best.x
    return float(xi), float(np.exp(lsig)), float(-best.fun), bool(best.success)


def _gpd_return_level(xi: float, sigma: float, prob_exceed: float) -> float:
    if xi == 0:
        return -np.inf
    if xi <= 0 and prob_exceed >= 1:
        return 0.0
    return float(sigma / xi * (prob_exceed ** (-xi) - 1))


def check_copernicus_auth_readonly() -> bool:
    cli = ROOT / "cad" / ".venv" / "Scripts" / "copernicusmarine.exe"
    if not cli.exists():
        return False
    try:
        res = subprocess.run([str(cli), "login", "--check-credentials-valid"], capture_output=True, text=True, timeout=20)
        return res.returncode == 0
    except Exception:
        return False


def build_sites_artifact() -> dict:
    existing_ext = json.loads(EXTREMES_JSON.read_text(encoding="utf-8"))
    met_rep = json.loads(METOCEAN_AUDIT_REPORT.read_text(encoding="utf-8"))
    cop_auth = check_copernicus_auth_readonly()

    sites_out = {}
    for name, cfg in SITES.items():
        paths = sorted(TMP_NC_DIR.glob(f"{name}_*.nc"))
        t_vals, lat, lon, vhm0_all, vtpk_all, vmdr_all, chunks, raw_vars = _load_site_nc(paths)
        data_vars = [v for v in ("VHM0", "VTPK", "VMDR", "VTM02", "VTM10", "VHM0_WW", "VHM0_SW1") if v in raw_vars]

        n_raw_concat = int(sum(c["n_time"] for c in chunks))
        n_unique_time = int(len(t_vals))
        n_overlap_dupes = n_raw_concat - n_unique_time
        t_start = t_vals[0].astype("datetime64[h]")
        t_end = t_vals[-1].astype("datetime64[h]")
        n_nominal_hours = int((t_end - t_start).astype(int) + 1)
        missing_hours = n_nominal_hours - n_unique_time

        diffs_h = np.diff(t_vals.astype("datetime64[h]")).astype(int)
        gap_idx = np.where(diffs_h > 1)[0]
        gaps = [{"from": str(t_vals[i])[:19], "to": str(t_vals[i + 1])[:19], "gap_hours": int(diffs_h[i] - 1)} for i in gap_idx]

        valid_mask = np.isfinite(vhm0_all).sum(axis=0) > (0.5 * n_unique_time)
        n_sea = int(valid_mask.sum())
        n_total = int(valid_mask.size)
        n_land = n_total - n_sea

        if n_sea == 0:
            sites_out[name] = {
                "site_id": name,
                "label": cfg["label"],
                "status": "LandMaskedUnavailable",
                "provenance": "[NV]",
                "configured_port": {"lat": cfg["lat"], "lon": cfg["lon"]},
                "selected_point": None,
                "dataset_vars": data_vars,
                "vtm02_available": "VTM02" in data_vars,
                "vtm02_s": None,
                "vtm10_available": "VTM10" in data_vars,
                "vtm10_s": None,
                "wind_sea_swell_available": False,
                "n_raw_concat": n_raw_concat,
                "n_unique_time": n_unique_time,
                "n_overlap_dupes": n_overlap_dupes,
                "n_nominal_hours": n_nominal_hours,
                "missing_calendar_hours": missing_hours,
                "gaps": gaps,
                "n_sea_points": 0,
                "n_land_points": n_land,
                "n_total_grid_points": n_total,
                "grid_lat": [float(v) for v in lat],
                "grid_lon": [float(v) for v in lon],
                "pot_extremes": None,
                "tp_grid_bands_s": None,
                "vtpk_discretization": None,
                "tp_conditional_by_hs": [],
                "joint_sector_stats": [],
                "legacy_tp_power_law_r2": None,
                "root_cause": (
                    "All 20 grid points in [35.6875..35.8125N, 1.7083..1.8750E] lie on continental land mask "
                    "(~1.0 deg south of real Larhat coast 36.564N, 1.800E) due to la1=35.48, la2=35.64 typo in _dl_waves_2sites.ps1."
                ),
                "recommended_fix_script": "cad/dl_copernicus_v2.ps1",
                "recommended_fix_bbox": {"la1": 36.50, "la2": 36.75, "lo1": 1.70, "lo2": 1.95},
                "external_bounding_context_not_valid_pot": {
                    "note": "Non-site bounding references only — NEVER use as Larhat POT.",
                    "benihaoua_nearest_sea_pts_km": met_rep["larhat_physical_gap_note"]["closest_existing_benihaoua_sea_pts_to_larhat"],
                    "lem_simar_2108084_literature_hs50_omni_m": 8.36,
                    "lem_simar_2108084_literature_hs50_west_m": 8.19,
                    "lem_simar_provenance": "[L]",
                },
            }
            continue

        sea_indices = np.argwhere(valid_mask)
        dists = [
            float(np.hypot((lon[jj] - cfg["lon"]) * 111.0 * np.cos(np.radians(cfg["lat"])), (lat[ii] - cfg["lat"]) * 111.0))
            for ii, jj in sea_indices
        ]
        bk = int(np.argmin(dists))
        bi, bj = int(sea_indices[bk][0]), int(sea_indices[bk][1])

        hs = vhm0_all[:, bi, bj].astype(float)
        tp = vtpk_all[:, bi, bj].astype(float)
        dm = vmdr_all[:, bi, bj].astype(float)
        good = np.isfinite(hs) & np.isfinite(tp) & np.isfinite(dm)
        hs_g, tp_g, dm_g, t_g = hs[good], tp[good], dm[good], t_vals[good]

        dt_h = _median_dt_hours(t_g)
        n_years = (hs_g.size * dt_h) / (365.25 * 24.0)
        u = float(np.percentile(hs_g, 97.5))
        pk_i, pk_v = _independent_peaks(t_g, hs_g, u, window_h=48.0)
        lam_annual = len(pk_v) / n_years
        xi, sigma, _, _ = _gpd_fit_mle(pk_v - u)
        hs100 = float(u + _gpd_return_level(xi, sigma, 1.0 / (100.0 * lam_annual)))

        tp_bins_list = []
        for lo, hi in HS_BINS:
            lbl = f"{lo:g}-{hi:g}" if hi < 90 else f">={lo:g}"
            m = (hs_g >= lo) & (hs_g < hi)
            if not m.any():
                continue
            t_sub, h_sub = tp_g[m], hs_g[m]
            l0 = G_CLASH * np.square(t_sub) / (2.0 * np.pi)
            sp = h_sub / np.maximum(l0, 1e-12)
            tp_bins_list.append({
                "hs_bin_label": lbl,
                "n_hours": int(m.sum()),
                "pct_time": float(100.0 * m.sum() / len(hs_g)),
                "hs_mean_m": float(h_sub.mean()),
                "tp_mean_s": float(t_sub.mean()),
                "tp_std_s": float(t_sub.std(ddof=1)) if m.sum() > 1 else 0.0,
                "tp_p05_s": float(np.percentile(t_sub, 5)),
                "tp_p25_s": float(np.percentile(t_sub, 25)),
                "tp_p50_s": float(np.percentile(t_sub, 50)),
                "tp_p75_s": float(np.percentile(t_sub, 75)),
                "tp_p95_s": float(np.percentile(t_sub, 95)),
                "tp_min_s": float(t_sub.min()),
                "tp_max_s": float(t_sub.max()),
                "steepness_sp_p10": float(np.percentile(sp, 10)),
                "steepness_sp_p50": float(np.percentile(sp, 50)),
                "steepness_sp_p90": float(np.percentile(sp, 90)),
            })

        sec_all = _sector_labels(dm_g)
        sec_pk = _sector_labels(dm_g[pk_i])
        tp_pk = tp_g[pk_i]
        sector_list = []
        for s_lbl, _, _ in SECTORS:
            ms = sec_all == s_lbl
            mp = sec_pk == s_lbl
            if not ms.any() and not mp.any():
                continue
            by_hs_sec = {}
            for lo, hi in [(0.0, 1.0), (1.0, 2.0), (2.0, 3.0), (3.0, 4.0), (4.0, 99.0)]:
                bl = f"{lo:g}-{hi:g}" if hi < 90 else f">={lo:g}"
                mb = ms & (hs_g >= lo) & (hs_g < hi)
                if mb.sum() > 0:
                    by_hs_sec[bl] = {
                        "n": int(mb.sum()),
                        "pct_of_all": float(100.0 * mb.sum() / len(hs_g)),
                        "tp_p10_s": float(np.percentile(tp_g[mb], 10)),
                        "tp_p50_s": float(np.percentile(tp_g[mb], 50)),
                        "tp_p90_s": float(np.percentile(tp_g[mb], 90)),
                        "tp_mean_s": float(tp_g[mb].mean()),
                    }
            n_pk_s = int(mp.sum())
            sector_list.append({
                "sector": s_lbl,
                "n_hours": int(ms.sum()),
                "pct_time": float(100.0 * ms.sum() / len(hs_g)),
                "hs_mean_m": float(hs_g[ms].mean()),
                "hs_max_m": float(hs_g[ms].max()),
                "tp_p50_s": float(np.percentile(tp_g[ms], 50)),
                "n_storm_peaks": n_pk_s,
                "pct_storm_peaks": float(100.0 * n_pk_s / len(pk_v)),
                "peak_hs_mean_m": float(pk_v[mp].mean()) if n_pk_s else None,
                "peak_hs_max_m": float(pk_v[mp].max()) if n_pk_s else None,
                "peak_tp_p10_s": float(np.percentile(tp_pk[mp], 10)) if n_pk_s else None,
                "peak_tp_p50_s": float(np.percentile(tp_pk[mp], 50)) if n_pk_s else None,
                "peak_tp_p90_s": float(np.percentile(tp_pk[mp], 90)) if n_pk_s else None,
                "peak_tp_max_s": float(tp_pk[mp].max()) if n_pk_s else None,
                "by_hs_bin": by_hs_sec,
            })

        uniq_tp = np.sort(np.unique(np.round(tp_g, 4)))
        ratios_tp = uniq_tp[1:] / uniq_tp[:-1] if len(uniq_tp) > 1 else np.array([])
        ext_entry = existing_ext[name]
        sites_out[name] = {
            "site_id": name,
            "label": cfg["label"],
            "status": "ValidComputed",
            "provenance": "[V]/[C]",
            "configured_port": {"lat": cfg["lat"], "lon": cfg["lon"]},
            "selected_point": {"lat": float(lat[bi]), "lon": float(lon[bj]), "dist_km": float(dists[bk])},
            "dataset_vars": data_vars,
            "vtm02_available": "VTM02" in data_vars,
            "vtm02_s": None,
            "vtm10_available": "VTM10" in data_vars,
            "vtm10_s": None,
            "wind_sea_swell_available": False,
            "n_raw_concat": n_raw_concat,
            "n_unique_time": n_unique_time,
            "n_overlap_dupes": n_overlap_dupes,
            "n_nominal_hours": n_nominal_hours,
            "missing_calendar_hours": missing_hours,
            "n_valid_records": int(hs_g.size),
            "n_nan_at_selected_pt": int((~good).sum()),
            "gaps": gaps,
            "n_sea_points": n_sea,
            "n_land_points": n_land,
            "n_total_grid_points": n_total,
            "pot_extremes": {
                "threshold_p97_5_m": u,
                "n_peaks": int(len(pk_v)),
                "xi": float(xi),
                "sigma": float(sigma),
                "recomputed_hs100_m": hs100,
                "extremes_results_json_hs100_m": float(ext_entry["return_levels"]["100"]),
                "return_levels_m": ext_entry["return_levels"],
                "ic95_bootstrap": ext_entry.get("ci_95"),
            },
            "tp_grid_bands_s": [float(v) for v in uniq_tp],
            "vtpk_discretization": {
                "n_unique_tp_bands": int(len(uniq_tp)),
                "tp_min_s": float(uniq_tp[0]),
                "tp_max_s": float(uniq_tp[-1]),
                "step_ratio_median": float(np.median(ratios_tp)) if ratios_tp.size else None,
                "pct_all_hours_tp_lt_3s": float(100.0 * np.mean(tp_g < 3.0)),
                "pct_all_hours_tp_gt_14s": float(100.0 * np.mean(tp_g > 14.0)),
                "pct_hs_ge_1m_tp_lt_3s": float(100.0 * np.mean(tp_g[hs_g >= 1.0] < 3.0)),
                "pct_hs_ge_1m_tp_gt_14s": float(100.0 * np.mean(tp_g[hs_g >= 1.0] > 14.0)),
            },
            "tp_conditional_by_hs": tp_bins_list,
            "joint_sector_stats": sector_list,
            "legacy_tp_power_law_r2": None,
            "tp_power_law_deprecation_note": "Univariate Tp power law (r2 ~ 0.19) deprecated under AG-07; use tp_conditional_by_hs & joint_sector_stats.",
        }

    lar_ext_path = ROOT / "data" / "houle" / "larhat_extremes_v2.json"
    existing_larhat_reconcile = None
    if lar_ext_path.exists() and SITES_OUT.exists():
        try:
            prev = json.loads(SITES_OUT.read_text(encoding="utf-8"))
            if prev.get("sites", {}).get("larhat", {}).get("status") == "ValidComputed":
                sites_out["larhat"] = prev["sites"]["larhat"]
                existing_larhat_reconcile = prev.get("larhat_extremes_reconciliation")
        except Exception:
            pass

    payload = {
        "schema_version": "sites_v2_joint",
        "dataset_id": "cmems_mod_med_wav_my_4.2km_PT1H-i",
        "dataset_product": "MEDSEA_MULTIYEAR_WAV_006_012 (MEDWAM3i)",
        "copernicus_auth_valid_on_machine": cop_auth,
        "copernicus_download_script": "cad/dl_copernicus_v2.ps1",
        "gravity_m_s2": G_CLASH,
        "available_variables": ["VHM0", "VTPK", "VMDR"],
        "missing_variables": ["VTM02", "VTM10", "VHM0_WW", "VTM01_WW", "VMDR_WW", "VHM0_SW1", "VTM01_SW1", "VMDR_SW1"],
        "bouismail_2024_01_parity": met_rep["bouismail_2024_01_audit"],
        "sites": sites_out,
    }
    if existing_larhat_reconcile is not None:
        payload["larhat_extremes_reconciliation"] = existing_larhat_reconcile
    SITES_OUT.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return {"bytes": SITES_OUT.stat().st_size, "sha256": sha256_file(SITES_OUT)}


# ---------------------------------------------------------------------------
# Strict Round-Trip <= 1e-12 Parity Verification
# ---------------------------------------------------------------------------
def _weighted_quantiles(values: np.ndarray, weights: np.ndarray, qs: tuple[float, ...]) -> np.ndarray:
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
            c_l, c_r = cdf[rows_m, lm], cdf[rows_m, rm]
            t = (q - c_l) / np.maximum(c_r - c_l, 1e-12)
            col[mid] = v_s[rows_m, lm] + t * (v_s[rows_m, rm] - v_s[rows_m, lm])
        out[:, j] = col
    return out


def verify_parity_strict() -> dict:
    tol = 1e-12
    # 1. CLASH verification straight from written JSON on disk
    ca = json.loads(CLASH_OUT.read_text(encoding="utf-8"))
    crep = json.loads(CLASH_AUDIT_REPORT.read_text(encoding="utf-8"))
    recs = ca["records"]
    assert ca["n_rows"] == 8864 and len(recs) == 8864
    assert ca["n_wf_pool"] == 8195
    assert ca["n_references"] == 158
    assert ca["n_references_with_citation"] == 73
    assert ca["n_references_without_citation"] == 85
    assert sum(1 for r in recs if r["reference_citation"] is not None) == 6541
    assert sum(1 for r in recs if r["reference_citation"] is None) == 2323

    # AG-04 strict null preservation checks
    assert sum(1 for r in recs if r["beta_raw_deg"] is None) == 2
    assert sum(1 for r in recs if r["gf_raw"] is None) == 10
    assert sum(1 for r in recs if r["cotaincl_raw"] is None) == 9
    assert sum(1 for r in recs if r["h_raw_m"] is None) == 1

    center = np.array(ca["global_scaler_center"], dtype=float)
    scale = np.array(ca["global_scaler_scale"], dtype=float)
    weights = np.array(ca["physics_weights"], dtype=float)
    raw_mat = np.array([r["raw_features"] for r in recs], dtype=float)
    wz_mat = np.array([r["weighted_z_features"] for r in recs], dtype=float)
    recomp_wz = ((raw_mat - center) / scale) * weights
    max_wz_diff = float(np.max(np.abs(recomp_wz - wz_mat)))
    assert max_wz_diff <= tol, f"weighted_z mismatch {max_wz_diff}"

    c6_rep = np.array(crep["rust_wave2_sizing"]["global_scaler_center"], dtype=float)
    s6_rep = np.array(crep["rust_wave2_sizing"]["global_scaler_scale"], dtype=float)
    max_sc_diff = float(max(np.max(np.abs(np.round(center, 6) - c6_rep)), np.max(np.abs(np.round(scale, 6) - s6_rep))))
    assert max_sc_diff <= tol, f"scaler mismatch {max_sc_diff}"

    # Verify full 158-fold LORO k=10 Gaussian kernel on BOTH allpool and wfpool against v2_clash_audit_report.json
    y = np.array([r["log10_q_star"] for r in recs], dtype=float)
    refs = np.array([r["reference_id"] for r in recs], dtype=int)
    wf_ok = np.array([r["wf_pool_eligible"] for r in recs], dtype=bool)
    uniq_refs = sorted(set(int(r) for r in refs))
    loro_diffs = {}
    for label, pool_mask in [("k10_gauss_allpool", None), ("k10_gauss_wfpool", wf_ok)]:
        y_k10 = np.empty((len(recs), 10), dtype=float)
        d_k10 = np.empty((len(recs), 10), dtype=float)
        for rid in uniq_refs:
            is_q = refs == rid
            is_p = (~is_q) if pool_mask is None else ((~is_q) & pool_mask)
            Xp_raw, Xq_raw = raw_mat[is_p], raw_mat[is_q]
            c_f = Xp_raw.mean(axis=0)
            s_f = np.maximum(Xp_raw.std(axis=0), 1e-3)
            s_f[-2:] = 1.0
            Xp = ((Xp_raw - c_f) / s_f) * weights
            Xq = ((Xq_raw - c_f) / s_f) * weights
            d2 = np.maximum(np.sum(Xq * Xq, axis=1)[:, None] + np.sum(Xp * Xp, axis=1)[None, :] - 2.0 * (Xq @ Xp.T), 0.0)
            part = np.argpartition(d2, kth=9, axis=1)[:, :10]
            dp = np.take_along_axis(d2, part, axis=1)
            ord_l = np.argsort(dp, axis=1)
            idx_k = np.take_along_axis(part, ord_l, axis=1)
            d_k10[is_q] = np.sqrt(np.take_along_axis(dp, ord_l, axis=1))
            y_k10[is_q] = y[is_p][idx_k]

        bw = np.maximum(np.median(d_k10, axis=1, keepdims=True), 0.25)
        w_k = np.exp(-0.5 * (d_k10 / bw) ** 2)
        qs = _weighted_quantiles(y_k10, w_k, (0.10, 0.25, 0.50, 0.75, 0.90))
        res_err = qs[:, 2] - y
        ss = float(np.sum((y - y.mean()) ** 2))
        r2 = float(1.0 - np.sum(res_err**2) / ss)
        rmse = float(np.sqrt(np.mean(res_err**2)))
        bias = float(np.mean(res_err))
        cov10_90 = float(np.mean((y >= qs[:, 0]) & (y <= qs[:, 4])))
        dm_q = [float(np.percentile(d_k10.mean(axis=1), p)) for p in (50, 75, 90, 95, 99)]
        d1_q = [float(np.percentile(d_k10[:, 0], p)) for p in (50, 75, 90, 95, 99)]

        exp_obj = crep["part_c2_loro_ablation"][label]
        exp_ov = exp_obj["overall"]
        diffs = [
            abs(r2 - exp_ov["r2_log10"]),
            abs(rmse - exp_ov["rmse_log10"]),
            abs(bias - exp_ov["bias_log10"]),
            abs(cov10_90 - exp_ov["cov_10_90"]),
            float(np.max(np.abs(np.array(dm_q) - np.array(exp_obj["dmean_quantiles"])))),
            float(np.max(np.abs(np.array(d1_q) - np.array(exp_obj["d1_quantiles"])))),
        ]
        max_d = max(diffs)
        assert max_d <= tol, f"{label} LORO diff {max_d} > {tol}"
        loro_diffs[label] = max_d

    # Threshold parity check
    thr_rep = crep["part_c2_envelope_calibration"]["recommended_thresholds"]
    thr_art = ca["envelope_gates"]["thresholds"]
    max_thr_diff = max(
        abs(thr_art["in_domain_max_d_mean_p90"] - thr_rep["d_in_domain_p90"]),
        abs(thr_art["marginal_max_d_mean_p95"] - thr_rep["d_marginal_p95"]),
        abs(thr_art["extrapolated_max_d_mean_p99"] - thr_rep["d_ood_p99"]),
    )
    assert max_thr_diff <= tol

    # 2. Metocean verification straight from written JSON on disk
    sj = json.loads(SITES_OUT.read_text(encoding="utf-8"))
    mrep = json.loads(METOCEAN_AUDIT_REPORT.read_text(encoding="utf-8"))
    ext = json.loads(EXTREMES_JSON.read_text(encoding="utf-8"))
    max_met_diff = 0.0
    lar = sj["sites"]["larhat"]
    lar_ext_path = ROOT / "data" / "houle" / "larhat_extremes_v2.json"
    if lar_ext_path.exists():
        lar_ext = json.loads(lar_ext_path.read_text(encoding="utf-8"))["larhat"]
        assert lar["status"] == "ValidComputed" and lar["provenance"] == "[V]/[C]"
        assert lar["n_sea_points"] == 27 and lar["n_valid_records"] == 365952
        assert lar["missing_calendar_hours"] == 0
        assert lar["vtm02_available"] is True and lar["vtm10_available"] is True
        max_met_diff = max(
            max_met_diff,
            abs(lar["pot_extremes"]["threshold_p97_5_m"] - lar_ext["threshold"]),
            abs(lar["pot_extremes"]["xi"] - lar_ext["xi"]),
            abs(lar["pot_extremes"]["sigma"] - lar_ext["sigma"]),
            abs(lar["pot_extremes"]["recomputed_hs100_m"] - lar_ext["return_levels"]["100"]),
            abs(lar["vtm02_summary"]["mean_s"] - lar_ext["vtm02_mean"]),
            abs(lar["vtm10_summary"]["mean_s"] - lar_ext["vtm10_mean"]),
        )
        for tb in lar["tp_conditional_by_hs"]:
            mb = lar_ext["tp_conditional_hs"][tb["hs_bin_label"]]
            max_met_diff = max(
                max_met_diff,
                abs(tb["tp_p05_s"] - mb["tp_p05"]),
                abs(tb["tp_p50_s"] - mb["tp_p50"]),
                abs(tb["tp_p95_s"] - mb["tp_p95"]),
            )
        assert "larhat" not in ext, "extremes_results.json kept untouched for Wave 2A Option A"
    else:
        assert lar["status"] == "LandMaskedUnavailable" and lar["provenance"] == "[NV]"
        assert lar["n_sea_points"] == 0 and lar["pot_extremes"] is None and lar["tp_conditional_by_hs"] == []
        assert lar["vtm02_s"] is None and lar["vtm10_s"] is None

    for sname in ("bouismail", "alger", "arzew", "djendjen", "benihaoua"):
        so = sj["sites"][sname]
        mo = mrep["sites"][sname]
        assert so["status"] == "ValidComputed" and so["provenance"] == "[V]/[C]"
        assert so["vtm02_available"] is False and so["vtm02_s"] is None and so["vtm10_s"] is None
        assert so["n_valid_records"] == mo["n_valid_records"] == ext[sname]["n_records"]
        d_pot = max(
            abs(so["pot_extremes"]["threshold_p97_5_m"] - mo["recomputed_pot"]["threshold_p97_5"]),
            abs(so["pot_extremes"]["xi"] - mo["recomputed_pot"]["xi"]),
            abs(so["pot_extremes"]["sigma"] - mo["recomputed_pot"]["sigma"]),
            abs(so["pot_extremes"]["recomputed_hs100_m"] - mo["recomputed_pot"]["hs100"]),
        )
        max_met_diff = max(max_met_diff, d_pot)
        bands_diff = float(np.max(np.abs(np.array(so["tp_grid_bands_s"]) - np.array(mo["joint_conditional_stats"]["vtpk_discretization"]["unique_bands_sample"]))))
        max_met_diff = max(max_met_diff, bands_diff)
        for tb in so["tp_conditional_by_hs"]:
            mb = mo["joint_conditional_stats"]["conditional_tp_by_hs_bin"][tb["hs_bin_label"]]
            max_met_diff = max(
                max_met_diff,
                abs(tb["tp_p05_s"] - mb["tp_p05"]),
                abs(tb["tp_p50_s"] - mb["tp_p50"]),
                abs(tb["tp_p95_s"] - mb["tp_p95"]),
                abs(tb["steepness_sp_p50"] - mb["steepness_sp_p50"]),
            )
        for sb in so["joint_sector_stats"]:
            if sb["n_storm_peaks"] == 0:
                assert sb["peak_tp_p50_s"] is None and sb["peak_hs_max_m"] is None
            else:
                pk_ref = mo["joint_conditional_stats"]["storm_peaks_by_sector"][sb["sector"]]
                max_met_diff = max(max_met_diff, abs(sb["peak_tp_p50_s"] - pk_ref["tp_p50"]))
    assert max_met_diff <= tol, f"Metocean parity diff {max_met_diff}"

    return {
        "max_weighted_z_diff": max_wz_diff,
        "max_scaler_round6_diff": max_sc_diff,
        "loro_k10_max_diff": loro_diffs,
        "threshold_max_diff": max_thr_diff,
        "metocean_max_diff": max_met_diff,
    }


def main() -> None:
    t0 = time.perf_counter()
    print("Building data/clash/clash_analogues_v2.json...")
    clash_meta = build_clash_artifact()
    print("Building data/houle/sites_v2_joint.json...")
    sites_meta = build_sites_artifact()
    print("Verifying strict <= 1e-12 round-trip parity...")
    parity = verify_parity_strict()
    summary = {
        "elapsed_s": round(time.perf_counter() - t0, 2),
        "clash_analogues_v2_json": clash_meta,
        "sites_v2_joint_json": sites_meta,
        "parity_checks": parity,
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
