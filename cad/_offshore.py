import numpy as np, xarray as xr, glob, json, sys
sys.path.insert(0,"cad")
import importlib.util
spec = importlib.util.spec_from_file_location("we","cad/_wave_extremes.py"); we = importlib.util.module_from_spec(spec); spec.loader.exec_module(we)
ds = xr.open_mfdataset(sorted(glob.glob("data/houle/tmp/bouismail_*.nc")),
                       combine="by_coords", data_vars="minimal", coords="minimal",
                       compat="override", join="override")
if "depth" in ds.dims: ds = ds.isel(depth=0, drop=True)
ds = ds.sortby("time"); _,i = np.unique(ds.time.values, return_index=True); ds = ds.isel(time=np.sort(i))
out={}
for lbl,(la,lo) in {"cote_36.646_2.667":(36.64583,2.66667),
                    "large_36.729_2.667":(36.72917,2.66667),
                    "large_36.729_2.625":(36.72917,2.62500)}.items():
    sub = ds.sel(latitude=la, longitude=lo, method="nearest")
    t = np.asarray(sub.time.values); hs = np.asarray(sub.VHM0.values,float)
    ok = np.isfinite(hs); hs = hs[ok]; t=t[ok]
    ny = hs.size*we.median_dt_hours(t)/(365.25*24)
    u = float(np.percentile(hs,97.5)); _,pk = we.independent_peaks(t,hs,u,48.0)
    xi,sig,_,cv = we.gpd_fit_mle(pk-u); lam = pk.size/ny
    rl = {T: float(u+we.gpd_return_level(xi,sig,1/(T*lam))) for T in (1,10,30,100)}
    out[lbl]=dict(hs_max=float(hs.max()), hs_mean=float(hs.mean()), u=u, n_peaks=int(pk.size),
                  xi=float(xi), sigma=float(sig), rl=rl)
    print(f"{lbl}: Hsmax={hs.max():.2f} Hsmean={hs.mean():.3f} u={u:.3f} N={pk.size} xi={xi:+.3f}")
    print("        " + "  ".join(f"Hs{T}={rl[T]:.2f}" for T in (1,10,30,100)))
json.dump(out, open("data/houle/bouismail_profiles.json","w"), indent=2)
