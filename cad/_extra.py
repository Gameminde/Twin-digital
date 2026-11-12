import numpy as np, xarray as xr, glob, json
d = json.load(open("data/houle/extremes_results.json", encoding="utf-8"))
pts = {"bouismail":(36.645832,2.666667),"alger":(36.77083,3.08333),
       "arzew":(35.89583,-0.291667),"djendjen":(36.85417,5.75)}
print("### Saisonnalite de Hs (moyenne par mois) et evenements extremes")
for s,(la,lo) in pts.items():
    ds = xr.open_mfdataset(sorted(glob.glob(f"data/houle/tmp/{s}_*.nc")),
                           combine="by_coords", data_vars="minimal", coords="minimal",
                           compat="override", join="override")
    if "depth" in ds.dims: ds = ds.isel(depth=0, drop=True)
    ds = ds.sortby("time"); _,i = np.unique(ds.time.values, return_index=True); ds = ds.isel(time=np.sort(i))
    sub = ds.sel(latitude=la, longitude=lo, method="nearest")
    hs = np.asarray(sub.VHM0.values,float); mo = ds.time.dt.month.values
    r = d[s]
    print(f"\n-- {s} : Hs moyen global {r['hs_mean']:.3f} m, Hs max {r['hs_max']:.2f} m, Tp moyen {r['tp_mean']:.2f} s")
    print("   mois : " + "  ".join(f"{m}:{np.nanmean(hs[mo==m]):.2f}" for m in range(1,13)))
    # pourcentage du temps au-dessus desHs de retour
    for T in ("1","10","30","100"):
        h = r['return_levels'][T]
        print(f"    Hs > {h:5.2f} m (T={T:>3} ans) : {100*np.nanmean(hs>h):6.3f} % du temps   ({int(np.nansum(hs>h))} h)")
print()
print("### Comparaison avec la recherche documentaire (Bou-Ismail 29 ans, POT)")
ref = {"1":4.74,"10":6.06,"30":6.56,"100":7.03}
mine = d['bouismail']['return_levels']
print("  T   | recherche | ce calcul | ecart (m) | ecart (%)")
for T,v in ref.items():
    m = mine[T]
    print(f"  {T:>3} | {v:8.2f} | {m:9.2f} | {m-v:+9.2f} | {100*(m-v)/v:+8.1f}%")
print()
print("### concentration spatiale : nombre de points mer dans la fenetre")
for s in pts: print(f"  {s:10s} : mer={d[s]['n_sea']}  terre={d[s]['n_land']}  point {d[s]['point']['lat']:.4f}/{d[s]['point']['lon']:.4f}")
