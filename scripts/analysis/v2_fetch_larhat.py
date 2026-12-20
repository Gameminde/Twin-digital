"""Fetch corrected coastal Larhat Copernicus subset (<=180s/chunk timeout) & compute POT + joint (Hm0, Tp, VTM02, VTM10, VMDR).

Per #44:
- Bbox: lat 36.50..36.75N, lon 1.70..1.95E, real coastal reference (36.564N, 1.800E)
- Ranges: 1985..2026 with T23:00:00 chunk end timestamps (closing the 92h gaps)
- Variables: VHM0, VTPK, VTM02, VTM10, VMDR
- Stages into data/houle/tmp_v2/larhat_{y1}_{y2}_v2.nc so data/houle/tmp/ stays intact until verified.
- If ANY chunk fails, times out (>180s), or returns 0 sea points, aborts cleanly preserving larhat [NV].
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import time
from pathlib import Path

import netCDF4 as nc
import numpy as np
from scipy import optimize, stats

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "cad" / ".venv" / "Scripts" / "copernicusmarine.exe"
OUT_NC_DIR = ROOT / "data" / "houle" / "tmp_v2"
SITES_V2_JSON = ROOT / "data" / "houle" / "sites_v2_joint.json"
EXTREMES_JSON = ROOT / "data" / "houle" / "extremes_results.json"
LARHAT_EXT_OUT = ROOT / "data" / "houle" / "larhat_extremes_v2.json"

LARHAT_COAST_LAT = 36.564
LARHAT_COAST_LON = 1.800
BBOX = dict(lo1=1.70, lo2=1.95, la1=36.50, la2=36.75)
RANGES = [
    ("1985-01-01T00:00:00", "1994-12-31T23:00:00"),
    ("1995-01-01T00:00:00", "2004-12-31T23:00:00"),
    ("2005-01-01T00:00:00", "2014-12-31T23:00:00"),
    ("2015-01-01T00:00:00", "2024-12-31T23:00:00"),
    ("2025-01-01T00:00:00", "2026-09-30T23:00:00"),
]
VARS = ["VHM0", "VTPK", "VTM02", "VTM10", "VMDR"]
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
RETURN_PERIODS = [1, 2, 5, 10, 20, 30, 50, 100, 200]
G = 9.81


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_chunks(timeout_s: int = 180) -> list[Path]:
    OUT_NC_DIR.mkdir(parents=True, exist_ok=True)
    paths: list[Path] = []
    for t0, t1 in RANGES:
        y1, y2 = t0[:4], t1[:4]
        fn = f"larhat_{y1}_{y2}_v2.nc"
        out_p = OUT_NC_DIR / fn
        if out_p.exists() and out_p.stat().st_size > 10000:
            try:
                with nc.Dataset(str(out_p), "r") as ds:
                    if all(v in ds.variables for v in VARS) and len(ds.variables["time"]) > 1000:
                        print(f"REUSE verified staged chunk {fn} ({out_p.stat().st_size} B)")
                        paths.append(out_p)
                        continue
            except Exception:
                out_p.unlink(missing_ok=True)

        tmp_p = OUT_NC_DIR / f".partial_{fn}"
        tmp_p.unlink(missing_ok=True)
        cmd = [
            str(CLI),
            "subset",
            "--dataset-id", "cmems_mod_med_wav_my_4.2km_PT1H-i",
            "--minimum-longitude", str(BBOX["lo1"]),
            "--maximum-longitude", str(BBOX["lo2"]),
            "--minimum-latitude", str(BBOX["la1"]),
            "--maximum-latitude", str(BBOX["la2"]),
            "--start-datetime", t0,
            "--end-datetime", t1,
            "--output-directory", str(OUT_NC_DIR),
            "--output-filename", tmp_p.name,
        ]
        for v in VARS:
            cmd.extend(["--variable", v])
        print(f"Downloading {fn} ({t0} .. {t1}, timeout={timeout_s}s)...")
        ts = time.perf_counter()
        try:
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_s)
        except subprocess.TimeoutExpired as exc:
            tmp_p.unlink(missing_ok=True)
            raise RuntimeError(f"Chunk {fn} exceeded {timeout_s}s timeout") from exc
        if res.returncode != 0 or not tmp_p.exists() or tmp_p.stat().st_size < 10000:
            tmp_p.unlink(missing_ok=True)
            tail = (res.stderr or res.stdout or "")[-600:]
            raise RuntimeError(f"Chunk {fn} failed (rc={res.returncode}): {tail}")
        tmp_p.replace(out_p)
        print(f"  OK {fn}: {out_p.stat().st_size} B in {time.perf_counter()-ts:.1f}s")
        paths.append(out_p)
    return paths


def _read_masked(var) -> np.ndarray:
    arr = var[:]
    if np.ma.isMaskedArray(arr):
        out = np.asarray(arr.data, dtype=np.float32)
        out[np.ma.getmaskarray(arr)] = np.nan
        return out
    return np.asarray(arr, dtype=np.float32)


def _decode_times(t_var) -> np.ndarray:
    raw = np.asarray(t_var[:], dtype=np.float64)
    units = str(getattr(t_var, "units", "")).lower()
    if "hour" in units and "1950" in units:
        return np.datetime64("1950-01-01T00:00:00", "h") + raw.astype(np.int64).astype("timedelta64[h]")
    if "second" in units and "1970" in units:
        return np.datetime64("1970-01-01T00:00:00", "s") + raw.astype(np.int64).astype("timedelta64[s]")
    dt_objs = nc.num2date(raw, units=t_var.units, calendar=getattr(t_var, "calendar", "standard"))
    return np.array([np.datetime64(d.strftime("%Y-%m-%dT%H:%M:%S")) for d in dt_objs])


def _sector_labels(dm: np.ndarray) -> np.ndarray:
    out = np.full(dm.shape, "OTHER", dtype="<U8")
    for lbl, a, b in SECTORS:
        m = ((dm >= a) | (dm < b)) if a > b else ((dm >= a) & (dm < b))
        out[m] = lbl
    return out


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


def _bootstrap_ci95(peaks: np.ndarray, u: float, lam_annual: float, nboot: int = 2000, seed: int = 42):
    rng = np.random.default_rng(seed)
    exc_all = peaks - u
    exc_all = exc_all[exc_all > 0]
    n = len(exc_all)
    boots: dict[str, list[float]] = {str(T): [] for T in RETURN_PERIODS}
    n_ok = 0
    for _ in range(nboot):
        samp = rng.choice(exc_all, size=n, replace=True)
        # Fast PWM/MOM fit inside bootstrap? No, follow _wave_extremes fast MLE starting around full MLE? Use L-BFGS / Nelder-Mead
        xi_b, sig_b, _, conv = _gpd_fit_mle(samp)
        if not np.isfinite(xi_b) or not np.isfinite(sig_b) or sig_b <= 0 or not conv:
            continue
        n_ok += 1
        for T in RETURN_PERIODS:
            boots[str(T)].append(u + _gpd_return_level(xi_b, sig_b, 1.0 / (T * lam_annual)))
    ci95 = {}
    for T in RETURN_PERIODS:
        arr = np.asarray(boots[str(T)], dtype=float)
        arr = arr[np.isfinite(arr)]
        ci95[str(T)] = [float(np.percentile(arr, 2.5)), float(np.percentile(arr, 97.5))] if arr.size >= 20 else [float("nan"), float("nan")]
    return ci95, n_ok


def analyze_larhat(paths: list[Path]) -> tuple[dict, dict]:
    t_list, arrays, chunks = [], {v: [] for v in VARS}, []
    lat_ref, lon_ref = None, None
    for p in paths:
        with nc.Dataset(str(p), "r") as ds:
            for v in VARS:
                if v not in ds.variables:
                    raise RuntimeError(f"Missing variable {v} in {p.name}")
            tc = _decode_times(ds.variables["time"])
            if lat_ref is None:
                lat_ref = np.asarray(ds.variables["latitude"][:], float)
                lon_ref = np.asarray(ds.variables["longitude"][:], float)
            chunks.append({"file": p.name, "n_time": int(len(tc)), "t0": str(tc[0])[:19], "t1": str(tc[-1])[:19], "sha256": sha256_file(p)})
            t_list.append(tc)
            for v in VARS:
                arr = _read_masked(ds.variables[v])
                if arr.ndim == 4:
                    arr = arr[:, 0, :, :]
                arrays[v].append(arr)

    t_all = np.concatenate(t_list, axis=0)
    order = np.argsort(t_all, kind="stable")
    t_all = t_all[order]
    _, uniq_idx = np.unique(t_all, return_index=True)
    uniq_idx = np.sort(uniq_idx)
    t_vals = t_all[uniq_idx]
    for v in VARS:
        arrays[v] = np.concatenate(arrays[v], axis=0)[order][uniq_idx]

    n_raw_concat = sum(c["n_time"] for c in chunks)
    n_unique_time = len(t_vals)
    t_start = t_vals[0].astype("datetime64[h]")
    t_end = t_vals[-1].astype("datetime64[h]")
    n_nominal_hours = int((t_end - t_start).astype(int) + 1)
    missing_hours = n_nominal_hours - n_unique_time
    diffs_h = np.diff(t_vals.astype("datetime64[h]")).astype(int)
    gap_idx = np.where(diffs_h > 1)[0]
    gaps = [{"from": str(t_vals[i])[:19], "to": str(t_vals[i + 1])[:19], "gap_hours": int(diffs_h[i] - 1)} for i in gap_idx]

    vhm0_all = arrays["VHM0"]
    valid_mask = np.isfinite(vhm0_all).sum(axis=0) > (0.5 * n_unique_time)
    n_sea = int(valid_mask.sum())
    n_total = int(valid_mask.size)
    if n_sea == 0:
        raise RuntimeError(f"Zero sea points found in Larhat box lat={lat_ref}, lon={lon_ref}")

    sea_indices = np.argwhere(valid_mask)
    dists = [
        float(np.hypot((lon_ref[jj] - LARHAT_COAST_LON) * 111.0 * np.cos(np.radians(LARHAT_COAST_LAT)), (lat_ref[ii] - LARHAT_COAST_LAT) * 111.0))
        for ii, jj in sea_indices
    ]
    bk = int(np.argmin(dists))
    bi, bj = int(sea_indices[bk][0]), int(sea_indices[bk][1])
    sel_lat, sel_lon, dist_km = float(lat_ref[bi]), float(lon_ref[bj]), float(dists[bk])

    hs = arrays["VHM0"][:, bi, bj].astype(float)
    tp = arrays["VTPK"][:, bi, bj].astype(float)
    tm02 = arrays["VTM02"][:, bi, bj].astype(float)
    tm10 = arrays["VTM10"][:, bi, bj].astype(float)
    dm = arrays["VMDR"][:, bi, bj].astype(float)
    good = np.isfinite(hs) & np.isfinite(tp) & np.isfinite(tm02) & np.isfinite(tm10) & np.isfinite(dm)
    hs_g, tp_g, tm02_g, tm10_g, dm_g, t_g = hs[good], tp[good], tm02[good], tm10[good], dm[good], t_vals[good]

    dt_h = _median_dt_hours(t_g)
    n_years = (hs_g.size * dt_h) / (365.25 * 24.0)
    u = float(np.percentile(hs_g, 97.5))
    pk_i, pk_v = _independent_peaks(t_g, hs_g, u, window_h=48.0)
    n_peaks = int(len(pk_v))
    lam_annual = n_peaks / n_years
    xi, sigma, _, conv = _gpd_fit_mle(pk_v - u)

    return_levels = {str(T): float(u + _gpd_return_level(xi, sigma, 1.0 / (T * lam_annual))) for T in RETURN_PERIODS}
    ci95, nboot_ok = _bootstrap_ci95(pk_v, u, lam_annual, nboot=2000, seed=42)

    # Power law diagnostic (computed strictly as diagnostic like other 5 sites)
    lr = stats.linregress(np.log(pk_v), np.log(tp_g[pk_i]))
    a_pw, b_pw = float(np.exp(lr.intercept)), float(lr.slope)
    tp_at_rl = {str(T): float(a_pw * (return_levels[str(T)] ** b_pw)) for T in RETURN_PERIODS}
    rho_hs_tp = float(stats.spearmanr(hs_g, tp_g).statistic)

    # Conditional bins including VTM02 & VTM10
    tp_bins_joint = []
    tp_cond_ext_json = {}
    for lo, hi in HS_BINS:
        lbl = f"{lo:g}-{hi:g}" if hi < 90 else f">={lo:g}"
        m = (hs_g >= lo) & (hs_g < hi)
        if not m.any():
            continue
        t_sub, t02_sub, t10_sub, h_sub = tp_g[m], tm02_g[m], tm10_g[m], hs_g[m]
        l0 = G * np.square(t_sub) / (2.0 * np.pi)
        sp = h_sub / np.maximum(l0, 1e-12)
        tp_bins_joint.append({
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
            "vtm02_mean_s": float(t02_sub.mean()),
            "vtm02_p05_s": float(np.percentile(t02_sub, 5)),
            "vtm02_p50_s": float(np.percentile(t02_sub, 50)),
            "vtm02_p95_s": float(np.percentile(t02_sub, 95)),
            "vtm10_mean_s": float(t10_sub.mean()),
            "vtm10_p05_s": float(np.percentile(t10_sub, 5)),
            "vtm10_p50_s": float(np.percentile(t10_sub, 50)),
            "vtm10_p95_s": float(np.percentile(t10_sub, 95)),
            "tp_over_vtm10_p50": float(np.median(t_sub / np.maximum(t10_sub, 1e-6))),
            "steepness_sp_p10": float(np.percentile(sp, 10)),
            "steepness_sp_p50": float(np.percentile(sp, 50)),
            "steepness_sp_p90": float(np.percentile(sp, 90)),
        })
        tp_cond_ext_json[lbl] = {
            "n": int(m.sum()),
            "hs_mean": float(h_sub.mean()),
            "tp_mean": float(t_sub.mean()),
            "tp_std": float(t_sub.std(ddof=1)) if m.sum() > 1 else 0.0,
            "tp_p05": float(np.percentile(t_sub, 5)),
            "tp_p50": float(np.percentile(t_sub, 50)),
            "tp_p95": float(np.percentile(t_sub, 95)),
            "tp_max": float(t_sub.max()),
        }

    tp_cond_peaks = {}
    for thr in (1.0, 2.0, 3.0, 4.0):
        mp = pk_v >= thr
        if mp.any():
            tps = tp_g[pk_i][mp]
            tp_cond_peaks[f">= {int(thr)} m"] = {
                "n": int(mp.sum()),
                "tp_mean": float(tps.mean()),
                "tp_p05": float(np.percentile(tps, 5)),
                "tp_p50": float(np.percentile(tps, 50)),
                "tp_p95": float(np.percentile(tps, 95)),
                "tp_min": float(tps.min()),
                "tp_max": float(tps.max()),
            }

    sec_all = _sector_labels(dm_g)
    sec_pk = _sector_labels(dm_g[pk_i])
    tp_pk = tp_g[pk_i]
    tm02_pk = tm02_g[pk_i]
    tm10_pk = tm10_g[pk_i]
    sector_list = []
    dir_pct, dir_pct_peaks, hs_by_dir = {}, {}, {}
    for s_lbl, _, _ in SECTORS:
        ms = sec_all == s_lbl
        mp = sec_pk == s_lbl
        if ms.any():
            dir_pct[s_lbl] = float(100.0 * ms.sum() / len(hs_g))
            hs_by_dir[s_lbl] = float(hs_g[ms].mean())
        if mp.any():
            dir_pct_peaks[s_lbl] = float(100.0 * mp.sum() / len(pk_v))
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
                    "vtm02_p50_s": float(np.percentile(tm02_g[mb], 50)),
                    "vtm10_p50_s": float(np.percentile(tm10_g[mb], 50)),
                }
        n_pk_s = int(mp.sum())
        sector_list.append({
            "sector": s_lbl,
            "n_hours": int(ms.sum()),
            "pct_time": float(100.0 * ms.sum() / len(hs_g)),
            "hs_mean_m": float(hs_g[ms].mean()),
            "hs_max_m": float(hs_g[ms].max()),
            "tp_p50_s": float(np.percentile(tp_g[ms], 50)),
            "vtm02_p50_s": float(np.percentile(tm02_g[ms], 50)),
            "vtm10_p50_s": float(np.percentile(tm10_g[ms], 50)),
            "n_storm_peaks": n_pk_s,
            "pct_storm_peaks": float(100.0 * n_pk_s / len(pk_v)),
            "peak_hs_mean_m": float(pk_v[mp].mean()) if n_pk_s else None,
            "peak_hs_max_m": float(pk_v[mp].max()) if n_pk_s else None,
            "peak_tp_p10_s": float(np.percentile(tp_pk[mp], 10)) if n_pk_s else None,
            "peak_tp_p50_s": float(np.percentile(tp_pk[mp], 50)) if n_pk_s else None,
            "peak_tp_p90_s": float(np.percentile(tp_pk[mp], 90)) if n_pk_s else None,
            "peak_tp_max_s": float(tp_pk[mp].max()) if n_pk_s else None,
            "peak_vtm02_p50_s": float(np.percentile(tm02_pk[mp], 50)) if n_pk_s else None,
            "peak_vtm10_p50_s": float(np.percentile(tm10_pk[mp], 50)) if n_pk_s else None,
            "by_hs_bin": by_hs_sec,
        })

    # Top storm events
    top_ord = np.argsort(-pk_v)[:20]
    top_events = [
        {
            "t": str(t_g[pk_i[idx]])[:16],
            "hs": float(pk_v[idx]),
            "tp": float(tp_g[pk_i[idx]]),
            "vtm02": float(tm02_g[pk_i[idx]]),
            "vtm10": float(tm10_g[pk_i[idx]]),
            "dir": float(dm_g[pk_i[idx]]),
        }
        for idx in top_ord
    ]

    # Sensitivity matrix (match extremes_results.json)
    sensitivity = []
    for q_pct in (95.0, 96.0, 97.5, 98.5):
        uq = float(np.percentile(hs_g, q_pct))
        for wh in (24.0, 48.0, 72.0, 96.0):
            _, pvq = _independent_peaks(t_g, hs_g, uq, window_h=wh)
            xiq, sigq, _, convq = _gpd_fit_mle(pvq - uq)
            lamq = len(pvq) / n_years
            row_s = {"q": q_pct, "window_h": wh, "threshold": uq, "n_peaks": int(len(pvq)), "xi": xiq, "sigma": sigq, "conv": convq}
            for tr in (1, 10, 30, 100):
                row_s[str(tr)] = float(uq + _gpd_return_level(xiq, sigq, 1.0 / (tr * lamq)))
            sensitivity.append(row_s)

    uniq_tp = np.sort(np.unique(np.round(tp_g, 4)))
    ratios_tp = uniq_tp[1:] / uniq_tp[:-1] if len(uniq_tp) > 1 else np.array([])
    imax = int(np.argmax(hs_g))

    extremes_entry = {
        "site": "larhat",
        "label": "Larhat (El Marssa)",
        "point": {"lat": sel_lat, "lon": sel_lon, "dist_km": dist_km},
        "n_sea": n_sea,
        "n_land": n_total - n_sea,
        "n_records": int(hs_g.size),
        "n_years": float(n_years),
        "t0": str(t_g[0])[:19],
        "t1": str(t_g[-1])[:19],
        "dt_h": dt_h,
        "hs_mean": float(hs_g.mean()),
        "hs_std": float(hs_g.std(ddof=1)),
        "hs_max": float(hs_g[imax]),
        "hs_max_time": str(t_g[imax])[:16],
        "hs_max_dir": float(dm_g[imax]),
        "hs_max_tp": float(tp_g[imax]),
        "hs_p50": float(np.percentile(hs_g, 50)),
        "hs_p90": float(np.percentile(hs_g, 90)),
        "hs_p99": float(np.percentile(hs_g, 99)),
        "tp_mean": float(tp_g.mean()),
        "tp_std": float(tp_g.std(ddof=1)),
        "tp_min": float(tp_g.min()),
        "tp_max": float(tp_g.max()),
        "vtm02_mean": float(tm02_g.mean()),
        "vtm10_mean": float(tm10_g.mean()),
        "dm_mean": float(dm_g.mean()),
        "threshold": u,
        "threshold_q": 97.5,
        "window_h": 48.0,
        "n_peaks": n_peaks,
        "lam_annual": float(lam_annual),
        "xi": float(xi),
        "sigma": float(sigma),
        "conv": bool(conv),
        "sigma_over_u": float(sigma / u),
        "return_levels": return_levels,
        "ci95": ci95,
        "nboot_ok": int(nboot_ok),
        "tp_peaks_mean": float(tp_pk.mean()),
        "tp_peaks_p50": float(np.percentile(tp_pk, 50)),
        "tp_peaks_p90": float(np.percentile(tp_pk, 90)),
        "tp_peaks_max": float(tp_pk.max()),
        "tp_conditional_hs": tp_cond_ext_json,
        "tp_conditional_peaks": tp_cond_peaks,
        "tp_power_law": {"a": a_pw, "b": b_pw, "r": float(lr.rvalue), "p": float(lr.pvalue), "n": n_peaks},
        "tp_at_return_level": tp_at_rl,
        "rho_hs_tp": rho_hs_tp,
        "dir_pct": dir_pct,
        "dir_pct_peaks": dir_pct_peaks,
        "hs_by_dir": hs_by_dir,
        "top_events": top_events,
        "sensitivity": sensitivity,
    }

    sites_entry = {
        "site_id": "larhat",
        "label": "Larhat (El Marssa)",
        "status": "ValidComputed",
        "provenance": "[V]/[C]",
        "configured_port": {"lat": LARHAT_COAST_LAT, "lon": LARHAT_COAST_LON},
        "selected_point": {"lat": sel_lat, "lon": sel_lon, "dist_km": dist_km},
        "source_nc_dir": "data/houle/tmp_v2",
        "source_chunks": chunks,
        "dataset_vars": VARS,
        "vtm02_available": True,
        "vtm02_summary": {
            "mean_s": float(tm02_g.mean()),
            "p05_s": float(np.percentile(tm02_g, 5)),
            "p50_s": float(np.percentile(tm02_g, 50)),
            "p95_s": float(np.percentile(tm02_g, 95)),
            "storm_peaks_p50_s": float(np.percentile(tm02_pk, 50)),
        },
        "vtm10_available": True,
        "vtm10_summary": {
            "mean_s": float(tm10_g.mean()),
            "p05_s": float(np.percentile(tm10_g, 5)),
            "p50_s": float(np.percentile(tm10_g, 50)),
            "p95_s": float(np.percentile(tm10_g, 95)),
            "storm_peaks_p50_s": float(np.percentile(tm10_pk, 50)),
            "tp_over_vtm10_storm_p50": float(np.median(tp_pk / np.maximum(tm10_pk, 1e-6))),
        },
        "wind_sea_swell_available": False,
        "n_raw_concat": int(n_raw_concat),
        "n_unique_time": int(n_unique_time),
        "n_overlap_dupes": int(n_raw_concat - n_unique_time),
        "n_nominal_hours": int(n_nominal_hours),
        "missing_calendar_hours": int(missing_hours),
        "n_valid_records": int(hs_g.size),
        "n_nan_at_selected_pt": int((~good).sum()),
        "gaps": gaps,
        "n_sea_points": n_sea,
        "n_land_points": n_total - n_sea,
        "n_total_grid_points": n_total,
        "pot_extremes": {
            "threshold_p97_5_m": u,
            "n_peaks": n_peaks,
            "xi": float(xi),
            "sigma": float(sigma),
            "recomputed_hs100_m": return_levels["100"],
            "extremes_results_json_hs100_m": None,
            "return_levels_m": return_levels,
            "ic95_bootstrap": ci95,
            "nboot_ok": nboot_ok,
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
        "tp_conditional_by_hs": tp_bins_joint,
        "joint_sector_stats": sector_list,
        "legacy_tp_power_law_r2": float(lr.rvalue ** 2),
        "tp_power_law_deprecation_note": "Univariate Tp power law deprecated under AG-07; use tp_conditional_by_hs (with VTM02 & VTM10) & joint_sector_stats.",
        "lem_simar_2108084_literature_context": {
            "lem_simar_2108084_hs50_omni_m": 8.36,
            "lem_simar_2108084_hs50_west_m": 8.19,
            "provenance": "[L]",
            "note": "External LEM offshore reference (~37.0N, 2.0E) kept strictly separate from coastal Copernicus POT.",
        },
    }
    return extremes_entry, sites_entry


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--timeout", type=int, default=180)
    parser.add_argument("--write-extremes-json", action="store_true", help="Also merge larhat directly into data/houle/extremes_results.json")
    args = parser.parse_args()

    t0 = time.perf_counter()
    paths = fetch_chunks(timeout_s=args.timeout)
    ext_entry, site_entry = analyze_larhat(paths)

    LARHAT_EXT_OUT.write_text(json.dumps({"larhat": ext_entry}, indent=2, ensure_ascii=False), encoding="utf-8")

    sj = json.loads(SITES_V2_JSON.read_text(encoding="utf-8"))
    if args.write_extremes_json:
        ext_all = json.loads(EXTREMES_JSON.read_text(encoding="utf-8"))
        ext_all["larhat"] = ext_entry
        EXTREMES_JSON.write_text(json.dumps(ext_all, indent=2, ensure_ascii=False), encoding="utf-8")
        site_entry["pot_extremes"]["extremes_results_json_hs100_m"] = ext_entry["return_levels"]["100"]
        sj["larhat_extremes_reconciliation"] = {"updated_in_extremes_results_json": True, "diff_m": 0.0}
    else:
        sj["larhat_extremes_reconciliation"] = {
            "updated_in_extremes_results_json": False,
            "staged_file": "data/houle/larhat_extremes_v2.json",
            "note": "Held out of extremes_results.json until Wave 2B updates crates/engine/tests/integration.rs:60-64 (which currently asserts larhat is NV in extremes_results.json).",
        }

    sj["sites"]["larhat"] = site_entry
    SITES_V2_JSON.write_text(json.dumps(sj, indent=2, ensure_ascii=False), encoding="utf-8")

    print(json.dumps({
        "elapsed_s": round(time.perf_counter() - t0, 2),
        "n_sea": ext_entry["n_sea"],
        "n_land": ext_entry["n_land"],
        "n_records": ext_entry["n_records"],
        "missing_calendar_hours": site_entry["missing_calendar_hours"],
        "selected_point": ext_entry["point"],
        "u_p97_5_m": ext_entry["threshold"],
        "n_peaks": ext_entry["n_peaks"],
        "xi": ext_entry["xi"],
        "sigma": ext_entry["sigma"],
        "hs50_m": ext_entry["return_levels"]["50"],
        "hs100_m": ext_entry["return_levels"]["100"],
        "ci95_100": ext_entry["ci95"]["100"],
        "vtm02_mean_s": ext_entry["vtm02_mean"],
        "vtm10_mean_s": ext_entry["vtm10_mean"],
        "sites_v2_joint_sha256": sha256_file(SITES_V2_JSON),
        "larhat_extremes_v2_sha256": sha256_file(LARHAT_EXT_OUT),
    }, indent=2))


if __name__ == "__main__":
    main()
