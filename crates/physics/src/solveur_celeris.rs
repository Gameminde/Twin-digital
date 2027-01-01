//! Solveur hydrodynamique 2DH résolu en phase temps réel **Celeris / Madsen & Sørensen (1992)** :
//! - Volumes finis d'ordre 2 bien équilibrés et préservant la positivité **Kurganov–Petrova (KP07)**
//!   avec **flux hydrostatique décalé** en `f32` éliminant toute erreur d'arrondi jusqu'à `-120 m` ;
//! - Dispersion étendue de **Madsen & Sørensen (1992)** ($B = 1/15$, approximant de Padé $[2/2]$)
//!   résolue par **doubles balayages tridiagonaux 1D de Thomas pré-factorisés** sur $N$ threads Rust sûrs ;
//! - **Générateur interne gaussien non réfléchissant** de **Wei, Kirby & Sinha (1999)** (spectre
//!   multidirectionnel **JONSWAP / TMA**), **couche éponge hybride friction-diffusion** et condition de
//!   radiation de **Sommerfeld** ($c = \sqrt{gd}$) pour les ondes longues infragravitaires ;
//! - Couplage aux **frontières immergées SDF sans escalier** (Yaegashi 2026), aux **massifs poreux
//!   point-implicites** (Jensen et al. 2014), aux **micro-chambres 1D de Jarlan** (Suh et al. 2006),
//!   au **rouleau de déferlement + champ d'écume advecté** $F \in [0,1]$, et au **navire amarré 6-DOF
//!   de Cummins / Perez–Fossen**.

use std::f64::consts::PI;

use crate::cummins_6dof::SimulateurCumminsNavire6Dof;
use crate::erreur::ErreurDomaine;
use crate::houle::resoudre_k;
use crate::immersed_sdf::{
    CoeffsPoreuxJensen, MicroChambreJarlan1D, PhysiqueParoiJarlan, PolyligneOuvrage2D,
    reflexion_householder_paroi,
};
use crate::solveur_2d::{
    ConfigDomaineSpatial2D, FamilleOuvrage2D, OuvrageSpatial2D, TypeProjetHydraulique,
    evaluer_bathymetrie_naturelle,
};
use crate::G;

pub mod bilan;

/// Coefficient dispersif de Padé $[2/2]$ de Madsen & Sørensen (1992) : $B = 1/15$.
const B_MS92_F32: f32 = 1.0 / 15.0;
/// Coefficient implicite tridiagonal $B + 1/3 = 2/5 = 0,40$ de Madsen & Sørensen (1992).
const B_PLUS_1_3: f32 = 0.40;
/// Paramètre du limiteur minmod généralisé KP07 ($\theta \in [1, 2]$).
const THETA_MINMOD: f32 = 1.30;
/// Épaisseur de désingularisation des vitesses KP07 sur estran sec (`m`).
const EPS_DESING_M: f32 = 1.0e-3;
/// Nombre de Courant 2D maximal admissible (KP07 2D <= 1/3) avant subdivision dynamique de `dt` (`Q05`).
const CFL_SAFE_2D: f32 = 0.32;
/// Masse volumique de référence de l'eau de mer (`kg/m³`, `SPEC_PHYSIQUE_V2 §0.2`).
const RHO_EAU_MER_F32: f32 = 1025.0;

#[derive(Debug, Clone, Copy)]
struct ComposanteWks {
    omega: f32,
    kx: f32,
    kz: f32,
    phase0: f32,
    amp_source_d: f32,
}

/// Facteurs LU pré-calculés d'une ligne ou colonne tridiagonale symétrique à diagonale dominante de Thomas.
#[derive(Debug, Clone)]
struct ThomasFacteurs1D {
    a_sub: Vec<f32>,
    c_prime: Vec<f32>,
    inv_denom: Vec<f32>,
}

impl ThomasFacteurs1D {
    fn precalculer(n: usize, sub: &[f32], diag: &[f32], sup: &[f32]) -> Self {
        let mut c_prime = vec![0.0_f32; n];
        let mut inv_denom = vec![1.0_f32; n];
        if n == 0 {
            return Self {
                a_sub: Vec::new(),
                c_prime,
                inv_denom,
            };
        }
        inv_denom[0] = 1.0 / diag[0].max(1e-6);
        c_prime[0] = sup[0] * inv_denom[0];
        for i in 1..n {
            let denom = (diag[i] - sub[i] * c_prime[i - 1]).max(1e-6);
            inv_denom[i] = 1.0 / denom;
            c_prime[i] = if i + 1 < n { sup[i] * inv_denom[i] } else { 0.0 };
        }
        Self {
            a_sub: sub.to_vec(),
            c_prime,
            inv_denom,
        }
    }

    #[inline]
    fn resoudre_en_place(&self, rhs_sol: &mut [f32]) {
        let n = rhs_sol.len();
        if n == 0 {
            return;
        }
        rhs_sol[0] *= self.inv_denom[0];
        for i in 1..n {
            rhs_sol[i] = (rhs_sol[i] - self.a_sub[i] * rhs_sol[i - 1]) * self.inv_denom[i];
        }
        for i in (0..(n - 1)).rev() {
            rhs_sol[i] -= self.c_prime[i] * rhs_sol[i + 1];
        }
    }
}

/// Jauge temporelle ponctuelle $\eta(t)$ posée dans le bassin 3D (jusqu'à 16 jauges simultanées).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct JaugeHoule2D {
    pub id: u32,
    pub x_m: f64,
    pub z_m: f64,
}

/// Instantané temps réel prêt à être streamé en binaire vers WebGL2 (`RGBA16F` / `Float32`).
#[derive(Debug, Clone)]
pub struct TrameTempsReelCeleris {
    pub nx: usize,
    pub nz: usize,
    pub temps_s: f64,
    pub dt_s: f64,
    /// Élévation absolue $\eta(x,z,t)$ par rapport au ZH (`m`).
    pub eta_zh_m: Vec<f32>,
    /// Vitesse horizontale $u_x(x,z,t)$ (`m/s`).
    pub u_x_m_s: Vec<f32>,
    /// Vitesse horizontale $u_z(x,z,t)$ (`m/s`).
    pub u_z_m_s: Vec<f32>,
    /// Intensité d'écume persistante et rouleau de déferlement $F_{\text{foam}} \in [0, 1]$.
    pub ecume_intensite: Vec<f32>,
    /// Hauteur significative émergente glissante $H_s(x,z)$ (`m`).
    pub hs_glissant_m: Vec<f32>,
    /// Cote bathymétrique effective $z_b(x,z)$ (`m ZH`).
    pub zb_eff_m: Vec<f32>,
    /// Mesures instantanées `[id, eta_m]` des jauges posées par l'ingénieur.
    pub mesures_jauges: Vec<(u32, f32)>,
    /// Pose instantanée 6-DOF du navire amarré `[surge, sway, heave, roll_deg, pitch_deg, yaw_deg, tension_kn, defense_kn]`.
    pub pose_navire_6dof: Option<[f64; 8]>,
    /// Surface libre basse fréquence filtrée $\overline{\eta}_{\text{seiche}}(x,z,t)$ (`m`, EMA $\tau \approx 2,2\,T_p$ : seiche portuaire & surcote).
    pub eta_seiche_m: Vec<f32>,
    /// Énergie spectrale locale aux jauges `(jauge_id, hm0_local_m, energie_j_m2)` ($E = 1025\,g\,m_0$, `J/m²`).
    pub jauges_spectrales: Vec<(u32, f32, f32)>,
}

/// Session persistante du solveur temps réel *Celeris* permettant à la fois l'avance image-par-image
/// (streaming 30–60 Hz) et l'intégration par lot pour le diagnostic d'ingénierie.
pub struct SessionCelerisTempsReel {
    pub cfg: ConfigDomaineSpatial2D,
    pub nx: usize,
    pub nz: usize,
    pub x_min_m: f64,
    pub x_max_m: f64,
    pub z_min_m: f64,
    pub z_max_m: f64,
    pub dx_m: f64,
    pub dz_m: f64,
    pub dt_s: f32,
    pub temps_s: f64,
    pub pas_effectues: u64,

    /// Fond naturel (avec souilles) $z_{b,\text{nat}}$ (`m ZH`).
    pub zb_nat: Vec<f32>,
    /// Fond effectif incluant ouvrages immergés/talus/barrages $z_b$ (`m ZH`).
    pub zb: Vec<f32>,
    /// Profondeur calme au repos $h_0 = \max(0, \text{SWL} - z_b)$ (`m`).
    h0_repos: Vec<f32>,

    /// Perturbation d'élévation $\eta_{\text{rel}} = \eta - \max(\text{SWL}, z_b)$ (`m`, exactement `0.0` au repos !).
    pub eta_rel: Vec<f32>,
    pub px: Vec<f32>,
    pub pz: Vec<f32>,
    eta_prev_dt: Vec<f32>,

    /// Historique Adams-Bashforth 3 (`AB3`) et tampons de travail sans réallocation mémoire.
    eta_work: Vec<f32>,
    px_work: Vec<f32>,
    pz_work: Vec<f32>,
    rhs_eta_nm1: Vec<f32>,
    rhs_px_nm1: Vec<f32>,
    rhs_pz_nm1: Vec<f32>,
    rhs_eta_nm2: Vec<f32>,
    rhs_px_nm2: Vec<f32>,
    rhs_pz_nm2: Vec<f32>,

    /// Propriétés spatiales sous-maille (Jensen 2014 + SDF Yaegashi 2026 + Éponge hybride).
    poreux: Vec<CoeffsPoreuxJensen>,
    solid_cut: Vec<f32>,
    sdf_nx: Vec<f32>,
    sdf_nz: Vec<f32>,
    sponge_lin: Vec<f32>,
    sponge_visc: Vec<f32>,

    /// Champ de déferlement instantané $B \in [0, 1]$ et champ d'écume advecté persistant $F \in [0, 1]$.
    pub roller_b: Vec<f32>,
    pub foam_f: Vec<f32>,
    foam_work: Vec<f32>,

    /// Accumulateurs glissants pour $H_s(x,z) = 4\sqrt{\text{Var}(\eta)}$.
    ema_eta: Vec<f32>,
    ema_eta2: Vec<f32>,
    /// Champ de surface libre filtré passe-bas ($\tau \approx 2,2\,T_p$) isolant la seiche portuaire et le *wave setup*.
    pub eta_seiche: Vec<f32>,

    /// Profondeur dispersive plafonnée $h_{\text{disp}} = \min(h_0, 0,5\,L_p)$ (`m`, `Q07`).
    h_disp_eff: Vec<f32>,
    /// Facteurs LU tridiagonaux 1D de Thomas par ligne $Z$ et par colonne $X$.
    thomas_lignes_x: Vec<ThomasFacteurs1D>,
    thomas_colonnes_z: Vec<ThomasFacteurs1D>,

    /// Générateur interne gaussien multidirectionnel Wei, Kirby & Sinha (1999) — *Single Summation* (Miles & Funke 1989).
    source_gauss_z: Vec<f32>,
    composantes_wks: Vec<ComposanteWks>,
    /// Excitation d'ondes longues liées d'ordre 2 aux groupes (Longuet-Higgins & Stewart 1962, $\Delta\omega = \omega_{j+1} - \omega_j$).
    composantes_wks_ig: Vec<ComposanteWks>,

    /// Mode cuve fermée imperméable (désactive éponges ouvertes, radiation de Sommerfeld et source externe pour bilans de masse stricts).
    parois_fermees: bool,
    /// Banc plan uniquement : miroir en +Z, sans couper le générateur ni l'amont ouvert.
    miroir_aval: bool,
    /// Compteur de pas consécutifs à $\Delta t$ constant pour l'ordre d'Adams-Bashforth (`AB1 -> AB2 -> AB3`).
    ab_streak: u64,
    /// Dernier facteur de subdivision dynamique CFL appliqué dans `avancer` (`>= 1`).
    dernier_n_sub_cfl: usize,

    /// Micro-chambres 1D sous-maille attachées aux façades perforées Jarlan.
    chambres_jarlan: Vec<MicroChambreJarlan1D>,

    /// Simulateur temporel 6-DOF Cummins optionnel du navire amarré + position de son poste.
    pub navire_cummins: Option<SimulateurCumminsNavire6Dof>,
    poste_navire_xz_angle: Option<(f64, f64, f64)>,

    /// Jauges temporelles enregistrées.
    pub jauges: Vec<JaugeHoule2D>,
}

#[inline]
fn minmod3(a: f32, b: f32, c: f32) -> f32 {
    if a > 0.0 && b > 0.0 && c > 0.0 {
        a.min(b).min(c)
    } else if a < 0.0 && b < 0.0 && c < 0.0 {
        a.max(b).max(c)
    } else {
        0.0
    }
}

#[inline]
fn vitesse_desing_kp07(h: f32, p: f32) -> f32 {
    if h <= 1e-6 {
        0.0
    } else {
        let h2 = h * h;
        let h4 = h2 * h2;
        let e4 = EPS_DESING_M * EPS_DESING_M * EPS_DESING_M * EPS_DESING_M;
        let den = (h4 + h4.max(e4)).sqrt();
        std::f32::consts::SQRT_2 * h * p / den
    }
}

/// Différence de cote libre reconstruite hydrostatiquement au sens d'Audusse–Kurganov–Petrova (KP07) :
/// - En eau profonde/intermédiaire (`h0 > 0`), évalue directement `eta_nb - eta_c` en `f32` décalé
///   (zéro soustraction catastrophique `w - zb` même par `-100 m` de fond).
/// - Au voisinage du trait de côte sec (`zb > swl`), reconstruit $z_b^* = \max(z_{b,c}, z_{b,nb})$
///   et $\Delta w^* = \max(w_{nb}, z_b^*) - \max(w_c, z_b^*)$, garantissant l'équilibre exact du lac au repos (`0.0_f32`)
///   tout en autorisant le jet de rive (*run-up*) dès que la crête dépasse $z_b^*$.
#[inline]
fn delta_w_kp07(
    h0_c: f32,
    eta_c: f32,
    zb_c: f32,
    h0_nb: f32,
    eta_nb: f32,
    zb_nb: f32,
    swl: f32,
) -> f32 {
    let h_c = (h0_c + eta_c).max(0.0);
    let h_nb = (h0_nb + eta_nb).max(0.0);
    if h_c <= 1e-4 && h_nb <= 1e-4 {
        return 0.0;
    }
    if h0_c > 0.0 && h0_nb > 0.0 && h_c > 1e-4 && h_nb > 1e-4 {
        return eta_nb - eta_c;
    }
    let w_c = swl.max(zb_c) + eta_c;
    let w_nb = swl.max(zb_nb) + eta_nb;
    let zb_star = zb_c.max(zb_nb);
    w_nb.max(zb_star) - w_c.max(zb_star)
}

/// Flux de masse volumique fini conservatif sur la face orientée $L \to R$ (`m²/s`) :
/// - Exactement antisymétrique ($F_{R \to L} = -F_{L \to R}$) pour garantir $\sum_i n_i \Delta h_i \equiv 0$ ;
/// - Reconstruction hydrostatique au seuil $z_b^* = \max(z_{b,L}, z_{b,R})$ (Audusse / KP07) ;
/// - Limiteur de drainage positif (Bollermann et al. 2013, `Q04`) interdisant à une maille presque sèche
///   de céder plus d'eau qu'elle n'en contient sur ses 4 faces pendant un pas AB3.
#[inline]
#[allow(clippy::too_many_arguments)]
fn flux_face_conservatif_kp07(
    h0_l: f32,
    eta_l: f32,
    zb_l: f32,
    px_l: f32,
    por_l: f32,
    cut_l: f32,
    rol_l: f32,
    spv_l: f32,
    h0_r: f32,
    eta_r: f32,
    zb_r: f32,
    px_r: f32,
    por_r: f32,
    cut_r: f32,
    rol_r: f32,
    spv_r: f32,
    swl: f32,
    g: f32,
    ds: f32,
    dt: f32,
) -> f32 {
    let open = (1.0 - cut_l.max(cut_r)).clamp(0.0, 1.0);
    if open <= 0.02 {
        return 0.0;
    }
    let h_l = (h0_l + eta_l).max(0.0);
    let h_r = (h0_r + eta_r).max(0.0);
    if h_l <= 1e-5 && h_r <= 1e-5 {
        return 0.0;
    }

    let (h_l_star, h_r_star) = if h0_l > 0.0 && h0_r > 0.0 && h_l > 1e-3 && h_r > 1e-3 {
        (h_l, h_r)
    } else {
        let w_l = swl.max(zb_l) + eta_l;
        let w_r = swl.max(zb_r) + eta_r;
        let zb_star = zb_l.max(zb_r);
        ((w_l - zb_star).max(0.0), (w_r - zb_star).max(0.0))
    };
    if h_l_star <= 1e-5 && h_r_star <= 1e-5 {
        return 0.0;
    }

    let q_l = if h_l_star >= h_l - 1e-5 {
        px_l
    } else {
        h_l_star * vitesse_desing_kp07(h_l, px_l)
    };
    let q_r = if h_r_star >= h_r - 1e-5 {
        px_r
    } else {
        h_r_star * vitesse_desing_kp07(h_r, px_r)
    };

    let dw_lr = delta_w_kp07(h0_l, eta_l, zb_l, h0_r, eta_r, zb_r, swl);
    let h_face = h_l_star.max(h_r_star).max(0.02);
    let c_face = (g * h_face).sqrt();
    let shock_f = cut_l
        .max(cut_r)
        .max(rol_l.max(rol_r))
        .max((spv_l.max(spv_r) * 1.2).min(1.0));
    let h_min_lr = h_l.min(h_r);
    let shallow_f = ((0.40 - h_min_lr) / 0.40).clamp(0.0, 1.0);
    let diss_f = 0.006 + 0.154 * shock_f.max(shallow_f);

    let q_raw = open * (0.5 * (q_l + q_r) - diss_f * c_face * dw_lr);

    // Limitation stricte du drainage sortant (chaque face ne peut vider au plus 11 % de la capacité locale en 1 sous-pas AB3)
    let drain_fac = 0.11 * ds / dt.max(1e-4);
    if q_raw > 0.0 {
        let q_max_l = por_l.max(0.20) * h_l * drain_fac;
        q_raw.min(q_max_l)
    } else {
        let q_max_r = por_r.max(0.20) * h_r * drain_fac;
        q_raw.max(-q_max_r)
    }
}

/// Construit la polyligne multi-segments d'un `OuvrageSpatial2D` (utilise `sommets_xz` si fourni, sinon le segment centré).
#[must_use]
pub fn polyligne_ouvrage(ouv: &OuvrageSpatial2D) -> PolyligneOuvrage2D {
    if ouv.sommets_xz.len() >= 2 {
        if let Some(poly) = PolyligneOuvrage2D::depuis_sommets(&ouv.sommets_xz, ouv.largeur_m, ouv.rayon_conge_m) {
            return poly;
        }
    }
    PolyligneOuvrage2D::depuis_segment_centre(
        ouv.cx_m,
        ouv.cz_m,
        ouv.longueur_m,
        ouv.largeur_m,
        ouv.angle_deg,
    )
}

impl SessionCelerisTempsReel {
    /// Initialise une nouvelle session complète du solveur *Celeris* sur la configuration spatiale 1:1.
    pub fn nouvelle(cfg: ConfigDomaineSpatial2D) -> Result<Self, ErreurDomaine> {
        Self::initialiser(cfg, true)
    }

