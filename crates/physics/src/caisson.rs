//! Dimensionnement des digues à caisson vertical / composite selon `Goda (2000)` +
//! extension impulsive de `Takahashi et al. (1994/2002)`, et stabilité de la berme de pied
//! sous houle oblique (`Tanimoto et al. 1983`, `Goda 2000 Eqs 4.35–4.38`, `Madrigal & Valdés 1995`).

use crate::G;
use crate::erreur::ErreurDomaine;
use crate::houle::resoudre_k;
use std::f64::consts::PI;

/// Paramètres géométriques et hydrauliques d'un caisson composite selon Goda–Takahashi.
///
/// Convention de géométrie (`[L: Goda 2000 Fig 4.8 p.140]` — ne pas confondre avec CEM $h_w$):
/// - $h$ : profondeur devant l'avant-pied de berme [m] ;
/// - $d$ : tirant d'eau au-dessus de l'armure de berme devant le caisson ($d \le h$) [m] ;
/// - $h'$ : tirant d'eau jusqu'à la base du caisson ($h' \le h$) [m] ;
/// - $h_c$ : revanche de crête du caisson au-dessus du SWL [m] ;
/// - $B$ : largeur du caisson [m] ;
/// - $B_M$ : largeur de berme horizontale devant le mur vertical [m].
///
/// Provenance : `[L: Goda 2000 Eqs 4.2–4.31 ; CEM VI-5 Eqs VI-5-147..159 & Table VI-5-54]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ParamsCaissonGoda {
    /// Profondeur d'eau devant l'ouvrage $h$ [m].
    pub h: f64,
    /// Profondeur au-dessus de la berme d'enrochement $d$ [m].
    pub d: f64,
    /// Tirant d'eau jusqu'à la base du caisson $h'$ [m].
    pub h_prime: f64,
    /// Revanche de crête $h_c$ au-dessus du niveau calme [m].
    pub h_c: f64,
    /// Largeur du caisson $B$ [m].
    pub largeur_b: f64,
    /// Largeur horizontale de la berme $B_M$ devant la paroi [m].
    pub largeur_berme_bm: f64,
    /// Hauteur significative $H_{1/3}$ au large immédiat du pied [m].
    pub h_1_3: f64,
    /// Hauteur de projet $H_D = H_{\max}$ [m]. Si `None`, utilise $\min(1.8 H_{1/3}, \text{limite surf})$.
    pub h_d: Option<f64>,
    /// Période significative / pic $T$ [s].
    pub periode: f64,
    /// Pente du fond $\tan\theta$ à $5 H_{1/3}$ devant le caisson [-].
    pub pente_fond: f64,
    /// Angle d'incidence $\beta$ par rapport à la normale au caisson [deg].
    pub beta_deg: f64,
    /// Appliquer la règle japonaise de rotation de sécurité directionnelle $-15^\circ$
    /// (`[L: Takahashi 2002 §4.3.5(6) p.53]`). Mettre `false` pour reproduire un exemple brut Goda.
    pub regle_moins_15_deg: bool,
    /// Activer le terme impulsif de Takahashi ($\alpha^* = \max(\alpha_2, \alpha_I)$) lorsque $B_M > 0$.
    pub takahashi_impulsif: bool,
    /// Facteur de modification de forme $\lambda_1$ (paroi plane = `1.0`).
    pub lambda_1: f64,
    /// Facteur de modification impulsif $\lambda_2$ (paroi plane = `1.0`).
    pub lambda_2: f64,
    /// Facteur de modification en pied/sous-pression $\lambda_3$ (paroi plane = `1.0`).
    pub lambda_3: f64,
    /// Masse volumique de l'eau $\rho_w$ ($\text{kg/m}^3$, standard `1025.0`).
    pub rho_w: f64,
    /// Accélération de gravité $g$ ($\text{m/s}^2$, standard `9.80665`).
    pub g: f64,
    /// Poids déjaugé effectif du caisson $W_{\text{eff}}$ ($\text{N/m}$) pour vérifier glissement/basculement.
    pub w_eff_n_par_m: Option<f64>,
    /// Bras de levier du poids déjaugé depuis le talon arrière $t_W$ [m] (`None` $\implies B/2$).
    pub t_w: Option<f64>,
    /// Coefficient de frottement béton/enrochement $\mu$ (`0.60` standard).
    pub mu_frottement: f64,
}

impl ParamsCaissonGoda {
    /// Crée un cas caisson standard SI ($\rho_w = 1025$, $g = 9.80665$, $\lambda_i = 1$, $\mu = 0.60$,
    /// règle $-15^\circ$ et terme impulsif Takahashi activés).
    #[must_use]
    pub fn standard(
        h: f64,
        d: f64,
        h_prime: f64,
        h_c: f64,
        largeur_b: f64,
        largeur_berme_bm: f64,
        h_1_3: f64,
        periode: f64,
        pente_fond: f64,
        beta_deg: f64,
    ) -> Self {
        Self {
            h,
            d,
            h_prime,
            h_c,
            largeur_b,
            largeur_berme_bm,
            h_1_3,
            h_d: None,
            periode,
            pente_fond,
            beta_deg,
            regle_moins_15_deg: true,
            takahashi_impulsif: true,
            lambda_1: 1.0,
            lambda_2: 1.0,
            lambda_3: 1.0,
            rho_w: 1025.0,
            g: G,
            w_eff_n_par_m: None,
            t_w: None,
            mu_frottement: 0.60,
        }
    }
}

