//! Conception et vérification d'une **coupe transversale multicouche réelle** d'ouvrage côtier
//! (digue à talus en enrochements ou jetée mixte à blocs béton type Djen Djen / Arzew / Bou-Ismaïl).
//!
//! # Ce que ce module modélise (`[L]` CIRIA C683 *Rock Manual* ch. 5 & EurOtop 2018)
//! 1. **Carapace externe** (enrochement ou bloc artificiel béton : Antifer, Cubes, Accropode, Core-Loc/Xbloc, Tétrapodes) ;
//! 2. **Sous-couche filtre** (règle de filtre géométrique et pondérale CIRIA C683 §5.4 : `W_carapace / 10` à `W / 15`) ;
//! 3. **Noyau tout-venant (`TVC`)** ;
//! 4. **Butée de pied (`Toe Berm`)** vérifiée par **Van der Meer (1998) — CIRIA C683 Éq. 5.188** ;
//! 5. **Superstructure / Mur de couronnement** distinguant `Ac` (arase carapace), `Rc` (crête mur) et `Gc` (largeur crête) ;
//! 6. **Talus interne côté port** ;
//! 7. **Polygones 2D exacts en mètres réels `(x, z_zh)`**, métrés linéaires (`m³/ml`, `t/ml`),
//!    et **fiche maquette Froude** avec correction exacte eau douce (`1000 kg/m³`) vs eau de mer (`1025 kg/m³`).

use lem_physics::eurotop::{self, NiveauSurete, Revetement, TypeRevetementBeton};
use lem_physics::stabilite::{
    self, CasVanDerMeer, TypeBlocBeton, ZoneStabiliteBloc, densite_relative,
};

/// Caractéristiques géométriques et de pose d'une carapace (CIRIA C683 Table 5.28 `[L]`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ProprietesPoseCarapace {
    /// Coefficient d'épaisseur de couche `k_t` (`e = n · k_t · Dn`).
    pub kt: f64,
    /// Porosité volumique apparente `n_v` (`0..1`).
    pub porosite_nv: f64,
    /// Facteur de rugosité EurOtop `γf` associé.
    pub gamma_f: f64,
}

/// Carapace externe : enrochement naturel ou bloc artificiel béton.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum MateriauCarapace {
    Enrochement {
        rho_roche_kg_m3: f64,
        dn50_m: f64,
        permeabilite_p: f64,
        sd_admissible: f64,
        revetement_eurotop: Revetement,
    },
    BlocBeton {
        bloc: TypeBlocBeton,
        zone: ZoneStabiliteBloc,
        rho_beton_kg_m3: f64,
        dn_m: f64,
        nod_admissible: f64,
        revetement_eurotop: TypeRevetementBeton,
    },
}

impl MateriauCarapace {
    #[must_use]
    pub fn dn_m(self) -> f64 {
        match self {
            Self::Enrochement { dn50_m, .. } => dn50_m,
            Self::BlocBeton { dn_m, .. } => dn_m,
        }
    }

    #[must_use]
    pub fn rho_kg_m3(self) -> f64 {
        match self {
            Self::Enrochement { rho_roche_kg_m3, .. } => rho_roche_kg_m3,
            Self::BlocBeton { rho_beton_kg_m3, .. } => rho_beton_kg_m3,
        }
    }

    #[must_use]
    pub fn masse_unitaire_t(self) -> f64 {
        let dn = self.dn_m();
        self.rho_kg_m3() * dn * dn * dn / 1000.0
    }

    #[must_use]
    pub fn proprietes_pose(self) -> ProprietesPoseCarapace {
        match self {
            Self::Enrochement { revetement_eurotop, .. } => ProprietesPoseCarapace {
                kt: 1.00,
                porosite_nv: 0.37,
                gamma_f: revetement_eurotop.gamma_f(),
            },
            Self::BlocBeton {
                bloc,
                revetement_eurotop,
                ..
            } => {
                let (kt, porosite_nv) = match bloc {
                    TypeBlocBeton::CubeDeuxCouches => (1.10, 0.47),
                    TypeBlocBeton::CubeUneCouche => (1.00, 0.40),
                    TypeBlocBeton::Antifer => (1.10, 0.50),
                    TypeBlocBeton::Tetrapode => (1.04, 0.50),
                    TypeBlocBeton::Dolos => (0.94, 0.56),
                    TypeBlocBeton::Accropode => (1.29, 0.50),
                    TypeBlocBeton::CoreLocOuXbloc => (1.45, 0.56),
                };
                ProprietesPoseCarapace {
                    kt,
                    porosite_nv,
                    gamma_f: revetement_eurotop.gamma_f(),
                }
            }
        }
    }
}

/// Sous-couche filtre sous la carapace externe.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SousCoucheFiltre {
    pub dn50_m: f64,
    pub rho_roche_kg_m3: f64,
    pub nb_couches: u32,
}

/// Noyau en tout-venant de carrière (`TVC`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct NoyauTvc {
    pub dn50_m: f64,
    pub rho_roche_kg_m3: f64,
    pub porosite_nv: f64,
}

/// Butée de pied (`Toe Berm`) protégeant la base de la carapace.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ButeePied {
    pub largeur_bt_m: f64,
    pub epaisseur_m: f64,
    pub dn50_toe_m: f64,
    pub rho_roche_kg_m3: f64,
    pub nod_toe_admissible: f64,
}

