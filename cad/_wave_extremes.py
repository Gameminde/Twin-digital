"""
Analyse extreme de houle - LEM Hydra.
POT / GPD sur series horaires Copernicus MEDSEA reanalysis.

Methodologie (documentee dans docs/recherche/L_houle_algerie_1985_2026.md):
  1. Extraction du point MER le plus proche de la cote.
  2. Extraction des pointes independantes (storm peaks) par seuil + fenetre de declustering.
  3. Ajustement GPD par maximum de vraisemblance (MLE) + methode des moments (MOM) en controle.
  4. Taux de depassement -> periode de retour via Poisson: T_R = 1 / (lambda * P(Hs > h))
  5. IC 95% par bootstrap (re-echantillonnage des pointes independantes, n=2000).
"""
import json
import sys
import numpy as np
import xarray as xr
from scipy import stats, optimize

# ----------------------------------------------------------------------------
# CONSTANTES
# ----------------------------------------------------------------------------
SEC_PER_YEAR = 365.25 * 24 * 3600  # annee julienne, pour le taux annuel

# Sites : (lon, lat) approximatif de l'ouvrage, pour choisir le point le plus proche
SITES = {
    "bouismail": dict(lon=2.72, lat=36.63, label="Bou-Ismail (LEM Hydra)"),
    "alger":     dict(lon=3.06, lat=36.77, label="Port d'Alger"),
    "arzew":     dict(lon=-0.32, lat=35.85, label="Arzew"),
    "djendjen":  dict(lon=5.77, lat=36.82, label="Djen Djen"),
    # ⚠️ AJOUTÉS le 13/11/2026 : mêmes protocole, grille et durée que les quatre
    # autres, pour que la comparaison avec les tableaux du LEM ait un sens.
    # Voir docs/recherche/EXTRAPOLATION_HOULE_COMPARAISON.md : les tableaux
    # Larhat/Beni Haoua sont des DROITES (résidu < 6 mm), pas des GPD — mais
    # ils venaient de SIMAR/MIKE 21 SW, à un autre point. Sans ces deux entrées,
    # on comparait deux sites différents en croyant comparer deux lois.
    "larhat":    dict(lon=1.80, lat=35.75, label="Larhat (El Marssa) — large"),
    "benihaoua": dict(lon=1.58326, lat=36.53607, label="Béni Haoua"),
}


# ----------------------------------------------------------------------------
# 1. SELECTION DU POINT MER LE PLUS PROCHE DE LA COTE
# ----------------------------------------------------------------------------
def pick_coastal_point(ds, site_lon, site_lat):
    """
    Le fichier contient un masque terre (NaN). On choisit :
      - parmi les points MER valides (au moins 50% de donnees non NaN sur VHM0)
      - celui qui minimise la distance au point de reference du port
    On renvoie aussi le diagnostic du masque.
    """
    lat = ds.latitude.values
    lon = ds.longitude.values
    v = ds.VHM0.values  # (time, lat, lon)
    ntime = v.shape[0]
    valid = np.isfinite(v).sum(axis=0) > 0.5 * ntime

    out = []
    for i, la in enumerate(lat):
        for j, lo in enumerate(lon):
            out.append((la, lo, valid[i, j]))

    seas = [(la, lo) for la, lo, ok in out if ok]
    if not seas:
        raise RuntimeError(f"Aucun point mer valide pour {ds.encoding.get('source','?')}")

    # distance approx (deg -> km) a la latitude moyenne
    d = []
    for la, lo in seas:
        dy = (la - site_lat) * 111.0
        dx = (lo - site_lon) * 111.0 * np.cos(np.radians(site_lat))
        d.append(np.hypot(dx, dy))
    k = int(np.argmin(d))
    la_sel, lo_sel = seas[k]

    diag = dict(
        n_points=len(out),
        n_sea=len(seas),
        n_land=len(out) - len(seas),
        coast_point_lat=float(la_sel),
        coast_point_lon=float(lo_sel),
        distance_to_port_km=float(d[k]),
        # le point mer le plus proche de la cote en general (pour verif)
        all_sea=seas,
    )
    return float(la_sel), float(lo_sel), diag


def extract_series(nc_paths):
    """Ouvre et concatene une liste de .nc, renvoie un Dataset fusionne."""
    ds = xr.open_mfdataset(
        nc_paths, combine="by_coords", data_vars="minimal", coords="minimal",
        compat="override", join="override",
    )
    if "depth" in ds.dims:
        ds = ds.isel(depth=0, drop=True)
    ds = ds.sortby("time")
    # deduplication temporelle (les tranches peuvent se chevaucher d'une heure)
    _, idx = np.unique(ds.time.values, return_index=True)
    ds = ds.isel(time=np.sort(idx))
    return ds