/// Grandeurs mécaniques résultantes sur le caisson Goda–Takahashi.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatCaissonGoda {
    /// Longueur d'onde $L$ à la profondeur $h$ [m].
    pub longueur_onde: f64,
    /// Profondeur de référence $h_b = h + 5 H_{1/3} s$ [m].
    pub h_b: f64,
    /// Angle effectif retenu $\beta_{\text{eff}}$ [deg].
    pub beta_eff_deg: f64,
    /// Hauteur de projet retenue $H_D$ [m].
    pub h_d: f64,
    pub alpha_1: f64,
    pub alpha_2: f64,
    pub alpha_i: f64,
    pub alpha_star: f64,
    pub alpha_3: f64,
    /// Élévation d'attaque de diagramme trapézoïdal $\eta^*$ [m].
    pub eta_star: f64,
    /// Pression au niveau du SWL $p_1$ [Pa].
    pub p1_pa: f64,
    /// Pression au fond $p_2$ [Pa].
    pub p2_pa: f64,
    /// Pression à la base du caisson $p_3$ [Pa].
    pub p3_pa: f64,
    /// Pression à la crête du caisson $p_4$ [Pa].
    pub p4_pa: f64,
    /// Sous-pression au pied avant $p_u$ [Pa].
    pub pu_pa: f64,
    /// Effort horizontal total $P$ [N/m].
    pub p_total_n_par_m: f64,
    /// Sous-pression totale $U$ [N/m].
    pub u_total_n_par_m: f64,
    /// Moment renversant de houle autour du talon arrière $M_P$ [N·m/m].
    pub mp_nm_par_m: f64,
    /// Moment de sous-pression autour du talon arrière $M_U$ [N·m/m].
    pub mu_nm_par_m: f64,
    /// Facteur de sécurité au glissement `SF_slide` (`>= 1.2` requis) si `w_eff` fourni.
    pub sf_glissement: Option<f64>,
    /// Facteur de sécurité au renversement `SF_overturn` (`>= 1.2` requis) si `w_eff` fourni.
    pub sf_renversement: Option<f64>,
    /// Contrainte portante maximale au talon arrière $p_e$ [Pa] (`Eqs 4.18–4.19`) si stable.
    pub pe_talon_pa: Option<f64>,
}

