import json, sys, math
sys.stdout.reconfigure(encoding="utf-8")
j = json.load(open(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\data\clash\clash_model_v2.json", encoding="utf-8"))
for key in ("formule_seule_validation","reseau_20_validation","reseau_20_calibration","reseau_20_correction_bornee_1decade_validation"):
    d = j[key]
    print(f"== {key}")
    print(f"   n={d['n']}  RMSE_log10={d['rmse_log10']:.4f}  bias_log10={d['bias_log10']:+.4f}  R2_log10={d['r2_log10']:+.4f}")
    print(f"   within_factor_2={d['within_factor_2']*100:.2f}%  factor_median={d['factor_median']:.3f}  p10={d['factor_p10']:.4f}  p90={d['factor_p90']:.3f}")
    print(f"   scatter_index={d['scatter_index']:.3f}  rmse_q={d['rmse_q']:.6f}")
print()
c = j["correction_stats"]
print("correction_stats:", {k: (round(v,4) if isinstance(v,float) else v) for k,v in c.items()})
print()
# fundamental: if RMSE_log10 same but within_factor_2 differs, then variance is sq
fv = j["formule_seule_validation"]; rv = j["reseau_20_validation"]
print("Delta RMSE_log10 (reseau - formule) = %+.5f" % (rv["rmse_log10"]-fv["rmse_log10"]))
print("Delta bias_log10                     = %+.4f" % (rv["bias_log10"]-fv["bias_log10"]))
print("=> RMSE quasi identique mais biais +%.3f : le reseau a DECALE la distribution, pas reduit l'erreur" % rv["bias_log10"])
print()
# implied sigma of log10 q from formula alone
print("sigma residuel formule (approx log10) =", round(fv["rmse_log10"],3), "decade -> facteur typique", round(10**fv["rmse_log10"],1))