/// Couronnement en crête (distinction explicite `Ac` arase carapace vs `Rc` crête mur de garde).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CouronnementCrete {
    /// Revanche d'arase de la carapace `Ac` au-dessus du niveau d'eau statique (m).
    pub revanche_carapace_ac_m: f64,
    /// Revanche totale du mur de garde / couronnement `Rc` au-dessus du niveau d'eau (m, `>= Ac`).
    pub revanche_mur_rc_m: f64,
    /// Largeur de la berme de crête carapace `Gc` devant le mur (m).
    pub largeur_crete_gc_m: f64,
    /// Épaisseur/largeur du mur de couronnement / dallette béton (m).
    pub largeur_mur_m: f64,
    /// Masse volumique du béton de couronnement (kg/m³).
    pub rho_beton_kg_m3: f64,
}

/// Spécification complète d'une coupe transversale multicouche de digue / jetée mixte.
#[derive(Debug, Clone, PartialEq)]
pub struct SpecCoupeDigueMulticouche {
    pub nom: String,
    /// Cote du fond marin au pied de l'ouvrage rapportée au ZH (m, ex. `-13.0`).
    pub cote_fond_pied_zh_m: f64,
    /// Niveau d'eau statique (marée + surcote) rapporté au ZH (m, ex. `+0.87`).
    pub niveau_eau_zh_m: f64,
    /// Masse volumique de l'eau de mer au site (kg/m³, ex. `1025.0`).
    pub rho_eau_mer_kg_m3: f64,
    /// Pente externe du talus `cot α_ext` (`3.0` pour Djen Djen, `1.5..2.0` standard).
    pub cot_alpha_ext: f64,
    /// Nombre de couches de carapace (`1` pour monocouche, `2` pour bicouche).
    pub nb_couches_carapace: u32,
    /// Largeur d'une risberme intermédiaire éventuelle `B` (m, `0.0` si pas de risberme).
    pub berme_largeur_b_m: f64,
    /// Profondeur de la risberme sous le niveau d'eau `hb` (m, positif sous SWL, négatif au-dessus).
    pub berme_profondeur_hb_m: f64,
    pub carapace: MateriauCarapace,
    pub sous_couche: SousCoucheFiltre,
    pub noyau: NoyauTvc,
    pub butee: ButeePied,
    pub couronnement: CouronnementCrete,
    /// Pente interne côté port `cot α_int` (ex. `2.0`).
    pub cot_alpha_int: f64,
    pub dn50_int_m: f64,
    pub rho_roche_int_kg_m3: f64,
}

/// Sollicitation hydrodynamique au pied pour évaluer la coupe multicouche.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SollicitationPiedCoupe {
    pub hm0_pied_m: f64,
    pub tp_s: f64,
    pub tm_minus_1_0_s: f64,
    pub tm_s: f64,
    pub beta_deg: f64,
    pub n_vagues: usize,
    pub q_admissible_l_s_m: Option<f64>,
    pub niveau_surete: NiveauSurete,
    pub echelle_modele_denom: f64,
    pub rho_eau_bassin_kg_m3: f64,
}

/// Polygone 2D d'une couche en coordonnées métriques réelles `(x_m, z_zh_m)` + métré linéaire.
#[derive(Debug, Clone, PartialEq)]
pub struct PolygoneCouche2D {
    pub id: &'static str,
    pub label: &'static str,
    pub points_xz_m: Vec<[f64; 2]>,
    pub epaisseur_normale_m: f64,
    pub aire_m2_par_ml: f64,
    pub tonnage_apparent_t_par_ml: f64,
}

/// Diagnostic de vérification de la règle de filtre entre carapace et sous-couche.
#[derive(Debug, Clone, PartialEq)]
pub struct VerificationFiltre {
    pub ratio_masse_carapace_filtre: f64,
    pub ratio_dn_carapace_filtre: f64,
    pub conforme: bool,
    pub detail: String,
}

/// Diagnostic de stabilité de la butée de pied (Van der Meer 1998 — CIRIA Éq. 5.188).
#[derive(Debug, Clone, PartialEq)]
pub struct VerificationButeePied {
    pub ht_m: f64,
    pub hm_m: f64,
    pub ratio_ht_sur_h: f64,
    pub ns_capacite: Option<f64>,
    pub dn50_requis_m: Option<f64>,
    pub masse_requise_t: Option<f64>,
    pub ratio_bt_sur_dn: f64,
    pub tient: Option<bool>,
    pub message: String,
}

/// Fiche de fabrication de la maquette en similitude de Froude avec correction eau douce / eau de mer.
#[derive(Debug, Clone, PartialEq)]
pub struct FicheMaquetteFroude {
    pub echelle_denom: f64,
    pub rho_eau_mer_kg_m3: f64,
    pub rho_eau_bassin_kg_m3: f64,
    pub delta_proto: f64,
    pub delta_modele: f64,
    pub facteur_correction_masse_densite: f64,
    pub dn_carapace_modele_cm: f64,
    pub masse_carapace_proto_t: f64,
    pub masse_carapace_modele_g: f64,
    pub masse_sous_couche_modele_g: f64,
    pub masse_butee_modele_g: f64,
    pub hauteur_totale_modele_cm: f64,
    pub emprise_base_modele_cm: f64,
    pub revanche_rc_modele_cm: f64,
}