fn resoudre_k_avec_g(t: f64, d: f64, g: f64) -> Result<f64, ErreurDomaine> {
    if !t.is_finite() || t <= 0.0 || !d.is_finite() || d <= 0.0 || !g.is_finite() || g <= 0.0 {
        return Err(ErreurDomaine::new(
            "CaissonDispersion",
            "T / d / g",
            t.min(d).min(g),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "T, d et g doivent être strictement positifs et finis.",
        ));
    }
    if (g - G).abs() < 1e-9 {
        return resoudre_k(t, d);
    }
    let omega2 = (2.0 * PI / t).powi(2);
    let mut lo = omega2 / g * 0.5;
    let mut hi = (omega2 / (g * d)).sqrt().max(lo * 2.0) * 2.0;
    while g * hi * (hi * d).tanh() < omega2 {
        hi *= 2.0;
    }
    while g * lo * (lo * d).tanh() > omega2 {
        lo *= 0.5;
    }
    for _ in 0..80 {
        let mid = 0.5 * (lo + hi);
        if g * mid * (mid * d).tanh() < omega2 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Ok(0.5 * (lo + hi))
}

/// Évalue les pressions trapézoïdales de Goda (2000), le choc impulsif de Takahashi (`delta1 = 20*delta11`),
/// les efforts globaux et les facteurs de sécurité d'un caisson vertical / composite.
///
/// Symétrie stricte : `F(-beta) == F(beta)`. Rejette $|\beta| > 90^\circ$ et toute géométrie incohérente.
///
/// Provenance : `[L: Goda 2000 Eqs 4.2–4.31 ; Takahashi 2002 ; CEM VI-5 Table VI-5-54]`.
pub fn goda_takahashi_caisson(p: &ParamsCaissonGoda) -> Result<ResultatCaissonGoda, ErreurDomaine> {
    if !p.h.is_finite() || p.h <= 0.0 || !p.d.is_finite() || p.d <= 0.0 || p.d > p.h {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "d / h (m)",
            p.d,
            (f64::MIN_POSITIVE, p.h.max(f64::MIN_POSITIVE)),
            "On doit avoir 0 < d <= h et finis.",
        ));
    }
    if !p.h_prime.is_finite() || p.h_prime <= 0.0 || p.h_prime > p.h {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "h' (m)",
            p.h_prime,
            (f64::MIN_POSITIVE, p.h),
            "Le tirant d'eau caisson h' doit satisfaire 0 < h' <= h.",
        ));
    }
    if !p.h_c.is_finite() || p.h_c < 0.0 || !p.largeur_b.is_finite() || p.largeur_b <= 0.0 {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "hc / B (m)",
            p.h_c.min(p.largeur_b),
            (0.0, f64::INFINITY),
            "La revanche hc >= 0 et largeur B > 0 doivent être finies.",
        ));
    }
    if !p.largeur_berme_bm.is_finite() || p.largeur_berme_bm < 0.0 {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "BM (m)",
            p.largeur_berme_bm,
            (0.0, f64::INFINITY),
            "La largeur de berme BM doit être >= 0 et finie.",
        ));
    }
    if !p.h_1_3.is_finite() || p.h_1_3 <= 0.0 || !p.periode.is_finite() || p.periode <= 0.0 {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "H1/3 / T",
            p.h_1_3.min(p.periode),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "H1/3 et T doivent être strictement positifs et finis.",
        ));
    }
    if !p.pente_fond.is_finite() || !(0.0..=0.5).contains(&p.pente_fond) {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "pente fond tan(theta)",
            p.pente_fond,
            (0.0, 0.5),
            "La pente de fond devant le caisson doit appartenir à [0, 0.5].",
        ));
    }
    if !p.beta_deg.is_finite() || p.beta_deg.abs() > 90.0 {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "angle beta (deg)",
            p.beta_deg,
            (-90.0, 90.0),
            "L'incidence sur caisson |beta| doit appartenir à [0°, 90°].",
        ));
    }
    if !p.lambda_1.is_finite()
        || p.lambda_1 <= 0.0
        || !p.lambda_2.is_finite()
        || p.lambda_2 <= 0.0
        || !p.lambda_3.is_finite()
        || p.lambda_3 <= 0.0
        || !p.rho_w.is_finite()
        || p.rho_w <= 0.0
        || !p.g.is_finite()
        || p.g <= 0.0
        || !p.mu_frottement.is_finite()
        || p.mu_frottement <= 0.0
    {
        return Err(ErreurDomaine::new(
            "GodaTakahashiCaisson",
            "constantes physiques",
            p.rho_w,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "lambda_i, rho_w, g et mu doivent être strictement positifs et finis.",
        ));
    }

    let k = resoudre_k_avec_g(p.periode, p.h, p.g)?;
    let l_onde = 2.0 * PI / k;
    let h_b = p.h + 5.0 * p.h_1_3 * p.pente_fond;
    let h_d = match p.h_d {
        Some(hd) => {
            if !hd.is_finite() || hd <= 0.0 {
                return Err(ErreurDomaine::new(
                    "GodaTakahashiCaisson",
                    "H_D (m)",
                    hd,
                    (f64::MIN_POSITIVE, f64::INFINITY),
                    "H_D fourni doit être strictement positif et fini.",
                ));
            }
            hd
        }
        None => 1.8 * p.h_1_3,
    };

    let ab = p.beta_deg.abs();
    let beta_eff_deg = if p.regle_moins_15_deg {
        (ab - 15.0).max(0.0)
    } else {
        ab
    };
    let br = beta_eff_deg.to_radians();

    // 2*pi*h/L = k*h et 4*pi*h/L = 2*k*h
    let two_pi_h_l = k * p.h;
    let four_pi_h_l = 2.0 * k * p.h;
    let ratio_sinh = if four_pi_h_l > 500.0 {
        0.0
    } else {
        four_pi_h_l / four_pi_h_l.sinh()
    };
    let inv_cosh_kh = if two_pi_h_l > 500.0 {
        0.0
    } else {
        1.0 / two_pi_h_l.cosh()
    };

    let alpha_1 = 0.6 + 0.5 * ratio_sinh * ratio_sinh;
    let alpha_2 = (((h_b - p.d) / (3.0 * h_b)) * (h_d / p.d).powi(2)).min(2.0 * p.d / h_d);
    let alpha_3 = 1.0 - (p.h_prime / p.h) * (1.0 - inv_cosh_kh);

    let alpha_i = if p.takahashi_impulsif && p.largeur_berme_bm > 0.0 {
        let a_i0 = (h_d / p.d).min(2.0);
        let d11 = 0.93 * (p.largeur_berme_bm / l_onde - 0.12) + 0.36 * (0.4 - p.d / p.h);
        let d22 = -0.36 * (p.largeur_berme_bm / l_onde - 0.12) + 0.93 * (0.4 - p.d / p.h);
        let d1 = if d11 <= 0.0 { 20.0 * d11 } else { 15.0 * d11 };
        let d2 = if d22 <= 0.0 { 4.9 * d22 } else { 3.0 * d22 };
        let a_i1 = if d2 <= 0.0 {
            (d2.cos() / d1.cosh()).max(0.0)
        } else {
            1.0 / (d1.cosh() * d2.cosh().sqrt())
        };
        (a_i0 * a_i1).max(0.0)
    } else {
        0.0
    };
    let alpha_star = if p.takahashi_impulsif && p.largeur_berme_bm > 0.0 {
        alpha_2.max(alpha_i)
    } else {
        alpha_2
    };

    let one_plus_cos = 1.0 + br.cos();
    let eta_star = 0.75 * one_plus_cos * p.lambda_1 * h_d;
    let hc_star = eta_star.min(p.h_c);

    let p1_pa = 0.5
        * one_plus_cos
        * (p.lambda_1 * alpha_1 + p.lambda_2 * alpha_star * br.cos().powi(2))
        * p.rho_w
        * p.g
        * h_d;
    let p2_pa = p1_pa * inv_cosh_kh;
    let p3_pa = p.lambda_3 * alpha_3 * p1_pa;
    let p4_pa = if eta_star > p.h_c {
        p1_pa * (1.0 - p.h_c / eta_star)
    } else {
        0.0
    };
    let pu_pa = 0.5 * one_plus_cos * p.lambda_3 * alpha_1 * alpha_3 * p.rho_w * p.g * h_d;

    let p_total_n_par_m = 0.5 * (p1_pa + p3_pa) * p.h_prime + 0.5 * (p1_pa + p4_pa) * hc_star;
    let u_total_n_par_m = 0.5 * pu_pa * p.largeur_b;
    let mp_nm_par_m = (1.0 / 6.0) * (2.0 * p1_pa + p3_pa) * p.h_prime.powi(2)
        + 0.5 * (p1_pa + p4_pa) * p.h_prime * hc_star
        + (1.0 / 6.0) * (p1_pa + 2.0 * p4_pa) * hc_star.powi(2);
    let mu_nm_par_m = (2.0 / 3.0) * u_total_n_par_m * p.largeur_b;

    let (sf_glissement, sf_renversement, pe_talon_pa) = if let Some(w_eff) = p.w_eff_n_par_m {
        if !w_eff.is_finite() || w_eff <= 0.0 {
            return Err(ErreurDomaine::new(
                "GodaTakahashiCaisson",
                "W_eff (N/m)",
                w_eff,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "Le poids déjaugé W_eff doit être strictement positif et fini.",
            ));
        }
        let tw = p.t_w.unwrap_or(0.5 * p.largeur_b);
        if !tw.is_finite() || tw <= 0.0 || tw > p.largeur_b {
            return Err(ErreurDomaine::new(
                "GodaTakahashiCaisson",
                "t_W (m)",
                tw,
                (f64::MIN_POSITIVE, p.largeur_b),
                "Le bras de levier t_W doit appartenir à (0, B].",
            ));
        }
        let we_prime = w_eff - u_total_n_par_m;
        let sf_g = p.mu_frottement * we_prime / p_total_n_par_m;
        let sf_r = (w_eff * tw - mu_nm_par_m) / mp_nm_par_m;
        let me = w_eff * tw - mu_nm_par_m - mp_nm_par_m;
        let pe = if we_prime > 0.0 && me > 0.0 {
            let te = me / we_prime;
            if te <= p.largeur_b / 3.0 {
                Some(2.0 * we_prime / (3.0 * te))
            } else {
                Some((2.0 * we_prime / p.largeur_b) * (2.0 - 3.0 * te / p.largeur_b))
            }
        } else {
            None
        };
        (Some(sf_g), Some(sf_r), pe)
    } else {
        (None, None, None)
    };

    Ok(ResultatCaissonGoda {
        longueur_onde: l_onde,
        h_b,
        beta_eff_deg,
        h_d,
        alpha_1,
        alpha_2,
        alpha_i,
        alpha_star,
        alpha_3,
        eta_star,
        p1_pa,
        p2_pa,
        p3_pa,
        p4_pa,
        pu_pa,
        p_total_n_par_m,
        u_total_n_par_m,
        mp_nm_par_m,
        mu_nm_par_m,
        sf_glissement,
        sf_renversement,
        pe_talon_pa,
    })
}

