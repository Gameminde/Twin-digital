"""Comparaison des quatre jeux de parametres extremes (Copernicus / depot)."""
import json

print("=== bouismail_profiles.json ===")
p = json.load(open("data/houle/bouismail_profiles.json", encoding="utf-8"))
for k, v in p.items():
    print(f"  {k}:")
    for kk, vv in v.items():
        print(f"     {kk}: {vv}")

print()
print("=== parametres GPD des 4 sites (extremes_results.json) ===")
d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
hdr = ("site", "u", "xi", "sigma", "lam/an", "N_pics", "annees", "pct_seuil", "fenetre_h", "nboot")
print("  {:12s} {:>8s} {:>10s} {:>8s} {:>7s} {:>7s} {:>8s} {:>9s} {:>9s} {:>6s}".format(*hdr))
for s, r in d.items():
    print("  {:12s} {:8.4f} {:+10.5f} {:8.4f} {:7.3f} {:7d} {:8.3f} {:9.1f} {:9.1f} {:6d}".format(
        s, r["threshold"], r["xi"], r["sigma"], r["lam_annual"], r["n_peaks"],
        r["n_years"], r["threshold_q"], r["window_h"], r["nboot_ok"]))

print()
print("=== niveaux de retour bruts ===")
levels = ["1", "2", "5", "10", "20", "30", "50", "100"]
print("  {:12s}".format("T") + "".join(f"{t:>9s}" for t in levels))
for s, r in d.items():
    print("  {:12s}".format(s) + "".join(f"{r['return_levels'][t]:9.3f}" for t in levels))

print()
print("=== IC95 ===")
for s, r in d.items():
    print(f"  {s:12s}: " + "  ".join(f"T={t}: [{r['ci95'][t][0]:.2f};{r['ci95'][t][1]:.2f}]" for t in ("1", "10", "50", "100", "200")))
