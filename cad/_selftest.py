import sys, numpy as np
sys.path.insert(0, "cad")
sys.dont_write_bytecode = True
import importlib.util
spec = importlib.util.spec_from_file_location("we", "cad/_wave_extremes.py")
we = importlib.util.module_from_spec(spec)
spec.loader.exec_module(we)

print("--- test 1 : GPD sur echantillon synthétique connu (xi=0.1, sigma=1.0) ---")
rng = np.random.default_rng(0)
n = 5000
xi_true, sig_true = 0.1, 1.0
u = np.zeros(n)
exc = rng.uniform(0, 1, n)
exc = sig_true/xi_true * (exc**(-xi_true) - 1)   # inverse CDF GPD
xi, sigma, ll, conv = we.gpd_fit_mle(exc)
print(f"  xi={xi:.4f} (attendu {xi_true})  sigma={sigma:.4f} (attendu {sig_true})  conv={conv}")

print("\n--- test 2 : niveau de retour GPD vs formule analytique ---")
for p in (0.1, 0.01, 0.001):
    a = we.gpd_return_level(xi_true, sig_true, p)
    b = sig_true/xi_true * (p**(-xi_true) - 1)
    print(f"  p={p}: {a:.6f} vs {b:.6f}  -> {'OK' if abs(a-b)<1e-9 else 'MISMATCH'}")

print("\n--- test 3 : Poisson/POT sur processus connu ---")
# processus : ~2 tempetes/an, Hs dans chaque tempete ~ GPD
# verification : T_R = 1/(lam*P(excess>h))
lam = 2.0
T = 10.0
p_needed = 1.0/(T*lam)
h = we.gpd_return_level(0.1, 1.0, p_needed)
print(f"  T={T} ans, lam={lam}/an -> p_exc={p_needed:.5f} -> h=u+{h:.4f}")
print(f"  via return_periods(): {we.return_periods(lam, None, 0.0, [T], 0.1, 1.0)}")

print("\n--- test 4 : declustering sur serie synthetique ---")
t = np.arange(0, 24*365*2) * np.timedelta64(1,'h')
hs = np.zeros(t.size)
# 3 tempetes
for start, amp in [(1000, 3.0), (5000, 2.5), (9000, 4.0)]:
    for k in range(60):
        hs[start+k] = amp * np.exp(-((k-30)/12)**2)
idx, vals = we.independent_peaks(t, hs, 1.0, window_h=48)
print(f"  pointes detectees: {len(vals)} (attendu 3)  valeurs={np.round(vals,2)}")

print("\n--- test 5 : pick_coastal_point sur bouismail 2024 ---")
import xarray as xr
ds = xr.open_dataset("data/houle/bouismail_2024_01.nc")
la, lo, diag = we.pick_coastal_point(ds, 2.72, 36.63)
print(f"  -> lat={la} lon={lo} dist={diag['distance_to_port_km']:.2f} km  mer={diag['n_sea']} terre={diag['n_land']}")
for s in diag['all_sea']:
    print("     mer:", s)
