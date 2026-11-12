import json
d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
for s in ("bouismail","alger","arzew","djendjen"):
    r = d[s]
    print(f"=== {s}  (u_ref={r['threshold']:.3f}, xi_ref={r['xi']:+.4f}, N_ref={r['n_peaks']}) ===")
    print("  q%   fen  seuil   N    xi      sigma   Hs1    Hs10   Hs30   Hs100   conv")
    for row in r['sensitivity']:
        print(f"  {row['q']:4.1f} {row['window_h']:4.0f}h {row['threshold']:6.3f} {row['n_peaks']:5d} "
              f"{row['xi']:+7.4f} {row['sigma']:7.3f} {row['1']:6.2f} {row['10']:6.2f} {row['30']:6.2f} {row['100']:6.2f}  {row['conv']}")
    vals = [row['100'] for row in r['sensitivity']]
    print(f"  -> Hs100 sur 20 configs : min={min(vals):.2f} max={max(vals):.2f} etendue={max(vals)-min(vals):.2f} m ({100*(max(vals)-min(vals))/r['return_levels']['100']:.1f}%)")
    vals30 = [row['30'] for row in r['sensitivity']]
    vals1 = [row['1'] for row in r['sensitivity']]
    print(f"  -> Hs30 : min={min(vals30):.2f} max={max(vals30):.2f} | Hs1 : min={min(vals1):.2f} max={max(vals1):.2f}")
    print()
