import json, numpy as np
d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
for s in ("bouismail","alger","arzew","djendjen"):
    r = d[s]
    print("="*78)
    print(f"{r['label']}  [{s}]")
    print("="*78)
    print(f"  point            : lat {r['point']['lat']:.5f} lon {r['point']['lon']:.5f}  "
          f"(dist port {r['point']['dist_km']:.2f} km)  mer={r['n_sea']} terre={r['n_land']}")
    print(f"  periode          : {r['t0']} -> {r['t1']}   n={r['n_records']}  ({r['n_years']:.3f} ans, pas {r['dt_h']:.2f} h)")
    print(f"  Hs moyen / sd    : {r['hs_mean']:.4f} / {r['hs_std']:.4f} m")
    print(f"  Hs max           : {r['hs_max']:.3f} m  le {r['hs_max_time']}  dir {r['hs_max_dir']:.1f} deg  Tp {r['hs_max_tp']:.2f} s")
    print(f"  Hs p50/p90/p99   : {r['hs_p50']:.3f} / {r['hs_p90']:.3f} / {r['hs_p99']:.3f} m")
    print(f"  Tp moyen / sd    : {r['tp_mean']:.3f} / {r['tp_std']:.3f} s   min {r['tp_min']:.2f}  max {r['tp_max']:.2f}")
    print(f"  dir moyenne circ : {r['dm_mean']:.1f} deg")
    print()
    print(f"  POT : u = {r['threshold']:.4f} m (p{r['threshold_q']:g})  fenetre {r['window_h']:g} h")
    print(f"        pointes = {r['n_peaks']}   lambda = {r['lam_annual']:.3f} /an")
    print(f"        GPD : xi = {r['xi']:+.4f}   sigma = {r['sigma']:.4f} m   (sigma/u = {r['sigma_over_u']:.3f})   conv={r['conv']}")
    bu1 = r['threshold'] - r['sigma']/r['xi'] if r['xi']<0 else float('inf')
    print(f"        queue {'BORNEE' if r['xi']<0 else 'epaisse'}, borne sup GPD = {bu1:.2f} m   |   Hs max observe = {r['hs_max']:.2f} m")
    print(f"        bootstrap ok : {r['nboot_ok']}/2000")
    print()
    print("  T (ans) | Hs_T (m) | IC95 bas | IC95 haut | largeur | Tp_puissance")
    for T in ("1","2","5","10","20","30","50","100","200"):
        lo,hi = r['ci95'][T]
        tp = r['tp_at_return_level'].get(T)
        print(f"  {T:>7} | {r['return_levels'][T]:8.3f} | {lo:8.3f} | {hi:9.3f} | {hi-lo:7.3f} | {tp:6.2f} s" if tp else
              f"  {T:>7} | {r['return_levels'][T]:8.3f} | {lo:8.3f} | {hi:9.3f} | {hi-lo:7.3f} |")
    print()
    p = r['tp_power_law']
    print(f"  Relation Tp-Hs sur pointes (puissance) : Tp = {p['a']:.4f} * Hs^{p['b']:.4f}   r={p['r']:.3f} p={p['p']:.2e} n={p['n']}")
    print(f"  rho Spearman(Hs,Tp) = {r['rho_hs_tp']:.3f}")
    print(f"  Tp pointes : mean {r['tp_peaks_mean']:.2f}  p50 {r['tp_peaks_p50']:.2f}  p90 {r['tp_peaks_p90']:.2f}  max {r['tp_peaks_max']:.2f}")
    print()
    print("  Tp conditionnel sur TOUTES les heures :")
    for k,v in r['tp_conditional_hs'].items():
        print(f"    Hs {k:>7} m : n={v['n']:6d}  Hs_m={v['hs_mean']:.2f}  Tp mean={v['tp_mean']:.2f}  sd={v['tp_std']:.2f}  p05={v['tp_p05']:.2f}  p50={v['tp_p50']:.2f}  p95={v['tp_p95']:.2f}  max={v['tp_max']:.2f}")
    print()
    print("  Tp conditionnel sur les POINTES :")
    for k,v in r['tp_conditional_peaks'].items():
        print(f"    Hs {k:>8} : n={v['n']:4d}  mean={v['tp_mean']:.2f}  p05={v['tp_p05']:.2f}  p50={v['tp_p50']:.2f}  p95={v['tp_p95']:.2f}  [{v['tp_min']:.2f}, {v['tp_max']:.2f}]")
    print()
    print(f"  Directions (% du temps) : " + "  ".join(f"{k}:{v:.1f}" for k,v in sorted(r['dir_pct'].items(), key=lambda x:-x[1])))
    print(f"  Directions pointes (%)  : " + "  ".join(f"{k}:{v:.1f}" for k,v in sorted(r['dir_pct_peaks'].items(), key=lambda x:-x[1])))
    print(f"  Hs moyen par secteur    : " + "  ".join(f"{k}:{v:.2f}" for k,v in sorted(r['hs_by_dir'].items(), key=lambda x:-x[1])))
    print("  Top 10 evenements :")
    for e in r['top_events'][:10]:
        print(f"    {e['t']}  Hs={e['hs']:5.2f}  Tp={e['tp']:5.2f}  dir={e['dir']:6.1f}")
    print()
