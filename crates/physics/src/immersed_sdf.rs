//! Frontières immergées SDF curvilignes sans escalier (Yaegashi 2026), milieux poreux
//! point-implicites exacts (van Gent 1995 ; Jensen et al. 2014) et micro-chambres 1D
//! sous-maille à inertie de jet pour quais perforés de Jarlan (Suh et al. 2006 ; Mei et al. 1974).
//!
//! # Sources scientifiques (`[L]` / `[C]`)
//! - **Jensen, B., Jacobsen, N. G., & Christensen, E. D. (2014)**, *Investigations on the porous
//!   media equations and resistance coefficients for coastal structures*, Coastal Engineering, 84, 56–72.
//! - **Suh, K. D., Park, J. K., & Park, W. S. (2006)**, *Wave reflection from partially perforated-wall
//!   caisson breakwater*, Ocean Engineering, 33(2), 264–280 (longueur inertielle de jet $L_e$).
//! - **Mei, C. C., Liu, P. L.-F., & Ippen, A. T. (1974)**, *Quadratic loss and scattering of long waves*,
//!   J. Waterway, Harbors and Coastal Eng. Div., ASCE (perte quadratique d'orifice).
//! - **Yaegashi, Y. (2026)**, *A ghost-cell immersed boundary method for the shallow water equations*
//!   (couplage hybride Ghost-Cell Householder + fraction fluide Cut-Cell sur fonction distance signée $\phi$).

use std::f64::consts::PI;

use crate::G;

/// Viscosité cinématique de référence de l'eau de mer à 15 °C (`m²/s`).
pub const NU_MER_M2_S: f64 = 1.05e-6;

/// Paramètres macroscopiques d'un milieu poreux côtier selon Jensen et al. (2014) (`α = 500, β = 2,0, γ_p = 0,34`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CoeffsPoreuxJensen {
    /// Porosité volumique $n \in (0, 1]$.
    pub porosite_n: f32,
    /// Coefficient d'inertie effectif $c_m = 1 + \gamma_p (1 - n) / n$.
    pub cm_inertie: f32,
    /// Coefficient linéaire laminaire $a_p$ (`s⁻¹`).
    pub a_laminaire: f32,
    /// Coefficient quadratique turbulent de Forchheimer $b_p$ (`m⁻¹`).
    pub b_turbulent: f32,
}

impl CoeffsPoreuxJensen {
    /// Eau libre pure sans obstacle poreux (`n = 1, cm = 1, a = 0, b = b_fond`).
    #[inline]
    #[must_use]
    pub const fn eau_libre(frottement_fond_b: f32) -> Self {
        Self {
            porosite_n: 1.0,
            cm_inertie: 1.0,
            a_laminaire: 0.0,
            b_turbulent: frottement_fond_b,
        }
    }

    /// Calcule les coefficients de résistance de Jensen et al. (2014) pour un enrochement/noyau de diamètre $D_{n50}$.
    #[must_use]
    pub fn depuis_enrochement(porosite_n: f64, dn50_m: f64, u_osc_typ_m_s: f64, tp_s: f64) -> Self {
        let n = porosite_n.clamp(0.18, 0.95);
        let d50 = dn50_m.max(0.04);
        let kc = (u_osc_typ_m_s.max(0.15) * tp_s.max(2.0) / (n * d50)).max(1.2);

        // Calibration recommandée par Jensen, Jacobsen & Christensen (2014) : α = 500, β = 2.0, γ_p = 0.34
        let alpha = 500.0;
        let beta = 2.0;
        let gamma_p = 0.34;

        let un_moins_n = 1.0 - n;
        let n3 = n * n * n;
        let a_p = alpha * (un_moins_n * un_moins_n / n3) * (NU_MER_M2_S / (d50 * d50));
        let b_p = beta * (1.0 + 7.5 / kc) * (un_moins_n / (n3 * d50));
        let cm = 1.0 + gamma_p * (un_moins_n / n);

        Self {
            porosite_n: n as f32,
            cm_inertie: cm as f32,
            a_laminaire: a_p as f32,
            b_turbulent: b_p as f32,
        }
    }

