//! Analyse métocéanique de séries temporelles de houle :
//! - Rose des houles directionnelle (16 secteurs nautiques de 22,5°) ;
//! - Distribution conditionnelle `Tp | Hs` (quantiles empiriques P10/P50/P90) ;
//! - Méthode **POT (Peaks-Over-Threshold)** avec dégroupage temporel d'indépendance des tempêtes ;
//! - Ajustement de la **Loi de Pareto Généralisée (GPD)** par Moments Pondérés en Probabilité
//!   (PWM, Hosking & Wallis 1987) avec raffinement par Maximum de Vraisemblance (MLE) ;
//! - Niveaux de retour `Hs(TR)` et intervalles de confiance **IC95 par bootstrap déterministe**.
//!
//! # Sources
//! - `[L]` Coles, S. (2001), *An Introduction to Statistical Modeling of Extreme Values*, ch. 4 (POT/GPD).
//! - `[L]` Goda, Y. (2010), *Random Seas and Design of Maritime Structures*, ch. 11–12.
//! - `[L]` Hosking, J.R.M. & Wallis, J.R. (1987), *Parameter and Quantile Estimation for the Generalized Pareto Distribution*, Technometrics 29(3), 339–349.

use crate::erreur::ErreurDomaine;

/// Libellés des 16 secteurs directionnels nautiques (provenance de la houle, 0° = Nord, sens horaire).
pub const SECTEURS_16: [&str; 16] = [
    "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW",
    "NNW",
];

/// Périodes de retour standards (années) calculées en ingénierie portuaire et côtière.
pub const PERIODES_RETOUR_STANDARD: [u32; 9] = [1, 2, 5, 10, 20, 50, 100, 200, 300];

/// Durée moyenne d'une année julienne en secondes (`365,25 × 86 400`).
const SECONDES_PAR_AN: f64 = 365.25 * 86_400.0;

/// Un enregistrement d'une série temporelle offshore (bouée ou réanalyse Copernicus).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EchantillonHouleHoraire {
    /// Horodatage monotone en secondes (époque Unix ou secondes écoulées).
    pub timestamp_s: f64,
    /// Hauteur significative spectrale `Hm0` ou `Hs` (m).
    pub hm0_m: f64,
    /// Période de pic `Tp` (s), si disponible.
    pub tp_s: Option<f64>,
    /// Période énergétique `Tm-1,0` (s), si disponible (`VTM10`).
    pub tm10_s: Option<f64>,
    /// Période moyenne de passage à zéro `Tm0,2` (s), si disponible (`VTM02`).
    pub tm02_s: Option<f64>,
    /// Direction de provenance nautique (degrés `[0, 360)`, 0° = Nord, 90° = Est).
    pub dir_deg: Option<f64>,
}

/// Paramètres de l'analyse POT/GPD et du filtrage directionnel.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ParametresPotGpd {
    /// Quantile de seuil `u` (par défaut `0.975`), ignoré si `seuil_fixe_m` est fourni.
    pub seuil_quantile: f64,
    /// Seuil explicite `u` en mètres (si `Some`, prévaut sur `seuil_quantile`).
    pub seuil_fixe_m: Option<f64>,
    /// Durée minimale de séparation entre deux pics de tempête indépendants (heures, défaut `48.0`).
    pub delai_independance_h: f64,
    /// Borne inférieure du secteur directionnel nautique (degrés `[0, 360)`), optionnelle.
    pub secteur_min_deg: Option<f64>,
    /// Borne supérieure du secteur directionnel nautique (degrés `[0, 360)`), optionnelle.
    /// Si `secteur_min_deg > secteur_max_deg` (ex. `315°..45°`), l'intervalle traverse le Nord `0°`.
    pub secteur_max_deg: Option<f64>,
    /// Nombre de réplications bootstrap déterministes pour l'IC95 (défaut `200`).
    pub n_bootstrap: usize,
}

impl Default for ParametresPotGpd {
    fn default() -> Self {
        Self {
            seuil_quantile: 0.975,
            seuil_fixe_m: None,
            delai_independance_h: 48.0,
            secteur_min_deg: None,
            secteur_max_deg: None,
            n_bootstrap: 200,
        }
    }
}

/// Statistiques d'un secteur de la rose des houles (16 secteurs de 22,5°).
#[derive(Debug, Clone, PartialEq)]
pub struct SecteurRoseHoule {
    pub index: usize,
    pub label: &'static str,
    pub azimut_centre_deg: f64,
    pub count: usize,
    pub frequence_pct: f64,
    pub hm0_moyen_m: f64,
    pub hm0_max_m: f64,
}

