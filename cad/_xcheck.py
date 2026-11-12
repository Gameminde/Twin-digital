import numpy as np, xarray as xr, glob
from scipy import stats
ds = xr.open_mfdataset(sorted(glob.glob("data/houle/tmp/bouismail_*.nc")),
                       combine="by_coords", data_vars="minimal", coords="minimal",
                       compat="override", join="override")
if "depth" in ds.dims: ds = ds.isel(depth=0, drop=True)
ds = ds.sortby("time"); _,i = np.unique(ds.time.values, return_index=True); ds = ds.isel(time=np.sort(i))

print("### Hs max sur TOUS les points de la grille (Bou-Ismail) - 41.7 ans")
v = ds.VHM0.values
mx = np.nanmax(v, axis=0)
nvalid = np.isfinite(v).sum(axis=0)
la = ds.latitude.values; lo = ds.longitude.values
order = np.argsort(mx.ravel())[::-1]
for k in order:
    i,j = np.unravel_index(k, mx.shape)
    if not np.isfinite(mx[i,j]): continue
    print(f"  lat={la[i]:.4f} lon={lo[j]:.4f}  Hs_max={mx[i,j]:.3f} m   nval={nvalid[i,j]}")