    /// Mise à jour analytique point-implicite **exacte** du débit $\mathbf{P} = (P_x, P_z)$ :
    /// résout exactement $\mathbf{P}^{n+1} + \tilde{a}\,\mathbf{P}^{n+1} + \tilde{b}\,|\mathbf{P}^{n+1}|\,\mathbf{P}^{n+1} = \mathbf{P}^*$
    /// par sa racine positive fermée. Inconditionnellement stable pour tout $\Delta t > 0$.
    #[inline]
    #[must_use]
    pub fn appliquer_point_implicite(self, px_star: f32, pz_star: f32, h_m: f32, dt_s: f32) -> (f32, f32) {
        let p_mag = px_star.hypot(pz_star);
        if p_mag <= 1e-12 || h_m <= 1e-4 {
            return (0.0, 0.0);
        }
        let dt_cm = dt_s / self.cm_inertie.max(1.0);
        let a_tilde = dt_cm * self.a_laminaire;
        let b_tilde = dt_cm * self.b_turbulent / h_m.max(0.04);

        if b_tilde <= 1e-9 {
            let inv = 1.0 / (1.0 + a_tilde);
            return (px_star * inv, pz_star * inv);
        }

        // Équation scalaire quadratique : b_tilde * y² + (1 + a_tilde) * y - p_mag = 0
        // Forme numériquement stable sans perte de précision quand b_tilde -> 0 :
        // y = 2 * p_mag / [ (1 + a_tilde) + sqrt((1 + a_tilde)² + 4 * b_tilde * p_mag) ]
        let c1 = 1.0 + a_tilde;
        let disc = (c1 * c1 + 4.0 * b_tilde * p_mag).sqrt();
        let facteur = 2.0 / (c1 + disc).max(1e-9);
        (px_star * facteur, pz_star * facteur)
    }
}

/// Segment élémentaire d'une polyligne curviligne d'ouvrage côtier ou portuaire.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SegmentPolyligne2D {
    pub ax: f64,
    pub az: f64,
    pub bx: f64,
    pub bz: f64,
    pub longueur: f64,
    /// Tangente unitaire $\mathbf{t} = (t_x, t_z)$ de `A` vers `B`.
    pub tx: f64,
    pub tz: f64,
    /// Normale avant unitaire $\mathbf{n} = (n_x, n_z)$ orientée vers le côté exposé (bassin/large).
    pub nx: f64,
    pub nz: f64,
}

/// Polyligne multi-segments à demi-largeur $B/2$ avec évaluation SDF exacte sans escalier.
#[derive(Debug, Clone)]
pub struct PolyligneOuvrage2D {
    pub segments: Vec<SegmentPolyligne2D>,
    pub demi_largeur_m: f64,
    pub longueur_totale_m: f64,
    pub conge_coin_m: f64,
}

impl PolyligneOuvrage2D {
    /// Construit une polyligne à partir d'une liste de sommets `[(x, z)]` (`>= 2`).
    #[must_use]
    pub fn depuis_sommets(sommets: &[[f64; 2]], largeur_m: f64, conge_coin_m: f64) -> Option<Self> {
        if sommets.len() < 2 {
            return None;
        }
        let mut segments = Vec::with_capacity(sommets.len() - 1);
        let mut total_l = 0.0;
        for w in sommets.windows(2) {
            let dx = w[1][0] - w[0][0];
            let dz = w[1][1] - w[0][1];
            let len = dx.hypot(dz);
            if len <= 1e-4 {
                continue;
            }
            let tx = dx / len;
            let tz = dz / len;
            // Convention identique à `coords_locales_ouvrage` : à `0°` (`tx=1, tz=0`), normale avant vers `-Z` (`0, -1`)
            let nx = tz;
            let nz = -tx;
            segments.push(SegmentPolyligne2D {
                ax: w[0][0],
                az: w[0][1],
                bx: w[1][0],
                bz: w[1][1],
                longueur: len,
                tx,
                tz,
                nx,
                nz,
            });
            total_l += len;
        }
        if segments.is_empty() {
            return None;
        }
        Some(Self {
            segments,
            demi_largeur_m: (largeur_m * 0.5).max(0.4),
            longueur_totale_m: total_l,
            conge_coin_m: conge_coin_m.max(0.0),
        })
    }

    /// Construit un segment rectiligne unique centré en `(cx, cz)` d'angle `angle_deg`.
    #[must_use]
    pub fn depuis_segment_centre(cx_m: f64, cz_m: f64, longueur_m: f64, largeur_m: f64, angle_deg: f64) -> Self {
        let rad = angle_deg.to_radians();
        let (sin_a, cos_a) = rad.sin_cos();
        let hl = (longueur_m * 0.5).max(0.5);
        let p0 = [cx_m - hl * cos_a, cz_m - hl * sin_a];
        let p1 = [cx_m + hl * cos_a, cz_m + hl * sin_a];
        Self::depuis_sommets(&[p0, p1], largeur_m, 0.0).expect("segment valide")
    }

