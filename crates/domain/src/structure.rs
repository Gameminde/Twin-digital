//! La structure étudiée — géométrie et matériaux, **sans physique**.
//!
//! Ce module décrit *ce qu'est* l'ouvrage. Il ne calcule rien : les formules sont
//! dans `lem_physics`. Cette séparation est la règle d'or de
//! `docs/SPEC_DOMAINE.md` §3.2.
//!
//! # ⚠️ Correction du 12/11/2026 — un mauvais emploi de type
//!
//! Une version précédente renvoyait [`crate::site::ErreurSite::ProfondeurInvalide`]
//! pour **toute** cote invalide, y compris une cotangente de pente ou un diamètre
//! de pieu. Conséquence : un ingénieur qui saisissait une pente à `−0,5` lisait
//! *« profondeur -0.5 invalide »* et cherchait un bug de bathymétrie qui n'existait
//! pas.
//!
//! [`ErreurStructure`] nomme maintenant **la cote fautive et sa nature**.

use core::fmt;

/// Une structure côtière, décrite par ses cotes.
#[derive(Debug, Clone, PartialEq)]
pub enum Structure<'a> {
    /// Un talus (digue, brise-lames en enrochement).
    Talus {
        /// Nom lisible.
        nom: &'a str,
        /// Cotangente de la pente du talus `cot α` (-). `1,5` = pente 1:1,5.
        cot_alpha: f64,
        /// Diamètre nominal médian `Dn50` (m).
        dn50_m: Option<f64>,
        /// Densité relative du matériau `Δ = ρr/ρe − 1` (-).
        ///
        /// ⚠️ **Aucune valeur par défaut.** Le Rock Manual dit 1,65 pour la roche,
        /// Wikipédia 1,58 pour le granit : la divergence doit être tranchée par une
        /// **mesure** sur les agrégats locaux.
        delta: Option<f64>,
        /// Revanche `Rc` : crête − niveau d'eau (m).
        rc_m: Option<f64>,
    },
    /// Un mur vertical ou un caisson.
    Mur {
        /// Nom lisible.
        nom: &'a str,
        /// Hauteur de crête au-dessus du niveau d'eau `Rc` (m).
        rc_m: f64,
        /// Tirant d'eau au-dessus de la butée `d` (m), `None` si pas de butée.
        d_m: Option<f64>,
    },
    /// Un élément cylindrique (duc-d'albe, pieu).
    Cylindre {
        /// Nom lisible.
        nom: &'a str,
        /// Diamètre `D` (m).
        diametre_m: f64,
        /// Rugosité absolue `k` (m) ; `0` si lisse.
        rugosite_m: f64,
    },
}