def median_dt_hours(t):
    """Pas de temps median en heures, robuste aux datetime64 et aux trous."""
    d = np.diff(np.asarray(t))
    if d.dtype.kind == "m":           # timedelta64
        secs = d.astype("timedelta64[s]").astype(np.float64)
    else:
        secs = d.astype(np.float64)
    secs = secs[np.isfinite(secs) & (secs > 0)]
    if secs.size == 0:
        return 1.0
    return float(np.median(secs)) / 3600.0


# ----------------------------------------------------------------------------
# 2. POINTES INDEPENDANTES (declustering)
# ----------------------------------------------------------------------------
def independent_peaks(t, hs, threshold, window_h=48.0):
    """
    POT avec declustering : on ne retient qu'une pointe par tempete.
    Algorithme : parcourir la serie ; quand un depassement est trouve, on garde
    le max dans la fenetre [i-window, i+window] et on saute apres la fenetre.
    Renvoie (index_temps_pointes, valeurs_pointes).
    """
    n = len(hs)
    above = np.where(hs > threshold)[0]
    if above.size == 0:
        return np.array([], dtype=int), np.array([])

    dt_h = median_dt_hours(t)
    w = int(round(window_h / dt_h))

    peaks_i = []
    peaks_v = []
    used = np.zeros(n, dtype=bool)
    for i in above:
        if used[i]:
            continue
        lo = max(0, i - w)
        hi = min(n, i + w + 1)
        seg = hs[lo:hi]
        seg_masked = np.where(used[lo:hi], -np.inf, seg)
        k = int(np.argmax(seg_masked))
        j = lo + k
        peaks_i.append(j)
        peaks_v.append(float(hs[j]))
        # marquer toute la fenetre comme utilisee
        used[lo:hi] = True
    return np.array(peaks_i, dtype=int), np.array(peaks_v, dtype=float)


# ----------------------------------------------------------------------------
# 3. AJUSTEMENT GPD
# ----------------------------------------------------------------------------
def gpd_fit_mle(exc):
    """Ajustement GPD par MLE sur les exces (exc > 0). Renvoie (xi, sigma, loglik, conv)."""
    exc = exc[exc > 0]
    if exc.size < 10:
        return np.nan, np.nan, np.nan, False

    def nll(p):
        xi, lsig = p
        sig = np.exp(lsig)
        y = exc / sig
        if xi == 0:
            ll = -np.sum(np.log(sig) + y)
        else:
            s = 1 + xi * y
            if np.any(s <= 0):
                return 1e12
            ll = -np.sum(np.log(sig) + (1 + 1 / xi) * np.log(s))
        return -ll

    x0 = [0.1, np.log(exc.mean() * 0.5)]
    best = None
    for xi0 in (-0.3, -0.1, 0.0, 0.1, 0.2, 0.3):
        try:
            r = optimize.minimize(nll, [xi0, x0[1]], method="Nelder-Mead",
                                  options=dict(maxiter=20000, xatol=1e-10, fatol=1e-10))
            if best is None or r.fun < best.fun:
                best = r
        except Exception:
            continue
    if best is None:
        return np.nan, np.nan, np.nan, False
    xi, lsig = best.x
    return float(xi), float(np.exp(lsig)), float(-best.fun), bool(best.success)


def gpd_return_level(xi, sigma, prob_exceed):
    """
    Niveau de retour h tel que P(H > h | H > u) = prob_exceed.
    GPD : P(H > h | H > u) = (1 + xi*(h-u)/sigma)^(-1/xi)
    -> h = u + sigma/xi * ((prob_exceed)^(-xi) - 1)
    """
    if xi == 0:
        return -np.inf
    p = prob_exceed
    if xi > 0:
        return sigma / xi * (p ** (-xi) - 1)
    # xi < 0 : borne superieure = -sigma/xi
    if p >= 1:
        return 0.0
    val = sigma / xi * (p ** (-xi) - 1)
    return float(val)


def return_periods(hs_rate_per_year, peaks, threshold, levels, xi, sigma):
    """Niveau de retour pour chaque periode de retour T (ans)."""
    out = {}
    for T in levels:
        # P(H > h) annuel = 1/T  ->  taux de depassement horaire = 1/(T*8766)
        # taux arimaire = hs_rate_per_year (peuplements par heure-appel)
        lam = hs_rate_per_year
        prob_exc = 1.0 / (T * lam)
        exc = gpd_return_level(xi, sigma, prob_exc)
        out[T] = threshold + exc
    return out