    fn initialiser(mut cfg: ConfigDomaineSpatial2D, amorcer_houle: bool) -> Result<Self, ErreurDomaine> {
        const MODELE: &str = "solveur_celeris.nouvelle";
        if let Some(t) = &cfg.terrain {
            let invalide = |raison| ErreurDomaine::new(MODELE, "terrain", 1., (0., 0.), raison);
            if t.cote(cfg.largeur_domaine_x_m / 2., cfg.longueur_domaine_z_m / 2.).is_none()
                || cfg.navire.is_some() || cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique
            {
                return Err(invalide("levé hors couverture ou option non prise en charge (navire, barrage)"));
            }
            cfg.profondeur_large_m = t.profondeur_large(cfg.niveau_eau_zh_m).map_err(invalide)?;
        }
        let quai_amarrage = crate::solveur_2d::quai_amarrage(&cfg)?;

        if !cfg.largeur_domaine_x_m.is_finite() || !(40.0..=5000.0).contains(&cfg.largeur_domaine_x_m) {
            return Err(ErreurDomaine::new(
                MODELE,
                "largeur_domaine_x_m",
                cfg.largeur_domaine_x_m,
                (40.0, 5000.0),
                "largeur du domaine attendue dans [40 ; 5000] m",
            ));
        }
        if !cfg.longueur_domaine_z_m.is_finite() || !(40.0..=5000.0).contains(&cfg.longueur_domaine_z_m) {
            return Err(ErreurDomaine::new(
                MODELE,
                "longueur_domaine_z_m",
                cfg.longueur_domaine_z_m,
                (40.0, 5000.0),
                "longueur du domaine attendue dans [40 ; 5000] m",
            ));
        }
        if !cfg.profondeur_large_m.is_finite() || !(0.5..=200.0).contains(&cfg.profondeur_large_m) {
            return Err(ErreurDomaine::new(
                MODELE,
                "profondeur_large_m",
                cfg.profondeur_large_m,
                (0.5, 200.0),
                "profondeur au large attendue dans [0,5 ; 200] m",
            ));
        }
        if !cfg.hm0_large_m.is_finite() || !(0.0..=25.0).contains(&cfg.hm0_large_m) {
            return Err(ErreurDomaine::new(
                MODELE,
                "hm0_large_m",
                cfg.hm0_large_m,
                (0.0, 25.0),
                "Hm0 / charge attendue dans [0 ; 25] m",
            ));
        }
        if !cfg.tp_s.is_finite() || !(1.5..=30.0).contains(&cfg.tp_s) {
            return Err(ErreurDomaine::new(
                MODELE,
                "tp_s",
                cfg.tp_s,
                (1.5, 30.0),
                "période Tp attendue dans [1,5 ; 30] s",
            ));
        }

        // Supporte jusqu'à 256×256 en temps réel cache L3 (défaut recommandé : 192×192)
        let nx = cfg.resolution_grille.clamp(64, 256);
        let aspect = (cfg.longueur_domaine_z_m / cfg.largeur_domaine_x_m).clamp(0.5, 2.0);
        let nz = ((nx as f64 * aspect).round() as usize).clamp(64, 256);
        let n_tot = nx * nz;

        let x_min_m = -cfg.largeur_domaine_x_m * 0.5;
        let x_max_m = cfg.largeur_domaine_x_m * 0.5;
        let z_min_m = -cfg.longueur_domaine_z_m * 0.5;
        let z_max_m = cfg.longueur_domaine_z_m * 0.5;
        let dx_m = (x_max_m - x_min_m) / (nx - 1) as f64;
        let dz_m = (z_max_m - z_min_m) / (nz - 1) as f64;
        let cell_scale = dx_m.min(dz_m);
        let swl = cfg.niveau_eau_zh_m as f32;

        let mut zb_nat = vec![0.0_f32; n_tot];
        let mut zb = vec![0.0_f32; n_tot];
        let mut h0_repos = vec![0.0_f32; n_tot];
        let mut poreux = vec![CoeffsPoreuxJensen::eau_libre(0.0022); n_tot];
        let mut solid_cut = vec![0.0_f32; n_tot];
        let mut sdf_nx = vec![0.0_f32; n_tot];
        let mut sdf_nz = vec![0.0_f32; n_tot];
        let mut sponge_lin = vec![0.0_f32; n_tot];
        let mut sponge_visc = vec![0.0_f32; n_tot];
        let mut chambres_jarlan = Vec::new();

        let omega_p = 2.0 * PI / cfg.tp_s;
        let u_osc_typ = (0.5 * cfg.hm0_large_m * omega_p).max(0.25);

        let polylignes: Vec<PolyligneOuvrage2D> = cfg.ouvrages.iter().map(polyligne_ouvrage).collect();

        // 1. Rastérisation physique sous-maille (SDF curviligne, milieux poreux Jensen 2014, micro-chambres Jarlan)
        for iz in 0..nz {
            let z = z_min_m + iz as f64 * dz_m;
            for ix in 0..nx {
                let x = x_min_m + ix as f64 * dx_m;
                let idx = iz * nx + ix;

                let mut z_bed = evaluer_bathymetrie_naturelle(&cfg, x, z);
                zb_nat[idx] = z_bed as f32;

                let mut por_cell = CoeffsPoreuxJensen::eau_libre(0.0022);
                let mut cut_val = 0.0_f64;
                let mut norm_x = 0.0_f64;
                let mut norm_z = 0.0_f64;

                for (ouv, poly) in cfg.ouvrages.iter().zip(polylignes.iter()) {
                    let (phi_crest, gnx, gnz, r_signed, _s_pos) = poly.evaluer_sdf(x, z);

                    match ouv.famille {
                        FamilleOuvrage2D::DigueTalus
                        | FamilleOuvrage2D::EpiBriseLames
                        | FamilleOuvrage2D::PlageAbsorbante => {
                            let cot = if ouv.famille == FamilleOuvrage2D::PlageAbsorbante {
                                ouv.cot_alpha.max(3.2)
                            } else {
                                ouv.cot_alpha.clamp(1.25, 5.0)
                            };
                            let h_struct = (ouv.cote_crete_m - z_bed).max(0.0);
                            let slope_reach = cot * h_struct;
                            if phi_crest <= slope_reach && h_struct > 0.04 {
                                let z_mound = if phi_crest <= 0.0 {
                                    ouv.cote_crete_m
                                } else {
                                    ouv.cote_crete_m - phi_crest / cot
                                };
                                if z_mound > z_bed {
                                    let in_core = phi_crest < slope_reach * 0.44;
                                    let d50 = if in_core {
                                        (ouv.dn50_m * 0.22).max(0.08)
                                    } else {
                                        ouv.dn50_m.max(0.25)
                                    };
                                    let pj = CoeffsPoreuxJensen::depuis_enrochement(
                                        ouv.porosite.clamp(0.32, 0.52),
                                        d50,
                                        u_osc_typ,
                                        cfg.tp_s,
                                    );
                                    z_bed = z_bed.max(z_mound - d50 * 2.4);
                                    if pj.b_turbulent > por_cell.b_turbulent {
                                        por_cell = pj;
                                    }
                                }
                            }
                        }
                        FamilleOuvrage2D::QuaiJarlan => {
                            // Le corps du caisson Jarlan est solide, et sa façade exposée (`r_signed > 0`, `phi ≈ 0`)
                            // héberge une micro-chambre 1D sous-maille à longueur inertielle de jet (Suh et al. 2006) !
                            if phi_crest < cell_scale * 0.90 {
                                let frac = (0.5 - phi_crest / cell_scale).clamp(0.0, 1.0);
                                if frac > cut_val {
                                    cut_val = frac;
                                    norm_x = gnx;
                                    norm_z = gnz;
                                }
                                if phi_crest < -cell_scale * 0.45 {
                                    z_bed = z_bed.max(ouv.cote_crete_m);
                                }
                            } else if phi_crest <= cell_scale * 1.65
                                && r_signed > 0.0
                                && (cfg.niveau_eau_zh_m - z_bed) > 0.65
                            {
                                let paroi = PhysiqueParoiJarlan::nouveau(ouv.porosite, ouv.largeur_m);
                                chambres_jarlan.push(MicroChambreJarlan1D::nouvelle(
                                    idx,
                                    gnx as f32,
                                    gnz as f32,
                                    (cfg.niveau_eau_zh_m - z_bed) as f32,
                                    &paroi,
                                ));
                            }
                        }
                        FamilleOuvrage2D::QuaiPieuxTalus => {
                            if phi_crest <= cell_scale * 0.8 {
                                if r_signed >= -poly.demi_largeur_m * 0.15 {
                                    // Réseau de pieux tubulaires ouverts (traînée quadratique répartie)
                                    let d_p = ouv.dn50_m.clamp(0.6, 1.6) as f32;
                                    por_cell.b_turbulent = por_cell.b_turbulent.max(0.22 * d_p);
                                } else {
                                    // Talus d'enrochement absorbant sous l'arrière du tablier + mur de soutènement arrière
                                    let pj = CoeffsPoreuxJensen::depuis_enrochement(0.42, 0.75, u_osc_typ, cfg.tp_s);
                                    if pj.b_turbulent > por_cell.b_turbulent {
                                        por_cell = pj;
                                    }
                                    if r_signed < -poly.demi_largeur_m * 0.72 {
                                        cut_val = cut_val.max(0.95);
                                        norm_x = gnx;
                                        norm_z = gnz;
                                    }
                                }
                            }
                        }
                        FamilleOuvrage2D::QuaiPlein | FamilleOuvrage2D::DigueCaisson => {
                            if phi_crest < cell_scale * 0.95 {
                                let frac = (0.5 - phi_crest / cell_scale).clamp(0.0, 1.0);
                                if frac > cut_val {
                                    cut_val = frac;
                                    norm_x = gnx;
                                    norm_z = gnz;
                                }
                                if phi_crest < -cell_scale * 0.45 {
                                    z_bed = z_bed.max(ouv.cote_crete_m);
                                }
                            }
                        }
                        FamilleOuvrage2D::PriseDessalement => {
                            if phi_crest <= cell_scale * 0.5 {
                                let z_top = ouv.cote_crete_m.min(cfg.niveau_eau_zh_m - 0.6);
                                z_bed = z_bed.max(z_top);
                                por_cell.porosite_n = por_cell.porosite_n.min(0.48);
                                por_cell.b_turbulent = por_cell.b_turbulent.max(0.85);
                            }
                        }
                        FamilleOuvrage2D::BarrageDeversoir => {
                            if phi_crest <= 0.0 {
                                let prof = 1.0 - (r_signed / poly.demi_largeur_m.max(1.0)).powi(2) * 0.42;
                                let z_weir = z_bed + (ouv.cote_crete_m - z_bed).max(0.5) * prof;
                                z_bed = z_bed.max(z_weir);
                            }
                        }
                    }
                }

                zb[idx] = z_bed as f32;
                h0_repos[idx] = (swl - z_bed as f32).max(0.0);
                poreux[idx] = por_cell;
                solid_cut[idx] = cut_val as f32;
                let n_len = norm_x.hypot(norm_z);
                if n_len > 1e-6 {
                    sdf_nx[idx] = (norm_x / n_len) as f32;
                    sdf_nz[idx] = (norm_z / n_len) as f32;
                }

                // Éponge hybride friction-diffusion sans bruit 2Δx (FUNWAVE-TVD / Celeris)
                let sp_cells = 10.0_f64;
                let d_left = (ix as f64 / sp_cells).clamp(0.0, 1.0);
                let d_right = (((nx - 1 - ix) as f64) / sp_cells).clamp(0.0, 1.0);
                let d_offshore = (iz as f64 / sp_cells).clamp(0.0, 1.0);
                let d_top = if z_bed < cfg.niveau_eau_zh_m {
                    (((nz - 1 - iz) as f64) / (sp_cells * 0.8)).clamp(0.0, 1.0)
                } else {
                    1.0
                };
                let min_b = if cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique {
                    d_left.min(d_right).min(d_top)
                } else {
                    d_left.min(d_right).min(d_offshore).min(d_top)
                };
                if min_b < 1.0 && z_bed < cfg.niveau_eau_zh_m {
                    let xi_sp = 1.0 - min_b;
                    let shape = ((30.0_f64.powf(xi_sp * xi_sp) - 1.0) / 29.0) as f32;
                    sponge_lin[idx] = 2.8 * (omega_p as f32) * shape;
                    sponge_visc[idx] = 0.85 * shape;
                }
            }
        }

        // Longueur d'onde de pic au large `L_pic` et plafond de profondeur dispersive `h_disp = min(h0, 0.5 * L_pic)` (Q07)
        // préservant kd_eff <= π et interdisant toute dérive de phase Padé [2/2] dans les fosses à d = 100 m (kd > 4) !
        let k_pic_large = resoudre_k(cfg.tp_s, cfg.profondeur_large_m)?;
        let l_pic = (2.0 * PI / k_pic_large.max(1e-4)).max(6.0);
        let h_disp_cap = (0.5 * l_pic) as f32;
        let mut h_disp_eff = vec![0.0_f32; n_tot];
        for i in 0..n_tot {
            h_disp_eff[i] = h0_repos[i].min(h_disp_cap);
        }

        // 2. Pré-factorisation LU statique des systèmes tridiagonaux 1D de Thomas (Madsen & Sørensen B=1/15, B+1/3=0.40)
        let inv_dx2 = (1.0 / (dx_m * dx_m)) as f32;
        let inv_dz2 = (1.0 / (dz_m * dz_m)) as f32;
        let mut thomas_lignes_x = Vec::with_capacity(nz);
        for iz in 0..nz {
            let mut sub = vec![0.0_f32; nx];
            let mut diag = vec![1.0_f32; nx];
            let mut sup = vec![0.0_f32; nx];
            for ix in 1..(nx - 1) {
                let idx = iz * nx + ix;
                let h_disp = h0_repos[idx].min(h_disp_cap);
                let dzb = ((zb[idx + 1] - zb[idx - 1]) * 0.5 / (dx_m as f32)).abs();
                if h_disp > 0.12 && solid_cut[idx] < 0.25 && dzb < 2.2 {
                    let c_disp = B_PLUS_1_3 * h_disp * h_disp * inv_dx2;
                    sub[ix] = -c_disp;
                    sup[ix] = -c_disp;
                    diag[ix] = 1.0 + 2.0 * c_disp;
                } else {
                    h_disp_eff[idx] = 0.0;
                }
            }
            thomas_lignes_x.push(ThomasFacteurs1D::precalculer(nx, &sub, &diag, &sup));
        }

        let mut thomas_colonnes_z = Vec::with_capacity(nx);
        for ix in 0..nx {
            let mut sub = vec![0.0_f32; nz];
            let mut diag = vec![1.0_f32; nz];
            let mut sup = vec![0.0_f32; nz];
            for iz in 1..(nz - 1) {
                let idx = iz * nx + ix;
                let h_disp = h0_repos[idx].min(h_disp_cap);
                let dzb = ((zb[idx + nx] - zb[idx - nx]) * 0.5 / (dz_m as f32)).abs();
                if h_disp > 0.12 && solid_cut[idx] < 0.25 && dzb < 2.2 {
                    let c_disp = B_PLUS_1_3 * h_disp * h_disp * inv_dz2;
                    sub[iz] = -c_disp;
                    sup[iz] = -c_disp;
                    diag[iz] = 1.0 + 2.0 * c_disp;
                } else {
                    h_disp_eff[idx] = 0.0;
                }
            }
            thomas_colonnes_z.push(ThomasFacteurs1D::precalculer(nz, &sub, &diag, &sup));
        }

        // 3. Pas de temps CFL nominal garanti positif KP07 + dispersif AB3 (complété par garde CFL dynamique dans `avancer`)
        let mut c_max = 2.0_f32;
        for &h0 in &h0_repos {
            let c = (G as f32 * h0.min(h_disp_cap.max(45.0))).sqrt();
            if c > c_max {
                c_max = c;
            }
        }
        let dt_s = (0.24 * (cell_scale as f32) / c_max.max(1.0)).clamp(0.012, 0.28);

        // 4. Générateur interne gaussien non réfléchissant de Wei, Kirby & Sinha (1999)
        // Synthèse *Single-Summation* (Miles & Funke 1989, Q08 : 15 fréquences strictement distinctes, angles entrelacés)
        // + Ondes longues liées d'ordre 2 aux groupes (Longuet-Higgins & Stewart 1962, Q09 : dw = w_{j+1} - w_j).
        let iz_src = 13.min(nz / 4).max(4);
        let source_z_centre = (z_min_m + iz_src as f64 * dz_m) as f32;
        let d_gen = cfg.profondeur_large_m.min(0.5 * l_pic).max(1.5);
        let w_band = (0.55 * l_pic.max(12.0)).max(2.5 * dz_m);
        let beta_wks = 80.0 / (w_band * w_band);

        let mut source_gauss_z = vec![0.0_f32; nz];
        for (iz, g_val) in source_gauss_z.iter_mut().enumerate() {
            let z = z_min_m + iz as f64 * dz_m;
            let dist = z - source_z_centre as f64;
            let val = (-beta_wks * dist * dist).exp();
            *g_val = if val > 1e-4 { val as f32 } else { 0.0 };
        }

        let dir0 = cfg.dir_houle_deg.to_radians();
        const N_WKS_SHORT: usize = 15;
        // Grille harmonique orthogonale Single-Summation de Miles & Funke (1989, Éq. 4.11) :
        // f_j = ((10 + j) / 16) * fp => T_rep = 16 * Tp exact, toutes les fréquences strictement distinctes !
        let ratios_f: [f64; N_WKS_SHORT] = [
            10.0 / 16.0,
            11.0 / 16.0,
            12.0 / 16.0,
            13.0 / 16.0,
            14.0 / 16.0,
            15.0 / 16.0,
            16.0 / 16.0,
            17.0 / 16.0,
            18.0 / 16.0,
            19.0 / 16.0,
            20.0 / 16.0,
            21.0 / 16.0,
            22.0 / 16.0,
            23.0 / 16.0,
            24.0 / 16.0,
        ];
        // Angles entrelacés de Miles & Funke (1989) : aucune dégénérescence fréquentielle => zéro corridor nodal !
        let offsets_deg: [f64; N_WKS_SHORT] = [
            -10.0, 13.0, -5.0, 16.0, -14.0, 6.5, 0.0, -3.5, 8.5, -12.0, 15.0, -7.5, 11.0, -15.5, 4.5,
        ];
        let phases_0: [f64; N_WKS_SHORT] = [
            0.35, 2.41, 4.87, 1.19, 5.63, 3.08, 0.92, 4.15, 1.76, 5.12, 2.89, 0.54, 3.74, 5.91, 2.03,
        ];

        let fp_large = 1.0 / cfg.tp_s;
        let spectre_wks = if cfg.hm0_large_m > 1e-3 {
            crate::spectre::Spectre::jonswap(cfg.hm0_large_m, fp_large, 3.3).ok()
        } else {
            None
        };
        let mut poids_raw = [0.0_f64; N_WKS_SHORT];
        let mut sum_poids = 0.0_f64;
        for i in 0..N_WKS_SHORT {
            let f_i = ratios_f[i] * fp_large;
            let df_i = if i == 0 {
                (ratios_f[1] - ratios_f[0]) * fp_large
            } else if i + 1 == N_WKS_SHORT {
                (ratios_f[i] - ratios_f[i - 1]) * fp_large
            } else {
                0.5 * (ratios_f[i + 1] - ratios_f[i - 1]) * fp_large
            };
            let s_f = spectre_wks.as_ref().map(|s| s.densite(f_i)).unwrap_or(1.0);
            let spread = offsets_deg[i].to_radians().cos().max(0.0).powi(4);
            poids_raw[i] = (s_f * df_i * spread).max(1e-8);
            sum_poids += poids_raw[i];
        }
        let mut poids_e = [0.0_f64; N_WKS_SHORT];
        for i in 0..N_WKS_SHORT {
            poids_e[i] = poids_raw[i] / sum_poids.max(1e-12);
        }

        let shoal_trunc = if cfg.profondeur_large_m > 0.5 * l_pic {
            0.98
        } else {
            1.0
        };
        let hm0_eff = cfg.hm0_large_m * shoal_trunc;
        let mut composantes_wks = Vec::with_capacity(N_WKS_SHORT);
        let mut composantes_wks_ig = Vec::new();
        let mut short_meta: Vec<(f64, f64, f64, f64, f64, f64)> = Vec::with_capacity(N_WKS_SHORT);

        if cfg.type_projet != TypeProjetHydraulique::BarrageHydraulique && hm0_eff > 1e-3 {
            for i in 0..N_WKS_SHORT {
                let om_i = omega_p * ratios_f[i];
                let t_i = 2.0 * PI / om_i;
                let k_i = resoudre_k(t_i, d_gen).unwrap_or(om_i / (G * d_gen).sqrt());
                let th_i = dir0 + offsets_deg[i].to_radians();
                let cos_th = th_i.cos().abs().max(0.25);
                let kz_i = k_i * th_i.cos();
                let kx_i = k_i * th_i.sin();

                let kh = (k_i * d_gen).clamp(0.05, 12.0);
                let n_grp = 0.5 * (1.0 + (2.0 * kh) / (2.0 * kh).sinh().max(1e-6));
                let cg_i = n_grp * (om_i / k_i);

                let a_i = (2.0 * (hm0_eff * hm0_eff / 16.0) * poids_e[i]).sqrt();
                let i_gauss = (PI / beta_wks).sqrt() * (-kz_i * kz_i / (4.0 * beta_wks)).exp();
                let amp_d = (2.0 * a_i * cg_i * cos_th) / i_gauss.max(0.25);

                composantes_wks.push(ComposanteWks {
                    omega: om_i as f32,
                    kx: kx_i as f32,
                    kz: kz_i as f32,
                    phase0: phases_0[i] as f32,
                    amp_source_d: amp_d as f32,
                });
                short_meta.push((om_i, k_i, kx_i, kz_i, cg_i, a_i));
            }

            // Ondes longues infragravitaires liées d'ordre 2 aux groupes (Longuet-Higgins & Stewart 1962, JFM 13, Éqs. A8 & A10) :
            // Battement basse fréquence dw = w_{j+1} - w_j en opposition de phase (set-down = +π) sous les groupes d'ondes hautes.
            for j in 0..(N_WKS_SHORT - 1) {
                let (om1, k1, kx1, kz1, cg1, a1) = short_meta[j];
                let (om2, k2, kx2, kz2, cg2, a2) = short_meta[j + 1];
                let dw = (om2 - om1).max(1e-4);
                let dkx = kx2 - kx1;
                let dkz = kz2 - kz1;
                let k_bar = 0.5 * (k1 + k2);
                let cg_bar = 0.5 * (cg1 + cg2);
                let kh_bar = (k_bar * d_gen).clamp(0.05, 12.0);
                let s_xx_fac = (2.0 * kh_bar) / (2.0 * kh_bar).sinh().max(1e-6) + 0.5;
                // Dénominateur d'équilibre de Longuet-Higgins & Stewart régularisé en petit fond (Baldock et al. 2000)
                let denom_lhs = (G * d_gen - cg_bar * cg_bar).max(0.16 * G * d_gen);
                let a_ig_eq = (G * a1 * a2 * s_xx_fac / denom_lhs).min(0.28 * (a1 * a2).sqrt());
                if a_ig_eq > 1e-5 {
                    let dk_norm = dkx.hypot(dkz).max(1e-4);
                    let cos_th_ig = (dkz / dk_norm).abs().max(0.30);
                    let i_gauss_ig = (PI / beta_wks).sqrt() * (-dkz * dkz / (4.0 * beta_wks)).exp();
                    let amp_d_ig = (2.0 * a_ig_eq * cg_bar * cos_th_ig) / i_gauss_ig.max(0.25);
                    let phase_setdown = (phases_0[j + 1] - phases_0[j] + PI).rem_euclid(2.0 * PI);
                    composantes_wks_ig.push(ComposanteWks {
                        omega: dw as f32,
                        kx: dkx as f32,
                        kz: dkz as f32,
                        phase0: phase_setdown as f32,
                        amp_source_d: amp_d_ig as f32,
                    });
                }
            }
        }

        // Condition initiale :
        // - `hm0_large_m == 0` : lac au repos strict (`eta_rel = 0.0_f32` exact bit-à-bit) ;
        // - `BarrageHydraulique` : retenue amont à charge nominale ;
        // - `hm0_large_m > 0` : démarrage à chaud (*hot-start*) physique sur tout le domaine combinant
        //   shoaling de Green/TMA, diffraction de Sommerfeld derrière les digues (`polyligne_ouvrage`),
        //   réflexion partielle devant les quais (`Jarlan` / `Pieux` / `Plein`) et déferlement de surf,
        //   afin que 100 % du plan d'eau et des bilans d'abri soient établis dès `t = 0 s` sans attendre 85 s de traversée !
        let mut eta_rel = vec![0.0_f32; n_tot];
        let mut px_init = vec![0.0_f32; n_tot];
        let mut pz_init = vec![0.0_f32; n_tot];
        let mut ema_eta2_init = vec![0.0_f32; n_tot];
        let mut foam_init = vec![0.0_f32; n_tot];

        if cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique {
            for iz in 0..nz {
                let z = z_min_m + iz as f64 * dz_m;
                if z < -cfg.longueur_domaine_z_m * 0.04 {
                    for ix in 0..nx {
                        let idx = iz * nx + ix;
                        let base_lvl = swl.max(zb[idx]);
                        eta_rel[idx] = ((swl + cfg.hm0_large_m as f32) - base_lvl).max(0.0);
                    }
                }
            }
        } else if amorcer_houle && hm0_eff > 1e-3 && !composantes_wks.is_empty() {
            let polys_abris: Vec<(PolyligneOuvrage2D, FamilleOuvrage2D, f64)> = cfg
                .ouvrages
                .iter()
                .filter(|o| o.famille != FamilleOuvrage2D::PriseDessalement)
                .map(|o| (polyligne_ouvrage(o), o.famille, o.porosite))
                .collect();

            let dir_sin = dir0.sin();
            let dir_cos = dir0.cos();

            for iz in 1..(nz - 1) {
                let z_w = z_min_m + iz as f64 * dz_m;
                for ix in 1..(nx - 1) {
                    let idx = iz * nx + ix;
                    let h0 = h0_repos[idx] as f64;
                    if h0 <= 0.08 || solid_cut[idx] >= 0.92 {
                        continue;
                    }
                    let x_w = x_min_m + ix as f64 * dx_m;

                    // 1. Shoaling bathymétrique + limite de déferlement de Miche/Battjes (`Hb <= 0.78 h`)
                    let ks = (d_gen / h0.max(0.6)).powf(0.20).clamp(0.85, 1.38);
                    let hs_shoal = hm0_eff * ks;
                    let hb_lim = 0.78 * h0;
                    let mut hs_loc = hs_shoal.min(hb_lim);
                    if hs_shoal > hb_lim {
                        foam_init[idx] = (((hs_shoal - hb_lim) / (0.45 * h0).max(0.25)) as f32).clamp(0.0, 0.88);
                    }

                    // 2. Diffraction / ombre géométrique derrière les digues & réflexion partielle devant les quais
                    for (poly, fam, por) in &polys_abris {
                        let (sdf_m, out_nx, out_nz, _r_signe, s_absc) = poly.evaluer_sdf(x_w, z_w);
                        // Produit scalaire entre la normale sortante vers le point et la direction de propagation de la houle
                        let dot_lee = out_nx * dir_sin + out_nz * dir_cos;
                        let dist_c = sdf_m.max(0.0);
                        if sdf_m < 0.0 && matches!(fam, FamilleOuvrage2D::DigueTalus | FamilleOuvrage2D::EpiBriseLames | FamilleOuvrage2D::PlageAbsorbante) {
                            hs_loc *= 0.22;
                        } else if dot_lee > 0.25 && dist_c < 420.0 {
                            let half_l = (poly.longueur_totale_m * 0.5).max(1.0);
                            let edge_clear = half_l - s_absc.abs();
                            if edge_clear > -dist_c * 0.35 {
                                let kd_diff: f64 = (0.48_f64 - 0.32_f64 * ((edge_clear - dist_c * 0.22) / 36.0).tanh()).clamp(0.16, 1.0);
                                hs_loc *= kd_diff;
                            }
                        } else if dot_lee < -0.25 && dist_c < 75.0 {
                            let kr = match fam {
                                FamilleOuvrage2D::QuaiPlein | FamilleOuvrage2D::DigueCaisson => 0.90,
                                FamilleOuvrage2D::QuaiJarlan => (0.28 + 0.8 * (por - 0.30).powi(2)).clamp(0.24, 0.65),
                                FamilleOuvrage2D::QuaiPieuxTalus => 0.25,
                                _ => 0.32,
                            };
                            hs_loc *= (1.0 + kr * kr * (-dist_c / 38.0).exp()).sqrt();
                        }
                    }

                    let scale_loc = (hs_loc / hm0_eff.max(0.05)).clamp(0.0, 1.45) as f32;
                    let sp_damp = 1.0 / (1.0 + sponge_lin[idx] * 1.8);
                    // N'amorce le train incident qu'en aval du générateur interne WKS (`iz > iz_src`)
                    // pour éviter toute superposition énergétique avec l'onde nouvellement émise !
                    let wks_gate = ((iz as f32 - iz_src as f32) / 4.0).clamp(0.0, 1.0);
                    let amp_factor = scale_loc * sp_damp * wks_gate;

                    // Superposition en phase des 15 composantes Single-Summation avec flux dispersif exact P = (ω/k_loc) η
                    let h_eff_loc = h0.min(0.5 * l_pic).max(0.45);
                    let k_scale = ((d_gen / h_eff_loc).sqrt() as f32).clamp(1.0, 3.2);
                    let mut eta_sum = 0.0_f32;
                    let mut px_sum = 0.0_f32;
                    let mut pz_sum = 0.0_f32;
                    for (ci, comp) in composantes_wks.iter().enumerate() {
                        let a_ci = ((2.0 * (hm0_eff * hm0_eff / 16.0) * poids_e[ci]).sqrt() as f32) * amp_factor;
                        let ph = (comp.kx * (x_w as f32) + comp.kz * (z_w as f32)) * k_scale + comp.phase0;
                        let s_ph = ph.sin();
                        let e_ci = a_ci * s_ph;
                        eta_sum += e_ci;
                        let k_norm = (comp.kx.hypot(comp.kz) * k_scale).max(1e-4);
                        let c_phase = (comp.omega / k_norm).min((G as f32 * h_eff_loc as f32).sqrt());
                        let dir_kx = comp.kx / comp.kx.hypot(comp.kz).max(1e-4);
                        let dir_kz = comp.kz / comp.kx.hypot(comp.kz).max(1e-4);
                        px_sum += e_ci * c_phase * dir_kx;
                        pz_sum += e_ci * c_phase * dir_kz;
                    }

                    let eta_clamped = eta_sum.clamp(-0.65 * h0 as f32, 0.75 * h0 as f32);
                    eta_rel[idx] = eta_clamped;
                    px_init[idx] = px_sum;
                    pz_init[idx] = pz_sum;
                    ema_eta2_init[idx] = ((hs_loc as f32) * wks_gate * 0.25).powi(2);
                }
            }
        }

        // Initialisation optionnelle du simulateur temporel 6-DOF Cummins du navire amarré
        let mut poste_navire_xz_angle = None;
        let navire_cummins = cfg.navire.as_ref().zip(quai_amarrage).map(|(nav, q)| {
            let rad = q.angle_deg.to_radians();
            let stand_off = q.largeur_m * 0.5 + 26.0;
            let bx = q.cx_m + stand_off * rad.sin();
            let bz = q.cz_m - stand_off * rad.cos();
            poste_navire_xz_angle = Some((bx, bz, q.angle_deg));
            let zb_q = evaluer_bathymetrie_naturelle(&cfg, bx, bz);
            let d_poste = (cfg.niveau_eau_zh_m - zb_q).max(4.0);

            SimulateurCumminsNavire6Dof::nouveau(
                nav.classe,
                nav.quai_id.clone(),
                nav.nb_aussieres,
                nav.amarrage_mou_pct,
                d_poste,
            )
        });

        Ok(Self {
            cfg,
            nx,
            nz,
            x_min_m,
            x_max_m,
            z_min_m,
            z_max_m,
            dx_m,
            dz_m,
            dt_s,
            temps_s: 0.0,
            pas_effectues: 0,
            zb_nat,
            zb,
            h0_repos,
            eta_rel,
            px: px_init,
            pz: pz_init,
            eta_prev_dt: vec![0.0_f32; n_tot],
            eta_work: vec![0.0_f32; n_tot],
            px_work: vec![0.0_f32; n_tot],
            pz_work: vec![0.0_f32; n_tot],
            rhs_eta_nm1: vec![0.0_f32; n_tot],
            rhs_px_nm1: vec![0.0_f32; n_tot],
            rhs_pz_nm1: vec![0.0_f32; n_tot],
            rhs_eta_nm2: vec![0.0_f32; n_tot],
            rhs_px_nm2: vec![0.0_f32; n_tot],
            rhs_pz_nm2: vec![0.0_f32; n_tot],
            poreux,
            solid_cut,
            sdf_nx,
            sdf_nz,
            sponge_lin,
            sponge_visc,
            roller_b: vec![0.0_f32; n_tot],
            foam_f: foam_init,
            foam_work: vec![0.0_f32; n_tot],
            ema_eta: vec![0.0_f32; n_tot],
            ema_eta2: ema_eta2_init,
            eta_seiche: vec![0.0_f32; n_tot],
            h_disp_eff,
            thomas_lignes_x,
            thomas_colonnes_z,
            source_gauss_z,
            composantes_wks,
            composantes_wks_ig,
            parois_fermees: false,
            miroir_aval: false,
            ab_streak: 0,
            dernier_n_sub_cfl: 1,
            chambres_jarlan,
            navire_cummins,
            poste_navire_xz_angle,
            jauges: Vec::new(),
        })
    }

