//! Théorie non-linéaire de fonction de courant de Dean (*Stream Function*, Rienecker & Fenton 1981)
//! et critères de validité / déferlement associés.
//!
//! Ce module étend [`crate::houle`] et [`crate::cinematique`] pour les régimes où la théorie
//! linéaire d'Airy diverge ($U_R \ge 5\text{–}26$ ou forte cambrure $H/d$).

use crate::G;
use crate::erreur::ErreurDomaine;
use crate::houle::{longueur_onde, nombre_ursell, resoudre_k};
use std::f64::consts::PI;

/// Masse volumique standard de l'eau de mer ($\text{kg/m}^3$) utilisée par défaut pour la pression totale.
pub const RHO_EAU_MER: f64 = 1025.0;

/// Théorie de houle recommandée selon le diagramme de Le Méhauté et Fenton & McKee (1990).
///
/// Provenance : `[L: CEM Part II Ch. 1 Fig II-1-20 p.II-1-47 ; Eq II-1-104 p.II-1-52]`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TheorieVague {
    /// Houle d'Airy (linéaire) valide sous $< 1\%$ sur la célérité ($U_R < 5$ et seuil `II-1-112`).
    Airy,
    /// Régime de Stokes d'ordres supérieurs ($U_R < 26$ sous la courbe de Fenton–McKee).
    StokesOrdresSuperieurs,
    /// Régime cnoïdal (au-dessus de `II-1-104` et $U_R \ge 26$) — utiliser `SolutionDean`.
    Cnoide,
    /// Domaine fortement non-linéaire couvert sans couture par la fonction de courant de Dean.
    FonctionCourantDean,
}

/// Diagnostic de domaine et de sélection de théorie de houle.
///
/// Provenance : `[L: CEM Part II Ch. 1 Eqs II-1-104, II-1-112, Fig II-1-20]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DiagnosticFentonMcKee {
    /// Nombre d'Ursell $U_R = H L^2 / d^3$ [-].
    pub ursell: f64,
    /// Longueur d'onde linéaire $L_{\text{lin}}$ [m].
    pub l_lin: f64,
    /// Rapport $L_{\text{lin}} / d$ [-].
    pub ratio_l_d: f64,
    /// Seuil de Fenton & McKee `Eq (II-1-104)` : $21.5 \exp(-1.87 H/d)$ [-].
    pub seuil_fenton_mckee: f64,
    /// Indique si un avertissement de non-linéarité doit être émis ($U_R \ge 5$, $H/d \ge 0.15$ ou $H/(gT^2) \ge 0.008$).
    pub avis_non_lineaire: bool,
    /// Indique si la théorie linéaire dépasse sa borne stricte ($U_R \ge 26$ ou `II-1-112`).
    pub bascule_non_lineaire_obligatoire: bool,
    /// Théorie recommandée pour la cinématique.
    pub theorie_recommandee: TheorieVague,
}

/// Cinématique et pression eulériennes exactes issues de la fonction de courant de Dean.
///
/// Convention de repère identique à [`crate::cinematique`] : $z = 0$ au SWL, positif vers le haut
/// ($-d \le z \le \eta$), et $s = z + d \ge 0$ au-dessus du fond.
///
/// Provenance : `[L: CEM Part II Ch. 1 Eqs II-1-106 à II-1-111 pp.II-1-53..54]`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CinematiqueDean {
    /// Élévation locale de la surface libre $\eta(x,t)$ [m].
    pub eta: f64,
    /// Vitesse horizontale dans le repère fixe (sans courant net moyen pour `u_E = 0`) [m/s].
    pub u_fixe: f64,
    /// Vitesse horizontale dans le repère mobile se déplaçant à $c$ [m/s].
    pub u_mobile: f64,
    /// Vitesse verticale $w$ [m/s].
    pub w: f64,
    /// Dérivée temporelle locale eulérienne $\partial u / \partial t = -c\,\partial u / \partial x$ [m/s²].
    pub du_dt: f64,
    /// Gradient horizontal $\partial u / \partial x$ [s⁻¹].
    pub du_dx: f64,
    /// Gradient vertical $\partial u / \partial z$ [s⁻¹].
    pub du_dz: f64,
    /// Accélération totale horizontale (convective + locale) $a_x = u_{\text{mob}}\partial_x u + w\partial_z u$ [m/s²].
    pub ax: f64,
    /// Accélération totale verticale $a_z = u_{\text{mob}}\partial_z u - w\partial_x u$ [m/s²].
    pub az: f64,
    /// Pression totale manométrique $p(x,z,t)$ [Pa] ($= 0$ à la surface libre $z = \eta$).
    pub pression_totale: f64,
    /// Pression dynamique $p_{\text{tot}} + \rho_w g z$ [Pa].
    pub pression_dynamique: f64,
}