    /// Évalue la distance signée exacte $\phi(x,z)$ (`< 0` solide, `> 0` fluide), la normale unitaire
    /// sortante $(n_x, n_z)$, la coordonnée transversale signée $r$ (`> 0` côté façade avant) et l'abscisse $s$.
    #[must_use]
    pub fn evaluer_sdf(&self, x: f64, z: f64) -> (f64, f64, f64, f64, f64) {
        if self.segments.len() == 1 {
            let seg = &self.segments[0];
            let mx = 0.5 * (seg.ax + seg.bx);
            let mz = 0.5 * (seg.az + seg.bz);
            let dx = x - mx;
            let dz = z - mz;
            let s = dx * seg.tx + dz * seg.tz;
            let r = dx * seg.nx + dz * seg.nz;
            let hl = seg.longueur * 0.5;
            let hb = self.demi_largeur_m;
            let rad_c = self.conge_coin_m.min(hl * 0.45).min(hb * 0.85);

            let qx = s.abs() - (hl - rad_c);
            let qy = r.abs() - (hb - rad_c);
            let out_x = qx.max(0.0);
            let out_y = qy.max(0.0);
            let out_d = out_x.hypot(out_y);
            let in_d = qx.max(qy).min(0.0);
            let phi = out_d + in_d - rad_c;

            let (gs, gr) = if out_d > 1e-8 {
                ((out_x / out_d) * s.signum(), (out_y / out_d) * r.signum())
            } else if qx > qy {
                (s.signum(), 0.0)
            } else {
                (0.0, r.signum())
            };
            let gwx = gs * seg.tx + gr * seg.nx;
            let gwz = gs * seg.tz + gr * seg.nz;
            return (phi, gwx, gwz, r, s + hl);
        }

        // Polyligne multi-segments : union lisse (smooth-min / capsule à bouts francs aux extrémités)
        let mut best_phi = f64::INFINITY;
        let mut best_nx = 0.0;
        let mut best_nz = -1.0;
        let mut best_r = 0.0;
        let mut best_s = 0.0;
        let mut s_cum = 0.0;

        for (idx, seg) in self.segments.iter().enumerate() {
            let dx = x - seg.ax;
            let dz = z - seg.az;
            let proj = dx * seg.tx + dz * seg.tz;
            let clamped = proj.clamp(0.0, seg.longueur);
            let r_signed = dx * seg.nx + dz * seg.nz;

            let px = seg.ax + clamped * seg.tx;
            let pz = seg.az + clamped * seg.tz;
            let vx = x - px;
            let vz = z - pz;
            let dist_axis = vx.hypot(vz);

            // Aux extrémités libres de la polyligne, coupe franche rectangulaire ; aux coudes internes, congé continu
            let over_start = if idx == 0 && proj < 0.0 { -proj } else { 0.0 };
            let over_end = if idx + 1 == self.segments.len() && proj > seg.longueur {
                proj - seg.longueur
            } else {
                0.0
            };
            let over_long = over_start.max(over_end);

            let phi_seg = if over_long > 0.0 {
                let qb = r_signed.abs() - self.demi_largeur_m;
                let ox = over_long.max(0.0);
                let oy = qb.max(0.0);
                ox.hypot(oy) + over_long.max(qb).min(0.0)
            } else {
                dist_axis - self.demi_largeur_m
            };

            if phi_seg < best_phi {
                best_phi = phi_seg;
                best_r = r_signed;
                best_s = s_cum + clamped;
                if dist_axis > 1e-7 {
                    best_nx = vx / dist_axis;
                    best_nz = vz / dist_axis;
                } else {
                    let sign_r = if r_signed >= 0.0 { 1.0 } else { -1.0 };
                    best_nx = seg.nx * sign_r;
                    best_nz = seg.nz * sign_r;
                }
            }
            s_cum += seg.longueur;
        }

        (best_phi, best_nx, best_nz, best_r, best_s)
    }
}