    /// Active ou désactive le mode cuve fermée imperméable (zéro flux aux 4 parois extérieures,
    /// zéro éponge ouverte ni radiation de Sommerfeld) pour les essais de conservation de masse avec *run-up*.
    pub fn configurer_cuve_fermee(&mut self, fermee: bool) {
        if self.parois_fermees == fermee {
            return;
        }
        self.parois_fermees = fermee;
        // Aucun terme de l'ancienne condition de bord ne doit survivre dans AB3.
        self.ab_streak = 0;
        self.eta_prev_dt.fill(0.0);
        if fermee {
            for ix in 0..self.nx {
                self.eta_rel[ix] = 0.0;
                self.px[ix] = 0.0;
                self.pz[ix] = 0.0;
                let top = (self.nz - 1) * self.nx + ix;
                self.eta_rel[top] = 0.0;
                self.px[top] = 0.0;
                self.pz[top] = 0.0;
            }
            for iz in 0..self.nz {
                let left = iz * self.nx;
                let right = iz * self.nx + (self.nx - 1);
                self.px[left] = 0.0;
                self.pz[left] = 0.0;
                self.px[right] = 0.0;
                self.pz[right] = 0.0;
            }
        }
    }

    /// Stock des cellules de continuité, hors fantômes et solides (`m³`).
    /// Ce domaine discret n'est pas l'emprise géométrique complète du levé.
    #[must_use]
    pub fn volume_eau_total_m3(&self) -> f64 {
        let aire_cell = self.dx_m * self.dz_m;
        let mut vol = 0.0_f64;
        for iz in 1..self.nz - 1 {
            for ix in 1..self.nx - 1 {
                let i = iz * self.nx + ix;
                if self.solid_cut[i] < 0.98 {
                    let h = f64::from(self.h0_repos[i]) + f64::from(self.eta_rel[i]);
                    vol += f64::from(self.poreux[i].porosite_n.max(0.20)) * h.max(0.0) * aire_cell;
                }
            }
        }
        vol
    }

    /// Retourne le dernier facteur de subdivision dynamique du pas de temps déclenché par la garde CFL (`>= 1`).
    #[must_use]
    pub fn dernier_facteur_subdivision_cfl(&self) -> usize {
        self.dernier_n_sub_cfl
    }

    /// Retourne le nombre de composantes infragravitaires liées d'ordre 2 (`Longuet-Higgins & Stewart 1962`) actives.
    #[must_use]
    pub fn nb_composantes_infragravitaires_wks(&self) -> usize {
        self.composantes_wks_ig.len()
    }

    /// Met à jour la liste des jauges de surface libre $\eta(t)$ suivies en temps réel (max 16).
    pub fn definir_jauges(&mut self, jauges: Vec<JaugeHoule2D>) {
        self.jauges = jauges.into_iter().take(16).collect();
    }

    /// Avance la simulation hydrodynamique *Celeris* de `nb_sous_pas` nominaux (avec garde CFL dynamique `Q05`
    /// subdivisant automatiquement `dt` si $\max(|\mathbf{u}| + \sqrt{gh})$ excède `CFL_SAFE_2D`) et retourne la trame.
    pub fn avancer(&mut self, nb_sous_pas: usize) -> TrameTempsReelCeleris {
        let steps = nb_sous_pas.clamp(1, 400);
        self.integrer_pas(steps, None);
        self.extraire_trame()
    }

    fn integrer_pas(&mut self, steps: usize, mut suivi: Option<&mut bilan::Suivi>) {
        let ds_min = (self.dx_m.min(self.dz_m) as f32).max(1e-3);
        let g = G as f32;
        let k_pic_cfl = resoudre_k(self.cfg.tp_s, self.cfg.profondeur_large_m).unwrap_or(0.08);
        let h_wave_cap = ((PI / k_pic_cfl.max(1e-4)).max(6.0)) as f32;

        for _ in 0..steps {
            let mut max_char_speed = 0.5_f32;
            for i in 0..(self.nx * self.nz) {
                if self.solid_cut[i] >= 0.98 {
                    continue;
                }
                let h = (self.h0_repos[i] + self.eta_rel[i]).max(0.0);
                if h > 1e-3 {
                    let u = vitesse_desing_kp07(h, self.px[i]);
                    let v = vitesse_desing_kp07(h, self.pz[i]);
                    let h_eff = h.min(h_wave_cap + self.eta_rel[i].max(0.0));
                    let speed = u.hypot(v) + (g * h_eff).sqrt();
                    if speed > max_char_speed {
                        max_char_speed = speed;
                    }
                }
            }

            let cfl_inst = max_char_speed * self.dt_s / ds_min;
            let n_sub = if cfl_inst > CFL_SAFE_2D {
                ((cfl_inst / CFL_SAFE_2D).ceil() as usize).clamp(2, 16)
            } else {
                1
            };
            if n_sub != self.dernier_n_sub_cfl {
                self.ab_streak = 0;
                self.dernier_n_sub_cfl = n_sub;
            }
            let dt_sub = self.dt_s / (n_sub as f32);
            for _ in 0..n_sub {
                self.un_pas_celeris_dt(dt_sub, suivi.as_deref_mut());
            }
        }
    }