/// Solution complète de fonction de courant de Dean d'ordre $N$ (Rienecker & Fenton 1981).
///
/// Provenance : `[L: CEM Part II Ch. 1 Eqs II-1-99 à II-1-111 pp.II-1-51..54]`.
#[derive(Debug, Clone, PartialEq)]
pub struct SolutionDean {
    /// Hauteur crête-à-creux $H$ [m].
    pub hauteur: f64,
    /// Période $T$ [s].
    pub periode: f64,
    /// Profondeur d'eau $d$ [m].
    pub profondeur: f64,
    /// Courant eulérien moyen imposé $u_E$ [m/s] ($0$ par défaut : 1ère définition de Stokes).
    pub courant_eulerien: f64,
    /// Ordre de troncature harmonique $N$ ($N \in [2, 40]$).
    pub ordre_n: usize,
    /// Nombre d'onde non-linéaire $k$ [rad/m].
    pub nombre_onde: f64,
    /// Longueur d'onde non-linéaire $L = 2\pi / k$ [m].
    pub longueur_onde: f64,
    /// Célérité de phase $c = L / T$ [m/s].
    pub celerite: f64,
    /// Débit volumique constant dans le repère mobile $Q = -\psi(x, \eta)$ [m²/s].
    pub debit_q: f64,
    /// Constante de Bernoulli à la surface libre $R$ [m²/s²].
    pub constante_bernoulli_r: f64,
    /// Coefficients sans dimension $B_1, \dots, B_N$ de la fonction de courant `Eq (II-1-103)`.
    pub b_coeffs: Vec<f64>,
    /// Élévations $\eta_0, \dots, \eta_N$ aux $N+1$ nœuds de collocation $\theta_m = m\pi/N$ [m].
    pub eta_noeuds: Vec<f64>,
    /// Coefficients cosinus $a_1, \dots, a_N$ de la série de Fourier de $\eta(\theta)$ [m].
    pub a_eta_coeffs: Vec<f64>,
    /// Norme infinie normalisée du résidu des $2N+4$ équations de collocation [-].
    pub residu_normalise: f64,
}

fn valider_positif(
    modele: &'static str,
    grandeur: &'static str,
    val: f64,
    raison: &'static str,
) -> Result<f64, ErreurDomaine> {
    if !val.is_finite() || val <= 0.0 {
        return Err(ErreurDomaine::new(
            modele,
            grandeur,
            val,
            (f64::MIN_POSITIVE, f64::INFINITY),
            raison,
        ));
    }
    Ok(val)
}

/// Diagnostique la validité de la théorie linéaire d'Airy, le nombre d'Ursell et la partition
/// Stokes / Cnoïdal de Fenton & McKee (1990).
///
/// Provenance : `[L: CEM Part II Ch. 1 Fig II-1-20 p.II-1-47 ; Eqs II-1-104, II-1-112 pp.II-1-52..55]`.
pub fn diagnostiquer_regime(
    hauteur: f64,
    periode: f64,
    profondeur: f64,
) -> Result<DiagnosticFentonMcKee, ErreurDomaine> {
    valider_positif(
        "DiagnosticFentonMcKee",
        "hauteur H (m)",
        hauteur,
        "La hauteur de vague H doit être strictement positive et finie.",
    )?;
    valider_positif(
        "DiagnosticFentonMcKee",
        "periode T (s)",
        periode,
        "La période T doit être strictement positive et finie.",
    )?;
    valider_positif(
        "DiagnosticFentonMcKee",
        "profondeur d (m)",
        profondeur,
        "La profondeur d doit être strictement positive et finie.",
    )?;

    let k_lin = resoudre_k(periode, profondeur)?;
    let l_lin = longueur_onde(k_lin);
    let u_r = nombre_ursell(hauteur, l_lin, profondeur);
    let ratio_h_d = hauteur / profondeur;
    let ratio_l_d = l_lin / profondeur;
    let seuil_fm = 21.5 * (-1.87 * ratio_h_d).exp();
    let limite_airy_stokes = 0.30 * (k_lin * profondeur).tanh().powi(2);

    let avis_non_lineaire =
        u_r >= 5.0 || ratio_h_d >= 0.15 || (hauteur / (G * periode * periode)) >= 0.008;
    let bascule_non_lineaire_obligatoire = u_r >= 26.0 || ratio_h_d > limite_airy_stokes;

    let theorie_recommandee = if u_r < 5.0 && ratio_h_d <= limite_airy_stokes {
        TheorieVague::Airy
    } else if u_r < 26.0 && ratio_l_d <= seuil_fm {
        TheorieVague::StokesOrdresSuperieurs
    } else if ratio_l_d > seuil_fm {
        TheorieVague::Cnoide
    } else {
        TheorieVague::FonctionCourantDean
    };

    Ok(DiagnosticFentonMcKee {
        ursell: u_r,
        l_lin,
        ratio_l_d,
        seuil_fenton_mckee: seuil_fm,
        avis_non_lineaire,
        bascule_non_lineaire_obligatoire,
        theorie_recommandee,
    })
}

