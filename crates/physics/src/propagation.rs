//! Transfert large $\to$ pied d'ouvrage (*Offshore-to-Toe*) : réfraction de Snell,
//! shoaling linéaire & non-linéaire de Shuto (1974), déferlement en zone de surf (`Goda 2000/2010`,
//! `Battjes–Janssen 1978`), et distribution composite de `Battjes & Groenendijk (2000)`.
//!
//! Permet d'alimenter `eurotop` et `stabilite` avec $(H_{m0,\text{toe}}, H_{1/3,\text{toe}},
//! H_{2\%,\text{toe}}, T_{m-1,0,\text{toe}})$ au pied de l'ouvrage plutôt que la houle brute du large.

use crate::G;
use crate::erreur::{ErreurDomaine, Provenance};
use crate::houle::{celerite_groupe, celerite_phase, longueur_onde, resoudre_k};
use std::f64::consts::PI;

/// Résultat d'une transformation de réfraction de Snell sur isobathes rectilignes parallèles.
///
/// Provenance : `[L: CEM II-3 Eqs II-3-9, II-3-14 pp.II-3-13..14 ; CIRIA C683 Eqs 4.94–4.96]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RefractionSnell {
    /// Angle incident au pied cible $\beta_{\text{toe}}$ [deg] (même signe que $\beta_{\text{départ}}$).
    pub beta_cible_deg: f64,
    /// Coefficient de réfraction $K_r = \sqrt{\cos\beta_0 / \cos\beta_{\text{toe}}}$ [-].
    pub k_r: f64,
    /// Célérité de phase au départ [m/s].
    pub c_depart: f64,
    /// Célérité de phase à la profondeur cible [m/s].
    pub c_cible: f64,
}

/// Variante historique du critère de déferlement de Goda.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VarianteGodaDeferlement {
    /// Goda (2010) CEJ Eq (6) (`c_s = 11`, recommandé Wave 2).
    Goda2010Cej,
    /// Goda (2000) Eq (3.22) (`c_s = 15`).
    Goda2000,
}

/// Résultat du shoaling non-linéaire de Shuto (1974) / Goda Eqs (3.17)–(3.21).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatShuto {
    /// Coefficient de shoaling retenu $K_s$ [-].
    pub k_s: f64,
    /// Coefficient de shoaling linéaire $K_{s,\text{lin}}(0 \to h)$ [-].
    pub k_s_lin: f64,
    /// Profondeur de transition $h_{30}$ [m] (vers la loi puissance $h^{-2/7}$).
    pub h_30: f64,
    /// Profondeur de transition $h_{50}$ [m] (vers la racine cubique non-linéaire).
    pub h_50: f64,
    /// Branche de Shuto activée (`0` = linéaire, `1` = puissance 2/7, `2` = cubique).
    pub branche: u8,
}

/// Paramètres de zone de surf calculés selon Goda Eqs (3.25)–(3.26) et Table 3.6.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatGodaSurf {
    /// Hauteur significative locale $H_{1/3}$ [m].
    pub h_1_3: f64,
    /// Hauteur maximale locale $H_{\max}$ [m].
    pub h_max: f64,
    /// Coefficient de shoaling de Shuto utilisé [-].
    pub k_s: f64,
    pub beta_0: f64,
    pub beta_1: f64,
    pub beta_max: f64,
    pub beta_0_etoile: f64,
    pub beta_1_etoile: f64,
    pub beta_max_etoile: f64,
}

/// Statistiques de la distribution composite Weibull–Rayleigh (CWD) de Battjes & Groenendijk (2000).
///
/// Provenance : `[L: CIRIA C683 Box 4.4 Eqs 4.57–4.60 & Table 4.10 pp.359..361]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StatsBattjesGroenendijk {
    /// Hauteur de transition $H_{\text{tr}} = (0.35 + 5.8\tan\alpha) h$ [m] (`Eq 4.58`).
    pub h_tr: f64,
    /// Hauteur quadratique moyenne $H_{\text{rms}}$ [m] (`Eq 4.59`).
    pub h_rms: f64,
    /// Rapport adimensionnel $H_{\text{tr}} / H_{\text{rms}}$ [-].
    pub ratio_htr_hrms: f64,
    /// Paramètre d'échelle Rayleigh $H_1$ pour $H < H_{\text{tr}}$ [m].
    pub h_1: f64,
    /// Paramètre d'échelle Weibull ($k=3.6$) $H_2$ pour $H \ge H_{\text{tr}}$ [m].
    pub h_2: f64,
    /// Hauteur significative statistique $H_{1/3}$ [m].
    pub h_1_3: f64,
    /// Moyenne du dixième supérieur $H_{1/10}$ [m].
    pub h_1_10: f64,
    /// Quantile à 2% de dépassement $H_{2\%}$ [m] (entrée Van Gent / EurOtop).
    pub h_2_pct: f64,
}

/// Résultat complet du transfert large $\to$ pied d'ouvrage.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct TransfertPiedOuvrage {
    /// Longueur d'onde en eau profonde $L_0 = g T_p^2 / (2\pi)$ [m].
    pub l_0: f64,
    /// Longueur d'onde au pied $L_{\text{toe}}$ [m].
    pub l_toe: f64,
    /// Angle réfracté au pied $\beta_{\text{toe}}$ [deg].
    pub beta_toe_deg: f64,
    /// Coefficient de réfraction $K_r$ [-].
    pub k_r: f64,
    /// Coefficient de shoaling linéaire au point de départ $K_{s,\text{lin}}(0 \to d_{\text{large}})$ [-].
    pub k_s_lin_large: f64,
    /// Coefficient de shoaling linéaire au pied $K_{s,\text{lin}}(0 \to d_{\text{toe}})$ [-].
    pub k_s_lin_toe: f64,
    /// Coefficient de shoaling de Shuto au pied $K_{s,\text{Shuto}}$ [-].
    pub k_s_shuto: f64,
    /// Hauteur au large ramenée en eau profonde sans réfraction $H_0$ [m].
    pub h_0: f64,
    /// Hauteur équivalente en eau profonde réfractée/diffractée $H_0' = K_d K_r H_0$ [m].
    pub h_0_prime: f64,
    /// Hauteur significative déferlée au pied (Goda `Eq 3.25`) [m].
    pub h_1_3_toe: f64,
    /// Hauteur maximale au pied (Goda `Eq 3.26`) [m].
    pub h_max_toe: f64,
    /// Hauteur limite de déferlement régulier Goda (2010 CEJ, $c_s = 11$) [m].
    pub h_b_goda_2010: f64,
    /// Période énergétique spectrale $T_{m-1,0} \approx T_p / 1.1$ [s] (JONSWAP large).
    pub t_m_minus_1_0: f64,
    /// Fraction de vagues déferlantes de Battjes–Janssen $Q_b \in [0, 1]$ [-].
    pub q_b: f64,
    /// Statistiques Battjes–Groenendijk au pied d'ouvrage.
    pub cwd: StatsBattjesGroenendijk,
}

fn check_pos(mod_nom: &'static str, nom: &'static str, v: f64) -> Result<f64, ErreurDomaine> {
    if !v.is_finite() || v <= 0.0 {
        return Err(ErreurDomaine::new(
            mod_nom,
            nom,
            v,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La grandeur doit être strictement positive et finie.",
        ));
    }
    Ok(v)
}

/// Loi de réfraction de Snell entre une profondeur de départ $d_0$ et une profondeur cible $d_{\text{toe}}$.
///
/// Rejette $|\beta_0| \ge 90^\circ$ et les cas de capture critique ($C_{\text{toe}}/C_0 \sin|\beta_0| \ge 1$).
/// Symétrique par construction : `k_r(-beta) == k_r(beta)`.
///
/// Provenance : `[L: CEM II-3 Eqs II-3-9, II-3-14 ; CIRIA C683 Eqs 4.94–4.96]`.
pub fn snell_refraction(
    periode: f64,
    d_depart: f64,
    d_cible: f64,
    beta_depart_deg: f64,
) -> Result<RefractionSnell, ErreurDomaine> {
    check_pos("SnellRefraction", "periode T (s)", periode)?;
    check_pos("SnellRefraction", "profondeur depart d0 (m)", d_depart)?;
    check_pos("SnellRefraction", "profondeur cible d_toe (m)", d_cible)?;
    if !beta_depart_deg.is_finite() || beta_depart_deg.abs() >= 90.0 {
        return Err(ErreurDomaine::new(
            "SnellRefraction",
            "angle d'incidence beta_0 (deg)",
            beta_depart_deg,
            (-89.9999, 89.9999),
            "L'incidence sur isobathes parallèles exige |beta_0| < 90°.",
        ));
    }

    let k_dep = resoudre_k(periode, d_depart)?;
    let k_cib = resoudre_k(periode, d_cible)?;
    let c_depart = celerite_phase(k_dep, periode);
    let c_cible = celerite_phase(k_cib, periode);
    let beta0_rad = beta_depart_deg.to_radians();
    let sin_cible = (c_cible / c_depart) * beta0_rad.sin();
    if sin_cible.abs() >= 1.0 {
        return Err(ErreurDomaine::new(
            "SnellRefraction",
            "sin(beta_cible)",
            sin_cible,
            (-0.999999, 0.999999),
            "Réfraction impossible vers un fond plus profond au-delà de l'angle critique.",
        ));
    }
    let beta_cible_rad = sin_cible.asin();
    let k_r = (beta0_rad.cos() / beta_cible_rad.cos()).sqrt();

    Ok(RefractionSnell {
        beta_cible_deg: beta_cible_rad.to_degrees(),
        k_r,
        c_depart,
        c_cible,
    })
}