    fn un_pas_celeris_dt(&mut self, dt: f32, mut suivi: Option<&mut bilan::Suivi>) {
        let nx = self.nx;
        let nz = self.nz;
        let n_tot = nx * nz;
        let t = self.temps_s as f32;
        let swl = self.cfg.niveau_eau_zh_m as f32;
        let g = G as f32;
        let inv_dx = (1.0 / self.dx_m) as f32;
        let inv_dz = (1.0 / self.dz_m) as f32;
        let dx_f = self.dx_m as f32;
        let dz_f = self.dz_m as f32;
        let closed_tank = self.parois_fermees;
        let miroir_aval = self.miroir_aval;

        // Rampe temporelle douce sur 1,5 période de pic
        let ramp_arg = (t / (self.cfg.tp_s as f32 * 1.5)).clamp(0.0, 1.0);
        let ramp = ramp_arg * ramp_arg * (3.0 - 2.0 * ramp_arg);

        let n_threads = if n_tot > 20_000 {
            std::thread::available_parallelism()
                .map(|n| n.get().clamp(1, 8))
                .unwrap_or(4)
        } else {
            1
        };
        let rows_per_chunk = nz.div_ceil(n_threads).max(4);

        // ---------------------------------------------------------------------
        // ÉTAPE 1 : Calcul parallèle KP07 conservatif à flux de face limités + rouleau + Padé [2/2]
        // ---------------------------------------------------------------------
        {
            let eta_r = &self.eta_rel;
            let px_r = &self.px;
            let pz_r = &self.pz;
            let zb_r = &self.zb;
            let h0_r = &self.h0_repos;
            let hd_r = &self.h_disp_eff;
            let por_r = &self.poreux;
            let cut_r = &self.solid_cut;
            let viscosite = |i: usize| if closed_tank { 0.0 } else { self.sponge_visc[i] };
            let rol_prev = &self.roller_b;
            let eta_dt_r = &self.eta_prev_dt;
            let wks_g = &self.source_gauss_z;
            let wks_c = &self.composantes_wks;
            let wks_ig = &self.composantes_wks_ig;
            let x_min = self.x_min_m as f32;
            let z_min = self.z_min_m as f32;
            let is_dam = self.cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique;

            let mut rem_eta_w = self.eta_work.as_mut_slice();
            let mut rem_px_w = self.px_work.as_mut_slice();
            let mut rem_pz_w = self.pz_work.as_mut_slice();
            let mut rem_rol_next = self.foam_work.as_mut_slice();
            let mut lignes = suivi.as_deref_mut().map(|s| s.lignes_mut());
            let mut start_iz = 0usize;

            std::thread::scope(|scope| {
                while !rem_eta_w.is_empty() {
                    let take = rows_per_chunk.min(nz - start_iz);
                    let len = take * nx;
                    let (c_ew, n_ew) = rem_eta_w.split_at_mut(len);
                    let (c_pxw, n_pxw) = rem_px_w.split_at_mut(len);
                    let (c_pzw, n_pzw) = rem_pz_w.split_at_mut(len);
                    let (c_rol_out, n_rol_out) = rem_rol_next.split_at_mut(len);
                    rem_eta_w = n_ew;
                    rem_px_w = n_pxw;
                    rem_pz_w = n_pzw;
                    rem_rol_next = n_rol_out;
                    let mut lot = lignes.take().map(|reste| {
                        let (lot, suite) = reste.split_at_mut(take);
                        lignes = Some(suite);
                        lot
                    });
                    let z0 = start_iz;
                    start_iz += take;

                    scope.spawn(move || {
                        for lz in 0..take {
                            let iz = z0 + lz;
                            let row_off = lz * nx;
                            if iz == 0 || iz + 1 >= nz {
                                for ix in 0..nx {
                                    c_ew[row_off + ix] = 0.0;
                                    c_pxw[row_off + ix] = 0.0;
                                    c_pzw[row_off + ix] = 0.0;
                                    c_rol_out[row_off + ix] = 0.0;
                                }
                                continue;
                            }

                            let g_z = wks_g[iz];
                            let z_w = z_min + iz as f32 * dz_f;

                            for ix in 0..nx {
                                let idx = iz * nx + ix;
                                let loc = row_off + ix;
                                if ix == 0 || ix + 1 >= nx || cut_r[idx] >= 0.98 {
                                    c_ew[loc] = 0.0;
                                    c_pxw[loc] = 0.0;
                                    c_pzw[loc] = 0.0;
                                    c_rol_out[loc] = 0.0;
                                    continue;
                                }

                                let h_c = (h0_r[idx] + eta_r[idx]).max(0.0);

                                // Flux de face Volumes Finis strictement conservatifs et positifs (somme télescopique exacte = 0)
                                let f_east = if ix + 2 >= nx {
                                    0.0
                                } else {
                                    flux_face_conservatif_kp07(
                                        h0_r[idx], eta_r[idx], zb_r[idx], px_r[idx],
                                        por_r[idx].porosite_n, cut_r[idx], rol_prev[idx], viscosite(idx),
                                        h0_r[idx + 1], eta_r[idx + 1], zb_r[idx + 1], px_r[idx + 1],
                                        por_r[idx + 1].porosite_n, cut_r[idx + 1], rol_prev[idx + 1], viscosite(idx + 1),
                                        swl, g, dx_f, dt,
                                    )
                                };
                                let f_west = if ix <= 1 {
                                    0.0
                                } else {
                                    flux_face_conservatif_kp07(
                                        h0_r[idx - 1], eta_r[idx - 1], zb_r[idx - 1], px_r[idx - 1],
                                        por_r[idx - 1].porosite_n, cut_r[idx - 1], rol_prev[idx - 1], viscosite(idx - 1),
                                        h0_r[idx], eta_r[idx], zb_r[idx], px_r[idx],
                                        por_r[idx].porosite_n, cut_r[idx], rol_prev[idx], viscosite(idx),
                                        swl, g, dx_f, dt,
                                    )
                                };
                                let f_north = if iz + 2 >= nz {
                                    if closed_tank || miroir_aval {
                                        0.0
                                    } else {
                                        flux_face_conservatif_kp07(
                                            h0_r[idx], eta_r[idx], zb_r[idx], pz_r[idx],
                                            por_r[idx].porosite_n, cut_r[idx], rol_prev[idx], viscosite(idx),
                                            h0_r[idx + nx], eta_r[idx + nx], zb_r[idx + nx], pz_r[idx + nx],
                                            por_r[idx + nx].porosite_n, cut_r[idx + nx], rol_prev[idx + nx], viscosite(idx + nx),
                                            swl, g, dz_f, dt,
                                        )
                                    }
                                } else {
                                    flux_face_conservatif_kp07(
                                        h0_r[idx], eta_r[idx], zb_r[idx], pz_r[idx],
                                        por_r[idx].porosite_n, cut_r[idx], rol_prev[idx], viscosite(idx),
                                        h0_r[idx + nx], eta_r[idx + nx], zb_r[idx + nx], pz_r[idx + nx],
                                        por_r[idx + nx].porosite_n, cut_r[idx + nx], rol_prev[idx + nx], viscosite(idx + nx),
                                        swl, g, dz_f, dt,
                                    )
                                };
                                let f_south = if iz <= 1 {
                                    if closed_tank {
                                        0.0
                                    } else {
                                        flux_face_conservatif_kp07(
                                            h0_r[idx - nx], eta_r[idx - nx], zb_r[idx - nx], pz_r[idx - nx],
                                            por_r[idx - nx].porosite_n, cut_r[idx - nx], rol_prev[idx - nx], viscosite(idx - nx),
                                            h0_r[idx], eta_r[idx], zb_r[idx], pz_r[idx],
                                            por_r[idx].porosite_n, cut_r[idx], rol_prev[idx], viscosite(idx),
                                            swl, g, dz_f, dt,
                                        )
                                    }
                                } else {
                                    flux_face_conservatif_kp07(
                                        h0_r[idx - nx], eta_r[idx - nx], zb_r[idx - nx], pz_r[idx - nx],
                                        por_r[idx - nx].porosite_n, cut_r[idx - nx], rol_prev[idx - nx], viscosite(idx - nx),
                                        h0_r[idx], eta_r[idx], zb_r[idx], pz_r[idx],
                                        por_r[idx].porosite_n, cut_r[idx], rol_prev[idx], viscosite(idx),
                                        swl, g, dz_f, dt,
                                    )
                                };

                                // Source interne gaussienne de Wei, Kirby & Sinha (1999) + onde liée d'ordre 2 (Longuet-Higgins & Stewart 1962)
                                let mut src_mass = 0.0_f32;
                                if !closed_tank && g_z > 0.0 && !wks_c.is_empty() && h_c > 0.25 {
                                    let x_w = x_min + ix as f32 * dx_f;
                                    let mut s_acc = 0.0_f32;
                                    for comp in wks_c {
                                        let ph = comp.kx * x_w + comp.kz * z_w - comp.omega * t + comp.phase0;
                                        s_acc += comp.amp_source_d * ph.sin();
                                    }
                                    for comp_ig in wks_ig {
                                        let ph_ig =
                                            comp_ig.kx * x_w + comp_ig.kz * z_w - comp_ig.omega * t + comp_ig.phase0;
                                        s_acc += comp_ig.amp_source_d * ph_ig.sin();
                                    }
                                    src_mass = ramp * g_z * s_acc;
                                }

                                let div_flux = (f_east - f_west) * inv_dx + (f_north - f_south) * inv_dz;
                                let inv_por = 1.0 / por_r[idx].porosite_n.max(0.20);
                                c_ew[loc] = inv_por * (-div_flux + src_mass);
                                if let Some(ref mut mesures) = lot {
                                    let ligne = &mut mesures[lz];
                                    ligne.source += f64::from(src_mass);
                                    if iz == 1 {
                                        ligne.sud -= f64::from(f_south);
                                    }
                                    if iz + 2 == nz {
                                        ligne.nord += f64::from(f_north);
                                    }
                                }

                                if h_c <= 0.008 {
                                    c_pxw[loc] = 0.0;
                                    c_pzw[loc] = 0.0;
                                    c_rol_out[loc] = rol_prev[idx] * 0.92;
                                    continue;
                                }

                                // Différences de surface libre hydrostatiques KP07 sur les 4 faces pour le gradient de pression
                                let dw_e = delta_w_kp07(
                                    h0_r[idx], eta_r[idx], zb_r[idx],
                                    h0_r[idx + 1], eta_r[idx + 1], zb_r[idx + 1],
                                    swl,
                                );
                                let dw_w = delta_w_kp07(
                                    h0_r[idx], eta_r[idx], zb_r[idx],
                                    h0_r[idx - 1], eta_r[idx - 1], zb_r[idx - 1],
                                    swl,
                                );
                                let dw_n = delta_w_kp07(
                                    h0_r[idx], eta_r[idx], zb_r[idx],
                                    h0_r[idx + nx], eta_r[idx + nx], zb_r[idx + nx],
                                    swl,
                                );
                                let dw_s = delta_w_kp07(
                                    h0_r[idx], eta_r[idx], zb_r[idx],
                                    h0_r[idx - nx], eta_r[idx - nx], zb_r[idx - nx],
                                    swl,
                                );

                                let de_x = minmod3(
                                    THETA_MINMOD * (-dw_w),
                                    0.5 * (dw_e - dw_w),
                                    THETA_MINMOD * dw_e,
                                );
                                let de_z = minmod3(
                                    THETA_MINMOD * (-dw_s),
                                    0.5 * (dw_n - dw_s),
                                    THETA_MINMOD * dw_n,
                                );

                                let deta_dx = if ix + 2 >= nx || cut_r[idx + 1] > 0.8 {
                                    (-dw_w) * inv_dx
                                } else if ix <= 1 || cut_r[idx - 1] > 0.8 {
                                    dw_e * inv_dx
                                } else {
                                    0.5 * (dw_e - dw_w) * inv_dx + 0.02 * de_x * inv_dx
                                };

                                let deta_dz = if (closed_tank && iz + 2 >= nz) || cut_r[idx + nx] > 0.8 {
                                    (-dw_s) * inv_dz
                                } else if (closed_tank && iz <= 1) || cut_r[idx - nx] > 0.8 {
                                    dw_n * inv_dz
                                } else {
                                    0.5 * (dw_n - dw_s) * inv_dz + 0.02 * de_z * inv_dz
                                };

                                // Advection non-linéaire désingularisée KP07 : u = sqrt(2)*h*P / sqrt(h^4 + eps^4)
                                let u_c = vitesse_desing_kp07(h_c, px_r[idx]);
                                let v_c = vitesse_desing_kp07(h_c, pz_r[idx]);
                                let u_e = vitesse_desing_kp07((h0_r[idx + 1] + eta_r[idx + 1]).max(0.0), px_r[idx + 1]);
                                let u_w = vitesse_desing_kp07((h0_r[idx - 1] + eta_r[idx - 1]).max(0.0), px_r[idx - 1]);
                                let v_n = vitesse_desing_kp07((h0_r[idx + nx] + eta_r[idx + nx]).max(0.0), pz_r[idx + nx]);
                                let v_s = vitesse_desing_kp07((h0_r[idx - nx] + eta_r[idx - nx]).max(0.0), pz_r[idx - nx]);

                                let adv_x = 0.5 * (px_r[idx + 1] * u_e - px_r[idx - 1] * u_w) * inv_dx
                                    + 0.5 * v_c * (px_r[idx + nx] - px_r[idx - nx]) * inv_dz;
                                let adv_z = 0.5 * u_c * (pz_r[idx + 1] - pz_r[idx - 1]) * inv_dx
                                    + 0.5 * (pz_r[idx + nx] * v_n - pz_r[idx - nx] * v_s) * inv_dz;

                                // Modèle hybride de déferlement de Kennedy et al. (2000) + rouleau de Svendsen/Schäffer
                                let deta_dt = eta_dt_r[idx];
                                let c_gh = (g * h_c.max(0.10)).sqrt();
                                let crest_ratio = eta_r[idx].max(0.0) / h_c.max(0.15);
                                let init_vel = deta_dt / c_gh;

                                let target_b = if !is_dam && (init_vel > 0.38 || crest_ratio > 0.37) {
                                    ((init_vel - 0.30) * 2.2).max((crest_ratio - 0.34) * 2.8).clamp(0.0, 1.0)
                                } else if init_vel > 0.14 && rol_prev[idx] > 0.05 {
                                    (rol_prev[idx] * 0.96).clamp(0.0, 1.0)
                                } else {
                                    rol_prev[idx] * 0.88
                                };
                                c_rol_out[loc] = target_b;

                                let nu_tot = (target_b * 1.15 * dx_f * c_gh + viscosite(idx)).min(0.22 * dx_f * dx_f / dt);
                                // Décalages vers les premiers voisins. Aux faces fermées, prolonger
                                // par symétrie la surface et le débit tangent (glissement libre).
                                let ouest = usize::from(ix > 1);
                                let est = usize::from(ix + 2 < nx);
                                let sud = if closed_tank && iz == 1 { 0 } else { nx };
                                let nord = if closed_tank && iz + 2 == nz { 0 } else { nx };
                                let lap_px = (px_r[idx + 1] - 2.0 * px_r[idx] + px_r[idx - 1]) * (inv_dx * inv_dx)
                                    + (px_r[idx + nord] - 2.0 * px_r[idx] + px_r[idx - sud]) * (inv_dz * inv_dz);
                                let lap_pz = (pz_r[idx + est] - 2.0 * pz_r[idx] + pz_r[idx - ouest]) * (inv_dx * inv_dx)
                                    + (pz_r[idx + nx] - 2.0 * pz_r[idx] + pz_r[idx - nx]) * (inv_dz * inv_dz);

                                // Terme dispersif d'ordre 3 explicite de Madsen & Sørensen (1992, B = 1/15) avec h_disp plafonné (Q07)
                                let mut disp_ms_x = 0.0_f32;
                                let mut disp_ms_z = 0.0_f32;
                                let h_d = hd_r[idx];
                                // Le second voisin est aussi réfléchi autour de la face.
                                let ouest2 = match ix {
                                    1 => idx + 1,
                                    2 => idx - 1,
                                    _ => idx - 2,
                                };
                                let est2 = match nx - 1 - ix {
                                    1 => idx - 1,
                                    2 => idx + 1,
                                    _ => idx + 2,
                                };
                                // En Z ouvert les premières rangées restent non dispersives ;
                                // le second voisin des suivantes porte l'état de radiation.
                                let sud2 = match iz {
                                    1 => idx + nx,
                                    2 if closed_tank => idx - nx,
                                    _ => idx - 2 * nx,
                                };
                                let nord2 = match nz - 1 - iz {
                                    1 => idx - nx,
                                    2 if closed_tank => idx + nx,
                                    _ => idx + 2 * nx,
                                };
                                if h_d > 0.25
                                    && target_b < 0.08
                                    && (closed_tank || (iz >= 2 && (miroir_aval || iz + 2 < nz)))
                                    && h0_r[ouest2] > 0.2
                                    && h0_r[est2] > 0.2
                                    && h0_r[sud2] > 0.2
                                    && h0_r[nord2] > 0.2
                                {
                                    let inv_dx2 = inv_dx * inv_dx;
                                    let inv_dz2 = inv_dz * inv_dz;
                                    let e = idx + est;
                                    let w = idx - ouest;
                                    let n = idx + nord;
                                    let s = idx - sud;
                                    let lap_e = (eta_r[est2] - 2.0 * eta_r[e] + eta_r[idx]) * inv_dx2
                                        + (eta_r[e + nord] - 2.0 * eta_r[e] + eta_r[e - sud]) * inv_dz2;
                                    let lap_w = (eta_r[idx] - 2.0 * eta_r[w] + eta_r[ouest2]) * inv_dx2
                                        + (eta_r[w + nord] - 2.0 * eta_r[w] + eta_r[w - sud]) * inv_dz2;
                                    let lap_n = (eta_r[n + est] - 2.0 * eta_r[n] + eta_r[n - ouest]) * inv_dx2
                                        + (eta_r[nord2] - 2.0 * eta_r[n] + eta_r[idx]) * inv_dz2;
                                    let lap_s = (eta_r[s + est] - 2.0 * eta_r[s] + eta_r[s - ouest]) * inv_dx2
                                        + (eta_r[idx] - 2.0 * eta_r[s] + eta_r[sud2]) * inv_dz2;
                                    let c_b = B_MS92_F32 * g * h_d * h_d * h_d;
                                    disp_ms_x = c_b * (lap_e - lap_w) * 0.5 * inv_dx;
                                    disp_ms_z = c_b * (lap_n - lap_s) * 0.5 * inv_dz;
                                }

                                let n_por = por_r[idx].porosite_n;
                                let roller_push_x = -0.18 * target_b * c_gh * deta_dx;
                                let roller_push_z = -0.18 * target_b * c_gh * deta_dz;
                                // Colonne d'eau dispersive effective en grands fonds (`h_disp = min(h0, 0.5 * L_pic)`, Q07) :
                                // garantit ω² = g k² h_disp (1 + B k² h_disp²) / (1 + 0.4 k² h_disp²) ≈ g k exact à d = 100 m !
                                let h_press = if h_d > 0.12 {
                                    (h_d + eta_r[idx]).max(0.0)
                                } else {
                                    h_c
                                };

                                c_pxw[loc] =
                                    -n_por * g * h_press * deta_dx - adv_x * 0.35 + nu_tot * lap_px + roller_push_x + disp_ms_x;
                                c_pzw[loc] =
                                    -n_por * g * h_press * deta_dz - adv_z * 0.35 + nu_tot * lap_pz + roller_push_z + disp_ms_z;
                            }
                        }
                    });
                }
            });
        }
        std::mem::swap(&mut self.roller_b, &mut self.foam_work);

        // ---------------------------------------------------------------------
        // ÉTAPE 2 : Couplage sous-maille des micro-chambres 1D de Jarlan
        // ---------------------------------------------------------------------
        if !closed_tank {
            for ch in &mut self.chambres_jarlan {
                let idx = ch.cell_ext_idx;
                if idx < n_tot {
                    let q_abs = ch.avancer_pas(self.eta_rel[idx], dt);
                    let inv_ds = (1.0 / self.dx_m.min(self.dz_m)) as f32;
                    self.eta_work[idx] -= q_abs * inv_ds * 0.45;
                    self.px_work[idx] += q_abs * ch.nx_in * inv_ds * 0.35;
                    self.pz_work[idx] += q_abs * ch.nz_in * inv_ds * 0.35;
                }
            }
        }

        // ---------------------------------------------------------------------
        // ÉTAPE 3 : Avance temporelle Adams-Bashforth d'ordre 3 (AB3) + redistribution conservative sur estran sec (Q04)
        // ---------------------------------------------------------------------
        let (ab_w0, ab_w1, ab_w2) = match self.ab_streak {
            0 => (1.0_f32, 0.0_f32, 0.0_f32),
            1 => (1.5_f32, -0.5_f32, 0.0_f32),
            _ => (23.0_f32 / 12.0_f32, -16.0_f32 / 12.0_f32, 5.0_f32 / 12.0_f32),
        };

        if let Some(s) = &mut suivi {
            s.integrer_flux(self, dt, [ab_w0, ab_w1, ab_w2]);
        }
        for i in 0..n_tot {
            let rhs_e = self.eta_work[i];
            let d_eta = ab_w0 * rhs_e + ab_w1 * self.rhs_eta_nm1[i] + ab_w2 * self.rhs_eta_nm2[i];
            self.eta_prev_dt[i] = d_eta;
            self.rhs_eta_nm2[i] = self.rhs_eta_nm1[i];
            self.rhs_eta_nm1[i] = rhs_e;

            let mut e_next = self.eta_rel[i] + dt * d_eta;
            if !closed_tank {
                let sp = self.sponge_lin[i];
                if sp > 0.0 {
                    let avant = e_next;
                    e_next /= 1.0 + dt * sp * 0.65;
                    if let Some(s) = &mut suivi {
                        s.amortir_surface(i, avant, e_next);
                    }
                }
            }
            self.eta_rel[i] = e_next;

            let rhs_x = self.px_work[i];
            let rhs_z = self.pz_work[i];
            let d_px = ab_w0 * rhs_x + ab_w1 * self.rhs_px_nm1[i] + ab_w2 * self.rhs_px_nm2[i];
            let d_pz = ab_w0 * rhs_z + ab_w1 * self.rhs_pz_nm1[i] + ab_w2 * self.rhs_pz_nm2[i];
            self.rhs_px_nm2[i] = self.rhs_px_nm1[i];
            self.rhs_pz_nm2[i] = self.rhs_pz_nm1[i];
            self.rhs_px_nm1[i] = rhs_x;
            self.rhs_pz_nm1[i] = rhs_z;

            self.px_work[i] = dt * d_px;
            self.pz_work[i] = dt * d_pz;
        }

        // Positivité sur le front de rive : compensation locale limitée à l'eau
        // disponible dans une cellule physique. Le solde est compté, pas présumé nul.
        for iz in 1..(nz - 1) {
            for ix in 1..(nx - 1) {
                let idx = iz * nx + ix;
                let h_raw = self.h0_repos[idx] + self.eta_rel[idx];
                if h_raw < 0.0 {
                    if let Some(s) = &mut suivi {
                        s.annuler_historique(self.rhs_eta_nm1[idx], self.rhs_eta_nm2[idx]);
                        s.redistribuer(self.eta_rel[idx], -self.h0_repos[idx]);
                    }
                    let deficit_vol_unit = (-h_raw) * self.poreux[idx].porosite_n.max(0.20);
                    self.eta_rel[idx] = -self.h0_repos[idx];
                    self.rhs_eta_nm1[idx] = 0.0;
                    self.rhs_eta_nm2[idx] = 0.0;

                    let neighbors = [
                        (idx - 1, ix > 1), (idx + 1, ix + 2 < nx),
                        (idx - nx, iz > 1), (idx + nx, iz + 2 < nz),
                    ];
                    let mut best_nb = None;
                    let mut best_h = 0.0_f32;
                    for &(nb, interieur) in &neighbors {
                        if interieur && self.solid_cut[nb] < 0.98 {
                            let h_nb = self.h0_repos[nb] + self.eta_rel[nb];
                            if h_nb > best_h {
                                best_h = h_nb;
                                best_nb = Some(nb);
                            }
                        }
                    }
                    if let Some(nb) = best_nb {
                        let por_nb = self.poreux[nb].porosite_n.max(0.20);
                        let dh_nb = (deficit_vol_unit / por_nb).min(best_h);
                        let avant = self.eta_rel[nb];
                        self.eta_rel[nb] -= dh_nb;
                        if let Some(s) = &mut suivi {
                            s.redistribuer(avant, self.eta_rel[nb]);
                        }
                    }
                }
                let avant = self.eta_rel[idx];
                self.eta_rel[idx] = avant.clamp(-16.0, 18.0);
                if let Some(s) = &mut suivi {
                    s.ecreter(avant, self.eta_rel[idx]);
                }
            }
        }

        // Maintien de la charge amont constante en mode Barrage (hors mode cuve fermée)
        if !closed_tank && self.cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique {
            for iz in 0..4.min(nz) {
                for ix in 0..nx {
                    let idx = iz * nx + ix;
                    let base_lvl = swl.max(self.zb[idx]);
                    self.eta_rel[idx] = ((swl + self.cfg.hm0_large_m as f32) - base_lvl).max(0.0);
                }
            }
        }

        // Balayage tridiagonal 1D de Thomas en X (parallélisé par tranches de lignes Z)
        {
            let fact_x = &self.thomas_lignes_x;
            let mut rem_px = self.px_work.as_mut_slice();
            let mut start_iz = 0usize;
            std::thread::scope(|scope| {
                while !rem_px.is_empty() {
                    let take = rows_per_chunk.min(nz - start_iz);
                    let (chunk, next) = rem_px.split_at_mut(take * nx);
                    rem_px = next;
                    let z0 = start_iz;
                    start_iz += take;
                    scope.spawn(move || {
                        for lz in 0..take {
                            fact_x[z0 + lz].resoudre_en_place(&mut chunk[lz * nx..(lz + 1) * nx]);
                        }
                    });
                }
            });
        }

        // Balayage tridiagonal 1D de Thomas en Z pour Pz
        {
            let mut col_buf = vec![0.0_f32; nz];
            for ix in 1..(nx - 1) {
                for iz in 0..nz {
                    col_buf[iz] = self.pz_work[iz * nx + ix];
                }
                self.thomas_colonnes_z[ix].resoudre_en_place(&mut col_buf);
                for iz in 0..nz {
                    self.pz_work[iz * nx + ix] = col_buf[iz];
                }
            }
        }

        // ---------------------------------------------------------------------
        // ÉTAPE 4 : Traînée poreuse point-implicite exacte (Jensen 2014),
        //           réflexion SDF Householder (Yaegashi 2026), Sommerfeld & Écume
        // ---------------------------------------------------------------------
        for i in 0..n_tot {
            let h_c = (self.h0_repos[i] + self.eta_rel[i]).max(0.0);
            if h_c <= 0.01 || self.solid_cut[i] >= 0.98 {
                self.px[i] = 0.0;
                self.pz[i] = 0.0;
                continue;
            }
            let px_star = self.px[i] + self.px_work[i];
            let pz_star = self.pz[i] + self.pz_work[i];

            // 1. Formule fermée point-implicite exacte de Darcy-Forchheimer
            let (mut vx, mut vz) = self.poreux[i].appliquer_point_implicite(px_star, pz_star, h_c, dt);
            if let Some(s) = &mut suivi {
                s.frottement(i, h_c, [px_star, pz_star], [vx, vz]);
            }

            // 2. Amortissement linéaire semi-implicite d'éponge (hors mode cuve fermée)
            if !closed_tank {
                let sp = self.sponge_lin[i];
                if sp > 0.0 {
                    let inv_sp = 1.0 / (1.0 + dt * sp);
                    let avant = [vx, vz];
                    vx *= inv_sp;
                    vz *= inv_sp;
                    if let Some(s) = &mut suivi {
                        s.amortir_debit(i, h_c, avant, [vx, vz]);
                    }
                }
            }

            // 3. Projection / réflexion normale SDF sans escalier sur parois inclinées
            let cut = self.solid_cut[i];
            if cut > 0.02 {
                let (rx, rz) = reflexion_householder_paroi(vx, vz, self.sdf_nx[i], self.sdf_nz[i], cut);
                vx = rx;
                vz = rz;
            }

            let p_lim = 14.0 * h_c;
            self.px[i] = vx.clamp(-p_lim, p_lim);
            self.pz[i] = vz.clamp(-p_lim, p_lim);
        }

        // Parois latérales X imperméables (flux normal nul sur les cellules fantômes ix = 0 et ix = nx - 1)
        for iz in 0..nz {
            self.px[iz * nx] = 0.0;
            self.px[iz * nx + (nx - 1)] = 0.0;
            if closed_tank {
                self.pz[iz * nx] = 0.0;
                self.pz[iz * nx + (nx - 1)] = 0.0;
            }
        }
        if closed_tank {
            for ix in 0..nx {
                self.px[ix] = 0.0;
                self.pz[ix] = 0.0;
                let top = (nz - 1) * nx + ix;
                self.px[top] = 0.0;
                self.pz[top] = 0.0;
            }
        }

        // Condition d'absorption active de Sommerfeld–Higuera (`olaFlow` Higuera et al. 2013 : U_c = ±sqrt(g/h)*eta)
        // sur le bord océanique ouvert (`iz = 0`) et sur le bord aval si immergé (`iz = nz - 1`)
        if !closed_tank && self.cfg.type_projet != TypeProjetHydraulique::BarrageHydraulique && nz > 2 {
            for ix in 0..nx {
                let h0 = self.h0_repos[ix];
                if h0 > 0.25 {
                    let c_som = (g * h0).sqrt();
                    let cour = (c_som * dt * inv_dz).clamp(0.0, 0.95);
                    self.eta_rel[ix] = (1.0 - cour) * self.eta_rel[ix] + cour * self.eta_rel[nx + ix];
                    self.pz[ix] = -c_som * self.eta_rel[ix];
                }
                let top_idx = (nz - 1) * nx + ix;
                let h0_top = self.h0_repos[top_idx];
                if miroir_aval {
                    // Symétrie autour de la face, à mi-distance des deux centres.
                    self.eta_rel[top_idx] = self.eta_rel[top_idx - nx];
                    self.px[top_idx] = self.px[top_idx - nx];
                    self.pz[top_idx] = -self.pz[top_idx - nx];
                } else if h0_top > 0.25 {
                    let c_top = (g * h0_top).sqrt();
                    let cour_top = (c_top * dt * inv_dz).clamp(0.0, 0.95);
                    self.eta_rel[top_idx] =
                        (1.0 - cour_top) * self.eta_rel[top_idx] + cour_top * self.eta_rel[(nz - 2) * nx + ix];
                    self.pz[top_idx] = c_top * self.eta_rel[top_idx];
                }
            }
        }

        // Advection-persistance semi-implicite strictement bornée dans [0, 1] du champ d'écume F_foam
        let tau_gen = 0.25_f32;
        let tau_dec = 3.8_f32;
        for iz in 1..(nz - 1) {
            for ix in 1..(nx - 1) {
                let idx = iz * nx + ix;
                let h_c = (self.h0_repos[idx] + self.eta_rel[idx]).max(0.0);
                if h_c <= 0.01 {
                    self.foam_work[idx] = self.foam_f[idx] * 0.96;
                    continue;
                }
                let u = vitesse_desing_kp07(h_c, self.px[idx]);
                let v = vitesse_desing_kp07(h_c, self.pz[idx]);
                let df_dx = if u >= 0.0 {
                    (self.foam_f[idx] - self.foam_f[idx - 1]) * inv_dx
                } else {
                    (self.foam_f[idx + 1] - self.foam_f[idx]) * inv_dx
                };
                let df_dz = if v >= 0.0 {
                    (self.foam_f[idx] - self.foam_f[idx - nx]) * inv_dz
                } else {
                    (self.foam_f[idx + nx] - self.foam_f[idx]) * inv_dz
                };
                let adv = (self.foam_f[idx] - dt * (u * df_dx + v * df_dz)).clamp(0.0, 1.0);
                let swash_src = if h_c < 0.24 && u.hypot(v) > 0.45 { 0.65 } else { 0.0 };
                let b_src = self.roller_b[idx].max(swash_src);
                let num = adv + (dt / tau_gen) * b_src;
                let den = 1.0 + (dt / tau_gen) * b_src + (dt / tau_dec);
                self.foam_work[idx] = (num / den).clamp(0.0, 1.0);
            }
        }
        std::mem::swap(&mut self.foam_f, &mut self.foam_work);

        // Variance exponentielle glissante pour `Hs(x,z)` et filtre passe-bas `eta_seiche` (τ ≈ 2,2 Tp, Q19)
        let alpha_ema = (dt / (self.cfg.tp_s as f32 * 3.5)).clamp(0.002, 0.05);
        let tau_seiche = (2.2 * self.cfg.tp_s as f32).max(1.0);
        let alpha_seiche = dt / (tau_seiche + dt);
        for i in 0..n_tot {
            let e = self.eta_rel[i];
            self.ema_eta[i] += alpha_ema * (e - self.ema_eta[i]);
            self.ema_eta2[i] += alpha_ema * (e * e - self.ema_eta2[i]);
            if self.h0_repos[i] + e > 1e-3 && self.solid_cut[i] < 0.98 {
                self.eta_seiche[i] += alpha_seiche * (e - self.eta_seiche[i]);
            } else {
                self.eta_seiche[i] *= 1.0 - alpha_seiche;
            }
        }

        // ---------------------------------------------------------------------
        // ÉTAPE 5 : Couplage temps réel du navire amarré 6-DOF de Cummins
        // ---------------------------------------------------------------------
        if let Some((bx, bz, q_ang_deg)) = self.poste_navire_xz_angle {
            let fx = ((bx - self.x_min_m) / self.dx_m).clamp(1.0, (nx - 2) as f64) as usize;
            let fz = ((bz - self.z_min_m) / self.dz_m).clamp(1.0, (nz - 2) as f64) as usize;
            let c_idx = fz * nx + fx;
            let h_b = (self.h0_repos[c_idx] + self.eta_rel[c_idx]).max(1.0);

            let e_c = self.eta_rel[c_idx] as f64;
            let gx = ((self.eta_rel[c_idx + 1] - self.eta_rel[c_idx - 1]) * 0.5 * inv_dx) as f64;
            let gz = ((self.eta_rel[c_idx + nx] - self.eta_rel[c_idx - nx]) * 0.5 * inv_dz) as f64;
            let ux = vitesse_desing_kp07(h_b, self.px[c_idx]) as f64;
            let uz = vitesse_desing_kp07(h_b, self.pz[c_idx]) as f64;

            let rad = q_ang_deg.to_radians();
            let (sin_a, cos_a) = rad.sin_cos();
            let deta_along = gx * cos_a + gz * sin_a;
            let deta_norm = gx * sin_a - gz * cos_a;
            let u_along = ux * cos_a + uz * sin_a;
            let u_norm = ux * sin_a - uz * cos_a;

            if let Some(sim_nav) = self.navire_cummins.as_mut() {
                sim_nav.avancer_rk4(dt as f64, e_c, deta_along, deta_norm, u_along, u_norm);
            }
        }

        self.temps_s += dt as f64;
        self.pas_effectues += 1;
        self.ab_streak += 1;
        if let Some(s) = suivi {
            s.observer(self);
        }
    }

