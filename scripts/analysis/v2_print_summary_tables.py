"""Print concise verified tables from v2_clash_audit_report.json, v2_metocean_audit_report.json, and inspect Ref 705 oblique."""
from __future__ import annotations
import json
from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(r"c:\Users\youcefcheriet\D\sbg-ops-dashboard")
clash = json.loads((ROOT / "scripts" / "analysis" / "v2_clash_audit_report.json").read_text(encoding="utf-8"))
met = json.loads((ROOT / "scripts" / "analysis" / "v2_metocean_audit_report.json").read_text(encoding="utf-8"))

print("=== PART B: EUROTOP 2018 MODEL COMPARISON (selected key subsets) ===")
keys = ["all", "wf_gt_0", "smooth_slope", "rubble_slope", "steep_0p05_to_0p5", "vertical_cotad_le_0p05",
        "normal_b_eq_0", "oblique_b_gt_0", "oblique_0_15", "oblique_15_30", "oblique_30_45", "oblique_45_60", "oblique_gt_60",
        "oblique_smooth", "oblique_rubble", "oblique_vertical", "shallow_toe_le_1p5", "interm_toe_1p5_to_3", "deep_toe_gt_3", "bermed_B_gt_0"]
for mname in ["v2_baseline_floor1e30", "slope_phys_floor1e8", "slope_phys_no518_noberm_raw", "unified_ch5_ch7_clean_floor1e8", "unified_ch5_ch7_murvert_raw", "unified_ch5_ch7_murvert_floor1e8", "unified_ch5_ch7_eq529_floor1e8", "vertical_ch7_murvert_floor1e8", "vertical_ch7_eq529_floor1e8", "vertical_ch7_no_obl_floor1e8"]:
    print(f"\n--- {mname} ---")
    d = clash["part_b_eurotop_2018"][mname]
    for k in keys:
        r = d.get(k, {})
        if r.get("n", 0) == 0:
            continue
        print(f"  {k:24s} n={r['n']:4d}/{r.get('n_total_subset',r['n']):4d} R2={r['r2_log10']:+.4f} RMSE={r['rmse_log10']:.4f} bias={r['bias_log10']:+.4f} x2={r['within_factor_2']*100:5.1f}% x5={r['within_factor_5']*100:5.1f}% med={r['factor_median']:.2f} <1e-12={r['pct_pred_below_1e12']*100:4.1f}%")

print("\n=== PART C2: LORO ABLATION + WFPOOL SUBSET BREAKDOWN ===")
for k, v in clash["part_c2_loro_ablation"].items():
    o = v["overall"]
    print(f"  {k:22s} n={o['n']} R2={o['r2_log10']:+.4f} RMSE={o['rmse_log10']:.4f} bias={o['bias_log10']:+.4f} x2={o['within_factor_2']*100:5.1f}% x5={o['within_factor_5']*100:5.1f}% cov10_90={o['cov_10_90']*100:5.1f}%")
print("\n--- LORO k10_gauss_wfpool by subset ---")
for sk in keys:
    r = clash["part_c2_loro_k10_gauss_wfpool_subsets"].get(sk, {})
    if r.get("n", 0) == 0:
        continue
    print(f"  {sk:24s} n={r['n']:4d} R2={r['r2_log10']:+.4f} RMSE={r['rmse_log10']:.4f} bias={r['bias_log10']:+.4f} x2={r['within_factor_2']*100:5.1f}% x5={r['within_factor_5']*100:5.1f}% cov10_90={r['cov_10_90']*100:5.1f}% med={r['factor_median']:.2f}")

print("\n=== PART C1: SEED=20261112 ANALOGUE VS CLASH_MODEL_V2 ===")
for k, v in clash["part_c1_seed_20261112_split"].items():
    if "k10" in k or "k15" in k:
        s1 = v["val_clash_v2_exact_slice"]
        s2 = v["val_all_structures"]
        print(f"  {k:20s} | v2_slice(n={s1['n']}): R2={s1['r2_log10']:+.4f} RMSE={s1['rmse_log10']:.4f} bias={s1['bias_log10']:+.4f} x2={s1['within_factor_2']*100:4.1f}% | full(n={s2['n']}): R2={s2['r2_log10']:+.4f} RMSE={s2['rmse_log10']:.4f} cov10_90={s2['cov_10_90']*100:4.1f}%")

print("\n=== REF 705 & OBLIQUE DIAGNOSTIC ===")
df = pd.read_csv(ROOT / "data" / "clash" / "clash_clean.csv")
b_num = pd.to_numeric(df["b"], errors="coerce")
obl = df[b_num > 0]
for ref, g in obl.groupby("Reference"):
    print(f"  Ref {ref:4d}: n_obl={len(g):3d} n_tot={int((df['Reference']==ref).sum()):3d} b=[{g['b'].min():.0f}..{g['b'].max():.0f}] cotad_med={g['cotad'].median():.2f} gf_med={g['gf'].median():.2f} Rc/Hm0_med={(g['Rc']/g['Hm0_toe']).median():.2f} logq_med={np.log10(g['q']/np.sqrt(9.81*g['Hm0_toe']**3)).median():.2f}")

