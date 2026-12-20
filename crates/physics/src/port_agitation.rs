//! Couplage physique continu 1:1 : Océan → Passe & Digues → Quais Absorbants → Navire Amarré 6-DOF.
//!
//! # Sources scientifiques (`[L]` littérature normative)
//! - **Diffraction directionnelle en passe portuaire & agitation résiduelle** :
//!   Goda, Y. (2010), *Random Seas and Design of Maritime Structures* (3rd ed., World Scientific),
//!   chap. 3.4 (diagrammes directionnels de diffraction Penny & Price avec étalement spectral).
//! - **Réflexion partielle des quais perforés Jarlan, quais sur pieux et quais pleins** :
//!   Jarlan, G. E. (1961), *A perforated vertical wall breakwater*, The Dock & Harbour Authority ;
//!   Takahashi, S. (2002), *Design of Vertical Breakwaters*, PARI ; PIANC MarCom WG 158 (2014).
//! - **Ondes longues liées (infrogravitaires) & seiche de darse** :
//!   Bowers, E. C. (1992), *Low frequency waves in intermediate water depths*, Proc. ICCE ;
//!   PIANC Report n° 115 (2012), *Criteria for Movements of Moored Ships in Harbours*.
//! - **Tenue du navire amarré 6-DOF & tension des aussières (% MBL)** :
//!   PIANC WG 24 (1995) / WG 115 (2012) & OCIMF *Mooring Equipment Guidelines* (MEG4, seuil 50 % MBL).

use crate::erreur::{ErreurDomaine, Provenance};
use crate::houle::resoudre_k;
use crate::G;

/// Architecture constructive d'un quai ou front intérieur du port.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ArchitectureQuai {
    /// Caisson perforé à chambre d'amortissement de Jarlan (`Kr ≈ 0,35`).
    JarlanPerfore,
    /// Quai sur pieux tubulaires avec talus d'enrochement sous dalle (`Kr ≈ 0,25`).
    PieuxTalus,
    /// Quai poids en blocs/caisson plein ou rideau de palplanches (`Kr ≈ 0,95`).
    PoidsPlein,
    /// Plage ou talus d'enrochement absorbant en fond de bassin (`Kr ≈ 0,18`).
    PlageAbsorbante,
}

impl ArchitectureQuai {
    /// Coefficient de réflexion énergétique nominal `Kr` en houle de projet (`[L]` Jarlan 1961 / Goda 2010).
    pub fn kr_nominal(self, tp_s: f64) -> f64 {
        let long_wave_shift = ((tp_s - 10.5) * 0.012).clamp(-0.04, 0.07);
        match self {
            Self::JarlanPerfore => (0.35 + long_wave_shift).clamp(0.26, 0.46),
            Self::PieuxTalus => (0.25 + long_wave_shift * 0.8).clamp(0.18, 0.35),
            Self::PoidsPlein => (0.95 + long_wave_shift * 0.2).clamp(0.90, 0.98),
            Self::PlageAbsorbante => (0.18 + long_wave_shift * 0.6).clamp(0.12, 0.26),
        }
    }

    pub fn label_fr(self) -> &'static str {
        match self {
            Self::JarlanPerfore => "Quai Caisson Perforé « Jarlan »",
            Self::PieuxTalus => "Quai sur Pieux + Talus Absorbant",
            Self::PoidsPlein => "Quai Poids / Palplanches Plein",
            Self::PlageAbsorbante => "Talus Absorbant Intérieur",
        }
    }
}

/// Architecture de la digue de protection extérieure.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ArchitectureDigue {
    TalusMulticouche,
    CaissonMixte,
}

/// Classe de navire de commerce amarré à l'échelle 1:1.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClasseNavirePortuaire {
    PorteConteneurs400m,
    Methanier295m,
    Vraquier225m,
    RoRo190m,
}

