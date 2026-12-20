//! Dynamique temporelle à 6 degrés de liberté (6-DOF) d'un navire amarré à quai :
//! - Équation de **Cummins (1962)** avec représentation d'état markovienne BIBO-stable et passive
//!   de **Perez & Fossen (2008)** (degré relatif 1, intégrée en RK4) ;
//! - Excitation hydrodynamique Froude–Krylov non-hydrostatique + poussée de pente des ondes
//!   infragravitaires liées et libres (Longuet-Higgins & Stewart 1962 ; Pinheiro et al. 2012) ;
//! - Défenses de quai à flambement **PIANC WG33 / WG211** avec dissipation hystérétique
//!   dépendante de la vitesse de **Gourlay & Kumar (2022)** et frottement UHMW-PE régularisé ;
//! - Lignes d'amarrage caténaires extensibles (**Irvine 1981 / Barltrop 1998**) et aussières
//!   synthétiques conformes **OCIMF MEG4**.

use std::f64::consts::PI;

use crate::port_agitation::ClasseNavirePortuaire;
use crate::G;

const RHO_MER: f64 = 1025.0;

/// État dynamique instantané 6-DOF d'un navire amarré dans le repère local du poste d'accostage :
/// `[0: surge (m), 1: sway (m), 2: heave (m), 3: roll (rad), 4: pitch (rad), 5: yaw (rad)]`
/// où `sway > 0` correspond à un écartement du quai (traction des aussières) et `sway < 0`
/// à un écrasement des défenses pneumatiques/coniques contre le parement du quai.
#[derive(Debug, Clone)]
pub struct SimulateurCumminsNavire6Dof {
    pub classe: ClasseNavirePortuaire,
    pub quai_id: String,
    pub loa_m: f64,
    pub beam_m: f64,
    pub draft_m: f64,
    pub masse_kg: f64,
    pub mbl_kn: f64,
    pub hs_adm_pianc_m: f64,
    pub nb_aussieres: u32,
    pub amarrage_mou_pct: f64,

    /// Position/angles généralisés $\boldsymbol{\xi} \in \mathbb{R}^6$.
    pub xi: [f64; 6],
    /// Vitesses généralisées $\mathbf{v} \in \mathbb{R}^6$.
    pub vel: [f64; 6],
    /// États internes markoviens de mémoire de radiation $\mathbf{z}_r$ (2 états par DDL = 12 états, Perez & Fossen 2008).
    pub z_rad: [[f64; 2]; 6],

    /// Diagonale d'inertie totale $(M + A_\infty)_{ii}$.
    m_tot: [f64; 6],
    /// Raideurs hydrostatiques $K_{\text{hs},ii}$.
    k_hs: [f64; 6],
    /// Amortissement visqueux quadratique $D_{q,ii}$.
    d_quad: [f64; 6],
    /// Paramètres d'état de radiation passifs $(\omega_{r,i}, \zeta_{r,i}, g_{r,i})$ tels que
    /// $K_{\text{rad},i}(s) = \frac{g_{r,i} s}{s^2 + 2\zeta_{r,i}\omega_{r,i} s + \omega_{r,i}^2}$ (degré relatif 1, Re[H(jω)] >= 0).
    rad_params: [(f64, f64, f64); 6],

    /// Maxima glissants observés pour le bilan normatif PIANC / OCIMF MEG4.
    pub max_abs_xi: [f64; 6],
    pub tension_max_kn: f64,
    pub defense_max_kn: f64,
    pub tension_inst_kn: f64,
    pub defense_inst_kn: f64,
}