/// Facteur de réduction de poussée totale de Battjes (1982) sur un caisson de longueur $L_c$
/// sous incidence $\beta$ (`[L: HR SR465 Eq 2.9 p.7]`).
///
/// Provenance : `[L: HR Wallingford SR465 Eq 2.9 p.7]` (mise en garde Franco : ne pas cumuler sans validation).
pub fn facteur_longueur_battjes_caisson(
    beta_deg: f64,
    l_caisson: f64,
    l_onde: f64,
) -> Result<f64, ErreurDomaine> {
    if !beta_deg.is_finite() || beta_deg.abs() > 90.0 {
        return Err(ErreurDomaine::new(
            "BattjesCaisson (SR465 2.9)",
            "beta (deg)",
            beta_deg,
            (-90.0, 90.0),
            "Angle |beta| doit appartenir à [0°, 90°].",
        ));
    }
    if !l_caisson.is_finite() || l_caisson <= 0.0 || !l_onde.is_finite() || l_onde <= 0.0 {
        return Err(ErreurDomaine::new(
            "BattjesCaisson (SR465 2.9)",
            "L_c / L (m)",
            l_caisson.min(l_onde),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "L_c et L doivent être strictement positifs et finis.",
        ));
    }
    let arg = PI * beta_deg.abs().to_radians().sin() * (l_caisson / l_onde);
    if arg < 1e-12 {
        Ok(1.0)
    } else {
        Ok((arg.sin() / arg).abs())
    }
}