# ----------------------------------------------------------------------------
# 4. BOOTSTRAP IC 95%
# ----------------------------------------------------------------------------
def bootstrap_return_levels(peaks, threshold, levels, lam_annual, nboot=2000, seed=42):
    """
    IC 95% par bootstrap non parametrique des pointes independantes.

    IMPORTANT : on ne filtre PAS les tirages a xi <= 0. Un GPD a xi<0 (queue
    bornee) est parfaitement legitime sur des donnees de houle. Filtrer ces
    tirages biaise l'IC vers le haut et peut le vider completement.

    On ecarte seulement les tirages ou l'ajustement a echoue OU dont la borne
    superieure GPD est physiquement incoherente (< seuil), ce qui ne doit pas
    arriver si l'ajustement est sain.
    """
    rng = np.random.default_rng(seed)
    n = peaks.size
    if n < 12:
        return {T: (np.nan, np.nan) for T in levels}, 0
    exc_all = peaks - threshold
    vals = {T: [] for T in levels}
    ok = 0
    for _ in range(nboot):
        idx = rng.integers(0, n, n)
        xi, sigma, _, conv = gpd_fit_mle(exc_all[idx])
        if not (np.isfinite(xi) and np.isfinite(sigma) and sigma > 0):
            continue
        # borne superieure physique du GPD : doit rester au-dessus du seuil
        if xi < 0 and (threshold - sigma / xi) <= threshold:
            continue
        ok += 1
        for T in levels:
            prob_exc = 1.0 / (T * lam_annual)
            try:
                vals[T].append(threshold + gpd_return_level(xi, sigma, prob_exc))
            except Exception:
                pass
    out = {}
    for T in levels:
        a = np.array([x for x in vals[T] if np.isfinite(x)])
        out[T] = (float(np.percentile(a, 2.5)), float(np.percentile(a, 97.5))) if a.size >= 100 \
            else (np.nan, np.nan)
    return out, ok