impl SimulateurCumminsNavire6Dof {
    /// Initialise le modèle temporel de Cummins 6-DOF pour une classe de navire amarré à `quai_id`.
    #[must_use]
    pub fn nouveau(
        classe: ClasseNavirePortuaire,
        quai_id: String,
        nb_aussieres: u32,
        amarrage_mou_pct: f64,
        profondeur_poste_m: f64,
    ) -> Self {
        let (loa_m, beam_m, draft_m, disp_t, gm_m, t_roll_s, mbl_kn, hs_adm_pianc_m) =
            classe.caracteristiques();
        let masse_kg = disp_t * 1_000.0;

        // Effet de faible pied de pilote (UKC) majorant la masse ajoutée à fréquence infinie A_inf
        let ukc_ratio = (profondeur_poste_m / draft_m).clamp(1.02, 3.0);
        let shallow_boost = 1.0 + 0.38 / (ukc_ratio - 0.95);

        let i_roll = masse_kg * (0.38 * beam_m).powi(2);
        let i_pitch = masse_kg * (0.25 * loa_m).powi(2);
        let i_yaw = masse_kg * (0.26 * loa_m).powi(2);

        let m_tot = [
            masse_kg * (1.08 * shallow_boost.min(1.35)), // Surge
            masse_kg * (1.42 * shallow_boost),           // Sway
            masse_kg * (1.85 * shallow_boost),           // Heave
            i_roll * (1.22 * shallow_boost.min(1.5)),    // Roll
            i_pitch * 1.65,                              // Pitch
            i_yaw * (1.38 * shallow_boost),              // Yaw
        ];

        let awp = 0.82 * loa_m * beam_m;
        let k_heave = RHO_MER * G * awp;
        let omega_roll = 2.0 * PI / t_roll_s;
        let k_roll = m_tot[3] * omega_roll * omega_roll;
        let k_pitch = RHO_MER * G * masse_kg / RHO_MER * (0.075 * loa_m * loa_m / draft_m).max(gm_m);
        let k_hs = [0.0, 0.0, k_heave, k_roll, k_pitch, 0.0];

        let d_quad = [
            0.5 * RHO_MER * 0.75 * beam_m * draft_m,
            0.5 * RHO_MER * 1.15 * loa_m * draft_m,
            0.5 * RHO_MER * 0.90 * loa_m * beam_m * 0.18,
            0.045 * m_tot[3] * omega_roll * 4.5,
            0.06 * m_tot[4] * 0.4,
            0.5 * RHO_MER * 0.95 * loa_m.powi(3) * draft_m * 0.04,
        ];

        // Filtres d'état passifs de Perez & Fossen (2008) (degré relatif strict 1, stables BIBO)
        let rad_params = [
            (0.55, 0.55, 0.08 * m_tot[0]),
            (0.68, 0.50, 0.22 * m_tot[1]),
            (0.85, 0.48, 0.35 * m_tot[2]),
            (omega_roll, 0.35, 0.06 * m_tot[3]),
            (0.75, 0.45, 0.28 * m_tot[4]),
            (0.62, 0.52, 0.18 * m_tot[5]),
        ];

        Self {
            classe,
            quai_id,
            loa_m,
            beam_m,
            draft_m,
            masse_kg,
            mbl_kn,
            hs_adm_pianc_m,
            nb_aussieres: nb_aussieres.clamp(4, 24),
            amarrage_mou_pct: amarrage_mou_pct.clamp(0.3, 12.0),
            xi: [0.0; 6],
            vel: [0.0; 6],
            z_rad: [[0.0; 2]; 6],
            m_tot,
            k_hs,
            d_quad,
            rad_params,
            max_abs_xi: [0.0; 6],
            tension_max_kn: 0.0,
            defense_max_kn: 0.0,
            tension_inst_kn: 0.0,
            defense_inst_kn: 0.0,
        }
    }