/// Choix de la profondeur où évaluer le nombre d'onde $k$ dans Tanimoto oblique.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VarianteLongueurTanimoto {
    /// `CIRIA C683 Eq (5.189) p.625` : $k = 2\pi / L_p(T_p, h_{\text{pied}})$.
    CiriaLpProfondeurPied,
    /// `Goda (2000) Eqs (4.35–4.36) p.162–163` : $k = 2\pi / L'(T, h'_{\text{berme}})$.
    GodaLpCreteBerme,
}

/// Résultat du dimensionnement de berme de pied devant caisson selon Tanimoto / Takahashi.
///
/// Provenance : `[L: CIRIA C683 Eq 5.189 p.625 ; Goda 2000 Eqs 4.35–4.38 pp.162–163]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResultatBermeTanimoto {
    /// Nombre d'onde $k$ utilisé [rad/m].
    pub nombre_onde_k: f64,
    pub kappa_1: f64,
    pub kappa_2: f64,
    pub kappa: f64,
    /// Nombre de stabilité $N_s = H_s / (\Delta D_{n50}) \ge 1.8$ [-].
    pub nombre_stabilite_ns: f64,
    /// Diamètre nominal requis $D_{n50}$ [m].
    pub dn50_m: f64,
    /// Masse médiane requise $M_{50} = \rho_r D_{n50}^3$ [kg].
    pub masse_m50_kg: f64,
    /// Abscisse $x \in [0, B_B]$ retenue depuis la paroi du caisson [m].
    pub abscisse_x_m: f64,
}

/// Évalue Tanimoto (1983) / Takahashi (1990) directement à partir de $k$ et d'une abscisse $x$
/// (utile aussi pour reproduire `CIRIA Box 5.22` avec $k$ imposé).
///
/// Provenance : `[L: CIRIA C683 Eq 5.189 & Box 5.22 pp.625–626 ; Goda 2000 Eqs 4.35–4.36]`.
pub fn tanimoto_berme_depuis_k(
    hs: f64,
    h_prime_berme: f64,
    abscisse_x_m: f64,
    nombre_onde_k: f64,
    beta_deg: f64,
    rho_roche: f64,
    rho_w: f64,
) -> Result<ResultatBermeTanimoto, ErreurDomaine> {
    if !hs.is_finite()
        || hs <= 0.0
        || !h_prime_berme.is_finite()
        || h_prime_berme <= 0.0
        || !abscisse_x_m.is_finite()
        || abscisse_x_m < 0.0
        || !nombre_onde_k.is_finite()
        || nombre_onde_k <= 0.0
    {
        return Err(ErreurDomaine::new(
            "Tanimoto (CIRIA 5.189)",
            "Hs / h' / x / k",
            hs.min(h_prime_berme).min(nombre_onde_k),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "Hs, h', k > 0 et x >= 0 doivent être finis.",
        ));
    }
    if !beta_deg.is_finite() || beta_deg.abs() > 90.0 {
        return Err(ErreurDomaine::new(
            "Tanimoto (CIRIA 5.189)",
            "beta (deg)",
            beta_deg,
            (-90.0, 90.0),
            "L'incidence |beta| doit appartenir à [0°, 90°].",
        ));
    }
    if !rho_roche.is_finite() || !rho_w.is_finite() || rho_w <= 0.0 || rho_roche <= rho_w {
        return Err(ErreurDomaine::new(
            "Tanimoto (CIRIA 5.189)",
            "rho_roche / rho_w",
            rho_roche - rho_w,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La masse volumique de la roche doit excéder rho_w > 0.",
        ));
    }

    let br = beta_deg.abs().to_radians();
    let two_khp = 2.0 * nombre_onde_k * h_prime_berme;
    let kappa_1 = if two_khp > 500.0 {
        0.0
    } else {
        two_khp / two_khp.sinh()
    };
    let arg = nombre_onde_k * abscisse_x_m * br.cos();
    let kappa_2 = (0.45 * br.sin().powi(2) * arg.cos().powi(2))
        .max(br.cos().powi(2) * arg.sin().powi(2));
    let kappa = kappa_1 * kappa_2;

    let ns = if kappa <= 1e-12 {
        // À un nœud nul (kappa -> 0), pas de vitesse horizontale oscillatoire ; plancher théorique illimité -> Ns très grand
        1e6
    } else {
        let a = (1.0 - kappa) / kappa.cbrt();
        let hr = h_prime_berme / hs;
        let val = 1.3 * a * hr + 1.8 * (-1.5 * a * (1.0 - kappa) * hr).exp();
        val.max(1.8)
    };

    let delta = rho_roche / rho_w - 1.0;
    let dn50_m = hs / (delta * ns);
    let masse_m50_kg = rho_roche * dn50_m.powi(3);

    Ok(ResultatBermeTanimoto {
        nombre_onde_k,
        kappa_1,
        kappa_2,
        kappa,
        nombre_stabilite_ns: ns,
        dn50_m,
        masse_m50_kg,
        abscisse_x_m,
    })
}