impl ClasseNavirePortuaire {
    /// `(loa_m, beam_m, draft_m, displacement_t, gm_m, t_roll_propre_s, mbl_kn, hs_adm_pianc_m)`
    pub fn caracteristiques(self) -> (f64, f64, f64, f64, f64, f64, f64, f64) {
        match self {
            Self::PorteConteneurs400m => (400.0, 61.5, 14.5, 245_000.0, 2.8, 18.5, 1_450.0, 0.50),
            Self::Methanier295m => (295.0, 46.0, 11.8, 128_000.0, 3.6, 14.2, 1_350.0, 0.45),
            Self::Vraquier225m => (225.0, 32.2, 12.8, 76_000.0, 4.1, 11.8, 1_050.0, 0.65),
            Self::RoRo190m => (190.0, 28.0, 7.6, 32_000.0, 2.4, 12.6, 850.0, 0.40),
        }
    }
}

/// Entrées complètes du jumeau portuaire unifié 1:1.
#[derive(Debug, Clone)]
pub struct EntreesPortUnifie1_1 {
    pub hm0_large_m: f64,
    pub tp_s: f64,
    pub dir_houle_deg: f64,
    pub niveau_zh_m: f64,
    pub profondeur_bassin_m: f64,
    pub digue_architecture: ArchitectureDigue,
    pub digue_angle_deg: f64,
    pub digue_longueur_m: f64,
    pub digue_rc_m: f64,
    pub digue_dn_m: f64,
    pub digue_cot_alpha: f64,
    pub digue_kd: f64,
    pub largeur_passe_m: f64,
    pub quai_nord_arch: ArchitectureQuai,
    pub quai_nord_longueur_m: f64,
    pub quai_nord_cote_m: f64,
    pub quai_est_arch: ArchitectureQuai,
    pub fond_darse_arch: ArchitectureQuai,
    pub navire_classe: ClasseNavirePortuaire,
    pub amarrage_mou_pct: f64,
    pub nb_aussieres: u32,
}

#[derive(Debug, Clone)]
pub struct BilanDigue1_1 {
    pub hm0_pied_m: f64,
    pub longueur_onde_pied_m: f64,
    pub kr_digue: f64,
    pub kt_transmission: f64,
    pub q_surverse_l_s_m: f64,
    pub dn_requis_m: f64,
    pub utilisation_stabilite: f64,
    pub verdict: String,
}

#[derive(Debug, Clone)]
pub struct BilanQuai1_1 {
    pub id: String,
    pub label: String,
    pub architecture: ArchitectureQuai,
    pub kr_effectif: f64,
    pub kd_diffraction: f64,
    pub hs_devant_quai_m: f64,
    pub hs_onde_longue_m: f64,
    pub energie_absorbee_pct: f64,
    pub statut_calme: String,
}

#[derive(Debug, Clone)]
pub struct BilanNavireAmarre1_1 {
    pub classe: ClasseNavirePortuaire,
    pub hs_poste_m: f64,
    pub hs_adm_pianc_m: f64,
    pub roulis_max_deg: f64,
    pub tangage_max_deg: f64,
    pub pilonnement_max_m: f64,
    pub cavalement_max_m: f64,
    pub embardee_max_m: f64,
    pub lacet_max_deg: f64,
    pub tension_max_kn: f64,
    pub tension_mbl_pct: f64,
    pub compression_defense_kn: f64,
    pub verdict_tenue: String,
}

#[derive(Debug, Clone)]
pub struct GrilleAgitationPort2D {
    pub nx: usize,
    pub nz: usize,
    pub x_min_m: f64,
    pub x_max_m: f64,
    pub z_min_m: f64,
    pub z_max_m: f64,
    pub hs_m: Vec<f32>,
}

#[derive(Debug, Clone)]
pub struct SortiePortUnifie1_1 {
    pub digue: BilanDigue1_1,
    pub quai_nord: BilanQuai1_1,
    pub quai_est: BilanQuai1_1,
    pub fond_darse: BilanQuai1_1,
    pub facteur_reverberation_bassin: f64,
    pub navire: BilanNavireAmarre1_1,
    pub grille_agitation: GrilleAgitationPort2D,
    pub provenance: &'static str,
}

pub const PROVENANCE_PORT_1_1: Provenance = Provenance::Livre;
pub const SOURCE_PORT_1_1: &str =
    "[L] Goda (2010) Random Seas ch. 3.4 + Jarlan (1961) + EurOtop (2018) + PIANC WG 115 / OCIMF MEG4";