/// Coefficient de réfraction spectral effectif `CIRIA Eq (4.97)` : $K_{r,\text{eff}} = \sqrt{\sum w_j K_{r,j}^2}$.
///
/// Provenance : `[L: CIRIA C683 Eq 4.97 p.375 ; Goda 2000 §3.1.4 p.55]`.
pub fn k_r_effectif_spectral(poids_energie: &[f64], k_r_composantes: &[f64]) -> Result<f64, ErreurDomaine> {
    if poids_energie.is_empty() || poids_energie.len() != k_r_composantes.len() {
        return Err(ErreurDomaine::new(
            "KrEffectifSpectral",
            "longueur des vecteurs",
            poids_energie.len() as f64,
            (1.0, f64::INFINITY),
            "Les tableaux d'énergie et de Kr doivent être non vides et de même taille.",
        ));
    }
    let mut sum_w = 0.0;
    let mut sum_wk2 = 0.0;
    for (&w, &kr) in poids_energie.iter().zip(k_r_composantes.iter()) {
        if !w.is_finite() || w < 0.0 || !kr.is_finite() || kr < 0.0 {
            return Err(ErreurDomaine::new(
                "KrEffectifSpectral",
                "poids / Kr",
                w.min(kr),
                (0.0, f64::INFINITY),
                "Les poids d'énergie et coefficients Kr doivent être >= 0 et finis.",
            ));
        }
        sum_w += w;
        sum_wk2 += w * kr * kr;
    }
    if sum_w <= 0.0 {
        return Err(ErreurDomaine::new(
            "KrEffectifSpectral",
            "somme des poids",
            sum_w,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La somme des poids spectraux doit être > 0.",
        ));
    }
    Ok((sum_wk2 / sum_w).sqrt())
}

/// Coefficient de shoaling linéaire depuis l'eau profonde ($0 \to d$) :
/// $$K_{s,\text{lin}} = \sqrt{\frac{C_{g,0}}{C_g(d)}} = \frac{1}{\sqrt{\left(1 + \frac{2kd}{\sinh(2kd)}\right)\tanh(kd)}}$$
///
/// Provenance : `[L: Goda 2000 Eq 3.16 p.75]`.
pub fn shoaling_lineaire(periode: f64, profondeur: f64) -> Result<f64, ErreurDomaine> {
    check_pos("ShoalingLineaire", "periode T (s)", periode)?;
    check_pos("ShoalingLineaire", "profondeur d (m)", profondeur)?;
    let k = resoudre_k(periode, profondeur)?;
    let kd = k * profondeur;
    let c0 = G * periode / (2.0 * PI);
    let cg0 = 0.5 * c0;
    let c = celerite_phase(k, periode);
    let cg = celerite_groupe(c, k, profondeur);
    let _ = kd;
    Ok((cg0 / cg).sqrt())
}

/// Hauteur équivalente en eau profonde `Goda Eq (3.15)` depuis une mesure au large à profondeur $d_0$.
///
/// Provenance : `[L: Goda 2000 Eq 3.15 p.73]`.
pub fn hauteur_equivalente_large(
    h_large: f64,
    periode: f64,
    d_large: f64,
    k_r: f64,
    k_d: f64,
) -> Result<f64, ErreurDomaine> {
    check_pos("Goda (3.15)", "H_large (m)", h_large)?;
    if !k_r.is_finite() || k_r <= 0.0 || !k_d.is_finite() || k_d <= 0.0 {
        return Err(ErreurDomaine::new(
            "Goda (3.15)",
            "Kd * Kr",
            k_r.min(k_d),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "Les coefficients Kr et Kd doivent être strictement positifs et finis.",
        ));
    }
    let ks_large = shoaling_lineaire(periode, d_large)?;
    Ok((h_large / ks_large) * k_r * k_d)
}

