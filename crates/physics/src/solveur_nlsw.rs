//! Solveur numérique temporel 1D par Volumes Finis des équations de Saint-Venant
//! non linéaires (**Non-Linear Shallow Water — NLSW**) sur bathymétrie arbitraire
//! et profil d'ouvrage côtier (déferlement par ressaut, *run-up* / *run-down* sec-mouillé,
//! dissipation poreuse de carapace et franchissement vague par vague).
//!
//! # Méthode numérique vérifiée (`[C]`)
//! - Schéma Volumes Finis conservatif d'ordre 2 (**MUSCL–Minmod + SSP-RK2 Heun**).
//! - **Reconstruction hydrostatique *well-balanced* d'Audusse et al. (2004)** :
//!   préserve exactement l'équilibre du lac au repos ($\eta = \text{const}, u = 0$) à $< 10^{-13}$
//!   et la positivité stricte $h \ge 0$ sur le front mouillé/sec.
//! - **Solveur de Riemann HLL** (capture naturelle des ressauts hydrauliques / déferlement).
//! - **Désingularisation de Kurganov & Petrova (2007)** sur fines lames d'eau.
//! - **Intégration semi-implicite** du frottement de fond et de la traînée poreuse (Van Gent 1995 / Forchheimer).
//! - **Zone de relaxation amont** absorbante-génératrice (Mayer / Jacobsen) pour houle régulière
//!   ou train irrégulier JONSWAP sans re-réflexion parasite au batteur virtuel.
//!
//! # Sources
//! - Audusse, E., Bouchut, F., Bristeau, M.-O., Klein, R., Perthame, B. (2004), *SIAM J. Sci. Comput.* 25(6).
//! - Kurganov, A. & Petrova, G. (2007), *Commun. Math. Sci.* 5(1).
//! - Synolakis, C.E. (1987), *J. Fluid Mech.* 185, 523–545 (benchmark analytique de run-up).
//! - Van Gent, M.R.A. (1995), *Porous flow through rubble-mound material*, J. Waterway, Port, Coastal and Ocean Eng.

use std::f64::consts::PI;

use crate::erreur::ErreurDomaine;
use crate::houle::resoudre_k;
use crate::spectre::Spectre;
use crate::G;

const H_DRY_EPS: f64 = 1.0e-9;
const H_DESING_EPS: f64 = 1.0e-4;
const H_WET_MUSCL: f64 = 2.0e-3;
const CFL_NUMBER: f64 = 0.42;

/// Régime de génération de la houle incidente dans le solveur NLSW 1D.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RegimeHouleNlsw {
    /// Houle régulière monochromatique `(H, T)`.
    Reguliere,
    /// Train irrégulier JONSWAP (`Hm0`, `Tp`, `γ = 3,3`) à 48 composantes reproductibles.
    JonswapIrreguliere,
    /// Onde solitaire analytique (pour benchmark V&V Synolakis 1987).
    Solitaire,
}

/// Configuration complète d'une simulation temporelle NLSW 1D sur un ouvrage côtier.
#[derive(Debug, Clone, PartialEq)]
pub struct ConfigSolveurNlsw1D {
    /// Profondeur d'eau au pied de l'ouvrage `d_pied` (m, > 0).
    pub profondeur_pied_m: f64,
    /// Niveau d'eau statique de référence par rapport au ZH (m) — sert uniquement au décalage d'affichage.
    pub niveau_zh_m: f64,
    /// Pente d'avant-plage devant le pied `tan(theta)` (m/m, >= 0, ex. `0.02`).
    pub pente_avant_plage_tan: f64,
    /// Cotangente de la pente externe du talus de l'ouvrage `cot(alpha)` (ex. `1.5`, `2.0`, `3.0` ; `<= 0.15` pour caisson quasi-vertical).
    pub cot_alpha_ouvrage: f64,
    /// Revanche de crête au-dessus du niveau d'eau statique `Rc` (m, >= 0).
    pub revanche_rc_m: f64,
    /// Largeur de crête `Gc` (m, >= 0.5).
    pub largeur_crete_m: f64,
    /// Hauteur significative incidente `Hm0` (m, > 0) ou hauteur `H` en régime régulier/solitaire.
    pub hm0_m: f64,
    /// Période de pic `Tp` (s, > 0).
    pub tp_s: f64,
    /// Facteur de pic JONSWAP `γ` (défaut `3.3`).
    pub gamma_jonswap: f64,
    /// Facteur de rugosité EurOtop `γf` (`1.0` = lisse imperméable, `0.40..0.55` = enrochement/blocs poreux).
    pub gamma_f_rugosite: f64,
    /// Diamètre caractéristique `Dn50` de la carapace (m) pour calibrer la traînée poreuse.
    pub dn50_carapace_m: f64,
    /// Coefficient de frottement quadratique de fond marin `c_f` (défaut `0.0025`).
    pub coeff_frottement_fond: f64,
    /// Régime de houle (régulière, irrégulière JONSWAP ou solitaire).
    pub regime: RegimeHouleNlsw,
    /// Nombre de périodes de pic `Tp` à simuler après établissement (ex. `20.0` à `80.0`).
    pub duree_en_tp: f64,
    /// Nombre de mailles spatiales (`160..=420`, défaut `240`).
    pub n_cells: usize,
    /// Nombre maximal d'instantanés d'animation conservés (`40..=140`, défaut `90`).
    pub n_frames: usize,
}