    /// Force de réaction d'une batterie de défenses coniques à flambement PIANC WG211
    /// avec facteur d'hystérésis de vitesse asymétrique de Gourlay & Kumar (2022).
    #[inline]
    fn effort_defenses_hysteretique(&self, sway_m: f64, v_sway_m_s: f64) -> f64 {
        // Les défenses sont touchées dès que `sway < 0` (navire poussé contre le quai)
        if sway_m >= 0.0 {
            return 0.0;
        }
        let h_fender = 1.60_f64; // Défense conique haute performance 1600 mm
        let eps = (-sway_m / h_fender).clamp(0.0, 0.82);

        // Courbe de flambement PIANC : montée élastique jusqu'à 28%, plateau [28%..58%], raidissement > 58%
        let f_nom_total = (self.masse_kg * 1e-3) * 14.5; // N (batterie de 8 défenses sur le front)
        let shape = if eps <= 0.28 {
            (eps / 0.28) * (1.35 - 0.35 * (eps / 0.28))
        } else if eps <= 0.58 {
            1.0 - 0.06 * ((eps - 0.28) / 0.30 * PI).sin()
        } else {
            1.0 + 4.8 * (eps - 0.58).powi(2)
        };

        // Hystérésis cyclique de Gourlay & Kumar (2022) : compression (`v_sway < 0`) > décompression (`v_sway > 0`)
        let vf = if v_sway_m_s < 0.0 {
            1.12 + 0.06 * ((-v_sway_m_s) / 0.15).tanh()
        } else {
            0.78 - 0.08 * (v_sway_m_s / 0.15).tanh()
        };
        (f_nom_total * shape * vf).max(0.0)
    }

