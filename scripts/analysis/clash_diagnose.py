"""
Diagnostic : pourquoi la formule EurOtop donne-t-elle un R2 negatif ?

Une formule publiee et validee sur CLASH ne peut pas avoir un R2 de -1.2 sur
la base CLASH elle-meme. Donc c'est NOTRE implementation qui est en cause.
On isole les causes une par une.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clash_features import G, load_and_build  # noqa: E402


def main() -> None:
    df, target, _ = load_and_build()
    m = np.isfinite(target.to_numpy())
    df = df.loc[m].reset_index(drop=True)

    print("=== A. Verifier que q_norm observe est coherent avec la cible ===")
    q = pd.to_numeric(df["q"], errors="coerce").to_numpy(float)
    hm0 = df["_hm0_t"].to_numpy(float)
    l_m10 = df["_l_m10_t"].to_numpy(float)
    q_obs_norm = q / np.sqrt(G * hm0**3)
    print("  q observe          : min=%.3e med=%.3e max=%.3e" % (q.min(), np.median(q), q.max()))
    print("  q_norm observe     : min=%.3e med=%.3e max=%.3e" % (q_obs_norm.min(), np.median(q_obs_norm), q_obs_norm.max()))
    print("  log10(q_norm)      : med=%.3f" % np.median(np.log10(q_obs_norm)))

    print()
    print("=== B. Distribution de Rc/Hm0 et de xi ===")
    rc = pd.to_numeric(df["Rc"], errors="coerce").fillna(0).to_numpy(float)
    Rc_Hm0 = rc / hm0
    s = hm0 / l_m10
    cotad = df["cotad"].to_numpy(float)
    print("  Rc/Hm0 : ", np.percentile(Rc_Hm0, [1, 10, 50, 90, 99]).round(3))
    print("  cotad  : ", np.percentile(cotad, [1, 10, 50, 90, 99]).round(3))
    print("  cambrure s : ", np.percentile(s, [1, 10, 50, 90, 99]).round(5))

    print()
    print("=== C. La formule avec tan_alpha = 1/cotad, sans borne ===")
    for cot_label, cot_eff in [("1/cotad borne a [0.05, inf)", None), ("mur vertical = 1e-3", None)]:
        pass

    cot_eff = np.where(cotad <= 0.05, 0.05, cotad)
    tan_a = 1.0 / cot_eff
    xi = tan_a / np.sqrt(np.maximum(s, 1e-12))
    print("  xi : ", np.percentile(xi, [1, 10, 50, 90, 99]).round(3))
    print("  1/sqrt(tan_a) : ", np.percentile(1 / np.sqrt(tan_a), [1, 10, 50, 90, 99]).round(3))

    gf = df["gf"].to_numpy(float)
    beta = df["beta_rad"].to_numpy(float)
    beta_deg = np.rad2deg(beta)
    gb = np.where(beta_deg <= 80.0, 1.0 - 0.0033 * beta_deg, 0.736)

    denom = xi * hm0 * gf * np.maximum(gb, 1e-6)
    arg = np.maximum(2.7 * rc / np.maximum(denom, 1e-12), 0.0)
    q_break = (0.023 / np.sqrt(tan_a)) * xi * np.exp(-np.power(arg, 1.3))

    denom_max = hm0 * gf * np.maximum(gb, 1e-6)
    arg_max = np.maximum(1.5 * rc / np.maximum(denom_max, 1e-12), 0.0)
    q_max = 0.09 * np.exp(-np.power(arg_max, 1.3))

    for name, qp in [("break", q_break), ("max", q_max), ("min", np.minimum(q_break, q_max))]:
        ok = np.isfinite(qp) & (qp > 0)
        ratio = np.log10(np.maximum(qp[ok], 1e-30)) - np.log10(q_obs_norm[ok])
        print(f"  {name:6s}: n_fini={ok.sum():5d}  median_log10(predit/observe)={np.median(ratio):+.3f}  "
              f"p10={np.percentile(ratio,10):+.2f}  p90={np.percentile(ratio,90):+.2f}")

    print()
    print("=== D. Combien de cas sont 'mur vertical' (cotad <= 0.05) ? ===")
    print("  count:", int((cotad <= 0.05).sum()), "sur", len(cotad))
    print("  Parmi eux, la formule de TALUS est par construction inadaptee.")
    sub = cotad > 0.05
    print()
    print("=== E. Metriques de la formule RESTREINTES aux cas talus (cotad > 0.05) ===")
    qn = np.minimum(q_break, q_max)
    ok = sub & np.isfinite(qn) & (qn > 0)
    yt = np.log10(q_obs_norm[ok])
    yp = np.log10(qn[ok])
    r = yp - yt
    print(f"  n={ok.sum()}  RMSE={np.sqrt(np.mean(r**2)):.3f}  biais={np.mean(r):+.3f}  "
          f"R2={1-np.sum(r**2)/np.sum((yt-yt.mean())**2):.3f}")
    ratio = np.power(10.0, r)
    print(f"  facteur median={np.median(ratio):.3f}  |dans x2|={np.mean((ratio>=0.5)&(ratio<=2))*100:.1f}%")

    print()
    print("=== F. Combien d'essais ont Rc = 0 ? ===")
    print("  Rc == 0 :", int((rc == 0).sum()))
    print()
    print("=== G. References : combien d'essais par reference (top 12) ===")
    print(df["Reference"].value_counts().head(12).to_string())


if __name__ == "__main__":
    main()
