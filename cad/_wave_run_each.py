"""Analyse par site, un site a la fois : permet de traiter les sites complets
pendant que d'autres telechargent encore."""
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _wave_extremes import SITES
from _wave_extremes_run import analyse_site

OUT = "data/houle/extremes_results.json"
sens = dict(q=[95.0, 96.0, 97.0, 98.0, 99.0], w=[24.0, 48.0, 72.0, 96.0])

resultats = {}
if os.path.exists(OUT):
    with open(OUT, encoding="utf-8") as f:
        resultats = json.load(f)

for name in SITES:
    if name in resultats and "return_levels" in resultats[name]:
        print(f"### {name} : deja calcule, skip")
        continue
    paths = sorted(glob.glob(f"data/houle/tmp/{name}_*.nc"))
    print(f"\n### {name} : {len(paths)} fichiers")
    if len(paths) < 5:
        print("   incomplet, skip (relancer plus tard)")
        continue
    try:
        r = analyse_site(paths, name, sensitivity=sens)
        resultats[name] = r
        print(f"   n={r['n_records']} ({r['n_years']:.2f} ans)  u={r['threshold']:.3f}  "
              f"peaks={r['n_peaks']}  xi={r['xi']:.3f}  sigma={r['sigma']:.3f}")
        rl = r["return_levels"]
        ci = r["ci95"]
        for T in ("1", "10", "30", "100"):
            print(f"   Hs{T:>3} = {rl[T]:5.2f} m  [{ci[T][0]:5.2f}, {ci[T][1]:5.2f}]")
        with open(OUT, "w", encoding="utf-8") as f:
            json.dump(resultats, f, indent=2, ensure_ascii=False)
    except Exception as e:
        import traceback
        traceback.print_exc()
        resultats[name] = dict(site=name, error=str(e))
        with open(OUT, "w", encoding="utf-8") as f:
            json.dump(resultats, f, indent=2, ensure_ascii=False)

print("\n=== done ->", OUT)