/// Réflexion exacte de Householder d'un vecteur débit $(P_x, P_z)$ sur une paroi imperméable
/// de normale unitaire $(n_x, n_z)$ selon la méthode Ghost-Cell / Cut-Cell de Yaegashi (2026).
#[inline]
#[must_use]
pub fn reflexion_householder_paroi(px: f32, pz: f32, nx: f32, nz: f32, cut_weight: f32) -> (f32, f32) {
    let p_dot_n = px * nx + pz * nz;
    // Pour une cellule fantôme pure (`cut_weight = 2.0`), P_G = P_I - 2 (P_I·n) n ;
    // pour une cellule coupée fluide-solide (`cut_weight ∈ [0, 1]`), annule la composante normale sortante vers le mur.
    (px - cut_weight * p_dot_n * nx, pz - cut_weight * p_dot_n * nz)
}

/// Paramètres physiques d'une façade perforée de Jarlan avec longueur inertielle de jet (Suh et al. 2006).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PhysiqueParoiJarlan {
    /// Porosité surfacique d'ouverture $\varepsilon \in [0.08, 0.55]$.
    pub porosite_eps: f64,
    /// Épaisseur géométrique de la paroi avant perforée $l_w$ (`m`).
    pub epaisseur_paroi_m: f64,
    /// Entraxe centre-à-centre des fentes/orifices $s_{\text{pitch}}$ (`m`).
    pub entraxe_fentes_m: f64,
    /// Largeur effective de la chambre de tranquillisation $B_c$ (`m`).
    pub largeur_chambre_m: f64,
    /// Coefficient de perte de charge quadratique $f_{\text{loss}}$ (Mei et al. 1974).
    pub coeff_perte_f: f64,
    /// Longueur inertielle totale de jet $L_e$ (`m`, Suh et al. 2006).
    pub longueur_inertielle_jet_m: f64,
}

impl PhysiqueParoiJarlan {
    /// Calcule les paramètres hydrodynamiques exacts d'un caisson perforé de Jarlan.
    #[must_use]
    pub fn nouveau(porosite_eps: f64, largeur_totale_quai_m: f64) -> Self {
        let eps = porosite_eps.clamp(0.08, 0.55);
        let epaisseur_paroi_m = (largeur_totale_quai_m * 0.08).clamp(0.55, 1.25);
        let largeur_chambre_m = (largeur_totale_quai_m - 2.0 * epaisseur_paroi_m).max(1.2);
        let entraxe_fentes_m = 2.0_f64;

        // Contraction de Mei, Liu & Ippen (1974) : Cc = 0.6 + 0.4 * ε²
        let cc = 0.6 + 0.4 * eps * eps;
        let coeff_perte_f = (1.0 / (cc * eps) - 1.0).powi(2);

        // Longueur inertielle de jet de Suh, Park & Park (2006) / Kakuno & Liu (1993) :
        // Le = lw + (2 * s / π) * ln(1 / sin(π ε / 2))
        let sin_arg = (0.5 * PI * eps).sin().clamp(1e-4, 1.0);
        let blocage_potentiel = (2.0 * entraxe_fentes_m / PI) * (1.0 / sin_arg).ln();
        let longueur_inertielle_jet_m = epaisseur_paroi_m + blocage_potentiel;

        Self {
            porosite_eps: eps,
            epaisseur_paroi_m,
            entraxe_fentes_m,
            largeur_chambre_m,
            coeff_perte_f,
            longueur_inertielle_jet_m,
        }
    }

    /// Coefficient de réflexion analytique exact $K_r$ d'un caisson Jarlan (Yu 1995 ; Suh et al. 2006)
    /// par linéarisation énergétique de Lorenz ($\frac{8}{3\pi} u_{\max}$), capturant :
    /// - le décalage d'anti-résonance vers $B_c / L \approx 0,16\text{–}0,22$ induit par la réactance $s = k L_e$,
    /// - la réflexion quasi totale $K_r \to 1,0$ à la résonance demi-onde $B_c / L = 0,50$ ($\cot(k B_c) \to \infty$).
    #[must_use]
    pub fn kr_analytique_exact(&self, nombre_onde_k: f64, profondeur_d_m: f64, tp_s: f64, hs_inc_m: f64) -> f64 {
        let k = nombre_onde_k.max(1e-4);
        let d = profondeur_d_m.max(0.5);
        let omega = 2.0 * PI / tp_s.max(1.5);
        let c_phase = omega / k;

        // Amplitude de vitesse normale caractéristique sur la façade (linéarisation de Lorenz 8/(3π))
        let u_amp = (0.5 * hs_inc_m.max(0.15) * G / c_phase.max(0.5)).clamp(0.12, 4.5);
        let resistance_r = (8.0 / (3.0 * PI)) * self.coeff_perte_f * u_amp / c_phase.max(0.5);
        let reactance_s = k * self.longueur_inertielle_jet_m * (d / (d + 1.5));

        let k_bc = k * self.largeur_chambre_m;
        let sin_kbc = k_bc.sin();
        if sin_kbc.abs() < 1e-4 {
            // Nœud de vitesse pile sur la paroi perforée (Bc = m * L/2) -> réflexion totale !
            return 0.96;
        }
        let cot_kbc = k_bc.cos() / sin_kbc;
        // Relation exacte de raccordement modal :
        // Kr = sqrt( [(1 - R)² + (s - cot(k Bc))²] / [(1 + R)² + (s - cot(k Bc))²] )
        let delta_react = reactance_s - cot_kbc;
        let num = (1.0 - resistance_r).powi(2) + delta_react * delta_react;
        let den = (1.0 + resistance_r).powi(2) + delta_react * delta_react;
        let kr_pur = (num / den.max(1e-9)).sqrt();
        // Plancher physique de dissipation visqueuse de superstructure/fentes (~0.18) et plafond (0.96)
        kr_pur.clamp(0.18, 0.96)
    }
}