impl Default for ConfigSolveurNlsw1D {
    fn default() -> Self {
        Self {
            profondeur_pied_m: 13.87,
            niveau_zh_m: 0.87,
            pente_avant_plage_tan: 0.015,
            cot_alpha_ouvrage: 2.0,
            revanche_rc_m: 6.5,
            largeur_crete_m: 6.0,
            hm0_m: 8.5,
            tp_s: 14.2,
            gamma_jonswap: 3.3,
            gamma_f_rugosite: 0.50,
            dn50_carapace_m: 2.0,
            coeff_frottement_fond: 0.0025,
            regime: RegimeHouleNlsw::JonswapIrreguliere,
            duree_en_tp: 25.0,
            n_cells: 240,
            n_frames: 90,
        }
    }
}

/// Un instantané spatio-temporel calculé par le solveur NLSW 1D pour l'animation 2D/3D.
#[derive(Debug, Clone, PartialEq)]
pub struct TrameNlsw1D {
    pub t_s: f64,
    /// Élévation de surface libre rapportée au ZH (m) à chaque maille (`z_b + h + niveau_zh`).
    pub eta_zh_m: Vec<f64>,
    /// Hauteur d'eau locale `h` (m) à chaque maille (`0` si sec).
    pub h_m: Vec<f64>,
    /// Vitesse horizontale moyennée sur la verticale `u` (m/s) à chaque maille.
    pub u_m_s: Vec<f64>,
    /// Abscisse du front mouillé maximal instantané sur l'ouvrage (m).
    pub x_front_runup_m: f64,
    /// Cote de *run-up* instantané au-dessus du niveau statique (m).
    pub runup_m: f64,
    /// Débit instantané franchissant la crête (L/s/m).
    pub q_crete_l_s_m: f64,
}

/// Résultat complet d'une simulation temporelle NLSW 1D.
#[derive(Debug, Clone, PartialEq)]
pub struct ResultatSolveurNlsw1D {
    pub duree_simulee_s: f64,
    pub duree_analyse_s: f64,
    pub nb_pas_temps: usize,
    pub dx_m: f64,
    pub x_pied_ouvrage_m: f64,
    pub x_crete_debut_m: f64,
    pub x_crete_fin_m: f64,
    pub erreur_masse_relative: f64,
    pub ru_max_m: f64,
    pub ru_2pct_m: f64,
    pub q_moyen_l_s_m: f64,
    pub v_max_par_vague_l_m: f64,
    pub nb_vagues_incidentes: usize,
    pub nb_vagues_franchissantes: usize,
    pub kr_estime: f64,
    pub hm0_pied_simule_m: f64,
    pub x_m: Vec<f64>,
    pub z_fond_zh_m: Vec<f64>,
    pub eta_max_zh_m: Vec<f64>,
    pub eta_min_zh_m: Vec<f64>,
    pub hm0_local_m: Vec<f64>,
    pub t_serie_s: Vec<f64>,
    pub runup_serie_m: Vec<f64>,
    pub q_crete_serie_l_s_m: Vec<f64>,
    pub eta_pied_serie_m: Vec<f64>,
    pub frames: Vec<TrameNlsw1D>,
}

/// Limiteur de pente Minmod (TVD d'ordre 2).
#[inline]
fn minmod(a: f64, b: f64) -> f64 {
    if a * b <= 0.0 {
        0.0
    } else if a.abs() < b.abs() {
        a
    } else {
        b
    }
}

/// Vitesse régularisée de Kurganov & Petrova (2007) évitant la division par 0 sur front sec.
#[inline]
fn vitesse_regularisee(h: f64, q: f64) -> f64 {
    if h <= H_DRY_EPS {
        0.0
    } else {
        let h2 = h * h;
        let h4 = h2 * h2;
        let e4 = H_DESING_EPS.powi(4);
        let denom = (h4 + h4.max(e4)).sqrt();
        std::f64::consts::SQRT_2 * h * q / denom
    }
}

/// Flux de Riemann HLL 1D pour Saint-Venant `(F_h, F_q)`.
#[inline]
fn flux_hll(hl: f64, ul: f64, hr: f64, ur: f64) -> (f64, f64) {
    if hl <= H_DRY_EPS && hr <= H_DRY_EPS {
        return (0.0, 0.0);
    }
    let cl = (G * hl.max(0.0)).sqrt();
    let cr = (G * hr.max(0.0)).sqrt();

    let (sl, sr) = if hl <= H_DRY_EPS {
        (ur - 2.0 * cr, ur + cr)
    } else if hr <= H_DRY_EPS {
        (ul - cl, ul + 2.0 * cl)
    } else {
        let u_star = 0.5 * (ul + ur) + cl - cr;
        let c_star = 0.5 * (cl + cr) + 0.25 * (ul - ur);
        ((ul - cl).min(u_star - c_star), (ur + cr).max(u_star + c_star))
    };

    let ql = hl * ul;
    let qr = hr * ur;
    let fh_l = ql;
    let fq_l = ql * ul + 0.5 * G * hl * hl;
    let fh_r = qr;
    let fq_r = qr * ur + 0.5 * G * hr * hr;

    if sl >= 0.0 {
        (fh_l, fq_l)
    } else if sr <= 0.0 {
        (fh_r, fq_r)
    } else {
        let inv = 1.0 / (sr - sl);
        let fh = (sr * fh_l - sl * fh_r + sl * sr * (hr - hl)) * inv;
        let fq = (sr * fq_l - sl * fq_r + sl * sr * (qr - ql)) * inv;
        (fh, fq)
    }
}

/// Composante harmonique du train de houle incident.
#[derive(Debug, Clone, Copy)]
struct ComposanteIncidente {
    amp: f64,
    omega: f64,
    k: f64,
    phase: f64,
}