/// Shoaling non-linéaire de Shuto (1974) / Goda `Eqs (3.17)–(3.21)`.
///
/// Pour $h/L_0 \ge 0.09$ (ou $h \ge h_{30}$), renvoie $K_{s,\text{lin}}$.
/// Résout $h_{30}$ par bissection monotone et $h_{50} = h_{30} (3/5)^{7/16}$ analytiquement,
/// puis résout la branche cubique $\sqrt{K_s}^3 - B\,\sqrt{K_s}^2 - C = 0$ sur $(B, +\infty)$.
///
/// Provenance : `[L: Goda 2000 Eqs 3.17–3.21 pp.76–77]`.
pub fn shoaling_shuto(
    h0_prime: f64,
    periode: f64,
    profondeur: f64,
) -> Result<ResultatShuto, ErreurDomaine> {
    check_pos("Shuto (Goda 3.17-3.21)", "H0' (m)", h0_prime)?;
    check_pos("Shuto (Goda 3.17-3.21)", "periode T (s)", periode)?;
    check_pos("Shuto (Goda 3.17-3.21)", "profondeur h (m)", profondeur)?;

    let l0 = G * periode * periode / (2.0 * PI);
    let h0_l0 = h0_prime / l0;
    let h_l0 = profondeur / l0;
    let k_s_lin = shoaling_lineaire(periode, profondeur)?;

    // Résolution de (h30/L0)^2 = (2*pi/30)*(H0'/L0)*K_si(h30)
    let f30 = |r: f64| -> Result<f64, ErreurDomaine> {
        let ksi = shoaling_lineaire(periode, r * l0)?;
        Ok(r * r - (2.0 * PI / 30.0) * h0_l0 * ksi)
    };
    let mut lo = 1e-4_f64;
    let mut hi = 0.5_f64;
    if f30(lo)? >= 0.0 {
        // Onde infiniment cambrée, h30 quasi nul
        return Ok(ResultatShuto {
            k_s: k_s_lin,
            k_s_lin,
            h_30: lo * l0,
            h_50: lo * l0,
            branche: 0,
        });
    }
    while f30(hi)? < 0.0 && hi < 5.0 {
        hi *= 2.0;
    }
    for _ in 0..80 {
        let mid = 0.5 * (lo + hi);
        if f30(mid)? < 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let r30 = 0.5 * (lo + hi);
    let h_30 = r30 * l0;
    let ksi_30 = shoaling_lineaire(periode, h_30)?;

    // Identité exacte entre (3.18) et (3.19) sur la branche puissance :
    // (h50/L0)^(16/7) = (30/50) * (h30/L0)^(16/7)
    let r50 = r30 * (3.0_f64 / 5.0_f64).powf(7.0 / 16.0);
    let h_50 = r50 * l0;
    let ks_50 = ksi_30 * (h_30 / h_50).powf(2.0 / 7.0);

    if h_l0 > 0.09 || profondeur >= h_30 {
        return Ok(ResultatShuto {
            k_s: k_s_lin,
            k_s_lin,
            h_30,
            h_50,
            branche: 0,
        });
    }
    if profondeur >= h_50 {
        let k_s = ksi_30 * (h_30 / profondeur).powf(2.0 / 7.0);
        return Ok(ResultatShuto {
            k_s,
            k_s_lin,
            h_30,
            h_50,
            branche: 1,
        });
    }

    // Branche 3 : h < h50 => cubique en s = sqrt(Ks) > B
    let sqrt_2pi_h0 = (2.0 * PI * h0_l0).sqrt();
    let c50 = ks_50 * r50.powf(1.5) * ((2.0 * PI * h0_l0 * ks_50).sqrt() - 2.0 * 3.0_f64.sqrt() * r50);
    let b = (2.0 * 3.0_f64.sqrt() / sqrt_2pi_h0) * h_l0;
    let c = (c50 / sqrt_2pi_h0) * (1.0 / h_l0).powf(1.5);

    // s^3 - B s^2 - C = 0 strictement croissant pour s > B (quand s >= (2/3)B et C > 0)
    let mut slo = b.max(1e-6);
    let mut shi = slo + 2.0;
    while shi * shi * (shi - b) - c < 0.0 {
        shi *= 2.0;
    }
    for _ in 0..80 {
        let smid = 0.5 * (slo + shi);
        if smid * smid * (smid - b) - c < 0.0 {
            slo = smid;
        } else {
            shi = smid;
        }
    }
    let s = 0.5 * (slo + shi);
    Ok(ResultatShuto {
        k_s: s * s,
        k_s_lin,
        h_30,
        h_50,
        branche: 2,
    })
}

/// Critère de déferlement régulier de Goda : révision 2010 CEJ ($c_s = 11$) vs 2000 ($c_s = 15$) :
/// $$\frac{H_b}{h_b} = \frac{0.17}{h_b/L_0}\left\{1 - \exp\!\left[-1.5\pi\frac{h_b}{L_0}\left(1 + c_s\,s^{4/3}\right)\right]\right\}$$
///
/// Provenance : `[L: Goda_2010_CEJ_52-1 Eq 6 p.76 PDF p.6 ; Goda 2000 Eq 3.22 p.81]`.
pub fn deferlement_goda(
    periode: f64,
    h_b: f64,
    tan_pente: f64,
    variante: VarianteGodaDeferlement,
) -> Result<f64, ErreurDomaine> {
    check_pos("DeferlementGoda", "periode T (s)", periode)?;
    check_pos("DeferlementGoda", "profondeur h_b (m)", h_b)?;
    if !tan_pente.is_finite() || !(0.0..=0.5).contains(&tan_pente) {
        return Err(ErreurDomaine::new(
            "DeferlementGoda",
            "pente fond tan(theta)",
            tan_pente,
            (0.0, 0.5),
            "La pente de l'avant-plage doit appartenir à [0, 0.5].",
        ));
    }
    let l0 = G * periode * periode / (2.0 * PI);
    let hl0 = h_b / l0;
    let c_s = match variante {
        VarianteGodaDeferlement::Goda2010Cej => 11.0,
        VarianteGodaDeferlement::Goda2000 => 15.0,
    };
    let expo = -1.5 * PI * hl0 * (1.0 + c_s * tan_pente.powf(4.0 / 3.0));
    Ok(0.17 * l0 * (1.0 - expo.exp()))
}

/// Hauteurs significative et maximale de Goda en zone de surf (`Eqs 3.25–3.26` & `Table 3.6`).
///
/// Utilise automatiquement le shoaling de Shuto pour $h/L_0 < 0.2$. Pour $h < 0.5 H_0'$ (piège à la rive),
/// la formulation est évaluée à $h_{\text{eff}} = \max(h, 0.5 H_0')$ conformément au guide Goda p. 95.
///
/// Provenance : `[L: Goda 2000 Eqs 3.25–3.26 & Table 3.6 pp.94–95]`.
pub fn goda_zone_surf(
    h0_prime: f64,
    periode: f64,
    profondeur: f64,
    tan_pente: f64,
) -> Result<ResultatGodaSurf, ErreurDomaine> {
    check_pos("GodaZoneSurf (3.25-3.26)", "H0' (m)", h0_prime)?;
    check_pos("GodaZoneSurf (3.25-3.26)", "periode T (s)", periode)?;
    check_pos("GodaZoneSurf (3.25-3.26)", "profondeur h (m)", profondeur)?;
    if !tan_pente.is_finite() || !(0.0..=0.25).contains(&tan_pente) {
        return Err(ErreurDomaine::new(
            "GodaZoneSurf (3.25-3.26)",
            "pente s = tan(theta)",
            tan_pente,
            (0.0, 0.25),
            "La pente avant-plage pour Table 3.6 doit appartenir à [0, 0.25].",
        ));
    }

    let l0 = G * periode * periode / (2.0 * PI);
    let cambrure0 = h0_prime / l0;
    let h_eff = profondeur.max(0.5 * h0_prime);
    let shuto = shoaling_shuto(h0_prime, periode, h_eff)?;

    let e_15 = (20.0 * tan_pente.powf(1.5)).exp();
    let e_24 = (2.4 * tan_pente).exp();
    let beta_0 = 0.028 * cambrure0.powf(-0.38) * e_15;
    let beta_1 = 0.52 * (4.2 * tan_pente).exp();
    let beta_max = (0.32 * cambrure0.powf(-0.29) * e_24).max(0.92);

    let beta_0_etoile = 0.052 * cambrure0.powf(-0.38) * e_15;
    let beta_1_etoile = 0.63 * (3.8 * tan_pente).exp();
    let beta_max_etoile = (0.53 * cambrure0.powf(-0.29) * e_24).max(1.65);

    if h_eff / l0 >= 0.2 {
        let h_1_3 = shuto.k_s * h0_prime;
        return Ok(ResultatGodaSurf {
            h_1_3,
            h_max: 1.8 * h_1_3,
            k_s: shuto.k_s,
            beta_0,
            beta_1,
            beta_max,
            beta_0_etoile,
            beta_1_etoile,
            beta_max_etoile,
        });
    }

    let h_1_3 = (beta_0 * h0_prime + beta_1 * h_eff)
        .min(beta_max * h0_prime)
        .min(shuto.k_s * h0_prime);
    let h_max = (beta_0_etoile * h0_prime + beta_1_etoile * h_eff)
        .min(beta_max_etoile * h0_prime)
        .min(1.8 * shuto.k_s * h0_prime);

    Ok(ResultatGodaSurf {
        h_1_3,
        h_max,
        k_s: shuto.k_s,
        beta_0,
        beta_1,
        beta_max,
        beta_0_etoile,
        beta_1_etoile,
        beta_max_etoile,
    })
}

/// Résout l'équation implicite de Battjes & Janssen (1978) pour la fraction de vagues déferlantes
/// $Q_b \in [0, 1]$ : $\dfrac{1 - Q_b}{-\ln Q_b} = \left(\dfrac{H_{\text{rms}}}{H_{\max}}\right)^2$.
///
/// Provenance : `[L: CEM II-4 Eq II-4-17 PDF p.11]`.
pub fn battjes_janssen_qb(h_rms: f64, h_max: f64) -> Result<f64, ErreurDomaine> {
    if !h_rms.is_finite() || h_rms < 0.0 {
        return Err(ErreurDomaine::new(
            "BattjesJanssen",
            "H_rms (m)",
            h_rms,
            (0.0, f64::INFINITY),
            "H_rms doit être positif ou nul et fini.",
        ));
    }
    check_pos("BattjesJanssen", "H_max (m)", h_max)?;
    if h_rms == 0.0 {
        return Ok(0.0);
    }
    let ratio2 = (h_rms / h_max).powi(2);
    if ratio2 >= 1.0 {
        return Ok(1.0);
    }
    if ratio2 <= 1e-12 {
        return Ok(0.0);
    }
    let mut lo = 1e-15_f64;
    let mut hi = 1.0 - 1e-15_f64;
    for _ in 0..100 {
        let mid = 0.5 * (lo + hi);
        let f_mid = (1.0 - mid) / (-mid.ln());
        if f_mid < ratio2 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Ok(0.5 * (lo + hi))
}

/// Limite locale $H_{\max}$ de Miche/Battjes–Janssen `CEM Eq (II-4-18)` :
/// $H_{\max} = \dfrac{0.88}{k}\tanh\!\left(\dfrac{\gamma k d}{0.88}\right)$ (avec $\gamma \approx 0.78$).
///
/// Provenance : `[L: CEM II-4 Eq II-4-18 PDF p.12]`.
pub fn hmax_battjes_janssen(k: f64, d: f64, gamma: f64) -> Result<f64, ErreurDomaine> {
    check_pos("BattjesJanssen (II-4-18)", "k (rad/m)", k)?;
    check_pos("BattjesJanssen (II-4-18)", "profondeur d (m)", d)?;
    check_pos("BattjesJanssen (II-4-18)", "gamma (-)", gamma)?;
    Ok((0.88 / k) * (gamma * k * d / 0.88).tanh())
}

/// Distribution composite Weibull–Rayleigh (CWD) de Battjes & Groenendijk (2000).
///
/// Calcule $H_{\text{tr}} = (0.35 + 5.8\tan\alpha) h$ (`Eq 4.58`), $H_{\text{rms}}$ (`Eq 4.59`),
/// résout les échelles $(H_1, H_2)$ imposant la continuité à $H_{\text{tr}}$ et $E[H^2] = H_{\text{rms}}^2$,
/// puis intègre exactement $H_{1/3}, H_{1/10}, H_{2\%}$.
///
/// Provenance : `[L: CIRIA C683 Box 4.4 Eqs 4.57–4.60 & Table 4.10 pp.359..361]`.
pub fn battjes_groenendijk_cwd(
    h_m0: f64,
    profondeur: f64,
    tan_alpha: f64,
) -> Result<StatsBattjesGroenendijk, ErreurDomaine> {
    check_pos("BattjesGroenendijk (Box 4.4)", "H_m0 (m)", h_m0)?;
    check_pos("BattjesGroenendijk (Box 4.4)", "profondeur h (m)", profondeur)?;
    if !tan_alpha.is_finite() || !(0.0..=0.5).contains(&tan_alpha) {
        return Err(ErreurDomaine::new(
            "BattjesGroenendijk (Box 4.4)",
            "pente tan(alpha)",
            tan_alpha,
            (0.0, 0.5),
            "La pente d'avant-plage tan(alpha) doit appartenir à [0, 0.5].",
        ));
    }

    let h_tr = (0.35 + 5.8 * tan_alpha) * profondeur;
    let h_rms = (0.6725 + 0.2025 * (h_m0 / profondeur)) * h_m0;
    let a = h_tr / h_rms;
    let target = 1.0 / (a * a);

    // Résolution de y = H_tr / H_2 tel que E[(H/H_tr)^2] = (H_rms/H_tr)^2 = 1/a^2
    let f_obj = |y: f64| -> f64 {
        let x = y.powf(3.6);
        let part1 = if x > 1e-12 {
            (1.0 - (-x).exp()) / x
        } else {
            1.0 - 0.5 * x
        };
        let n_step = 400_usize;
        let umax = 4.0_f64.max(30.0_f64.powf(1.0 / 3.6) / y.max(1e-6));
        let step = (umax - 1.0) / (n_step as f64);
        let mut s = 0.0;
        for i in 0..=n_step {
            let u = 1.0 + (i as f64) * step;
            let val = 2.0 * u * (-((y * u).powf(3.6))).exp();
            let w = if i == 0 || i == n_step {
                1.0
            } else if i % 2 == 1 {
                4.0
            } else {
                2.0
            };
            s += w * val;
        }
        part1 + s * step / 3.0 - target
    };

    let mut lo = 1e-6_f64;
    let mut hi = 10.0_f64;
    while f_obj(hi) > 0.0 && hi < 200.0 {
        hi *= 2.0;
    }
    for _ in 0..85 {
        let mid = 0.5 * (lo + hi);
        if f_obj(mid) > 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let y = 0.5 * (lo + hi);
    let x = y.powf(3.6);
    let h2_norm = a / y;
    let h1_norm = a / x.sqrt();
    let p_tr = (-x).exp();

    let inv_q = |p: f64| -> f64 {
        if p <= p_tr {
            h2_norm * (-p.ln()).powf(1.0 / 3.6)
        } else {
            h1_norm * (-p.ln()).sqrt()
        }
    };

    let tail_mean = |p_cut: f64| -> f64 {
        let h_cut = inv_q(p_cut);
        let umax = (h_cut + 2.0).max(h2_norm * 30.0_f64.powf(1.0 / 3.6));
        let n_step = 600_usize;
        let step = (umax - h_cut) / (n_step as f64);
        let mut tot = 0.0;
        for i in 0..=n_step {
            let hv = h_cut + (i as f64) * step;
            let surv = if hv < a {
                (-(hv / h1_norm).powi(2)).exp()
            } else {
                (-(hv / h2_norm).powf(3.6)).exp()
            };
            let w = if i == 0 || i == n_step {
                1.0
            } else if i % 2 == 1 {
                4.0
            } else {
                2.0
            };
            tot += w * surv;
        }
        h_cut + (tot * step / 3.0) / p_cut
    };

    Ok(StatsBattjesGroenendijk {
        h_tr,
        h_rms,
        ratio_htr_hrms: a,
        h_1: h1_norm * h_rms,
        h_2: h2_norm * h_rms,
        h_1_3: tail_mean(1.0 / 3.0) * h_rms,
        h_1_10: tail_mean(0.1) * h_rms,
        h_2_pct: inv_q(0.02) * h_rms,
    })
}

/// Chaîne complète de transfert large $\to$ pied d'ouvrage :
/// `Snell (Kr)` + `Eq (3.15) H0'` + `Shoaling Shuto` + `Goda surf Eqs (3.25–3.26)` +
/// `Goda 2010 CEJ (c_s=11)` + `Battjes–Janssen Qb` + `Battjes–Groenendijk CWD`.
///
/// Provenance : `[L: Goda 2000 §3.1–3.4 ; Goda 2010 CEJ ; CIRIA C683 Box 4.4]`.
pub fn transferer_large_vers_pied(
    h_m0_large: f64,
    t_p: f64,
    d_large: f64,
    beta_large_deg: f64,
    d_toe: f64,
    tan_pente: f64,
    k_d: f64,
) -> Result<TransfertPiedOuvrage, ErreurDomaine> {
    check_pos("TransfertLargePied", "H_m0_large (m)", h_m0_large)?;
    check_pos("TransfertLargePied", "T_p (s)", t_p)?;
    check_pos("TransfertLargePied", "d_large (m)", d_large)?;
    check_pos("TransfertLargePied", "d_toe (m)", d_toe)?;
    check_pos("TransfertLargePied", "Kd (-)", k_d)?;

    let snell = snell_refraction(t_p, d_large, d_toe, beta_large_deg)?;
    let l_0 = G * t_p * t_p / (2.0 * PI);
    let k_toe = resoudre_k(t_p, d_toe)?;
    let l_toe = longueur_onde(k_toe);
    let k_s_lin_large = shoaling_lineaire(t_p, d_large)?;
    let k_s_lin_toe = shoaling_lineaire(t_p, d_toe)?;
    let h_0 = h_m0_large / k_s_lin_large;
    let h_0_prime = hauteur_equivalente_large(h_m0_large, t_p, d_large, snell.k_r, k_d)?;

    let surf = goda_zone_surf(h_0_prime, t_p, d_toe, tan_pente)?;
    let h_b_goda_2010 =
        deferlement_goda(t_p, d_toe, tan_pente, VarianteGodaDeferlement::Goda2010Cej)?;

    let cwd = battjes_groenendijk_cwd(surf.h_1_3, d_toe, tan_pente)?;
    let h_max_bj = hmax_battjes_janssen(k_toe, d_toe, 0.88)?;
    let h_rms_pre_deferlement = (h_0_prime * k_s_lin_toe) / std::f64::consts::SQRT_2;
    let q_b = battjes_janssen_qb(h_rms_pre_deferlement, h_max_bj)?;

    Ok(TransfertPiedOuvrage {
        l_0,
        l_toe,
        beta_toe_deg: snell.beta_cible_deg,
        k_r: snell.k_r,
        k_s_lin_large,
        k_s_lin_toe,
        k_s_shuto: surf.k_s,
        h_0,
        h_0_prime,
        h_1_3_toe: surf.h_1_3,
        h_max_toe: surf.h_max,
        h_b_goda_2010,
        t_m_minus_1_0: t_p / 1.1,
        q_b,
        cwd,
    })
}

/// Un sommet du profil bathymétrique 1D entre le point offshore (`x = 0`) et le pied de l'ouvrage.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PointBathymetrique1D {
    /// Abscisse horizontale depuis le point au large (m, croissante vers la côte).
    pub x_m: f64,
    /// Cote du fond marin rapportée au Zéro Hydrographique ZH (m, négative sous le 0 ZH).
    pub z_fond_zh_m: f64,
}

/// Entrées de propagation multi-segments sur un profil bathymétrique 1D.
#[derive(Debug, Clone, PartialEq)]
pub struct EntreesProfilBathymetrique1D {
    /// Hauteur significative au large `Hm0,0` (m).
    pub hm0_large_m: f64,
    /// Période de pic `Tp` (s).
    pub tp_s: f64,
    /// Période énergétique `Tm-1,0` (s), optionnelle (si absente, estimation JONSWAP `Tp/1,10`).
    pub tm_minus_1_0_s: Option<f64>,
    /// Azimut nautique de provenance de la houle au large (degrés, 0° = Nord, sens horaire).
    pub azimut_houle_deg: f64,
    /// Azimut nautique de la normale sortante à l'ouvrage vers le large (degrés).
    pub azimut_normale_ouvrage_deg: f64,
    /// Niveau d'eau statique (marée + surcote) rapporté au ZH (m).
    pub niveau_zh_m: f64,
    /// Coefficient de diffraction globale `Kd` (-, défaut `1.0`).
    pub k_diffraction: f64,
    /// Sommets `(x_m, z_fond_zh_m)` triés par `x_m` strictement croissant (`len >= 2`).
    pub points: Vec<PointBathymetrique1D>,
}

/// État hydrodynamique calculé à une station `x` le long du profil bathymétrique.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct StationBathymetrique1D {
    pub x_m: f64,
    pub z_fond_zh_m: f64,
    pub d_m: f64,
    pub pente_locale_tan: f64,
    pub hm0_m: f64,
    pub h_max_m: f64,
    pub beta_deg: f64,
    pub longueur_onde_m: f64,
    pub ks: f64,
    pub kr: f64,
    pub ursell: f64,
    pub est_deferle: bool,
}

/// Régime de profondeur relative d'avant-plage selon `EurOtop (2018) §1.4.6` & `Hofland et al. (2017)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RegimeAvantPlage {
    /// Eau profonde ou intermédiaire au pied ($h_{\text{toe}} / H_{m0,0} \ge 1.8$ ; aucun allongement IG retenu).
    ProfondOuIntermediaire,
    /// Avant-plage peu profond ($1.0 \le h_{\text{toe}} / H_{m0,0} < 1.8$) : début de transfert infragravitaire.
    PeuProfond,
    /// Avant-plage très peu profond ($0.3 \le h_{\text{toe}} / H_{m0,0} < 1.0$) : fort étalement spectral IG (`EurOtop §2.3.3`).
    TresPeuProfond,
    /// Avant-plage extrêmement peu profond ($h_{\text{toe}} / H_{m0,0} < 0.3$) : dominance infragravitaire majeure (`Tm-1,0` jusqu'à `8x`).
    ExtremementPeuProfond,
}

