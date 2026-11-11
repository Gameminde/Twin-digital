"""
Extraction des pointes et periodes de retour - LEM Hydra.
Version production : parcourt data/houle/tmp/, calcule tout, ecrit JSON + rapport.

Sorties :
  data/houle/extremes_results.json   - tous les chiffres bruts
  data/houle/extremes_table.md       - tableaux prets a coller
"""
import glob
import json
import os
import sys
import numpy as np
import xarray as xr
from scipy import stats

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _wave_extremes import (
    SITES, SEC_PER_YEAR, pick_coastal_point, independent_peaks,
    gpd_fit_mle, gpd_return_level, bootstrap_return_levels, median_dt_hours,
)


def analyse_site(nc_paths, name, threshold_q=97.5, window_h=48.0, nboot=2000,
                 sensitivity=None):
    cfg = SITES[name]
    ds = xr.open_mfdataset(nc_paths, combine="by_coords", data_vars="minimal",
                           coords="minimal", compat="override", join="override")
    if "depth" in ds.dims:
        ds = ds.isel(depth=0, drop=True)
    ds = ds.sortby("time")
    _, idx = np.unique(ds.time.values, return_index=True)
    ds = ds.isel(time=np.sort(idx))

    la, lo, diag = pick_coastal_point(ds, cfg["lon"], cfg["lat"])
    sub = ds.sel(latitude=la, longitude=lo)
    t = np.asarray(sub.time.values)
    hs = np.asarray(sub.VHM0.values, dtype=float)
    tp = np.asarray(sub.VTPK.values, dtype=float)
    dm = np.asarray(sub.VMDR.values, dtype=float)

    good = np.isfinite(hs) & np.isfinite(tp) & np.isfinite(dm)
    hs, tp, dm, t = hs[good], tp[good], dm[good], t[good]
    if hs.size < 8760:
        raise RuntimeError(f"serie trop courte: {hs.size} points")

    dt_h = median_dt_hours(t)
    hours_total = hs.size * dt_h
    n_years = hours_total / (365.25 * 24)

    u = float(np.percentile(hs, threshold_q))
    pk_i, pk_v = independent_peaks(t, hs, u, window_h=window_h)
    n_peaks = int(pk_v.size)
    lam_annual = n_peaks / n_years

    xi, sigma, loglik, conv = gpd_fit_mle(pk_v - u)

    levels = [1, 2, 5, 10, 20, 30, 50, 100, 200]
    rl, ci = {}, {}
    for T in levels:
        prob_exc = 1.0 / (T * lam_annual)
        rl[T] = float(u + gpd_return_level(xi, sigma, prob_exc))
    ci_raw, n_ok = bootstrap_return_levels(pk_v, u, levels, lam_annual, nboot=nboot)
    ci = {T: list(v) for T, v in ci_raw.items()}

    # ---- Tp associe ----
    tp_pk = tp[pk_i]
    dm_pk = dm[pk_i]

    # Tp conditionnel : pour chaque classe de Hs, distribution de Tp
    cond = {}
    for lo_h in (0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0):
        m = (hs >= lo_h) & (hs < lo_h + 1.0)
        if m.sum() >= 20:
            cond[f"{lo_h:g}-{lo_h+1:g}"] = dict(
                n=int(m.sum()),
                hs_mean=float(hs[m].mean()),
                tp_mean=float(tp[m].mean()),
                tp_std=float(tp[m].std(ddof=1)),
                tp_p05=float(np.percentile(tp[m], 5)),
                tp_p50=float(np.percentile(tp[m], 50)),
                tp_p95=float(np.percentile(tp[m], 95)),
                tp_max=float(tp[m].max()),
            )
    # Tp conditionnel sur les pointes independantes, par classe
    cond_peaks = {}
    for lo_h in (1.0, 2.0, 3.0, 4.0):
        m = (pk_v >= lo_h)
        if m.sum() >= 3:
            cond_peaks[f">= {lo_h:g} m"] = dict(
                n=int(m.sum()),
                tp_mean=float(tp_pk[m].mean()),
                tp_p05=float(np.percentile(tp_pk[m], 5)),
                tp_p50=float(np.percentile(tp_pk[m], 50)),
                tp_p95=float(np.percentile(tp_pk[m], 95)),
                tp_min=float(tp_pk[m].min()),
                tp_max=float(tp_pk[m].max()),
            )

    # regression log(Tp) = a + b*log(Hs) sur les pointes (relation puissance)
    ok = (pk_v > 0.05) & (tp_pk > 0.05)
    if ok.sum() > 5:
        sl, ic, rr, pp, se = stats.linregress(np.log(pk_v[ok]), np.log(tp_pk[ok]))
        power = dict(a=float(np.exp(ic)), b=float(sl), r=float(rr), p=float(pp), n=int(ok.sum()))
        # Tp predit aux niveaux de retour
        tp_at_rl = {str(T): float(np.exp(ic) * rl[T] ** sl) for T in levels}
    else:
        power = None
        tp_at_rl = {}

    # ---- direction ----
    sectors = [("N", 337.5, 22.5), ("NE", 22.5, 67.5), ("E", 67.5, 112.5),
               ("SE", 112.5, 157.5), ("S", 157.5, 202.5), ("SO", 202.5, 247.5),
               ("O", 247.5, 292.5), ("NO", 292.5, 337.5)]
    dir_all, dir_peaks = {}, {}
    for lbl, a, b in sectors:
        if a > b:
            m = (dm >= a) | (dm < b)
        else:
            m = (dm >= a) & (dm < b)
        if m.sum():
            dir_all[lbl] = float(100.0 * m.sum() / dm.size)
        mp = (dm_pk >= a) | (dm_pk < b) if a > b else (dm_pk >= a) & (dm_pk < b)
        if mp.sum():
            dir_peaks[lbl] = float(100.0 * mp.sum() / dm_pk.size)

    # Hs moyen par secteur (exposition)
    hs_by_dir = {}
    for lbl, a, b in sectors:
        m = ((dm >= a) | (dm < b)) if a > b else ((dm >= a) & (dm < b))
        if m.sum() > 100:
            hs_by_dir[lbl] = float(hs[m].mean())

    top = []
    for k in np.argsort(pk_v)[::-1][:20]:
        top.append(dict(t=str(t[pk_i[k]])[:16], hs=float(pk_v[k]),
                        tp=float(tp_pk[k]), dir=float(dm_pk[k])))

    res = dict(
        site=name, label=cfg["label"],
        point=dict(lat=float(la), lon=float(lo), dist_km=float(diag["distance_to_port_km"])),
        n_sea=int(diag["n_sea"]), n_land=int(diag["n_land"]),
        n_records=int(hs.size), n_years=float(n_years),
        t0=str(t[0])[:19], t1=str(t[-1])[:19], dt_h=float(dt_h),
        # stats de base
        hs_mean=float(hs.mean()), hs_std=float(hs.std(ddof=1)),
        hs_max=float(hs.max()), hs_max_time=str(t[int(np.argmax(hs))])[:16],
        hs_max_dir=float(dm[int(np.argmax(hs))]), hs_max_tp=float(tp[int(np.argmax(hs))]),
        hs_p50=float(np.percentile(hs, 50)), hs_p90=float(np.percentile(hs, 90)),
        hs_p99=float(np.percentile(hs, 99)),
        tp_mean=float(tp.mean()), tp_std=float(tp.std(ddof=1)),
        tp_min=float(tp.min()), tp_max=float(tp.max()),
        dm_mean=float(stats.circmean(np.radians(dm), low=0, high=2*np.pi) * 180/np.pi) % 360,
        # POT
        threshold=u, threshold_q=threshold_q, window_h=window_h,
        n_peaks=n_peaks, lam_annual=float(lam_annual),
        xi=float(xi), sigma=float(sigma), conv=bool(conv),
        sigma_over_u=float(sigma / u),
        return_levels={str(T): v for T, v in rl.items()},
        ci95={str(T): ci[T] for T in levels}, nboot_ok=int(n_ok),
        # Tp associe
        tp_peaks_mean=float(tp_pk.mean()), tp_peaks_p50=float(np.percentile(tp_pk, 50)),
        tp_peaks_p90=float(np.percentile(tp_pk, 90)), tp_peaks_max=float(tp_pk.max()),
        tp_conditional_hs=cond, tp_conditional_peaks=cond_peaks,
        tp_power_law=power, tp_at_return_level=tp_at_rl,
        rho_hs_tp=float(stats.spearmanr(pk_v, tp_pk).correlation) if n_peaks > 5 else None,
        # direction
        dir_pct=dir_all, dir_pct_peaks=dir_peaks, hs_by_dir=hs_by_dir,
        top_events=top,
    )

    # ---- analyse de sensibilite (seuils et fenetres) ----
    if sensitivity:
        sens = []
        for q in sensitivity["q"]:
            for w in sensitivity["w"]:
                uu = float(np.percentile(hs, q))
                ii, vv = independent_peaks(t, hs, uu, window_h=w)
                if vv.size < 12:
                    continue
                xi2, sig2, _, cv2 = gpd_fit_mle(vv - uu)
                lam2 = vv.size / n_years
                row = dict(q=q, window_h=w, threshold=uu, n_peaks=int(vv.size),
                           xi=float(xi2), sigma=float(sig2), conv=bool(cv2))
                for T in (1, 10, 30, 100):
                    row[str(T)] = float(uu + gpd_return_level(xi2, sig2, 1.0/(T*lam2)))
                sens.append(row)
        res["sensitivity"] = sens
    return res


if __name__ == "__main__":
    out = {}
    sens = dict(q=[95.0, 96.0, 97.0, 98.0, 99.0], w=[24.0, 48.0, 72.0, 96.0])
    for name in SITES:
        paths = sorted(glob.glob(f"data/houle/tmp/{name}_*.nc"))
        print(f"\n### {name} : {len(paths)} fichiers")
        if not paths:
            print("   AUCUN FICHIER"); out[name] = dict(site=name, error="no files"); continue
        try:
            r = analyse_site(paths, name, sensitivity=sens)
            out[name] = r
            print(f"   OK  n={r['n_records']} ({r['n_years']:.2f} ans)  "
                  f"u={r['threshold']:.3f}  peaks={r['n_peaks']}  "
                  f"xi={r['xi']:.3f}  sigma={r['sigma']:.3f}")
            print(f"   Hs100 = {r['return_levels']['100']:.2f} m "
                  f"[{r['ci95']['100'][0]:.2f}, {r['ci95']['100'][1]:.2f}]")
        except Exception as e:
            import traceback; traceback.print_exc()
            out[name] = dict(site=name, error=str(e))
    with open("data/houle/extremes_results.json", "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
    print("\n=== ecrit data/houle/extremes_results.json ===")