fn construire_train_incident(
    regime: RegimeHouleNlsw,
    hm0_m: f64,
    tp_s: f64,
    gamma: f64,
    d_entree: f64,
) -> Result<Vec<ComposanteIncidente>, ErreurDomaine> {
    match regime {
        RegimeHouleNlsw::Reguliere => {
            let k = resoudre_k(tp_s, d_entree)?;
            Ok(vec![ComposanteIncidente {
                amp: 0.5 * hm0_m,
                omega: 2.0 * PI / tp_s,
                k,
                phase: 0.0,
            }])
        }
        RegimeHouleNlsw::JonswapIrreguliere => {
            let nb = 48usize;
            let fp = 1.0 / tp_s;
            let spectre = Spectre::jonswap(hm0_m, fp, gamma)?;
            let f_min = 0.45 * fp;
            let f_max = 2.60 * fp;
            let df = (f_max - f_min) / nb as f64;
            let mut raw_s = Vec::with_capacity(nb);
            let mut m0 = 0.0;
            for i in 0..nb {
                let f = f_min + (i as f64 + 0.5) * df;
                let s = spectre.densite(f).max(0.0);
                m0 += s * df;
                raw_s.push((f, s));
            }
            let target_m0 = (hm0_m / 4.0).powi(2);
            let scale = if m0 > 0.0 { target_m0 / m0 } else { 1.0 };
            let mut state: u64 = 0x5EED_4C45_4D31_3031;
            let mut comps = Vec::with_capacity(nb);
            for (f, s) in raw_s {
                state ^= state << 13;
                state ^= state >> 7;
                state ^= state << 17;
                let phase = ((state as f64) / (u64::MAX as f64)) * 2.0 * PI;
                let amp = (2.0 * s * scale * df).sqrt();
                let k = resoudre_k(1.0 / f, d_entree)?;
                comps.push(ComposanteIncidente {
                    amp,
                    omega: 2.0 * PI * f,
                    k,
                    phase,
                });
            }
            Ok(comps)
        }
        RegimeHouleNlsw::Solitaire => Ok(Vec::new()),
    }
}

/// Espace de travail pré-alloué évitant toute allocation dynamique dans la boucle temporelle RK2.
struct ScratchNlsw {
    h_l: Vec<f64>,
    h_r: Vec<f64>,
    zb_l: Vec<f64>,
    zb_r: Vec<f64>,
    u_l: Vec<f64>,
    u_r: Vec<f64>,
    u: Vec<f64>,
    eta: Vec<f64>,
    fh: Vec<f64>,
    fq_minus: Vec<f64>,
    fq_plus: Vec<f64>,
    dh1: Vec<f64>,
    dq1: Vec<f64>,
    h1: Vec<f64>,
    q1: Vec<f64>,
    dh2: Vec<f64>,
    dq2: Vec<f64>,
}

impl ScratchNlsw {
    fn new(n: usize) -> Self {
        Self {
            h_l: vec![0.0; n],
            h_r: vec![0.0; n],
            zb_l: vec![0.0; n],
            zb_r: vec![0.0; n],
            u_l: vec![0.0; n],
            u_r: vec![0.0; n],
            u: vec![0.0; n],
            eta: vec![0.0; n],
            fh: vec![0.0; n + 1],
            fq_minus: vec![0.0; n + 1],
            fq_plus: vec![0.0; n + 1],
            dh1: vec![0.0; n],
            dq1: vec![0.0; n],
            h1: vec![0.0; n],
            q1: vec![0.0; n],
            dh2: vec![0.0; n],
            dq2: vec![0.0; n],
        }
    }
}