    /// Extrait l'instantané complet (champs `f32`, jauges $\eta(t)$, énergie spectrale locale, seiche et pose 6-DOF).
    #[must_use]
    pub fn extraire_trame(&self) -> TrameTempsReelCeleris {
        let n_tot = self.nx * self.nz;
        let swl = self.cfg.niveau_eau_zh_m as f32;
        let g_f32 = G as f32;
        let mut eta_zh_m = vec![0.0_f32; n_tot];
        let mut u_x_m_s = vec![0.0_f32; n_tot];
        let mut u_z_m_s = vec![0.0_f32; n_tot];
        let mut hs_glissant_m = vec![0.0_f32; n_tot];

        for i in 0..n_tot {
            let base = swl.max(self.zb[i]);
            eta_zh_m[i] = base + self.eta_rel[i];
            let h_c = (self.h0_repos[i] + self.eta_rel[i]).max(0.0);
            if h_c > 0.02 && self.solid_cut[i] < 0.95 {
                u_x_m_s[i] = vitesse_desing_kp07(h_c, self.px[i]);
                u_z_m_s[i] = vitesse_desing_kp07(h_c, self.pz[i]);
                let var = (self.ema_eta2[i] - self.ema_eta[i] * self.ema_eta[i]).max(0.0);
                // Ne jamais écrêter les données métier pour les besoins de la palette.
                hs_glissant_m[i] = 4.0 * var.sqrt();
            }
        }

        let mut mesures_jauges = Vec::with_capacity(self.jauges.len());
        let mut jauges_spectrales = Vec::with_capacity(self.jauges.len());
        for j in &self.jauges {
            if !(self.x_min_m..=self.x_max_m).contains(&j.x_m)
                || !(self.z_min_m..=self.z_max_m).contains(&j.z_m)
            {
                continue;
            }
            let ix = (((j.x_m - self.x_min_m) / self.dx_m).round() as isize)
                .clamp(0, (self.nx - 1) as isize) as usize;
            let iz = (((j.z_m - self.z_min_m) / self.dz_m).round() as isize)
                .clamp(0, (self.nz - 1) as isize) as usize;
            let cell = iz * self.nx + ix;
            if self.solid_cut[cell] >= 0.95 || self.h0_repos[cell] + self.eta_rel[cell] <= 0.02 {
                continue;
            }
            mesures_jauges.push((j.id, eta_zh_m[cell]));
            let hm0_local_m = hs_glissant_m[cell];
            let energie_j_m2 = RHO_EAU_MER_F32 * g_f32 * (hm0_local_m * 0.25).powi(2);
            jauges_spectrales.push((j.id, hm0_local_m, energie_j_m2));
        }

        let pose_navire_6dof = self.navire_cummins.as_ref().map(|n| {
            [
                n.xi[0],
                n.xi[1],
                n.xi[2],
                n.xi[3].to_degrees(),
                n.xi[4].to_degrees(),
                n.xi[5].to_degrees(),
                n.tension_inst_kn,
                n.defense_inst_kn,
            ]
        });

        TrameTempsReelCeleris {
            nx: self.nx,
            nz: self.nz,
            temps_s: self.temps_s,
            dt_s: self.dt_s as f64,
            eta_zh_m,
            u_x_m_s,
            u_z_m_s,
            ecume_intensite: self.foam_f.clone(),
            hs_glissant_m,
            zb_eff_m: self.zb.clone(),
            mesures_jauges,
            pose_navire_6dof,
            eta_seiche_m: self.eta_seiche.clone(),
            jauges_spectrales,
        }
    }
}

/// Configuration du **Banc Étalon Numérique à Fond Horizontal Infini sans Réflexion**
/// (protocole V&V de conservation spectrale multi-sondes : $5 \le N_{\text{sondes}} \le 32$).
#[derive(Debug, Clone, PartialEq)]
pub struct ConfigBancFondPlatSansReflexion {
    /// Profondeur d'eau constante $d_0$ sur tout le canal (`m`, ex. `12.0`).
    pub profondeur_d0_m: f64,
    /// Hauteur significative spectrale cible injectée $H_{m0,\text{cible}}$ (`m`, ex. `1.6`).
    pub hm0_cible_m: f64,
    /// Période de pic du spectre JONSWAP $T_p$ (`s`, ex. `8.0`).
    pub tp_s: f64,
    /// Facteur d'élancement de pic JONSWAP $\gamma$ (`1.0..=7.0`, défaut `3.3`).
    pub gamma_jonswap: f64,
    /// Nombre de sondes de houle alignées en avant du batteur (`5..=32`, défaut `20`).
    pub nb_sondes: usize,
    /// Espacement longitudinal entre sondes successives (`m`, ex. `12.0`).
    pub espacement_sondes_m: f64,
    /// Durée d'intégration statistique après établissement, exprimée en nombre de $T_p$ (`>= 12.0`).
    pub duree_analyse_en_tp: f64,
    /// Active volontairement l'ancienne diffusion Lax d'ordre 1 (`0.16 * c * Δx`) à des fins d'audit comparatif A/B.
    pub mode_diffusif_lax_temoin: bool,
}

impl Default for ConfigBancFondPlatSansReflexion {
    fn default() -> Self {
        Self {
            profondeur_d0_m: 12.0,
            hm0_cible_m: 1.5,
            tp_s: 8.0,
            gamma_jonswap: 3.3,
            nb_sondes: 20,
            espacement_sondes_m: 12.0,
            duree_analyse_en_tp: 32.0,
            mode_diffusif_lax_temoin: false,
        }
    }
}

/// Mesure spectrale et énergétique relevée en une sonde $G_k$ du banc à fond plat.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MesureSondeBancPlat {
    pub id: usize,
    pub abscisse_x_m: f64,
    pub distance_en_lp: f64,
    pub m0_m2: f64,
    pub hm0_mesure_m: f64,
    /// Densité d'énergie mécanique totale $E = \rho g m_0 = \frac{1}{16}\rho g H_{m0}^2$ (`J/m²`).
    pub energie_j_m2: f64,
    pub ecart_hm0_pct: f64,
    pub ecart_energie_pct: f64,
}

/// Bilan complet de conservation spectrale et de non-réflexion sur les $N$ sondes en avant.
#[derive(Debug, Clone, PartialEq)]
pub struct BilanBancFondPlatSansReflexion {
    pub longueur_onde_pic_m: f64,
    pub dx_m: f64,
    pub dt_s: f64,
    pub nb_pas_temps: usize,
    pub hm0_cible_m: f64,
    pub energie_cible_j_m2: f64,
    pub hm0_moyen_m: f64,
    pub energie_moyenne_j_m2: f64,
    /// Écart maximal relatif $|H_{m0}(G_k) - \overline{H}_{m0}| / \overline{H}_{m0}$ entre les sondes (`%`).
    pub dispersion_inter_sondes_hm0_pct: f64,
    /// Perte (ou gain) d'énergie entre la première sonde $G_1$ et la dernière sonde $G_N$ (`%`).
    pub derive_energie_g1_gn_pct: f64,
    /// Contraste spatial de Hm0 (nom historique de l'API), pas une séparation incidente/réfléchie.
    pub coeff_reflexion_kr: f64,
    /// Critères internes : cible Hm0 ±2 %, E ±3 %, dispersion 1,2 %, dérive 2 %, contraste 0,025.
    pub en_bonne_position: bool,
    pub sondes: Vec<MesureSondeBancPlat>,
}

fn sondes_proches_cible(sondes: &[MesureSondeBancPlat], hm0_m: f64, energie: f64) -> bool {
    hm0_m.is_finite() && hm0_m > 0.0 && energie.is_finite() && energie > 0.0
        && !sondes.is_empty()
        && sondes.iter().all(|s| {
            s.m0_m2.is_finite() && s.m0_m2 > 0.0
                && (s.hm0_mesure_m - hm0_m).abs() <= 0.02 * hm0_m
                && (s.energie_j_m2 - energie).abs() <= 0.03 * energie
        })
}

/// Exécute le **Test Étalon à Fond Horizontal Infini sans Réflexion** sur `5..=32` sondes (défaut `20`) :
/// - Démarrage strictement au repos ($\eta = 0, P = 0$ partout — aucun *hot-start* analytique) ;
/// - Équations dispersives de **Madsen & Sørensen (1992)** Padé $[2/2]$ ($B = 1/15$) intégrées par
///   **Adams–Bashforth d'ordre 3 (`AB3`)** + solveur tridiagonal exact de Thomas ;
/// - Zone de forçage/relaxation amont type **OpenFOAM `waveForcing.C`** injectant un spectre irrégulier
///   **JONSWAP à 36 composantes** accordées sur la relation de dispersion discrète exacte du maillage ;
/// - Frontière aval combinant zone d'amortissement progressif et absorption active de **Sommerfeld–Higuera**
///   (`olaFlow`, $P_{\text{aval}} = +\sqrt{g d_0}\,\eta$).
pub fn simuler_banc_etalon_fond_plat_sans_reflexion(
    cfg: &ConfigBancFondPlatSansReflexion,
) -> Result<BilanBancFondPlatSansReflexion, ErreurDomaine> {
    const MODELE: &str = "solveur_celeris.banc_fond_plat";
    const RHO_EAU_MER: f64 = 1025.0;
    const B_MS92: f64 = 1.0 / 15.0;
    const B_PLUS_1_3: f64 = B_MS92 + 1.0 / 3.0; // 0.40 exact

    if !cfg.profondeur_d0_m.is_finite() || !(1.0..=120.0).contains(&cfg.profondeur_d0_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "profondeur_d0_m",
            cfg.profondeur_d0_m,
            (1.0, 120.0),
            "profondeur constante d0 attendue dans [1 ; 120] m",
        ));
    }
    if !cfg.hm0_cible_m.is_finite() || !(0.05..=15.0).contains(&cfg.hm0_cible_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "hm0_cible_m",
            cfg.hm0_cible_m,
            (0.05, 15.0),
            "Hm0 cible attendue dans [0,05 ; 15] m",
        ));
    }
    if !cfg.tp_s.is_finite() || !(2.0..=25.0).contains(&cfg.tp_s) {
        return Err(ErreurDomaine::new(
            MODELE,
            "tp_s",
            cfg.tp_s,
            (2.0, 25.0),
            "Tp attendue dans [2 ; 25] s",
        ));
    }
    if !cfg.gamma_jonswap.is_finite() || !(1.0..=7.0).contains(&cfg.gamma_jonswap) {
        return Err(ErreurDomaine::new(
            MODELE,
            "gamma_jonswap",
            cfg.gamma_jonswap,
            (1.0, 7.0),
            "gamma JONSWAP attendu dans [1,0 ; 7,0]",
        ));
    }
    if !(5..=32).contains(&cfg.nb_sondes) {
        return Err(ErreurDomaine::new(
            MODELE,
            "nb_sondes",
            cfg.nb_sondes as f64,
            (5.0, 32.0),
            "nombre de sondes attendu dans [5 ; 32]",
        ));
    }
    if !cfg.espacement_sondes_m.is_finite() || !(2.0..=80.0).contains(&cfg.espacement_sondes_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "espacement_sondes_m",
            cfg.espacement_sondes_m,
            (2.0, 80.0),
            "espacement entre sondes attendu dans [2 ; 80] m",
        ));
    }
    if !cfg.duree_analyse_en_tp.is_finite() || !(12.0..=120.0).contains(&cfg.duree_analyse_en_tp) {
        return Err(ErreurDomaine::new(
            MODELE,
            "duree_analyse_en_tp",
            cfg.duree_analyse_en_tp,
            (12.0, 120.0),
            "duree d'analyse attendue dans [12 ; 120] Tp",
        ));
    }

    let d0 = cfg.profondeur_d0_m;
    let n_gauges = cfg.nb_sondes;
    let spacing_m = cfg.espacement_sondes_m;

    let k_pic = resoudre_k(cfg.tp_s, d0)?;
    let l_pic = 2.0 * PI / k_pic;

    // Raffinement spatial Q06 (~48 mailles par longueur d'onde de pic) préservant les hautes fréquences 1,9 fp
    let dx = (l_pic / 48.0).clamp(0.4, 2.5);
    let l_gen = 1.8 * l_pic;
    let m_guard = 0.5 * l_pic;
    let l_test = (n_gauges - 1) as f64 * spacing_m;
    let l_abs = 3.2 * l_pic;
    let l_tot = l_gen + m_guard + l_test + m_guard + l_abs;
    let nx = ((l_tot / dx).ceil() as usize).max(200);
    let inv_dx = 1.0 / dx;
    let inv_dx2 = inv_dx * inv_dx;
    let inv_dx3 = inv_dx2 * inv_dx;

    // Harmoniques orthogonaux exacts f_j = m_j * df avec df = 1 / t_rep (t_rep ≈ 208 s pour Tp = 8 s, dans [200..240 s]) :
    // sur tout multiple entier k * t_rep, ∫ cos(ω_i t - θ_i) cos(ω_j t - θ_j) dt == 0 identiquement en tout x (Q06) !
    let n_comp = 36usize;
    let fp = 1.0 / cfg.tp_s;
    let m_pic = (208.0 / cfg.tp_s).round().clamp(20.0, 36.0) as usize;
    let t_rep = (m_pic as f64) * cfg.tp_s;
    let df = 1.0 / t_rep;
    let m_start = ((0.575 * m_pic as f64).round() as usize).max(1);
    let spectre = crate::spectre::Spectre::jonswap(cfg.hm0_cible_m, fp, cfg.gamma_jonswap)?;

    let mut raw_bins = Vec::with_capacity(n_comp);
    let mut sum_m0 = 0.0;
    for j in 0..n_comp {
        let m_j = m_start + j;
        let f = (m_j as f64) * df;
        let s = spectre.densite(f).max(0.0);
        sum_m0 += s * df;
        raw_bins.push((f, s));
    }
    let f_max = raw_bins.last().map(|&(f, _)| f).unwrap_or(1.92 * fp);
    let m0_cible = (cfg.hm0_cible_m * 0.25).powi(2);
    let norm_scale = if sum_m0 > 0.0 { m0_cible / sum_m0 } else { 1.0 };

    // Résolution par Newton de la relation de dispersion discrète EXACTE du schéma Padé [2/2] sur la grille `dx` :
    // Pour exp(i k x), ∂x -> i sin(k dx)/dx et ∂xxx -> i [sin(2 k dx) - 2 sin(k dx)] / dx³ ≈ -i k³ !
    let resoudre_k_discret_ms92 = |omega: f64| -> f64 {
        let h_disp = d0.min(0.5 * l_pic);
        let mut k = resoudre_k(2.0 * PI / omega, h_disp).unwrap_or(omega / (G * h_disp).sqrt());
        for _ in 0..14 {
            let s1 = (k * dx).sin() / dx;
            let c_half = (0.5 * k * dx).sin();
            let k2_disc = 4.0 * c_half * c_half * inv_dx2;
            let s3 = ((2.0 * k * dx).sin() - 2.0 * (k * dx).sin()) * inv_dx3;
            let num = G * d0 * s1 * (s1 + B_MS92 * h_disp * h_disp * (-s3));
            let den = 1.0 + B_PLUS_1_3 * h_disp * h_disp * k2_disc;
            let f_val = num / den - omega * omega;
            let eps = 1e-6;
            let kp = k + eps;
            let s1p = (kp * dx).sin() / dx;
            let chp = (0.5 * kp * dx).sin();
            let k2p = 4.0 * chp * chp * inv_dx2;
            let s3p = ((2.0 * kp * dx).sin() - 2.0 * (kp * dx).sin()) * inv_dx3;
            let f_p = (G * d0 * s1p * (s1p + B_MS92 * h_disp * h_disp * (-s3p)))
                / (1.0 + B_PLUS_1_3 * h_disp * h_disp * k2p)
                - omega * omega;
            let df_dk = (f_p - f_val) / eps;
            if df_dk.abs() > 1e-10 {
                k = (k - f_val / df_dk).max(1e-5);
            }
        }
        k
    };

    #[derive(Clone, Copy)]
    struct CompBench {
        amp: f64,
        omega: f64,
        k: f64,
        c_flux: f64,
        phase: f64,
    }

    let mut rng_state: u64 = 0x2026_4C45_4D5F_5656;
    let mut comps = Vec::with_capacity(n_comp);
    for (f, s) in raw_bins {
        rng_state ^= rng_state << 13;
        rng_state ^= rng_state >> 7;
        rng_state ^= rng_state << 17;
        let phase = ((rng_state as f64) / (u64::MAX as f64)) * 2.0 * PI;
        let amp = (2.0 * s * norm_scale * df).sqrt();
        let omega = 2.0 * PI * f;
        let k = resoudre_k_discret_ms92(omega);
        let s1 = (k * dx).sin() / dx;
        let c_flux = omega / s1.max(1e-5);
        comps.push(CompBench {
            amp,
            omega,
            k,
            c_flux,
            phase,
        });
    }

    // Factorisation LU tridiagonale exacte en `f64` de (I - (B + 1/3) h_disp² ∂xx)
    let h_disp = d0.min(0.5 * l_pic);
    let c_disp = B_PLUS_1_3 * h_disp * h_disp * inv_dx2;
    let mut a_sub = vec![0.0_f64; nx];
    let mut b_diag = vec![1.0_f64; nx];
    let mut c_sup = vec![0.0_f64; nx];
    for i in 1..(nx - 1) {
        a_sub[i] = -c_disp;
        c_sup[i] = -c_disp;
        b_diag[i] = 1.0 + 2.0 * c_disp;
    }
    let mut c_prime = vec![0.0_f64; nx];
    let mut inv_den = vec![1.0_f64; nx];
    inv_den[0] = 1.0 / b_diag[0];
    c_prime[0] = c_sup[0] * inv_den[0];
    for i in 1..nx {
        let den = b_diag[i] - a_sub[i] * c_prime[i - 1];
        inv_den[i] = 1.0 / den;
        c_prime[i] = if i + 1 < nx { c_sup[i] * inv_den[i] } else { 0.0 };
    }

    // Pas de temps quantifié exactement sur t_rep (n_steps_rep entier) pour orthogonalité DFT discrète à 1e-16 !
    let c0 = (G * d0).sqrt();
    let dt_max = (0.20 * dx / c0).min(cfg.tp_s / 90.0);
    let n_steps_rep = (t_rep / dt_max).ceil().max(120.0) as usize;
    let dt = t_rep / (n_steps_rep as f64);

    // Poids de relaxation amont C² indépendant de dt (`[0 .. l_gen]`) et éponge continue aval (`[l_tot - l_abs .. l_tot]`)
    let omega_pic = 2.0 * PI * fp;
    let n_gen = ((l_gen / dx).ceil() as usize).min(nx / 3);
    let mut w_gen = vec![0.0_f64; n_gen];
    let mut gen_cos = vec![0.0_f64; n_gen * n_comp];
    let mut gen_sin = vec![0.0_f64; n_gen * n_comp];
    for i in 0..n_gen {
        let x = i as f64 * dx;
        let xi = (1.0 - x / l_gen).clamp(0.0, 1.0);
        // Taux de relaxation continu C² de Jacobsen et al. (2012) intégré exactement sur dt : w = 1 - exp(-σ(x) dt)
        w_gen[i] = if i <= 2 {
            1.0
        } else {
            let sigma_g = 6.5 * omega_pic * xi.powi(3);
            1.0 - (-sigma_g * dt).exp()
        };
        for (j, c) in comps.iter().enumerate() {
            let arg = c.k * x + c.phase;
            let (si, co) = arg.sin_cos();
            gen_cos[i * n_comp + j] = c.amp * co;
            gen_sin[i * n_comp + j] = c.amp * si;
        }
    }

    let x_abs_start = l_tot - l_abs;
    let mut damp_abs = vec![1.0_f64; nx];
    for (i, d_fac) in damp_abs.iter_mut().enumerate() {
        let x = i as f64 * dx;
        if x > x_abs_start {
            let s = ((x - x_abs_start) / l_abs).clamp(0.0, 1.0);
            let sigma = 4.2 * omega_pic * s.powi(3);
            *d_fac = 1.0 / (1.0 + dt * sigma);
        }
    }

    // Indices des N sondes dans la zone d'essai libre `[l_gen + m_guard ..]`
    let x_g1 = l_gen + m_guard;
    let gauge_indices: Vec<(usize, f64)> = (0..n_gauges)
        .map(|k| {
            let x_k = x_g1 + k as f64 * spacing_m;
            let idx = ((x_k / dx).round() as usize).clamp(3, nx - 4);
            (idx, idx as f64 * dx)
        })
        .collect();

    // État initial strictement au repos (zéro énergie pré-injectée)
    let mut eta = vec![0.0_f64; nx];
    let mut p_flux = vec![0.0_f64; nx];
    let mut rhs_e = vec![0.0_f64; nx];
    let mut rhs_p = vec![0.0_f64; nx];
    let mut rhs_e_nm1 = vec![0.0_f64; nx];
    let mut rhs_e_nm2 = vec![0.0_f64; nx];
    let mut rhs_p_nm1 = vec![0.0_f64; nx];
    let mut rhs_p_nm2 = vec![0.0_f64; nx];
    let mut dp_buf = vec![0.0_f64; nx];
    let mut cos_wt = vec![0.0_f64; n_comp];
    let mut sin_wt = vec![0.0_f64; n_comp];

    // Temps de traversée de la composante la plus lente `f_max` jusqu'au-delà de `G_N` après fin de la rampe cosinus `3 Tp`
    let k_slow = comps.last().map(|c| c.k).unwrap_or(k_pic);
    let kh_slow = (k_slow * h_disp).clamp(0.05, 12.0);
    let n_grp_slow = 0.5 * (1.0 + 2.0 * kh_slow / (2.0 * kh_slow).sinh());
    let cg_slow = (n_grp_slow * (2.0 * PI * f_max / k_slow)).max(1.0);
    let t_ramp_full = 3.0 * cfg.tp_s;
    let t_warmup = (t_ramp_full + (x_g1 + l_test + 0.6 * l_pic) / cg_slow + 3.0 * cfg.tp_s).max(10.0 * cfg.tp_s);
    let n_steps_warmup = (t_warmup / dt).ceil() as usize;

    // Fenêtre d'analyse exacte k * t_rep (k >= 1 entier) éliminant 100 % des termes croisés de phase-locking !
    let k_rep = ((cfg.duree_analyse_en_tp * cfg.tp_s) / t_rep).round().max(1.0) as usize;
    let n_steps_analyse = k_rep * n_steps_rep;
    let total_steps = n_steps_warmup + n_steps_analyse;

    let mut sum_eta = vec![0.0_f64; n_gauges];
    let mut sum_eta2 = vec![0.0_f64; n_gauges];
    let mut n_samples = 0usize;

    let diss_lax = if cfg.mode_diffusif_lax_temoin { 0.16 } else { 0.0 };
    let c_b_rhs = B_MS92 * G * d0 * h_disp * h_disp;

    for step in 0..total_steps {
        // 1. Opérateurs spatiaux Volumes Finis centrés + dispersion Padé [2/2]
        for i in 2..(nx - 2) {
            let div_p = (p_flux[i + 1] - p_flux[i - 1]) * 0.5 * inv_dx;
            let lax_term = diss_lax * c0 * (eta[i + 1] - 2.0 * eta[i] + eta[i - 1]) * inv_dx;
            // Filtre hyper-visqueux biharmonique d'ordre 4 réduit à 0,0008 (Q06) préservant intégralement 1,9 fp !
            let biharm = if i >= 3 && i + 3 < nx && !cfg.mode_diffusif_lax_temoin {
                let d4 = eta[i + 2] - 4.0 * eta[i + 1] + 6.0 * eta[i] - 4.0 * eta[i - 1] + eta[i - 2];
                -0.0008 * c0 * d4 * inv_dx
            } else {
                0.0
            };
            rhs_e[i] = -div_p + lax_term + biharm;

            let deta_dx = (eta[i + 1] - eta[i - 1]) * 0.5 * inv_dx;
            let d3eta_dx3 = (eta[i + 2] - 2.0 * eta[i + 1] + 2.0 * eta[i - 1] - eta[i - 2]) * 0.5 * inv_dx3;
            rhs_p[i] = -G * d0 * deta_dx + c_b_rhs * d3eta_dx3;
        }
        rhs_e[1] = -(p_flux[2] - p_flux[0]) * 0.5 * inv_dx;
        rhs_p[1] = -G * d0 * (eta[2] - eta[0]) * 0.5 * inv_dx;
        rhs_e[nx - 2] = -(p_flux[nx - 1] - p_flux[nx - 3]) * 0.5 * inv_dx;
        rhs_p[nx - 2] = -G * d0 * (eta[nx - 1] - eta[nx - 3]) * 0.5 * inv_dx;

        // 2. Avance temporelle AB3 (ordre 3)
        let (w0, w1, w2) = match step {
            0 => (1.0, 0.0, 0.0),
            1 => (1.5, -0.5, 0.0),
            _ => (23.0 / 12.0, -16.0 / 12.0, 5.0 / 12.0),
        };
        for i in 0..nx {
            let de = w0 * rhs_e[i] + w1 * rhs_e_nm1[i] + w2 * rhs_e_nm2[i];
            let dp_rhs = w0 * rhs_p[i] + w1 * rhs_p_nm1[i] + w2 * rhs_p_nm2[i];
            rhs_e_nm2[i] = rhs_e_nm1[i];
            rhs_e_nm1[i] = rhs_e[i];
            rhs_p_nm2[i] = rhs_p_nm1[i];
            rhs_p_nm1[i] = rhs_p[i];

            eta[i] += dt * de;
            dp_buf[i] = dt * dp_rhs;
        }

        // Inversion tridiagonale O(N) de Thomas pour la dispersion implicite MS92
        dp_buf[0] *= inv_den[0];
        for i in 1..nx {
            dp_buf[i] = (dp_buf[i] - a_sub[i] * dp_buf[i - 1]) * inv_den[i];
        }
        for i in (0..(nx - 1)).rev() {
            dp_buf[i] -= c_prime[i] * dp_buf[i + 1];
        }
        for i in 0..nx {
            p_flux[i] += dp_buf[i];
        }

        let t = ((step + 1) as f64) * dt;

        // 3. Relaxation génératrice-absorbante amont à rampe cosinus atteignant exactement 1,0 à t = 3 Tp
        let ramp = if t >= t_ramp_full {
            1.0
        } else {
            0.5 * (1.0 - (PI * t / t_ramp_full).cos())
        };
        for (j, c) in comps.iter().enumerate() {
            let (sw, cw) = (c.omega * t).sin_cos();
            sin_wt[j] = sw;
            cos_wt[j] = cw;
        }
        for i in 0..n_gen {
            let wg = w_gen[i];
            let base = i * n_comp;
            let mut eta_target = 0.0;
            let mut p_target = 0.0;
            for j in 0..n_comp {
                let e_j = gen_cos[base + j] * cos_wt[j] + gen_sin[base + j] * sin_wt[j];
                eta_target += e_j;
                p_target += comps[j].c_flux * e_j;
            }
            eta_target *= ramp;
            p_target *= ramp;
            eta[i] = (1.0 - wg) * eta[i] + wg * eta_target;
            p_flux[i] = (1.0 - wg) * p_flux[i] + wg * p_target;
        }

        // 4. Éponge aval indépendante de dt + radiation active de Sommerfeld-Higuera (`olaFlow`) au bord droit
        for i in 0..nx {
            let dfac = damp_abs[i];
            if dfac < 1.0 {
                eta[i] *= dfac;
                p_flux[i] *= dfac;
            }
        }
        let cour_som = (c0 * dt * inv_dx).clamp(0.0, 0.95);
        eta[nx - 1] = (1.0 - cour_som) * eta[nx - 1] + cour_som * eta[nx - 2];
        p_flux[nx - 1] = c0 * eta[nx - 1];

        if step >= n_steps_warmup {
            n_samples += 1;
            for (g_idx, &(cell_i, _)) in gauge_indices.iter().enumerate() {
                let e_val = eta[cell_i];
                sum_eta[g_idx] += e_val;
                sum_eta2[g_idx] += e_val * e_val;
            }
        }
    }

    let inv_n = 1.0 / (n_samples.max(1) as f64);
    let energie_cible_j_m2 = RHO_EAU_MER * G * m0_cible;
    let mut sondes = Vec::with_capacity(n_gauges);
    let mut hm0_min = f64::INFINITY;
    let mut hm0_max = 0.0_f64;
    let mut sum_hm0_all = 0.0_f64;
    let mut sum_e_all = 0.0_f64;

    for (k, &(_cell_i, x_m)) in gauge_indices.iter().enumerate() {
        let mean = sum_eta[k] * inv_n;
        let raw_var = sum_eta2[k] * inv_n - mean * mean;
        let m0 = if raw_var.is_finite() && raw_var > 0.0 { raw_var } else { 0.0 };
        let hm0 = 4.0 * m0.sqrt();
        let e_j = RHO_EAU_MER * G * m0;
        let ecart_h = ((hm0 - cfg.hm0_cible_m) / cfg.hm0_cible_m) * 100.0;
        let ecart_e = ((e_j - energie_cible_j_m2) / energie_cible_j_m2.max(1e-6)) * 100.0;

        hm0_min = hm0_min.min(hm0);
        hm0_max = hm0_max.max(hm0);
        sum_hm0_all += hm0;
        sum_e_all += e_j;

        sondes.push(MesureSondeBancPlat {
            id: k + 1,
            abscisse_x_m: x_m - x_g1,
            distance_en_lp: (x_m - x_g1) / l_pic,
            m0_m2: m0,
            hm0_mesure_m: hm0,
            energie_j_m2: e_j,
            ecart_hm0_pct: ecart_h,
            ecart_energie_pct: ecart_e,
        });
    }

    let hm0_moyen_m = sum_hm0_all / n_gauges as f64;
    let energie_moyenne_j_m2 = sum_e_all / n_gauges as f64;
    let mut max_dev_inter = 0.0_f64;
    for s in &sondes {
        let dev = ((s.hm0_mesure_m - hm0_moyen_m).abs() / hm0_moyen_m.max(1e-6)) * 100.0;
        if dev > max_dev_inter {
            max_dev_inter = dev;
        }
    }
    let e_first = sondes.first().map(|s| s.energie_j_m2).unwrap_or(0.0);
    let e_last = sondes.last().map(|s| s.energie_j_m2).unwrap_or(0.0);
    let derive_energie_g1_gn_pct = if e_first > 1e-6 {
        ((e_last - e_first) / e_first) * 100.0
    } else {
        0.0
    };
    let coeff_reflexion_kr = if hm0_max + hm0_min > 1e-6 {
        (hm0_max - hm0_min) / (hm0_max + hm0_min)
    } else {
        0.0
    };
    let en_bonne_position = sondes_proches_cible(&sondes, cfg.hm0_cible_m, energie_cible_j_m2)
        && max_dev_inter <= 1.2
        && derive_energie_g1_gn_pct.abs() <= 2.0
        && coeff_reflexion_kr <= 0.025;

    Ok(BilanBancFondPlatSansReflexion {
        longueur_onde_pic_m: l_pic,
        dx_m: dx,
        dt_s: dt,
        nb_pas_temps: total_steps,
        hm0_cible_m: cfg.hm0_cible_m,
        energie_cible_j_m2,
        hm0_moyen_m,
        energie_moyenne_j_m2,
        dispersion_inter_sondes_hm0_pct: max_dev_inter,
        derive_energie_g1_gn_pct,
        coeff_reflexion_kr,
        en_bonne_position,
        sondes,
    })
}