/// Critère de déferlement de Miche (1944) sur la **longueur d'onde locale réelle** $L(T,d)$ :
/// $$H_{\max,\text{Miche}} = 0.142\,L\,\tanh\!\left(\frac{2\pi d}{L}\right)$$
///
/// Interdit strictement le remplacement fautif de $L$ par $L_0 = gT^2/(2\pi)$ ou l'usage du
/// coefficient dérivé erroné `0.1684`.
///
/// Provenance : `[L: CEM Part II Ch. 1 Eq II-1-72 p.II-1-34]`.
pub fn hauteur_max_miche(l_locale: f64, profondeur: f64) -> Result<f64, ErreurDomaine> {
    valider_positif(
        "Miche (II-1-72)",
        "longueur d'onde locale L (m)",
        l_locale,
        "La longueur d'onde locale L doit être strictement positive et finie.",
    )?;
    valider_positif(
        "Miche (II-1-72)",
        "profondeur d (m)",
        profondeur,
        "La profondeur d doit être strictement positive et finie.",
    )?;
    let k = 2.0 * PI / l_locale;
    Ok(0.142 * l_locale * (k * profondeur).tanh())
}

/// Limite supérieure rationnelle de vague non déferlée de Fenton :
/// $$\frac{H_{\max}}{d} = \frac{0.141063\,(L/d) + 0.0095721\,(L/d)^2 + 0.0077829\,(L/d)^3}{1 + 0.0788340\,(L/d) + 0.0317567\,(L/d)^2 + 0.0093407\,(L/d)^3}$$
///
/// Provenance : `[L: CEM Part II Ch. 1 Eq II-1-105 p.II-1-53]`.
pub fn hauteur_max_fenton(l_onde: f64, profondeur: f64) -> Result<f64, ErreurDomaine> {
    valider_positif(
        "Fenton (II-1-105)",
        "longueur d'onde L (m)",
        l_onde,
        "La longueur d'onde L doit être strictement positive et finie.",
    )?;
    valider_positif(
        "Fenton (II-1-105)",
        "profondeur d (m)",
        profondeur,
        "La profondeur d doit être strictement positive et finie.",
    )?;
    let ld = l_onde / profondeur;
    let ld2 = ld * ld;
    let ld3 = ld2 * ld;
    let num = 0.141063 * ld + 0.0095721 * ld2 + 0.0077829 * ld3;
    let den = 1.0 + 0.0788340 * ld + 0.0317567 * ld2 + 0.0093407 * ld3;
    Ok(profondeur * (num / den))
}

#[inline]
fn hyper_ratio_norm(jk: f64, s: f64, d: f64) -> Result<(f64, f64), ErreurDomaine> {
    // s = z + d >= 0, donc jk*(s - d) = jk*z. Évite tout débordement sinh(jkd)/cosh(jkd).
    let a = jk * (s - d);
    let b = -jk * (s + d);
    let c = -2.0 * jk * d;
    if a > 700.0 {
        return Err(ErreurDomaine::new(
            "DeanStreamFunction",
            "jk*eta",
            a,
            (-700.0, 700.0),
            "Argument exponentiel hors plage f64 dans l'évaluation de fonction de courant.",
        ));
    }
    let ea = a.exp();
    let eb = b.exp();
    let denom = 1.0 + c.exp();
    let cosh_r = (ea + eb) / denom;
    let sinh_r = (ea - eb) / denom;
    Ok((cosh_r, sinh_r))
}

fn resoudre_systeme_lineaire(mut a: Vec<Vec<f64>>, mut b: Vec<f64>) -> Result<Vec<f64>, ()> {
    let n = b.len();
    for col in 0..n {
        let mut pivot_row = col;
        let mut max_val = a[col][col].abs();
        for (row, r_vec) in a.iter().enumerate().skip(col + 1) {
            let v = r_vec[col].abs();
            if v > max_val {
                max_val = v;
                pivot_row = row;
            }
        }
        if !max_val.is_finite() || max_val < 1e-18 {
            return Err(());
        }
        if pivot_row != col {
            a.swap(col, pivot_row);
            b.swap(col, pivot_row);
        }
        let inv_diag = 1.0 / a[col][col];
        for row in (col + 1)..n {
            let factor = a[row][col] * inv_diag;
            if factor != 0.0 {
                for j in col..n {
                    a[row][j] -= factor * a[col][j];
                }
                b[row] -= factor * b[col];
            }
        }
    }
    let mut x = vec![0.0; n];
    for i in (0..n).rev() {
        let mut sum = b[i];
        for j in (i + 1)..n {
            sum -= a[i][j] * x[j];
        }
        x[i] = sum / a[i][i];
        if !x[i].is_finite() {
            return Err(());
        }
    }
    Ok(x)
}