/// Dimensionnement complet de la berme de pied devant caisson :
/// - si `optimiser_sur_largeur == false`, évalue en bord extérieur de berme $x = B_B$ (`CIRIA Eq 5.189`) ;
/// - si `optimiser_sur_largeur == true`, balaie $x \in [0, B_B]$ (`200` points) et retient la position
///   critique donnant le plus petit $N_s$ (masse maximale, `Goda Eqs 4.35–4.36`).
///
/// Provenance : `[L: CIRIA C683 Eq 5.189 p.625 ; Goda 2000 Eqs 4.35–4.36 pp.162–163]`.
#[allow(clippy::too_many_arguments)]
pub fn tanimoto_berme_oblique(
    hs: f64,
    tp: f64,
    h_pied: f64,
    h_prime_berme: f64,
    b_berme: f64,
    beta_deg: f64,
    rho_roche: f64,
    rho_w: f64,
    variante: VarianteLongueurTanimoto,
    optimiser_sur_largeur: bool,
) -> Result<ResultatBermeTanimoto, ErreurDomaine> {
    if !h_pied.is_finite()
        || h_pied <= 0.0
        || !h_prime_berme.is_finite()
        || h_prime_berme <= 0.0
        || h_prime_berme > h_pied
        || !b_berme.is_finite()
        || b_berme <= 0.0
    {
        return Err(ErreurDomaine::new(
            "TanimotoOblique",
            "h' / h / BB (m)",
            h_prime_berme,
            (f64::MIN_POSITIVE, h_pied.max(f64::MIN_POSITIVE)),
            "On exige 0 < h' <= h_pied et BB > 0 finis.",
        ));
    }
    let prof_k = match variante {
        VarianteLongueurTanimoto::CiriaLpProfondeurPied => h_pied,
        VarianteLongueurTanimoto::GodaLpCreteBerme => h_prime_berme,
    };
    let k = resoudre_k(tp, prof_k)?;
    if !optimiser_sur_largeur {
        return tanimoto_berme_depuis_k(hs, h_prime_berme, b_berme, k, beta_deg, rho_roche, rho_w);
    }

    let n_scan = 200_usize;
    let mut pire = tanimoto_berme_depuis_k(hs, h_prime_berme, b_berme, k, beta_deg, rho_roche, rho_w)?;
    for i in 0..=n_scan {
        let x = b_berme * (i as f64) / (n_scan as f64);
        let cand = tanimoto_berme_depuis_k(hs, h_prime_berme, x, k, beta_deg, rho_roche, rho_w)?;
        if cand.nombre_stabilite_ns < pire.nombre_stabilite_ns {
            pire = cand;
        }
    }
    Ok(pire)
}