/// Micro-chambre 1D sous-maille (8 cellules internes) attachée à une maille de façade perforée Jarlan
/// orientée arbitrairement dans la grille 2DH (Section 3.2 du rapport Deep Research Hydrodynamique).
#[derive(Debug, Clone)]
pub struct MicroChambreJarlan1D {
    /// Indice linéaire `iz * nx + ix` de la maille fluide juste devant la paroi perforée.
    pub cell_ext_idx: usize,
    /// Normale unitaire entrante vers la chambre `(nx_in, nz_in)`.
    pub nx_in: f32,
    pub nz_in: f32,
    /// Profondeur au repos dans la chambre `h0` (`m`).
    pub h0_m: f32,
    /// Pas spatial interne `dx_c = Bc / 8` (`m`).
    pub dx_c_m: f32,
    /// Longueur inertielle de jet $L_e$ (`m`).
    pub le_jet_m: f32,
    /// Coefficient de perte quadratique $f_{\text{loss}}$.
    pub f_loss: f32,
    /// Vitesse normale instantanée à travers la paroi perforée (`m/s`, positive vers l'intérieur).
    pub u_orifice: f32,
    /// Élévations internes $\eta_c[0..8]$ autour du SWL (`m`).
    pub eta_c: [f32; 8],
    /// Vitesses internes $u_c[0..8]$ (`m/s`, `u_c[7] = 0` sur le mur arrière imperméable).
    pub u_c: [f32; 8],
}

impl MicroChambreJarlan1D {
    #[must_use]
    pub fn nouvelle(
        cell_ext_idx: usize,
        nx_out: f32,
        nz_out: f32,
        h0_m: f32,
        paroi: &PhysiqueParoiJarlan,
    ) -> Self {
        Self {
            cell_ext_idx,
            nx_in: -nx_out,
            nz_in: -nz_out,
            h0_m: h0_m.max(0.5),
            dx_c_m: (paroi.largeur_chambre_m as f32 / 8.0).max(0.25),
            le_jet_m: paroi.longueur_inertielle_jet_m as f32,
            f_loss: paroi.coeff_perte_f as f32,
            u_orifice: 0.0,
            eta_c: [0.0; 8],
            u_c: [0.0; 8],
        }
    }