#[allow(clippy::too_many_arguments)]
fn evaluer_residu_dean(
    x: &[f64],
    n: usize,
    h_target: f64,
    omega: f64,
    d: f64,
    u_e: f64,
    cos_t: &[Vec<f64>],
    sin_t: &[Vec<f64>],
) -> Result<Vec<f64>, ErreurDomaine> {
    let dim = 2 * n + 4;
    let k = x[0];
    let q = x[1];
    let r = x[2];
    if !k.is_finite() || k <= 0.0 {
        return Err(ErreurDomaine::new(
            "DeanStreamFunction",
            "nombre d'onde k",
            k,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "Nombre d'onde non positif pendant la résolution de Dean.",
        ));
    }
    let c = omega / k;
    let u_bar = c - u_e;
    let coef_psi = (G / (k * k * k)).sqrt();
    let coef_u = (G / k).sqrt();
    let b = &x[3..3 + n];
    let eta = &x[3 + n..dim];

    let scale_h = h_target.max(1e-6);
    let scale_kbc = (c.abs() * d).max(G.sqrt() * d.powf(1.5));
    let scale_dbc = G * d;

    let mut res = vec![0.0; dim];
    // 1) Contrainte de hauteur creux-crête
    res[0] = (eta[0] - eta[n] - h_target) / scale_h;

    // 2) Moyenne nulle de la surface libre (règle des trapèzes sur [0, pi])
    let mut mean_eta = 0.5 * eta[0] + 0.5 * eta[n];
    for eta_m in &eta[1..n] {
        mean_eta += *eta_m;
    }
    res[1] = (mean_eta / (n as f64)) / scale_h;

    // 3) & 4) Conditions cinématique (KBC) et dynamique de Bernoulli (DBC) aux N+1 nœuds
    for m in 0..=n {
        let s_m = eta[m] + d;
        if !s_m.is_finite() || s_m <= 1e-6 * d {
            return Err(ErreurDomaine::new(
                "DeanStreamFunction",
                "profondeur locale eta+d (m)",
                s_m,
                (1e-6 * d, f64::INFINITY),
                "Le creux rencontre le fond pendant la résolution de Dean.",
            ));
        }
        let mut sum_psi = 0.0;
        let mut sum_u = 0.0;
        let mut sum_w = 0.0;
        for j in 1..=n {
            let bj = b[j - 1];
            let jf = j as f64;
            let (ch_r, sh_r) = hyper_ratio_norm(jf * k, s_m, d)?;
            let c_jm = cos_t[j][m];
            let s_jm = sin_t[j][m];
            sum_psi += bj * sh_r * c_jm;
            sum_u += jf * bj * ch_r * c_jm;
            sum_w += jf * bj * sh_r * s_jm;
        }
        let psi_m = -u_bar * s_m + coef_psi * sum_psi;
        let u_mob_m = -u_bar + coef_u * sum_u;
        let w_m = coef_u * sum_w;

        res[2 + m] = (psi_m + q) / scale_kbc;
        res[2 + (n + 1) + m] = (0.5 * (u_mob_m * u_mob_m + w_m * w_m) + G * s_m - r) / scale_dbc;
    }

    Ok(res)
}

fn norme_inf(v: &[f64]) -> f64 {
    v.iter().fold(0.0_f64, |acc, &val| acc.max(val.abs()))
}

