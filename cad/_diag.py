import json, numpy as np
from scipy import stats
d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
for s in ("bouismail","alger","djendjen","arzew"):
    r = d[s]
    if "return_levels" not in r: continue
    print(f"--- {s} ---")
    print(f"  u={r['threshold']:.3f} xi={r['xi']:.4f} sigma={r['sigma']:.4f} lam={r['lam_annual']:.2f} n_peaks={r['n_peaks']} n_years={r['n_years']:.2f}")
    print(f"  sigma/u = {r['sigma_over_u']:.4f}   (critere: 1e-2 < sigma/u < 1e3)")
    print(f"  borne sup GPD = u - sigma/xi = {r['threshold'] - r['sigma']/r['xi'] if r['xi']<0 else float('inf'):.3f}")
    print(f"  hs_max observe = {r['hs_max']:.3f}   (doit etre <= borne sup)")
    print(f"  nbootstrap ok = {r['nboot_ok']}")
    print(f"  ic95[100] = {r['ci95']['100']}")
    print(f"  tp_peaks_mean={r['tp_peaks_mean']:.2f}  rho_hs_tp={r['rho_hs_tp']}")
    print(f"  dir_pct={r['dir_pct']}")