/// Distribution conditionnelle empirique de `Tp` dans une tranche de `Hs`.
#[derive(Debug, Clone, PartialEq)]
pub struct TrancheConditionnelleTp {
    pub hs_min_m: f64,
    pub hs_max_m: f64,
    pub count: usize,
    pub hs_moyen_m: f64,
    pub tp_p10_s: Option<f64>,
    pub tp_p50_s: Option<f64>,
    pub tp_p90_s: Option<f64>,
    pub ratio_tm10_tp: Option<f64>,
    pub ratio_tm02_tp: Option<f64>,
}

/// Pic de tempête indépendant extrait par dégroupage POT.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PicTempetePot {
    pub timestamp_s: f64,
    pub hm0_m: f64,
    pub exces_m: f64,
    pub tp_s: Option<f64>,
    pub tm10_s: Option<f64>,
    pub tm02_s: Option<f64>,
    pub dir_deg: Option<f64>,
}

/// Paramètres ajustés d'une Loi de Pareto Généralisée (GPD).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AjustementGpd {
    /// Seuil POT `u` (m).
    pub seuil_u_m: f64,
    /// Paramètre de forme `ξ` (-). `ξ < 0` : queue bornée ; `ξ > 0` : queue lourde.
    pub xi: f64,
    /// Paramètre d'échelle `σ` (m, strictement positif).
    pub sigma: f64,
    /// Nombre de pics indépendants `N_u`.
    pub n_pics: usize,
    /// Taux annuel moyen de dépassement `λ_u = N_u / N_ans` (an⁻¹).
    pub lambda_annuel: f64,
    /// Méthode ayant fourni le meilleur ajustement (`"MLE"` ou `"PWM"`).
    pub methode: &'static str,
    /// Log-vraisemblance finale.
    pub log_vraisemblance: f64,
}

/// Niveau de retour calculé pour une période de retour `T_R` (années).
#[derive(Debug, Clone, PartialEq)]
pub struct NiveauRetourPot {
    pub periode_retour_ans: u32,
    pub hm0_m: f64,
    pub ic95_m: Option<[f64; 2]>,
    pub tp_cond_p10_s: Option<f64>,
    pub tp_cond_p50_s: Option<f64>,
    pub tp_cond_p90_s: Option<f64>,
    pub tm10_estime_s: Option<f64>,
    pub tm02_estime_s: Option<f64>,
}

/// Résultat complet d'une analyse métocéanique sur série temporelle.
#[derive(Debug, Clone, PartialEq)]
pub struct ResultatAnalyseMetocean {
    pub n_total: usize,
    pub n_valides: usize,
    pub n_apres_filtre_secteur: usize,
    pub duree_annees: f64,
    pub hm0_moyen_m: f64,
    pub hm0_max_m: f64,
    pub hm0_max_dir_deg: Option<f64>,
    pub rose_houles: Vec<SecteurRoseHoule>,
    pub tranches_tp: Vec<TrancheConditionnelleTp>,
    pub gpd: AjustementGpd,
    pub bootstrap_converged: bool,
    pub niveaux_retour: Vec<NiveauRetourPot>,
    pub pics: Vec<PicTempetePot>,
}

/// Vérifie si un azimut nautique `dir_deg` appartient au secteur `[min_deg, max_deg]`
/// en gérant correctement la traversée du Nord `360° -> 0°`.
#[must_use]
pub fn dans_secteur_nautique(dir_deg: f64, min_deg: f64, max_deg: f64) -> bool {
    let d = dir_deg.rem_euclid(360.0);
    let lo = min_deg.rem_euclid(360.0);
    let hi = max_deg.rem_euclid(360.0);
    if lo <= hi {
        d >= lo && d <= hi
    } else {
        d >= lo || d <= hi
    }
}

/// Quantile linéaire de type Hyndman-Fan type 7 sur une tranche déjà triée et non vide.
fn quantile_trie(sorted: &[f64], p: f64) -> f64 {
    debug_assert!(!sorted.is_empty());
    let n = sorted.len();
    if n == 1 {
        return sorted[0];
    }
    let idx = p.clamp(0.0, 1.0) * (n - 1) as f64;
    let lo = idx.floor() as usize;
    let hi = (lo + 1).min(n - 1);
    let frac = idx - lo as f64;
    sorted[lo] * (1.0 - frac) + sorted[hi] * frac
}

