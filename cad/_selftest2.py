import sys, numpy as np
sys.path.insert(0, "cad")
import importlib.util
spec = importlib.util.spec_from_file_location("we", "cad/_wave_extremes.py")
we = importlib.util.module_from_spec(spec); spec.loader.exec_module(we)

print("--- test bootstrap sur GPD a queue BORNEE (xi=-0.15, sigma=0.9, u=2.2, 542 pics) ---")
rng = np.random.default_rng(1)
n, xi_t, sig_t, u = 542, -0.15, 0.9, 2.2
U = rng.uniform(0,1,n)
exc = sig_t/xi_t*(U**(-xi_t)-1)
pk = u + exc
xi, sig, ll, conv = we.gpd_fit_mle(exc)
print(f"  fit: xi={xi:.4f} (attendu -0.15) sigma={sig:.4f} (attendu 0.9) conv={conv}")
lam = 13.0
lv = [1,10,30,100]
rl = {T: u + we.gpd_return_level(xi, sig, 1/(T*lam)) for T in lv}
ci, nok = we.bootstrap_return_levels(pk, u, lv, lam, nboot=1000)
print(f"  bootstrap ok: {nok}/1000")
for T in lv:
    lo,hi = ci[T]
    print(f"  T={T:>3}: RL={rl[T]:.3f}  IC95=[{lo:.3f}, {hi:.3f}]  largeur={hi-lo:.3f}  {'OK' if np.isfinite(lo) and lo<rl[T]<hi else 'PROBLEME'}")

print()
print("--- test bootstrap sur GPD a queue EPAISSE (xi=+0.1) ---")
xi_t, sig_t = 0.1, 0.6
U = rng.uniform(0,1,n)
exc = sig_t/xi_t*(U**(-xi_t)-1)
pk = u + exc
xi, sig, ll, conv = we.gpd_fit_mle(exc)
rl = {T: u + we.gpd_return_level(xi, sig, 1/(T*lam)) for T in lv}
ci, nok = we.bootstrap_return_levels(pk, u, lv, lam, nboot=1000)
print(f"  fit: xi={xi:.4f} sigma={sig:.4f}   bootstrap ok: {nok}/1000")
for T in lv:
    lo,hi = ci[T]
    print(f"  T={T:>3}: RL={rl[T]:.3f}  IC95=[{lo:.3f}, {hi:.3f}]  {'OK' if np.isfinite(lo) and lo<rl[T]<hi else 'PROBLEME'}")