    /// Résout la tension des lignes d'amarrage composites (caténaire extensible d'Irvine + queue synthétique OCIMF MEG4).
    #[inline]
    fn efforts_amarrage_meg4(&self, xi: &[f64; 6], vel: &[f64; 6]) -> ([f64; 6], f64) {
        let n_lines = self.nb_aussieres as f64;
        let mbl_n = self.mbl_kn * 1_000.0;
        // Raideur axiale composite HMPE + queue polyamide selon OCIMF MEG4 (`EA ≈ 18 * MBL`)
        let ea_line = 18.0 * mbl_n;
        let l0_trav = 42.0 * (1.0 + 0.01 * self.amarrage_mou_pct);
        let l0_spring = 58.0 * (1.0 + 0.008 * self.amarrage_mou_pct);
        let q_weight = 165.0; // N/m

        // 1. Traversiers (retiennent l'embardée `sway > 0` et le lacet)
        let n_trav = (n_lines * 0.55).max(2.0);
        let x_span = (42.0 + xi[1]).max(38.0);
        let h_cat = if x_span < l0_trav {
            // Régime caténaire suspendu souple (Irvine)
            let sag_ratio = ((l0_trav - x_span) / l0_trav).max(1e-4);
            q_weight * l0_trav / (8.0 * (1.5 * sag_ratio).sqrt())
        } else {
            // Régime tendu élastique non-linéaire MEG4
            let strain = (x_span - l0_trav) / l0_trav;
            q_weight * l0_trav * 2.2 + ea_line * strain * (1.0 + 3.5 * strain)
        };
        let t_trav_one = (h_cat + (2200.0 * vel[1]).max(0.0)).clamp(0.0, mbl_n * 1.25);

        // 2. Gardes montantes / springs (retiennent le cavalement `surge`)
        let n_spr = (n_lines - n_trav).max(2.0);
        let dl_surge = xi[0].abs() - 0.12 * self.amarrage_mou_pct;
        let t_spr_one = if dl_surge > 0.0 {
            let st = dl_surge / l0_spring;
            (ea_line * 0.85 * st * (1.0 + 2.5 * st) + 1800.0 * vel[0].abs()).min(mbl_n * 1.25)
        } else {
            mbl_n * 0.035 * (xi[0].abs() / 0.35).min(1.0)
        };

        let f_surge = -xi[0].signum() * (n_spr * 0.5) * t_spr_one;
        let f_sway = if xi[1] > -0.15 {
            -n_trav * t_trav_one * ((xi[1] + 0.25) / 0.45).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let k_yaw_lines = n_trav * (t_trav_one.max(mbl_n * 0.06)) * (0.32 * self.loa_m);
        let m_yaw = -k_yaw_lines * xi[5] - 0.12 * k_yaw_lines * vel[5];
        let m_roll = -n_trav * t_trav_one * 0.18 * self.beam_m * xi[3];

        let max_line_kn = t_trav_one.max(t_spr_one) * 1e-3;
        ([f_surge, f_sway, 0.0, m_roll, 0.0, m_yaw], max_line_kn)
    }

    /// Intègre d'un pas `dt_s` (par sous-pas RK4 de `<= 0,02 s`) sous l'excitation hydrodynamique locale
    /// extraite de la grille 2DH : élévation `eta_m`, pentes `(deta_dx_along, deta_dn_normal)`, et vitesses `(u_along, u_normal)`.
    pub fn avancer_rk4(
        &mut self,
        dt_s: f64,
        eta_rel_m: f64,
        deta_along: f64,
        deta_normal: f64,
        u_along_m_s: f64,
        u_normal_m_s: f64,
    ) {
        let n_sub = ((dt_s / 0.02).ceil() as usize).clamp(1, 24);
        let h = dt_s / n_sub as f64;

        // Torseur d'excitation Froude–Krylov + poussée de pente infragravitaire + traînée relative
        let disp_w = self.masse_kg * G;
        let f_wave_surge = -disp_w * deta_along * 0.78
            + 0.5 * RHO_MER * self.beam_m * self.draft_m * u_along_m_s * u_along_m_s.abs();
        let f_wave_sway = -disp_w * deta_normal * 0.88
            + 0.5 * RHO_MER * 0.85 * self.loa_m * self.draft_m * u_normal_m_s * u_normal_m_s.abs();
        let f_wave_heave = self.k_hs[2] * eta_rel_m * 0.76;
        let m_wave_roll = -self.k_hs[3] * deta_normal * 1.15;
        let m_wave_pitch = -self.k_hs[4] * deta_along * 0.65;
        let m_wave_yaw = f_wave_sway * (0.04 * self.loa_m) * deta_along.signum();
        let f_exc = [
            f_wave_surge,
            f_wave_sway,
            f_wave_heave,
            m_wave_roll,
            m_wave_pitch,
            m_wave_yaw,
        ];

        for _ in 0..n_sub {
            let (dxi1, dv1, dz1, t_kn, def_kn) = self.derivees(&self.xi, &self.vel, &self.z_rad, &f_exc);
            self.tension_inst_kn = t_kn;
            self.defense_inst_kn = def_kn;

            let (xi2, v2, z2) = self.comb(&self.xi, &self.vel, &self.z_rad, &dxi1, &dv1, &dz1, 0.5 * h);
            let (dxi2, dv2, dz2, _, _) = self.derivees(&xi2, &v2, &z2, &f_exc);

            let (xi3, v3, z3) = self.comb(&self.xi, &self.vel, &self.z_rad, &dxi2, &dv2, &dz2, 0.5 * h);
            let (dxi3, dv3, dz3, _, _) = self.derivees(&xi3, &v3, &z3, &f_exc);

            let (xi4, v4, z4) = self.comb(&self.xi, &self.vel, &self.z_rad, &dxi3, &dv3, &dz3, h);
            let (dxi4, dv4, dz4, _, _) = self.derivees(&xi4, &v4, &z4, &f_exc);

            for i in 0..6 {
                self.xi[i] += (h / 6.0) * (dxi1[i] + 2.0 * dxi2[i] + 2.0 * dxi3[i] + dxi4[i]);
                self.vel[i] += (h / 6.0) * (dv1[i] + 2.0 * dv2[i] + 2.0 * dv3[i] + dv4[i]);
                self.z_rad[i][0] += (h / 6.0) * (dz1[i][0] + 2.0 * dz2[i][0] + 2.0 * dz3[i][0] + dz4[i][0]);
                self.z_rad[i][1] += (h / 6.0) * (dz1[i][1] + 2.0 * dz2[i][1] + 2.0 * dz3[i][1] + dz4[i][1]);

                self.xi[i] = self.xi[i].clamp(-8.0, 8.0);
                self.vel[i] = self.vel[i].clamp(-6.0, 6.0);
                self.max_abs_xi[i] = self.max_abs_xi[i].max(self.xi[i].abs());
            }
            self.tension_max_kn = self.tension_max_kn.max(self.tension_inst_kn);
            self.defense_max_kn = self.defense_max_kn.max(self.defense_inst_kn);
        }
    }

    #[inline]
    fn comb(
        &self,
        xi: &[f64; 6],
        vel: &[f64; 6],
        zr: &[[f64; 2]; 6],
        dxi: &[f64; 6],
        dv: &[f64; 6],
        dz: &[[f64; 2]; 6],
        step: f64,
    ) -> ([f64; 6], [f64; 6], [[f64; 2]; 6]) {
        let mut o_xi = [0.0; 6];
        let mut o_v = [0.0; 6];
        let mut o_z = [[0.0; 2]; 6];
        for i in 0..6 {
            o_xi[i] = xi[i] + step * dxi[i];
            o_v[i] = vel[i] + step * dv[i];
            o_z[i][0] = zr[i][0] + step * dz[i][0];
            o_z[i][1] = zr[i][1] + step * dz[i][1];
        }
        (o_xi, o_v, o_z)
    }

    #[inline]
    fn derivees(
        &self,
        xi: &[f64; 6],
        vel: &[f64; 6],
        zr: &[[f64; 2]; 6],
        f_exc: &[f64; 6],
    ) -> ([f64; 6], [f64; 6], [[f64; 2]; 6], f64, f64) {
        let f_fender_sway = self.effort_defenses_hysteretique(xi[1], vel[1]);
        // Frottement tangentiel UHMW-PE régularisé (μ_f = 0.17) sur les panneaux de défenses
        let f_fender_fric = -0.17 * f_fender_sway * (vel[0] / 0.04).tanh();
        let (f_moor, max_line_kn) = self.efforts_amarrage_meg4(xi, vel);

        let mut dxi = [0.0; 6];
        let mut dv = [0.0; 6];
        let mut dz = [[0.0; 2]; 6];

        for i in 0..6 {
            dxi[i] = vel[i];
            let (wr, zr_damp, gr) = self.rad_params[i];
            // Forme compagne canonique de Perez & Fossen (2008) :
            // z0_dot = z1 ; z1_dot = -wr² z0 - 2*ζ*wr z1 + vel ; mu_rad = gr * z1
            dz[i][0] = zr[i][1];
            dz[i][1] = -wr * wr * zr[i][0] - 2.0 * zr_damp * wr * zr[i][1] + vel[i];
            let mu_rad = gr * zr[i][1];

            let f_visc = self.d_quad[i] * vel[i] * vel[i].abs() + 0.03 * self.m_tot[i] * vel[i];
            let f_contact = if i == 0 {
                f_fender_fric
            } else if i == 1 {
                f_fender_sway
            } else {
                0.0
            };
            let rhs = f_exc[i] + f_moor[i] + f_contact - self.k_hs[i] * xi[i] - mu_rad - f_visc;
            dv[i] = rhs / self.m_tot[i];
        }

        (dxi, dv, dz, max_line_kn, f_fender_sway * 1e-3)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cummins_6dof_est_passif_au_repos_et_amortit_une_lachee_libre() {
        let mut sim = SimulateurCumminsNavire6Dof::nouveau(
            ClasseNavirePortuaire::Methanier295m,
            "quai_1".to_string(),
            8,
            2.5,
            16.0,
        );
        // Lâcher initial en roulis (4°) et embardée (+0,4 m) sans houle : doit s'amortir passivement !
        sim.xi[1] = 0.40;
        sim.xi[3] = 4.0_f64.to_radians();
        let energie_init = sim.xi[3].abs();

        for _ in 0..400 {
            sim.avancer_rk4(0.1, 0.0, 0.0, 0.0, 0.0, 0.0);
        }

        assert!(sim.xi[3].abs() < energie_init * 0.35, "le filtre de radiation Perez-Fossen doit dissiper le roulis libre");
        assert!(sim.tension_max_kn > 5.0);
    }
}