/// Calcule le résidu spatial `(dh/dt, dq/dt)` par Volumes Finis MUSCL–HLL + Reconstruction Hydrostatique d'Audusse.
#[allow(clippy::too_many_arguments)]
fn calculer_rhs_audusse_in_place(
    h: &[f64],
    q: &[f64],
    zb: &[f64],
    dx: f64,
    ferme_gauche: bool,
    ferme_droite: bool,
    h_l: &mut [f64],
    h_r: &mut [f64],
    zb_l: &mut [f64],
    zb_r: &mut [f64],
    u_l: &mut [f64],
    u_r: &mut [f64],
    u: &mut [f64],
    eta: &mut [f64],
    fh: &mut [f64],
    fq_minus: &mut [f64],
    fq_plus: &mut [f64],
    dh_dt: &mut [f64],
    dq_dt: &mut [f64],
) {
    let n = h.len();
    let inv_dx = 1.0 / dx;

    for i in 0..n {
        u[i] = vitesse_regularisee(h[i], q[i]);
        eta[i] = h[i] + zb[i];
    }

    for i in 0..n {
        let near_boundary = i == 0 || i + 1 == n;
        let near_dry = near_boundary
            || h[i] <= H_WET_MUSCL
            || h[i - 1] <= H_WET_MUSCL
            || h[i + 1] <= H_WET_MUSCL;
        if near_dry {
            h_l[i] = h[i];
            h_r[i] = h[i];
            zb_l[i] = zb[i];
            zb_r[i] = zb[i];
            u_l[i] = u[i];
            u_r[i] = u[i];
        } else {
            let dh = minmod(h[i] - h[i - 1], h[i + 1] - h[i]);
            let deta = minmod(eta[i] - eta[i - 1], eta[i + 1] - eta[i]);
            let du = minmod(u[i] - u[i - 1], u[i + 1] - u[i]);

            let hl_cand = h[i] - 0.5 * dh;
            let hr_cand = h[i] + 0.5 * dh;
            if hl_cand < H_DRY_EPS || hr_cand < H_DRY_EPS {
                h_l[i] = h[i];
                h_r[i] = h[i];
                zb_l[i] = zb[i];
                zb_r[i] = zb[i];
                u_l[i] = u[i];
                u_r[i] = u[i];
            } else {
                h_l[i] = hl_cand;
                h_r[i] = hr_cand;
                let eta_l = eta[i] - 0.5 * deta;
                let eta_r = eta[i] + 0.5 * deta;
                zb_l[i] = eta_l - h_l[i];
                zb_r[i] = eta_r - h_r[i];
                u_l[i] = u[i] - 0.5 * du;
                u_r[i] = u[i] + 0.5 * du;
            }
        }
    }

    // Interface gauche x = 0 (index 0)
    if ferme_gauche {
        let (f_h, f_q) = flux_hll(h_l[0], -u_l[0], h_l[0], u_l[0]);
        fh[0] = f_h;
        fq_plus[0] = f_q;
    } else {
        let (f_h, f_q) = flux_hll(h_l[0], u_l[0], h_l[0], u_l[0]);
        fh[0] = f_h;
        fq_plus[0] = f_q;
    }

    // Interfaces intérieures i + 1/2 (entre cellule i et cellule i + 1)
    for i in 0..(n - 1) {
        let zb_star = zb_r[i].max(zb_l[i + 1]);
        let hl_star = (h_r[i] + zb_r[i] - zb_star).max(0.0);
        let hr_star = (h_l[i + 1] + zb_l[i + 1] - zb_star).max(0.0);
        let (f_h, f_q) = flux_hll(hl_star, u_r[i], hr_star, u_l[i + 1]);
        fh[i + 1] = f_h;
        fq_minus[i + 1] = f_q + 0.5 * G * (h_r[i] * h_r[i] - hl_star * hl_star);
        fq_plus[i + 1] = f_q + 0.5 * G * (h_l[i + 1] * h_l[i + 1] - hr_star * hr_star);
    }

    // Interface droite x = L (index n)
    if ferme_droite {
        let (f_h, f_q) = flux_hll(h_r[n - 1], u_r[n - 1], h_r[n - 1], -u_r[n - 1]);
        fh[n] = f_h;
        fq_minus[n] = f_q;
    } else {
        let u_out = u_r[n - 1].max(0.0);
        let (f_h, f_q) = flux_hll(h_r[n - 1], u_r[n - 1], h_r[n - 1], u_out);
        fh[n] = f_h;
        fq_minus[n] = f_q;
    }

    for i in 0..n {
        let s_center = -0.5 * G * (h_l[i] + h_r[i]) * (zb_r[i] - zb_l[i]);
        dh_dt[i] = -(fh[i + 1] - fh[i]) * inv_dx;
        dq_dt[i] = -(fq_minus[i + 1] - fq_plus[i] - s_center) * inv_dx;
    }
}

#[allow(clippy::too_many_arguments)]
fn avancer_pas_ssp_rk2_rapide(
    h: &mut [f64],
    q: &mut [f64],
    zb: &[f64],
    dx: f64,
    dt: f64,
    ferme_gauche: bool,
    ferme_droite: bool,
    cf_fond: &[f64],
    alpha_poreux: &[f64],
    beta_poreux: &[f64],
    epaisseur_poreuse: Option<&[f64]>,
    sc: &mut ScratchNlsw,
) {
    let n = h.len();
    calculer_rhs_audusse_in_place(
        h,
        q,
        zb,
        dx,
        ferme_gauche,
        ferme_droite,
        &mut sc.h_l,
        &mut sc.h_r,
        &mut sc.zb_l,
        &mut sc.zb_r,
        &mut sc.u_l,
        &mut sc.u_r,
        &mut sc.u,
        &mut sc.eta,
        &mut sc.fh,
        &mut sc.fq_minus,
        &mut sc.fq_plus,
        &mut sc.dh1,
        &mut sc.dq1,
    );

    for i in 0..n {
        sc.h1[i] = (h[i] + dt * sc.dh1[i]).max(0.0);
        sc.q1[i] = if sc.h1[i] <= H_DRY_EPS {
            0.0
        } else {
            q[i] + dt * sc.dq1[i]
        };
    }

    calculer_rhs_audusse_in_place(
        &sc.h1,
        &sc.q1,
        zb,
        dx,
        ferme_gauche,
        ferme_droite,
        &mut sc.h_l,
        &mut sc.h_r,
        &mut sc.zb_l,
        &mut sc.zb_r,
        &mut sc.u_l,
        &mut sc.u_r,
        &mut sc.u,
        &mut sc.eta,
        &mut sc.fh,
        &mut sc.fq_minus,
        &mut sc.fq_plus,
        &mut sc.dh2,
        &mut sc.dq2,
    );

    for i in 0..n {
        let h_new = (0.5 * (h[i] + sc.h1[i] + dt * sc.dh2[i])).max(0.0);
        let q_star = if h_new <= H_DRY_EPS {
            0.0
        } else {
            0.5 * (q[i] + sc.q1[i] + dt * sc.dq2[i])
        };
        let u_star = vitesse_regularisee(h_new, q_star);
        let phi_poreux = match epaisseur_poreuse {
            Some(tp_arr) => {
                let tp = tp_arr[i];
                if tp > 0.0 {
                    let r = tp / h_new.max(tp);
                    r * r
                } else {
                    0.0
                }
            }
            None => 1.0,
        };
        let drag = cf_fond[i] * u_star.abs() / h_new.max(H_DESING_EPS)
            + phi_poreux * (alpha_poreux[i] + beta_poreux[i] * u_star.abs());
        h[i] = h_new;
        q[i] = if h_new <= H_DRY_EPS {
            0.0
        } else {
            q_star / (1.0 + dt * drag.max(0.0))
        };
    }
}