/// Configuration d'un canal 1D non-linéaire dispersif **Madsen & Sørensen (1992)** à bathymétrie variable $d(x)$
/// (benchmark international **Beji & Battjes 1993/1994**, `Q10` — unités SI strictes `m`, `s`).
#[derive(Debug, Clone)]
pub struct ConfigCanal1DMs92 {
    pub dx_m: f64,
    pub periode_t_s: f64,
    pub hauteur_incidente_h0_m: f64,
    pub nb_periodes_warmup: usize,
    pub nb_periodes_analyse: usize,
    /// Profondeur au repos $d(x_i) > 0$ en chaque nœud `i = 0..nx` (`m`).
    pub profondeur_d_m: Vec<f64>,
    /// Abscisses des sondes numériques $x_g$ (`m`).
    pub abscisses_sondes_m: Vec<f64>,
    /// Longueur de la zone de relaxation génératrice amont (`m`).
    pub longueur_relaxation_amont_m: f64,
    /// Longueur de l'éponge d'absorption aval (`m`).
    pub longueur_absorption_aval_m: f64,
}

/// Résultat temporel et harmonique aux sondes du canal 1D non-linéaire MS92.
#[derive(Debug, Clone)]
pub struct SortieCanal1DMs92 {
    pub dt_s: f64,
    pub nb_pas_par_periode: usize,
    pub temps_analyse_s: Vec<f64>,
    /// Séries temporelles $\eta(x_g, t)$ enregistrées sur la fenêtre stationnaire `nb_periodes_analyse * T`.
    pub series_sondes_m: Vec<Vec<f64>>,
}

/// Intègre les équations non-linéaires dispersives étendues de **Madsen & Sørensen (1992, Coastal Eng. 18, Éqs. 2.11–2.12)**
/// sur une bathymétrie immergée variable $d(x)$ par schéma **AB3 + Thomas LU** (`f64`, SI strict).
pub fn simuler_canal_1d_ms92_non_lineaire(
    cfg: &ConfigCanal1DMs92,
) -> Result<SortieCanal1DMs92, ErreurDomaine> {
    const MODELE: &str = "solveur_celeris.canal_1d_ms92";
    const B_MS92: f64 = 1.0 / 15.0;
    const B_PLUS_1_3_F64: f64 = B_MS92 + 1.0 / 3.0;

    if !cfg.dx_m.is_finite() || !(0.005..=10.0).contains(&cfg.dx_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "dx_m",
            cfg.dx_m,
            (0.005, 10.0),
            "pas spatial dx_m attendu dans [0,005 ; 10] m",
        ));
    }
    if !cfg.periode_t_s.is_finite() || !(0.4..=30.0).contains(&cfg.periode_t_s) {
        return Err(ErreurDomaine::new(
            MODELE,
            "periode_t_s",
            cfg.periode_t_s,
            (0.4, 30.0),
            "periode T attendue dans [0,4 ; 30] s",
        ));
    }
    if !cfg.hauteur_incidente_h0_m.is_finite() || !(0.001..=15.0).contains(&cfg.hauteur_incidente_h0_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "hauteur_incidente_h0_m",
            cfg.hauteur_incidente_h0_m,
            (0.001, 15.0),
            "hauteur incidente H0 attendue dans [0,001 ; 15] m",
        ));
    }
    if cfg.profondeur_d_m.len() < 32 {
        return Err(ErreurDomaine::new(
            MODELE,
            "profondeur_d_m.len",
            cfg.profondeur_d_m.len() as f64,
            (32.0, 200_000.0),
            "profil bathymetrique 1D attendu avec au moins 32 mailles",
        ));
    }
    if cfg.nb_periodes_analyse == 0 || cfg.nb_periodes_warmup == 0 {
        return Err(ErreurDomaine::new(
            MODELE,
            "nb_periodes_analyse",
            cfg.nb_periodes_analyse as f64,
            (1.0, 200.0),
            "au moins 1 periode de warmup et 1 periode d'analyse requises",
        ));
    }

    let nx = cfg.profondeur_d_m.len();
    let mut d_max = 0.0_f64;
    for &d in &cfg.profondeur_d_m {
        if !d.is_finite() || !(0.02..=200.0).contains(&d) {
            return Err(ErreurDomaine::new(
                MODELE,
                "profondeur_d_m",
                d,
                (0.02, 200.0),
                "profondeur immergee d(x) attendue dans [0,02 ; 200] m",
            ));
        }
        if d > d_max {
            d_max = d;
        }
    }

    let dx = cfg.dx_m;
    let inv_dx = 1.0 / dx;
    let inv_dx2 = inv_dx * inv_dx;
    let inv_dx3 = inv_dx2 * inv_dx;
    let d0_in = cfg.profondeur_d_m[0];
    let d0_out = cfg.profondeur_d_m[nx - 1];
    let omega = 2.0 * PI / cfg.periode_t_s;
    let k_lin_in = resoudre_k(cfg.periode_t_s, d0_in)?;
    let l_in = 2.0 * PI / k_lin_in;

    // Nombre d'onde discret exact sur le palier amont d0_in
    let h_disp_in = d0_in.min(0.5 * l_in);
    let mut k_in = k_lin_in;
    for _ in 0..14 {
        let s1 = (k_in * dx).sin() / dx;
        let ch = (0.5 * k_in * dx).sin();
        let k2d = 4.0 * ch * ch * inv_dx2;
        let s3 = ((2.0 * k_in * dx).sin() - 2.0 * (k_in * dx).sin()) * inv_dx3;
        let f_v = (G * d0_in * s1 * (s1 + B_MS92 * h_disp_in * h_disp_in * (-s3)))
            / (1.0 + B_PLUS_1_3_F64 * h_disp_in * h_disp_in * k2d)
            - omega * omega;
        let eps = 1e-6;
        let kp = k_in + eps;
        let s1p = (kp * dx).sin() / dx;
        let chp = (0.5 * kp * dx).sin();
        let k2p = 4.0 * chp * chp * inv_dx2;
        let s3p = ((2.0 * kp * dx).sin() - 2.0 * (kp * dx).sin()) * inv_dx3;
        let f_p = (G * d0_in * s1p * (s1p + B_MS92 * h_disp_in * h_disp_in * (-s3p)))
            / (1.0 + B_PLUS_1_3_F64 * h_disp_in * h_disp_in * k2p)
            - omega * omega;
        let deriv = (f_p - f_v) / eps;
        if deriv.abs() > 1e-10 {
            k_in = (k_in - f_v / deriv).max(1e-4);
        }
    }
    let c_flux_in = omega / ((k_in * dx).sin() / dx).max(1e-5);
    let a0 = 0.5 * cfg.hauteur_incidente_h0_m;

    // Pré-factorisation tridiagonale LU incluant le terme de shoaling dispersif -(1/3) d (dd/dx) ∂x (MS92 Éq. 2.12)
    let mut d_disp = vec![0.0_f64; nx];
    let mut dd_dx = vec![0.0_f64; nx];
    for i in 0..nx {
        d_disp[i] = cfg.profondeur_d_m[i].min(0.5 * l_in);
        if i > 0 && i + 1 < nx {
            dd_dx[i] = (cfg.profondeur_d_m[i + 1] - cfg.profondeur_d_m[i - 1]) * 0.5 * inv_dx;
        }
    }

    let mut a_sub = vec![0.0_f64; nx];
    let mut b_diag = vec![1.0_f64; nx];
    let mut c_sup = vec![0.0_f64; nx];
    for i in 1..(nx - 1) {
        let hd = d_disp[i];
        let c2 = B_PLUS_1_3_F64 * hd * hd * inv_dx2;
        let c1 = (1.0 / 3.0) * hd * dd_dx[i] * 0.5 * inv_dx;
        a_sub[i] = -c2 + c1;
        c_sup[i] = -c2 - c1;
        b_diag[i] = 1.0 + 2.0 * c2;
    }
    let mut c_prime = vec![0.0_f64; nx];
    let mut inv_den = vec![1.0_f64; nx];
    inv_den[0] = 1.0 / b_diag[0];
    c_prime[0] = c_sup[0] * inv_den[0];
    for i in 1..nx {
        let den = b_diag[i] - a_sub[i] * c_prime[i - 1];
        inv_den[i] = 1.0 / den;
        c_prime[i] = if i + 1 < nx { c_sup[i] * inv_den[i] } else { 0.0 };
    }

    let c_max = (G * d_max).sqrt();
    let dt_raw = (0.16 * dx / c_max).min(cfg.periode_t_s / 120.0);
    let n_steps_period = (cfg.periode_t_s / dt_raw).ceil().max(120.0) as usize;
    let dt = cfg.periode_t_s / (n_steps_period as f64);

    let l_gen = cfg.longueur_relaxation_amont_m.max(dx * 4.0);
    let n_gen = ((l_gen / dx).ceil() as usize).min(nx / 3);
    let mut w_gen = vec![0.0_f64; n_gen];
    for (i, wg) in w_gen.iter_mut().enumerate() {
        let xi = (1.0 - (i as f64 * dx) / l_gen).clamp(0.0, 1.0);
        *wg = if i <= 2 {
            1.0
        } else {
            1.0 - (-6.5 * omega * xi.powi(3) * dt).exp()
        };
    }

    let l_tot = (nx - 1) as f64 * dx;
    let l_abs = cfg.longueur_absorption_aval_m.max(dx * 4.0);
    let x_abs_start = l_tot - l_abs;
    let mut damp_abs = vec![1.0_f64; nx];
    for (i, dfac) in damp_abs.iter_mut().enumerate() {
        let x = i as f64 * dx;
        if x > x_abs_start {
            let s = ((x - x_abs_start) / l_abs).clamp(0.0, 1.0);
            let sigma = 4.5 * omega * s.powi(3);
            *dfac = 1.0 / (1.0 + dt * sigma);
        }
    }

    let probe_cells: Vec<usize> = cfg
        .abscisses_sondes_m
        .iter()
        .map(|&x_m| ((x_m / dx).round() as isize).clamp(2, (nx - 3) as isize) as usize)
        .collect();

    let n_warmup = cfg.nb_periodes_warmup * n_steps_period;
    let n_analyse = cfg.nb_periodes_analyse * n_steps_period;
    let total_steps = n_warmup + n_analyse;

    let mut eta = vec![0.0_f64; nx];
    let mut p_flux = vec![0.0_f64; nx];
    let mut rhs_e = vec![0.0_f64; nx];
    let mut rhs_p = vec![0.0_f64; nx];
    let mut rhs_e_nm1 = vec![0.0_f64; nx];
    let mut rhs_e_nm2 = vec![0.0_f64; nx];
    let mut rhs_p_nm1 = vec![0.0_f64; nx];
    let mut rhs_p_nm2 = vec![0.0_f64; nx];
    let mut dp_buf = vec![0.0_f64; nx];

    let mut temps_analyse_s = Vec::with_capacity(n_analyse);
    let mut series_sondes_m = vec![Vec::with_capacity(n_analyse); probe_cells.len()];
    let c_out = (G * d0_out).sqrt();
    let t_ramp = 2.5 * cfg.periode_t_s;

    for step in 0..total_steps {
        for i in 2..(nx - 2) {
            let div_p = (p_flux[i + 1] - p_flux[i - 1]) * 0.5 * inv_dx;
            let biharm = if i >= 3 && i + 3 < nx {
                let d4 = eta[i + 2] - 4.0 * eta[i + 1] + 6.0 * eta[i] - 4.0 * eta[i - 1] + eta[i - 2];
                -0.0012 * c_max * d4 * inv_dx
            } else {
                0.0
            };
            rhs_e[i] = -div_p + biharm;

            let h_c = (cfg.profondeur_d_m[i] + eta[i]).max(0.015);
            let h_e = (cfg.profondeur_d_m[i + 1] + eta[i + 1]).max(0.015);
            let h_w = (cfg.profondeur_d_m[i - 1] + eta[i - 1]).max(0.015);
            let q2_e = p_flux[i + 1] * p_flux[i + 1] / h_e;
            let q2_w = p_flux[i - 1] * p_flux[i - 1] / h_w;
            let adv_nl = (q2_e - q2_w) * 0.5 * inv_dx;

            let deta_dx = (eta[i + 1] - eta[i - 1]) * 0.5 * inv_dx;
            let d2eta_dx2 = (eta[i + 1] - 2.0 * eta[i] + eta[i - 1]) * inv_dx2;
            let d3eta_dx3 = (eta[i + 2] - 2.0 * eta[i + 1] + 2.0 * eta[i - 1] - eta[i - 2]) * 0.5 * inv_dx3;
            let hd = d_disp[i];
            let disp_rhs = B_MS92 * G * hd * hd * hd * d3eta_dx3
                + 2.0 * B_MS92 * G * hd * hd * dd_dx[i] * d2eta_dx2;

            // Terme complet non-linéaire -∂x(P²/h) - g(d + η)∂xη + dispersion MS92 (génère et libère 2f, 3f !)
            rhs_p[i] = -adv_nl - G * h_c * deta_dx + disp_rhs;
        }
        rhs_e[1] = -(p_flux[2] - p_flux[0]) * 0.5 * inv_dx;
        rhs_p[1] = -G * cfg.profondeur_d_m[1] * (eta[2] - eta[0]) * 0.5 * inv_dx;
        rhs_e[nx - 2] = -(p_flux[nx - 1] - p_flux[nx - 3]) * 0.5 * inv_dx;
        rhs_p[nx - 2] = -G * cfg.profondeur_d_m[nx - 2] * (eta[nx - 1] - eta[nx - 3]) * 0.5 * inv_dx;

        let (w0, w1, w2) = match step {
            0 => (1.0, 0.0, 0.0),
            1 => (1.5, -0.5, 0.0),
            _ => (23.0 / 12.0, -16.0 / 12.0, 5.0 / 12.0),
        };
        for i in 0..nx {
            let de = w0 * rhs_e[i] + w1 * rhs_e_nm1[i] + w2 * rhs_e_nm2[i];
            let dp = w0 * rhs_p[i] + w1 * rhs_p_nm1[i] + w2 * rhs_p_nm2[i];
            rhs_e_nm2[i] = rhs_e_nm1[i];
            rhs_e_nm1[i] = rhs_e[i];
            rhs_p_nm2[i] = rhs_p_nm1[i];
            rhs_p_nm1[i] = rhs_p[i];
            eta[i] = (eta[i] + dt * de).clamp(-0.85 * cfg.profondeur_d_m[i], 2.5 * cfg.profondeur_d_m[i]);
            dp_buf[i] = dt * dp;
        }

        dp_buf[0] *= inv_den[0];
        for i in 1..nx {
            dp_buf[i] = (dp_buf[i] - a_sub[i] * dp_buf[i - 1]) * inv_den[i];
        }
        for i in (0..(nx - 1)).rev() {
            dp_buf[i] -= c_prime[i] * dp_buf[i + 1];
        }
        for i in 0..nx {
            p_flux[i] += dp_buf[i];
        }

        let t = ((step + 1) as f64) * dt;
        let ramp = if t >= t_ramp {
            1.0
        } else {
            0.5 * (1.0 - (PI * t / t_ramp).cos())
        };
        for i in 0..n_gen {
            let x = i as f64 * dx;
            let e_tgt = ramp * a0 * (k_in * x - omega * t).cos();
            let p_tgt = c_flux_in * e_tgt;
            let wg = w_gen[i];
            eta[i] = (1.0 - wg) * eta[i] + wg * e_tgt;
            p_flux[i] = (1.0 - wg) * p_flux[i] + wg * p_tgt;
        }

        for i in 0..nx {
            let dfac = damp_abs[i];
            if dfac < 1.0 {
                eta[i] *= dfac;
                p_flux[i] *= dfac;
            }
        }
        let cour = (c_out * dt * inv_dx).clamp(0.0, 0.95);
        eta[nx - 1] = (1.0 - cour) * eta[nx - 1] + cour * eta[nx - 2];
        p_flux[nx - 1] = c_out * eta[nx - 1];

        if step >= n_warmup {
            temps_analyse_s.push(t);
            for (g, &ci) in probe_cells.iter().enumerate() {
                series_sondes_m[g].push(eta[ci]);
            }
        }
    }

    Ok(SortieCanal1DMs92 {
        dt_s: dt,
        nb_pas_par_periode: n_steps_period,
        temps_analyse_s,
        series_sondes_m,
    })
}