/// Résultat complet d'évaluation d'une coupe multicouche d'ouvrage côtier.
#[derive(Debug, Clone, PartialEq)]
pub struct EvaluationCoupeMulticouche {
    pub profondeur_pied_m: f64,
    pub hauteur_totale_m: f64,
    pub emprise_base_m: f64,
    pub epaisseur_carapace_m: f64,
    pub epaisseur_sous_couche_m: f64,
    pub masse_carapace_unitaire_t: f64,
    pub dn_carapace_requis_m: Option<f64>,
    pub masse_carapace_requise_t: Option<f64>,
    pub carapace_tient: Option<bool>,
    pub carapace_message: String,
    pub filtre: VerificationFiltre,
    pub butee: VerificationButeePied,
    pub q_eurotop_moyen_l_s_m: Option<f64>,
    pub q_eurotop_design_l_s_m: Option<f64>,
    pub ru_2pct_eurotop_m: Option<f64>,
    pub franchissement_tient: Option<bool>,
    pub franchissement_message: String,
    pub gamma_f: f64,
    pub gamma_b: f64,
    pub verdict_global: &'static str,
    pub polygones: Vec<PolygoneCouche2D>,
    pub maquette: FicheMaquetteFroude,
}

/// Pré-dimensionne automatiquement la sous-couche filtre et la butée de pied selon CIRIA C683 §5.4 et Éq. 5.188.
#[must_use]
pub fn predimensionner_sous_couche_et_butee(
    spec: &SpecCoupeDigueMulticouche,
    hm0_pied_m: f64,
) -> (SousCoucheFiltre, ButeePied) {
    let m_car_kg = spec.carapace.masse_unitaire_t() * 1000.0;
    let ratio_m = match spec.carapace {
        MateriauCarapace::BlocBeton {
            bloc: TypeBlocBeton::Accropode | TypeBlocBeton::CoreLocOuXbloc | TypeBlocBeton::CubeUneCouche,
            ..
        } => 10.0,
        _ => 12.5,
    };
    let rho_u = spec.sous_couche.rho_roche_kg_m3.max(2400.0);
    let dn50_u = ((m_car_kg / ratio_m) / rho_u).cbrt().max(0.25);

    let d_pied = (spec.niveau_eau_zh_m - spec.cote_fond_pied_zh_m).max(1.5);
    let ep_butee = (0.22 * d_pied).clamp(1.2, 3.8);
    let h_t = (d_pied - ep_butee).clamp(0.42 * d_pied, 0.88 * d_pied);
    let rho_toe = spec.butee.rho_roche_kg_m3.max(2500.0);
    let dn_toe = stabilite::stabilite_butee_pied_vdm_eq_5_188(
        hm0_pied_m.max(0.5),
        h_t,
        d_pied,
        spec.butee.nod_toe_admissible.clamp(0.5, 2.0),
        rho_toe,
        spec.rho_eau_mer_kg_m3,
    )
    .map(|r| r.dn_m)
    .unwrap_or_else(|_| (dn50_u * 1.15).max(0.5))
    .max(0.4);
    let bt = (3.5 * dn_toe).max(3.0);

    (
        SousCoucheFiltre {
            dn50_m: dn50_u,
            rho_roche_kg_m3: rho_u,
            nb_couches: 2,
        },
        ButeePied {
            largeur_bt_m: bt,
            epaisseur_m: (2.0 * dn_toe).max(ep_butee).min(0.55 * d_pied),
            dn50_toe_m: dn_toe,
            rho_roche_kg_m3: rho_toe,
            nod_toe_admissible: spec.butee.nod_toe_admissible.clamp(0.5, 2.0),
        },
    )
}

/// Coupe de référence réelle de la jetée de **Djen Djen** (carapace BCR Antifer `19,2 t` `Dn = 2,0 m` à `3/1`,
/// fond `-13,0 m ZH`, niveau `+0,87 m ZH`, sous-couche `1-3 t`, noyau TVC, couronnement `+7,0 m`).
#[must_use]
pub fn coupe_djen_djen_reference() -> SpecCoupeDigueMulticouche {
    SpecCoupeDigueMulticouche {
        nom: "Jetée Djen Djen — Coupe Mixte BCR Antifer (3H:1V)".to_string(),
        cote_fond_pied_zh_m: -13.0,
        niveau_eau_zh_m: 0.87,
        rho_eau_mer_kg_m3: 1025.0,
        cot_alpha_ext: 3.0,
        nb_couches_carapace: 2,
        berme_largeur_b_m: 0.0,
        berme_profondeur_hb_m: 0.0,
        carapace: MateriauCarapace::BlocBeton {
            bloc: TypeBlocBeton::Antifer,
            zone: ZoneStabiliteBloc::TroncNonDeferlant,
            rho_beton_kg_m3: 2400.0,
            dn_m: 2.0, // 2400 * 2.0^3 = 19.2 t
            nod_admissible: 0.5,
            revetement_eurotop: TypeRevetementBeton::Antifer,
        },
        sous_couche: SousCoucheFiltre {
            dn50_m: 0.90, // ~1.93 t à 2650 kg/m³ (dans la gamme 1-3 t)
            rho_roche_kg_m3: 2650.0,
            nb_couches: 2,
        },
        noyau: NoyauTvc {
            dn50_m: 0.25,
            rho_roche_kg_m3: 2600.0,
            porosite_nv: 0.35,
        },
        butee: ButeePied {
            largeur_bt_m: 6.0,
            epaisseur_m: 3.0,
            dn50_toe_m: 1.25,
            rho_roche_kg_m3: 2650.0,
            nod_toe_admissible: 0.5,
        },
        couronnement: CouronnementCrete {
            revanche_carapace_ac_m: 6.0,
            revanche_mur_rc_m: 7.0,
            largeur_crete_gc_m: 6.0,
            largeur_mur_m: 8.0,
            rho_beton_kg_m3: 2400.0,
        },
        cot_alpha_int: 2.0,
        dn50_int_m: 0.95,
        rho_roche_int_kg_m3: 2650.0,
    }
}