/// Formulation de Madrigal & Valdés (1995) pour la stabilité des enrochements de berme :
/// $$\frac{H_s}{\Delta D_{n50}} = \left(5.8\,\frac{h'}{h_m} - 0.6\right) N_{od}^{0.19}$$
///
/// Domaine validé `CIRIA Eq (5.190)` : $0.5 \le h'/h_m \le 0.8$ et $0.1 \le N_{od} \le 5.0$.
///
/// Provenance : `[L: CIRIA C683 Eq 5.190 p.626]`.
pub fn madrigal_valdes_berme(
    hs: f64,
    h_m: f64,
    h_prime_berme: f64,
    n_od: f64,
    rho_roche: f64,
    rho_w: f64,
) -> Result<(f64, f64, f64), ErreurDomaine> {
    if !hs.is_finite() || hs <= 0.0 || !h_m.is_finite() || h_m <= 0.0 || !h_prime_berme.is_finite() {
        return Err(ErreurDomaine::new(
            "MadrigalValdes (5.190)",
            "Hs / hm",
            hs.min(h_m),
            (f64::MIN_POSITIVE, f64::INFINITY),
            "Hs et hm doivent être strictement positifs et finis.",
        ));
    }
    let ratio = h_prime_berme / h_m;
    if !(0.5..=0.8).contains(&ratio) {
        return Err(ErreurDomaine::new(
            "MadrigalValdes (5.190)",
            "h'/hm",
            ratio,
            (0.5, 0.8),
            "Madrigal & Valdés Eq (5.190) est borné à 0.5 <= h'/hm <= 0.8.",
        ));
    }
    if !n_od.is_finite() || !(0.1..=5.0).contains(&n_od) {
        return Err(ErreurDomaine::new(
            "MadrigalValdes (5.190)",
            "Nod",
            n_od,
            (0.1, 5.0),
            "Le paramètre de dommage Nod doit appartenir à [0.1, 5.0].",
        ));
    }
    if !rho_roche.is_finite() || !rho_w.is_finite() || rho_w <= 0.0 || rho_roche <= rho_w {
        return Err(ErreurDomaine::new(
            "MadrigalValdes (5.190)",
            "rho_roche / rho_w",
            rho_roche - rho_w,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "rho_roche doit dépasser rho_w > 0.",
        ));
    }
    let ns = (5.8 * ratio - 0.6) * n_od.powf(0.19);
    let delta = rho_roche / rho_w - 1.0;
    let dn50 = hs / (delta * ns);
    let m50_kg = rho_roche * dn50.powi(3);
    Ok((ns, dn50, m50_kg))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reproduction_goda_exemple_4_1() {
        let mut p = ParamsCaissonGoda::standard(10.1, 5.6, 7.1, 3.4, 15.0, 0.0, 5.8, 11.4, 0.01, 15.0);
        p.h_d = Some(8.0);
        p.rho_w = 1030.0;
        p.g = 9.80;
        p.regle_moins_15_deg = false;
        p.takahashi_impulsif = false;

        let r = goda_takahashi_caisson(&p).unwrap();
        assert!((r.alpha_1 - 0.92042).abs() < 1e-3);
        assert!((r.alpha_2 - 0.31362).abs() < 1e-3);
        assert!((r.alpha_3 - 0.89305).abs() < 1e-3);
        assert!((r.eta_star - 11.796).abs() < 5e-2);
        assert!((r.p1_pa / 1000.0 - 96.29).abs() < 0.2);
        assert!((r.p3_pa / 1000.0 - 85.99).abs() < 0.2);
        assert!((r.p4_pa / 1000.0 - 68.53).abs() < 0.2);
        assert!((r.pu_pa / 1000.0 - 65.25).abs() < 0.2);
        assert!((r.p_total_n_par_m / 1000.0 - 927.26).abs() < 1.5);
        assert!((r.u_total_n_par_m / 1000.0 - 489.34).abs() < 1.0);
        assert!((r.mp_nm_par_m / 1000.0 - 4779.3).abs() < 10.0);
        assert!((r.mu_nm_par_m / 1000.0 - 4893.4).abs() < 10.0);
    }

    #[test]
    fn reproduction_goda_exemple_4_3_takahashi() {
        let mut p = ParamsCaissonGoda::standard(10.1, 5.6, 7.1, 3.4, 15.0, 8.0, 5.8, 11.4, 0.01, 0.0);
        p.h_d = Some(8.0);
        p.rho_w = 1030.0;
        p.g = 9.80;
        let r = goda_takahashi_caisson(&p).unwrap();
        assert!((r.alpha_i - 0.320415).abs() < 5e-3);
        assert!(r.alpha_i > r.alpha_2);
        assert!((r.alpha_star - r.alpha_i).abs() < 1e-12);
    }

    #[test]
    fn fixtures_wave2_caisson_pulsant_et_impulsif() {
        let mut p0 = ParamsCaissonGoda::standard(16.0, 11.0, 12.0, 4.0, 16.0, 6.0, 5.2, 11.0, 0.02, 0.0);
        p0.h_d = Some(9.36);
        p0.w_eff_n_par_m = Some(2200.0e3);
        let r0 = goda_takahashi_caisson(&p0).unwrap();
        assert!((r0.longueur_onde - 125.5096).abs() < 1e-3);
        assert!((r0.alpha_1 - 0.82641).abs() < 1e-4);
        assert!((r0.alpha_2 - 0.08064).abs() < 1e-4);
        assert!((r0.alpha_i - 0.02119).abs() < 1e-4);
        assert!((r0.p1_pa / 1000.0 - 85.340).abs() < 5e-2);
        assert!((r0.p_total_n_par_m / 1000.0 - 1219.734).abs() < 0.2);
        assert!((r0.u_total_n_par_m / 1000.0 - 504.091).abs() < 0.1);
        assert!((r0.sf_glissement.unwrap() - 0.8342).abs() < 1e-3);
        assert!((r0.sf_renversement.unwrap() - 1.2445).abs() < 1e-3);
        assert!((r0.pe_talon_pa.unwrap() / 1000.0 - 798.578).abs() < 1.0);

        let mut p30 = p0;
        p30.beta_deg = 30.0;
        let r30 = goda_takahashi_caisson(&p30).unwrap();
        assert!((r30.beta_eff_deg - 15.0).abs() < 1e-12);
        assert!((r30.p1_pa / 1000.0 - 83.386).abs() < 5e-2);
        assert!((r30.sf_glissement.unwrap() - 0.8587).abs() < 1e-3);
        assert!((r30.sf_renversement.unwrap() - 1.2848).abs() < 1e-3);

        // Symétrie beta <-> -beta
        let mut pm30 = p0;
        pm30.beta_deg = -30.0;
        let rm30 = goda_takahashi_caisson(&pm30).unwrap();
        assert!((r30.p_total_n_par_m - rm30.p_total_n_par_m).abs() < 1e-9);

        // Impulsif fort
        let mut imp = ParamsCaissonGoda::standard(15.0, 5.0, 6.0, 4.5, 14.0, 15.0, 5.0, 11.0, 0.02, 0.0);
        imp.h_d = Some(8.5);
        imp.w_eff_n_par_m = Some(1800.0e3);
        let ri = goda_takahashi_caisson(&imp).unwrap();
        assert!((ri.alpha_i - 1.56099).abs() < 1e-3);
        assert!((ri.p1_pa / 1000.0 - 205.068).abs() < 0.2);
        assert!((ri.p_total_n_par_m / 1000.0 - 1931.834).abs() < 0.5);
        assert!((ri.sf_glissement.unwrap() - 0.4180).abs() < 1e-3);
    }

    #[test]
    fn tanimoto_oblique_djen_djen_et_box_5_22() {
        let r0 = tanimoto_berme_oblique(
            5.2,
            11.0,
            16.0,
            11.0,
            6.0,
            0.0,
            2650.0,
            1025.0,
            VarianteLongueurTanimoto::CiriaLpProfondeurPied,
            false,
        )
        .unwrap();
        assert!((r0.kappa_2 - 0.08754).abs() < 2e-4);
        assert!((r0.nombre_stabilite_ns - 6.13472).abs() < 2e-3);
        assert!((r0.masse_m50_kg / 1000.0 - 0.405).abs() < 2e-3);

        let r60 = tanimoto_berme_oblique(
            5.2,
            11.0,
            16.0,
            11.0,
            6.0,
            60.0,
            2650.0,
            1025.0,
            VarianteLongueurTanimoto::CiriaLpProfondeurPied,
            false,
        )
        .unwrap();
        assert!((r60.kappa_2 - 0.32994).abs() < 5e-4);
        assert!((r60.nombre_stabilite_ns - 3.22678).abs() < 2e-3);
        assert!((r60.masse_m50_kg / 1000.0 - 2.783).abs() < 1e-2);

        // Symétrie oblique
        let rm60 = tanimoto_berme_oblique(
            5.2,
            11.0,
            16.0,
            11.0,
            6.0,
            -60.0,
            2650.0,
            1025.0,
            VarianteLongueurTanimoto::CiriaLpProfondeurPied,
            false,
        )
        .unwrap();
        assert!((r60.masse_m50_kg - rm60.masse_m50_kg).abs() < 1e-9);

        // Optimisation sur 0 <= x <= 6m (Goda / Tanimoto)
        let r60_opt = tanimoto_berme_oblique(
            5.2,
            11.0,
            16.0,
            11.0,
            6.0,
            60.0,
            2650.0,
            1025.0,
            VarianteLongueurTanimoto::CiriaLpProfondeurPied,
            true,
        )
        .unwrap();
        assert!((r60_opt.nombre_stabilite_ns - 3.18607).abs() < 2e-3);
        assert!((r60_opt.masse_m50_kg / 1000.0 - 2.891).abs() < 1e-2);

        // Variante Goda (4.35-4.36) avec L'(h')
        let g60 = tanimoto_berme_oblique(
            5.2,
            11.0,
            16.0,
            11.0,
            6.0,
            60.0,
            2650.0,
            1025.0,
            VarianteLongueurTanimoto::GodaLpCreteBerme,
            false,
        )
        .unwrap();
        assert!((g60.masse_m50_kg / 1000.0 - 2.447).abs() < 1e-2);

        // Exact Box 5.22 avec Hs=2 m, h'=3 m, hm=5 m, BB=4 m, k=0.1, Delta=1.65
        let b_tan = tanimoto_berme_depuis_k(2.0, 3.0, 4.0, 0.1, 0.0, 2650.0, 1000.0).unwrap();
        assert!((b_tan.nombre_stabilite_ns - 3.2729).abs() < 1e-3);
        assert!((b_tan.dn50_m - 0.3703).abs() < 1e-3);
        let (ns_mad, dn_mad, _) = madrigal_valdes_berme(2.0, 5.0, 3.0, 0.5, 2650.0, 1000.0).unwrap();
        assert!((ns_mad - 2.5246).abs() < 1e-3);
        assert!((dn_mad - 0.4801).abs() < 1e-3);
    }

    #[test]
    fn domaine_negatif_caisson_et_berme() {
        let mut p = ParamsCaissonGoda::standard(10.0, 12.0, 8.0, 3.0, 12.0, 5.0, 4.0, 10.0, 0.02, 0.0);
        assert!(goda_takahashi_caisson(&p).is_err()); // d > h
        p.d = 6.0;
        p.beta_deg = 95.0;
        assert!(goda_takahashi_caisson(&p).is_err());
        assert!(facteur_longueur_battjes_caisson(91.0, 20.0, 100.0).is_err());
        assert!(madrigal_valdes_berme(2.0, 10.0, 3.0, 0.5, 2650.0, 1025.0).is_err()); // h'/hm = 0.3 < 0.5
        assert!(madrigal_valdes_berme(2.0, 5.0, 3.0, 6.0, 2650.0, 1025.0).is_err()); // Nod = 6 > 5
    }
}