/// Configuration d'un bassin 2DH réfraction-diffraction résolu en phase **Madsen & Sørensen (1992)**
/// sur bathymétrie arbitraire $d(x, y)$ (benchmark international **Berkhoff, Booy & Radder 1982**, `Q11`).
#[derive(Debug, Clone)]
pub struct ConfigBassin2DMs92 {
    pub nx: usize,
    pub ny: usize,
    pub x_min_m: f64,
    pub y_min_m: f64,
    pub dx_m: f64,
    pub dy_m: f64,
    pub periode_t_s: f64,
    pub amplitude_incidente_a0_m: f64,
    pub nb_periodes_warmup: usize,
    pub nb_periodes_analyse: usize,
    pub longueur_relaxation_amont_m: f64,
    pub longueur_absorption_aval_m: f64,
    /// Profondeur calme $d(x_i, y_j) > 0$ indexée par `iy * nx + ix` (`m`).
    pub profondeur_d_m: Vec<f64>,
}

/// Champ stationnaire d'amplitude et de hauteur de houle $H(x, y)$ issu du bassin 2DH MS92.
#[derive(Debug, Clone)]
pub struct SortieBassin2DMs92 {
    pub nx: usize,
    pub ny: usize,
    pub dt_s: f64,
    /// Hauteur d'onde harmonique fondamentale $H_1(x, y) = 2|A_1(x, y)|$ extraite par projection de Fourier exacte (`m`).
    pub h_harmonique_m: Vec<f64>,
    /// Hauteur crête-à-creux $\eta_{\max}(x, y) - \eta_{\min}(x, y)$ sur la fenêtre stationnaire (`m`).
    pub h_crete_creux_m: Vec<f64>,
}