impl<'a> Structure<'a> {
    /// Le nom de la structure.
    #[must_use]
    pub fn nom(&self) -> &'a str {
        match self {
            Self::Talus { nom, .. } | Self::Mur { nom, .. } | Self::Cylindre { nom, .. } => nom,
        }
    }

    /// Vérifie que toutes les cotes renseignées sont physiquement valides.
    ///
    /// # Erreurs
    ///
    /// [`ErreurStructure`] — **nomme la cote fautive**, pas la structure entière.
    pub fn verifier(&self) -> Result<(), ErreurStructure> {
        if self.nom().trim().is_empty() {
            return Err(ErreurStructure::NomVide);
        }

        /// Garde-fou : la cote doit être un nombre fini, strictement positif ou
        /// positif ou nul selon le cas.
        fn exiger(
            cote: &'static str,
            valeur: f64,
            strictement_positif: bool,
        ) -> Result<(), ErreurStructure> {
            let conforme = valeur.is_finite()
                && if strictement_positif {
                    valeur > 0.0
                } else {
                    valeur >= 0.0
                };
            if conforme {
                Ok(())
            } else {
                Err(ErreurStructure::CoteInvalide {
                    cote,
                    valeur,
                    strictement_positif,
                })
            }
        }

        match self {
            Self::Talus {
                cot_alpha,
                dn50_m,
                delta,
                rc_m,
                ..
            } => {
                exiger("cotangente de pente cot α", *cot_alpha, true)?;
                if let Some(v) = dn50_m {
                    exiger("diamètre nominal Dn50", *v, true)?;
                }
                if let Some(v) = delta {
                    exiger("densité relative Δ", *v, true)?;
                }
                if let Some(v) = rc_m {
                    exiger("revanche Rc", *v, false)?;
                }
                Ok(())
            }
            Self::Mur { rc_m, d_m, .. } => {
                exiger("revanche Rc", *rc_m, false)?;
                if let Some(v) = d_m {
                    exiger("tirant d'eau d", *v, true)?;
                }
                Ok(())
            }
            Self::Cylindre {
                diametre_m,
                rugosite_m,
                ..
            } => {
                exiger("diamètre D", *diametre_m, true)?;
                exiger("rugosité k", *rugosite_m, false)?;
                Ok(())
            }
        }
    }

    /// Ce qui manque pour que la structure soit entièrement décrite.
    ///
    /// Un `Talus` sans `delta` ne peut pas être dimensionné : c'est un **manque**,
    /// pas une erreur.
    #[must_use]
    pub fn manques(&self) -> Vec<String> {
        let mut m = Vec::new();
        if let Self::Talus {
            dn50_m,
            delta,
            rc_m,
            nom,
            ..
        } = self
        {
            if dn50_m.is_none() {
                m.push(format!("Dn50 de « {nom} »"));
            }
            if delta.is_none() {
                m.push(format!(
                    "densité relative Δ de « {nom} » — à MESURER sur les agrégats locaux \
                     (le Rock Manual et Wikipédia divergent : 1,65 vs 1,58)"
                ));
            }
            if rc_m.is_none() {
                m.push(format!("revanche Rc de « {nom} »"));
            }
        }
        m
    }

    /// La structure est-elle entièrement décrite ?
    #[must_use]
    pub fn est_complete(&self) -> bool {
        self.manques().is_empty()
    }
}

/// Erreurs de description d'une structure.
///
/// ⚠️ **Ce type existe** parce qu'une version précédente réutilisait
/// [`crate::site::ErreurSite`], ce qui faisait lire *« profondeur invalide »* à qui
/// saisissait une pente fausse.
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurStructure {
    /// Le nom est vide.
    NomVide,
    /// Une cote est invalide — **laquelle** est nommée.
    CoteInvalide {
        /// Le nom de la cote, p. ex. `"cotangente de pente cot α"`.
        cote: &'static str,
        /// La valeur fournie.
        valeur: f64,
        /// La cote doit-elle être strictement positive ?
        strictement_positif: bool,
    },
}

impl fmt::Display for ErreurStructure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NomVide => f.write_str("une structure a besoin d'un nom"),
            Self::CoteInvalide {
                cote,
                valeur,
                strictement_positif,
            } => {
                let exigence = if *strictement_positif {
                    "strictement positive"
                } else {
                    "positive ou nulle"
                };
                write!(
                    f,
                    "cote « {cote} » invalide : {valeur} — elle doit être finie et {exigence}"
                )
            }
        }
    }
}

impl std::error::Error for ErreurStructure {}