fn resoudre_niveau_h(
    x_init: Vec<f64>,
    n: usize,
    h_target: f64,
    omega: f64,
    d: f64,
    u_e: f64,
    cos_t: &[Vec<f64>],
    sin_t: &[Vec<f64>],
) -> Result<(Vec<f64>, f64), ErreurDomaine> {
    let dim = x_init.len();
    let mut x = x_init;
    let mut r_cur = evaluer_residu_dean(&x, n, h_target, omega, d, u_e, cos_t, sin_t)?;
    let mut norm_cur = norme_inf(&r_cur);

    for _iter in 0..50 {
        if norm_cur < 1e-13 {
            break;
        }
        // Jacobien par différences finies centrées d'ordre 2 (~1e-13 précision)
        let mut jac = vec![vec![0.0; dim]; dim];
        for col in 0..dim {
            let eps = 1e-6 * (1.0 + x[col].abs());
            let mut xp = x.clone();
            let mut xm = x.clone();
            xp[col] += eps;
            xm[col] -= eps;
            let rp = evaluer_residu_dean(&xp, n, h_target, omega, d, u_e, cos_t, sin_t)?;
            let rm = evaluer_residu_dean(&xm, n, h_target, omega, d, u_e, cos_t, sin_t)?;
            let inv_2eps = 0.5 / eps;
            for row in 0..dim {
                jac[row][col] = (rp[row] - rm[row]) * inv_2eps;
            }
        }
        let neg_r: Vec<f64> = r_cur.iter().map(|v| -v).collect();
        let delta = resoudre_systeme_lineaire(jac, neg_r).map_err(|_| {
            ErreurDomaine::new(
                "DeanStreamFunction",
                "jacobien",
                norm_cur,
                (0.0, 1e-10),
                "Matrice jacobienne singulière dans la résolution de Dean.",
            )
        })?;

        // Recherche linéaire par retour en arrière
        let mut alpha = 1.0;
        let mut accepted = false;
        while alpha >= 1.0 / 64.0 {
            let x_try: Vec<f64> = x
                .iter()
                .zip(delta.iter())
                .map(|(&xi, &di)| xi + alpha * di)
                .collect();
            if x_try[0] > 0.0
                && let Ok(r_try) =
                    evaluer_residu_dean(&x_try, n, h_target, omega, d, u_e, cos_t, sin_t)
            {
                let norm_try = norme_inf(&r_try);
                if norm_try < norm_cur || norm_try < 1e-13 {
                    x = x_try;
                    r_cur = r_try;
                    norm_cur = norm_try;
                    accepted = true;
                    break;
                }
            }
            alpha *= 0.5;
        }
        if !accepted {
            break;
        }
    }

    if !norm_cur.is_finite() || norm_cur > 1e-8 {
        return Err(ErreurDomaine::new(
            "DeanStreamFunction",
            "residu_normalise",
            norm_cur,
            (0.0, 1e-8),
            "La fonction de courant de Dean n'a pas convergé (vague possiblement au-delà du déferlement).",
        ));
    }
    Ok((x, norm_cur))
}

impl SolutionDean {
    /// Résout la fonction de courant de Dean d'ordre $N$ sans courant eulérien moyen ($u_E = 0$).
    ///
    /// - Rejette les paramètres non positifs, $N \notin [2, 40]$, et les houles dépassant la limite
    ///   de Fenton `Eq (II-1-105)`.
    /// - Active automatiquement la continuation par rampe pour $H/d > 0.4$.
    ///
    /// Provenance : `[L: CEM Part II Ch. 1 Eqs II-1-99 à II-1-111 pp.II-1-51..54]`.
    pub fn resoudre(
        hauteur: f64,
        periode: f64,
        profondeur: f64,
        ordre_n: usize,
    ) -> Result<Self, ErreurDomaine> {
        Self::resoudre_avec_courant(hauteur, periode, profondeur, 0.0, ordre_n)
    }