/// Calcule le niveau de retour GPD `Hs(TR)` pour un taux annuel `lambda_annuel` (`lambda_u * TR > 1`).
#[must_use]
pub fn niveau_retour_gpd(u: f64, xi: f64, sigma: f64, lambda_annuel: f64, tr_ans: f64) -> Option<f64> {
    let m = lambda_annuel * tr_ans;
    if !(m.is_finite() && m > 1.0 && sigma.is_finite() && sigma > 0.0 && xi.is_finite()) {
        return None;
    }
    let val = if xi.abs() <= 1e-6 {
        u + sigma * m.ln()
    } else {
        u + (sigma / xi) * (m.powf(xi) - 1.0)
    };
    if val.is_finite() && val >= u {
        Some(val)
    } else {
        None
    }
}

/// Log-vraisemblance de la GPD sur les excès `y_i > 0`. Retourne `None` hors support.
fn log_vraisemblance_gpd(exces: &[f64], xi: f64, sigma: f64) -> Option<f64> {
    if !(sigma.is_finite() && sigma > 1e-9 && xi.is_finite()) {
        return None;
    }
    let n = exces.len() as f64;
    if xi.abs() <= 1e-7 {
        let sum_y: f64 = exces.iter().sum();
        let ll = -n * sigma.ln() - sum_y / sigma;
        return ll.is_finite().then_some(ll);
    }
    let mut sum_ln = 0.0;
    for &y in exces {
        let term = 1.0 + xi * y / sigma;
        if !(term.is_finite() && term > 1e-12) {
            return None;
        }
        sum_ln += term.ln();
    }
    let ll = -n * sigma.ln() - (1.0 + 1.0 / xi) * sum_ln;
    ll.is_finite().then_some(ll)
}

/// Ajustement GPD pur sur excès `y_i > 0` par PWM (Hosking & Wallis 1987) + raffinement MLE Nelder-Mead borné.
fn estimer_gpd_pwm_mle(exces: &[f64]) -> Option<(f64, f64, &'static str, f64)> {
    let n = exces.len();
    if n < 5 {
        return None;
    }
    let mut sorted = exces.to_vec();
    sorted.sort_by(f64::total_cmp);
    let y_max = *sorted.last()?;
    if !(y_max.is_finite() && y_max > 0.0) {
        return None;
    }

    // Estimateur PWM (Hosking & Wallis 1987) :
    // a0 = mean(y), a1 = (1/n) * sum_{i=0}^{n-1} ((n - 1 - i) / (n - 1)) * y_(i)
    let a0 = sorted.iter().sum::<f64>() / n as f64;
    if !(a0.is_finite() && a0 > 0.0) {
        return None;
    }
    let denom_idx = (n - 1) as f64;
    let a1 = sorted
        .iter()
        .enumerate()
        .map(|(i, &y)| ((n - 1 - i) as f64 / denom_idx) * y)
        .sum::<f64>()
        / n as f64;
    let diff = a0 - 2.0 * a1;

    let (mut xi_pwm, mut sigma_pwm) = if diff.abs() > 1e-12 {
        let xi = (2.0 - a0 / diff).clamp(-0.49, 0.45);
        let sigma = (2.0 * a0 * a1 / diff).max(1e-4);
        (xi, sigma)
    } else {
        (0.0, a0.max(1e-4))
    };

    // Garantir la condition de support 1 + xi * y_max / sigma > 0
    if xi_pwm < 0.0 {
        let min_sigma = -xi_pwm * y_max * 1.02;
        if sigma_pwm < min_sigma {
            sigma_pwm = min_sigma;
        }
    }
    if !(sigma_pwm.is_finite() && sigma_pwm > 1e-6) {
        xi_pwm = 0.0;
        sigma_pwm = a0.max(1e-4);
    }
    let ll_pwm = log_vraisemblance_gpd(exces, xi_pwm, sigma_pwm)?;

    // Raffinement MLE par Nelder-Mead 2D sur (xi, ln(sigma)) dans xi ∈ [-0.49, 0.45]
    let obj = |p: [f64; 2]| -> f64 {
        let xi = p[0];
        let sigma = p[1].exp();
        if !(-0.49..=0.45).contains(&xi) {
            return f64::INFINITY;
        }
        match log_vraisemblance_gpd(exces, xi, sigma) {
            Some(ll) => -ll,
            None => f64::INFINITY,
        }
    };

    let p0 = [xi_pwm, sigma_pwm.ln()];
    let mut simplex = [
        p0,
        [(xi_pwm + 0.05).clamp(-0.48, 0.44), sigma_pwm.ln()],
        [xi_pwm, (sigma_pwm * 1.12).ln()],
    ];
    let mut vals = [obj(simplex[0]), obj(simplex[1]), obj(simplex[2])];

    for _ in 0..160 {
        // Trier les 3 sommets par valeur croissante
        for a in 0..3 {
            for b in (a + 1)..3 {
                if vals[b] < vals[a] {
                    vals.swap(a, b);
                    simplex.swap(a, b);
                }
            }
        }
        if (vals[2] - vals[0]).abs() < 1e-10 {
            break;
        }
        let c = [
            0.5 * (simplex[0][0] + simplex[1][0]),
            0.5 * (simplex[0][1] + simplex[1][1]),
        ];
        let xr = [2.0 * c[0] - simplex[2][0], 2.0 * c[1] - simplex[2][1]];
        let fr = obj(xr);
        if fr < vals[0] {
            let xe = [3.0 * c[0] - 2.0 * simplex[2][0], 3.0 * c[1] - 2.0 * simplex[2][1]];
            let fe = obj(xe);
            if fe < fr {
                simplex[2] = xe;
                vals[2] = fe;
            } else {
                simplex[2] = xr;
                vals[2] = fr;
            }
        } else if fr < vals[1] {
            simplex[2] = xr;
            vals[2] = fr;
        } else {
            let xc = if fr < vals[2] {
                [0.5 * (c[0] + xr[0]), 0.5 * (c[1] + xr[1])]
            } else {
                [0.5 * (c[0] + simplex[2][0]), 0.5 * (c[1] + simplex[2][1])]
            };
            let fc = obj(xc);
            if fc < vals[2] {
                simplex[2] = xc;
                vals[2] = fc;
            } else {
                for k in 1..3 {
                    simplex[k] = [
                        0.5 * (simplex[0][0] + simplex[k][0]),
                        0.5 * (simplex[0][1] + simplex[k][1]),
                    ];
                    vals[k] = obj(simplex[k]);
                }
            }
        }
    }

    let best_xi = simplex[0][0];
    let best_sigma = simplex[0][1].exp();
    let best_ll = -vals[0];
    if best_ll.is_finite() && best_ll >= ll_pwm - 1e-9 && best_sigma > 1e-6 {
        Some((best_xi, best_sigma, "MLE", best_ll))
    } else {
        Some((xi_pwm, sigma_pwm, "PWM", ll_pwm))
    }
}