/// Description géométrique et matérielle complète d'un ouvrage Wave 2 Option A.
///
/// Sépare strictement les enrochements naturels, les carapaces en blocs artificiels
/// en béton (`Antifer`, `Accropode`, etc.), les caissons composites (`Goda–Takahashi`),
/// les pieux/conduites (`Morison` + `Sumer & Fredsøe`), les déversoirs (`barrage`), et
/// nomme explicitement les domaines absents (`Port`, `Navire`) sans simulation détournée.
#[derive(Debug, Clone, PartialEq)]
pub enum StructureV2<'a> {
    TalusEnrochement {
        nom: &'a str,
        cot_alpha: f64,
        dn50_m: Option<f64>,
        delta: Option<f64>,
        permeabilite: Option<f64>,
        n_vagues: Option<f64>,
        sd_admissible: Option<f64>,
        rc_m: Option<f64>,
        revetement: Option<lem_physics::eurotop::Revetement>,
    },
    TalusBlocsBeton {
        nom: &'a str,
        cot_alpha: f64,
        dn_m: Option<f64>,
        rho_beton: f64,
        bloc: lem_physics::stabilite::TypeBlocBeton,
        zone: lem_physics::stabilite::ZoneStabiliteBloc,
        nod_admissible: f64,
        n_vagues: Option<usize>,
        rc_m: Option<f64>,
        revetement_eurotop: lem_physics::eurotop::TypeRevetementBeton,
    },
    CaissonComposite {
        nom: &'a str,
        d_berme_m: f64,
        h_prime_m: f64,
        h_c_m: f64,
        largeur_b_m: f64,
        largeur_berme_bm_m: f64,
        w_eff_kn_par_m: Option<f64>,
        mu_frottement: f64,
        regle_moins_15_deg: bool,
        rho_roche_berme: f64,
        reflexion_clapotis: Option<f64>,
        d50_sediment_m: Option<f64>,
    },
    Pieu {
        nom: &'a str,
        forme: lem_physics::affouillement::FormePieu,
        diametre_m: f64,
        rugosite_m: f64,
        z_evaluation_m: f64,
    },
    ConduiteSousMarine {
        nom: &'a str,
        diametre_m: f64,
        enfouissement_initial_m: f64,
        d50_sediment_m: Option<f64>,
    },
    BarrageDeversoir {
        nom: &'a str,
        largeur_m: f64,
        hauteur_crete_p_m: Option<f64>,
        charge_h0_m: f64,
        forme: lem_physics::barrage::FormeCrete,
        coeff_c_impose: Option<f64>,
    },
    /// Fond marin / berme meuble ou plage exposé au clapotis et transport sédimentaire (`Sablette`).
    SabletteFond {
        nom: &'a str,
        d50_sediment_m: f64,
        rho_sediment: f64,
        reflexion_r: f64,
    },
    /// Domaine d'agitation portuaire — estimation hydrodynamique non disponible `[NV]`.
    PortAgitation { nom: &'a str },
    /// Domaine de tenue de navire 6 DOF — estimation hydrodynamique non disponible `[NV]`.
    NavireTenue6Dof { nom: &'a str },
}

impl<'a> StructureV2<'a> {
    #[must_use]
    pub fn nom(&self) -> &'a str {
        match self {
            Self::TalusEnrochement { nom, .. }
            | Self::TalusBlocsBeton { nom, .. }
            | Self::CaissonComposite { nom, .. }
            | Self::Pieu { nom, .. }
            | Self::ConduiteSousMarine { nom, .. }
            | Self::BarrageDeversoir { nom, .. }
            | Self::SabletteFond { nom, .. }
            | Self::PortAgitation { nom }
            | Self::NavireTenue6Dof { nom } => nom,
        }
    }

    #[must_use]
    pub fn domaine_v2(&self) -> crate::cas::DomaineOuvrageV2 {
        match self {
            Self::TalusEnrochement { .. } => crate::cas::DomaineOuvrageV2::ProtectionTalusEnrochement,
            Self::TalusBlocsBeton { .. } => crate::cas::DomaineOuvrageV2::ProtectionTalusBlocsBeton,
            Self::CaissonComposite { .. } => crate::cas::DomaineOuvrageV2::CaissonVerticalComposite,
            Self::Pieu { .. } | Self::ConduiteSousMarine { .. } => {
                crate::cas::DomaineOuvrageV2::PieuOuConduiteMarine
            }
            Self::BarrageDeversoir { .. } => crate::cas::DomaineOuvrageV2::BarrageDeversoir,
            Self::SabletteFond { .. } => crate::cas::DomaineOuvrageV2::SabletteAffouillement,
            Self::PortAgitation { .. } => crate::cas::DomaineOuvrageV2::PortAgitationBassin,
            Self::NavireTenue6Dof { .. } => crate::cas::DomaineOuvrageV2::NavireTenue6Dof,
        }
    }

    /// Valide la cohérence géométrique de l'ouvrage Wave 2 (pas de valeur par défaut silencieuse).
    pub fn verifier(&self) -> Result<(), ErreurStructure> {
        if self.nom().trim().is_empty() {
            return Err(ErreurStructure::NomVide);
        }
        fn pos(cote: &'static str, v: f64) -> Result<(), ErreurStructure> {
            if v.is_finite() && v > 0.0 {
                Ok(())
            } else {
                Err(ErreurStructure::CoteInvalide {
                    cote,
                    valeur: v,
                    strictement_positif: true,
                })
            }
        }
        fn pos0(cote: &'static str, v: f64) -> Result<(), ErreurStructure> {
            if v.is_finite() && v >= 0.0 {
                Ok(())
            } else {
                Err(ErreurStructure::CoteInvalide {
                    cote,
                    valeur: v,
                    strictement_positif: false,
                })
            }
        }
        match self {
            Self::TalusEnrochement {
                cot_alpha,
                dn50_m,
                delta,
                rc_m,
                ..
            } => {
                pos("cot α enrochement", *cot_alpha)?;
                if let Some(v) = dn50_m {
                    pos("Dn50", *v)?;
                }
                if let Some(v) = delta {
                    pos("densité relative Δ", *v)?;
                }
                if let Some(v) = rc_m {
                    pos0("revanche Rc", *v)?;
                }
            }
            Self::TalusBlocsBeton {
                cot_alpha,
                dn_m,
                rho_beton,
                nod_admissible,
                rc_m,
                ..
            } => {
                pos("cot α blocs béton", *cot_alpha)?;
                pos("rho_beton", *rho_beton)?;
                pos("Nod admissible", *nod_admissible)?;
                if let Some(v) = dn_m {
                    pos("Dn blocs", *v)?;
                }
                if let Some(v) = rc_m {
                    pos0("revanche Rc", *v)?;
                }
            }
            Self::CaissonComposite {
                d_berme_m,
                h_prime_m,
                h_c_m,
                largeur_b_m,
                largeur_berme_bm_m,
                mu_frottement,
                rho_roche_berme,
                ..
            } => {
                pos("d_berme", *d_berme_m)?;
                pos("h' caisson", *h_prime_m)?;
                pos0("hc revanche caisson", *h_c_m)?;
                pos("largeur B caisson", *largeur_b_m)?;
                pos0("largeur berme BM", *largeur_berme_bm_m)?;
                pos("mu frottement", *mu_frottement)?;
                pos("rho_roche_berme", *rho_roche_berme)?;
            }
            Self::Pieu {
                diametre_m,
                rugosite_m,
                ..
            } => {
                pos("diamètre pieu D", *diametre_m)?;
                pos0("rugosité k", *rugosite_m)?;
            }
            Self::ConduiteSousMarine {
                diametre_m,
                enfouissement_initial_m,
                ..
            } => {
                pos("diamètre conduite D", *diametre_m)?;
                pos0("enfouissement initial", *enfouissement_initial_m)?;
            }
            Self::BarrageDeversoir {
                largeur_m,
                hauteur_crete_p_m,
                charge_h0_m,
                ..
            } => {
                pos("largeur déversoir", *largeur_m)?;
                if let Some(p) = hauteur_crete_p_m {
                    pos("hauteur crête P", *p)?;
                }
                pos("charge H0", *charge_h0_m)?;
            }
            Self::SabletteFond {
                d50_sediment_m,
                rho_sediment,
                reflexion_r,
                ..
            } => {
                pos("d50 sédiment", *d50_sediment_m)?;
                pos("rho sédiment", *rho_sediment)?;
                if !reflexion_r.is_finite() || !(0.0..=1.0).contains(reflexion_r) {
                    return Err(ErreurStructure::CoteInvalide {
                        cote: "réflexion R",
                        valeur: *reflexion_r,
                        strictement_positif: false,
                    });
                }
            }
            Self::PortAgitation { .. } | Self::NavireTenue6Dof { .. } => {}
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_talus_sans_delta_est_incomplet_et_le_dit() {
        let s = Structure::Talus {
            nom: "Digue Bou-Ismail",
            cot_alpha: 1.5,
            dn50_m: Some(1.0),
            delta: None,
            rc_m: Some(3.0),
        };
        assert!(s.verifier().is_ok());
        assert!(!s.est_complete());

        let m = s.manques();
        assert!(m.iter().any(|x| x.contains("MESURER")), "manques : {m:?}");
        assert!(m.iter().any(|x| x.contains("1,65 vs 1,58")));
    }

    #[test]
    fn un_talus_complet_est_complet() {
        let s = Structure::Talus {
            nom: "Digue",
            cot_alpha: 2.0,
            dn50_m: Some(1.2),
            delta: Some(1.65),
            rc_m: Some(3.5),
        };
        assert!(s.verifier().is_ok());
        assert!(s.est_complete(), "manques : {:?}", s.manques());
    }

    /// **Le défaut corrigé** : une pente invalide doit nommer la **pente**, pas
    /// une profondeur de site.
    #[test]
    fn une_pente_invalide_nomme_la_pente() {
        let s = Structure::Talus {
            nom: "Digue",
            cot_alpha: -0.5,
            dn50_m: None,
            delta: None,
            rc_m: None,
        };
        let e = s.verifier().unwrap_err();
        match &e {
            ErreurStructure::CoteInvalide { cote, valeur, .. } => {
                assert!(cote.contains("cot α"), "cote nommée : {cote}");
                assert!((valeur + 0.5).abs() < 1e-12);
            }
            autre => panic!("erreur inattendue : {autre:?}"),
        }
        let msg = e.to_string();
        assert!(msg.contains("pente"), "le message doit parler de pente : {msg}");
        assert!(
            !msg.contains("profondeur"),
            "le message ne doit PAS parler de profondeur de site : {msg}"
        );
    }

    #[test]
    fn une_cote_nulle_est_refusee() {
        let s = Structure::Cylindre {
            nom: "Duc",
            diametre_m: 0.0,
            rugosite_m: 0.0,
        };
        let e = s.verifier().unwrap_err();
        assert!(matches!(e, ErreurStructure::CoteInvalide { .. }));
    }

    #[test]
    fn un_cylindre_lisse_est_valide() {
        let s = Structure::Cylindre {
            nom: "Duc-d'albe",
            diametre_m: 1.2,
            rugosite_m: 0.0,
        };
        assert!(s.verifier().is_ok());
        assert!(s.est_complete());
    }

    #[test]
    fn un_nom_vide_est_refuse() {
        let s = Structure::Mur {
            nom: "  ",
            rc_m: 2.0,
            d_m: None,
        };
        assert_eq!(s.verifier().unwrap_err(), ErreurStructure::NomVide);
    }

    #[test]
    fn structure_v2_antifer_caisson_sablette_validation() {
        let ant = StructureV2::TalusBlocsBeton {
            nom: "Digue Djen Djen",
            cot_alpha: 2.0,
            dn_m: Some(2.0),
            rho_beton: 2400.0,
            bloc: lem_physics::stabilite::TypeBlocBeton::Antifer,
            zone: lem_physics::stabilite::ZoneStabiliteBloc::TroncNonDeferlant,
            nod_admissible: 0.5,
            n_vagues: Some(3000),
            rc_m: Some(3.5),
            revetement_eurotop: lem_physics::eurotop::TypeRevetementBeton::Antifer,
        };
        assert_eq!(ant.domaine_v2(), crate::cas::DomaineOuvrageV2::ProtectionTalusBlocsBeton);
        assert!(ant.verifier().is_ok());

        let sab_bad = StructureV2::SabletteFond {
            nom: "Sablette",
            d50_sediment_m: 0.0003,
            rho_sediment: 2650.0,
            reflexion_r: 1.2,
        };
        assert!(matches!(sab_bad.verifier(), Err(ErreurStructure::CoteInvalide { .. })));

        let port = StructureV2::PortAgitation { nom: "Bassin Nord" };
        assert_eq!(port.domaine_v2(), crate::cas::DomaineOuvrageV2::PortAgitationBassin);
        assert!(port.verifier().is_ok());
    }
}