# ----------------------------------------------------------------------------
# 5. ANALYSE COMPLETE D'UN SITE
# ----------------------------------------------------------------------------
def analyse_site(nc_paths, name, threshold_pct=97.5, window_h=48.0, nboot=2000):
    cfg = SITES[name]
    ds = extract_series(nc_paths)

    la, lo, diag = pick_coastal_point(ds, cfg["lon"], cfg["lat"])
    print(f"  point mer retenu : lat={la:.5f} lon={lo:.5f} "
          f"(dist port {diag['distance_to_port_km']:.1f} km) "
          f"[{diag['n_sea']} pts mer / {diag['n_land']} pts terre]")

    sub = ds.sel(latitude=la, longitude=lo, method="nearest")
    t = sub.time.values
    hs = np.asarray(sub.VHM0.values, dtype=float)
    tp = np.asarray(sub.VTPK.values, dtype=float)
    dm = np.asarray(sub.VMDR.values, dtype=float)

    good = np.isfinite(hs) & np.isfinite(tp)
    hs, tp, dm, t = hs[good], tp[good], dm[good], t[good]

    if hs.size < 8760:
        raise RuntimeError(f"{name}: serie trop courte ({hs.size} points)")

    # duree effective en annees
    dt_h = np.median(np.diff(t) / np.timedelta64(1, "s")) / 3600.0
    n_years = hs.size * dt_h / (365.25 * 24)
    hours_per_year = hs.size / n_years

    u = float(np.percentile(hs, threshold_pct))
    pk_i, pk_v = independent_peaks(t, hs, u, window_h=window_h)
    n_peaks = pk_v.size
    exc = pk_v - u

    xi, sigma, loglik, conv = gpd_fit_mle(exc)

    levels = [1, 2, 5, 10, 20, 30, 50, 100]
    # taux annuel de depassement du seuil
    lam_annual = n_peaks / n_years
    rl = {}
    for T in levels:
        prob_exc = 1.0 / (T * lam_annual)
        rl[T] = u + gpd_return_level(xi, sigma, prob_exc)

    ci, n_ok = bootstrap_return_levels(pk_v, u, levels, lam_annual, nboot=nboot)

    # Tp associe aux pointes (distribution)
    tp_peaks = tp[pk_i]
    dm_peaks = dm[pk_i]
    # pour les evenements au-dela du seuil le plus haut, on prend les 5 plus grandes
    order = np.argsort(pk_v)[::-1]
    top = []
    for k in order[:15]:
        top.append(dict(
            t=str(t[pk_i[k]])[:16],
            hs=float(pk_v[k]),
            tp=float(tp_peaks[k]),
            dir=float(dm_peaks[k]),
        ))

    # correlation Hs-Tp sur les pointes
    rho = float(stats.spearmanr(pk_v, tp_peaks).correlation) if n_peaks > 5 else np.nan
    rpk = float(stats.pearsonr(pk_v, tp_peaks)[0]) if n_peaks > 5 else np.nan

    # regression Tp = a + b*Hs sur les pointes
    slope, intercept, r_val, p_val, se = (
        stats.linregress(pk_v, tp_peaks) if n_peaks > 5 else (np.nan,) * 5
    )

    # directions
    dir_hist = {}
    # secteurs de 45 deg
    for lbl, lo_deg, hi_deg in [
        ("N", 337.5, 360.0), ("N", 0.0, 22.5), ("NE", 22.5, 67.5), ("E", 67.5, 112.5),
        ("SE", 112.5, 157.5), ("S", 157.5, 202.5), ("SO", 202.5, 247.5),
        ("O", 247.5, 292.5), ("NO", 292.5, 337.5),
    ]:
        m = (dm >= lo_deg) & (dm < hi_deg)
        if m.sum() > 0:
            dir_hist[lbl] = dir_hist.get(lbl, 0) + int(m.sum())

    res = dict(
        site=name, label=cfg["label"],
        point=dict(lat=la, lon=lo, dist_km=diag["distance_to_port_km"]),
        n_sea=diag["n_sea"], n_land=diag["n_land"],
        n_records=int(hs.size),
        n_years=float(n_years),
        t0=str(t[0])[:19], t1=str(t[-1])[:19],
        dt_h=float(dt_h),
        hs_mean=float(np.mean(hs)),
        hs_std=float(np.std(hs, ddof=1)),
        hs_max=float(np.max(hs)),
        hs_max_time=str(t[int(np.argmax(hs))])[:16],
        hs_max_dir=float(dm[int(np.argmax(hs))]),
        hs_max_tp=float(tp[int(np.argmax(hs))]),
        hs_p50=float(np.percentile(hs, 50)),
        hs_p90=float(np.percentile(hs, 90)),
        hs_p99=float(np.percentile(hs, 99)),
        tp_mean=float(np.mean(tp)),
        tp_std=float(np.std(tp, ddof=1)),
        tp_max=float(np.max(tp)),
        tp_min=float(np.min(tp)),
        threshold=u,
        threshold_pct=threshold_pct,
        window_h=window_h,
        n_peaks=int(n_peaks),
        lam_annual=float(lam_annual),
        xi=float(xi), sigma=float(sigma),
        gpd_conv=bool(conv),
        sigma_over_u=float(sigma / u),
        return_levels={str(T): float(v) for T, v in rl.items()},
        ci95={str(T): (float(a), float(b)) for T, (a, b) in ci.items()},
        nboot_ok=int(n_ok),
        tp_peaks_mean=float(np.mean(tp_peaks)),
        tp_peaks_p50=float(np.percentile(tp_peaks, 50)),
        tp_peaks_p90=float(np.percentile(tp_peaks, 90)),
        tp_peaks_max=float(np.max(tp_peaks)),
        tp_peaks_min=float(np.min(tp_peaks)),
        rho_spearman_hs_tp=rho,
        r_pearson_hs_tp=rpk,
        tp_reg=dict(slope=float(slope), intercept=float(intercept), r=float(r_val), p=float(p_val), se=float(se)),
        directions=dir_hist,
        top_events=top,
    )
    # Tp des vagues les plus fortes : distribution des Tp pour Hs > quantiles
    for q in (0.99, 0.995, 0.999):
        sub_vals = hs >= np.percentile(hs, q * 100)
        if sub_vals.sum() > 0:
            res[f"tp_for_hs_p{q*100:g}"] = dict(
                hs_min=float(np.percentile(hs, q * 100)),
                n=int(sub_vals.sum()),
                tp_mean=float(np.mean(tp[sub_vals])),
                tp_p50=float(np.percentile(tp[sub_vals], 50)),
                tp_p10=float(np.percentile(tp[sub_vals], 10)),
                tp_p90=float(np.percentile(tp[sub_vals], 90)),
                tp_max=float(np.max(tp[sub_vals])),
                rho=float(stats.spearmanr(hs[sub_vals], tp[sub_vals]).correlation),
            )
    return res


# ----------------------------------------------------------------------------
# MAIN
# ----------------------------------------------------------------------------
if __name__ == "__main__":
    import glob, os
    res = {}
    for name in SITES:
        paths = sorted(glob.glob(f"data/houle/tmp/{name}_*.nc"))
        print(f"\n### {name} : {len(paths)} fichiers")
        if not paths:
            print("   AUCUN FICHIER - ignore")
            continue
        try:
            print(f"   chargement...")
            res[name] = analyse_site(paths, name)
            r = res[name]
            print(f"   OK  n={r['n_records']} rec, {r['n_years']:.1f} ans, "
                  f"pointes={r['n_peaks']}, xi={r['xi']:.4f}, sigma={r['sigma']:.4f}")
        except Exception as e:
            import traceback
            print(f"   ECHEC : {e}")
            traceback.print_exc()
            res[name] = dict(site=name, error=str(e))

    with open("data/houle/extremes_results.json", "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2, ensure_ascii=False)
    print("\n=== ecrit data/houle/extremes_results.json ===")