/// Extrait les pics de tempête indépendants au-dessus du seuil `seuil_u_m`
/// avec fenêtre d'indépendance minimale `delai_independance_s`.
pub fn extraire_pics_pot(
    echantillons: &[EchantillonHouleHoraire],
    seuil_u_m: f64,
    delai_independance_s: f64,
) -> Vec<PicTempetePot> {
    let mut tries: Vec<&EchantillonHouleHoraire> = echantillons
        .iter()
        .filter(|e| e.timestamp_s.is_finite() && e.hm0_m.is_finite() && e.hm0_m > seuil_u_m)
        .collect();
    tries.sort_by(|a, b| a.timestamp_s.total_cmp(&b.timestamp_s));

    let mut pics: Vec<PicTempetePot> = Vec::new();
    let mut cluster_peak: Option<&EchantillonHouleHoraire> = None;
    let mut last_exceed_t: f64 = f64::NEG_INFINITY;

    for e in tries {
        if let Some(curr) = cluster_peak {
            if e.timestamp_s - last_exceed_t <= delai_independance_s {
                if e.hm0_m > curr.hm0_m {
                    cluster_peak = Some(e);
                }
                last_exceed_t = e.timestamp_s;
            } else {
                pics.push(PicTempetePot {
                    timestamp_s: curr.timestamp_s,
                    hm0_m: curr.hm0_m,
                    exces_m: curr.hm0_m - seuil_u_m,
                    tp_s: curr.tp_s,
                    tm10_s: curr.tm10_s,
                    tm02_s: curr.tm02_s,
                    dir_deg: curr.dir_deg,
                });
                cluster_peak = Some(e);
                last_exceed_t = e.timestamp_s;
            }
        } else {
            cluster_peak = Some(e);
            last_exceed_t = e.timestamp_s;
        }
    }

    if let Some(curr) = cluster_peak {
        pics.push(PicTempetePot {
            timestamp_s: curr.timestamp_s,
            hm0_m: curr.hm0_m,
            exces_m: curr.hm0_m - seuil_u_m,
            tp_s: curr.tp_s,
            tm10_s: curr.tm10_s,
            tm02_s: curr.tm02_s,
            dir_deg: curr.dir_deg,
        });
    }

    pics
}

/// PRNG Xorshift64 déterministe pour un bootstrap 100 % reproductible.
struct Xorshift64(u64);

impl Xorshift64 {
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }

    fn next_usize(&mut self, bound: usize) -> usize {
        (self.next_u64() as usize) % bound
    }
}