/// Hypothèse d'étalement directionnel pour la loi empirique de `Hofland et al. (2017)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EtalementDirectionnelHofland {
    /// Houle longue crête unidirectionnelle (canal 1D, $\sigma_\theta = 0^\circ$, `Hofland et al. 2017 Eq. 4`).
    LongueCrete,
    /// Houle courte crête multidirectionnelle ($\sigma_\theta \approx 24^\circ\text{–}25^\circ$, `Hofland et al. 2017 Eq. 5` / `Lashley 2022 Eq. C2`).
    CourteCrete,
}

/// Indicateur traçable d'évolution spectrale infragravitaire de $T_{m-1,0}$ sur avant-plage peu profond.
///
/// Provenance :
/// - `[V: Hofland et al. (2017), Coastal Engineering 123, pp. 18–28, Eqs. (2), (4), (5), DOI 10.1016/j.coastaleng.2017.02.005]`
/// - `[L: EurOtop (2018) §1.4.6, §2.3.3 & §5.3.2]`
/// - `[V: Lashley et al. (2020a) ASCE JWPCOE 146(5) Eqs. (22), (31) ; Lashley et al. (2022) NHESS 22 Eqs. (12)–(18)]`
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EvolutionInfragravitaireAvantPlage {
    /// Profondeur relative brute au pied $h_{\text{toe}} / H_{m0,0}$ [-].
    pub ratio_h_toe_hm0_large: f64,
    /// Cotangente de la pente d'avant-plage $\cot\alpha_{\text{fore}} = 1 / \tan\alpha_{\text{fore}}$ [-].
    pub cot_alpha_avant_plage: f64,
    /// Paramètre de profondeur relative modifié de Hofland $\tilde{h} = (h_{\text{toe}} / H_{m0,0}) (\cot\alpha_{\text{fore}} / 100)^{0.2}$ [-].
    pub h_tilde_hofland: f64,
    /// Période énergétique spectrale au large $T_{m-1,0,0}$ [s].
    pub tm_minus_1_0_large_s: f64,
    /// Période énergétique spectrale évoluée au pied $T_{m-1,0,\text{toe}}$ [s] (`Hofland et al. 2017`).
    pub tm_minus_1_0_toe_s: f64,
    /// Rapport d'allongement spectral $T_{m-1,0,\text{toe}} / T_{m-1,0,0} \ge 1.0$ [-].
    pub ratio_allongement_tm: f64,
    /// Amplitude relative infragravitaire incidente $\tilde{H}_{\text{IG}} = H_{m0,\text{IG,toe}} / H_{m0,\text{SS,toe}}$ (`Lashley et al. 2020a Eq. 31`) [-].
    pub ratio_h_ig_lashley: f64,
    /// Estimation complémentaire `Lashley et al. (2022) Eq. (18)` lorsque $h_{\text{toe}} / H_{m0,0} \le 1.0$ (`None` au-delà, `AG-04`) [s].
    pub tm_minus_1_0_lashley_s: Option<f64>,
    /// Régime de profondeur relative d'avant-plage (`EurOtop 2018 §1.4.6`).
    pub regime: RegimeAvantPlage,
    /// `true` lorsque le régime peu profond est activé ($h_{\text{toe}} / H_{m0,0} < 1.8$).
    pub allongement_actif: bool,
    /// `true` lorsque la dynamique au pied est dominée par les ondes longues infragravitaires ($\tilde{H}_{\text{IG}} > 1.0$, $h_{\text{toe}} / H_{m0,0} < 1.0$, ou $T_{m-1,0,\text{toe}} / T_{m-1,0,0} \ge 1.5$).
    pub dominance_infragravitaire: bool,
    /// `true` si la pente appartient au cœur expérimental strict de Hofland ($35 \le \cot\alpha_{\text{fore}} \le 250$).
    pub dans_coeur_calibration_hofland: bool,
    /// Niveau de provenance certifié (`[V]` dans `[35, 250]`, `[L]` sur l'extension `[10, 1000]`).
    pub provenance: Provenance,
    /// Citation primaire traçable.
    pub source: &'static str,
}