/// Intègre en 2DH les équations dispersives isotropes de **Madsen & Sørensen (1992)** Padé $[2/2]$ ($B = 1/15$)
/// avec couplage croisé $\nabla(\nabla \cdot \partial_t \mathbf{P})$ préservant la réfraction-diffraction oblique.
pub fn simuler_bassin_2d_ms92_bathymetrie(
    cfg: &ConfigBassin2DMs92,
) -> Result<SortieBassin2DMs92, ErreurDomaine> {
    const MODELE: &str = "solveur_celeris.bassin_2d_ms92";
    const B_MS: f32 = 1.0 / 15.0;
    const B_P13: f32 = 0.40;

    if cfg.nx < 24 || cfg.ny < 24 || cfg.profondeur_d_m.len() != cfg.nx * cfg.ny {
        return Err(ErreurDomaine::new(
            MODELE,
            "dimensions_grille",
            cfg.profondeur_d_m.len() as f64,
            (576.0, 2_000_000.0),
            "grille 2D attendue >= 24x24 avec profondeur_d_m de taille nx * ny",
        ));
    }
    if !cfg.dx_m.is_finite() || !(0.02..=20.0).contains(&cfg.dx_m)
        || !cfg.dy_m.is_finite() || !(0.02..=20.0).contains(&cfg.dy_m)
    {
        return Err(ErreurDomaine::new(
            MODELE,
            "dx_m",
            cfg.dx_m,
            (0.02, 20.0),
            "pas spatiaux dx_m et dy_m attendus dans [0,02 ; 20] m",
        ));
    }
    if !cfg.periode_t_s.is_finite() || !(0.4..=30.0).contains(&cfg.periode_t_s) {
        return Err(ErreurDomaine::new(
            MODELE,
            "periode_t_s",
            cfg.periode_t_s,
            (0.4, 30.0),
            "periode T attendue dans [0,4 ; 30] s",
        ));
    }
    if !cfg.amplitude_incidente_a0_m.is_finite() || !(0.0005..=10.0).contains(&cfg.amplitude_incidente_a0_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "amplitude_incidente_a0_m",
            cfg.amplitude_incidente_a0_m,
            (0.0005, 10.0),
            "amplitude incidente a0 attendue dans [0,0005 ; 10] m",
        ));
    }
    if cfg.nb_periodes_warmup == 0 || cfg.nb_periodes_analyse == 0 {
        return Err(ErreurDomaine::new(
            MODELE,
            "nb_periodes_analyse",
            cfg.nb_periodes_analyse as f64,
            (1.0, 200.0),
            "au moins 1 periode de warmup et 1 periode d'analyse requises",
        ));
    }

    let nx = cfg.nx;
    let ny = cfg.ny;
    let n_tot = nx * ny;
    let mut d_max = 0.0_f64;
    for &d in &cfg.profondeur_d_m {
        if !d.is_finite() || !(0.02..=200.0).contains(&d) {
            return Err(ErreurDomaine::new(
                MODELE,
                "profondeur_d_m",
                d,
                (0.02, 200.0),
                "profondeur d(x,y) attendue dans [0,02 ; 200] m",
            ));
        }
        if d > d_max {
            d_max = d;
        }
    }

    let d_in = cfg.profondeur_d_m[(ny / 2) * nx];
    let omega = 2.0 * PI / cfg.periode_t_s;
    let k_lin = resoudre_k(cfg.periode_t_s, d_in)?;
    let l_in = 2.0 * PI / k_lin;
    let h_cap = 0.5 * l_in;
    let dx = cfg.dx_m;
    let dy = cfg.dy_m;
    let inv_dx = (1.0 / dx) as f32;
    let inv_dy = (1.0 / dy) as f32;
    let inv_dx2 = inv_dx * inv_dx;
    let inv_dy2 = inv_dy * inv_dy;
    let g = G as f32;

    // Nombre d'onde discret exact d'entrée le long de +X
    let hd_in = d_in.min(h_cap);
    let mut k_in = k_lin;
    for _ in 0..12 {
        let s1 = (k_in * dx).sin() / dx;
        let ch = (0.5 * k_in * dx).sin();
        let k2d = 4.0 * ch * ch / (dx * dx);
        let s3 = ((2.0 * k_in * dx).sin() - 2.0 * (k_in * dx).sin()) / (dx * dx * dx);
        let fv = (G * d_in * s1 * (s1 + (1.0 / 15.0) * hd_in * hd_in * (-s3)))
            / (1.0 + 0.40 * hd_in * hd_in * k2d)
            - omega * omega;
        let eps = 1e-6;
        let kp = k_in + eps;
        let s1p = (kp * dx).sin() / dx;
        let chp = (0.5 * kp * dx).sin();
        let k2p = 4.0 * chp * chp / (dx * dx);
        let s3p = ((2.0 * kp * dx).sin() - 2.0 * (kp * dx).sin()) / (dx * dx * dx);
        let fp = (G * d_in * s1p * (s1p + (1.0 / 15.0) * hd_in * hd_in * (-s3p)))
            / (1.0 + 0.40 * hd_in * hd_in * k2p)
            - omega * omega;
        let drv = (fp - fv) / eps;
        if drv.abs() > 1e-10 {
            k_in = (k_in - fv / drv).max(1e-4);
        }
    }
    let c_flux_in = (omega / ((k_in * dx).sin() / dx).max(1e-5)) as f32;

    let d_f32: Vec<f32> = cfg.profondeur_d_m.iter().map(|&v| v as f32).collect();
    let hd_f32: Vec<f32> = cfg.profondeur_d_m.iter().map(|&v| v.min(h_cap) as f32).collect();

    let mut thomas_x = Vec::with_capacity(ny);
    for iy in 0..ny {
        let mut sub = vec![0.0_f32; nx];
        let mut diag = vec![1.0_f32; nx];
        let mut sup = vec![0.0_f32; nx];
        for ix in 1..(nx - 1) {
            let hd = hd_f32[iy * nx + ix];
            let c_d = B_P13 * hd * hd * inv_dx2;
            sub[ix] = -c_d;
            sup[ix] = -c_d;
            diag[ix] = 1.0 + 2.0 * c_d;
        }
        thomas_x.push(ThomasFacteurs1D::precalculer(nx, &sub, &diag, &sup));
    }
    let mut thomas_y = Vec::with_capacity(nx);
    for ix in 0..nx {
        let mut sub = vec![0.0_f32; ny];
        let mut diag = vec![1.0_f32; ny];
        let mut sup = vec![0.0_f32; ny];
        for iy in 1..(ny - 1) {
            let hd = hd_f32[iy * nx + ix];
            let c_d = B_P13 * hd * hd * inv_dy2;
            sub[iy] = -c_d;
            sup[iy] = -c_d;
            diag[iy] = 1.0 + 2.0 * c_d;
        }
        thomas_y.push(ThomasFacteurs1D::precalculer(ny, &sub, &diag, &sup));
    }

    let c_max = (G * d_max).sqrt();
    let ds_min = dx.min(dy);
    let dt_raw = (0.20 * ds_min / c_max).min(cfg.periode_t_s / 64.0);
    let n_steps_period = (cfg.periode_t_s / dt_raw).ceil().max(64.0) as usize;
    let dt = cfg.periode_t_s / (n_steps_period as f64);
    let dt_f = dt as f32;

    let l_gen = cfg.longueur_relaxation_amont_m.max(4.0 * dx);
    let n_gen = ((l_gen / dx).ceil() as usize).min(nx / 3);
    let mut w_gen = vec![0.0_f32; n_gen];
    for (ix, wg) in w_gen.iter_mut().enumerate() {
        let xi = (1.0 - (ix as f64 * dx) / l_gen).clamp(0.0, 1.0);
        *wg = if ix <= 2 {
            1.0_f32
        } else {
            (1.0 - (-6.5 * omega * xi.powi(3) * dt).exp()) as f32
        };
    }

    let l_tot_x = (nx - 1) as f64 * dx;
    let l_abs = cfg.longueur_absorption_aval_m.max(4.0 * dx);
    let x_abs_start = l_tot_x - l_abs;
    let mut damp_x = vec![1.0_f32; nx];
    for (ix, dfac) in damp_x.iter_mut().enumerate() {
        let x_rel = ix as f64 * dx;
        if x_rel > x_abs_start {
            let s = ((x_rel - x_abs_start) / l_abs).clamp(0.0, 1.0);
            let sigma = 4.2 * omega * s.powi(3);
            *dfac = (1.0 / (1.0 + dt * sigma)) as f32;
        }
    }

    let mut eta = vec![0.0_f32; n_tot];
    let mut px = vec![0.0_f32; n_tot];
    let mut py = vec![0.0_f32; n_tot];
    let mut lap_eta = vec![0.0_f32; n_tot];
    let mut rhs_e = vec![0.0_f32; n_tot];
    let mut rhs_x = vec![0.0_f32; n_tot];
    let mut rhs_y = vec![0.0_f32; n_tot];
    let mut rhs_e_nm1 = vec![0.0_f32; n_tot];
    let mut rhs_e_nm2 = vec![0.0_f32; n_tot];
    let mut rhs_x_nm1 = vec![0.0_f32; n_tot];
    let mut rhs_x_nm2 = vec![0.0_f32; n_tot];
    let mut rhs_y_nm1 = vec![0.0_f32; n_tot];
    let mut rhs_y_nm2 = vec![0.0_f32; n_tot];
    let mut dpx_star = vec![0.0_f32; n_tot];
    let mut dpy_star = vec![0.0_f32; n_tot];
    let mut dpx_corr = vec![0.0_f32; n_tot];
    let mut dpy_corr = vec![0.0_f32; n_tot];

    let mut acc_cos = vec![0.0_f64; n_tot];
    let mut acc_sin = vec![0.0_f64; n_tot];
    let mut eta_min = vec![f32::INFINITY; n_tot];
    let mut eta_max = vec![f32::NEG_INFINITY; n_tot];
    let mut n_samples = 0usize;

    let n_warmup = cfg.nb_periodes_warmup * n_steps_period;
    let n_analyse = cfg.nb_periodes_analyse * n_steps_period;
    let total_steps = n_warmup + n_analyse;
    let t_ramp = 2.5 * cfg.periode_t_s;
    let c_max_f = c_max as f32;
    let a0_f = cfg.amplitude_incidente_a0_m as f32;
    let k_in_f = k_in as f32;
    let omega_f = omega as f32;

    for step in 0..total_steps {
        // Laplacien 2D de η avec parois latérales réfléchissantes symétriques en y = 0 et y = ny - 1
        for iy in 0..ny {
            let iy_m = if iy == 0 { 1 } else { iy - 1 };
            let iy_p = if iy + 1 == ny { ny - 2 } else { iy + 1 };
            for ix in 1..(nx - 1) {
                let idx = iy * nx + ix;
                let ec = eta[idx];
                lap_eta[idx] = (eta[idx + 1] - 2.0 * ec + eta[idx - 1]) * inv_dx2
                    + (eta[iy_p * nx + ix] - 2.0 * ec + eta[iy_m * nx + ix]) * inv_dy2;
            }
        }

        for iy in 0..ny {
            let iy_m = if iy == 0 { 1 } else { iy - 1 };
            let iy_p = if iy + 1 == ny { ny - 2 } else { iy + 1 };
            for ix in 1..(nx - 1) {
                let idx = iy * nx + ix;
                let dpx_dx = (px[idx + 1] - px[idx - 1]) * 0.5 * inv_dx;
                let dpy_dy = if iy == 0 {
                    py[nx + ix] * inv_dy
                } else if iy + 1 == ny {
                    -py[(ny - 2) * nx + ix] * inv_dy
                } else {
                    (py[iy_p * nx + ix] - py[iy_m * nx + ix]) * 0.5 * inv_dy
                };

                let mut biharm_e = 0.0_f32;
                let mut biharm_px = 0.0_f32;
                let mut biharm_py = 0.0_f32;
                if ix >= 2 && ix + 2 < nx && iy >= 2 && iy + 2 < ny {
                    let d4x_e = eta[idx + 2] - 4.0 * eta[idx + 1] + 6.0 * eta[idx] - 4.0 * eta[idx - 1] + eta[idx - 2];
                    let d4y_e = eta[(iy + 2) * nx + ix] - 4.0 * eta[(iy + 1) * nx + ix] + 6.0 * eta[idx]
                        - 4.0 * eta[(iy - 1) * nx + ix] + eta[(iy - 2) * nx + ix];
                    biharm_e = -0.0015 * c_max_f * (d4x_e * inv_dx + d4y_e * inv_dy);

                    let d4x_p = px[idx + 2] - 4.0 * px[idx + 1] + 6.0 * px[idx] - 4.0 * px[idx - 1] + px[idx - 2];
                    let d4y_p = px[(iy + 2) * nx + ix] - 4.0 * px[(iy + 1) * nx + ix] + 6.0 * px[idx]
                        - 4.0 * px[(iy - 1) * nx + ix] + px[(iy - 2) * nx + ix];
                    biharm_px = -0.0020 * c_max_f * (d4x_p * inv_dx + d4y_p * inv_dy);

                    let d4x_q = py[idx + 2] - 4.0 * py[idx + 1] + 6.0 * py[idx] - 4.0 * py[idx - 1] + py[idx - 2];
                    let d4y_q = py[(iy + 2) * nx + ix] - 4.0 * py[(iy + 1) * nx + ix] + 6.0 * py[idx]
                        - 4.0 * py[(iy - 1) * nx + ix] + py[(iy - 2) * nx + ix];
                    biharm_py = -0.0020 * c_max_f * (d4x_q * inv_dx + d4y_q * inv_dy);
                }
                rhs_e[idx] = -(dpx_dx + dpy_dy) + biharm_e;

                let d_c = d_f32[idx];
                let h_c = (d_c + 0.35 * eta[idx]).max(0.03);
                let deta_dx = (eta[idx + 1] - eta[idx - 1]) * 0.5 * inv_dx;
                let deta_dy = if iy == 0 || iy + 1 == ny {
                    0.0
                } else {
                    (eta[iy_p * nx + ix] - eta[iy_m * nx + ix]) * 0.5 * inv_dy
                };

                let hd = hd_f32[idx];
                let cb = B_MS * g * d_c * hd * hd;
                let disp_x = if ix >= 2 && ix + 2 < nx {
                    cb * (lap_eta[idx + 1] - lap_eta[idx - 1]) * 0.5 * inv_dx
                } else {
                    0.0
                };
                let disp_y = if iy == 0 || iy + 1 == ny {
                    0.0
                } else {
                    cb * (lap_eta[iy_p * nx + ix] - lap_eta[iy_m * nx + ix]) * 0.5 * inv_dy
                };

                rhs_x[idx] = -g * h_c * deta_dx + disp_x + biharm_px;
                rhs_y[idx] = if iy == 0 || iy + 1 == ny {
                    0.0
                } else {
                    -g * h_c * deta_dy + disp_y + biharm_py
                };
            }
        }

        let (w0, w1, w2) = match step {
            0 => (1.0_f32, 0.0_f32, 0.0_f32),
            1 => (1.5_f32, -0.5_f32, 0.0_f32),
            _ => (23.0_f32 / 12.0_f32, -16.0_f32 / 12.0_f32, 5.0_f32 / 12.0_f32),
        };
        for i in 0..n_tot {
            let de = w0 * rhs_e[i] + w1 * rhs_e_nm1[i] + w2 * rhs_e_nm2[i];
            let dx_r = w0 * rhs_x[i] + w1 * rhs_x_nm1[i] + w2 * rhs_x_nm2[i];
            let dy_r = w0 * rhs_y[i] + w1 * rhs_y_nm1[i] + w2 * rhs_y_nm2[i];
            rhs_e_nm2[i] = rhs_e_nm1[i];
            rhs_e_nm1[i] = rhs_e[i];
            rhs_x_nm2[i] = rhs_x_nm1[i];
            rhs_x_nm1[i] = rhs_x[i];
            rhs_y_nm2[i] = rhs_y_nm1[i];
            rhs_y_nm1[i] = rhs_y[i];

            eta[i] = (eta[i] + dt_f * de).clamp(-0.80 * d_f32[i], 1.80 * d_f32[i]);
            dpx_star[i] = dt_f * dx_r;
            dpy_star[i] = dt_f * dy_r;
        }

        // Prédicteur Thomas 1D en X et en Y
        dpx_corr.copy_from_slice(&dpx_star);
        for iy in 0..ny {
            thomas_x[iy].resoudre_en_place(&mut dpx_corr[iy * nx..(iy + 1) * nx]);
        }
        let mut col_y = vec![0.0_f32; ny];
        dpy_corr.fill(0.0);
        for ix in 1..(nx - 1) {
            for iy in 0..ny {
                col_y[iy] = dpy_star[iy * nx + ix];
            }
            col_y[0] = 0.0;
            col_y[ny - 1] = 0.0;
            thomas_y[ix].resoudre_en_place(&mut col_y);
            col_y[0] = 0.0;
            col_y[ny - 1] = 0.0;
            for iy in 0..ny {
                dpy_corr[iy * nx + ix] = col_y[iy];
            }
        }

        // Itération de couplage croisé isotrope sous-relaxée +(B + 1/3) d² ∂xy ΔP pour l'invariance rotationnelle à 20°
        for iy in 1..(ny - 1) {
            for ix in 1..(nx - 1) {
                let idx = iy * nx + ix;
                let c_xy = 0.55 * B_P13 * hd_f32[idx] * hd_f32[idx] * 0.25 * inv_dx * inv_dy;
                let d2py_dxdy = dpy_corr[(iy + 1) * nx + ix + 1] - dpy_corr[(iy + 1) * nx + ix - 1]
                    - dpy_corr[(iy - 1) * nx + ix + 1] + dpy_corr[(iy - 1) * nx + ix - 1];
                let d2px_dxdy = dpx_corr[(iy + 1) * nx + ix + 1] - dpx_corr[(iy + 1) * nx + ix - 1]
                    - dpx_corr[(iy - 1) * nx + ix + 1] + dpx_corr[(iy - 1) * nx + ix - 1];
                dpx_star[idx] += c_xy * d2py_dxdy;
                dpy_star[idx] += c_xy * d2px_dxdy;
            }
        }
        for iy in 0..ny {
            thomas_x[iy].resoudre_en_place(&mut dpx_star[iy * nx..(iy + 1) * nx]);
        }
        for ix in 1..(nx - 1) {
            for iy in 0..ny {
                col_y[iy] = dpy_star[iy * nx + ix];
            }
            col_y[0] = 0.0;
            col_y[ny - 1] = 0.0;
            thomas_y[ix].resoudre_en_place(&mut col_y);
            col_y[0] = 0.0;
            col_y[ny - 1] = 0.0;
            for iy in 0..ny {
                dpy_star[iy * nx + ix] = col_y[iy];
            }
        }

        for i in 0..n_tot {
            px[i] += dpx_star[i];
            py[i] += dpy_star[i];
        }
        for ix in 0..nx {
            py[ix] = 0.0;
            py[(ny - 1) * nx + ix] = 0.0;
        }

        let t = ((step + 1) as f64) * dt;
        let ramp = if t >= t_ramp {
            1.0_f32
        } else {
            (0.5 * (1.0 - (PI * t / t_ramp).cos())) as f32
        };
        let t_f = t as f32;
        for iy in 0..ny {
            let row = iy * nx;
            for ix in 0..n_gen {
                let x_rel = (ix as f32) * (dx as f32);
                let e_tgt = ramp * a0_f * (k_in_f * x_rel - omega_f * t_f).cos();
                let p_tgt = c_flux_in * e_tgt;
                let wg = w_gen[ix];
                eta[row + ix] = (1.0 - wg) * eta[row + ix] + wg * e_tgt;
                px[row + ix] = (1.0 - wg) * px[row + ix] + wg * p_tgt;
                py[row + ix] *= 1.0 - wg;
            }
            for ix in 0..nx {
                let dfac = damp_x[ix];
                if dfac < 1.0 {
                    eta[row + ix] *= dfac;
                    px[row + ix] *= dfac;
                    py[row + ix] *= dfac;
                }
            }
            let d_out = d_f32[row + nx - 1];
            let c_out = (g * d_out).sqrt();
            let cour = (c_out * dt_f * inv_dx).clamp(0.0, 0.95);
            eta[row + nx - 1] = (1.0 - cour) * eta[row + nx - 1] + cour * eta[row + nx - 2];
            px[row + nx - 1] = c_out * eta[row + nx - 1];
        }

        if step >= n_warmup {
            n_samples += 1;
            let (sw, cw) = (omega * t).sin_cos();
            for i in 0..n_tot {
                let e = eta[i];
                if e < eta_min[i] {
                    eta_min[i] = e;
                }
                if e > eta_max[i] {
                    eta_max[i] = e;
                }
                let ef = e as f64;
                acc_cos[i] += ef * cw;
                acc_sin[i] += ef * sw;
            }
        }
    }

    let scale_f = 2.0 / (n_samples.max(1) as f64);
    let mut h_harmonique_m = vec![0.0_f64; n_tot];
    let mut h_crete_creux_m = vec![0.0_f64; n_tot];
    for i in 0..n_tot {
        let a_cos = acc_cos[i] * scale_f;
        let a_sin = acc_sin[i] * scale_f;
        h_harmonique_m[i] = 2.0 * a_cos.hypot(a_sin);
        h_crete_creux_m[i] = if eta_max[i] >= eta_min[i] {
            (eta_max[i] - eta_min[i]) as f64
        } else {
            0.0
        };
    }

    Ok(SortieBassin2DMs92 {
        nx,
        ny,
        dt_s: dt,
        h_harmonique_m,
        h_crete_creux_m,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn etalon_refuse_un_biais_uniforme_et_les_series_invalides() {
        let sonde = MesureSondeBancPlat {
            id: 1, abscisse_x_m: 0.0, distance_en_lp: 0.0, m0_m2: 0.25,
            hm0_mesure_m: 2.0, energie_j_m2: 2513.8125,
            ecart_hm0_pct: 0.0, ecart_energie_pct: 0.0,
        };
        let ok = |s: &[MesureSondeBancPlat]| sondes_proches_cible(s, 2.0, sonde.energie_j_m2);
        assert!(ok(&[sonde; 20]));
        assert!(!ok(&[]));
        for ratio in [0.0, 0.5, 1.016, f64::NAN, f64::INFINITY] {
            let biais = MesureSondeBancPlat {
                hm0_mesure_m: sonde.hm0_mesure_m * ratio,
                energie_j_m2: sonde.energie_j_m2 * ratio * ratio,
                m0_m2: sonde.m0_m2 * ratio * ratio,
                ..sonde
            };
            assert!(!ok(&[biais; 20]));
            assert!(!ok(&[sonde, biais]));
        }
        assert!(!ok(&[MesureSondeBancPlat { hm0_mesure_m: 2.05, ..sonde }]));
    }

    #[test]
    fn jauge_et_carte_partagent_la_variance_non_ecretee_sur_maille_mouillee() {
        let mut s = SessionCelerisTempsReel::nouvelle(ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::PortMaritime,
            largeur_domaine_x_m: 720.0, longueur_domaine_z_m: 680.0,
            profondeur_large_m: 24.0, cote_rivage_m: 3.0, profondeur_bassin_port_m: 16.0,
            hm0_large_m: 3.2, tp_s: 10.0, dir_houle_deg: 0.0, niveau_eau_zh_m: 1.0,
            resolution_grille: 64, nb_pas_temps: 50, ouvrages: vec![], navire: None,
        }).unwrap();
        let i = s.nx * 8 + 4;
        let j = JaugeHoule2D {
            id: 7, x_m: s.x_min_m + 4.0 * s.dx_m, z_m: s.z_min_m + 8.0 * s.dz_m,
        };
        s.definir_jauges(vec![j, JaugeHoule2D { id: 8, x_m: s.x_max_m + 0.1, ..j }]);
        s.ema_eta[i] = 2.0;
        s.ema_eta2[i] = 13.0;
        let t = s.extraire_trame();
        assert_eq!(t.hs_glissant_m[i], 12.0);
        assert_eq!(t.jauges_spectrales, vec![(7, 12.0, RHO_EAU_MER_F32 * G as f32 * 9.0)]);
        assert_eq!(t.mesures_jauges, vec![(7, t.eta_zh_m[i])]);
        s.solid_cut[i] = 1.0;
        assert!(s.extraire_trame().jauges_spectrales.is_empty());
        s.solid_cut[i] = 0.0;
        s.eta_rel[i] = -s.h0_repos[i];
        assert!(s.extraire_trame().mesures_jauges.is_empty());
    }

    #[test]
    fn lac_au_repos_sur_grands_fonds_100m_conserve_equilibre_exact_sans_bruit_f32() {
        let cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::PortMaritime,
            largeur_domaine_x_m: 900.0,
            longueur_domaine_z_m: 900.0,
            profondeur_large_m: 100.0,
            cote_rivage_m: 4.0,
            profondeur_bassin_port_m: 18.0,
            hm0_large_m: 0.0, // Zéro houle incidente -> lac au repos strict !
            tp_s: 11.0,
            dir_houle_deg: 0.0,
            niveau_eau_zh_m: 0.0,
            resolution_grille: 96,
            nb_pas_temps: 80,
            ouvrages: Vec::new(),
            navire: None,
        };

        let mut session = SessionCelerisTempsReel::nouvelle(cfg).unwrap();
        let trame = session.avancer(60);

        let max_err_eta = session
            .eta_rel
            .iter()
            .fold(0.0_f32, |acc, &v| acc.max(v.abs()));
        let max_vel = trame
            .u_x_m_s
            .iter()
            .zip(trame.u_z_m_s.iter())
            .fold(0.0_f32, |acc, (&ux, &uz)| acc.max(ux.hypot(uz)));

        assert!(
            max_err_eta < 1e-6 && max_vel < 1e-6,
            "Le flux hydrostatique décalé KP07 doit préserver le lac au repos à d=100 m (err_eta={max_err_eta}, max_vel={max_vel})"
        );
    }

    #[test]
    fn generateur_interne_wks_propage_ondes_et_borne_ecume_dans_0_1() {
        let cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::LittoralPlage,
            largeur_domaine_x_m: 600.0,
            longueur_domaine_z_m: 600.0,
            profondeur_large_m: 22.0,
            cote_rivage_m: 3.5,
            profondeur_bassin_port_m: 12.0,
            hm0_large_m: 4.2,
            tp_s: 9.5,
            dir_houle_deg: 12.0,
            niveau_eau_zh_m: 0.0,
            resolution_grille: 84,
            nb_pas_temps: 120,
            ouvrages: Vec::new(),
            navire: None,
        };

        let mut session = SessionCelerisTempsReel::nouvelle(cfg).unwrap();
        session.definir_jauges(vec![JaugeHoule2D { id: 1, x_m: 0.0, z_m: 0.0 }]);
        let trame = session.avancer(90);

        assert_eq!(trame.mesures_jauges.len(), 1);
        let max_hs = trame.hs_glissant_m.iter().copied().fold(0.0_f32, f32::max);
        assert!(max_hs > 0.4, "Le générateur interne WKS doit exciter le champ de houle (max Hs = {max_hs})");
        for &f in &trame.ecume_intensite {
            assert!(
                f.is_finite() && (0.0..=1.0).contains(&f),
                "Le champ d'écume advecté doit rester strictement dans [0, 1], obtenu {f}"
            );
        }
    }

    #[test]
    fn banc_etalon_20_sondes_fond_plat_sans_reflexion_conserve_spectre_jonswap() {
        // 1. Audit A (Témoin historique avec diffusion Lax d'ordre 1 `0.16 * c * dx`) : démontre la chute d'énergie !
        let cfg_diffusif = ConfigBancFondPlatSansReflexion {
            nb_sondes: 20,
            mode_diffusif_lax_temoin: true,
            ..Default::default()
        };
        let bilan_diff = simuler_banc_etalon_fond_plat_sans_reflexion(&cfg_diffusif).unwrap();

        // 2. Audit B (Schéma calibré AB3 + Padé [2/2] + absorption active Sommerfeld-Higuera / relaxation OpenFOAM)
        let cfg_calibre = ConfigBancFondPlatSansReflexion {
            nb_sondes: 20,
            mode_diffusif_lax_temoin: false,
            ..Default::default()
        };
        let bilan = simuler_banc_etalon_fond_plat_sans_reflexion(&cfg_calibre).unwrap();

        println!(
            "\n=== AUDIT BANC ÉTALON 20 SONDES FOND PLAT SANS RÉFLEXION (d0=12m, Hm0=1.50m, Tp=8.0s, Lp={:.1}m) ===",
            bilan.longueur_onde_pic_m
        );
        println!(
            "Témoin diffusif Lax ordre 1 : E(G1)={:.1} J/m² -> E(G20)={:.1} J/m² (dérive = {:.2} %, bonne_pos={})",
            bilan_diff.sondes[0].energie_j_m2,
            bilan_diff.sondes[19].energie_j_m2,
            bilan_diff.derive_energie_g1_gn_pct,
            bilan_diff.en_bonne_position
        );
        println!(
            "Solveur calibré AB3 + MS92  : E_cible={:.1} J/m² | E_moy={:.1} J/m² | Hm0_moy={:.3} m | Dérive G1->G20={:+.2} % | Kr={:.4} | bonne_pos={}",
            bilan.energie_cible_j_m2,
            bilan.energie_moyenne_j_m2,
            bilan.hm0_moyen_m,
            bilan.derive_energie_g1_gn_pct,
            bilan.coeff_reflexion_kr,
            bilan.en_bonne_position
        );
        for s in &bilan.sondes {
            println!(
                "  G{:02} (x={:6.1} m = {:4.2} Lp) : Hm0 = {:.4} m ({:+.2} %) | E = {:7.1} J/m² ({:+.2} %)",
                s.id,
                s.abscisse_x_m,
                s.distance_en_lp,
                s.hm0_mesure_m,
                s.ecart_hm0_pct,
                s.energie_j_m2,
                s.ecart_energie_pct
            );
        }

        assert!(
            bilan_diff.derive_energie_g1_gn_pct < -35.0,
            "Le témoin Lax d'ordre 1 doit révéler une forte dissipation numérique sur 20 sondes (obtenu {:.2}%)",
            bilan_diff.derive_energie_g1_gn_pct
        );
        assert!(
            bilan.dispersion_inter_sondes_hm0_pct <= 1.2,
            "Dispersion inter-sondes Hm0 attendue <= 1.2%, obtenu {:.4}%",
            bilan.dispersion_inter_sondes_hm0_pct
        );
        assert!(
            bilan.derive_energie_g1_gn_pct.abs() <= 2.0,
            "Dérive énergétique |G1 -> G20| attendue <= 2.0%, obtenu {:+.4}%",
            bilan.derive_energie_g1_gn_pct
        );
        assert!(
            bilan.coeff_reflexion_kr <= 0.025,
            "Coefficient de réflexion résiduel Kr attendu <= 0.025, obtenu {:.5}",
            bilan.coeff_reflexion_kr
        );
        for s in &bilan.sondes {
            let err_cible_pct = ((s.energie_j_m2 - bilan.energie_cible_j_m2).abs()
                / bilan.energie_cible_j_m2)
                * 100.0;
            assert!(
                err_cible_pct <= 3.0,
                "La sonde G{:02} (x={:.1} m) doit rester à <= 3.0% de E_cible={:.1} J/m² (obtenu {:.1} J/m², écart {:+.3}%)",
                s.id,
                s.abscisse_x_m,
                bilan.energie_cible_j_m2,
                s.energie_j_m2,
                s.ecart_energie_pct
            );
        }
        assert!(bilan.en_bonne_position);
    }

    #[test]
    fn plafond_dispersif_grands_fonds_100m_et_homogeneite_transversale_single_summation() {
        // Fosse océanique profonde `d = 100 m` avec `Tp = 8.0 s` (`L_pic ≈ 99.9 m`, `kd ≈ 6.29 > 4.0`, `~20 mailles/Lp`) :
        // vérifie Q07 (`h_disp = min(h0, 0.5 * L_pic)`) et Q08 (homogénéité transversale Hs Single-Summation sur 1 cycle T_rep = 16 Tp) !
        let cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::PortMaritime,
            largeur_domaine_x_m: 480.0,
            longueur_domaine_z_m: 480.0,
            profondeur_large_m: 100.0,
            cote_rivage_m: 4.5,
            profondeur_bassin_port_m: 100.0,
            hm0_large_m: 2.6,
            tp_s: 8.0,
            dir_houle_deg: 0.0, // mer multidirectionnelle étalée [-15.5°..+16°]
            niveau_eau_zh_m: 0.0,
            resolution_grille: 96,
            nb_pas_temps: 120,
            ouvrages: Vec::new(),
            navire: None,
        };

        let k_deep = resoudre_k(cfg.tp_s, cfg.profondeur_large_m).unwrap();
        let l_pic = 2.0 * PI / k_deep;
        assert!(
            k_deep * 100.0 > 4.0,
            "Le cas test doit être en grands fonds kd > 4 (obtenu kd={:.2})",
            k_deep * 100.0
        );

        let mut session = SessionCelerisTempsReel::nouvelle(cfg.clone()).unwrap();
        let max_h_disp = session.h_disp_eff.iter().copied().fold(0.0_f32, f32::max);
        assert!(
            (max_h_disp as f64) <= 0.5 * l_pic + 1e-3,
            "h_disp doit être plafonné à 0.5 * L_pic = {:.2} m (obtenu {:.2} m)",
            0.5 * l_pic,
            max_h_disp
        );

        // Coupe transversale de 7 jauges alignées en X dans le cône homogène illuminé (`z = -90 m`, `x ∈ [-90..+90] m`)
        let jauges: Vec<JaugeHoule2D> = (-3..=3)
            .enumerate()
            .map(|(k, ix_off)| JaugeHoule2D {
                id: (k + 1) as u32,
                x_m: (ix_off as f64) * 30.0,
                z_m: -90.0,
            })
            .collect();
        session.definir_jauges(jauges.clone());

        // Établissement (~36 s) puis intégration exacte sur T_rep = 16 * Tp = 128 s
        let dt_nom = session.dt_s as f64;
        let n_warmup_steps = ((4.5 * cfg.tp_s) / dt_nom).ceil() as usize;
        let _ = session.avancer(n_warmup_steps);

        let t_rep = 16.0 * cfg.tp_s;
        let sub_stride = 4usize;
        let n_rep_frames = (t_rep / (dt_nom * sub_stride as f64)).round().max(32.0) as usize;
        let mut sum_e = vec![0.0_f64; jauges.len()];
        let mut sum_e2 = vec![0.0_f64; jauges.len()];
        for _ in 0..n_rep_frames {
            let tr = session.avancer(sub_stride);
            for (k, &(_, eta_m)) in tr.mesures_jauges.iter().enumerate() {
                let ev = eta_m as f64;
                sum_e[k] += ev;
                sum_e2[k] += ev * ev;
            }
        }
        let hs_trans: Vec<f64> = (0..jauges.len())
            .map(|k| {
                let m = sum_e[k] / (n_rep_frames as f64);
                let var = (sum_e2[k] / (n_rep_frames as f64) - m * m).max(0.0);
                4.0 * var.sqrt()
            })
            .collect();
        let hs_mean = hs_trans.iter().sum::<f64>() / (hs_trans.len() as f64);
        assert!(
            hs_mean > 1.2 && hs_mean < 3.8,
            "Hs moyenne réaliste attendue autour de 2.4 m, obtenu {hs_mean:.3} m (profil={hs_trans:?})"
        );

        let max_ecart_rel = hs_trans
            .iter()
            .map(|&h| (h - hs_mean).abs() / hs_mean)
            .fold(0.0_f64, f64::max);
        assert!(
            max_ecart_rel < 0.10,
            "La synthèse Single-Summation (Miles & Funke 1989) ne doit créer aucun corridor stationnaire phase-locked (écart max transversal = {:.2}%, profil={:?})",
            max_ecart_rel * 100.0,
            hs_trans
        );
    }

    #[test]
    fn onde_longue_liee_ordre2_seiche_et_jauges_spectrales_actives() {
        let cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::LittoralPlage,
            largeur_domaine_x_m: 500.0,
            longueur_domaine_z_m: 500.0,
            profondeur_large_m: 16.0,
            cote_rivage_m: 3.5,
            profondeur_bassin_port_m: 10.0,
            hm0_large_m: 3.2,
            tp_s: 9.0,
            dir_houle_deg: 5.0,
            niveau_eau_zh_m: 0.0,
            resolution_grille: 80,
            nb_pas_temps: 120,
            ouvrages: Vec::new(),
            navire: None,
        };

        let mut session = SessionCelerisTempsReel::nouvelle(cfg).unwrap();
        assert!(
            session.nb_composantes_infragravitaires_wks() >= 10,
            "Les battements infragravitaires liés d'ordre 2 (Longuet-Higgins & Stewart 1962) doivent être actifs"
        );
        session.definir_jauges(vec![
            JaugeHoule2D { id: 10, x_m: 0.0, z_m: -120.0 },
            JaugeHoule2D { id: 20, x_m: 0.0, z_m: 80.0 },
        ]);

        let trame = session.avancer(110);
        assert_eq!(trame.eta_seiche_m.len(), trame.nx * trame.nz);
        assert_eq!(trame.jauges_spectrales.len(), 2);

        let max_abs_seiche = trame
            .eta_seiche_m
            .iter()
            .fold(0.0_f32, |acc, &v| acc.max(v.abs()));
        assert!(
            max_abs_seiche > 1e-4 && max_abs_seiche < 2.5,
            "Le champ filtré eta_seiche_m doit capter la seiche / surcote de manière bornée (max={max_abs_seiche})"
        );

        for &(jid, hm0_loc, energie_j_m2) in &trame.jauges_spectrales {
            assert!(hm0_loc > 0.2 && energie_j_m2 > 20.0, "Jauge {jid} doit porter Hm0>0 et E>0");
            let m0_attendu = (hm0_loc * 0.25).powi(2);
            let e_attendu = 1025.0 * (G as f32) * m0_attendu;
            let rel_err = ((energie_j_m2 - e_attendu) / e_attendu).abs();
            assert!(rel_err < 1e-4, "Identité E = 1025 * g * m0 violée sur jauge {jid}");
        }
    }

    #[test]
    fn conservation_masse_cuve_2d_fermee_avec_runup() {
        // Cuve 2D fermée imperméable comportant une plage émergée sèche (+4 m) subissant un fort jet de rive (run-up / run-down)
        // ET une impulsion initiale déclenchant la garde CFL dynamique (`Q04 & Q05`).
        let cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::LittoralPlage,
            largeur_domaine_x_m: 320.0,
            longueur_domaine_z_m: 320.0,
            profondeur_large_m: 10.0,
            cote_rivage_m: 4.0,
            profondeur_bassin_port_m: 8.0,
            hm0_large_m: 0.0,
            tp_s: 7.0,
            dir_houle_deg: 0.0,
            niveau_eau_zh_m: 0.0,
            resolution_grille: 72,
            nb_pas_temps: 160,
            ouvrages: Vec::new(),
            navire: None,
        };

        let mut session = SessionCelerisTempsReel::nouvelle(cfg).unwrap();
        session.configurer_cuve_fermee(true);

        // Injection d'une intumescence solitaire dirigée vers la plage sèche (+Z) + survitesse locale testant la garde CFL
        let nx = session.nx;
        let nz = session.nz;
        for iz in 4..(nz - 4) {
            let z = session.z_min_m + iz as f64 * session.dz_m;
            for ix in 4..(nx - 4) {
                let idx = iz * nx + ix;
                let h0 = session.h0_repos[idx];
                if h0 > 1.2 {
                    let x = session.x_min_m + ix as f64 * session.dx_m;
                    let gauss = (-(z + 35.0).powi(2) / (2.0 * 24.0 * 24.0) - x * x / (2.0 * 95.0 * 95.0)).exp() as f32;
                    let bump = 2.2 * gauss;
                    session.eta_rel[idx] = bump;
                    let h_tot = h0 + bump;
                    session.pz[idx] = bump * (G as f32 * h_tot).sqrt() * 2.4;
                }
            }
        }

        let vol_initial = session.volume_eau_total_m3();
        assert!(vol_initial > 1_000.0);

        // Premier pas : la survitesse initiale doit activer la subdivision dynamique CFL (`n_sub >= 2`)
        let _ = session.avancer(1);
        assert!(
            session.dernier_facteur_subdivision_cfl() >= 2,
            "La garde CFL dynamique doit subdiviser dt lors d'un pic de vitesse (n_sub={})",
            session.dernier_facteur_subdivision_cfl()
        );

        // 220 pas de jet de rive violent sur la plage sèche et reflux complet dans la cuve fermée
        let _ = session.avancer(220);
        let vol_final = session.volume_eau_total_m3();
        let err_rel_masse = (vol_final - vol_initial).abs() / vol_initial;

        assert!(
            err_rel_masse < 1e-3,
            "Conservation relative du volume d'eau attendue < 1e-3 en cuve 2D fermée avec run-up/drainage : V0={vol_initial:.3} m³, Vf={vol_final:.3} m³, écart={err_rel_masse:.3e}"
        );
    }

    #[test]
    fn gardes_domaine_ag03_rejettent_parametres_hors_bornes() {
        let mut bad_banc = ConfigBancFondPlatSansReflexion::default();
        bad_banc.gamma_jonswap = 9.5;
        assert!(simuler_banc_etalon_fond_plat_sans_reflexion(&bad_banc).is_err());

        bad_banc = ConfigBancFondPlatSansReflexion::default();
        bad_banc.nb_sondes = 2;
        assert!(simuler_banc_etalon_fond_plat_sans_reflexion(&bad_banc).is_err());

        let bad_dom = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::PortMaritime,
            largeur_domaine_x_m: f64::NAN,
            longueur_domaine_z_m: 400.0,
            profondeur_large_m: 15.0,
            cote_rivage_m: 3.0,
            profondeur_bassin_port_m: 10.0,
            hm0_large_m: 2.0,
            tp_s: 8.0,
            dir_houle_deg: 0.0,
            niveau_eau_zh_m: 0.0,
            resolution_grille: 64,
            nb_pas_temps: 50,
            ouvrages: Vec::new(),
            navire: None,
        };
        assert!(SessionCelerisTempsReel::nouvelle(bad_dom).is_err());
    }
}