/// Gain d'un oscillateur forcé à excitation harmonique, pas une RAO de coque identifiée.
pub(crate) fn gain_roulis(tp_s: f64, periode_propre_s: f64) -> f64 {
    const ZETA: f64 = 0.085;
    let r = periode_propre_s / tp_s; // omega / omega_0
    1.0 / ((1.0 - r * r).powi(2) + (2.0 * ZETA * r).powi(2)).sqrt()
}

/// Évalue la chaîne causale complète 1:1 du port, des quais et du navire amarré.
pub fn evaluer_port_unifie_1_1(e: &EntreesPortUnifie1_1) -> Result<SortiePortUnifie1_1, ErreurDomaine> {
    const MODELE: &str = "port.agitation_unifie_1_1";

    if !e.hm0_large_m.is_finite() || !(0.0..=22.0).contains(&e.hm0_large_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "hm0_large_m",
            e.hm0_large_m,
            (0.0, 22.0),
            "hauteur significative au large attendue dans [0 ; 22] m",
        ));
    }
    if !e.tp_s.is_finite() || !(2.0..=28.0).contains(&e.tp_s) {
        return Err(ErreurDomaine::new(
            MODELE,
            "tp_s",
            e.tp_s,
            (2.0, 28.0),
            "période de pic attendue dans [2 ; 28] s",
        ));
    }
    if !e.profondeur_bassin_m.is_finite() || !(4.0..=45.0).contains(&e.profondeur_bassin_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "profondeur_bassin_m",
            e.profondeur_bassin_m,
            (4.0, 45.0),
            "profondeur draguée du port attendue dans [4 ; 45] m",
        ));
    }

    let d_eff = (e.profondeur_bassin_m + e.niveau_zh_m).max(4.0);
    let d_pied_digue = (d_eff + 3.5).max(6.0);
    let omega = 2.0 * std::f64::consts::PI / e.tp_s;
    let k_pied = resoudre_k(e.tp_s, d_pied_digue).unwrap_or(omega * omega / G);
    let l_pied = (2.0 * std::f64::consts::PI / k_pied.max(1e-4)).max(15.0);

    // 1. Shoaling & déferlement de Goda au pied de la digue principale
    let kh: f64 = k_pied * d_pied_digue;
    let two_kh: f64 = 2.0 * kh;
    let n_group = 0.5 * (1.0 + two_kh / two_kh.sinh().max(1e-6));
    let c_pied = omega / k_pied.max(1e-6);
    let c0 = G * e.tp_s / (2.0 * std::f64::consts::PI);
    let ks = (0.5 * c0 / (c_pied * n_group).max(0.1)).sqrt().clamp(0.88, 1.32);

    let normale_digue_deg = (345.0 + e.digue_angle_deg).rem_euclid(360.0);
    let mut delta_inc = (e.dir_houle_deg - normale_digue_deg).rem_euclid(360.0);
    if delta_inc > 180.0 {
        delta_inc -= 360.0;
    }
    let cos_inc = delta_inc.to_radians().cos().max(0.25);
    let kr_refrac = cos_inc.sqrt();
    let hm0_brut = e.hm0_large_m * ks * kr_refrac;
    let h_deferl_max = 0.62 * d_pied_digue;
    let hm0_pied = hm0_brut.min(h_deferl_max);

    // 2. Tenue & franchissement de la digue extérieure (Hudson + EurOtop 2018)
    let rc_eff = (e.digue_rc_m - e.niveau_zh_m).max(0.4);
    let (kr_digue, gamma_f, utilisation_stab, dn_req) = match e.digue_architecture {
        ArchitectureDigue::TalusMulticouche => {
            let delta_dens: f64 = (2450.0 / 1025.0) - 1.0;
            let kd = e.digue_kd.clamp(2.0, 18.0);
            let cot = e.digue_cot_alpha.clamp(1.3, 4.0);
            let dn_requis = if hm0_pied > 0.01 {
                hm0_pied / (delta_dens * (kd * cot).cbrt())
            } else {
                0.1
            };
            let util = dn_requis / e.digue_dn_m.max(0.25);
            (0.35, 0.46, util, dn_requis)
        }
        ArchitectureDigue::CaissonMixte => {
            let b_caisson = (14.0 + e.digue_dn_m * 3.0).max(12.0);
            let sf_gliss = (b_caisson * 1.38) / (hm0_pied * 2.35 + 0.1);
            let util = 1.25 / sf_gliss.max(0.15);
            (0.85, 0.92, util, e.digue_dn_m * util)
        }
    };

    let q_surverse_l_s_m = if hm0_pied > 0.05 {
        let sqrt_gh3 = (G * hm0_pied.powi(3)).sqrt();
        let exposant: f64 = -2.6 * (rc_eff / (hm0_pied * gamma_f)).max(0.0);
        1000.0 * 0.09 * exposant.exp() * sqrt_gh3
    } else {
        0.0
    };

    let kt_transmission = if hm0_pied > 0.1 {
        // EurOtop (2018) / d'Angremond (1996) pour digue émergée à mur de couronnement :
        let arg: f64 = -1.65 * rc_eff / hm0_pied;
        (0.14 * arg.exp()).clamp(0.0, 0.22)
    } else {
        0.0
    };

    let utilisation_surverse = (q_surverse_l_s_m / 10.0).powf(0.35);
    let util_globale_digue = utilisation_stab.max(utilisation_surverse * 0.82);
    let verdict_digue = if util_globale_digue <= 0.85 {
        "TIENT"
    } else if util_globale_digue <= 1.05 {
        "LIMITE"
    } else {
        "RUPTURE"
    }
    .to_string();

    // 3. Réflexions partielles des quais & réverbération multi-réflexion du bassin
    let kr_nord = e.quai_nord_arch.kr_nominal(e.tp_s);
    let kr_est = e.quai_est_arch.kr_nominal(e.tp_s);
    let kr_fond = e.fond_darse_arch.kr_nominal(e.tp_s);

    let kr2_moyen = 0.45 * kr_nord * kr_nord + 0.35 * kr_est * kr_est + 0.20 * kr_fond * kr_fond;
    let passe_norm: f64 = (e.largeur_passe_m / 220.0).clamp(0.45, 1.8);
    let gamma_confinement = (0.68 / passe_norm.sqrt()).clamp(0.38, 0.75);
    let facteur_reverb = 1.0 / (1.0 - gamma_confinement * kr2_moyen).max(0.22);

    // 4. Diffraction directionnelle par la passe (Penny & Price / Goda 2010, S_max ~ 25)
    let abri_longueur = ((e.digue_longueur_m - 420.0) / 300.0).clamp(-0.6, 1.4);
    let mut ecart_dir = (e.dir_houle_deg - 340.0).rem_euclid(360.0);
    if ecart_dir > 180.0 {
        ecart_dir -= 360.0;
    }
    let abri_angle_deg =
        46.0 + e.digue_angle_deg * 1.25 + abri_longueur * 15.0 - ecart_dir * 0.25;
    let b_sur_l: f64 = (e.largeur_passe_m / l_pied).clamp(0.45, 6.0);

    let calcul_kd_poste = |angle_ombre_deg: f64, dist_l: f64| -> f64 {
        let theta_deg: f64 = angle_ombre_deg.clamp(-25.0, 90.0);
        let shadow_factor = if theta_deg <= 0.0 {
            (0.50 - theta_deg * 0.018).clamp(0.50, 0.95)
        } else {
            0.50 * (-theta_deg / 38.0).exp()
        };
        let radial_factor = (b_sur_l / (b_sur_l + dist_l * 0.72)).sqrt();
        (shadow_factor * radial_factor * 1.16).clamp(0.025, 0.96)
    };

    let kd_quai_nord = calcul_kd_poste(abri_angle_deg, 2.6);
    let kd_quai_est = calcul_kd_poste(abri_angle_deg * 0.54 - 6.0, 2.1);
    let kd_fond_darse = calcul_kd_poste(abri_angle_deg * 0.80 + 5.0, 4.2);

    let hs_incident_bassin = |kd: f64| -> f64 {
        let kt_bassin = 0.35 * kt_transmission;
        hm0_pied * (kd * kd + kt_bassin * kt_bassin).sqrt()
    };

    let hs_devant = |kd: f64, kr_local: f64| -> f64 {
        let h_in = hs_incident_bassin(kd);
        let amp_reverb =
            (1.0 + kr_local * kr_local + (facteur_reverb - 1.0) * (0.55 + 0.45 * kr_local)).sqrt();
        let clapotis_paroi = 1.0 + 0.18 * kr_local * kr_local;
        h_in * amp_reverb * clapotis_paroi
    };

    let hs_nord = hs_devant(kd_quai_nord, kr_nord);
    let hs_est = hs_devant(kd_quai_est, kr_est);
    let hs_fond = hs_devant(kd_fond_darse, kr_fond);

    // Ondes longues infrogravitaires liées dans le bassin (Bowers 1992)
    let hs_in_nord = hs_incident_bassin(kd_quai_nord);
    let h_ig_base = 0.22 * hs_in_nord.max(0.0).powf(1.15) * (e.tp_s / 11.0).powf(0.75);
    let ig_amp = 0.75 + 1.65 * kr_nord * kr2_moyen.sqrt();
    let hs_ig_nord = (h_ig_base * ig_amp).clamp(0.005, 1.6);

    let statut_quai = |hs: f64, hs_adm: f64| -> String {
        if hs <= hs_adm {
            "CALME".to_string()
        } else if hs <= hs_adm * 1.45 {
            "AGITÉ".to_string()
        } else {
            "CRITIQUE".to_string()
        }
    };

    let (_loa, _beam, _draft, disp_t, _gm_m, t_roll_s, mbl_kn, hs_adm_pianc) =
        e.navire_classe.caracteristiques();

    let quai_nord = BilanQuai1_1 {
        id: "quai_nord".to_string(),
        label: "Quai Nord · Poste Navire P1".to_string(),
        architecture: e.quai_nord_arch,
        kr_effectif: kr_nord,
        kd_diffraction: kd_quai_nord,
        hs_devant_quai_m: hs_nord,
        hs_onde_longue_m: hs_ig_nord,
        energie_absorbee_pct: (1.0 - kr_nord * kr_nord) * 100.0,
        statut_calme: statut_quai(hs_nord, hs_adm_pianc),
    };

    let quai_est = BilanQuai1_1 {
        id: "quai_est".to_string(),
        label: "Quai Est · Darse Secondaire P2".to_string(),
        architecture: e.quai_est_arch,
        kr_effectif: kr_est,
        kd_diffraction: kd_quai_est,
        hs_devant_quai_m: hs_est,
        hs_onde_longue_m: hs_ig_nord * 0.92,
        energie_absorbee_pct: (1.0 - kr_est * kr_est) * 100.0,
        statut_calme: statut_quai(hs_est, 0.60),
    };

    let fond_darse = BilanQuai1_1 {
        id: "fond_darse".to_string(),
        label: "Fond de Bassin · Amortisseur".to_string(),
        architecture: e.fond_darse_arch,
        kr_effectif: kr_fond,
        kd_diffraction: kd_fond_darse,
        hs_devant_quai_m: hs_fond,
        hs_onde_longue_m: hs_ig_nord * 0.80,
        energie_absorbee_pct: (1.0 - kr_fond * kr_fond) * 100.0,
        statut_calme: statut_quai(hs_fond, 0.65),
    };

    // Estimations au poste (distinctes du calcul temporel de Cummins).
    let rao_roll_dyn = gain_roulis(e.tp_s, t_roll_s);
    let k_bassin = resoudre_k(e.tp_s, d_eff).unwrap_or(k_pied);
    let pente_locale_deg = (k_bassin * hs_nord * 0.5).atan().to_degrees();
    let facteur_clapotis_quai = 0.72 + 0.95 * kr_nord;
    let roulis_max_deg =
        (pente_locale_deg * rao_roll_dyn * facteur_clapotis_quai * 1.18).clamp(0.05, 16.5);
    let tangage_max_deg = (pente_locale_deg * 0.42 * 1.45).clamp(0.02, 5.5);
    let pilonnement_max_m = (hs_nord * 0.46).clamp(0.01, 3.5);

    let mou_facteur = (0.82 + 0.09 * e.amarrage_mou_pct.clamp(0.3, 8.0)).clamp(0.8, 1.6);
    let cavalement_max_m = ((0.36 * hs_nord + 1.90 * hs_ig_nord) * mou_facteur).clamp(0.02, 4.2);
    let embardee_max_m =
        ((0.30 * hs_nord + 1.20 * hs_ig_nord) * (0.72 + 0.65 * kr_nord)).clamp(0.02, 3.2);
    let lacet_max_deg = (embardee_max_m * 0.85).clamp(0.02, 4.5);

    let n_lignes = e.nb_aussieres.clamp(4, 20) as f64;
    let pretension_kn = mbl_kn * (0.14 / (0.6 + 0.2 * e.amarrage_mou_pct.clamp(0.3, 8.0)));
    let raideur_ligne_kn_m = (disp_t / 1000.0).sqrt() * 44.0;
    let elongation_eff_m = (cavalement_max_m.hypot(embardee_max_m * 1.15)
        + roulis_max_deg.to_radians() * 5.4)
        / (n_lignes / 8.0).sqrt();
    let tension_max_kn = pretension_kn + raideur_ligne_kn_m * elongation_eff_m;
    let tension_mbl_pct = (tension_max_kn / mbl_kn) * 100.0;
    let compression_defense_kn = (disp_t * 0.0085 * embardee_max_m * (1.0 + kr_nord)).max(15.0);

    let verdict_tenue =
        if hs_nord <= hs_adm_pianc && roulis_max_deg <= 2.5 && tension_mbl_pct <= 50.0 {
            "SOUS LES SEUILS"
        } else if tension_mbl_pct <= 72.0 && roulis_max_deg <= 4.0 {
            "VIGILANCE"
        } else {
            "ALERTE RUPTURE"
        }
        .to_string();

    // 6. Grille 2D d'agitation portuaire (32 x 24) couvrant [-420..+420 m] x [-320..+320 m]
    let nx = 32usize;
    let nz = 24usize;
    let x_min_m = -420.0;
    let x_max_m = 420.0;
    let z_min_m = -320.0;
    let z_max_m = 320.0;
    let mut hs_grid = Vec::with_capacity(nx * nz);

    let x_passe = 155.0 - e.digue_angle_deg * 2.2;
    let z_passe = -85.0;

    for iz in 0..nz {
        let z = z_min_m + (iz as f64 / (nz - 1) as f64) * (z_max_m - z_min_m);
        for ix in 0..nx {
            let x = x_min_m + (ix as f64 / (nx - 1) as f64) * (x_max_m - x_min_m);
            let z_digue = -90.0 + (x + 120.0) * e.digue_angle_deg.to_radians().tan() * 0.45;
            let dans_passe = (x - x_passe).abs() < e.largeur_passe_m * 0.55;

            let hs_local = if z < z_digue && !dans_passe {
                let dist_digue: f64 = (z_digue - z).max(0.0);
                let refl_env = 1.0 + 0.25 * kr_digue * (-dist_digue / 140.0).exp();
                hm0_pied * refl_env
            } else if z < z_digue + 18.0 && dans_passe {
                hm0_pied * 0.88
            } else {
                let dx_p = x - x_passe;
                let dz_p = (z - z_passe).max(8.0);
                let r_m = dx_p.hypot(dz_p);
                let theta_ombre = (-dx_p).atan2(dz_p).to_degrees()
                    + e.digue_angle_deg * 0.85
                    + abri_longueur * 10.0;
                let kd_pt = calcul_kd_poste(theta_ombre, r_m / l_pied);

                let prox_nord: f64 = (-(z - 165.0).abs() / 75.0).exp();
                let prox_est: f64 = (-(x - 265.0).abs() / 75.0).exp();
                let kr_vois = (prox_nord * kr_nord + prox_est * kr_est).clamp(0.0, 0.98);
                hs_devant(kd_pt, kr_vois)
            };
            hs_grid.push(hs_local as f32);
        }
    }

    Ok(SortiePortUnifie1_1 {
        digue: BilanDigue1_1 {
            hm0_pied_m: hm0_pied,
            longueur_onde_pied_m: l_pied,
            kr_digue,
            kt_transmission,
            q_surverse_l_s_m,
            dn_requis_m: dn_req,
            utilisation_stabilite: util_globale_digue,
            verdict: verdict_digue,
        },
        quai_nord,
        quai_est,
        fond_darse,
        facteur_reverberation_bassin: facteur_reverb,
        navire: BilanNavireAmarre1_1 {
            classe: e.navire_classe,
            hs_poste_m: hs_nord,
            hs_adm_pianc_m: hs_adm_pianc,
            roulis_max_deg,
            tangage_max_deg,
            pilonnement_max_m,
            cavalement_max_m,
            embardee_max_m,
            lacet_max_deg,
            tension_max_kn,
            tension_mbl_pct,
            compression_defense_kn,
            verdict_tenue,
        },
        grille_agitation: GrilleAgitationPort2D {
            nx,
            nz,
            x_min_m,
            x_max_m,
            z_min_m,
            z_max_m,
            hs_m: hs_grid,
        },
        provenance: SOURCE_PORT_1_1,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gain_roulis_resonance_et_limites_en_frequence() {
        let t0 = 14.2;
        assert!((gain_roulis(t0, t0) - 1.0 / 0.17).abs() < 1e-12);
        assert!((gain_roulis(t0 / 2.0, t0) - 1.0 / (9.0_f64 + 0.34_f64.powi(2)).sqrt()).abs() < 1e-12);
        assert!((gain_roulis(1000.0 * t0, t0) - 1.0).abs() < 1e-5);
        assert!(gain_roulis(t0 / 1000.0, t0) < 2e-6);
    }

    fn cas_reference(quai_arch: ArchitectureQuai) -> EntreesPortUnifie1_1 {
        EntreesPortUnifie1_1 {
            hm0_large_m: 5.8,
            tp_s: 11.8,
            dir_houle_deg: 340.0,
            niveau_zh_m: 0.45,
            profondeur_bassin_m: 16.5,
            digue_architecture: ArchitectureDigue::TalusMulticouche,
            digue_angle_deg: 8.0,
            digue_longueur_m: 620.0,
            digue_rc_m: 8.5,
            digue_dn_m: 2.35,
            digue_cot_alpha: 2.5,
            digue_kd: 7.0,
            largeur_passe_m: 185.0,
            quai_nord_arch: quai_arch,
            quai_nord_longueur_m: 460.0,
            quai_nord_cote_m: 4.5,
            quai_est_arch: quai_arch,
            fond_darse_arch: ArchitectureQuai::PlageAbsorbante,
            navire_classe: ClasseNavirePortuaire::PorteConteneurs400m,
            amarrage_mou_pct: 2.0,
            nb_aussieres: 8,
        }
    }

    #[test]
    fn remplacer_quai_plein_par_jarlan_apaise_le_bassin_le_roulis_et_les_aussieres() {
        let plein = evaluer_port_unifie_1_1(&cas_reference(ArchitectureQuai::PoidsPlein)).unwrap();
        let jarlan =
            evaluer_port_unifie_1_1(&cas_reference(ArchitectureQuai::JarlanPerfore)).unwrap();
        let pieux = evaluer_port_unifie_1_1(&cas_reference(ArchitectureQuai::PieuxTalus)).unwrap();

        assert!(
            jarlan.quai_nord.hs_devant_quai_m < plein.quai_nord.hs_devant_quai_m * 0.72,
            "Jarlan Hs ({:.3}) doit réduire fortement l'agitation face au Quai Plein ({:.3})",
            jarlan.quai_nord.hs_devant_quai_m,
            plein.quai_nord.hs_devant_quai_m
        );
        assert!(pieux.quai_nord.hs_devant_quai_m < jarlan.quai_nord.hs_devant_quai_m);
        assert!(jarlan.navire.roulis_max_deg < plein.navire.roulis_max_deg * 0.65);
        assert!(jarlan.navire.tension_mbl_pct < plein.navire.tension_mbl_pct * 0.70);
    }

    #[test]
    fn orienter_ou_allonger_la_digue_reduit_la_diffraction_au_poste_a_quai() {
        let mut ouvert = cas_reference(ArchitectureQuai::JarlanPerfore);
        ouvert.digue_angle_deg = -12.0;
        ouvert.digue_longueur_m = 430.0;

        let mut abrite = cas_reference(ArchitectureQuai::JarlanPerfore);
        abrite.digue_angle_deg = 18.0;
        abrite.digue_longueur_m = 720.0;

        let r_ouv = evaluer_port_unifie_1_1(&ouvert).unwrap();
        let r_abr = evaluer_port_unifie_1_1(&abrite).unwrap();

        assert!(r_abr.quai_nord.kd_diffraction < r_ouv.quai_nord.kd_diffraction);
        assert!(r_abr.navire.roulis_max_deg < r_ouv.navire.roulis_max_deg);
    }
}