/// Seuil d'activation de l'allongement spectral sur avant-plage peu profond ($h_{\text{toe}} / H_{m0,0} < 1.8$).
pub const SEUIL_H_TOE_SUR_HM0_AVANT_PLAGE_PEU_PROFONDE: f64 = 1.8;

/// Évalue l'allongement spectral infragravitaire de la période énergétique $T_{m-1,0,\text{toe}} / T_{m-1,0,0}$
/// sur avant-plage peu profond à pente douce selon `Hofland et al. (2017)` et `Lashley et al. (2020a, 2022)`.
///
/// ### Formulation (`SI` strict, zéro saturation `clamp` silencieuse — `AG-01`, `AG-03`)
/// - Paramètre de profondeur relative de Hofland (`Eq. 2` / `Lashley 2022 Eq. C3`) :
///   $$\tilde{h} = \frac{h_{\text{toe}}}{H_{m0,0}} \left(\frac{\cot\alpha_{\text{fore}}}{100}\right)^{0.2}$$
/// - Pour $h_{\text{toe}} / H_{m0,0} < 1.8$ :
///   - Houle longue crête (`Eq. 4`) : $\dfrac{T_{m-1,0,\text{toe}}}{T_{m-1,0,0}} = 1 + 6\,e^{-4\tilde{h}} + e^{-\tilde{h}}$
///   - Houle courte crête (`Eq. 5`) : $\dfrac{T_{m-1,0,\text{toe}}}{T_{m-1,0,0}} = 1 + 6\,e^{-6\tilde{h}} + 0.25\,e^{-0.75\tilde{h}}$
/// - Pour $h_{\text{toe}} / H_{m0,0} \ge 1.8$ : pas d'allongement spectral peu profond ($T_{m-1,0,\text{toe}} = T_{m-1,0,0}$).
/// - Ratio infragravitaire incident de `Lashley et al. (2020a Eq. 31 / 2022 Eqs. 12–15)` ($\gamma_v = \gamma_d = 1$) :
///   $$\tilde{H}_{\text{IG}} = 0.36\,H_{m0,0}^{0.5}\,\bar{\gamma}_\sigma\,\bar{\gamma}_h\,\bar{\gamma}_f$$
///
/// ### Domaine de validité (`AG-03`)
/// - $T_{m-1,0,0} > 0$, $H_{m0,0} > 0$, $h_{\text{toe}} > 0$ finis ;
/// - Pente d'avant-plage douce $\tan\alpha_{\text{fore}} \in [0.001, 0.10]$ ($10 \le \cot\alpha_{\text{fore}} \le 1000$,
///   conformément à `EurOtop 2018 §1.4.6` $\tan\alpha \le 1:10$ et `Lashley et al. 2022` $\cot\alpha \le 1000$).
pub fn evaluer_tm_minus_1_0_avant_plage_peu_profonde(
    tm_minus_1_0_large_s: f64,
    hm0_large_m: f64,
    h_toe_m: f64,
    tan_alpha_avant_plage: f64,
    etalement: EtalementDirectionnelHofland,
) -> Result<EvolutionInfragravitaireAvantPlage, ErreurDomaine> {
    const MODELE: &str = "Hofland2017 (AvantPlagePeuProfonde)";
    check_pos(MODELE, "tm_minus_1_0_large_s (s)", tm_minus_1_0_large_s)?;
    check_pos(MODELE, "hm0_large_m (m)", hm0_large_m)?;
    check_pos(MODELE, "h_toe_m (m)", h_toe_m)?;
    if !tan_alpha_avant_plage.is_finite() || !(0.001..=0.10).contains(&tan_alpha_avant_plage) {
        return Err(ErreurDomaine::new(
            MODELE,
            "tan_alpha_avant_plage (-)",
            tan_alpha_avant_plage,
            (0.001, 0.10),
            "La pente d'avant-plage douce doit appartenir à [0.001, 0.10] (10 <= cot(alpha) <= 1000 ; EurOtop 2018 §1.4.6 / Lashley 2022).",
        ));
    }

    let cot_alpha_avant_plage = 1.0 / tan_alpha_avant_plage;
    let ratio_h_toe_hm0_large = h_toe_m / hm0_large_m;
    let h_tilde_hofland = ratio_h_toe_hm0_large * (cot_alpha_avant_plage / 100.0).powf(0.2);

    let regime = if ratio_h_toe_hm0_large >= SEUIL_H_TOE_SUR_HM0_AVANT_PLAGE_PEU_PROFONDE {
        RegimeAvantPlage::ProfondOuIntermediaire
    } else if ratio_h_toe_hm0_large >= 1.0 {
        RegimeAvantPlage::PeuProfond
    } else if ratio_h_toe_hm0_large >= 0.3 {
        RegimeAvantPlage::TresPeuProfond
    } else {
        RegimeAvantPlage::ExtremementPeuProfond
    };

    let allongement_actif = ratio_h_toe_hm0_large < SEUIL_H_TOE_SUR_HM0_AVANT_PLAGE_PEU_PROFONDE;
    let ratio_allongement_tm = if allongement_actif {
        match etalement {
            EtalementDirectionnelHofland::LongueCrete => {
                1.0 + 6.0 * (-4.0 * h_tilde_hofland).exp() + (-h_tilde_hofland).exp()
            }
            EtalementDirectionnelHofland::CourteCrete => {
                1.0 + 6.0 * (-6.0 * h_tilde_hofland).exp() + 0.25 * (-0.75 * h_tilde_hofland).exp()
            }
        }
    } else {
        1.0
    };
    let tm_minus_1_0_toe_s = tm_minus_1_0_large_s * ratio_allongement_tm;

    // Amplitude relative infragravitaire incidente (Lashley et al. 2020a Eq. 31 / 2022 Eqs. 12–15)
    let sigma_dir_deg = match etalement {
        EtalementDirectionnelHofland::LongueCrete => 0.0,
        EtalementDirectionnelHofland::CourteCrete => 24.0,
    };
    let gamma_sigma = 1.0 - 0.01 * sigma_dir_deg;
    let gamma_h = 1.04 * (-1.4 * h_toe_m).exp() + 0.90 * (-0.19 * h_toe_m).exp();
    let gamma_f = if cot_alpha_avant_plage <= 100.0 {
        1.56 - 3.09 * cot_alpha_avant_plage.powf(-0.44)
    } else if ratio_h_toe_hm0_large >= 0.2 {
        0.51 * cot_alpha_avant_plage.powf(0.18)
    } else {
        1.62 * cot_alpha_avant_plage.powf(-0.08)
    };
    let ratio_h_ig_lashley = 0.36 * hm0_large_m.sqrt() * gamma_sigma * gamma_h * gamma_f;

    let tm_minus_1_0_lashley_s = if ratio_h_toe_hm0_large <= 1.0 {
        let ratio_lashley =
            (1.59 * ratio_h_ig_lashley.powf(0.69) * cot_alpha_avant_plage.powf(0.17)).max(1.0);
        Some(tm_minus_1_0_large_s * ratio_lashley)
    } else {
        None
    };

    let dominance_infragravitaire = allongement_actif
        && (ratio_h_ig_lashley > 1.0
            || ratio_h_toe_hm0_large < 1.0
            || ratio_allongement_tm >= 1.5);

    let dans_coeur_calibration_hofland = (35.0..=250.0).contains(&cot_alpha_avant_plage);
    let (provenance, source) = if dans_coeur_calibration_hofland {
        (
            Provenance::Verifie,
            "[V] Hofland et al. (2017) Coastal Eng. 123 Eqs. (2),(4),(5) DOI:10.1016/j.coastaleng.2017.02.005 + EurOtop (2018) §2.3.3",
        )
    } else {
        (
            Provenance::Livre,
            "[L] Hofland et al. (2017) Coastal Eng. 123 + Lashley et al. (2022) NHESS 22 Eqs. (12)-(18) (extension pente 1:10..1:1000)",
        )
    };

    Ok(EvolutionInfragravitaireAvantPlage {
        ratio_h_toe_hm0_large,
        cot_alpha_avant_plage,
        h_tilde_hofland,
        tm_minus_1_0_large_s,
        tm_minus_1_0_toe_s,
        ratio_allongement_tm,
        ratio_h_ig_lashley,
        tm_minus_1_0_lashley_s,
        regime,
        allongement_actif,
        dominance_infragravitaire,
        dans_coeur_calibration_hofland,
        provenance,
        source,
    })
}