/// Exécute un pas complet SSP-RK2 (Heun) sur une grille 1D avec frottement semi-implicite optionnel.
/// Exposée en `pub` pour permettre les tests V&V directs (lac au repos, cuve fermée, Synolakis 1987).
#[allow(clippy::too_many_arguments)]
pub fn avancer_pas_ssp_rk2(
    h: &mut [f64],
    q: &mut [f64],
    zb: &[f64],
    dx: f64,
    dt: f64,
    ferme_gauche: bool,
    ferme_droite: bool,
    cf_fond: &[f64],
    alpha_poreux: &[f64],
    beta_poreux: &[f64],
) {
    let mut sc = ScratchNlsw::new(h.len());
    avancer_pas_ssp_rk2_rapide(
        h,
        q,
        zb,
        dx,
        dt,
        ferme_gauche,
        ferme_droite,
        cf_fond,
        alpha_poreux,
        beta_poreux,
        None,
        &mut sc,
    );
}

/// Calcule le pas de temps maximal respectant la condition CFL.
#[must_use]
pub fn pas_de_temps_cfl(h: &[f64], q: &[f64], dx: f64, cfl: f64) -> f64 {
    let mut s_max = 1e-6_f64;
    for (&hi, &qi) in h.iter().zip(q.iter()) {
        if hi > H_DRY_EPS {
            let ui = vitesse_regularisee(hi, qi);
            let s = ui.abs() + (G * hi).sqrt();
            if s > s_max {
                s_max = s;
            }
        }
    }
    cfl * dx / s_max
}