/// Ajuste une GPD sur des pics indépendants et calcule les niveaux de retour standards.
pub fn ajuster_gpd_pot(
    pics: &[PicTempetePot],
    seuil_u_m: f64,
    duree_annees: f64,
    n_bootstrap: usize,
) -> Result<(AjustementGpd, bool, Vec<NiveauRetourPot>), ErreurDomaine> {
    const MODELE: &str = "extremes.pot_gpd";
    if !(duree_annees.is_finite() && duree_annees > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "duree_annees",
            duree_annees,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La durée couverte par la série doit être strictement positive.",
        ));
    }
    if pics.len() < 5 {
        return Err(ErreurDomaine::new(
            MODELE,
            "n_pics",
            pics.len() as f64,
            (5.0, f64::INFINITY),
            "Au moins 5 pics de tempête indépendants au-dessus du seuil sont nécessaires pour ajuster une GPD.",
        ));
    }

    let exces: Vec<f64> = pics.iter().map(|p| p.exces_m).filter(|y| *y > 0.0 && y.is_finite()).collect();
    if exces.len() < 5 {
        return Err(ErreurDomaine::new(
            MODELE,
            "exces_valides",
            exces.len() as f64,
            (5.0, f64::INFINITY),
            "Excès POT valides insuffisants (< 5).",
        ));
    }

    let (xi, sigma, methode, log_vraisemblance) = estimer_gpd_pwm_mle(&exces).ok_or_else(|| {
        ErreurDomaine::new(
            MODELE,
            "ajustement_gpd",
            0.0,
            (0.0, 1.0),
            "Échec de convergence PWM/MLE sur les excès POT.",
        )
    })?;

    let lambda_annuel = exces.len() as f64 / duree_annees;
    let gpd = AjustementGpd {
        seuil_u_m,
        xi,
        sigma,
        n_pics: exces.len(),
        lambda_annuel,
        methode,
        log_vraisemblance,
    };

    // Bootstrap déterministe pour IC95
    let mut boot_samples: Vec<Vec<f64>> = vec![Vec::new(); PERIODES_RETOUR_STANDARD.len()];
    let n_boot_eff = n_bootstrap.min(500);
    let mut rng = Xorshift64(0x4C45_4D5F_3230_3236);
    let mut sample_buf = vec![0.0; exces.len()];
    let mut n_boot_ok = 0usize;

    for _ in 0..n_boot_eff {
        for slot in &mut sample_buf {
            *slot = exces[rng.next_usize(exces.len())];
        }
        if let Some((b_xi, b_sigma, _, _)) = estimer_gpd_pwm_mle(&sample_buf) {
            n_boot_ok += 1;
            for (idx, &tr) in PERIODES_RETOUR_STANDARD.iter().enumerate() {
                if let Some(rl) = niveau_retour_gpd(seuil_u_m, b_xi, b_sigma, lambda_annuel, tr as f64) {
                    boot_samples[idx].push(rl);
                }
            }
        }
    }
    let bootstrap_converged = n_boot_eff > 0 && n_boot_ok * 10 >= n_boot_eff * 8;

    // Distribution empirique conditionnelle de Tp, Tm10/Tp, Tm02/Tp sur les pics extrêmes
    let mut tps_pics: Vec<f64> = pics.iter().filter_map(|p| p.tp_s).filter(|v| v.is_finite() && *v > 0.0).collect();
    tps_pics.sort_by(f64::total_cmp);
    let tp_p10 = (!tps_pics.is_empty()).then(|| quantile_trie(&tps_pics, 0.10));
    let tp_p50 = (!tps_pics.is_empty()).then(|| quantile_trie(&tps_pics, 0.50));
    let tp_p90 = (!tps_pics.is_empty()).then(|| quantile_trie(&tps_pics, 0.90));

    let ratios_tm10: Vec<f64> = pics
        .iter()
        .filter_map(|p| match (p.tm10_s, p.tp_s) {
            (Some(tm10), Some(tp)) if tm10.is_finite() && tp.is_finite() && tm10 > 0.0 && tp > 0.0 => {
                Some(tm10 / tp)
            }
            _ => None,
        })
        .collect();
    let ratio_tm10 = (!ratios_tm10.is_empty())
        .then(|| ratios_tm10.iter().sum::<f64>() / ratios_tm10.len() as f64);

    let ratios_tm02: Vec<f64> = pics
        .iter()
        .filter_map(|p| match (p.tm02_s, p.tp_s) {
            (Some(tm02), Some(tp)) if tm02.is_finite() && tp.is_finite() && tm02 > 0.0 && tp > 0.0 => {
                Some(tm02 / tp)
            }
            _ => None,
        })
        .collect();
    let ratio_tm02 = (!ratios_tm02.is_empty())
        .then(|| ratios_tm02.iter().sum::<f64>() / ratios_tm02.len() as f64);

    let mut niveaux_retour = Vec::new();
    for (idx, &tr) in PERIODES_RETOUR_STANDARD.iter().enumerate() {
        let Some(hm0_m) = niveau_retour_gpd(seuil_u_m, xi, sigma, lambda_annuel, tr as f64) else {
            continue;
        };
        let ic95_m = if boot_samples[idx].len() >= 20 {
            let b = &mut boot_samples[idx];
            b.sort_by(f64::total_cmp);
            Some([quantile_trie(b, 0.025), quantile_trie(b, 0.975)])
        } else {
            None
        };
        let tm10_estime_s = tp_p50.map(|tp| tp * ratio_tm10.unwrap_or(1.0 / 1.10));
        let tm02_estime_s = tp_p50.map(|tp| tp * ratio_tm02.unwrap_or(1.0 / 1.28));
        niveaux_retour.push(NiveauRetourPot {
            periode_retour_ans: tr,
            hm0_m,
            ic95_m,
            tp_cond_p10_s: tp_p10,
            tp_cond_p50_s: tp_p50,
            tp_cond_p90_s: tp_p90,
            tm10_estime_s,
            tm02_estime_s,
        });
    }

    Ok((gpd, bootstrap_converged, niveaux_retour))
}