/// Résultat complet de la propagation 1D sur profil bathymétrique réel (Large -> Pied).
#[derive(Debug, Clone, PartialEq)]
pub struct ResultatProfilBathymetrique1D {
    pub beta_large_deg: f64,
    pub d_large_m: f64,
    pub d_pied_m: f64,
    pub hm0_pied_m: f64,
    pub h_max_pied_m: f64,
    pub beta_pied_deg: f64,
    pub tm_minus_1_0_s: f64,
    pub pente_locale_pied_tan: f64,
    pub nb_stations_deferlantes: usize,
    /// Indicateur optionnel et traçable d'allongement spectral infragravitaire (`Hofland et al. 2017` / `Lashley et al. 2022`) lorsque la pente au pied appartient à `[0.001, 0.10]`.
    pub indicateur_infragravitaire: Option<EvolutionInfragravitaireAvantPlage>,
    /// Drapeau explicite signalant une dominance infragravitaire au pied d'ouvrage sur avant-plage peu profond.
    pub dominance_infragravitaire: bool,
    pub stations: Vec<StationBathymetrique1D>,
}

/// Ramène un écart angulaire en degrés dans `(-180° ; +180°]`.
#[must_use]
pub fn normaliser_angle_180(angle_deg: f64) -> f64 {
    let mut a = (angle_deg + 180.0).rem_euclid(360.0) - 180.0;
    if a <= -180.0 {
        a += 360.0;
    }
    a
}