    /// Résout la fonction de courant de Dean d'ordre $N$ avec un courant eulérien moyen imposé $u_E$ [m/s].
    ///
    /// Provenance : `[L: CEM Part II Ch. 1 Eqs II-1-99 à II-1-111 pp.II-1-51..54]`.
    pub fn resoudre_avec_courant(
        hauteur: f64,
        periode: f64,
        profondeur: f64,
        courant_eulerien: f64,
        ordre_n: usize,
    ) -> Result<Self, ErreurDomaine> {
        valider_positif(
            "DeanStreamFunction",
            "hauteur H (m)",
            hauteur,
            "La hauteur H doit être strictement positive et finie.",
        )?;
        valider_positif(
            "DeanStreamFunction",
            "periode T (s)",
            periode,
            "La période T doit être strictement positive et finie.",
        )?;
        valider_positif(
            "DeanStreamFunction",
            "profondeur d (m)",
            profondeur,
            "La profondeur d doit être strictement positive et finie.",
        )?;
        if !courant_eulerien.is_finite() {
            return Err(ErreurDomaine::new(
                "DeanStreamFunction",
                "courant_eulerien u_E (m/s)",
                courant_eulerien,
                (f64::NEG_INFINITY, f64::INFINITY),
                "Le courant eulérien u_E doit être fini.",
            ));
        }
        if !(2..=40).contains(&ordre_n) {
            return Err(ErreurDomaine::new(
                "DeanStreamFunction",
                "ordre_n",
                ordre_n as f64,
                (2.0, 40.0),
                "L'ordre N de troncature de Dean doit appartenir à [2, 40].",
            ));
        }

        // Garde-fou amont : l'onde solitaire maximale a H/d <= 0.8332 (Eq II-1-105 asymptote)
        if hauteur / profondeur > 0.84 {
            return Err(ErreurDomaine::new(
                "DeanStreamFunction",
                "H / d (-)",
                hauteur / profondeur,
                (0.0, 0.8332),
                "La vague dépasse la limite maximale asymptotique de Fenton (H/d > 0.8332).",
            ));
        }

        let k_lin = resoudre_k(periode, profondeur)?;
        let omega = 2.0 * PI / periode;

        let mut cos_t = vec![vec![0.0; ordre_n + 1]; ordre_n + 1];
        let mut sin_t = vec![vec![0.0; ordre_n + 1]; ordre_n + 1];
        for j in 0..=ordre_n {
            for m in 0..=ordre_n {
                let ang = (j as f64) * (m as f64) * PI / (ordre_n as f64);
                cos_t[j][m] = ang.cos();
                sin_t[j][m] = ang.sin();
            }
        }

        // Continuation en rampe pour H/d > 0.4
        let etapes_h: Vec<f64> = if hauteur / profondeur > 0.55 {
            vec![0.4 * hauteur, 0.7 * hauteur, hauteur]
        } else if hauteur / profondeur > 0.4 {
            vec![0.5 * hauteur, hauteur]
        } else {
            vec![hauteur]
        };

        let dim = 2 * ordre_n + 4;
        let h_start = etapes_h[0];
        let mut x = vec![0.0; dim];
        let c_lin = omega / k_lin;
        let u_bar_0 = c_lin - courant_eulerien;
        x[0] = k_lin;
        x[1] = u_bar_0 * profondeur;
        x[2] = 0.5 * u_bar_0 * u_bar_0 + G * profondeur;
        x[3] = 0.5 * h_start * k_lin / (k_lin * profondeur).tanh().sqrt();
        for m in 0..=ordre_n {
            x[3 + ordre_n + m] = 0.5 * h_start * cos_t[1][m];
        }

        let mut residu_final = 1.0;
        for (idx, &h_step) in etapes_h.iter().enumerate() {
            if idx > 0 {
                let scale = h_step / etapes_h[idx - 1];
                for j in 0..ordre_n {
                    x[3 + j] *= scale;
                }
                for m in 0..=ordre_n {
                    x[3 + ordre_n + m] *= scale;
                }
            }
            let (x_conv, res_norm) = resoudre_niveau_h(
                x,
                ordre_n,
                h_step,
                omega,
                profondeur,
                courant_eulerien,
                &cos_t,
                &sin_t,
            )?;
            x = x_conv;
            residu_final = res_norm;
        }

        let k_sf = x[0];
        let l_sf = 2.0 * PI / k_sf;
        let h_max_f = hauteur_max_fenton(l_sf, profondeur)?;
        if hauteur > h_max_f {
            return Err(ErreurDomaine::new(
                "DeanStreamFunction",
                "hauteur H (m)",
                hauteur,
                (f64::MIN_POSITIVE, h_max_f),
                "La vague dépasse la limite de déferlement de Fenton (CEM Eq II-1-105).",
            ));
        }

        let b_coeffs = x[3..3 + ordre_n].to_vec();
        let eta_noeuds = x[3 + ordre_n..dim].to_vec();

        // Coefficients de Fourier a_j de la surface libre Eq (II-1-111)
        let mut a_eta_coeffs = vec![0.0; ordre_n];
        for (j_idx, a_val) in a_eta_coeffs.iter_mut().enumerate() {
            let j = j_idx + 1;
            let sign_n = if j % 2 == 0 { 1.0 } else { -1.0 };
            let mut sum = 0.5 * eta_noeuds[0] + 0.5 * eta_noeuds[ordre_n] * sign_n;
            for m in 1..ordre_n {
                sum += eta_noeuds[m] * cos_t[j][m];
            }
            *a_val = (2.0 / (ordre_n as f64)) * sum;
        }

        Ok(Self {
            hauteur,
            periode,
            profondeur,
            courant_eulerien,
            ordre_n,
            nombre_onde: k_sf,
            longueur_onde: l_sf,
            celerite: l_sf / periode,
            debit_q: x[1],
            constante_bernoulli_r: x[2],
            b_coeffs,
            eta_noeuds,
            a_eta_coeffs,
            residu_normalise: residu_final,
        })
    }

    /// Élévation de la surface libre $\eta(x, t)$ à la position $x$ et l'instant $t$ (`Eq II-1-111`).
    ///
    /// Provenance : `[L: CEM Eq II-1-111 p.II-1-54]`.
    pub fn elevation(&self, x: f64, t: f64) -> f64 {
        let theta = self.nombre_onde * (x - self.celerite * t);
        let n = self.ordre_n;
        let mut eta = 0.5 * self.a_eta_coeffs[n - 1] * ((n as f64) * theta).cos();
        for j in 1..n {
            eta += self.a_eta_coeffs[j - 1] * ((j as f64) * theta).cos();
        }
        eta
    }

