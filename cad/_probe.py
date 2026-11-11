import xarray as xr, numpy as np
ds = xr.open_dataset("data/houle/bouismail_2024_01.nc")
print("DIMS:", dict(ds.sizes))
print("COORDS:", list(ds.coords))
for v in ds.variables:
    print(f"  {v:10s} dims={ds[v].dims} units={ds[v].attrs.get('units')} long={ds[v].attrs.get('long_name')}")
print()
print("LON:", ds.longitude.values)
print("LAT:", ds.latitude.values)
print("TIME N:", ds.time.size, ds.time.values[0], "->", ds.time.values[-1])
print()
for v in ["VHM0","VTPK","VMDR"]:
    if v in ds:
        a = ds[v].values
        print(f"  {v}: shape={a.shape} nan={np.nanint(np.isnan(a).sum()) if False else np.isnan(a).sum()} / {a.size}  min={np.nanmin(a):.3f} max={np.nanmax(a):.3f}")
print()
print("attrs keys:", list(ds.attrs.keys()))