print("\n=== METOCEAN AUDIT SUMMARY ===")
print("n_nc_files:", met["n_nc_files_total"], "| bouismail_2024_01:", met["bouismail_2024_01_audit"])
print("First file vars_meta:", json.dumps(met["netcdf_inventory"][0]["vars_meta"], indent=2))
print("First file global_attrs:", json.dumps(met["netcdf_inventory"][0]["global_attrs"], indent=2))
for row in met["netcdf_inventory"]:
    print(f"  NC {row['file']:42s} sz={row['size_bytes']:8d} dims={row['dims']} sea={row['n_sea_pts']}/{row['n_total_pts']} valid_h=[{row['valid_hours_min_across_sea']}..{row['valid_hours_max_across_sea']}]")

print("\n=== METOCEAN SITES RECONCILIATION & DISCRETIZATION ===")
for sname, s in met["sites"].items():
    if s["status"] != "VALID":
        print(f"  {sname}: {s['status']} chunks={len(s['raw_chunks'])} raw={s['n_raw_concat']} uniq={s['n_unique_time']} dup={s['n_overlap_dupes']} miss_cal={s['n_missing_calendar_hours']} sea={s['n_sea']}/{s['n_grid_total']} | {s['root_cause_note']}")
    else:
        j = s["joint_conditional_stats"]
        vd = j["vtpk_discretization"]
        print(f"  {sname:10s} pt=({s['selected_point']:.4f},{s['selected_lon']:.4f}) d={s['dist_km']:.2f}km sea={s['n_sea']}/{s['n_sea']+s['n_land']} raw={s['n_raw_concat']} uniq={s['n_unique_time']} dup={s['n_overlap_dupes']} miss_cal={s['n_missing_calendar_hours']} gaps={s['n_gap_intervals']} nan_pt={s['n_nan_at_selected_pt']} | rec_diff={s['reconcile_vs_extremes_results_json']}")
        print(f"             VTPK bands={vd['n_unique_tp_bands']} ratio_med={vd['step_ratio_median']:.6f} tp<3s={vd['pct_all_hours_tp_lt_3s']:.2f}% (Hs>=1m: {vd['pct_hs_ge_1m_tp_lt_3s']:.2f}%) tp>14s={vd['pct_all_hours_tp_gt_14s']:.2f}% (Hs>=1m: {vd['pct_hs_ge_1m_tp_gt_14s']:.2f}%)")
        print(f"             Box offshore spread: dist=[{s['box_sea_points_summary']['min_dist_km']}..{s['box_sea_points_summary']['max_dist_km']}] km hs_max=[{s['box_sea_points_summary']['min_hs_max']}..{s['box_sea_points_summary']['max_hs_max']}] m")
        print(f"             Storm peaks by sector:", {k: (v["n_peaks"], round(v["hs_max"],2), round(v["tp_p50"],2)) for k, v in j["storm_peaks_by_sector"].items()})
        print(f"             Cond Tp (all hrs) [p25/p50/p75/sp_p50]:", {k: (v["n"], round(v["tp_p25"],2), round(v["tp_p50"],2), round(v["tp_p75"],2), round(v["steepness_sp_p50"],4)) for k, v in j["conditional_tp_by_hs_bin"].items()})
        print(f"             Joint Sector x Hs (>=2m counts/tp_p50):", {sk: {bk: (bv["n"], round(bv["tp_p50"],2)) for bk, bv in sv["by_hs_bin"].items() if bk in ("2-3","3-4",">=4")} for sk, sv in j["joint_sector_x_hs"].items()})

print("\nLarhat gap note:", json.dumps(met["larhat_physical_gap_note"], indent=2))

# Neighbor check: benihaoua east sea point (36.5625N, 1.6667E), 11.89 km west of real Larhat
import sys, glob
sys.path.insert(0, str(ROOT / "scripts" / "analysis"))
from v2_metocean_audit import load_site_nc_fast, independent_peaks, gpd_fit_mle, gpd_return_level, median_dt_hours
bh_paths = sorted(Path(p) for p in glob.glob(str(ROOT / "data/houle/tmp/benihaoua_*.nc")))
t_bh, la_bh, lo_bh, hs_bh, tp_bh, dm_bh, _ = load_site_nc_fast(bh_paths)
ii = int(np.argmin(np.abs(la_bh - 36.5625)))
jj = int(np.argmin(np.abs(lo_bh - 1.666667)))
h_nb = hs_bh[:, ii, jj].astype(float)
g_nb = np.isfinite(h_nb)
h_nb, tt_nb = h_nb[g_nb], t_bh[g_nb]
yr_nb = h_nb.size * median_dt_hours(tt_nb) / (365.25 * 24.0)
u_nb = float(np.percentile(h_nb, 97.5))
pi_nb, pv_nb = independent_peaks(tt_nb, h_nb, u_nb, 48.0)
xi_nb, sig_nb, _, _ = gpd_fit_mle(pv_nb - u_nb)
lam_nb = pv_nb.size / yr_nb
print(f"\nNEIGHBOR CONTEXT (NOT Larhat - 11.89 km W in benihaoua.nc): lat={la_bh[ii]:.4f} lon={lo_bh[jj]:.4f} n_peaks={pv_nb.size} u={u_nb:.3f} xi={xi_nb:.4f} sig={sig_nb:.4f} hs50={u_nb+gpd_return_level(xi_nb,sig_nb,1/(50*lam_nb)):.3f} hs100={u_nb+gpd_return_level(xi_nb,sig_nb,1/(100*lam_nb)):.3f}")