    /// Évalue la cinématique et la pression totales eulériennes au point $(x, z)$ et à l'instant $t$.
    ///
    /// Rejette tout point hors de la colonne d'eau ($z < -d$ ou $z > \eta(x,t) + 10^{-9}$) via
    /// [`ErreurDomaine`]. Utilise $\rho_w = 1025.0\text{ kg/m}^3$.
    ///
    /// Provenance : `[L: CEM Eqs II-1-106 à II-1-111 pp.II-1-53..54]`.
    pub fn cinematique(&self, x: f64, z: f64, t: f64) -> Result<CinematiqueDean, ErreurDomaine> {
        self.cinematique_rho(x, z, t, RHO_EAU_MER)
    }

    /// Variante de [`Self::cinematique`] avec masse volumique $\rho_w$ explicite ($\text{kg/m}^3$).
    ///
    /// Provenance : `[L: CEM Eqs II-1-106 à II-1-111 pp.II-1-53..54]`.
    pub fn cinematique_rho(
        &self,
        x: f64,
        z: f64,
        t: f64,
        rho_w: f64,
    ) -> Result<CinematiqueDean, ErreurDomaine> {
        if !x.is_finite() || !z.is_finite() || !t.is_finite() {
            return Err(ErreurDomaine::new(
                "DeanStreamFunction",
                "coordonnees (x, z, t)",
                z,
                (-self.profondeur, f64::INFINITY),
                "Les coordonnées x, z, t doivent être finies.",
            ));
        }
        valider_positif(
            "DeanStreamFunction",
            "rho_w (kg/m^3)",
            rho_w,
            "La masse volumique rho_w doit être strictement positive et finie.",
        )?;
        let eta = self.elevation(x, t);
        if z < -self.profondeur - 1e-12 || z > eta + 1e-9 {
            return Err(ErreurDomaine::new(
                "DeanStreamFunction",
                "cote verticale z (m)",
                z,
                (-self.profondeur, eta),
                "Le point z est hors de la colonne d'eau [-d, eta(x,t)].",
            ));
        }
        let s = (z + self.profondeur).max(0.0);
        let k = self.nombre_onde;
        let c = self.celerite;
        let u_bar = c - self.courant_eulerien;
        let theta = k * (x - c * t);

        let coef_v = (G / k).sqrt();
        let coef_g = (G * k).sqrt();

        let mut sum_u = 0.0;
        let mut sum_w = 0.0;
        let mut sum_dudx = 0.0;
        let mut sum_dudz = 0.0;

        for (idx, &bj) in self.b_coeffs.iter().enumerate() {
            let j = (idx + 1) as f64;
            let (ch_r, sh_r) = hyper_ratio_norm(j * k, s, self.profondeur)?;
            let jt = j * theta;
            let cos_jt = jt.cos();
            let sin_jt = jt.sin();
            sum_u += j * bj * ch_r * cos_jt;
            sum_w += j * bj * sh_r * sin_jt;
            sum_dudx += j * j * bj * ch_r * sin_jt;
            sum_dudz += j * j * bj * sh_r * cos_jt;
        }

        let u_mobile = -u_bar + coef_v * sum_u;
        let u_fixe = u_mobile + c;
        let w = coef_v * sum_w;
        let du_dx = -coef_g * sum_dudx;
        let du_dt = -c * du_dx;
        let du_dz = coef_g * sum_dudz;
        let ax = u_mobile * du_dx + w * du_dz;
        let az = u_mobile * du_dz - w * du_dx;
        let pression_totale =
            rho_w * (self.constante_bernoulli_r - G * s - 0.5 * (u_mobile * u_mobile + w * w));
        let pression_dynamique = pression_totale + rho_w * G * z;

        Ok(CinematiqueDean {
            eta,
            u_fixe,
            u_mobile,
            w,
            du_dt,
            du_dx,
            du_dz,
            ax,
            az,
            pression_totale,
            pression_dynamique,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn benchmark_1a_forte_non_linearite() {
        let diag = diagnostiquer_regime(4.5, 10.0, 10.0).unwrap();
        assert!((diag.l_lin - 92.355817).abs() < 1e-4);
        assert!((diag.ursell - 38.3832).abs() < 1e-2);
        assert!(diag.avis_non_lineaire);
        assert!(diag.bascule_non_lineaire_obligatoire);
        assert!((diag.seuil_fenton_mckee - 9.2679).abs() < 1e-2);

        let sol = SolutionDean::resoudre(4.5, 10.0, 10.0, 16).unwrap();
        assert!(sol.residu_normalise < 1e-10, "res={}", sol.residu_normalise);
        assert!((sol.longueur_onde - 99.515934).abs() < 1e-4);
        assert!((sol.nombre_onde - 0.063137).abs() < 1e-5);
        assert!((sol.celerite - 9.951593).abs() < 1e-4);
        assert!((sol.debit_q - 97.293985).abs() < 1e-4);
        assert!((sol.constante_bernoulli_r - 148.228140).abs() < 1e-4);
        assert!((sol.eta_noeuds[0] - 3.210890).abs() < 1e-4);
        assert!((sol.eta_noeuds[16] - (-1.289110)).abs() < 1e-4);
        assert!((sol.b_coeffs[0] - 0.14992112).abs() < 1e-6);
        assert!((sol.b_coeffs[1] - 0.03182623).abs() < 1e-6);
        assert!((sol.b_coeffs[2] - 0.00654939).abs() < 1e-6);
        assert!((sol.b_coeffs[3] - 0.00108928).abs() < 1e-6);

        let c_crete = sol.cinematique(0.0, sol.eta_noeuds[0], 0.0).unwrap();
        assert!((c_crete.u_fixe - 3.840363).abs() < 1e-4);
        assert!((c_crete.az - (-2.098240)).abs() < 1e-4);
        assert!(c_crete.pression_totale.abs() < 1e-3);

        let c_fond = sol.cinematique(0.0, -10.0, 0.0).unwrap();
        assert!((c_fond.u_fixe - 2.046028).abs() < 1e-4);
        assert!((c_fond.pression_totale - 119_903.64).abs() < 1.0);
        assert!(c_fond.w.abs() < 1e-12);
    }

    #[test]
    fn benchmark_1b_miche_vs_piege_l0_et_fenton() {
        let k_lin_10 = resoudre_k(10.0, 10.0).unwrap();
        let l_10 = longueur_onde(k_lin_10);
        let h_m_10 = hauteur_max_miche(l_10, 10.0).unwrap();
        let h_f_10 = hauteur_max_fenton(l_10, 10.0).unwrap();
        assert!((h_m_10 - 7.760256).abs() < 1e-4);
        assert!((h_f_10 - 6.99474).abs() < 1e-3);

        let l_8_15 = longueur_onde(resoudre_k(8.0, 15.0).unwrap());
        assert!((hauteur_max_miche(l_8_15, 15.0).unwrap() - 9.505226).abs() < 1e-4);

        let l_12_4 = longueur_onde(resoudre_k(12.0, 4.0).unwrap());
        assert!((hauteur_max_miche(l_12_4, 4.0).unwrap() - 3.436840).abs() < 1e-4);
    }

    #[test]
    fn continuation_rampe_hd_fort() {
        // H/d = 0.50 > 0.40 déclenche la rampe automatiquement
        let sol = SolutionDean::resoudre(5.0, 10.0, 10.0, 16).unwrap();
        assert!(sol.residu_normalise < 1e-10);
        assert!(sol.eta_noeuds[0] > 3.6);
    }

    #[test]
    fn invariance_echelle_froude() {
        let lam = 4.0_f64;
        let s1 = SolutionDean::resoudre(1.2, 5.0, 3.0, 12).unwrap();
        let s2 = SolutionDean::resoudre(1.2 * lam, 5.0 * lam.sqrt(), 3.0 * lam, 12).unwrap();
        assert!((s2.longueur_onde / s1.longueur_onde - lam).abs() < 1e-6);
        assert!((s2.eta_noeuds[0] / s1.eta_noeuds[0] - lam).abs() < 1e-6);
    }

    #[test]
    fn domaine_negatif_et_deferlement() {
        assert!(diagnostiquer_regime(0.0, 10.0, 10.0).is_err());
        assert!(diagnostiquer_regime(2.0, -1.0, 10.0).is_err());
        assert!(hauteur_max_miche(-5.0, 10.0).is_err());
        assert!(hauteur_max_fenton(50.0, 0.0).is_err());
        assert!(SolutionDean::resoudre(4.5, 10.0, 10.0, 1).is_err());
        assert!(SolutionDean::resoudre(4.5, 10.0, 10.0, 41).is_err());
        assert!(SolutionDean::resoudre(8.5, 10.0, 10.0, 16).is_err());

        let sol = SolutionDean::resoudre(4.5, 10.0, 10.0, 12).unwrap();
        assert!(sol.cinematique(0.0, -10.5, 0.0).is_err());
        assert!(sol.cinematique(0.0, 4.0, 0.0).is_err());
    }
}