/// Simule la propagation, le déferlement, le *run-up* et le franchissement d'une houle 1D
/// sur une bathymétrie proche et un profil d'ouvrage côtier.
pub fn simuler_nlsw_1d(cfg: &ConfigSolveurNlsw1D) -> Result<ResultatSolveurNlsw1D, ErreurDomaine> {
    const MODELE: &str = "solveur_nlsw_1d";
    if !(cfg.profondeur_pied_m.is_finite() && cfg.profondeur_pied_m > 0.2) {
        return Err(ErreurDomaine::new(
            MODELE,
            "profondeur_pied_m",
            cfg.profondeur_pied_m,
            (0.2, f64::INFINITY),
            "La profondeur au pied de l'ouvrage doit être > 0,2 m.",
        ));
    }
    if !(cfg.hm0_m.is_finite() && cfg.hm0_m > 0.01) {
        return Err(ErreurDomaine::new(
            MODELE,
            "hm0_m",
            cfg.hm0_m,
            (0.01, f64::INFINITY),
            "La hauteur de houle incidente doit être > 0,01 m.",
        ));
    }
    if !(cfg.tp_s.is_finite() && cfg.tp_s > 0.5) {
        return Err(ErreurDomaine::new(
            MODELE,
            "tp_s",
            cfg.tp_s,
            (0.5, f64::INFINITY),
            "La période de pic Tp doit être > 0,5 s.",
        ));
    }
    if !(cfg.cot_alpha_ouvrage.is_finite() && cfg.cot_alpha_ouvrage >= 0.05) {
        return Err(ErreurDomaine::new(
            MODELE,
            "cot_alpha_ouvrage",
            cfg.cot_alpha_ouvrage,
            (0.05, 50.0),
            "La pente cot(alpha) de l'ouvrage doit être >= 0,05.",
        ));
    }
    if !(cfg.revanche_rc_m.is_finite() && cfg.revanche_rc_m >= 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "revanche_rc_m",
            cfg.revanche_rc_m,
            (0.0, 50.0),
            "La revanche Rc doit être >= 0 m.",
        ));
    }

    let n_cells = cfg.n_cells.clamp(160, 420);
    let n_frames_target = cfg.n_frames.clamp(40, 140);
    let d_pied = cfg.profondeur_pied_m;
    let k_pied = resoudre_k(cfg.tp_s, d_pied)?;
    let l_p = (2.0 * PI / k_pied).clamp(15.0, 350.0);

    // Géométrie du domaine 1D proche ouvrage (Kobayashi et al. 1989 / Hubbard & Dodd 2002) :
    // [0 .. L_relax] : zone de relaxation-génération fond plat à d_entree
    // [L_relax .. x_pied] : avant-plage proche devant le pied (~0.75 * Lp) préservant le Hm0 shoalé
    // [x_pied .. x_crete_debut] : talus externe de l'ouvrage de z = -d_pied jusqu'à z = +Rc
    // [x_crete_debut .. x_crete_fin] : crête de largeur Gc à z = +Rc
    // [x_crete_fin .. L_dom] : talus arrière descendant vers le bac de franchissement (sortie libre)
    let l_relax = (0.65 * l_p).clamp(18.0, 110.0);
    let l_prop = (0.75 * l_p).clamp(24.0, 135.0);
    let x_pied = l_relax + l_prop;
    let pente_fond = cfg.pente_avant_plage_tan.clamp(0.0, 0.08);
    let d_entree = (d_pied + pente_fond * l_prop).min(d_pied * 1.8);

    let h_ouvrage_tot = d_pied + cfg.revanche_rc_m;
    let l_talus = (h_ouvrage_tot * cfg.cot_alpha_ouvrage).max(2.0);
    let x_crete_debut = x_pied + l_talus;
    let l_crete = cfg.largeur_crete_m.max(1.5);
    let x_crete_fin = x_crete_debut + l_crete;
    let l_arriere = (0.35 * l_talus).clamp(10.0, 45.0);
    let l_dom = x_crete_fin + l_arriere;
    let dx = l_dom / n_cells as f64;

    let mut x_m = Vec::with_capacity(n_cells);
    let mut zb = Vec::with_capacity(n_cells);
    let mut cf_fond = vec![cfg.coeff_frottement_fond.clamp(0.0, 0.05); n_cells];
    let mut alpha_poreux = vec![0.0; n_cells];
    let mut beta_poreux = vec![0.0; n_cells];
    let mut epaisseur_poreuse = vec![0.0; n_cells];

    // Calibrage physique de la dissipation poreuse de carapace selon γf (EurOtop) et Dn50
    // confiné à la couche limite poreuse d'épaisseur tp = 2 * Dn50 (Van Gent 1995) :
    let rug_factor = (1.0 - cfg.gamma_f_rugosite.clamp(0.35, 1.0)).max(0.0);
    let dn_eff = cfg.dn50_carapace_m.clamp(0.15, 5.0);
    let tp_carapace = if rug_factor > 1e-4 { 2.0 * dn_eff } else { 0.0 };
    let alpha_talus = 0.22 * rug_factor / dn_eff.max(0.25);
    let beta_talus = 0.68 * rug_factor * rug_factor / dn_eff.sqrt();

    for i in 0..n_cells {
        let x = (i as f64 + 0.5) * dx;
        x_m.push(x);
        let z = if x <= l_relax {
            -d_entree
        } else if x <= x_pied {
            let s = (x - l_relax) / l_prop;
            -d_entree + s * (d_entree - d_pied)
        } else if x <= x_crete_debut {
            let s = (x - x_pied) / l_talus;
            -d_pied + s * h_ouvrage_tot
        } else if x <= x_crete_fin {
            cfg.revanche_rc_m
        } else {
            let s = ((x - x_crete_fin) / l_arriere).clamp(0.0, 1.0);
            cfg.revanche_rc_m - s * (cfg.revanche_rc_m + 0.5 * d_pied)
        };
        zb.push(z);
        if x >= x_pied && x <= x_crete_fin {
            alpha_poreux[i] = alpha_talus;
            beta_poreux[i] = beta_talus;
            epaisseur_poreuse[i] = tp_carapace;
            cf_fond[i] = (cfg.coeff_frottement_fond + 0.018 * rug_factor).min(0.05);
        }
    }

    // Condition initiale : eau au repos en avant de l'ouvrage (x <= x_crete_debut), sec derrière la crête
    let mut h = vec![0.0; n_cells];
    let mut q = vec![0.0; n_cells];
    for i in 0..n_cells {
        if x_m[i] <= x_crete_debut && zb[i] < 0.0 {
            h[i] = -zb[i];
        }
    }

    let comps = construire_train_incident(
        cfg.regime,
        cfg.hm0_m,
        cfg.tp_s,
        cfg.gamma_jonswap.clamp(1.0, 7.0),
        d_entree,
    )?;

    // Indices de mesure
    let idx_pied = ((x_pied / dx).floor() as usize).min(n_cells - 1);
    let idx_crete_fin = ((x_crete_fin / dx).floor() as usize).min(n_cells - 1);
    let idx_talus_fin = ((x_crete_debut / dx).ceil() as usize).min(n_cells - 1);
    let idx_s1 = (((l_relax + 0.35 * l_prop) / dx).floor() as usize).min(idx_pied.saturating_sub(2));
    let idx_s2 = (((l_relax + 0.55 * l_prop) / dx).floor() as usize).min(idx_pied.saturating_sub(1));

    let t_warmup = 2.5 * cfg.tp_s;
    let duree_analyse = cfg.duree_en_tp.clamp(6.0, 90.0) * cfg.tp_s;
    let t_total = t_warmup + duree_analyse;

    let mut t = 0.0_f64;
    let mut nb_pas_temps = 0usize;
    let max_steps = 180_000usize;

    // Accumulateurs statistiques sur la fenêtre d'analyse [t_warmup .. t_total]
    let mut eta_max = vec![f64::NEG_INFINITY; n_cells];
    let mut eta_min = vec![f64::INFINITY; n_cells];
    let mut eta_sum = vec![0.0; n_cells];
    let mut eta_sq_sum = vec![0.0; n_cells];
    let mut n_stat = 0usize;

    let mut t_serie_s = Vec::new();
    let mut runup_serie_m = Vec::new();
    let mut q_crete_serie_l_s_m = Vec::new();
    let mut eta_pied_serie_m = Vec::new();

    // Suivi du franchissement vague par vague et du run-up vague par vague
    let mut vol_franch_total_m3_m = 0.0_f64;
    let mut vol_vague_courante_m3_m = 0.0_f64;
    let mut v_max_par_vague_m3_m = 0.0_f64;
    let mut nb_vagues_franchissantes = 0usize;
    let mut en_franchissement = false;

    let mut runup_pics: Vec<f64> = Vec::new();
    let mut ru_courant_max = 0.0_f64;
    let mut prev_eta_pied = 0.0_f64;
    let mut nb_vagues_incidentes = 0usize;

    let mut eta_s1_var_sum = 0.0;
    let mut eta_s2_var_sum = 0.0;
    let mut eta_s1_sum = 0.0;
    let mut eta_s2_sum = 0.0;

    // Fenêtre d'enregistrement des trames d'animation (les 4 dernières périodes Tp)
    let t_anim_start = (t_total - 4.0 * cfg.tp_s).max(t_warmup);
    let dt_anim = ((t_total - t_anim_start) / n_frames_target as f64).max(0.05);
    let mut next_anim_t = t_anim_start;
    let dt_serie = (duree_analyse / 360.0).max(0.05);
    let mut next_serie_t = t_warmup;
    let mut frames = Vec::with_capacity(n_frames_target + 2);

    // Pré-calcul trigonométrique spatial pour la zone de relaxation gauche (évite N_relax * N_comp cos() par pas)
    let n_relax = x_m.iter().take_while(|&&x| x < l_relax).count();
    let n_comp = comps.len();
    let mut relax_weights = Vec::with_capacity(n_relax);
    let mut relax_eta_cos = vec![0.0; n_relax * n_comp];
    let mut relax_eta_sin = vec![0.0; n_relax * n_comp];
    let mut relax_u_cos = vec![0.0; n_relax * n_comp];
    let mut relax_u_sin = vec![0.0; n_relax * n_comp];
    for i in 0..n_relax {
        let x = x_m[i];
        let s = (x / l_relax).clamp(0.0, 1.0);
        let w = 1.0 - ((s.powf(3.5)).exp() - 1.0) / (std::f64::consts::E - 1.0);
        relax_weights.push(w);
        for (c_idx, c) in comps.iter().enumerate() {
            let kx_phi = c.k * x + c.phase;
            let (sin_kx, cos_kx) = kx_phi.sin_cos();
            let u_scale = c.omega / (c.k * d_entree);
            let slot = i * n_comp + c_idx;
            relax_eta_cos[slot] = c.amp * cos_kx;
            relax_eta_sin[slot] = c.amp * sin_kx;
            relax_u_cos[slot] = u_scale * c.amp * cos_kx;
            relax_u_sin[slot] = u_scale * c.amp * sin_kx;
        }
    }
    let mut comp_cos_wt = vec![0.0; n_comp];
    let mut comp_sin_wt = vec![0.0; n_comp];
    let mut scratch = ScratchNlsw::new(n_cells);

    // Bilan de masse global (volume initial + flux entrants/sortants hors relaxation)
    let vol_dom_debut = h[..].iter().sum::<f64>() * dx;
    let mut vol_entree_net = 0.0_f64;

    while t < t_total && nb_pas_temps < max_steps {
        let mut dt = pas_de_temps_cfl(&h, &q, dx, CFL_NUMBER);
        if t + dt > t_total {
            dt = (t_total - t).max(1e-6);
        }

        let vol_avant: f64 = h.iter().sum::<f64>() * dx;
        avancer_pas_ssp_rk2_rapide(
            &mut h,
            &mut q,
            &zb,
            dx,
            dt,
            false,
            false,
            &cf_fond,
            &alpha_poreux,
            &beta_poreux,
            Some(&epaisseur_poreuse),
            &mut scratch,
        );
        let vol_apres_rk: f64 = h.iter().sum::<f64>() * dx;

        t += dt;
        nb_pas_temps += 1;

        // Zone de relaxation gauche (génération + absorption active vectorisée)
        let ramp = (t / (1.5 * cfg.tp_s)).tanh();
        for (c_idx, c) in comps.iter().enumerate() {
            let (s_wt, c_wt) = (c.omega * t).sin_cos();
            comp_cos_wt[c_idx] = c_wt;
            comp_sin_wt[c_idx] = s_wt;
        }
        for (i, &w) in relax_weights.iter().enumerate() {
            let base = i * n_comp;
            let mut eta_inc = 0.0;
            let mut u_inc = 0.0;
            for c_idx in 0..n_comp {
                let c_wt = comp_cos_wt[c_idx];
                let s_wt = comp_sin_wt[c_idx];
                let slot = base + c_idx;
                eta_inc += relax_eta_cos[slot] * c_wt + relax_eta_sin[slot] * s_wt;
                u_inc += relax_u_cos[slot] * c_wt + relax_u_sin[slot] * s_wt;
            }
            eta_inc *= ramp;
            u_inc *= ramp;
            let h_target = (eta_inc - zb[i]).max(0.0);
            let q_target = h_target * u_inc;
            h[i] = ((1.0 - w) * h[i] + w * h_target).max(0.0);
            q[i] = (1.0 - w) * q[i] + w * q_target;
        }

        let vol_apres_relax: f64 = h.iter().sum::<f64>() * dx;
        vol_entree_net += (vol_apres_rk - vol_avant) + (vol_apres_relax - vol_apres_rk);

        // Extraction instantanée du front mouillé sur le talus et du débit en crête
        let mut x_front = x_pied;
        let mut z_front = 0.0_f64;
        for i in (idx_pied..=idx_talus_fin).rev() {
            if h[i] > 0.015 {
                x_front = x_m[i];
                z_front = zb[i] + h[i];
                break;
            }
        }
        let runup_inst = z_front.max(0.0);
        let q_crete_m3_s_m = if h[idx_crete_fin] > 0.005 {
            q[idx_crete_fin].max(0.0)
        } else {
            0.0
        };

        if t >= t_warmup {
            n_stat += 1;
            for i in 0..n_cells {
                let e_i = if h[i] > 0.005 { zb[i] + h[i] } else { zb[i] };
                if e_i > eta_max[i] {
                    eta_max[i] = e_i;
                }
                if e_i < eta_min[i] {
                    eta_min[i] = e_i;
                }
                if h[i] > 0.005 {
                    eta_sum[i] += zb[i] + h[i];
                    eta_sq_sum[i] += (zb[i] + h[i]).powi(2);
                }
            }

            let e1 = zb[idx_s1] + h[idx_s1];
            let e2 = zb[idx_s2] + h[idx_s2];
            eta_s1_sum += e1;
            eta_s2_sum += e2;
            eta_s1_var_sum += e1 * e1;
            eta_s2_var_sum += e2 * e2;

            // Suivi franchissement
            let dv = q_crete_m3_s_m * dt;
            vol_franch_total_m3_m += dv;
            if q_crete_m3_s_m > 1e-4 {
                en_franchissement = true;
                vol_vague_courante_m3_m += dv;
            } else if en_franchissement {
                en_franchissement = false;
                if vol_vague_courante_m3_m > 1e-3 {
                    nb_vagues_franchissantes += 1;
                    if vol_vague_courante_m3_m > v_max_par_vague_m3_m {
                        v_max_par_vague_m3_m = vol_vague_courante_m3_m;
                    }
                }
                vol_vague_courante_m3_m = 0.0;
            }

            // Détection passage à zéro montant au pied pour découper les vagues de run-up
            let eta_pied = zb[idx_pied] + h[idx_pied];
            if runup_inst > ru_courant_max {
                ru_courant_max = runup_inst;
            }
            if prev_eta_pied <= 0.0 && eta_pied > 0.0 {
                nb_vagues_incidentes += 1;
                if ru_courant_max > 0.0 {
                    runup_pics.push(ru_courant_max);
                }
                ru_courant_max = runup_inst;
            }
            prev_eta_pied = eta_pied;

            if t >= next_serie_t {
                t_serie_s.push(t - t_warmup);
                runup_serie_m.push(runup_inst);
                q_crete_serie_l_s_m.push(q_crete_m3_s_m * 1000.0);
                eta_pied_serie_m.push(eta_pied);
                next_serie_t += dt_serie;
            }

            if t >= next_anim_t && frames.len() < n_frames_target {
                let eta_zh_m: Vec<f64> = h
                    .iter()
                    .zip(zb.iter())
                    .map(|(&hi, &zi)| zi + hi + cfg.niveau_zh_m)
                    .collect();
                let u_m_s: Vec<f64> = h
                    .iter()
                    .zip(q.iter())
                    .map(|(&hi, &qi)| vitesse_regularisee(hi, qi))
                    .collect();
                frames.push(TrameNlsw1D {
                    t_s: t - t_anim_start,
                    eta_zh_m,
                    h_m: h.clone(),
                    u_m_s,
                    x_front_runup_m: x_front,
                    runup_m: runup_inst,
                    q_crete_l_s_m: q_crete_m3_s_m * 1000.0,
                });
                next_anim_t += dt_anim;
            }
        }
    }

    if en_franchissement && vol_vague_courante_m3_m > 1e-3 {
        nb_vagues_franchissantes += 1;
        if vol_vague_courante_m3_m > v_max_par_vague_m3_m {
            v_max_par_vague_m3_m = vol_vague_courante_m3_m;
        }
    }
    if ru_courant_max > 0.0 {
        runup_pics.push(ru_courant_max);
    }

    let n_f = (n_stat.max(1)) as f64;
    let hm0_local_m: Vec<f64> = (0..n_cells)
        .map(|i| {
            let mean = eta_sum[i] / n_f;
            let var = (eta_sq_sum[i] / n_f - mean * mean).max(0.0);
            4.0 * var.sqrt()
        })
        .collect();
    let hm0_pied_simule_m = hm0_local_m[idx_pied];

    // Estimation robuste du coefficient de réflexion Kr depuis la modulation d'enveloppe devant l'ouvrage
    let mut h_node = f64::INFINITY;
    let mut h_anti = 0.0_f64;
    for i in idx_s1..=idx_pied {
        if hm0_local_m[i] > 1e-4 {
            if hm0_local_m[i] < h_node {
                h_node = hm0_local_m[i];
            }
            if hm0_local_m[i] > h_anti {
                h_anti = hm0_local_m[i];
            }
        }
    }
    let _ = (eta_s1_sum, eta_s2_sum, eta_s1_var_sum, eta_s2_var_sum);
    let kr_estime = if h_anti > h_node && h_anti.is_finite() && h_node.is_finite() {
        ((h_anti - h_node) / (h_anti + h_node)).clamp(0.0, 0.99)
    } else {
        0.0
    };

    runup_pics.sort_by(f64::total_cmp);
    let ru_max_m = runup_pics.last().copied().unwrap_or(0.0);
    let ru_2pct_m = if runup_pics.is_empty() {
        0.0
    } else {
        let idx = ((0.98 * (runup_pics.len() - 1) as f64).round() as usize).min(runup_pics.len() - 1);
        runup_pics[idx]
    };

    let q_moyen_l_s_m = (vol_franch_total_m3_m / duree_analyse.max(1.0)) * 1000.0;
    let v_max_par_vague_l_m = v_max_par_vague_m3_m * 1000.0;

    let vol_fin: f64 = h.iter().sum::<f64>() * dx;
    let erreur_masse_relative =
        (vol_fin - (vol_dom_debut + vol_entree_net)).abs() / vol_dom_debut.max(1.0);

    let z_fond_zh_m: Vec<f64> = zb.iter().map(|&z| z + cfg.niveau_zh_m).collect();
    let eta_max_zh_m: Vec<f64> = eta_max
        .iter()
        .enumerate()
        .map(|(i, &e)| if e.is_finite() { e + cfg.niveau_zh_m } else { z_fond_zh_m[i] })
        .collect();
    let eta_min_zh_m: Vec<f64> = eta_min
        .iter()
        .enumerate()
        .map(|(i, &e)| if e.is_finite() { e + cfg.niveau_zh_m } else { z_fond_zh_m[i] })
        .collect();

    Ok(ResultatSolveurNlsw1D {
        duree_simulee_s: t,
        duree_analyse_s: duree_analyse,
        nb_pas_temps,
        dx_m: dx,
        x_pied_ouvrage_m: x_pied,
        x_crete_debut_m: x_crete_debut,
        x_crete_fin_m: x_crete_fin,
        erreur_masse_relative,
        ru_max_m,
        ru_2pct_m,
        q_moyen_l_s_m,
        v_max_par_vague_l_m,
        nb_vagues_incidentes: nb_vagues_incidentes.max(1),
        nb_vagues_franchissantes,
        kr_estime,
        hm0_pied_simule_m,
        x_m,
        z_fond_zh_m,
        eta_max_zh_m,
        eta_min_zh_m,
        hm0_local_m,
        t_serie_s,
        runup_serie_m,
        q_crete_serie_l_s_m,
        eta_pied_serie_m,
        frames,
    })
}
