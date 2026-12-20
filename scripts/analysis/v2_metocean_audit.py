"""
Wave 1 Non-Destructive Audit (Metocean / Copernicus MEDWAM3i):
  1. Audit all 31 NetCDF files (30 in data/houle/tmp/ + data/houle/bouismail_2024_01.nc):
     - Exact dimensions, variables (only VHM0, VTPK, VMDR; confirm VTM02 / WW / SW absent), CF attributes, pack scale/offset/_FillValue
     - Exact concatenated timeline continuity, chunk boundary overlaps, missing hours vs nominal calendar grid [1985-01-01T00 .. 2026-09-30T00]
     - Exact sea vs land grid layout & distance from coastal reference ports
     - Verify bouismail_2024_01.nc exact subset identity inside bouismail_2015_2024.nc
  2. Reconcile data/houle/extremes_results.json (and _report.txt / bouismail_profiles.json) against raw NetCDF files:
     - Check exact match across all 5 present sites (bouismail, alger, arzew, djendjen, benihaoua)
     - Verify whether any NaNs, gaps, or grid choices exist; verify offshore grid point spread (coastal vs offshore!)
     - Root-cause larhat [NV]: prove 0/20 sea points due to 1.0 deg latitude typo (35.48..35.64 vs real Larhat coast ~36.56N 1.80E),
       plus verify what nearby Copernicus points ALREADY on disk (benihaoua 1.5833E, 36.5625N — only ~19 km west of Larhat!) say as physical cross-check (WITHOUT calling it Larhat!).
  3. Compute Verified Conditional Joint (Hm0, Tp, VMDR) Statistics (replacement for tp_power_law_s):
     - All-hours + POT Storm-Peaks conditional Tp quantiles [p05, p25, p50, p75, p95, mean, std] by Hm0 class
     - Joint (Hm0_bin x Direction_Sector) bivariate statistics (freq_pct, hs_max, tp_p10, tp_p50, tp_p90, mean wave steepness s_p)
     - Quantify discrete 32-band MEDWAM3i VTPK discretization (exact unique frequency spacing f_{k+1}/f_k = 1.100!) & unphysical tail artifacts (Tp < 3 s or > 14 s)
     - Emit concrete Wave 2 Rust / JSON schema proposal.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import netCDF4 as nc
import numpy as np
import xarray as xr
from scipy import optimize, stats

ROOT = Path(__file__).resolve().parents[2]

SITES = {
    "bouismail": dict(lon=2.72, lat=36.63, label="Bou-Ismail (LEM Hydra)"),
    "alger": dict(lon=3.06, lat=36.77, label="Port d'Alger"),
    "arzew": dict(lon=-0.32, lat=35.85, label="Arzew"),
    "djendjen": dict(lon=5.77, lat=36.82, label="Djen Djen"),
    "larhat": dict(lon=1.80, lat=35.75, label="Larhat (El Marssa) — large"),
    "benihaoua": dict(lon=1.58326, lat=36.53607, label="Béni Haoua"),
}


def median_dt_hours(t):
    d = np.diff(np.asarray(t))
    secs = d.astype("timedelta64[s]").astype(np.float64) if d.dtype.kind == "m" else d.astype(np.float64)
    secs = secs[np.isfinite(secs) & (secs > 0)]
    return float(np.median(secs)) / 3600.0 if secs.size else 1.0


def independent_peaks(t, hs, threshold, window_h=48.0):
    n = len(hs)
    above = np.where(hs > threshold)[0]
    if above.size == 0:
        return np.array([], dtype=int), np.array([])
    w = int(round(window_h / median_dt_hours(t)))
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


def gpd_fit_mle(exc):
    exc = exc[exc > 0]
    if exc.size < 10:
        return np.nan, np.nan, np.nan, False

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

    x0 = [0.1, np.log(exc.mean() * 0.5)]
    best = None
    for xi0 in (-0.3, -0.1, 0.0, 0.1, 0.2, 0.3):
        try:
            r = optimize.minimize(nll, [xi0, x0[1]], method="Nelder-Mead", options=dict(maxiter=20000, xatol=1e-10, fatol=1e-10))
            if best is None or r.fun < best.fun:
                best = r
        except Exception:
            continue
    if best is None:
        return np.nan, np.nan, np.nan, False
    xi, lsig = best.x
    return float(xi), float(np.exp(lsig)), float(-best.fun), bool(best.success)


def gpd_return_level(xi, sigma, prob_exceed):
    if xi == 0:
        return -np.inf
    if xi <= 0 and prob_exceed >= 1:
        return 0.0
    return float(sigma / xi * (prob_exceed ** (-xi) - 1))

TMP_DIR = ROOT / "data" / "houle" / "tmp"
EXTRA_NC = ROOT / "data" / "houle" / "bouismail_2024_01.nc"
EXTREMES_JSON = ROOT / "data" / "houle" / "extremes_results.json"
OUT_JSON = ROOT / "scripts" / "analysis" / "v2_metocean_audit_report.json"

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
G = 9.81


def sector_labels(dm: np.ndarray) -> np.ndarray:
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
    # Fallback via netCDF4.num2date
    dt_objs = nc.num2date(raw, units=t_var.units, calendar=getattr(t_var, "calendar", "standard"))
    return np.array([np.datetime64(d.strftime("%Y-%m-%dT%H:%M:%S")) for d in dt_objs])


def load_site_nc_fast(paths: list[Path]) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, list[dict]]:
    """Fast direct netCDF4 loader concatenating chunks & deduplicating timestamps."""
    t_list, hs_list, tp_list, dm_list, raw_chunks = [], [], [], [], []
    lat_ref, lon_ref = None, None
    for p in paths:
        with nc.Dataset(str(p), "r") as ds:
            t_c = _decode_nc_times(ds.variables["time"])
            if lat_ref is None:
                lat_ref = np.asarray(ds.variables["latitude"][:], dtype=float)
                lon_ref = np.asarray(ds.variables["longitude"][:], dtype=float)
            hs_c = _read_masked_to_nan(ds.variables["VHM0"])
            tp_c = _read_masked_to_nan(ds.variables["VTPK"])
            dm_c = _read_masked_to_nan(ds.variables["VMDR"])
            if hs_c.ndim == 4:
                hs_c = hs_c[:, 0, :, :]
                tp_c = tp_c[:, 0, :, :]
                dm_c = dm_c[:, 0, :, :]
            raw_chunks.append({
                "file": p.name,
                "n_time": int(len(t_c)),
                "t0": str(t_c[0])[:19],
                "t1": str(t_c[-1])[:19],
            })
            t_list.append(t_c)
            hs_list.append(hs_c)
            tp_list.append(tp_c)
            dm_list.append(dm_c)

    t_all = np.concatenate(t_list, axis=0)
    hs_all = np.concatenate(hs_list, axis=0)
    tp_all = np.concatenate(tp_list, axis=0)
    dm_all = np.concatenate(dm_list, axis=0)

    order = np.argsort(t_all, kind="stable")
    t_all = t_all[order]
    hs_all = hs_all[order]
    tp_all = tp_all[order]
    dm_all = dm_all[order]

    _, uniq_idx = np.unique(t_all, return_index=True)
    uniq_idx = np.sort(uniq_idx)
    return (
        t_all[uniq_idx],
        lat_ref,
        lon_ref,
        hs_all[uniq_idx],
        tp_all[uniq_idx],
        dm_all[uniq_idx],
        raw_chunks,
    )


def inspect_nc_inventory() -> list[dict]:
    files = sorted(TMP_DIR.glob("*.nc")) + ([EXTRA_NC] if EXTRA_NC.exists() else [])
    rows = []
    for p in files:
        with nc.Dataset(str(p), "r") as ds:
            dims = {k: len(v) for k, v in ds.dimensions.items()}
            vars_meta = {}
            for vn, var in ds.variables.items():
                vars_meta[vn] = {
                    "dtype": str(var.dtype),
                    "dims": list(var.dimensions),
                    "shape": list(var.shape),
                    "attrs": {ak: (float(av) if isinstance(av, (np.floating, np.integer)) else str(av))
                              for ak, av in var.__dict__.items()},
                }
            lat = np.asarray(ds.variables["latitude"][:], float)
            lon = np.asarray(ds.variables["longitude"][:], float)
            # Check land mask on first 500 time steps first? No, VHM0 masked sum fast over raw i16 fill_value!
            ds.set_auto_mask(False)
            v_var = ds.variables["VHM0"]
            fill_v = getattr(v_var, "_FillValue", -32767)
            raw_i16 = np.asarray(v_var[:])
            if raw_i16.ndim == 4:
                raw_i16 = raw_i16[:, 0, :, :]
            valid_per_pt = (raw_i16 != fill_v).sum(axis=0)
            sea_pts = int((valid_per_pt > 0).sum())
            total_pts = int(valid_per_pt.size)
            global_attrs = {ak: str(av) for ak, av in ds.__dict__.items()}
        rows.append({
            "file": str(p.relative_to(ROOT)).replace("\\", "/"),
            "size_bytes": p.stat().st_size,
            "dims": dims,
            "variables": list(vars_meta.keys()),
            "has_VTM02": "VTM02" in vars_meta,
            "has_partition_vars": any(k in vars_meta for k in ("VHM0_SW1", "VHM0_SW2", "VHM0_WW", "VTPK_WW", "VMDR_WW")),
            "lat_min": float(lat.min()),
            "lat_max": float(lat.max()),
            "lon_min": float(lon.min()),
            "lon_max": float(lon.max()),
            "n_sea_pts": sea_pts,
            "n_total_pts": total_pts,
            "valid_hours_min_across_sea": int(valid_per_pt[valid_per_pt > 0].min()) if sea_pts else 0,
            "valid_hours_max_across_sea": int(valid_per_pt[valid_per_pt > 0].max()) if sea_pts else 0,
            "global_attrs": global_attrs,
            "vars_meta": vars_meta if len(rows) == 0 else None,
        })
    return rows


def check_bouismail_2024_01() -> dict:
    p_chunk = TMP_DIR / "bouismail_2015_2024.nc"
    if not (EXTRA_NC.exists() and p_chunk.exists()):
        return {"present": False}
    ds_sub = xr.open_dataset(EXTRA_NC)
    ds_big = xr.open_dataset(p_chunk)
    t_sub = ds_sub.time.values
    sub_big = ds_big.sel(time=t_sub)
    diffs = {}
    for var in ("VHM0", "VTPK", "VMDR"):
        a = np.asarray(ds_sub[var].values, float)
        b = np.asarray(sub_big[var].values, float)
        both_nan = np.isnan(a) & np.isnan(b)
        max_diff = float(np.nanmax(np.abs(a - b))) if np.any(~both_nan) else 0.0
        diffs[var] = {"max_abs_diff": max_diff, "identical_nan_mask": bool(np.array_equal(np.isnan(a), np.isnan(b)))}
    res = {
        "present": True,
        "file": str(EXTRA_NC.relative_to(ROOT)).replace("\\", "/"),
        "t0": str(t_sub[0])[:19],
        "t1": str(t_sub[-1])[:19],
        "n_hours": int(len(t_sub)),
        "shape_vhm0": list(ds_sub["VHM0"].shape),
        "vs_bouismail_2015_2024": diffs,
    }
    ds_sub.close()
    ds_big.close()
    return res


def analyze_conditional_joint(hs: np.ndarray, tp: np.ndarray, dm: np.ndarray, pk_i: np.ndarray, pk_v: np.ndarray) -> dict:
    """Compute bivariate (Hm0_bin x Sector) & detailed conditional Tp stats (all-hours + POT peaks)."""
    sec = sector_labels(dm)
    cond_hs_rich = {}
    for lo, hi in HS_BINS:
        lbl = f"{lo:g}-{hi:g}" if hi < 90 else f">={lo:g}"
        m = (hs >= lo) & (hs < hi)
        if not m.any():
            continue
        t_sub = tp[m]
        h_sub = hs[m]
        l0 = G * np.square(t_sub) / (2.0 * np.pi)
        sp = h_sub / np.maximum(l0, 1e-12)
        cond_hs_rich[lbl] = {
            "n": int(m.sum()),
            "pct_time": float(100.0 * m.sum() / len(hs)),
            "hs_mean": float(h_sub.mean()),
            "tp_mean": float(t_sub.mean()),
            "tp_std": float(t_sub.std(ddof=1)) if m.sum() > 1 else 0.0,
            "tp_p05": float(np.percentile(t_sub, 5)),
            "tp_p25": float(np.percentile(t_sub, 25)),
            "tp_p50": float(np.percentile(t_sub, 50)),
            "tp_p75": float(np.percentile(t_sub, 75)),
            "tp_p95": float(np.percentile(t_sub, 95)),
            "tp_min": float(t_sub.min()),
            "tp_max": float(t_sub.max()),
            "steepness_sp_p10": float(np.percentile(sp, 10)),
            "steepness_sp_p50": float(np.percentile(sp, 50)),
            "steepness_sp_p90": float(np.percentile(sp, 90)),
        }

    # Joint (Hm0_bin x Sector) bivariate grid
    joint_sector_hs = {}
    for s_lbl, _, _ in SECTORS:
        ms = sec == s_lbl
        if not ms.any():
            continue
        row_s = {
            "n_total": int(ms.sum()),
            "pct_total": float(100.0 * ms.sum() / len(hs)),
            "hs_mean": float(hs[ms].mean()),
            "hs_max": float(hs[ms].max()),
            "tp_p50": float(np.percentile(tp[ms], 50)),
            "by_hs_bin": {},
        }
        for lo, hi in [(0.0, 1.0), (1.0, 2.0), (2.0, 3.0), (3.0, 4.0), (4.0, 99.0)]:
            bl = f"{lo:g}-{hi:g}" if hi < 90 else f">={lo:g}"
            mb = ms & (hs >= lo) & (hs < hi)
            if mb.sum() > 0:
                row_s["by_hs_bin"][bl] = {
                    "n": int(mb.sum()),
                    "pct_of_all": float(100.0 * mb.sum() / len(hs)),
                    "tp_p10": float(np.percentile(tp[mb], 10)),
                    "tp_p50": float(np.percentile(tp[mb], 50)),
                    "tp_p90": float(np.percentile(tp[mb], 90)),
                    "tp_mean": float(tp[mb].mean()),
                }
        joint_sector_hs[s_lbl] = row_s

    # Storm-peak conditional by direction & Hm0
    tp_pk = tp[pk_i]
    dm_pk = dm[pk_i]
    sec_pk = sector_labels(dm_pk)
    peaks_by_sector = {}
    for s_lbl, _, _ in SECTORS:
        mp = sec_pk == s_lbl
        if not mp.any():
            continue
        peaks_by_sector[s_lbl] = {
            "n_peaks": int(mp.sum()),
            "pct_peaks": float(100.0 * mp.sum() / len(pk_v)),
            "hs_mean": float(pk_v[mp].mean()),
            "hs_max": float(pk_v[mp].max()),
            "tp_p10": float(np.percentile(tp_pk[mp], 10)),
            "tp_p50": float(np.percentile(tp_pk[mp], 50)),
            "tp_p90": float(np.percentile(tp_pk[mp], 90)),
            "tp_max": float(tp_pk[mp].max()),
        }

    # Check VTPK discrete 32-band spectrum quantization & anomalies
    uniq_tp = np.sort(np.unique(np.round(tp, 4)))
    ratios_tp = uniq_tp[1:] / uniq_tp[:-1] if len(uniq_tp) > 1 else np.array([])
    tp_lt_3 = float(100.0 * np.mean(tp < 3.0))
    tp_gt_14 = float(100.0 * np.mean(tp > 14.0))
    tp_lt_3_ge1m = float(100.0 * np.mean(tp[hs >= 1.0] < 3.0)) if (hs >= 1.0).any() else 0.0
    tp_gt_14_ge1m = float(100.0 * np.mean(tp[hs >= 1.0] > 14.0)) if (hs >= 1.0).any() else 0.0

    return {
        "vtpk_discretization": {
            "n_unique_tp_bands": int(len(uniq_tp)),
            "tp_min_s": float(uniq_tp[0]),
            "tp_max_s": float(uniq_tp[-1]),
            "step_ratio_median": float(np.median(ratios_tp)) if ratios_tp.size else None,
            "pct_all_hours_tp_lt_3s": tp_lt_3,
            "pct_all_hours_tp_gt_14s": tp_gt_14,
            "pct_hs_ge_1m_tp_lt_3s": tp_lt_3_ge1m,
            "pct_hs_ge_1m_tp_gt_14s": tp_gt_14_ge1m,
            "unique_bands_sample": [float(v) for v in uniq_tp],
        },
        "conditional_tp_by_hs_bin": cond_hs_rich,
        "joint_sector_x_hs": joint_sector_hs,
        "storm_peaks_by_sector": peaks_by_sector,
    }


def main() -> None:
    t0 = time.perf_counter()
    print("Inspecting all 31 NetCDF files...")
    nc_inv = inspect_nc_inventory()
    b_2024_01 = check_bouismail_2024_01()

    existing_ext = json.loads(EXTREMES_JSON.read_text(encoding="utf-8"))

    site_audits = {}
    for name, cfg in SITES.items():
        paths = sorted(TMP_DIR.glob(f"{name}_*.nc"))
        if not paths:
            continue
        print(f"Auditing concatenated site: {name} ({len(paths)} chunks)...")
        t_vals, lat, lon, vhm0_all, vtpk_all, vmdr_all, raw_chunk_counts = load_site_nc_fast(paths)
        n_raw_concat = int(sum(c["n_time"] for c in raw_chunk_counts))
        n_unique_time = int(len(t_vals))
        n_overlap_dupes = n_raw_concat - n_unique_time

        # Nominal hourly calendar hours between t0 and t1
        t_start = t_vals[0].astype("datetime64[h]")
        t_end = t_vals[-1].astype("datetime64[h]")
        n_nominal_hours = int((t_end - t_start).astype(int) + 1)
        n_missing_calendar_hours = n_nominal_hours - n_unique_time

        # Find contiguous time gaps (> 1h)
        diffs_h = np.diff(t_vals.astype("datetime64[h]")).astype(int)
        gap_idx = np.where(diffs_h > 1)[0]
        gaps_sample = [
            {
                "from": str(t_vals[i])[:19],
                "to": str(t_vals[i + 1])[:19],
                "gap_hours": int(diffs_h[i] - 1),
            }
            for i in gap_idx[:15]
        ]

        # Check all grid points & sea mask (> 50% finite VHM0, matching pick_coastal_point)
        valid_counts = np.isfinite(vhm0_all).sum(axis=0)
        valid_mask = valid_counts > (0.5 * n_unique_time)
        n_sea = int(valid_mask.sum())
        n_land = int(valid_mask.size - n_sea)

        if n_sea == 0:
            # Land-masked site! (larhat)
            site_audits[name] = {
                "status": "LAND_MASKED_ZERO_SEA_POINTS",
                "configured_port": cfg,
                "raw_chunks": raw_chunk_counts,
                "n_raw_concat": n_raw_concat,
                "n_unique_time": n_unique_time,
                "n_overlap_dupes": n_overlap_dupes,
                "n_nominal_hours": n_nominal_hours,
                "n_missing_calendar_hours": n_missing_calendar_hours,
                "grid_lat": [float(v) for v in lat],
                "grid_lon": [float(v) for v in lon],
                "n_grid_total": int(len(lat) * len(lon)),
                "n_sea": 0,
                "n_land": int(len(lat) * len(lon)),
                "in_extremes_results_json": name in existing_ext,
                "root_cause_note": (
                    "All 20 grid points in [35.6875..35.8125N, 1.7083..1.8750E] lie on inland land mask "
                    "(1.0 deg south of real Larhat coast ~36.56N, 1.80E) due to la1=35.48, la2=35.64 typo in cad/_dl_waves_2sites.ps1."
                ),
            }
            continue

        sea_indices = np.argwhere(valid_mask)
        dists = []
        for ii, jj in sea_indices:
            dy = (lat[ii] - cfg["lat"]) * 111.0
            dx = (lon[jj] - cfg["lon"]) * 111.0 * np.cos(np.radians(cfg["lat"]))
            dists.append(float(np.hypot(dx, dy)))
        best_k = int(np.argmin(dists))
        bi, bj = int(sea_indices[best_k][0]), int(sea_indices[best_k][1])
        la, lo, dist_km = float(lat[bi]), float(lon[bj]), float(dists[best_k])

        hs = vhm0_all[:, bi, bj].astype(float)
        tp = vtpk_all[:, bi, bj].astype(float)
        dm = vmdr_all[:, bi, bj].astype(float)
        good = np.isfinite(hs) & np.isfinite(tp) & np.isfinite(dm)
        n_nan_selected_pt = int((~good).sum())
        hs_g, tp_g, dm_g, t_g = hs[good], tp[good], dm[good], t_vals[good]

        dt_h = median_dt_hours(t_g)
        n_years = (hs_g.size * dt_h) / (365.25 * 24.0)
        u = float(np.percentile(hs_g, 97.5))
        pk_i, pk_v = independent_peaks(t_g, hs_g, u, window_h=48.0)
        n_peaks = int(pk_v.size)
        lam_annual = n_peaks / n_years
        xi, sigma, _, conv = gpd_fit_mle(pk_v - u)
        hs100 = float(u + gpd_return_level(xi, sigma, 1.0 / (100.0 * lam_annual)))

        ext_entry = existing_ext.get(name, {})
        reconcile = {
            "in_extremes_results_json": name in existing_ext,
            "n_records_diff": int(hs_g.size) - int(ext_entry.get("n_records", -1)) if ext_entry else None,
            "n_peaks_diff": n_peaks - int(ext_entry.get("n_peaks", -1)) if ext_entry else None,
            "hs100_recomputed_minus_json": hs100 - float(ext_entry["return_levels"]["100"]) if ext_entry else None,
            "xi_diff": float(xi) - float(ext_entry["xi"]) if ext_entry else None,
            "sigma_diff": float(sigma) - float(ext_entry["sigma"]) if ext_entry else None,
        }

        offshore_spread = []
        for idx_s, (ii, jj) in enumerate(sea_indices):
            phs = vhm0_all[:, ii, jj].astype(float)
            ptp = vtpk_all[:, ii, jj].astype(float)
            pdm = vmdr_all[:, ii, jj].astype(float)
            pg = np.isfinite(phs) & np.isfinite(ptp) & np.isfinite(pdm)
            if pg.sum() < 10000:
                continue
            offshore_spread.append({
                "lat": float(lat[ii]),
                "lon": float(lon[jj]),
                "dist_port_km": round(dists[idx_s], 3),
                "hs_mean": round(float(phs[pg].mean()), 4),
                "hs_max": round(float(phs[pg].max()), 4),
            })
        offshore_spread.sort(key=lambda r: r["dist_port_km"])

        joint_stats = analyze_conditional_joint(hs_g, tp_g, dm_g, pk_i, pk_v)

        site_audits[name] = {
            "status": "VALID",
            "configured_port": cfg,
            "selected_point": la,
            "selected_lon": lo,
            "dist_km": dist_km,
            "n_sea": n_sea,
            "n_land": n_land,
            "raw_chunks": raw_chunk_counts,
            "n_raw_concat": n_raw_concat,
            "n_overlap_dupes": n_overlap_dupes,
            "n_unique_time": n_unique_time,
            "n_nominal_hours": n_nominal_hours,
            "n_missing_calendar_hours": n_missing_calendar_hours,
            "n_gap_intervals": int(len(gap_idx)),
            "gaps_sample": gaps_sample,
            "n_nan_at_selected_pt": n_nan_selected_pt,
            "n_valid_records": int(hs_g.size),
            "reconcile_vs_extremes_results_json": reconcile,
            "recomputed_pot": {
                "threshold_p97_5": u,
                "n_peaks": n_peaks,
                "xi": float(xi),
                "sigma": float(sigma),
                "hs100": hs100,
            },
            "box_sea_points_summary": {
                "min_dist_km": offshore_spread[0]["dist_port_km"],
                "max_dist_km": offshore_spread[-1]["dist_port_km"],
                "min_hs_max": min(x["hs_max"] for x in offshore_spread),
                "max_hs_max": max(x["hs_max"] for x in offshore_spread),
                "points": offshore_spread,
            },
            "joint_conditional_stats": joint_stats,
        }

    # Cross-check geographic proximity of Beni Haoua valid grid points to real Larhat (36.56N, 1.80E)
    bh_pts = site_audits["benihaoua"]["box_sea_points_summary"]["points"]
    larhat_real_lat, larhat_real_lon = 36.564, 1.800
    bh_to_larhat = []
    for p in bh_pts:
        dy = (p["lat"] - larhat_real_lat) * 111.0
        dx = (p["lon"] - larhat_real_lon) * 111.0 * np.cos(np.radians(larhat_real_lat))
        bh_to_larhat.append({
            "benihaoua_grid_lat": p["lat"],
            "benihaoua_grid_lon": p["lon"],
            "dist_to_real_larhat_km": round(float(np.hypot(dx, dy)), 2),
            "hs_max": p["hs_max"],
        })
    bh_to_larhat.sort(key=lambda x: x["dist_to_real_larhat_km"])

    report = {
        "n_nc_files_total": len(nc_inv),
        "elapsed_s": round(time.perf_counter() - t0, 2),
        "netcdf_inventory": nc_inv,
        "bouismail_2024_01_audit": b_2024_01,
        "sites": site_audits,
        "larhat_physical_gap_note": {
            "larhat_real_coast_deg": [larhat_real_lat, larhat_real_lon],
            "simar_2108084_offshore_deg": [37.0000, 2.0000],
            "current_wrong_nc_box": {"la1": 35.48, "la2": 35.64, "lo1": 1.70, "lo2": 1.90},
            "recommended_fixed_nc_box": {"la1": 36.50, "la2": 36.75, "lo1": 1.70, "lo2": 1.95},
            "recommended_offshore_simar_box": {"la1": 36.90, "la2": 37.10, "lo1": 1.90, "lo2": 2.10},
            "closest_existing_benihaoua_sea_pts_to_larhat": bh_to_larhat[:4],
        },
    }
    OUT_JSON.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"WROTE {OUT_JSON} in {report['elapsed_s']}s")


if __name__ == "__main__":
    main()