/// Analyse complète d'une série temporelle offshore : rose directionnelle, table `Tp | Hs` et POT/GPD.
pub fn analyser_serie_metocean(
    echantillons: &[EchantillonHouleHoraire],
    params: &ParametresPotGpd,
) -> Result<ResultatAnalyseMetocean, ErreurDomaine> {
    const MODELE: &str = "extremes.analyser_serie";
    if !(params.seuil_quantile.is_finite() && (0.5..0.9999).contains(&params.seuil_quantile)) {
        return Err(ErreurDomaine::new(
            MODELE,
            "seuil_quantile",
            params.seuil_quantile,
            (0.5, 0.9999),
            "Le quantile de seuil POT doit appartenir à [0,50 ; 0,9999).",
        ));
    }
    if !(params.delai_independance_h.is_finite() && params.delai_independance_h >= 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "delai_independance_h",
            params.delai_independance_h,
            (0.0, f64::INFINITY),
            "Le délai d'indépendance entre tempêtes doit être >= 0 h.",
        ));
    }

    let valides: Vec<EchantillonHouleHoraire> = echantillons
        .iter()
        .copied()
        .filter(|e| e.timestamp_s.is_finite() && e.hm0_m.is_finite() && e.hm0_m >= 0.0)
        .collect();
    if valides.len() < 10 {
        return Err(ErreurDomaine::new(
            MODELE,
            "n_valides",
            valides.len() as f64,
            (10.0, f64::INFINITY),
            "La série temporelle doit contenir au moins 10 enregistrements valides.",
        ));
    }

    // Rose des houles (sur l'ensemble des enregistrements directionnels valides)
    let mut sector_counts = [0usize; 16];
    let mut sector_sums = [0.0f64; 16];
    let mut sector_maxs = [0.0f64; 16];
    let mut n_dir_total = 0usize;
    for e in &valides {
        if let Some(dir) = e.dir_deg
            && dir.is_finite()
        {
            let d = dir.rem_euclid(360.0);
            let idx = (((d + 11.25) / 22.5).floor() as usize) % 16;
            sector_counts[idx] += 1;
            sector_sums[idx] += e.hm0_m;
            if e.hm0_m > sector_maxs[idx] {
                sector_maxs[idx] = e.hm0_m;
            }
            n_dir_total += 1;
        }
    }
    let rose_houles: Vec<SecteurRoseHoule> = (0..16)
        .map(|i| {
            let count = sector_counts[i];
            SecteurRoseHoule {
                index: i,
                label: SECTEURS_16[i],
                azimut_centre_deg: i as f64 * 22.5,
                count,
                frequence_pct: if n_dir_total > 0 {
                    100.0 * count as f64 / n_dir_total as f64
                } else {
                    0.0
                },
                hm0_moyen_m: if count > 0 {
                    sector_sums[i] / count as f64
                } else {
                    0.0
                },
                hm0_max_m: sector_maxs[i],
            }
        })
        .collect();

    // Filtrage sectoriel optionnel
    let filtres: Vec<EchantillonHouleHoraire> = match (params.secteur_min_deg, params.secteur_max_deg) {
        (Some(lo), Some(hi)) if lo.is_finite() && hi.is_finite() => valides
            .iter()
            .copied()
            .filter(|e| e.dir_deg.is_some_and(|d| d.is_finite() && dans_secteur_nautique(d, lo, hi)))
            .collect(),
        _ => valides.clone(),
    };
    if filtres.len() < 10 {
        return Err(ErreurDomaine::new(
            MODELE,
            "n_apres_filtre_secteur",
            filtres.len() as f64,
            (10.0, f64::INFINITY),
            "Trop peu d'enregistrements dans le secteur directionnel choisi (< 10).",
        ));
    }

    // Durée effective en années calculée sur l'étendue temporelle globale de la série valide
    let mut t_min = f64::INFINITY;
    let mut t_max = f64::NEG_INFINITY;
    for e in &valides {
        if e.timestamp_s < t_min {
            t_min = e.timestamp_s;
        }
        if e.timestamp_s > t_max {
            t_max = e.timestamp_s;
        }
    }
    let duree_s = (t_max - t_min).max(3600.0);
    let duree_annees = duree_s / SECONDES_PAR_AN;

    // Statistiques de base sur les données retenues
    let mut hm0_sum = 0.0;
    let mut hm0_max = -1.0;
    let mut hm0_max_dir = None;
    let mut hm0_sorted: Vec<f64> = Vec::with_capacity(filtres.len());
    for e in &filtres {
        hm0_sum += e.hm0_m;
        if e.hm0_m > hm0_max {
            hm0_max = e.hm0_m;
            hm0_max_dir = e.dir_deg;
        }
        hm0_sorted.push(e.hm0_m);
    }
    hm0_sorted.sort_by(f64::total_cmp);
    let hm0_moyen_m = hm0_sum / filtres.len() as f64;

    // Table conditionnelle Tp | Hs par tranches de 1,0 m
    let n_bins = (hm0_max.ceil() as usize).clamp(1, 30);
    let mut tranches_tp = Vec::new();
    for bin in 0..n_bins {
        let lo = bin as f64;
        let hi = (bin + 1) as f64;
        let mut hs_vals = Vec::new();
        let mut tp_vals = Vec::new();
        let mut r_tm10 = Vec::new();
        let mut r_tm02 = Vec::new();
        for e in &filtres {
            let in_bin = if bin + 1 == n_bins {
                e.hm0_m >= lo && e.hm0_m <= hi + 1e-9
            } else {
                e.hm0_m >= lo && e.hm0_m < hi
            };
            if in_bin {
                hs_vals.push(e.hm0_m);
                if let Some(tp) = e.tp_s
                    && tp.is_finite()
                    && tp > 0.0
                {
                    tp_vals.push(tp);
                    if let Some(tm10) = e.tm10_s
                        && tm10.is_finite()
                        && tm10 > 0.0
                    {
                        r_tm10.push(tm10 / tp);
                    }
                    if let Some(tm02) = e.tm02_s
                        && tm02.is_finite()
                        && tm02 > 0.0
                    {
                        r_tm02.push(tm02 / tp);
                    }
                }
            }
        }
        if !hs_vals.is_empty() {
            tp_vals.sort_by(f64::total_cmp);
            tranches_tp.push(TrancheConditionnelleTp {
                hs_min_m: lo,
                hs_max_m: hi,
                count: hs_vals.len(),
                hs_moyen_m: hs_vals.iter().sum::<f64>() / hs_vals.len() as f64,
                tp_p10_s: (!tp_vals.is_empty()).then(|| quantile_trie(&tp_vals, 0.10)),
                tp_p50_s: (!tp_vals.is_empty()).then(|| quantile_trie(&tp_vals, 0.50)),
                tp_p90_s: (!tp_vals.is_empty()).then(|| quantile_trie(&tp_vals, 0.90)),
                ratio_tm10_tp: (!r_tm10.is_empty())
                    .then(|| r_tm10.iter().sum::<f64>() / r_tm10.len() as f64),
                ratio_tm02_tp: (!r_tm02.is_empty())
                    .then(|| r_tm02.iter().sum::<f64>() / r_tm02.len() as f64),
            });
        }
    }

    // Seuil POT et extraction de pics indépendants
    let mut seuil_u_m = match params.seuil_fixe_m {
        Some(u) if u.is_finite() && u >= 0.0 => u,
        _ => quantile_trie(&hm0_sorted, params.seuil_quantile),
    };
    let delai_s = params.delai_independance_h * 3600.0;
    let mut pics = extraire_pics_pot(&filtres, seuil_u_m, delai_s);

    // Si la série est courte (ex. 1 mois) et qu'un seuil quantile 0,975 donne < 5 pics dégroupés,
    // abaisser automatiquement uniquement si seuil_fixe_m n'était pas imposé.
    if pics.len() < 5 && params.seuil_fixe_m.is_none() {
        for q_fallback in [0.95, 0.90, 0.80, 0.70, 0.50] {
            let u_try = quantile_trie(&hm0_sorted, q_fallback);
            let p_try = extraire_pics_pot(&filtres, u_try, delai_s);
            if p_try.len() >= 5 {
                seuil_u_m = u_try;
                pics = p_try;
                break;
            }
        }
    }

    let (gpd, bootstrap_converged, niveaux_retour) =
        ajuster_gpd_pot(&pics, seuil_u_m, duree_annees, params.n_bootstrap)?;

    Ok(ResultatAnalyseMetocean {
        n_total: echantillons.len(),
        n_valides: valides.len(),
        n_apres_filtre_secteur: filtres.len(),
        duree_annees,
        hm0_moyen_m,
        hm0_max_m: hm0_max,
        hm0_max_dir_deg: hm0_max_dir,
        rose_houles,
        tranches_tp,
        gpd,
        bootstrap_converged,
        niveaux_retour,
        pics,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn secteur_nautique_gere_traversee_nord() {
        assert!(dans_secteur_nautique(350.0, 315.0, 45.0));
        assert!(dans_secteur_nautique(15.0, 315.0, 45.0));
        assert!(!dans_secteur_nautique(180.0, 315.0, 45.0));
        assert!(dans_secteur_nautique(90.0, 45.0, 135.0));
    }

    #[test]
    fn declustering_separe_tempetes_a_48h() {
        let mut e = Vec::new();
        // Tempête 1 : 6 heures consécutives au-dessus du seuil 2.0 m (sommet 4.2 m)
        for h in 0..6 {
            e.push(EchantillonHouleHoraire {
                timestamp_s: (h as f64) * 3600.0,
                hm0_m: if h == 3 { 4.2 } else { 2.8 },
                tp_s: Some(10.0),
                tm10_s: None,
                tm02_s: None,
                dir_deg: Some(340.0),
            });
        }
        // Tempête 2 : 72 h plus tard (sommet 5.1 m)
        for h in 78..84 {
            e.push(EchantillonHouleHoraire {
                timestamp_s: (h as f64) * 3600.0,
                hm0_m: if h == 80 { 5.1 } else { 3.0 },
                tp_s: Some(11.5),
                tm10_s: None,
                tm02_s: None,
                dir_deg: Some(345.0),
            });
        }
        let pics = extraire_pics_pot(&e, 2.0, 48.0 * 3600.0);
        assert_eq!(pics.len(), 2, "deux tempêtes indépendantes attendues");
        assert!((pics[0].hm0_m - 4.2).abs() < 1e-12);
        assert!((pics[1].hm0_m - 5.1).abs() < 1e-12);
    }

    #[test]
    fn pot_gpd_retrouve_loi_exponentielle_et_monotonie_retours() {
        // Échantillon synthétique exact de 200 excès exponentiels (xi = 0, sigma = 0.85 m) sur 20 ans
        let u = 2.0;
        let sigma_vrai = 0.85;
        let n = 200usize;
        let mut pics = Vec::with_capacity(n);
        for i in 0..n {
            let p = (i as f64 + 0.5) / n as f64;
            let y = -sigma_vrai * (1.0 - p).ln();
            pics.push(PicTempetePot {
                timestamp_s: (i as f64) * 36.0 * 86_400.0,
                hm0_m: u + y,
                exces_m: y,
                tp_s: Some(9.0 + 0.8 * y),
                tm10_s: Some((9.0 + 0.8 * y) / 1.10),
                tm02_s: Some((9.0 + 0.8 * y) / 1.28),
                dir_deg: Some(340.0),
            });
        }
        let (gpd, converged, rls) = ajuster_gpd_pot(&pics, u, 20.0, 120).unwrap();
        assert!(converged, "bootstrap doit converger");
        assert!(gpd.xi.abs() < 0.08, "xi estimé trop loin de 0 : {}", gpd.xi);
        assert!(
            (gpd.sigma - sigma_vrai).abs() < 0.08,
            "sigma estimé trop loin de {sigma_vrai} : {}",
            gpd.sigma
        );
        // Niveau de retour 100 ans analytique : 2.0 + 0.85 * ln(10 * 100) = 7.8716 m
        let rl100 = rls.iter().find(|r| r.periode_retour_ans == 100).unwrap();
        let theo = u + sigma_vrai * (10.0_f64 * 100.0).ln();
        assert!(
            (rl100.hm0_m - theo).abs() / theo < 0.06,
            "Hs100={} vs theo={}",
            rl100.hm0_m,
            theo
        );
        // Monotonie stricte des niveaux de retour
        for w in rls.windows(2) {
            assert!(w[1].hm0_m > w[0].hm0_m);
        }
    }
}