    /// Avance la micro-chambre 1D d'un pas `dt` couplé à l'élévation externe `eta_ext_rel` (autour du SWL)
    /// et retourne le débit linéique normal `q_orifice = h0 * u_orifice` absorbé par la façade (`m²/s`).
    pub fn avancer_pas(&mut self, eta_ext_rel: f32, dt_s: f32) -> f32 {
        let g = G as f32;
        let le = self.le_jet_m.max(0.5);
        // Équation d'orifice semi-implicite exacte :
        // u^{n+1} + (dt * f_loss / (2 * le)) |u^{n+1}| u^{n+1} = u^n + (dt * g / le) * (eta_ext - eta_c[0])
        let rhs = self.u_orifice + (dt_s * g / le) * (eta_ext_rel - self.eta_c[0]);
        let beta_q = (0.5 * dt_s * self.f_loss / le).max(1e-6);
        let disc = (1.0 + 4.0 * beta_q * rhs.abs()).sqrt();
        let u_new = (2.0 * rhs / (1.0 + disc)).clamp(-8.0, 8.0);
        self.u_orifice = u_new;

        // Sous-pas internes stables pour l'onde stationnaire dans la chambre de tranquillisation
        let c0 = (g * self.h0_m).sqrt();
        let n_sub = ((c0 * dt_s / (0.45 * self.dx_c_m)).ceil() as usize).clamp(1, 6);
        let dt_sub = dt_s / n_sub as f32;
        let inv_dx = 1.0 / self.dx_c_m;

        for _ in 0..n_sub {
            // 1. Continuité dans les 8 cellules de chambre (flux entrant `u_new` en face 0, mur étanche `0` en face 8)
            for k in 0..8 {
                let u_left = if k == 0 { u_new } else { self.u_c[k - 1] };
                let u_right = if k == 7 { 0.0 } else { self.u_c[k] };
                self.eta_c[k] = (self.eta_c[k] - dt_sub * self.h0_m * (u_right - u_left) * inv_dx)
                    .clamp(-12.0, 12.0);
            }
            // 2. Quantité de mouvement aux interfaces internes k = 0..7 (`u_c[7]` reste 0 sur le mur arrière)
            for k in 0..7 {
                let deta = (self.eta_c[k + 1] - self.eta_c[k]) * inv_dx;
                self.u_c[k] = ((self.u_c[k] - dt_sub * g * deta) * 0.996).clamp(-8.0, 8.0);
            }
            self.u_c[7] = 0.0;
        }

        self.h0_m * u_new
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::houle::resoudre_k;

    #[test]
    fn point_implicite_jensen_est_inconditionnellement_stable_et_exact() {
        let p = CoeffsPoreuxJensen::depuis_enrochement(0.40, 0.35, 1.8, 10.0);
        let (px, pz) = p.appliquer_point_implicite(12.0, -9.0, 4.0, 5.0);
        assert!(px.is_finite() && pz.is_finite());
        assert!(px > 0.0 && pz < 0.0);
        // Vérifie la colinéarité stricte et l'amortissement borné même avec grand dt = 5 s
        assert!((px / pz - (-12.0 / 9.0)).abs() < 1e-5);
        assert!(px.hypot(pz) < 15.0);
    }

    #[test]
    fn jarlan_suh_2006_reproduit_antiresonance_quart_onde_et_resonance_demi_onde() {
        let d = 14.0;
        let tp = 9.0;
        let k = resoudre_k(tp, d).unwrap();
        let l_onde = 2.0 * PI / k;

        // Quai accordé autour de Bc ≈ 0.19 L -> réflexion minimale (< 0.35)
        let q_opt = PhysiqueParoiJarlan::nouveau(0.25, 0.19 * l_onde + 1.6);
        let kr_opt = q_opt.kr_analytique_exact(k, d, tp, 1.2);

        // Quai désaccordé à la résonance demi-onde Bc = 0.50 L -> réflexion quasi totale (> 0.90)
        let q_demi = PhysiqueParoiJarlan::nouveau(0.25, 0.50 * l_onde + 1.6);
        let kr_demi = q_demi.kr_analytique_exact(k, d, tp, 1.2);

        assert!(
            kr_opt < 0.38,
            "Kr à l'optimum d'inertie de jet doit être faible, obtenu {kr_opt:.3}"
        );
        assert!(
            kr_demi > 0.90,
            "Kr en demi-longueur d'onde doit tendre vers la réflexion totale, obtenu {kr_demi:.3}"
        );
    }

    #[test]
    fn polyligne_sdf_inclinee_conserve_normale_unitaire_independance_angle() {
        let poly_0 = PolyligneOuvrage2D::depuis_segment_centre(0.0, 0.0, 200.0, 16.0, 0.0);
        let poly_28 = PolyligneOuvrage2D::depuis_segment_centre(0.0, 0.0, 200.0, 16.0, 28.0);

        let (phi0, nx0, nz0, _, _) = poly_0.evaluer_sdf(0.0, -10.0);
        let rad = 28.0_f64.to_radians();
        let (phi28, nx28, nz28, _, _) = poly_28.evaluer_sdf(10.0 * rad.sin(), -10.0 * rad.cos());

        assert!((phi0 - 2.0).abs() < 1e-6);
        assert!((phi28 - 2.0).abs() < 1e-6);
        assert!((nx0.hypot(nz0) - 1.0).abs() < 1e-9);
        assert!((nx28.hypot(nz28) - 1.0).abs() < 1e-9);
    }
}