/// Propage la houle pas-à-pas le long d'un profil bathymétrique 1D multi-segments.
///
/// Combine dispersion exacte, loi de Snell-Descartes (réfraction), shoaling linéaire,
/// diffraction `Kd` et écrêtage irréversible par déferlement aléatoire de Goda (2010)
/// (l'énergie dissipée sur un haut-fond ne se régénère pas en aval).
pub fn propager_sur_profil_1d(
    entrees: &EntreesProfilBathymetrique1D,
) -> Result<ResultatProfilBathymetrique1D, ErreurDomaine> {
    const MODELE: &str = "propagation.profil_1d";
    check_pos(MODELE, "hm0_large_m", entrees.hm0_large_m)?;
    check_pos(MODELE, "tp_s", entrees.tp_s)?;
    if let Some(tm) = entrees.tm_minus_1_0_s {
        check_pos(MODELE, "tm_minus_1_0_s", tm)?;
    }
    check_pos(MODELE, "k_diffraction", entrees.k_diffraction)?;
    if !entrees.niveau_zh_m.is_finite() {
        return Err(ErreurDomaine::new(
            MODELE,
            "niveau_zh_m",
            entrees.niveau_zh_m,
            (-100.0, 100.0),
            "Le niveau statique ZH doit être fini.",
        ));
    }
    if entrees.points.len() < 2 {
        return Err(ErreurDomaine::new(
            MODELE,
            "points.len()",
            entrees.points.len() as f64,
            (2.0, f64::INFINITY),
            "Le profil bathymétrique 1D doit contenir au moins 2 points (large -> pied).",
        ));
    }
    for w in entrees.points.windows(2) {
        if !(w[0].x_m.is_finite()
            && w[1].x_m.is_finite()
            && w[0].z_fond_zh_m.is_finite()
            && w[1].z_fond_zh_m.is_finite()
            && w[1].x_m > w[0].x_m)
        {
            return Err(ErreurDomaine::new(
                MODELE,
                "x_m",
                w[1].x_m - w[0].x_m,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "Les abscisses x_m du profil bathymétrique doivent être strictement croissantes et finies.",
            ));
        }
    }

    let beta_large_deg =
        normaliser_angle_180(entrees.azimut_houle_deg - entrees.azimut_normale_ouvrage_deg);
    if !beta_large_deg.is_finite() || beta_large_deg.abs() >= 89.5 {
        return Err(ErreurDomaine::new(
            MODELE,
            "beta_large_deg",
            beta_large_deg,
            (-89.5, 89.5),
            "Houle hors secteur d'exposition (|beta_0| >= 89,5° : ouvrage à l'abri de la côte).",
        ));
    }

    // Construire une grille raffinée (>= 48 stations incluant exactement tous les sommets saisis)
    let x_start = entrees.points.first().unwrap().x_m;
    let x_end = entrees.points.last().unwrap().x_m;
    let l_tot = x_end - x_start;
    let n_base = 48usize;
    let mut xs: Vec<f64> = Vec::with_capacity(n_base + entrees.points.len() + 2);
    for i in 0..=n_base {
        xs.push(x_start + l_tot * (i as f64 / n_base as f64));
    }
    for pt in &entrees.points {
        xs.push(pt.x_m);
    }
    xs.sort_by(f64::total_cmp);
    xs.dedup_by(|a, b| (*a - *b).abs() <= 1e-6 * l_tot.max(1.0));

    let interp_z_pente = |x: f64| -> Result<(f64, f64), ErreurDomaine> {
        for seg in entrees.points.windows(2) {
            if x >= seg[0].x_m - 1e-9 && x <= seg[1].x_m + 1e-9 {
                let dx = seg[1].x_m - seg[0].x_m;
                let t_raw = (x - seg[0].x_m) / dx;
                let t = if t_raw < 0.0 {
                    0.0
                } else if t_raw > 1.0 {
                    1.0
                } else {
                    t_raw
                };
                let z = seg[0].z_fond_zh_m + t * (seg[1].z_fond_zh_m - seg[0].z_fond_zh_m);
                let pente_brute = (seg[1].z_fond_zh_m - seg[0].z_fond_zh_m) / dx;
                if pente_brute > 0.25 {
                    return Err(ErreurDomaine::new(
                        MODELE,
                        "pente_locale_tan",
                        pente_brute,
                        (0.0, 0.25),
                        "La pente locale du fond dépasse le domaine de Goda (tan θ <= 0,25 = 1:4).",
                    ));
                }
                let pente = if pente_brute < 0.0 { 0.0 } else { pente_brute };
                return Ok((z, pente));
            }
        }
        let last = entrees.points.last().unwrap();
        Ok((last.z_fond_zh_m, 0.0))
    };

    let d_large_m = entrees.niveau_zh_m - entrees.points[0].z_fond_zh_m;
    check_pos(MODELE, "d_large_m", d_large_m)?;
    let ks_large = shoaling_lineaire(entrees.tp_s, d_large_m)?;
    let mut h0_eff = (entrees.hm0_large_m / ks_large) * entrees.k_diffraction;
    let l_0 = G * entrees.tp_s * entrees.tp_s / (2.0 * PI);

    let mut stations = Vec::with_capacity(xs.len());
    let mut nb_deferl = 0usize;

    for &x in &xs {
        let (z_fond_zh_m, pente_locale_tan) = interp_z_pente(x)?;
        let d_m = entrees.niveau_zh_m - z_fond_zh_m;
        if !(d_m.is_finite() && d_m > 0.05) {
            return Err(ErreurDomaine::new(
                MODELE,
                "profondeur_locale d(x)",
                d_m,
                (0.05, f64::INFINITY),
                "Le fond marin émerge ou est trop peu profond (< 5 cm) avant d'atteindre le pied d'ouvrage.",
            ));
        }

        let k = resoudre_k(entrees.tp_s, d_m)?;
        let longueur_onde_m = 2.0 * PI / k;
        let ks = shoaling_lineaire(entrees.tp_s, d_m)?;
        let snell = snell_refraction(entrees.tp_s, d_large_m, d_m, beta_large_deg)?;
        let h_lin = h0_eff * ks * snell.k_r;

        // Contrôle du déferlement aléatoire de Goda (zone de surf + critère régulier Goda 2010)
        let h0_prime_loc = (h0_eff * snell.k_r).max(1e-6);
        let surf = goda_zone_surf(h0_prime_loc, entrees.tp_s, d_m, pente_locale_tan)?;
        let h_b_lim = deferlement_goda(
            entrees.tp_s,
            d_m,
            pente_locale_tan,
            VarianteGodaDeferlement::Goda2010Cej,
        )?;
        let hm0_cap = surf.h_1_3.min(h_b_lim);
        let (hm0_m, est_deferle) = if hm0_cap < h_lin * 0.995 {
            // Dissipation irréversible : réduire l'équivalent au large h0_eff en conséquence
            let denom = (ks * snell.k_r).max(1e-6);
            h0_eff = h0_eff.min(hm0_cap / denom);
            nb_deferl += 1;
            (hm0_cap, true)
        } else {
            (h_lin, false)
        };
        let h_max_m = surf.h_max.min(h_b_lim.max(hm0_m));
        let ursell = (hm0_m * longueur_onde_m * longueur_onde_m) / (d_m * d_m * d_m);
        let _ = l_0;

        stations.push(StationBathymetrique1D {
            x_m: x,
            z_fond_zh_m,
            d_m,
            pente_locale_tan,
            hm0_m,
            h_max_m,
            beta_deg: snell.beta_cible_deg,
            longueur_onde_m,
            ks,
            kr: snell.k_r,
            ursell,
            est_deferle,
        });
    }

    let pied = *stations.last().unwrap();
    let tm_minus_1_0_s = entrees.tm_minus_1_0_s.unwrap_or(entrees.tp_s / 1.10);
    let indicateur_infragravitaire = if (0.001..=0.10).contains(&pied.pente_locale_tan) {
        evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            tm_minus_1_0_s,
            entrees.hm0_large_m,
            pied.d_m,
            pied.pente_locale_tan,
            EtalementDirectionnelHofland::LongueCrete,
        )
        .ok()
    } else {
        None
    };
    let dominance_infragravitaire = indicateur_infragravitaire
        .is_some_and(|ig| ig.dominance_infragravitaire)
        || (pied.d_m / entrees.hm0_large_m < 1.0 && nb_deferl > 0);

    Ok(ResultatProfilBathymetrique1D {
        beta_large_deg,
        d_large_m,
        d_pied_m: pied.d_m,
        hm0_pied_m: pied.hm0_m,
        h_max_pied_m: pied.h_max_m,
        beta_pied_deg: pied.beta_deg,
        tm_minus_1_0_s,
        pente_locale_pied_tan: pied.pente_locale_tan,
        nb_stations_deferlantes: nb_deferl,
        indicateur_infragravitaire,
        dominance_infragravitaire,
        stations,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reproduction_goda_exemple_3_7() {
        // Exemple Goda p. 95 (g manuel = 9.80 -> léger écart avec G = 9.80665 de ~0.07% sur L0)
        let res = goda_zone_surf(6.0, 15.0, 8.0, 1.0 / 50.0).unwrap();
        assert!((res.beta_0 - 0.13906).abs() < 2e-3);
        assert!((res.beta_1 - 0.56557).abs() < 1e-4);
        assert!((res.beta_max - 1.0926).abs() < 2e-3);
        assert!((res.k_s - 1.62788).abs() < 5e-3);
        assert!((res.h_1_3 - 5.359).abs() < 5e-3);
    }

    #[test]
    fn pipeline_wave_2_large_vers_pied() {
        let p = transferer_large_vers_pied(6.20, 12.0, 50.0, 30.0, 9.0, 1.0 / 30.0, 1.0).unwrap();
        assert!((p.l_0 - 224.7519).abs() < 1e-3);
        assert!((p.l_toe - 107.9930).abs() < 1e-3);
        assert!((p.beta_toe_deg - 15.2887).abs() < 1e-3);
        assert!((p.k_r - 0.947523).abs() < 1e-5);
        assert!((p.k_s_lin_large - 0.923833).abs() < 1e-5);
        assert!((p.k_s_lin_toe - 1.064049).abs() < 1e-5);
        assert!((p.k_s_shuto - 1.24525).abs() < 5e-4);
        assert!((p.h_0 - 6.711169).abs() < 1e-4);
        assert!((p.h_0_prime - 6.358983).abs() < 1e-4);
        assert!((p.h_1_3_toe - 6.162692).abs() < 2e-3);
        assert!((p.h_max_toe - 7.883146).abs() < 2e-3);
        assert!((p.h_b_goda_2010 - 7.267236).abs() < 1e-4);
        let h_b_2000 = deferlement_goda(12.0, 9.0, 1.0 / 30.0, VarianteGodaDeferlement::Goda2000).unwrap();
        assert!((h_b_2000 - 7.516762).abs() < 1e-4);
        assert!((p.cwd.h_tr - 4.890000).abs() < 1e-5);
        assert!((p.q_b - 0.136628).abs() < 2e-3);
    }

    #[test]
    fn symetrie_obliquite_snell_et_table_4_10_cwd() {
        let pos = snell_refraction(10.0, 50.0, 10.0, 32.0).unwrap();
        let neg = snell_refraction(10.0, 50.0, 10.0, -32.0).unwrap();
        assert!((pos.k_r - neg.k_r).abs() < 1e-15);
        assert!((pos.beta_cible_deg + neg.beta_cible_deg).abs() < 1e-13);

        // Vérification asymptotique CWD vs Table 4.10 CIRIA C683
        let cwd = battjes_groenendijk_cwd(2.0, 4.0, 0.01).unwrap();
        assert!((cwd.h_2_pct / cwd.h_rms - 1.60).abs() < 0.08);
    }

    #[test]
    fn domaine_negatif_propagation() {
        assert!(snell_refraction(10.0, 50.0, 10.0, 90.0).is_err());
        assert!(snell_refraction(10.0, 50.0, 10.0, -95.0).is_err());
        assert!(snell_refraction(10.0, 10.0, 80.0, 80.0).is_err()); // Capture critique
        assert!(shoaling_shuto(0.0, 10.0, 10.0).is_err());
        assert!(deferlement_goda(10.0, 5.0, -0.1, VarianteGodaDeferlement::Goda2010Cej).is_err());
        assert!(goda_zone_surf(3.0, 10.0, 5.0, 0.4).is_err());
        assert!(battjes_janssen_qb(-1.0, 5.0).is_err());
        assert!(battjes_groenendijk_cwd(2.0, 0.0, 0.02).is_err());
    }

    #[test]
    fn profil_bathymetrique_1d_refraction_et_deferlement_irreversible() {
        let ent = EntreesProfilBathymetrique1D {
            hm0_large_m: 9.6,
            tp_s: 14.2,
            tm_minus_1_0_s: Some(12.9),
            azimut_houle_deg: 340.0,
            azimut_normale_ouvrage_deg: 10.0, // beta_0 = -30°
            niveau_zh_m: 0.87,
            k_diffraction: 1.0,
            points: vec![
                PointBathymetrique1D { x_m: 0.0, z_fond_zh_m: -45.0 },
                PointBathymetrique1D { x_m: 800.0, z_fond_zh_m: -22.0 },
                PointBathymetrique1D { x_m: 1400.0, z_fond_zh_m: -13.0 },
            ],
        };
        let r = propager_sur_profil_1d(&ent).unwrap();
        assert!((r.beta_large_deg - (-30.0)).abs() < 1e-12);
        assert!(r.beta_pied_deg.abs() < r.beta_large_deg.abs(), "Snell doit redresser l'obliquité");
        assert!((r.d_pied_m - 13.87).abs() < 1e-9);
        assert!(r.hm0_pied_m > 0.0 && r.hm0_pied_m < 10.5);
        assert!(r.stations.len() >= 48);

        // Cas hors secteur (houle venant de la terre : écart 140°) -> refusé
        let mut abrite = ent.clone();
        abrite.azimut_houle_deg = 150.0;
        assert!(propager_sur_profil_1d(&abrite).is_err());

        // Cas barre sous-marine peu profonde provoquant déferlement irréversible
        let barre = EntreesProfilBathymetrique1D {
            hm0_large_m: 8.0,
            tp_s: 12.0,
            tm_minus_1_0_s: None,
            azimut_houle_deg: 0.0,
            azimut_normale_ouvrage_deg: 0.0,
            niveau_zh_m: 0.0,
            k_diffraction: 1.0,
            points: vec![
                PointBathymetrique1D { x_m: 0.0, z_fond_zh_m: -30.0 },
                PointBathymetrique1D { x_m: 500.0, z_fond_zh_m: -6.0 },
                PointBathymetrique1D { x_m: 1000.0, z_fond_zh_m: -14.0 },
            ],
        };
        let rb = propager_sur_profil_1d(&barre).unwrap();
        assert!(rb.nb_stations_deferlantes > 0);
        assert!(rb.hm0_pied_m < 5.5, "l'énergie dissipée sur la barre ne doit pas se régénérer : {}", rb.hm0_pied_m);
        assert!(
            rb.indicateur_infragravitaire.is_none(),
            "une fosse à contre-pente derrière une barre ne doit pas inventer de pente douce Hofland"
        );
    }

    #[test]
    fn hofland_2017_et_lashley_2022_evolution_tm_minus_1_0_avant_plage_peu_profonde() {
        // 1. Eau intermédiaire/profonde au pied (h_toe / Hm0_large >= 1.8) -> allongement inactif, ratio == 1.0
        let profond = evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0,
            4.0,
            8.0, // h_toe / Hm0 = 2.0 >= 1.8
            0.01, // cot = 100
            EtalementDirectionnelHofland::LongueCrete,
        )
        .unwrap();
        assert!(!profond.allongement_actif);
        assert!(!profond.dominance_infragravitaire);
        assert_eq!(profond.regime, RegimeAvantPlage::ProfondOuIntermediaire);
        assert!((profond.ratio_allongement_tm - 1.0).abs() < 1e-15);
        assert!((profond.tm_minus_1_0_toe_s - 10.0).abs() < 1e-15);
        assert!(profond.tm_minus_1_0_lashley_s.is_none());
        assert_eq!(profond.provenance, Provenance::Verifie);

        // 2. Avant-plage très peu profond (h_toe = 2.0 m, Hm0_large = 4.0 m -> ratio = 0.50 < 1.0, cot = 100 -> h_tilde = 0.50)
        // Hofland Eq. (4) longue crête : 1 + 6*exp(-2.0) + exp(-0.5) = 1 + 6*0.1353352832 + 0.6065306597 = 2.418542359
        let tres_peu_prof_lc = evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0,
            4.0,
            2.0,
            0.01,
            EtalementDirectionnelHofland::LongueCrete,
        )
        .unwrap();
        let attendu_lc = 1.0 + 6.0 * (-2.0_f64).exp() + (-0.5_f64).exp();
        assert!(tres_peu_prof_lc.allongement_actif);
        assert!(tres_peu_prof_lc.dominance_infragravitaire);
        assert_eq!(tres_peu_prof_lc.regime, RegimeAvantPlage::TresPeuProfond);
        assert!((tres_peu_prof_lc.h_tilde_hofland - 0.5).abs() < 1e-15);
        assert!((tres_peu_prof_lc.ratio_allongement_tm - attendu_lc).abs() < 1e-12);
        assert!((tres_peu_prof_lc.tm_minus_1_0_toe_s - 10.0 * attendu_lc).abs() < 1e-11);
        assert!(tres_peu_prof_lc.tm_minus_1_0_lashley_s.is_some());
        assert!(tres_peu_prof_lc.dans_coeur_calibration_hofland);
        assert_eq!(tres_peu_prof_lc.provenance, Provenance::Verifie);

        // 3. Même géométrie en houle courte crête (Hofland Eq. 5) : atténuation directionnelle des ondes IG
        let tres_peu_prof_sc = evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0,
            4.0,
            2.0,
            0.01,
            EtalementDirectionnelHofland::CourteCrete,
        )
        .unwrap();
        let attendu_sc = 1.0 + 6.0 * (-3.0_f64).exp() + 0.25 * (-0.375_f64).exp();
        assert!((tres_peu_prof_sc.ratio_allongement_tm - attendu_sc).abs() < 1e-12);
        assert!(
            tres_peu_prof_sc.tm_minus_1_0_toe_s < tres_peu_prof_lc.tm_minus_1_0_toe_s,
            "l'étalement directionnel (courte crête) doit modérer l'allongement IG par rapport au canal 1D"
        );

        // 4. Avant-plage extrêmement peu profond sur pente très douce type Wadden Sea (cot = 500 -> tan = 0.002)
        let wadden = evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            9.0,
            4.5,
            0.9, // h_toe / Hm0 = 0.20 < 0.30
            0.002,
            EtalementDirectionnelHofland::LongueCrete,
        )
        .unwrap();
        assert_eq!(wadden.regime, RegimeAvantPlage::ExtremementPeuProfond);
        assert!(wadden.dominance_infragravitaire);
        assert!(wadden.ratio_h_ig_lashley > 1.0);
        assert!(!wadden.dans_coeur_calibration_hofland);
        assert_eq!(wadden.provenance, Provenance::Livre);
        assert!(wadden.tm_minus_1_0_lashley_s.unwrap() > wadden.tm_minus_1_0_large_s * 2.5);

        // 5. Intégration dans propager_sur_profil_1d : profil peu profond (d_pied = 1.5 m, Hm0_large = 4.0 m, pente 1:100)
        let profil_ig = EntreesProfilBathymetrique1D {
            hm0_large_m: 4.0,
            tp_s: 11.0,
            tm_minus_1_0_s: Some(10.0),
            azimut_houle_deg: 0.0,
            azimut_normale_ouvrage_deg: 0.0,
            niveau_zh_m: 0.0,
            k_diffraction: 1.0,
            points: vec![
                PointBathymetrique1D { x_m: 0.0, z_fond_zh_m: -20.0 },
                PointBathymetrique1D { x_m: 400.0, z_fond_zh_m: -6.5 },
                PointBathymetrique1D { x_m: 900.0, z_fond_zh_m: -1.5 }, // pente = 5 / 500 = 0.01 (1:100)
            ],
        };
        let r_ig = propager_sur_profil_1d(&profil_ig).unwrap();
        assert!(r_ig.dominance_infragravitaire);
        let ig = r_ig.indicateur_infragravitaire.expect("indicateur IG présent sur pente 1:100");
        assert!(ig.dominance_infragravitaire);
        assert!(ig.tm_minus_1_0_toe_s > 25.0);
    }

    #[test]
    fn domaine_negatif_hofland_avant_plage_peu_profonde_ag03() {
        // Grandeurs non positives ou non finies -> Err(ErreurDomaine), zéro clamp silencieux
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            0.0, 4.0, 2.0, 0.01, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            -8.0, 4.0, 2.0, 0.01, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0, 0.0, 2.0, 0.01, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0, 4.0, 0.0, 0.01, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0, 4.0, -0.5, 0.01, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            f64::NAN, 4.0, 2.0, 0.01, EtalementDirectionnelHofland::LongueCrete
        ).is_err());

        // Pentes hors domaine d'avant-plage douce [0.001, 0.10] :
        // - pente trop raide (> 1:10, ex. talus d'ouvrage 1:5 = 0.20)
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0, 4.0, 2.0, 0.20, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        // - fond plat ou trop faible (< 1:1000, ex. 0.0 ou 0.0005)
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0, 4.0, 2.0, 0.0, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0, 4.0, 2.0, 0.0005, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
        // - pente négative
        assert!(evaluer_tm_minus_1_0_avant_plage_peu_profonde(
            10.0, 4.0, 2.0, -0.02, EtalementDirectionnelHofland::LongueCrete
        ).is_err());
    }
}