fn aire_polygone(pts: &[[f64; 2]]) -> f64 {
    if pts.len() < 3 {
        return 0.0;
    }
    let mut sum = 0.0;
    for i in 0..pts.len() {
        let j = (i + 1) % pts.len();
        sum += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
    }
    0.5 * sum.abs()
}

/// Évalue la coupe multicouche complète (polygones 2D, stabilité carapace/filtre/butée, EurOtop et fiche Froude).
pub fn evaluer_coupe_multicouche(
    spec: &SpecCoupeDigueMulticouche,
    soll: &SollicitationPiedCoupe,
) -> Result<EvaluationCoupeMulticouche, String> {
    let d_pied = spec.niveau_eau_zh_m - spec.cote_fond_pied_zh_m;
    if !(d_pied.is_finite() && d_pied > 0.5) {
        return Err("Profondeur au pied invalide (niveau_eau_zh - cote_fond_pied doit être > 0,5 m).".to_string());
    }
    if !(spec.cot_alpha_ext.is_finite() && spec.cot_alpha_ext >= 0.5) {
        return Err("Pente externe cot(alpha_ext) invalide (doit être >= 0,5).".to_string());
    }
    if !(spec.cot_alpha_int.is_finite() && spec.cot_alpha_int >= 0.5) {
        return Err("Pente interne cot(alpha_int) invalide (doit être >= 0,5).".to_string());
    }
    if !(soll.hm0_pied_m.is_finite() && soll.hm0_pied_m > 0.0) {
        return Err("Hm0 au pied doit être strictement positif.".to_string());
    }
    if !(soll.echelle_modele_denom.is_finite() && soll.echelle_modele_denom >= 1.0) {
        return Err("Le dénominateur d'échelle Froude doit être >= 1.".to_string());
    }

    let pose = spec.carapace.proprietes_pose();
    let nb_c = spec.nb_couches_carapace.max(1) as f64;
    let e_car = nb_c * pose.kt * spec.carapace.dn_m();
    let e_sous = (spec.sous_couche.nb_couches.max(1) as f64) * 1.0 * spec.sous_couche.dn50_m;
    let e_int = 2.0 * spec.dn50_int_m.max(0.2);

    let z_fond = spec.cote_fond_pied_zh_m;
    let z_swl = spec.niveau_eau_zh_m;
    let z_ac = z_swl + spec.couronnement.revanche_carapace_ac_m.max(0.0);
    let z_rc = z_swl
        + spec
            .couronnement
            .revanche_mur_rc_m
            .max(spec.couronnement.revanche_carapace_ac_m.max(0.0));
    let h_tot_ac = (z_ac - z_fond).max(1.0);
    let h_tot_rc = (z_rc - z_fond).max(1.0);

    // Construction géométrique en coordonnées métriques réelles (x = 0 au pied côté large de la butée)
    let bt = spec.butee.largeur_bt_m.max(0.0);
    let ep_butee = spec.butee.epaisseur_m.clamp(0.0, 0.7 * d_pied);
    let x_butee_0 = 0.0;
    let x_butee_1 = x_butee_0 + ep_butee * 1.5;
    let x_pied_talus = x_butee_1 + bt;

    let berme_b = spec.berme_largeur_b_m.max(0.0);
    let x_crete_ext = x_pied_talus + h_tot_ac * spec.cot_alpha_ext + berme_b;
    let gc = spec.couronnement.largeur_crete_gc_m.max(1.0);
    let l_mur = spec.couronnement.largeur_mur_m.max(1.0);
    let x_mur_debut = x_crete_ext + gc;
    let x_mur_fin = x_mur_debut + l_mur;
    let x_pied_int = x_mur_fin + h_tot_ac * spec.cot_alpha_int;

    let sin_a = 1.0 / (1.0 + spec.cot_alpha_ext * spec.cot_alpha_ext).sqrt();
    let dx_car = e_car / sin_a;
    let dx_sous = e_sous / sin_a;
    let sin_ai = 1.0 / (1.0 + spec.cot_alpha_int * spec.cot_alpha_int).sqrt();
    let dx_int = e_int / sin_ai;

    // 1. Butée de pied
    let poly_butee = vec![
        [x_butee_0, z_fond],
        [x_butee_1, z_fond + ep_butee],
        [x_pied_talus + ep_butee * spec.cot_alpha_ext, z_fond + ep_butee],
        [x_pied_talus, z_fond],
    ];
    // 2. Carapace externe (bande inclinée + crête Gc)
    let poly_carapace = vec![
        [x_pied_talus, z_fond],
        [x_crete_ext, z_ac],
        [x_mur_debut, z_ac],
        [x_mur_debut, (z_ac - e_car).max(z_fond + 0.5)],
        [x_crete_ext + dx_car, (z_ac - e_car).max(z_fond + 0.5)],
        [x_pied_talus + dx_car, z_fond],
    ];
    // 3. Sous-couche filtre
    let z_sous_top = (z_ac - e_car).max(z_fond + 0.5);
    let z_noyau_top = (z_sous_top - e_sous).max(z_fond + 0.25);
    let poly_sous = vec![
        [x_pied_talus + dx_car, z_fond],
        [x_crete_ext + dx_car, z_sous_top],
        [x_mur_debut, z_sous_top],
        [x_mur_debut, z_noyau_top],
        [x_crete_ext + dx_car + dx_sous, z_noyau_top],
        [x_pied_talus + dx_car + dx_sous, z_fond],
    ];
    // 4. Noyau TVC
    let x_noy_g0 = (x_pied_talus + dx_car + dx_sous).min(x_mur_debut - 0.5);
    let x_noy_g1 = (x_crete_ext + dx_car + dx_sous).min(x_mur_debut - 0.5);
    let x_noy_d1 = (x_mur_fin - dx_int).max(x_noy_g1 + 1.0);
    let x_noy_d0 = (x_pied_int - dx_int).max(x_noy_g0 + 2.0);
    let poly_noyau = vec![
        [x_noy_g0, z_fond],
        [x_noy_g1, z_noyau_top],
        [x_noy_d1, z_noyau_top],
        [x_noy_d0, z_fond],
    ];
    // 5. Talus interne côté port
    let poly_int = vec![
        [x_noy_d0, z_fond],
        [x_noy_d1, z_noyau_top],
        [x_mur_fin, z_ac],
        [x_pied_int, z_fond],
    ];
    // 6. Superstructure / Mur de couronnement & dallettes béton
    let z_base_mur = (z_ac - 1.5).max(z_swl);
    let poly_mur = vec![
        [x_mur_debut, z_base_mur],
        [x_mur_debut, z_rc],
        [x_mur_debut + (0.35 * l_mur).min(2.5), z_rc],
        [x_mur_debut + (0.35 * l_mur).min(2.5), z_ac],
        [x_mur_fin, z_ac],
        [x_mur_fin, z_base_mur],
    ];

    let mk_poly = |id: &'static str,
                   label: &'static str,
                   pts: Vec<[f64; 2]>,
                   ep: f64,
                   rho: f64,
                   nv: f64|
     -> PolygoneCouche2D {
        let aire = aire_polygone(&pts);
        let tonnage = aire * rho * (1.0 - nv) / 1000.0;
        PolygoneCouche2D {
            id,
            label,
            points_xz_m: pts,
            epaisseur_normale_m: ep,
            aire_m2_par_ml: aire,
            tonnage_apparent_t_par_ml: tonnage,
        }
    };

    let polygones = vec![
        mk_poly(
            "butee_pied",
            "Butée de pied (Toe Berm)",
            poly_butee,
            ep_butee,
            spec.butee.rho_roche_kg_m3,
            0.37,
        ),
        mk_poly(
            "noyau",
            "Noyau tout-venant (TVC)",
            poly_noyau,
            0.0,
            spec.noyau.rho_roche_kg_m3,
            spec.noyau.porosite_nv,
        ),
        mk_poly(
            "sous_couche",
            "Sous-couche filtre",
            poly_sous,
            e_sous,
            spec.sous_couche.rho_roche_kg_m3,
            0.37,
        ),
        mk_poly(
            "carapace_externe",
            "Carapace externe",
            poly_carapace,
            e_car,
            spec.carapace.rho_kg_m3(),
            pose.porosite_nv,
        ),
        mk_poly(
            "talus_interne",
            "Talus interne côté port",
            poly_int,
            e_int,
            spec.rho_roche_int_kg_m3,
            0.37,
        ),
        mk_poly(
            "couronnement_mur",
            "Superstructure / Mur de garde",
            poly_mur,
            z_rc - z_base_mur,
            spec.couronnement.rho_beton_kg_m3,
            0.0,
        ),
    ];

    // --- 1. Vérification Stabilité Carapace ---
    let masse_carapace_unitaire_t = spec.carapace.masse_unitaire_t();
    let (dn_carapace_requis_m, masse_carapace_requise_t, carapace_tient, carapace_message) =
        match spec.carapace {
            MateriauCarapace::Enrochement {
                rho_roche_kg_m3,
                dn50_m,
                permeabilite_p,
                sd_admissible,
                ..
            } => {
                let delta = densite_relative(rho_roche_kg_m3, spec.rho_eau_mer_kg_m3);
                let cas = CasVanDerMeer {
                    hs: soll.hm0_pied_m,
                    tm: soll.tm_s,
                    cot_alpha: spec.cot_alpha_ext,
                    p: permeabilite_p,
                    sd: sd_admissible,
                    n: soll.n_vagues as f64,
                    delta,
                };
                match stabilite::hs_admissible_vdm(&cas, dn50_m) {
                    Ok(adm) => {
                        let dn_req = dn50_m * (soll.hm0_pied_m / adm.hs_m);
                        let m_req_t = rho_roche_kg_m3 * dn_req.powi(3) / 1000.0;
                        let ok = adm.hs_m >= soll.hm0_pied_m;
                        (
                            Some(dn_req),
                            Some(m_req_t),
                            Some(ok),
                            format!(
                                "Van der Meer (CIRIA Éq.5.136-137) : Hs_adm = {:.2} m vs Hm0 = {:.2} m ({})",
                                adm.hs_m,
                                soll.hm0_pied_m,
                                if ok { "TIENT" } else { "SOUS-DIMENSIONNÉ" }
                            ),
                        )
                    }
                    Err(e) => (None, None, None, format!("Van der Meer hors domaine : {e}")),
                }
            }
            MateriauCarapace::BlocBeton {
                bloc,
                zone,
                rho_beton_kg_m3,
                dn_m,
                nod_admissible,
                ..
            } => {
                let res_bloc = match bloc {
                    TypeBlocBeton::Accropode | TypeBlocBeton::CoreLocOuXbloc | TypeBlocBeton::CubeUneCouche => {
                        stabilite::monocouche_table_5_35(
                            soll.hm0_pied_m,
                            bloc,
                            zone,
                            rho_beton_kg_m3,
                            spec.rho_eau_mer_kg_m3,
                        )
                    }
                    TypeBlocBeton::CubeDeuxCouches => stabilite::vdm_cubes_deux_couches(
                        soll.hm0_pied_m,
                        soll.tm_s,
                        nod_admissible,
                        soll.n_vagues.clamp(100, 10_000),
                        rho_beton_kg_m3,
                        spec.rho_eau_mer_kg_m3,
                    )
                    .or_else(|_| {
                        stabilite::hudson_blocs_beton(
                            soll.hm0_pied_m,
                            spec.cot_alpha_ext,
                            bloc,
                            zone,
                            rho_beton_kg_m3,
                            spec.rho_eau_mer_kg_m3,
                        )
                    }),
                    _ => stabilite::hudson_blocs_beton(
                        soll.hm0_pied_m,
                        spec.cot_alpha_ext,
                        bloc,
                        zone,
                        rho_beton_kg_m3,
                        spec.rho_eau_mer_kg_m3,
                    ),
                };
                match res_bloc {
                    Ok(dim) => {
                        let ok = dn_m >= dim.dn_m;
                        (
                            Some(dim.dn_m),
                            Some(dim.masse_kg / 1000.0),
                            Some(ok),
                            format!(
                                "Stabilité bloc (Ns = {:.2}) : Dn requis = {:.2} m ({:.1} t) vs posé {:.2} m ({:.1} t)",
                                dim.ns,
                                dim.dn_m,
                                dim.masse_kg / 1000.0,
                                dn_m,
                                masse_carapace_unitaire_t
                            ),
                        )
                    }
                    Err(e) => (None, None, None, format!("Dimensionnement bloc hors domaine : {e}")),
                }
            }
        };

    // --- 2. Vérification Règle de Filtre Sous-Couche (CIRIA C683 §5.4) ---
    let m_sous_t = spec.sous_couche.rho_roche_kg_m3 * spec.sous_couche.dn50_m.powi(3) / 1000.0;
    let ratio_m = masse_carapace_unitaire_t / m_sous_t.max(1e-6);
    let ratio_dn = spec.carapace.dn_m() / spec.sous_couche.dn50_m.max(1e-6);
    let filtre_ok = (5.0..=20.0).contains(&ratio_m) && (1.6..=2.9).contains(&ratio_dn);
    let filtre = VerificationFiltre {
        ratio_masse_carapace_filtre: ratio_m,
        ratio_dn_carapace_filtre: ratio_dn,
        conforme: filtre_ok,
        detail: if filtre_ok {
            format!(
                "Conforme CIRIA C683 §5.4 : M_car/M_filtre = {ratio_m:.1} (cible 10–15) · Dn_car/Dn_filtre = {ratio_dn:.2}"
            )
        } else {
            format!(
                "Hors règle de filtre CIRIA C683 §5.4 : M_car/M_filtre = {ratio_m:.1} (recommandé 5–20) · Dn_car/Dn_filtre = {ratio_dn:.2} (1,6–2,9)"
            )
        },
    };

    // --- 3. Vérification Butée de Pied (Van der Meer 1998 — CIRIA Éq. 5.188) ---
    let ht_m = (d_pied - ep_butee).max(0.05);
    let ratio_ht_h = ht_m / d_pied;
    let ratio_bt_dn = spec.butee.largeur_bt_m / spec.butee.dn50_toe_m.max(1e-4);
    let butee = match stabilite::stabilite_butee_pied_vdm_eq_5_188(
        soll.hm0_pied_m,
        ht_m,
        d_pied,
        spec.butee.nod_toe_admissible,
        spec.butee.rho_roche_kg_m3,
        spec.rho_eau_mer_kg_m3,
    ) {
        Ok(dim) => {
            let ok = spec.butee.dn50_toe_m >= dim.dn_m && ratio_bt_dn >= 3.0;
            VerificationButeePied {
                ht_m,
                hm_m: d_pied,
                ratio_ht_sur_h: ratio_ht_h,
                ns_capacite: Some(dim.ns),
                dn50_requis_m: Some(dim.dn_m),
                masse_requise_t: Some(dim.masse_kg / 1000.0),
                ratio_bt_sur_dn: ratio_bt_dn,
                tient: Some(ok),
                message: format!(
                    "VdM Éq.5.188 (ht/h = {:.2}) : Dn50_toe requis = {:.2} m ({:.2} t) vs posé {:.2} m ; Bt/Dn = {:.1}",
                    ratio_ht_h,
                    dim.dn_m,
                    dim.masse_kg / 1000.0,
                    spec.butee.dn50_toe_m,
                    ratio_bt_dn
                ),
            }
        }
        Err(e) => VerificationButeePied {
            ht_m,
            hm_m: d_pied,
            ratio_ht_sur_h: ratio_ht_h,
            ns_capacite: None,
            dn50_requis_m: None,
            masse_requise_t: None,
            ratio_bt_sur_dn: ratio_bt_dn,
            tient: None,
            message: format!("Butée hors domaine Éq.5.188 (ht/h = {ratio_ht_h:.2} requis [0,40 ; 0,90]) : {e}"),
        },
    };

    // --- 4. Franchissement EurOtop 2018 (avec vrai facteur de berme γb et obliquité γβ) ---
    let gamma_b = if berme_b > 0.1 {
        let l_berm = 2.0 * soll.hm0_pied_m * spec.cot_alpha_ext + berme_b;
        let r_b = (berme_b / l_berm).clamp(0.0, 1.0);
        let r_dh = if spec.berme_profondeur_hb_m.abs() < 2.0 * soll.hm0_pied_m {
            0.5 - 0.5 * (std::f64::consts::PI * spec.berme_profondeur_hb_m / (2.0 * soll.hm0_pied_m)).cos()
        } else {
            0.0
        };
        (1.0 - r_b * (1.0 - r_dh)).clamp(0.60, 1.0)
    } else {
        1.0
    };
    let (revetement_talus, est_rugueux) = match spec.carapace {
        MateriauCarapace::Enrochement { revetement_eurotop, .. } => {
            (revetement_eurotop, revetement_eurotop != Revetement::Lisse)
        }
        MateriauCarapace::BlocBeton { revetement_eurotop, .. } => {
            let rev = match revetement_eurotop {
                TypeRevetementBeton::Antifer
                | TypeRevetementBeton::CubesUneCouche
                | TypeRevetementBeton::CubesDeuxCouches => Revetement::Cubes,
                TypeRevetementBeton::AccropodeI | TypeRevetementBeton::MonocoucheImbriqueAvance => {
                    Revetement::Accropode
                }
                TypeRevetementBeton::Tetrapodes => Revetement::Tetrapodes,
                TypeRevetementBeton::Dolos => Revetement::Dolos,
            };
            (rev, true)
        }
    };
    let gamma_beta_ru = eurotop::gamma_beta_run_up_verifie(soll.beta_deg).unwrap_or(1.0);
    let rc_eff = spec
        .couronnement
        .revanche_mur_rc_m
        .max(spec.couronnement.revanche_carapace_ac_m);

    let talus_eurotop = eurotop::Talus {
        hm0: soll.hm0_pied_m,
        tm_minus_1_0: soll.tm_minus_1_0_s,
        tan_alpha: 1.0 / spec.cot_alpha_ext,
        rc: rc_eff,
        revetement: revetement_talus,
        gamma_b,
        gamma_beta: gamma_beta_ru,
    };
    let q_moy = eurotop::surverse_moyenne_v2(&talus_eurotop, soll.beta_deg, est_rugueux, NiveauSurete::Moyenne)
        .ok()
        .map(|q| q * 1000.0);
    let q_des = eurotop::surverse_moyenne_v2(&talus_eurotop, soll.beta_deg, est_rugueux, NiveauSurete::Design)
        .ok()
        .map(|q| q * 1000.0);
    let ru_2pct = eurotop::run_up_2pct(&talus_eurotop, soll.niveau_surete).ok();

    let q_ref = match soll.niveau_surete {
        NiveauSurete::Moyenne => q_moy,
        NiveauSurete::Design => q_des,
    };
    let (franchissement_tient, franchissement_message) = match (q_ref, soll.q_admissible_l_s_m) {
        (Some(q), Some(q_adm)) => {
            let ok = q <= q_adm;
            (
                Some(ok),
                format!(
                    "EurOtop 2018 (Rc={rc_eff:.2} m, γf={:.2}, γb={gamma_b:.2}) : q = {q:.2} L/s/m vs seuil {q_adm:.2} L/s/m",
                    pose.gamma_f
                ),
            )
        }
        (Some(q), None) => (
            None,
            format!("EurOtop 2018 : q = {q:.2} L/s/m (aucun seuil admissible renseigné)"),
        ),
        (None, _) => (None, "EurOtop 2018 hors domaine de validité.".to_string()),
    };

    // --- 5. Fiche Maquette Froude (correction exacte densité eau douce / eau de mer) ---
    let lambda = 1.0 / soll.echelle_modele_denom;
    let delta_proto = densite_relative(spec.carapace.rho_kg_m3(), spec.rho_eau_mer_kg_m3);
    let delta_modele = densite_relative(spec.carapace.rho_kg_m3(), soll.rho_eau_bassin_kg_m3);
    let fac_densite = (delta_proto / delta_modele.max(0.05)).powi(3);
    let masse_car_mod_g = masse_carapace_unitaire_t * 1.0e6 * lambda.powi(3) * fac_densite;

    let d_u_proto = densite_relative(spec.sous_couche.rho_roche_kg_m3, spec.rho_eau_mer_kg_m3);
    let d_u_mod = densite_relative(spec.sous_couche.rho_roche_kg_m3, soll.rho_eau_bassin_kg_m3);
    let masse_sous_mod_g =
        m_sous_t * 1.0e6 * lambda.powi(3) * (d_u_proto / d_u_mod.max(0.05)).powi(3);

    let m_toe_t = spec.butee.rho_roche_kg_m3 * spec.butee.dn50_toe_m.powi(3) / 1000.0;
    let d_t_proto = densite_relative(spec.butee.rho_roche_kg_m3, spec.rho_eau_mer_kg_m3);
    let d_t_mod = densite_relative(spec.butee.rho_roche_kg_m3, soll.rho_eau_bassin_kg_m3);
    let masse_butee_mod_g =
        m_toe_t * 1.0e6 * lambda.powi(3) * (d_t_proto / d_t_mod.max(0.05)).powi(3);

    let maquette = FicheMaquetteFroude {
        echelle_denom: soll.echelle_modele_denom,
        rho_eau_mer_kg_m3: spec.rho_eau_mer_kg_m3,
        rho_eau_bassin_kg_m3: soll.rho_eau_bassin_kg_m3,
        delta_proto,
        delta_modele,
        facteur_correction_masse_densite: fac_densite,
        dn_carapace_modele_cm: spec.carapace.dn_m() * lambda * 100.0,
        masse_carapace_proto_t: masse_carapace_unitaire_t,
        masse_carapace_modele_g: masse_car_mod_g,
        masse_sous_couche_modele_g: masse_sous_mod_g,
        masse_butee_modele_g: masse_butee_mod_g,
        hauteur_totale_modele_cm: h_tot_rc * lambda * 100.0,
        emprise_base_modele_cm: x_pied_int * lambda * 100.0,
        revanche_rc_modele_cm: rc_eff * lambda * 100.0,
    };

    let any_fail = carapace_tient == Some(false)
        || !filtre.conforme
        || butee.tient == Some(false)
        || franchissement_tient == Some(false);
    let all_ok = carapace_tient == Some(true)
        && filtre.conforme
        && butee.tient != Some(false)
        && franchissement_tient != Some(false);
    let verdict_global = if any_fail {
        "NE TIENT PAS"
    } else if all_ok {
        "TIENT"
    } else {
        "INCOMPLET / HORS DOMAINE"
    };

    Ok(EvaluationCoupeMulticouche {
        profondeur_pied_m: d_pied,
        hauteur_totale_m: h_tot_rc,
        emprise_base_m: x_pied_int,
        epaisseur_carapace_m: e_car,
        epaisseur_sous_couche_m: e_sous,
        masse_carapace_unitaire_t,
        dn_carapace_requis_m,
        masse_carapace_requise_t,
        carapace_tient,
        carapace_message,
        filtre,
        butee,
        q_eurotop_moyen_l_s_m: q_moy,
        q_eurotop_design_l_s_m: q_des,
        ru_2pct_eurotop_m: ru_2pct,
        franchissement_tient,
        franchissement_message,
        gamma_f: pose.gamma_f,
        gamma_b,
        verdict_global,
        polygones,
        maquette,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coupe_djen_djen_reference_evalue_toutes_les_couches_et_maquette() {
        let spec = coupe_djen_djen_reference();
        let soll = SollicitationPiedCoupe {
            hm0_pied_m: 8.8,
            tp_s: 14.2,
            tm_minus_1_0_s: 12.9,
            tm_s: 11.1,
            beta_deg: 0.0,
            n_vagues: 3000,
            q_admissible_l_s_m: Some(10.0),
            niveau_surete: NiveauSurete::Design,
            echelle_modele_denom: 60.0,
            rho_eau_bassin_kg_m3: 1000.0,
        };
        let ev = evaluer_coupe_multicouche(&spec, &soll).unwrap();
        assert_eq!(ev.polygones.len(), 6);
        assert!((ev.masse_carapace_unitaire_t - 19.2).abs() < 1e-6);
        assert!(ev.filtre.conforme, "filtre Djen Djen : {}", ev.filtre.detail);
        assert!(ev.butee.dn50_requis_m.is_some());
        assert!(ev.q_eurotop_design_l_s_m.is_some());
        // À 1/60, cube de 2,0 m = 3,333 cm et masse modèle corrigée eau douce < masse brute 19.2e6 / 60^3 = 88.9 g
        assert!((ev.maquette.dn_carapace_modele_cm - 3.3333).abs() < 0.01);
        assert!(ev.maquette.facteur_correction_masse_densite < 1.0);
        assert!(ev.maquette.masse_carapace_modele_g > 70.0 && ev.maquette.masse_carapace_modele_g < 89.0);
    }
}
