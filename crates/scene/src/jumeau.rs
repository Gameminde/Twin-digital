//! Cœur **Jumeau Numérique de Modèle Réduit** — similitude, sondes virtuelles
//! et confrontation directe mesure / simulation selon `docs/PLAN_TEST_BASSIN.md`.
//!
//! Sans fichier externe obligatoire : tout est exploitable en temps réel dans
//! l'IHM et réutilisable depuis une suite de tests hors écran.

use lem_physics::bassin::{Complexe, ResultatDecompositionSondes, decomposition_multi_sondes};
use lem_physics::erreur::ErreurDomaine;
use lem_physics::houle::resoudre_k;

use crate::bassin::{Bassin, G};
use crate::houle::ChampHoule;
use crate::ouvrage::CotesOuvrage;

/// Viscosité cinématique typique de l'eau douce de laboratoire (20 °C, m²/s).
pub const NU_EAU_DOUCE: f64 = 1.0e-6;

/// Alerte physique d'effet d'échelle sur la maquette.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AlerteEchelle {
    /// Nom court du critère contrôlé.
    pub critere: &'static str,
    /// Diagnostic chiffré en français.
    pub detail: String,
    /// `true` si la distorsion est critique (déferlement en cuve ou sous-seuil).
    pub critique: bool,
}

/// Bilan de similitude de Froude Modèle ↔ Prototype et contrôles d'échelle.
#[derive(Debug, Clone)]
pub struct BilanSimilitude {
    /// Facteur d'échelle `λ = modèle / prototype` (`1/60 ≈ 0,01667`).
    pub lambda: f64,
    /// Hauteur significative modèle (m) / prototype (m).
    pub hm0_modele_m: f64,
    /// Période de pic modèle (s).
    pub tp_modele_s: f64,
    /// Débit de franchissement équivalent : rapport `q_modèle / q_proto = λ^1,5`.
    pub facteur_debit: f64,
    /// Masse de carapace équivalente : rapport `M_modèle / M_proto = λ³` (en supposant même `ρ`).
    pub facteur_masse: f64,
    /// Hauteur de houle relative `H_m0,mod / d_mod` (critère de déferlement `< 0,78`).
    pub rapport_h_sur_d: f64,
    /// Largeur de cuve en nombre de blocs `B_cuve / Dn50_mod` (`>= 25` conseillé).
    pub nb_blocs_largeur: f64,
    /// Reynolds estimé autour d'un bloc carapace `Re = √(g·H)·D / ν`.
    pub reynolds_bloc: f64,
    /// Alertes détectées sur la maquette.
    pub alertes: Vec<AlerteEchelle>,
}

impl BilanSimilitude {
    /// Évalue la similitude et les effets d'échelle du bassin + ouvrage.
    #[must_use]
    pub fn evaluer(bassin: &Bassin, cotes: &CotesOuvrage, hm0_reel: f64, tp_reel: f64) -> Self {
        let lambda = bassin.lambda();
        let (hm0_m, tp_m) = bassin.houle_modele(hm0_reel, tp_reel);
        let (_, largeur_m, _) = bassin.dimensions_modele();
        let d_m = bassin.profondeur_modele();
        let dn_m = (cotes.cube_m * lambda).max(1e-6);

        let rapport_h_sur_d = hm0_m / d_m;
        let nb_blocs_largeur = largeur_m / dn_m;
        let reynolds_bloc = (G * hm0_m.max(0.0)).sqrt() * dn_m / NU_EAU_DOUCE;

        let mut alertes = Vec::new();
        if rapport_h_sur_d >= 0.78 {
            alertes.push(AlerteEchelle {
                critere: "Déferlement en cuve (H/d)",
                detail: format!(
                    "Hm0/d = {rapport_h_sur_d:.2} ≥ 0,78 : la houle déferle déjà avant l'ouvrage"
                ),
                critique: true,
            });
        }
        if tp_m < 0.35 || hm0_m < 0.02 || d_m <= 0.02 {
            alertes.push(AlerteEchelle {
                critere: "Tension superficielle",
                detail: format!(
                    "Tp_mod = {tp_m:.3} s (< 0,35 s), Hm0_mod = {:.2} cm (< 2 cm) ou d_mod = {d_m:.3} m (<= 0,02 m) : biais capillaire",
                    hm0_m * 100.0
                ),
                critique: d_m <= 0.02,
            });
        }
        if nb_blocs_largeur < 25.0 {
            alertes.push(AlerteEchelle {
                critere: "Largeur de veine (PLAN_TEST_BASSIN §2.2)",
                detail: format!(
                    "B / D = {nb_blocs_largeur:.1} < 25 blocs : effets de bord latéraux possibles"
                ),
                critique: nb_blocs_largeur < 20.0,
            });
        }
        if reynolds_bloc < 3.0e4 {
            alertes.push(AlerteEchelle {
                critere: "Effet visqueux carapace (Re)",
                detail: format!(
                    "Re_bloc = {reynolds_bloc:.0} < 3×10⁴ : perméabilité d'enrochement potentiellement sous-estimée"
                ),
                critique: false,
            });
        }

        Self {
            lambda,
            hm0_modele_m: hm0_m,
            tp_modele_s: tp_m,
            facteur_debit: lambda.powf(1.5),
            facteur_masse: lambda.powi(3),
            rapport_h_sur_d,
            nb_blocs_largeur,
            reynolds_bloc,
            alertes,
        }
    }

    /// Variante V2 conforme à `AG-06`, intégrant explicitement le rapport de densité
    /// eau de mer prototype (`rho_prototype`) vs eau douce bassin (`rho_modele`), et
    /// rejetant toute entrée physique non finie ou non positive via [`ErreurDomaine`].
    pub fn evaluer_avec_densite(
        bassin: &Bassin,
        cotes: &CotesOuvrage,
        hm0_reel: f64,
        tp_reel: f64,
        rho_prototype: f64,
        rho_modele: f64,
    ) -> Result<BilanSimilitudeDensite, ErreurDomaine> {
        if !hm0_reel.is_finite()
            || hm0_reel <= 0.0
            || !tp_reel.is_finite()
            || tp_reel <= 0.0
            || !cotes.cube_m.is_finite()
            || cotes.cube_m <= 0.0
        {
            return Err(ErreurDomaine::new(
                "BilanSimilitude::evaluer_avec_densite",
                "hm0 / tp / cube_m",
                hm0_reel.min(tp_reel).min(cotes.cube_m),
                (f64::MIN_POSITIVE, f64::INFINITY),
                "Hm0, Tp et la dimension caractéristique cube_m doivent être > 0 et finis.",
            ));
        }
        let ratio_densite = Bassin::facteur_densite(rho_prototype, rho_modele)?;
        let facteur_pression = bassin.facteur_pression_proto_sur_modele(rho_prototype, rho_modele)?;
        let facteur_force = bassin.facteur_force_proto_sur_modele(rho_prototype, rho_modele)?;
        let bilan = Self::evaluer(bassin, cotes, hm0_reel, tp_reel);
        Ok(BilanSimilitudeDensite {
            bilan,
            rho_prototype,
            rho_modele,
            ratio_densite,
            facteur_pression_proto_sur_modele: facteur_pression,
            facteur_force_proto_sur_modele: facteur_force,
        })
    }
}

/// Bilan de similitude Froude étendu incluant la correction de densité prototype / bassin (`AG-06`).
#[derive(Debug, Clone)]
pub struct BilanSimilitudeDensite {
    /// Bilan géométrique/cinématique de base et alertes d'effets d'échelle.
    pub bilan: BilanSimilitude,
    /// Masse volumique eau prototype (kg/m³, typiquement `1025.0`).
    pub rho_prototype: f64,
    /// Masse volumique eau bassin (kg/m³, typiquement `1000.0`).
    pub rho_modele: f64,
    /// Rapport `ρ_p / ρ_m` (`1.025` typiquement).
    pub ratio_densite: f64,
    /// Rapport `p_proto / p_mod = (1 / λ) · (ρ_p / ρ_m)`.
    pub facteur_pression_proto_sur_modele: f64,
    /// Rapport `F_proto / F_mod = (1 / λ)³ · (ρ_p / ρ_m)`.
    pub facteur_force_proto_sur_modele: f64,
}

/// Rôle d'une sonde résistive dans un plan de capteurs du bassin LEM.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RoleSonde {
    /// Batterie dédiée à la séparation houle incidente / réfléchie.
    IncidentReflechi,
    /// Sonde positionnée au pied immédiat de l'ouvrage.
    PiedOuvrage,
    /// Sonde de référence côté large devant les batteurs.
    LargeReference,
    /// Sonde appartenant à un réseau directionnel 2D sous attaque oblique `β`.
    Oblique2D,
    /// Sonde de contrôle libre.
    Libre,
}

/// Capteur individuel configurable dans un plan d'instrumentation Option A (`PlanCapteurs`).
#[derive(Debug, Clone, PartialEq)]
pub enum TypeCapteur {
    /// Sonde à houle résistive de mesure d'élévation `η(x, y, t)`.
    SondeResistive {
        /// Identifiant unique du capteur (ex. `"WG-01"`).
        id: String,
        /// Abscisse longitudinale dans la cuve (m modèle depuis le batteur).
        x_m: f64,
        /// Ordonnée transversale dans la cuve (m modèle depuis l'axe).
        y_m: f64,
        /// Rôle expérimental dans l'essai.
        role: RoleSonde,
    },
    /// Capteur de pression interstitielle/dynamique sur paroi verticale de caisson.
    CapteurPressionWall {
        /// Identifiant unique du capteur (ex. `"P-01"`).
        id: String,
        /// Abscisse longitudinale de la paroi (m modèle).
        x_m: f64,
        /// Cote verticale relative au SWL ou au fond selon convention d'implantation (m modèle).
        z_m: f64,
    },
    /// Bac de collecte et pesée de franchissement en crête d'ouvrage.
    BacFranchissement {
        /// Identifiant unique du bac (ex. `"BAC-01"`).
        id: String,
        /// Abscisse d'implantation derrière la crête (m modèle).
        x_m: f64,
        /// Position transversale du centre du bac (m modèle).
        y_m: f64,
        /// Largeur utile de la goulotte de collecte (m modèle, strictement positive).
        largeur_m: f64,
    },
}

/// Préréglages standards de plans d'instrumentation (`3..N` sondes + capteurs associés).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PresetPlanCapteurs {
    /// Rampe 1D colinéaire de 4 sondes incommensurables + bac de franchissement.
    RampeCanal1D,
    /// Réseau directionnel 2D à 5 sondes pour essais obliques `β ≠ 0` + bac.
    ReseauOblique2D,
    /// Instrumentation complète autour d'un musoir (6 sondes + pression + bac).
    ProfilMusoir,
    /// Plan mixte pour caisson vertical (4 sondes + 3 capteurs de pression + bac).
    MixteCaisson,
}

/// Plan dynamique et configurable d'instrumentation du bassin (`N >= 3` sondes résistives + capteurs).
#[derive(Debug, Clone, PartialEq)]
pub struct PlanCapteurs {
    /// Nom descriptif du plan de capteurs.
    pub nom: String,
    /// Liste ordonnée des capteurs configurés.
    pub capteurs: Vec<TypeCapteur>,
}

/// Relevé complet issu d'un échantillonnage synthétique d'un [`PlanCapteurs`].
#[derive(Debug, Clone)]
pub struct RelevePlanCapteurs {
    /// Nom du plan échantillonné.
    pub nom: String,
    /// Relevés individuels pour chaque `SondeResistive` du plan (`N >= 3`).
    pub sondes: Vec<ReleveSonde>,
    /// Nombre de capteurs de pression mur présents dans le plan.
    pub nb_capteurs_pression: usize,
    /// Nombre de bacs de franchissement présents dans le plan.
    pub nb_bacs_franchissement: usize,
    /// Réflexion apparente estimée près de la paroi `x = L` (`Kr ∈ [0, 1]`).
    pub kr_estime: f64,
}

impl PlanCapteurs {
    /// Construit un [`PlanCapteurs`] validé (coordonnées finies, largeurs > 0, identifiants uniques non vides).
    pub fn nouveau(
        nom: impl Into<String>,
        capteurs: Vec<TypeCapteur>,
    ) -> Result<Self, ErreurDomaine> {
        let nom = nom.into();
        if nom.trim().is_empty() || capteurs.is_empty() {
            return Err(ErreurDomaine::new(
                "PlanCapteurs::nouveau",
                "nom / capteurs",
                capteurs.len() as f64,
                (1.0, f64::INFINITY),
                "Le plan de capteurs doit avoir un nom non vide et au moins un capteur.",
            ));
        }
        let mut ids = Vec::with_capacity(capteurs.len());
        for c in &capteurs {
            match c {
                TypeCapteur::SondeResistive { id, x_m, y_m, .. } => {
                    if id.trim().is_empty() || !x_m.is_finite() || !y_m.is_finite() {
                        return Err(ErreurDomaine::new(
                            "PlanCapteurs::nouveau",
                            "SondeResistive",
                            *x_m,
                            (f64::NEG_INFINITY, f64::INFINITY),
                            "Chaque sonde résistive requiert un identifiant non vide et des coordonnées finies.",
                        ));
                    }
                    ids.push(id.as_str());
                }
                TypeCapteur::CapteurPressionWall { id, x_m, z_m } => {
                    if id.trim().is_empty() || !x_m.is_finite() || !z_m.is_finite() {
                        return Err(ErreurDomaine::new(
                            "PlanCapteurs::nouveau",
                            "CapteurPressionWall",
                            *x_m,
                            (f64::NEG_INFINITY, f64::INFINITY),
                            "Chaque capteur de pression requiert un identifiant non vide et des cotes finies.",
                        ));
                    }
                    ids.push(id.as_str());
                }
                TypeCapteur::BacFranchissement {
                    id,
                    x_m,
                    y_m,
                    largeur_m,
                } => {
                    if id.trim().is_empty()
                        || !x_m.is_finite()
                        || !y_m.is_finite()
                        || !largeur_m.is_finite()
                        || *largeur_m <= 0.0
                    {
                        return Err(ErreurDomaine::new(
                            "PlanCapteurs::nouveau",
                            "BacFranchissement.largeur_m",
                            *largeur_m,
                            (f64::MIN_POSITIVE, f64::INFINITY),
                            "Un bac de franchissement requiert un id valide, des cotes finies et largeur_m > 0.",
                        ));
                    }
                    ids.push(id.as_str());
                }
            }
        }
        let mut sorted = ids.clone();
        sorted.sort_unstable();
        sorted.dedup();
        if sorted.len() != ids.len() {
            return Err(ErreurDomaine::new(
                "PlanCapteurs::nouveau",
                "unicite identifiants",
                ids.len() as f64,
                (sorted.len() as f64, sorted.len() as f64),
                "Les identifiants des capteurs du plan doivent être uniques.",
            ));
        }
        Ok(Self { nom, capteurs })
    }

    /// Construit un plan 1D colinéaire (`y = 0`) à partir d'un vecteur arbitraire `N >= 3` de positions `x_m`.
    pub fn depuis_sondes_1d(nom: impl Into<String>, xs_m: &[f64]) -> Result<Self, ErreurDomaine> {
        if xs_m.len() < 3 {
            return Err(ErreurDomaine::new(
                "PlanCapteurs::depuis_sondes_1d",
                "nb_sondes",
                xs_m.len() as f64,
                (3.0, f64::INFINITY),
                "Un plan de sondes dynamique requiert au moins N >= 3 sondes résistives.",
            ));
        }
        let capteurs = xs_m
            .iter()
            .enumerate()
            .map(|(i, &x_m)| TypeCapteur::SondeResistive {
                id: format!("S{}", i + 1),
                x_m,
                y_m: 0.0,
                role: if i + 1 == xs_m.len() {
                    RoleSonde::PiedOuvrage
                } else {
                    RoleSonde::IncidentReflechi
                },
            })
            .collect();
        Self::nouveau(nom, capteurs)
    }

    /// Génère un préréglage de plan d'instrumentation adapté aux dimensions d'un [`Bassin`].
    pub fn preset(
        preset: PresetPlanCapteurs,
        bassin: &Bassin,
        x_ouvrage_m: f64,
    ) -> Result<Self, ErreurDomaine> {
        if !bassin.est_valide() || !x_ouvrage_m.is_finite() || x_ouvrage_m <= 1.0 || x_ouvrage_m > bassin.longueur_m {
            return Err(ErreurDomaine::new(
                "PlanCapteurs::preset",
                "x_ouvrage_m",
                x_ouvrage_m,
                (1.0, bassin.longueur_m),
                "x_ouvrage_m doit être fini et dans (1,0 ; L_bassin].",
            ));
        }
        let x_centre = (0.55 * x_ouvrage_m).max(0.8).min(x_ouvrage_m - 1.2);
        let demi_b = 0.25 * bassin.largeur_m;
        let capteurs = match preset {
            PresetPlanCapteurs::RampeCanal1D => vec![
                TypeCapteur::SondeResistive {
                    id: "S1-LARGE".into(),
                    x_m: (0.25 * x_ouvrage_m).max(0.5),
                    y_m: 0.0,
                    role: RoleSonde::LargeReference,
                },
                TypeCapteur::SondeResistive {
                    id: "S2-MF1".into(),
                    x_m: x_centre - 0.31,
                    y_m: 0.0,
                    role: RoleSonde::IncidentReflechi,
                },
                TypeCapteur::SondeResistive {
                    id: "S3-MF2".into(),
                    x_m: x_centre,
                    y_m: 0.0,
                    role: RoleSonde::IncidentReflechi,
                },
                TypeCapteur::SondeResistive {
                    id: "S4-MF3".into(),
                    x_m: x_centre + 0.53,
                    y_m: 0.0,
                    role: RoleSonde::IncidentReflechi,
                },
                TypeCapteur::SondeResistive {
                    id: "S5-PIED".into(),
                    x_m: (x_ouvrage_m - 0.35).max(x_centre + 0.8),
                    y_m: 0.0,
                    role: RoleSonde::PiedOuvrage,
                },
                TypeCapteur::BacFranchissement {
                    id: "BAC-01".into(),
                    x_m: (x_ouvrage_m + 0.35).min(bassin.longueur_m),
                    y_m: 0.0,
                    largeur_m: 0.30,
                },
            ],
            PresetPlanCapteurs::ReseauOblique2D => vec![
                TypeCapteur::SondeResistive {
                    id: "OBL-1".into(),
                    x_m: x_centre - 0.43,
                    y_m: -0.35 * demi_b,
                    role: RoleSonde::Oblique2D,
                },
                TypeCapteur::SondeResistive {
                    id: "OBL-2".into(),
                    x_m: x_centre - 0.11,
                    y_m: 0.0,
                    role: RoleSonde::Oblique2D,
                },
                TypeCapteur::SondeResistive {
                    id: "OBL-3".into(),
                    x_m: x_centre + 0.29,
                    y_m: 0.35 * demi_b,
                    role: RoleSonde::Oblique2D,
                },
                TypeCapteur::SondeResistive {
                    id: "OBL-4".into(),
                    x_m: x_centre + 0.67,
                    y_m: -0.18 * demi_b,
                    role: RoleSonde::Oblique2D,
                },
                TypeCapteur::SondeResistive {
                    id: "OBL-5-PIED".into(),
                    x_m: (x_ouvrage_m - 0.30).max(x_centre + 0.9),
                    y_m: 0.12 * demi_b,
                    role: RoleSonde::PiedOuvrage,
                },
                TypeCapteur::BacFranchissement {
                    id: "BAC-OBL".into(),
                    x_m: (x_ouvrage_m + 0.35).min(bassin.longueur_m),
                    y_m: 0.0,
                    largeur_m: 0.40,
                },
            ],
            PresetPlanCapteurs::ProfilMusoir => vec![
                TypeCapteur::SondeResistive {
                    id: "MUS-LARGE".into(),
                    x_m: (0.25 * x_ouvrage_m).max(0.5),
                    y_m: 0.0,
                    role: RoleSonde::LargeReference,
                },
                TypeCapteur::SondeResistive {
                    id: "MUS-2".into(),
                    x_m: x_centre - 0.37,
                    y_m: 0.0,
                    role: RoleSonde::IncidentReflechi,
                },
                TypeCapteur::SondeResistive {
                    id: "MUS-3".into(),
                    x_m: x_centre,
                    y_m: 0.15 * demi_b,
                    role: RoleSonde::Oblique2D,
                },
                TypeCapteur::SondeResistive {
                    id: "MUS-4".into(),
                    x_m: x_centre + 0.47,
                    y_m: -0.15 * demi_b,
                    role: RoleSonde::Oblique2D,
                },
                TypeCapteur::SondeResistive {
                    id: "MUS-TETE".into(),
                    x_m: (x_ouvrage_m - 0.25).max(x_centre + 0.7),
                    y_m: 0.25 * demi_b,
                    role: RoleSonde::PiedOuvrage,
                },
                TypeCapteur::SondeResistive {
                    id: "MUS-ABRI".into(),
                    x_m: (x_ouvrage_m + 0.25).min(bassin.longueur_m - 0.2),
                    y_m: 0.40 * demi_b,
                    role: RoleSonde::Libre,
                },
                TypeCapteur::CapteurPressionWall {
                    id: "P-MUS".into(),
                    x_m: x_ouvrage_m,
                    z_m: 0.0,
                },
                TypeCapteur::BacFranchissement {
                    id: "BAC-MUS".into(),
                    x_m: (x_ouvrage_m + 0.40).min(bassin.longueur_m),
                    y_m: 0.0,
                    largeur_m: 0.35,
                },
            ],
            PresetPlanCapteurs::MixteCaisson => vec![
                TypeCapteur::SondeResistive {
                    id: "CAI-1".into(),
                    x_m: x_centre - 0.41,
                    y_m: 0.0,
                    role: RoleSonde::IncidentReflechi,
                },
                TypeCapteur::SondeResistive {
                    id: "CAI-2".into(),
                    x_m: x_centre,
                    y_m: 0.0,
                    role: RoleSonde::IncidentReflechi,
                },
                TypeCapteur::SondeResistive {
                    id: "CAI-3".into(),
                    x_m: x_centre + 0.59,
                    y_m: 0.0,
                    role: RoleSonde::IncidentReflechi,
                },
                TypeCapteur::SondeResistive {
                    id: "CAI-4-PAROI".into(),
                    x_m: (x_ouvrage_m - 0.20).max(x_centre + 0.8),
                    y_m: 0.0,
                    role: RoleSonde::PiedOuvrage,
                },
                TypeCapteur::CapteurPressionWall {
                    id: "P-BASE".into(),
                    x_m: x_ouvrage_m,
                    z_m: -0.5 * bassin.profondeur_modele(),
                },
                TypeCapteur::CapteurPressionWall {
                    id: "P-SWL".into(),
                    x_m: x_ouvrage_m,
                    z_m: 0.0,
                },
                TypeCapteur::CapteurPressionWall {
                    id: "P-CRETE".into(),
                    x_m: x_ouvrage_m,
                    z_m: 0.25 * bassin.profondeur_modele(),
                },
                TypeCapteur::BacFranchissement {
                    id: "BAC-CAI".into(),
                    x_m: (x_ouvrage_m + 0.35).min(bassin.longueur_m),
                    y_m: 0.0,
                    largeur_m: 0.30,
                },
            ],
        };
        let label = match preset {
            PresetPlanCapteurs::RampeCanal1D => "Rampe 1D (5 sondes + bac)",
            PresetPlanCapteurs::ReseauOblique2D => "Réseau oblique 2D (5 sondes + bac)",
            PresetPlanCapteurs::ProfilMusoir => "Profil musoir (6 sondes + pression + bac)",
            PresetPlanCapteurs::MixteCaisson => "Mixte caisson (4 sondes + 3 pressions + bac)",
        };
        Self::nouveau(label, capteurs)
    }

    /// Extrait toutes les sondes résistives `(id, x_m, y_m, role)`.
    #[must_use]
    pub fn sondes_resistives(&self) -> Vec<(&str, f64, f64, RoleSonde)> {
        self.capteurs
            .iter()
            .filter_map(|c| match c {
                TypeCapteur::SondeResistive { id, x_m, y_m, role } => {
                    Some((id.as_str(), *x_m, *y_m, *role))
                }
                _ => None,
            })
            .collect()
    }

    /// Extrait les positions longitudinales `x_m` des sondes résistives.
    #[must_use]
    pub fn positions_x_resistives(&self) -> Vec<f64> {
        self.sondes_resistives()
            .into_iter()
            .map(|(_, x, _, _)| x)
            .collect()
    }

    /// Extrait les coordonnées 2D `(x_m, y_m)` des sondes résistives.
    #[must_use]
    pub fn coordonnees_resistives(&self) -> Vec<(f64, f64)> {
        self.sondes_resistives()
            .into_iter()
            .map(|(_, x, y, _)| (x, y))
            .collect()
    }

    /// Nombre de sondes résistives présentes dans le plan.
    #[must_use]
    pub fn nb_sondes_resistives(&self) -> usize {
        self.capteurs
            .iter()
            .filter(|c| matches!(c, TypeCapteur::SondeResistive { .. }))
            .count()
    }

    /// Échantillonne le champ synthétique sur l'ensemble des sondes résistives du plan.
    pub fn echantillonner_champ(
        &self,
        champ: &ChampHoule,
        duree_s: f64,
    ) -> Result<RelevePlanCapteurs, ErreurDomaine> {
        if !duree_s.is_finite() || duree_s <= 0.0 {
            return Err(ErreurDomaine::new(
                "PlanCapteurs::echantillonner_champ",
                "duree_s",
                duree_s,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "La durée d'échantillonnage doit être > 0 et finie.",
            ));
        }
        let coords = self.coordonnees_resistives();
        if coords.len() < 3 {
            return Err(ErreurDomaine::new(
                "PlanCapteurs::echantillonner_champ",
                "nb_sondes_resistives",
                coords.len() as f64,
                (3.0, f64::INFINITY),
                "L'échantillonnage multi-sondes requiert au moins 3 sondes résistives.",
            ));
        }

        let n_t = 240usize;
        let dt = duree_s / (n_t as f64);
        let mut sondes = Vec::with_capacity(coords.len());
        for (x_m, y_m) in coords {
            let mut somme = 0.0;
            let mut somme2 = 0.0;
            for j in 0..n_t {
                let eta = champ.elevation(x_m, y_m, (j as f64) * dt);
                somme += eta;
                somme2 += eta * eta;
            }
            let moy = somme / (n_t as f64);
            let var = (somme2 / (n_t as f64) - moy * moy).max(0.0);
            sondes.push(ReleveSonde {
                x_m,
                y_m,
                hm0_mesure_m: 4.0 * var.sqrt(),
                amplitude_env_m: champ.amplitude_temporelle(x_m, y_m),
            });
        }

        let lambda_pic = champ
            .composantes
            .iter()
            .max_by(|a, b| a.amplitude.total_cmp(&b.amplitude))
            .map_or(4.5, |c| std::f64::consts::TAU / c.k);
        let l = champ.longueur;
        let x_debut = (l - 0.9 * lambda_pic).max(0.05);
        let span = (l - x_debut).max(0.5);
        let mut a_min = f64::INFINITY;
        let mut a_max = 0.0_f64;
        for i in 0..=200 {
            let x = x_debut + span * (i as f64 / 200.0);
            let a = champ.amplitude_temporelle(x, 0.0);
            a_min = a_min.min(a);
            a_max = a_max.max(a);
        }
        let kr_estime = if a_max + a_min > 1e-12 {
            ((a_max - a_min) / (a_max + a_min)).clamp(0.0, 1.0)
        } else {
            0.0
        };

        let nb_capteurs_pression = self
            .capteurs
            .iter()
            .filter(|c| matches!(c, TypeCapteur::CapteurPressionWall { .. }))
            .count();
        let nb_bacs_franchissement = self
            .capteurs
            .iter()
            .filter(|c| matches!(c, TypeCapteur::BacFranchissement { .. }))
            .count();

        Ok(RelevePlanCapteurs {
            nom: self.nom.clone(),
            sondes,
            nb_capteurs_pression,
            nb_bacs_franchissement,
            kr_estime,
        })
    }
}

/// Bilan de conditionnement matriciel (`Zelt & Skjelbreia 1992`) pour un réseau de `N >= 3` sondes.
#[derive(Debug, Clone, PartialEq)]
pub struct BilanConditionnementSondes {
    /// Nombre de sondes résistives analysées (`N >= 3`).
    pub nb_sondes: usize,
    /// Angle d'obliquité considéré (`beta_deg`, `k_x = k·cos β`).
    pub beta_deg: f64,
    /// Minimum sur la bande du déterminant normalisé `det(M) / N² = (2/N²)·Σ_{p<q} sin²(k_x Δx_pq)`.
    pub det_norm_min: f64,
    /// Moyenne sur la bande du déterminant normalisé `det(M) / N²`.
    pub det_norm_moy: f64,
    /// Fréquences échantillonnées dans la bande `[f_min, f_max]` (Hz).
    pub frequences_testees_hz: Vec<f64>,
    /// Fréquences où `det(M) / N² < 10⁻³` (pièges `k_x·Δx ≈ nπ`).
    pub frequences_singulieres_hz: Vec<f64>,
    /// Paires `(i, j, min sin²(k_x Δx_ij))` quasi-singulières (`min sin² < 0.02`).
    pub paires_quasi_singulieres: Vec<(usize, usize, f64)>,
    /// `true` si la majorité ou la bande contient des fréquences non singulières (`det_norm_moy >= 1e-3`).
    pub est_exploitable: bool,
    /// `true` si aucune fréquence testée n'est singulière (`det_norm_min >= 1e-3`).
    pub sans_singularite: bool,
}

/// Vérifie le conditionnement d'un vecteur de positions `x_m` (`N >= 3`) sur une bande `[f_min, f_max]`.
pub fn verifier_conditionnement_positions(
    positions_x_m: &[f64],
    profondeur_m: f64,
    f_min_hz: f64,
    f_max_hz: f64,
    beta_deg: f64,
    n_freq: usize,
) -> Result<BilanConditionnementSondes, ErreurDomaine> {
    let n = positions_x_m.len();
    if n < 3 {
        return Err(ErreurDomaine::new(
            "verifier_conditionnement_positions",
            "nb_sondes",
            n as f64,
            (3.0, f64::INFINITY),
            "La vérification de conditionnement requiert au moins N >= 3 sondes.",
        ));
    }
    if !profondeur_m.is_finite() || profondeur_m <= 0.0 {
        return Err(ErreurDomaine::new(
            "verifier_conditionnement_positions",
            "profondeur_m",
            profondeur_m,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La profondeur d'eau doit être > 0 et finie.",
        ));
    }
    if !f_min_hz.is_finite() || !f_max_hz.is_finite() || f_min_hz <= 0.0 || f_max_hz <= f_min_hz || n_freq == 0 {
        return Err(ErreurDomaine::new(
            "verifier_conditionnement_positions",
            "bande frequentielle",
            f_min_hz,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "La bande [f_min_hz, f_max_hz] doit vérifier 0 < f_min < f_max avec n_freq >= 1.",
        ));
    }
    if !beta_deg.is_finite() || beta_deg.abs() >= 90.0 {
        return Err(ErreurDomaine::new(
            "verifier_conditionnement_positions",
            "beta_deg",
            beta_deg,
            (-89.9999, 89.9999),
            "L'incidence |beta_deg| doit être < 90° et finie.",
        ));
    }
    for &x in positions_x_m {
        if !x.is_finite() {
            return Err(ErreurDomaine::new(
                "verifier_conditionnement_positions",
                "positions_x_m",
                x,
                (f64::NEG_INFINITY, f64::INFINITY),
                "Toutes les positions de sondes doivent être finies.",
            ));
        }
    }

    let cos_b = beta_deg.to_radians().cos();
    let nf = n as f64;
    let inv_n2 = 1.0 / (nf * nf);
    let mut freqs = Vec::with_capacity(n_freq);
    let mut singulieres = Vec::new();
    let mut det_min = f64::INFINITY;
    let mut det_sum = 0.0_f64;

    let mut min_sin2_paire = Vec::new();
    for i in 0..n {
        for j in (i + 1)..n {
            min_sin2_paire.push((i, j, f64::INFINITY));
        }
    }

    for idx in 0..n_freq {
        let f = if n_freq == 1 {
            0.5 * (f_min_hz + f_max_hz)
        } else {
            f_min_hz + (f_max_hz - f_min_hz) * (idx as f64) / ((n_freq - 1) as f64)
        };
        let k = resoudre_k(1.0 / f, profondeur_m)?;
        let kx = k * cos_b;

        let mut sum_sin2 = 0.0_f64;
        let mut p_idx = 0usize;
        for i in 0..n {
            for j in (i + 1)..n {
                let s = (kx * (positions_x_m[i] - positions_x_m[j])).sin();
                let s2 = s * s;
                sum_sin2 += s2;
                if s2 < min_sin2_paire[p_idx].2 {
                    min_sin2_paire[p_idx].2 = s2;
                }
                p_idx += 1;
            }
        }
        // Identité Zelt & Skjelbreia (W_p = 1) : det(M) = 2 * Σ_{p<q} sin²(kx * Δx_pq)
        let det_norm = 2.0 * sum_sin2 * inv_n2;
        det_min = det_min.min(det_norm);
        det_sum += det_norm;
        freqs.push(f);
        if det_norm < 1e-3 {
            singulieres.push(f);
        }
    }

    let det_moy = det_sum / (n_freq as f64);
    let paires_quasi_singulieres = min_sin2_paire
        .into_iter()
        .filter(|&(_, _, s2)| s2 < 0.02)
        .collect();

    let sans_singularite = singulieres.is_empty();
    let est_exploitable = singulieres.len() < freqs.len() && det_moy >= 1e-3;
    Ok(BilanConditionnementSondes {
        nb_sondes: n,
        beta_deg,
        det_norm_min: det_min,
        det_norm_moy: det_moy,
        frequences_testees_hz: freqs,
        frequences_singulieres_hz: singulieres,
        paires_quasi_singulieres,
        est_exploitable,
        sans_singularite,
    })
}

/// Vérifie le conditionnement d'un [`PlanCapteurs`] sur sa bande fréquentielle de travail (`N >= 3`).
pub fn verifier_conditionnement_sondes(
    plan: &PlanCapteurs,
    profondeur_m: f64,
    f_min_hz: f64,
    f_max_hz: f64,
    beta_deg: f64,
    n_freq: usize,
) -> Result<BilanConditionnementSondes, ErreurDomaine> {
    let xs = plan.positions_x_resistives();
    verifier_conditionnement_positions(&xs, profondeur_m, f_min_hz, f_max_hz, beta_deg, n_freq)
}

/// Séparation incident / réfléchi monochromatique sur [`PlanCapteurs`] (`N >= 3`) en présence
/// d'obliquité `beta_deg`, avec contrôle préalable de singularité `Zelt & Skjelbreia (1992)`.
///
/// Pour des sondes 2D `(x_p, y_p)` en convention phaseur `e^{+iωt}` (`η(x,y,t) = Re{η_hat·e^{+iωt}}`
/// avec `η_hat = exp(-i·k_y·y)[A_I·exp(-i·k_x·x) + A_R·exp(+i·k_x·x)]`), compense automatiquement la
/// phase transversale par multiplication par `exp(+i·k·sin(β)·y_p)` avant résolution 1D selon `k_x = k·cos(β)`.
pub fn separer_ondes_multi_sondes(
    plan: &PlanCapteurs,
    eta_chapeaux: &[Complexe],
    poids_opt: Option<&[f64]>,
    periode_s: f64,
    profondeur_m: f64,
    beta_deg: f64,
) -> Result<ResultatDecompositionSondes, ErreurDomaine> {
    let coords = plan.coordonnees_resistives();
    let n = coords.len();
    if n < 3 {
        return Err(ErreurDomaine::new(
            "separer_ondes_multi_sondes",
            "nb_sondes_resistives",
            n as f64,
            (3.0, f64::INFINITY),
            "La séparation multi-sondes Option A requiert N >= 3 sondes résistives.",
        ));
    }
    if eta_chapeaux.len() != n {
        return Err(ErreurDomaine::new(
            "separer_ondes_multi_sondes",
            "eta_chapeaux.len()",
            eta_chapeaux.len() as f64,
            (n as f64, n as f64),
            "Le nombre de coefficients complexes doit égaler le nombre de sondes résistives.",
        ));
    }
    if !beta_deg.is_finite() || beta_deg.abs() >= 90.0 {
        return Err(ErreurDomaine::new(
            "separer_ondes_multi_sondes",
            "beta_deg",
            beta_deg,
            (-89.9999, 89.9999),
            "L'incidence |beta_deg| doit être < 90° et finie.",
        ));
    }
    let f = 1.0 / periode_s;
    let k = resoudre_k(periode_s, profondeur_m)?;
    let br = beta_deg.to_radians();
    let k_x = k * br.cos();
    let k_y = k * br.sin();

    // Garde préalable sur espacements singuliers (sin²(k_x Δx_pq) / det(M)/N² < 1e-3)
    let xs: Vec<f64> = coords.iter().map(|&(x, _)| x).collect();
    let cond = verifier_conditionnement_positions(&xs, profondeur_m, f * 0.9999, f * 1.0001, beta_deg, 1)?;
    if !cond.sans_singularite {
        return Err(ErreurDomaine::new(
            "separer_ondes_multi_sondes",
            "det(M)/N^2",
            cond.det_norm_min,
            (1e-3, 1.0),
            "Configuration de sondes quasi-singulière à cette fréquence (espacements proches de n·L/(2 cos β)).",
        ));
    }

    // Compensation de phase transversale exacte exp(+i·k_y·y_p) en convention e^{+iωt}
    let dephased: Vec<Complexe> = coords
        .iter()
        .zip(eta_chapeaux.iter())
        .map(|(&(_, y), &eta)| eta.mul(Complexe::from_polar(1.0, k_y * y)))
        .collect();

    decomposition_multi_sondes(&xs, &dephased, poids_opt, k_x)
}

/// Séparation fréquentielle multi-sondes sur un [`PlanCapteurs`] sous angle d'attaque `beta_deg`
/// (avec vérification préalable de conditionnement et déphasage transversal 2D).
pub fn separer_spectre_plan_capteurs(
    plan: &PlanCapteurs,
    dt_s: f64,
    eta_series: &[Vec<f64>],
    water_depth_m: f64,
    beta_deg: f64,
    f_min_hz: Option<f64>,
    f_max_hz: Option<f64>,
) -> Result<SeparationMansardFunke, ErreurDomaine> {
    let coords = plan.coordonnees_resistives();
    let m = coords.len();
    if m < 3 {
        return Err(ErreurDomaine::new(
            "separer_spectre_plan_capteurs",
            "nb_sondes_resistives",
            m as f64,
            (3.0, f64::INFINITY),
            "Il faut au moins N >= 3 sondes résistives dans le PlanCapteurs.",
        ));
    }
    if !beta_deg.is_finite() || beta_deg.abs() >= 90.0 {
        return Err(ErreurDomaine::new(
            "separer_spectre_plan_capteurs",
            "beta_deg",
            beta_deg,
            (-89.9999, 89.9999),
            "L'incidence |beta_deg| doit être < 90° et finie.",
        ));
    }
    if eta_series.len() != m || eta_series[0].len() < 16 || !dt_s.is_finite() || dt_s <= 0.0 {
        return Err(ErreurDomaine::new(
            "separer_spectre_plan_capteurs",
            "eta_series / dt_s",
            eta_series.len() as f64,
            (m as f64, m as f64),
            "Séries temporelles incohérentes avec le plan de sondes ou dt_s invalide.",
        ));
    }
    let n = eta_series[0].len();
    let nyquist = 0.5 / dt_s;
    let f_min = f_min_hz.unwrap_or(0.05).max(1.0 / ((n as f64) * dt_s));
    let f_max = f_max_hz
        .unwrap_or((nyquist * 0.9).min(5.0))
        .min(nyquist * 0.999);

    let cond = verifier_conditionnement_sondes(plan, water_depth_m, f_min, f_max, beta_deg, 16)?;
    if !cond.est_exploitable {
        return Err(ErreurDomaine::new(
            "separer_spectre_plan_capteurs",
            "det_norm_moy",
            cond.det_norm_moy,
            (1e-3, 1.0),
            "Réseau de sondes singulier sur l'ensemble de la bande fréquentielle.",
        ));
    }

    // Projette x_eff = x * cos(beta) quand toutes les sondes ont y_m == 0 ou
    // délègue bin par bin via Zelt & Skjelbreia avec déphasage k_y * y_m si réseau 2D.
    let all_y_zero = coords.iter().all(|&(_, y)| y.abs() < 1e-12);
    if all_y_zero {
        let cos_b = beta_deg.to_radians().cos();
        let x_proj: Vec<f64> = coords.iter().map(|&(x, _)| x * cos_b).collect();
        return separer_mansard_funke(
            &x_proj,
            dt_s,
            eta_series,
            water_depth_m,
            Some(f_min),
            Some(f_max),
        )
        .map_err(|_| {
            ErreurDomaine::new(
                "separer_spectre_plan_capteurs",
                "mansard_funke",
                f_min,
                (f_min, f_max),
                "Séparation spectrale Mansard & Funke refusée sur les paramètres fournis.",
            )
        });
    }

    // Cas général 2D oblique : séparation fréquentielle Zelt & Skjelbreia bin par bin
    // en déphasant chaque sonde p de exp(-i * k_y * y_p) sur le spectre complexe.
    for (idx, s) in eta_series.iter().enumerate() {
        if s.len() != n || s.iter().any(|v| !v.is_finite()) {
            return Err(ErreurDomaine::new(
                "separer_spectre_plan_capteurs",
                "eta_series",
                idx as f64,
                (0.0, m as f64),
                "Toutes les séries doivent avoir même longueur finie.",
            ));
        }
    }

    let df = 1.0 / ((n as f64) * dt_s);
    let wk = kaiser_window(n, 4.2);
    let wt = tukey_window(n, 0.10);
    let s2_k: f64 = wk.iter().map(|&w| w * w).sum();
    let s2_t: f64 = wt.iter().map(|&w| w * w).sum();
    let scale_k = 1.0 / ((n as f64) * s2_k).sqrt();
    let scale_t = 1.0 / ((n as f64) * s2_t).sqrt();

    let mut ffts_k = Vec::with_capacity(m);
    let mut ffts_t = Vec::with_capacity(m);
    for s in eta_series {
        let mean = s.iter().sum::<f64>() / (n as f64);
        let sig_k: Vec<f64> = s.iter().zip(wk.iter()).map(|(&v, &w)| (v - mean) * w).collect();
        let sig_t: Vec<f64> = s.iter().zip(wt.iter()).map(|(&v, &w)| (v - mean) * w).collect();
        ffts_k.push(dft_real_exact(&sig_k));
        ffts_t.push(dft_real_exact(&sig_t));
    }

    let x0 = coords[0].0;
    let dx: Vec<f64> = coords.iter().map(|&(x, _)| x - x0).collect();
    let dy: Vec<f64> = coords.iter().map(|&(_, y)| y - coords[0].1).collect();
    let br = beta_deg.to_radians();
    let cos_b = br.cos();
    let sin_b = br.sin();

    let mut freqs_hz = Vec::new();
    let mut s_inc = Vec::new();
    let mut s_ref = Vec::new();
    let mut singular_masked_bins = Vec::new();
    let mut e_tot_k = 0.0_f64;
    let mut e_tot_t = 0.0_f64;

    for q in 1..(n / 2) {
        let f = (q as f64) * df;
        if f < f_min || f > f_max {
            continue;
        }
        let Ok(k) = resoudre_k(1.0 / f, water_depth_m) else {
            continue;
        };
        let kx = k * cos_b;
        let ky = k * sin_b;
        let out_idx = freqs_hz.len();
        freqs_hz.push(f);

        let eta_k: Vec<Complexe> = (0..m)
            .map(|p| {
                // Passage η = Re{ C * exp(-iωt) } avec C = conj(DFT)/N, déphasé de exp(-i*ky*dy_p)
                let c = ffts_k[p][q].conj().scale(scale_k);
                Complexe::new(c.re, c.im).mul(Complexe::from_polar(1.0, -ky * dy[p]))
            })
            .collect();

        // Convention decomposition_multi_sondes : η_p = A_I * exp(-i kx x) + A_R * exp(+i kx x)
        // or notre champ a A_I * exp(+i kx x) + A_R * exp(-i kx x) => passer conj(eta_k)
        let eta_k_conj: Vec<Complexe> = eta_k.iter().map(|c| c.conj()).collect();
        match decomposition_multi_sondes(&dx, &eta_k_conj, None, kx) {
            Ok(res) => {
                let ai2 = res.a_incident.norme2();
                let ar2 = res.a_reflechi.norme2();
                s_inc.push(2.0 * ai2 / df);
                s_ref.push(2.0 * ar2 / df);
                e_tot_k += 2.0 * (ai2 + ar2);

                let eta_t_conj: Vec<Complexe> = (0..m)
                    .map(|p| {
                        let c = ffts_t[p][q].conj().scale(scale_t);
                        Complexe::new(c.re, c.im)
                            .mul(Complexe::from_polar(1.0, -ky * dy[p]))
                            .conj()
                    })
                    .collect();
                if let Ok(rt) = decomposition_multi_sondes(&dx, &eta_t_conj, None, kx) {
                    e_tot_t += 2.0 * (rt.a_incident.norme2() + rt.a_reflechi.norme2());
                }
            }
            Err(_) => {
                singular_masked_bins.push(out_idx);
                s_inc.push(0.0);
                s_ref.push(0.0);
            }
        }
    }

    if freqs_hz.is_empty() {
        return Err(ErreurDomaine::new(
            "separer_spectre_plan_capteurs",
            "freqs_hz",
            0.0,
            (1.0, f64::INFINITY),
            "Aucun bin fréquentiel résolu dans la bande demandée.",
        ));
    }

    if e_tot_k > 1e-18 && e_tot_t > 0.0 {
        let fac = e_tot_t / e_tot_k;
        for v in &mut s_inc {
            *v *= fac;
        }
        for v in &mut s_ref {
            *v *= fac;
        }
    }

    let kr_f: Vec<f64> = s_inc
        .iter()
        .zip(s_ref.iter())
        .map(|(&si, &sr)| {
            if si > 1e-18 && sr.is_finite() {
                (sr / si).sqrt().clamp(0.0, 1.5)
            } else {
                0.0
            }
        })
        .collect();
    let m0_inc: f64 = s_inc.iter().sum::<f64>() * df;
    let m0_ref: f64 = s_ref.iter().sum::<f64>() * df;
    let peak_tot = s_inc
        .iter()
        .zip(s_ref.iter())
        .map(|(&si, &sr)| si + sr)
        .fold(0.0_f64, f64::max);
    let (mut m0_i_snr, mut m0_r_snr) = (0.0_f64, 0.0_f64);
    if peak_tot > 1e-18 {
        for (&si, &sr) in s_inc.iter().zip(s_ref.iter()) {
            if si + sr >= 0.15 * peak_tot {
                m0_i_snr += si * df;
                m0_r_snr += sr * df;
            }
        }
    }
    let kr_global = if m0_i_snr > 1e-18 {
        (m0_r_snr / m0_i_snr).sqrt().clamp(0.0, 1.5)
    } else {
        0.0
    };

    Ok(SeparationMansardFunke {
        freqs_hz,
        s_inc,
        s_ref,
        kr_f,
        kr_global,
        singular_masked_bins,
        hm0_inc_m: 4.0 * m0_inc.max(0.0).sqrt(),
        hm0_ref_m: 4.0 * m0_ref.max(0.0).sqrt(),
    })
}

/// Mesure synthétique d'une sonde à houle virtuelle en `(x_m, y_m)`.
#[derive(Debug, Clone, Copy)]
pub struct ReleveSonde {
    /// Abscisse dans la cuve (m modèle).
    pub x_m: f64,
    /// Ordonnée transversale (m modèle).
    pub y_m: f64,
    /// `Hm0` temporel mesuré sur le signal simulé `4·σ_η` (m modèle).
    pub hm0_mesure_m: f64,
    /// Amplitude d'enveloppe théorique (m modèle).
    pub amplitude_env_m: f64,
}

/// Batterie de 3 sondes virtuelles + estimation globale de réflexion `Kr`.
#[derive(Debug, Clone)]
pub struct BancSondes {
    /// Trois sondes virtuelles placées dans le canal.
    pub sondes: [ReleveSonde; 3],
    /// Coefficient de réflexion apparent `Kr = (A_max - A_min)/(A_max + A_min)` sur le profil.
    pub kr_estime: f64,
    /// Amplitude minimale le long de l'axe (nœud, m modèle).
    pub a_min_m: f64,
    /// Amplitude maximale le long de l'axe (ventre, m modèle).
    pub a_max_m: f64,
}

impl BancSondes {
    /// Échantillonne 3 sondes autour de `frac_centre` sur une fenêtre de durée `duree_s`.
    #[must_use]
    pub fn echantillonner(champ: &ChampHoule, frac_centre: f64, duree_s: f64) -> Self {
        let l = champ.longueur;
        let frac = frac_centre.clamp(0.1, 0.95);
        // Espacement asymétrique inspiré de la méthode à 3 sondes (Mansard & Funke).
        let xs = [
            (frac * l - 0.18).max(0.05),
            frac * l,
            (frac * l + 0.43).min(l - 0.05),
        ];
        let n_t = 240usize;
        let dt = duree_s.max(2.0) / n_t as f64;

        let mut releves = [ReleveSonde {
            x_m: 0.0,
            y_m: 0.0,
            hm0_mesure_m: 0.0,
            amplitude_env_m: 0.0,
        }; 3];

        for (idx, &x) in xs.iter().enumerate() {
            let mut somme = 0.0;
            let mut somme2 = 0.0;
            for j in 0..n_t {
                let eta = champ.elevation(x, 0.0, j as f64 * dt);
                somme += eta;
                somme2 += eta * eta;
            }
            let moy = somme / n_t as f64;
            let var = (somme2 / n_t as f64 - moy * moy).max(0.0);
            releves[idx] = ReleveSonde {
                x_m: x,
                y_m: 0.0,
                hm0_mesure_m: 4.0 * var.sqrt(),
                amplitude_env_m: champ.amplitude_temporelle(x, 0.0),
            };
        }

        // Zone cohérente devant la paroi réfléchissante x = L (≈ 0,9·λ_pic) :
        // sur un spectre JONSWAP, le clapotis reste fortement cohérent sur
        // ~1 longueur d'onde avant la paroi avant de se décorréler au large.
        let lambda_pic = champ
            .composantes
            .iter()
            .max_by(|a, b| a.amplitude.total_cmp(&b.amplitude))
            .map_or(4.5, |c| std::f64::consts::TAU / c.k);
        let x_debut = (l - 0.9 * lambda_pic).max(0.05);
        let span = (l - x_debut).max(0.5);

        let mut a_min = f64::INFINITY;
        let mut a_max = 0.0_f64;
        for i in 0..=200 {
            let x = x_debut + span * (i as f64 / 200.0);
            let a = champ.amplitude_temporelle(x, 0.0);
            a_min = a_min.min(a);
            a_max = a_max.max(a);
        }
        let kr = if a_max + a_min > 1e-12 {
            ((a_max - a_min) / (a_max + a_min)).clamp(0.0, 1.0)
        } else {
            0.0
        };

        Self {
            sondes: releves,
            kr_estime: kr,
            a_min_m: a_min,
            a_max_m: a_max,
        }
    }
}

/// Résultat de la confrontation entre une série mesurée (CSV sonde/capteur) et le jumeau.
#[derive(Debug, Clone)]
pub struct ConfrontationMesure {
    /// Nombre d'échantillons lus.
    pub nb_echantillons: usize,
    /// `Hm0` mesuré `4·σ_η` (m modèle).
    pub hm0_mesure_m: f64,
    /// `Hm0` simulé de référence (m modèle).
    pub hm0_simule_m: f64,
    /// Écart relatif `(mesure - simule) / simule` (sans dimension).
    pub ecart_relatif: f64,
    /// Conforme au critère Phase A de `PLAN_TEST_BASSIN.md` (`|ΔHm0| ≤ 3 %`).
    pub conforme_phase_a: bool,
}

impl ConfrontationMesure {
    /// Analyse une série temporelle CSV à 2 colonnes (`t, eta`) ou format `telemetry.csv`
    /// (`heaveM`), avec option d'unité en cm (`eta_en_cm = true`).
    pub fn depuis_csv(contenu: &str, hm0_simule_m: f64, eta_en_cm: bool) -> Result<Self, String> {
        let mut valeurs = Vec::new();
        let mut col_heave: Option<usize> = None;

        for (i, ligne) in contenu.lines().enumerate() {
            let l = ligne.trim();
            if l.is_empty() || l.starts_with('#') {
                continue;
            }
            let sep = if l.contains(';') { ';' } else { ',' };
            let champs: Vec<&str> = l.split(sep).map(str::trim).collect();
            if i == 0 {
                if let Some(pos) = champs
                    .iter()
                    .position(|h| h.eq_ignore_ascii_case("heaveM") || h.eq_ignore_ascii_case("eta_m") || h.eq_ignore_ascii_case("eta_cm"))
                {
                    col_heave = Some(pos);
                    continue;
                }
            }
            let idx = col_heave.unwrap_or(if champs.len() >= 2 { 1 } else { 0 });
            if let Some(cell) = champs.get(idx) {
                let norm = cell.replace(',', ".");
                if let Ok(v) = norm.parse::<f64>() {
                    if v.is_finite() {
                        valeurs.push(if eta_en_cm { v / 100.0 } else { v });
                    }
                }
            }
        }

        if valeurs.len() < 4 || !(hm0_simule_m.is_finite() && hm0_simule_m > 0.0) {
            return Err("Série CSV insuffisante (< 4 valeurs valides) ou Hm0 nul".into());
        }

        let n = valeurs.len() as f64;
        let moy = valeurs.iter().sum::<f64>() / n;
        let var = valeurs.iter().map(|&v| (v - moy) * (v - moy)).sum::<f64>() / n;
        let hm0_mes = 4.0 * var.sqrt();
        let ecart = (hm0_mes - hm0_simule_m) / hm0_simule_m;

        Ok(Self {
            nb_echantillons: valeurs.len(),
            hm0_mesure_m: hm0_mes,
            hm0_simule_m,
            ecart_relatif: ecart,
            conforme_phase_a: ecart.abs() <= 0.03,
        })
    }
}

/// Calcule le nombre de dommages `Sd = Ae / Dn50²` par intégration trapézoïdale/Simpson
/// de l'érosion positive `(z_T0 - z_Tfin).max(0.0)` suivant `PLAN_TEST_BASSIN.md` §2.2.
pub fn calculer_dommage_sd(
    profil_t0: &[(f64, f64)],
    profil_tfin: &[(f64, f64)],
    dn50_m: f64,
) -> Result<(f64, f64, f64), String> {
    if profil_t0.len() < 2 || profil_t0.len() != profil_tfin.len() || !(dn50_m.is_finite() && dn50_m > 0.0) {
        return Err("Profils T0/Tfin incohérents ou Dn50 invalide".into());
    }
    let mut ae = 0.0_f64;
    let mut e_max = 0.0_f64;
    for w in 0..(profil_t0.len() - 1) {
        let (x0, z0_t0) = profil_t0[w];
        let (x1, z1_t0) = profil_t0[w + 1];
        let (_, z0_tf) = profil_tfin[w];
        let (_, z1_tf) = profil_tfin[w + 1];
        let dx = (x1 - x0).abs();
        let d0 = (z0_t0 - z0_tf).max(0.0);
        let d1 = (z1_t0 - z1_tf).max(0.0);
        ae += 0.5 * (d0 + d1) * dx;
        e_max = e_max.max(d0).max(d1);
    }
    let sd = ae / (dn50_m * dn50_m);
    Ok((ae, sd, e_max))
}

/// Direction de conversion pour la similitude de Froude.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SensFroude {
    /// Prototype (nature) vers Modèle réduit.
    PrototypeVersModele,
    /// Modèle réduit vers Prototype (nature).
    ModeleVersPrototype,
}

/// Grandeurs converties de manière bidirectionnelle selon la similitude de Froude.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ConversionFroude {
    /// Facteur d'échelle géométrique `λ_L = modèle / prototype` (`< 1`).
    pub lambda_l: f64,
    /// Facteur d'échelle temporelle `λ_t = √λ_L`.
    pub lambda_t: f64,
    /// Facteur d'échelle de débit linéique `λ_q = λ_L^1,5`.
    pub lambda_q: f64,
    /// Facteur d'échelle de masse `λ_M = λ_L^3` (à masse volumique identique).
    pub lambda_m: f64,
    /// Hauteur significative modèle (m).
    pub hm0_modele_m: f64,
    /// Hauteur significative prototype (m).
    pub hm0_prototype_m: f64,
    /// Période de pic modèle (s).
    pub tp_modele_s: f64,
    /// Période de pic prototype (s).
    pub tp_prototype_s: f64,
    /// Débit linéique modèle (m³/s/m).
    pub q_modele_m3_s_m: Option<f64>,
    /// Débit linéique prototype (m³/s/m).
    pub q_prototype_m3_s_m: Option<f64>,
    /// Masse de bloc modèle (kg).
    pub masse_modele_kg: Option<f64>,
    /// Masse de bloc prototype (kg).
    pub masse_prototype_kg: Option<f64>,
}

impl ConversionFroude {
    /// Convertit un état de mer (et optionnellement débit linéique `q` et masse `M`)
    /// de manière bidirectionnelle (`Prototype <-> Modèle`) selon la loi de Froude.
    pub fn convertir(
        bassin: &Bassin,
        sens: SensFroude,
        hm0_m: f64,
        tp_s: f64,
        q_m3_s_m: Option<f64>,
        masse_kg: Option<f64>,
    ) -> Result<Self, String> {
        if !(hm0_m.is_finite() && hm0_m > 0.0 && tp_s.is_finite() && tp_s > 0.0) {
            return Err("hm0_m et tp_s doivent être finis et > 0".to_string());
        }
        if let Some(q) = q_m3_s_m {
            if !(q.is_finite() && q >= 0.0) {
                return Err("q_m3_s_m doit être fini et >= 0".to_string());
            }
        }
        if let Some(m) = masse_kg {
            if !(m.is_finite() && m >= 0.0) {
                return Err("masse_kg doit être fini et >= 0".to_string());
            }
        }

        let lambda_l = bassin.lambda();
        let lambda_t = lambda_l.sqrt();
        let lambda_q = lambda_l.powf(1.5);
        let lambda_m = lambda_l.powi(3);

        let (hm0_mod, hm0_pro, tp_mod, tp_pro, q_mod, q_pro, m_mod, m_pro) = match sens {
            SensFroude::PrototypeVersModele => (
                hm0_m * lambda_l,
                hm0_m,
                tp_s * lambda_t,
                tp_s,
                q_m3_s_m.map(|q| q * lambda_q),
                q_m3_s_m,
                masse_kg.map(|m| m * lambda_m),
                masse_kg,
            ),
            SensFroude::ModeleVersPrototype => (
                hm0_m,
                hm0_m / lambda_l,
                tp_s,
                tp_s / lambda_t,
                q_m3_s_m,
                q_m3_s_m.map(|q| q / lambda_q),
                masse_kg,
                masse_kg.map(|m| m / lambda_m),
            ),
        };

        Ok(Self {
            lambda_l,
            lambda_t,
            lambda_q,
            lambda_m,
            hm0_modele_m: hm0_mod,
            hm0_prototype_m: hm0_pro,
            tp_modele_s: tp_mod,
            tp_prototype_s: tp_pro,
            q_modele_m3_s_m: q_mod,
            q_prototype_m3_s_m: q_pro,
            masse_modele_kg: m_mod,
            masse_prototype_kg: m_pro,
        })
    }
}

/// Résultat de la séparation fréquentielle Incidente / Réfléchie par **Mansard & Funke (1980)**
/// sur `3+` sondes alignées en canal à houle.
#[derive(Debug, Clone)]
pub struct SeparationMansardFunke {
    /// Fréquences analysées (Hz).
    pub freqs_hz: Vec<f64>,
    /// Densité spectrale incidente `S_inc(f)` (m²/Hz).
    pub s_inc: Vec<f64>,
    /// Densité spectrale réfléchie `S_ref(f)` (m²/Hz).
    pub s_ref: Vec<f64>,
    /// Coefficient de réflexion spectral `Kr(f) = √(S_ref / S_inc)`.
    pub kr_f: Vec<f64>,
    /// Coefficient de réflexion global énergétique `Kr = √(m0_ref / m0_inc)`.
    pub kr_global: f64,
    /// Indices (base 0 dans `freqs_hz`) masqués pour cause de singularité `k·Δx ≈ nπ`.
    pub singular_masked_bins: Vec<usize>,
    /// Hauteur significative incidente `Hm0,inc = 4·√m0_inc` (m).
    pub hm0_inc_m: f64,
    /// Hauteur significative réfléchie `Hm0,ref = 4·√m0_ref` (m).
    pub hm0_ref_m: f64,
}

/// Résidus et verdict d'étalonnage phase-résolu Phase A (`±3 %`).
#[derive(Debug, Clone, Copy)]
pub struct ResidusCalibration {
    /// Erreur quadratique moyenne temporelle (m) entre signal mesuré et jumeau recalé.
    pub rmse_m: f64,
    /// Écart relatif sur `Hm0` incident par rapport à la consigne (%).
    pub delta_hm0_pct: f64,
    /// Écart relatif sur `Tp` mesuré par rapport à la consigne (%).
    pub delta_tp_pct: f64,
    /// `true` si `|ΔHm0 %| ≤ 3,0` ET `|ΔTp %| ≤ 3,0`.
    pub within_3pct: bool,
}

/// Résultat complet d'un recalage phase-résolu du jumeau numérique sur essais multi-sondes.
#[derive(Debug, Clone)]
pub struct ResultatCalibrationJumeau {
    /// Vecteur temps (s).
    pub time_s: Vec<f64>,
    /// Série mesurée à la sonde de référence `x_0` (m).
    pub measured_eta: Vec<f64>,
    /// Reconstruction phase-résolue multi-sondes en `x_0` (m).
    pub reconstructed_eta: Vec<f64>,
    /// Série simulée par le jumeau numérique recalé en `x_0` (m).
    pub simulated_eta: Vec<f64>,
    /// Métriques résiduelles et verdict `±3 %`.
    pub residuals: ResidusCalibration,
    /// Coefficient de réflexion calibré `Kr ∈ [0 ; 1]`.
    pub calibrated_kr: f64,
    /// Résultat spectral Mansard & Funke associé.
    pub mansard_funke: SeparationMansardFunke,
}

/// Complexe double précision minimal pour la FFT et les moindres carrés de Mansard & Funke.
#[derive(Debug, Clone, Copy, Default)]
struct Cpx {
    re: f64,
    im: f64,
}

impl Cpx {
    #[inline]
    fn new(re: f64, im: f64) -> Self {
        Self { re, im }
    }

    #[inline]
    fn from_polar(r: f64, theta: f64) -> Self {
        Self {
            re: r * theta.cos(),
            im: r * theta.sin(),
        }
    }

    #[inline]
    fn conj(self) -> Self {
        Self {
            re: self.re,
            im: -self.im,
        }
    }

    #[inline]
    fn norm_sq(self) -> f64 {
        self.re * self.re + self.im * self.im
    }

    #[inline]
    fn add(self, o: Self) -> Self {
        Self {
            re: self.re + o.re,
            im: self.im + o.im,
        }
    }

    #[inline]
    fn sub(self, o: Self) -> Self {
        Self {
            re: self.re - o.re,
            im: self.im - o.im,
        }
    }

    #[inline]
    fn mul(self, o: Self) -> Self {
        Self {
            re: self.re * o.re - self.im * o.im,
            im: self.re * o.im + self.im * o.re,
        }
    }

    #[inline]
    fn scale(self, s: f64) -> Self {
        Self {
            re: self.re * s,
            im: self.im * s,
        }
    }
}

/// Transformée de Fourier rapide en-place sur une longueur puissance de 2 (`Cooley-Tukey` radix-2).
fn fft_radix2_inplace(buf: &mut [Cpx], inverse: bool) {
    let n = buf.len();
    debug_assert!(n.is_power_of_two());
    let mut j = 0usize;
    for i in 1..n {
        let mut bit = n >> 1;
        while (j & bit) != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            buf.swap(i, j);
        }
    }

    let sign = if inverse { 1.0 } else { -1.0 };
    let mut len = 2usize;
    while len <= n {
        let half = len >> 1;
        let angle = sign * std::f64::consts::TAU / (len as f64);
        let wlen = Cpx::from_polar(1.0, angle);
        for chunk in buf.chunks_exact_mut(len) {
            let mut w = Cpx::new(1.0, 0.0);
            for k in 0..half {
                let u = chunk[k];
                let v = chunk[k + half].mul(w);
                chunk[k] = u.add(v);
                chunk[k + half] = u.sub(v);
                w = w.mul(wlen);
            }
        }
        len <<= 1;
    }

    if inverse {
        let inv_n = 1.0 / (n as f64);
        for x in buf {
            *x = x.scale(inv_n);
        }
    }
}

/// Transformée de Fourier discrète exacte `X[q] = Σ x[n]·exp(-i·2π·q·n/N)` pour toute taille `N`
/// (`Cooley-Tukey` radix-2 si `N` est puissance de 2, algorithme `Bluestein` chirp-Z sinon).
fn dft_real_exact(signal: &[f64]) -> Vec<Cpx> {
    let n = signal.len();
    if n == 0 {
        return Vec::new();
    }
    if n.is_power_of_two() {
        let mut buf: Vec<Cpx> = signal.iter().map(|&v| Cpx::new(v, 0.0)).collect();
        fft_radix2_inplace(&mut buf, false);
        return buf;
    }

    // Algorithme de Bluestein : convolution circulaire sur M >= 2N - 1 puissance de 2.
    let m = (2 * n - 1).next_power_of_two();
    let mut a = vec![Cpx::default(); m];
    let mut b = vec![Cpx::default(); m];
    let mut chirps = Vec::with_capacity(n);

    for k in 0..n {
        let angle = std::f64::consts::PI * ((k * k) % (2 * n)) as f64 / (n as f64);
        let w = Cpx::from_polar(1.0, -angle);
        chirps.push(w);
        a[k] = Cpx::new(signal[k], 0.0).mul(w);
        b[k] = w.conj();
        if k > 0 {
            b[m - k] = b[k];
        }
    }

    fft_radix2_inplace(&mut a, false);
    fft_radix2_inplace(&mut b, false);
    for (ai, &bi) in a.iter_mut().zip(b.iter()) {
        *ai = ai.mul(bi);
    }
    fft_radix2_inplace(&mut a, true);

    (0..n).map(|k| a[k].mul(chirps[k])).collect()
}

/// Fonction de Bessel modifiée de première espèce d'ordre 0 `I_0(x)` pour la fenêtre de Kaiser.
fn bessel_i0(x: f64) -> f64 {
    let half_x = 0.5 * x;
    let mut sum = 1.0_f64;
    let mut term = 1.0_f64;
    for k in 1..=25 {
        let fk = half_x / (k as f64);
        term *= fk * fk;
        sum += term;
        if term < 1e-15 * sum {
            break;
        }
    }
    sum
}

/// Fenêtre de Kaiser `(N, β)` normalisée.
fn kaiser_window(n: usize, beta: f64) -> Vec<f64> {
    if n <= 1 {
        return vec![1.0; n];
    }
    let denom = bessel_i0(beta);
    let half_n = 0.5 * ((n - 1) as f64);
    (0..n)
        .map(|i| {
            let r = ((i as f64) - half_n) / half_n;
            let arg = (1.0 - r * r).max(0.0).sqrt();
            bessel_i0(beta * arg) / denom
        })
        .collect()
}

/// Fenêtre de Tukey (cosine-tapered) à plateau plat (`alpha ∈ [0 ; 1]`).
fn tukey_window(n: usize, alpha: f64) -> Vec<f64> {
    if n <= 2 || alpha <= 0.0 {
        return vec![1.0; n];
    }
    let mut w = vec![1.0; n];
    let edge = ((0.5 * alpha * (n as f64)).floor() as usize).max(1).min(n / 2);
    for i in 0..edge {
        let t = 0.5 * (1.0 - (std::f64::consts::PI * (i as f64) / (edge as f64)).cos());
        w[i] = t;
        w[n - 1 - i] = t;
    }
    w
}

/// Séparation fréquentielle **Mansard & Funke (1980)** à `3+` sondes en canal à houle.
///
/// Méthode :
/// 1. Soustraction de moyenne + fenêtrage spectral (Kaiser `β = 4,2` pour résolution anti-fuite
///    + normalisation énergétique sur fenêtre Tukey plate 10 % afin de préserver exactement `Hm0`).
/// 2. Résolution exacte de la relation de dispersion `ω² = g·k·tanh(k·d)` à chaque bin `f_q`.
/// 3. Résolution du système surdéterminé `A(k)·[Z_I, Z_R]^T = c` par équations normales
///    hermitiennes `2×2`, avec détection de singularité `det(A^H A)/M² < 0,04` (`k·Δx ≈ nπ`)
///    et débiaisage de variance résiduelle sur `M ≥ 3` sondes.
pub fn separer_mansard_funke(
    probes_x_m: &[f64],
    dt_s: f64,
    eta_series: &[Vec<f64>],
    water_depth_m: f64,
    f_min_hz: Option<f64>,
    f_max_hz: Option<f64>,
) -> Result<SeparationMansardFunke, String> {
    let m = probes_x_m.len();
    if m < 3 {
        return Err("Mansard & Funke requiert au moins 3 sondes".to_string());
    }
    if eta_series.len() != m {
        return Err(format!(
            "Nombre de séries ({}) incohérent avec probes_x_m ({m})",
            eta_series.len()
        ));
    }
    if !(dt_s.is_finite() && dt_s > 0.0) {
        return Err(format!("dt_s invalide : {dt_s}"));
    }
    if !(water_depth_m.is_finite() && water_depth_m > 0.0) {
        return Err(format!("water_depth_m invalide : {water_depth_m}"));
    }
    for (idx, &x) in probes_x_m.iter().enumerate() {
        if !x.is_finite() {
            return Err(format!("Position sonde probes_x_m[{idx}] non finie"));
        }
    }
    let n = eta_series[0].len();
    if n < 16 {
        return Err(format!(
            "Série temporelle trop courte ({n} points, minimum 16)"
        ));
    }
    for (idx, s) in eta_series.iter().enumerate() {
        if s.len() != n {
            return Err(format!(
                "Longueur sonde {idx} ({}) différente de la sonde 0 ({n})",
                s.len()
            ));
        }
        if s.iter().any(|v| !v.is_finite()) {
            return Err(format!("Valeurs non finies détectées sur la sonde {idx}"));
        }
    }

    let nyquist = 0.5 / dt_s;
    let f_min = f_min_hz.unwrap_or(0.05).max(1.0 / ((n as f64) * dt_s));
    let f_max = f_max_hz.unwrap_or((nyquist * 0.9).min(5.0)).min(nyquist * 0.999);
    if !(f_min.is_finite() && f_max.is_finite() && f_min > 0.0 && f_max > f_min) {
        return Err(format!("Bande de fréquence invalide [{f_min} ; {f_max}] Hz"));
    }

    let df = 1.0 / ((n as f64) * dt_s);
    let x0 = probes_x_m[0];
    let dx: Vec<f64> = probes_x_m.iter().map(|&x| x - x0).collect();

    // Fenêtre Kaiser (β = 4.2) pour supprimer les fuites latérales aux faibles Kr,
    // couplée à une fenêtre plate Tukey (10%) pour conserver exactement la variance totale (Hm0).
    let wk = kaiser_window(n, 4.2);
    let wt = tukey_window(n, 0.10);
    let s2_k: f64 = wk.iter().map(|&w| w * w).sum();
    let s2_t: f64 = wt.iter().map(|&w| w * w).sum();
    let scale_k = 1.0 / ((n as f64) * s2_k).sqrt();
    let scale_t = 1.0 / ((n as f64) * s2_t).sqrt();

    let mut ffts_k = Vec::with_capacity(m);
    let mut ffts_t = Vec::with_capacity(m);
    for s in eta_series {
        let mean = s.iter().sum::<f64>() / (n as f64);
        let sig_k: Vec<f64> = s.iter().zip(wk.iter()).map(|(&v, &w)| (v - mean) * w).collect();
        let sig_t: Vec<f64> = s.iter().zip(wt.iter()).map(|(&v, &w)| (v - mean) * w).collect();
        ffts_k.push(dft_real_exact(&sig_k));
        ffts_t.push(dft_real_exact(&sig_t));
    }

    let q_end = n / 2;
    let mut freqs_hz = Vec::new();
    let mut s_inc = Vec::new();
    let mut s_ref = Vec::new();
    let mut singular_masked_bins = Vec::new();

    let mut e_tot_k = 0.0_f64;
    let mut e_tot_t = 0.0_f64;
    let mf = m as f64;
    const SINGULAR_DET_NORM_THRESHOLD: f64 = 0.04;

    for q in 1..q_end {
        let f = (q as f64) * df;
        if f < f_min || f > f_max {
            continue;
        }
        let period = 1.0 / f;
        let Ok(k) = lem_physics::houle::resoudre_k(period, water_depth_m) else {
            continue;
        };

        let out_idx = freqs_hz.len();
        freqs_hz.push(f);

        // Matrice normale A^H A = [[M, conj(S)], [S, M]], S = Σ exp(i·2k·Δx_p).
        let mut s_sum = Cpx::default();
        for &d in &dx {
            s_sum = s_sum.add(Cpx::from_polar(1.0, 2.0 * k * d));
        }
        let det = mf * mf - s_sum.norm_sq();
        let det_norm = det / (mf * mf);
        if !det.is_finite() || det_norm < SINGULAR_DET_NORM_THRESHOLD {
            singular_masked_bins.push(out_idx);
            s_inc.push(0.0);
            s_ref.push(0.0);
            continue;
        }

        // Passage à la convention η = Re{ C · exp(-iωt) } => C = conj(DFT[q]) * scale.
        let mut r1 = Cpx::default();
        let mut r2 = Cpx::default();
        let mut c_vec = Vec::with_capacity(m);
        for p in 0..m {
            let c = ffts_k[p][q].conj().scale(scale_k);
            c_vec.push(c);
            let e_minus = Cpx::from_polar(1.0, -k * dx[p]);
            let e_plus = Cpx::from_polar(1.0, k * dx[p]);
            r1 = r1.add(c.mul(e_minus));
            r2 = r2.add(c.mul(e_plus));
        }

        let zi = r1.scale(mf).sub(s_sum.conj().mul(r2)).scale(1.0 / det);
        let zr = r2.scale(mf).sub(s_sum.mul(r1)).scale(1.0 / det);
        let mut zi2 = zi.norm_sq();
        let mut zr2 = zr.norm_sq();

        // Débiaisage de variance résiduelle (bruit non dispersif + fuite inter-bins) si M >= 3.
        if m >= 3 {
            let mut res2 = 0.0_f64;
            for p in 0..m {
                let pred = zi
                    .mul(Cpx::from_polar(1.0, k * dx[p]))
                    .add(zr.mul(Cpx::from_polar(1.0, -k * dx[p])));
                res2 += c_vec[p].sub(pred).norm_sq();
            }
            let var_z = 2.0 * (res2 / ((m - 2) as f64)) * (mf / det);
            zi2 = (zi2 - var_z).max(0.0);
            zr2 = (zr2 - var_z).max(0.0);
        }

        let si_val = 2.0 * zi2 / df;
        let sr_val = 2.0 * zr2 / df;
        s_inc.push(si_val);
        s_ref.push(sr_val);
        e_tot_k += 2.0 * (zi2 + zr2);

        // Énergie totale sur fenêtre plate Tukey pour conservation exacte de Parseval (Hm0).
        let mut r1_t = Cpx::default();
        let mut r2_t = Cpx::default();
        for p in 0..m {
            let ct = ffts_t[p][q].conj().scale(scale_t);
            r1_t = r1_t.add(ct.mul(Cpx::from_polar(1.0, -k * dx[p])));
            r2_t = r2_t.add(ct.mul(Cpx::from_polar(1.0, k * dx[p])));
        }
        let zi_t = r1_t.scale(mf).sub(s_sum.conj().mul(r2_t)).scale(1.0 / det);
        let zr_t = r2_t.scale(mf).sub(s_sum.mul(r1_t)).scale(1.0 / det);
        e_tot_t += 2.0 * (zi_t.norm_sq() + zr_t.norm_sq());
    }

    if freqs_hz.is_empty() {
        return Err("Aucun bin fréquentiel résolu dans la bande demandée".to_string());
    }

    if e_tot_k > 1e-18 && e_tot_t > 0.0 {
        let fac = e_tot_t / e_tot_k;
        for v in &mut s_inc {
            *v *= fac;
        }
        for v in &mut s_ref {
            *v *= fac;
        }
    }

    let kr_f: Vec<f64> = s_inc
        .iter()
        .zip(s_ref.iter())
        .map(|(&si, &sr)| {
            if si > 1e-18 && sr.is_finite() {
                (sr / si).sqrt().clamp(0.0, 1.5)
            } else {
                0.0
            }
        })
        .collect();

    let m0_inc_all: f64 = s_inc.iter().sum::<f64>() * df;
    let m0_ref_all: f64 = s_ref.iter().sum::<f64>() * df;
    let hm0_inc_m = 4.0 * m0_inc_all.max(0.0).sqrt();
    let hm0_ref_m = 4.0 * m0_ref_all.max(0.0).sqrt();

    let peak_tot = s_inc
        .iter()
        .zip(s_ref.iter())
        .map(|(&si, &sr)| si + sr)
        .fold(0.0_f64, f64::max);

    let (mut m0_i_snr, mut m0_r_snr) = (0.0_f64, 0.0_f64);
    if peak_tot > 1e-18 {
        for (&si, &sr) in s_inc.iter().zip(s_ref.iter()) {
            if si + sr >= 0.15 * peak_tot {
                m0_i_snr += si * df;
                m0_r_snr += sr * df;
            }
        }
    }
    let kr_global = if m0_i_snr > 1e-18 {
        (m0_r_snr / m0_i_snr).sqrt().clamp(0.0, 1.5)
    } else {
        0.0
    };

    Ok(SeparationMansardFunke {
        freqs_hz,
        s_inc,
        s_ref,
        kr_f,
        kr_global,
        singular_masked_bins,
        hm0_inc_m,
        hm0_ref_m,
    })
}

/// Reconstruit la surface libre phase-résolue `η_reconstruit(x_eval, t)` et les séries
/// incidente / réfléchie séparées depuis les enregistrements multi-sondes `3+`.
///
/// Retourne `(eta_reconstruit, eta_inc_ref, eta_ref_unit, kr_opt)` où `eta_ref_unit`
/// représente le champ réfléchi normalisé par `kr_est` pour l'optimisation linéaire de `Kr`.
fn reconstruire_phase_resolue(
    probes_x_m: &[f64],
    dt_s: f64,
    eta_series: &[Vec<f64>],
    water_depth_m: f64,
    x_eval_m: f64,
    f_min_hz: Option<f64>,
    f_max_hz: Option<f64>,
) -> Result<(Vec<f64>, Vec<f64>, Vec<f64>), String> {
    let m = probes_x_m.len();
    let n = eta_series[0].len();
    let df = 1.0 / ((n as f64) * dt_s);
    let nyquist = 0.5 / dt_s;
    let f_min = f_min_hz.unwrap_or(0.05).max(df);
    let f_max = f_max_hz.unwrap_or((nyquist * 0.9).min(5.0)).min(nyquist * 0.999);

    let x0 = probes_x_m[0];
    let dx: Vec<f64> = probes_x_m.iter().map(|&x| x - x0).collect();
    let dx_eval = x_eval_m - x0;
    let mf = m as f64;

    let mut dfts = Vec::with_capacity(m);
    let mut means = Vec::with_capacity(m);
    for s in eta_series {
        let mean = s.iter().sum::<f64>() / (n as f64);
        let centered: Vec<f64> = s.iter().map(|&v| v - mean).collect();
        means.push(mean);
        dfts.push(dft_real_exact(&centered));
    }

    let mut spec_rec = vec![Cpx::default(); n];
    let mut spec_inc = vec![Cpx::default(); n];
    let mut spec_ref = vec![Cpx::default(); n];

    for q in 1..(n / 2) {
        let f = (q as f64) * df;
        if f < f_min || f > f_max {
            continue;
        }
        let Ok(k) = lem_physics::houle::resoudre_k(1.0 / f, water_depth_m) else {
            continue;
        };
        let mut s_sum = Cpx::default();
        for &d in &dx {
            s_sum = s_sum.add(Cpx::from_polar(1.0, 2.0 * k * d));
        }
        let det = mf * mf - s_sum.norm_sq();
        if !det.is_finite() || det / (mf * mf) < 0.04 {
            continue;
        }

        let mut r1 = Cpx::default();
        let mut r2 = Cpx::default();
        for p in 0..m {
            // DFT directe convention exp(-i·2πqn/N) : C = conj(DFT[q])/N
            let c = dfts[p][q].conj().scale(1.0 / (n as f64));
            r1 = r1.add(c.mul(Cpx::from_polar(1.0, -k * dx[p])));
            r2 = r2.add(c.mul(Cpx::from_polar(1.0, k * dx[p])));
        }
        let zi = r1.scale(mf).sub(s_sum.conj().mul(r2)).scale(1.0 / det);
        let zr = r2.scale(mf).sub(s_sum.mul(r1)).scale(1.0 / det);

        let z_inc_eval = zi.mul(Cpx::from_polar(1.0, k * dx_eval));
        let z_ref_eval = zr.mul(Cpx::from_polar(1.0, -k * dx_eval));
        let z_tot_eval = z_inc_eval.add(z_ref_eval);

        // Retour vers DFT directe : DFT[q] = N * conj(C), DFT[N-q] = N * C
        spec_rec[q] = z_tot_eval.conj().scale(n as f64);
        spec_rec[n - q] = z_tot_eval.scale(n as f64);

        spec_inc[q] = z_inc_eval.conj().scale(n as f64);
        spec_inc[n - q] = z_inc_eval.scale(n as f64);

        spec_ref[q] = z_ref_eval.conj().scale(n as f64);
        spec_ref[n - q] = z_ref_eval.scale(n as f64);
    }

    let inv_series = |mut spec: Vec<Cpx>| -> Vec<f64> {
        let len = spec.len();
        if len.is_power_of_two() {
            fft_radix2_inplace(&mut spec, true);
            spec.into_iter().map(|c| c.re).collect()
        } else {
            // DFT inverse exacte par conjugaison via Bluestein : IFFT(X) = conj(DFT(conj(X))) / N.
            let conj_in: Vec<Cpx> = spec.iter().map(|c| c.conj()).collect();
            let m_pad = (2 * len - 1).next_power_of_two();
            let mut a = vec![Cpx::default(); m_pad];
            let mut b = vec![Cpx::default(); m_pad];
            let mut chirps = Vec::with_capacity(len);
            for k in 0..len {
                let angle = std::f64::consts::PI * ((k * k) % (2 * len)) as f64 / (len as f64);
                let w = Cpx::from_polar(1.0, -angle);
                chirps.push(w);
                a[k] = conj_in[k].mul(w);
                b[k] = w.conj();
                if k > 0 {
                    b[m_pad - k] = b[k];
                }
            }
            fft_radix2_inplace(&mut a, false);
            fft_radix2_inplace(&mut b, false);
            for (ai, &bi) in a.iter_mut().zip(b.iter()) {
                *ai = ai.mul(bi);
            }
            fft_radix2_inplace(&mut a, true);
            let inv_n = 1.0 / (len as f64);
            (0..len)
                .map(|k| a[k].mul(chirps[k]).conj().re * inv_n)
                .collect()
        }
    };

    let mean0 = means[0];
    let rec: Vec<f64> = inv_series(spec_rec).into_iter().map(|v| v + mean0).collect();
    let inc = inv_series(spec_inc);
    let ref_s = inv_series(spec_ref);
    Ok((rec, inc, ref_s))
}

/// Estime la période de pic `Tp` (s) depuis `S_inc(f)` par interpolation parabolique sur le pic.
fn estimer_tp_parabolique(freqs_hz: &[f64], s_inc: &[f64]) -> Option<f64> {
    if freqs_hz.is_empty() || freqs_hz.len() != s_inc.len() {
        return None;
    }
    let mut i_max = 0usize;
    let mut v_max = -1.0_f64;
    for (i, &v) in s_inc.iter().enumerate() {
        if v.is_finite() && v > v_max {
            v_max = v;
            i_max = i;
        }
    }
    if !(v_max > 0.0) {
        return None;
    }
    let mut f_peak = freqs_hz[i_max];
    if i_max > 0 && i_max + 1 < s_inc.len() {
        let y0 = s_inc[i_max - 1];
        let y1 = s_inc[i_max];
        let y2 = s_inc[i_max + 1];
        let denom = y0 - 2.0 * y1 + y2;
        if denom.abs() > 1e-18 {
            let dq = (0.5 * (y0 - y2) / denom).clamp(-0.5, 0.5);
            let df = (freqs_hz[i_max + 1] - freqs_hz[i_max - 1]) * 0.5;
            let cand = f_peak + dq * df;
            if cand.is_finite() && cand > 0.0 {
                f_peak = cand;
            }
        }
    }
    if f_peak > 0.0 {
        Some(1.0 / f_peak)
    } else {
        None
    }
}

/// Recalage complet du jumeau numérique sur une campagne multi-sondes (`3+` sondes).
///
/// Compare l'état de mer incident mesuré (Mansard & Funke + reconstruction phase-résolue)
/// aux consignes `(target_hs_m, target_tp_s)` selon le critère Phase A (`±3 %`), et cale
/// automatiquement le coefficient de réflexion `calibrated_kr` ainsi que la série simulée.
pub fn calibrer_jumeau(
    probes_x_m: &[f64],
    dt_s: f64,
    eta_series: &[Vec<f64>],
    water_depth_m: f64,
    target_hs_m: f64,
    target_tp_s: f64,
    gamma: f64,
    f_min_hz: Option<f64>,
    f_max_hz: Option<f64>,
) -> Result<ResultatCalibrationJumeau, String> {
    if !(target_hs_m.is_finite() && target_hs_m > 0.0) {
        return Err(format!("target_hs_m invalide : {target_hs_m}"));
    }
    if !(target_tp_s.is_finite() && target_tp_s > 0.0) {
        return Err(format!("target_tp_s invalide : {target_tp_s}"));
    }
    if !(gamma.is_finite() && (1.0..=7.0).contains(&gamma)) {
        return Err(format!("gamma hors domaine [1.0 ; 7.0] : {gamma}"));
    }

    let mf = separer_mansard_funke(
        probes_x_m,
        dt_s,
        eta_series,
        water_depth_m,
        f_min_hz,
        f_max_hz,
    )?;

    let (reconstructed_eta, inc_eta, ref_eta) = reconstruire_phase_resolue(
        probes_x_m,
        dt_s,
        eta_series,
        water_depth_m,
        probes_x_m[0],
        f_min_hz,
        f_max_hz,
    )?;

    let measured_eta = eta_series[0].clone();
    let n = measured_eta.len();
    let time_s: Vec<f64> = (0..n).map(|i| (i as f64) * dt_s).collect();

    // Optimisation linéaire de Kr : on minimise || η_mes - (η_inc + α·η_ref_norm) ||²
    // autour de `mf.kr_global`, ce qui converge indépendamment de toute hypothèse initiale.
    let kr_mf = mf.kr_global.clamp(0.0, 1.0);
    let calibrated_kr = if kr_mf > 1e-4 {
        let inv_kr = 1.0 / kr_mf;
        let mut num = 0.0_f64;
        let mut den = 0.0_f64;
        for i in 0..n {
            let unit_ref = ref_eta[i] * inv_kr;
            let resid_inc = measured_eta[i] - inc_eta[i];
            num += resid_inc * unit_ref;
            den += unit_ref * unit_ref;
        }
        if den > 1e-18 {
            (num / den).clamp(0.0, 1.0)
        } else {
            kr_mf
        }
    } else {
        kr_mf
    };

    // Signal simulé du jumeau recalé : amplitude cible JONSWAP + réflexion calibrée + phases assimilées.
    let hm0_meas = mf.hm0_inc_m;
    let ratio_amp = if hm0_meas > 1e-12 {
        (target_hs_m / hm0_meas).clamp(0.25, 4.0)
    } else {
        1.0
    };
    let ratio_kr = if kr_mf > 1e-6 {
        calibrated_kr / kr_mf
    } else {
        0.0
    };
    let simulated_eta: Vec<f64> = (0..n)
        .map(|i| ratio_amp * (inc_eta[i] + ratio_kr * ref_eta[i]))
        .collect();

    // RMSE temporel entre mesure et reconstruction phase-résolue du modèle linéaire dispersif
    // (capture fidèlement le bruit non dispersif et la qualité d'ajustement aux sondes).
    let mse = measured_eta
        .iter()
        .zip(reconstructed_eta.iter())
        .map(|(&m_v, &r_v)| {
            let d = m_v - r_v;
            d * d
        })
        .sum::<f64>()
        / (n as f64);
    let rmse_m = mse.max(0.0).sqrt();

    let delta_hm0_pct = ((hm0_meas - target_hs_m) / target_hs_m) * 100.0;
    let tp_meas = estimer_tp_parabolique(&mf.freqs_hz, &mf.s_inc).unwrap_or(target_tp_s);
    let delta_tp_pct = ((tp_meas - target_tp_s) / target_tp_s) * 100.0;
    let within_3pct = delta_hm0_pct.abs() <= 3.0 && delta_tp_pct.abs() <= 3.0;

    Ok(ResultatCalibrationJumeau {
        time_s,
        measured_eta,
        reconstructed_eta,
        simulated_eta,
        residuals: ResidusCalibration {
            rmse_m,
            delta_hm0_pct,
            delta_tp_pct,
            within_3pct,
        },
        calibrated_kr,
        mansard_funke: mf,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bassin::{RHO_EAU_DOUCE, RHO_EAU_MER};

    #[test]
    fn similitude_djen_djen_propre_sans_double_echelle() {
        let b = Bassin::default();
        let bilan = BilanSimilitude::evaluer(&b, &CotesOuvrage::default(), 9.60, 14.20);
        assert!(bilan.rapport_h_sur_d < 0.25, "H/d = {}", bilan.rapport_h_sur_d);
        assert!(bilan.nb_blocs_largeur > 25.0, "largeur/D = {}", bilan.nb_blocs_largeur);
        assert!(
            !bilan.alertes.iter().any(|a| a.critique),
            "pas d'alerte critique attendue sur Djen Djen à d=1m : {:?}",
            bilan.alertes
        );
    }

    #[test]
    fn banc_sondes_distingue_clapotis_et_progressif() {
        let b_ref = Bassin::default();
        let c_ref = ChampHoule::construire(&b_ref, 9.60, 14.20, 3.3, 0.0).unwrap();
        let banc_ref = BancSondes::echantillonner(&c_ref, 0.5, 20.0);
        assert!(banc_ref.kr_estime > 0.2, "Kr réfléchissant trop bas : {}", banc_ref.kr_estime);

        let b_abs = Bassin { parois: crate::bassin::Parois::Absorbantes, ..b_ref };
        let c_abs = ChampHoule::construire(&b_abs, 9.60, 14.20, 3.3, 0.0).unwrap();
        let banc_abs = BancSondes::echantillonner(&c_abs, 0.5, 20.0);
        assert!(banc_abs.kr_estime < 0.1, "Kr absorbant trop haut : {}", banc_abs.kr_estime);
    }

    #[test]
    fn confrontation_csv_phase_a_et_dommage_sd() {
        // Sinusoïde d'amplitude A => σ = A/√2 => Hm0 = 4·A/√2 = 0,160 m pour A = 0,04·√2
        let amp = 0.04 * std::f64::consts::SQRT_2;
        let mut csv = String::from("t_s,eta_m\n");
        for i in 0..100 {
            let t = i as f64 * 0.05;
            let eta = amp * (std::f64::consts::TAU * i as f64 / 20.0).sin();
            csv.push_str(&format!("{t:.3},{eta:.6}\n"));
        }
        let res = ConfrontationMesure::depuis_csv(&csv, 0.160, false).unwrap();
        assert!(res.conforme_phase_a, "écart = {:.4}", res.ecart_relatif);

        // Profil T0/Tfin : érosion rectangulaire de 2 m² avec Dn50 = 1 m => Sd = 2,0.
        let t0 = [(0.0, 2.0), (1.0, 2.0), (2.0, 2.0)];
        let tf = [(0.0, 1.0), (1.0, 1.0), (2.0, 1.0)];
        let (ae, sd, emax) = calculer_dommage_sd(&t0, &tf, 1.0).unwrap();
        assert!((ae - 2.0).abs() < 1e-12);
        assert!((sd - 2.0).abs() < 1e-12);
        assert!((emax - 1.0).abs() < 1e-12);
    }

    fn synth_multifreq_field(
        probes_x: &[f64],
        dt_s: f64,
        n: usize,
        depth_m: f64,
        hm0_inc: f64,
        tp_s: f64,
        kr_true: f64,
        noise_amp: f64,
    ) -> Vec<Vec<f64>> {
        let f_peak = 1.0 / tp_s;
        let nf = 25usize;
        let freqs: Vec<f64> = (0..nf).map(|j| 0.31 + (j as f64) * 0.047).collect();
        let raw_weights: Vec<f64> = freqs
            .iter()
            .map(|&f| {
                let sigma = if f <= f_peak { 0.07 } else { 0.09 };
                let r = (-((f / f_peak - 1.0).powi(2)) / (2.0 * sigma * sigma)).exp();
                (f.powi(-5) * (-1.25 * (f_peak / f).powi(4)).exp() * 3.3_f64.powf(r)).sqrt()
            })
            .collect();
        let sum_w2: f64 = raw_weights.iter().map(|w| w * w).sum();
        let target_var = (hm0_inc / 4.0).powi(2);
        let scale = (2.0 * target_var / sum_w2).sqrt();
        let wall_x = 34.8_f64;

        let k_vals: Vec<f64> = freqs
            .iter()
            .map(|&fj| lem_physics::houle::resoudre_k(1.0 / fj, depth_m).unwrap())
            .collect();
        let inc0: Vec<f64> = (0..n)
            .map(|ti| {
                let t = (ti as f64) * dt_s;
                freqs
                    .iter()
                    .enumerate()
                    .map(|(j, &fj)| {
                        let omega = std::f64::consts::TAU * fj;
                        let amp = raw_weights[j] * scale;
                        let phi = (j as f64) * 1.73;
                        amp * (k_vals[j] * probes_x[0] - omega * t + phi).cos()
                    })
                    .sum::<f64>()
            })
            .collect();
        let mean0 = inc0.iter().sum::<f64>() / (n as f64);
        let var0 = inc0.iter().map(|&v| (v - mean0).powi(2)).sum::<f64>() / (n as f64);
        let norm = if var0 > 1e-18 {
            hm0_inc / (4.0 * var0.sqrt())
        } else {
            1.0
        };

        probes_x
            .iter()
            .enumerate()
            .map(|(p_idx, &x)| {
                (0..n)
                    .map(|ti| {
                        let t = (ti as f64) * dt_s;
                        let mut eta = 0.0_f64;
                        for (j, &fj) in freqs.iter().enumerate() {
                            let k = k_vals[j];
                            let omega = std::f64::consts::TAU * fj;
                            let amp = raw_weights[j] * scale * norm;
                            let phi = (j as f64) * 1.73;
                            eta += amp * (k * x - omega * t + phi).cos();
                            eta += kr_true * amp * (k * (2.0 * wall_x - x) - omega * t + phi).cos();
                        }
                        if noise_amp > 0.0 {
                            let s = ((ti * 73 + p_idx * 197) as f64 * 0.618_033_9).sin();
                            eta += noise_amp * s;
                        }
                        eta
                    })
                    .collect()
            })
            .collect()
    }

    #[test]
    fn mansard_funke_recupere_kr_et_hm0_sur_spectre_multifrequence() {
        let probes_3 = [10.0, 10.27, 10.71];
        let dt_s = 0.05;
        let n = 2048;
        let depth_m = 1.0;
        let hm0_target = 0.16;
        let tp_s = 1.80;

        for &kr_true in &[0.0, 0.25, 0.50, 0.85, 1.0] {
            let series = synth_multifreq_field(&probes_3, dt_s, n, depth_m, hm0_target, tp_s, kr_true, 0.0);
            let sep = separer_mansard_funke(&probes_3, dt_s, &series, depth_m, Some(0.15), Some(2.5))
                .expect("séparation Mansard & Funke valide");
            assert!(
                (sep.kr_global - kr_true).abs() < 0.01,
                "Kr={kr_true}: estimé={}",
                sep.kr_global
            );
            let hm0_err_rel = (sep.hm0_inc_m - hm0_target).abs() / hm0_target;
            assert!(
                hm0_err_rel < 0.01,
                "Kr={kr_true}: Hm0_inc={} vs {hm0_target} (err={hm0_err_rel})",
                sep.hm0_inc_m
            );
            assert!(sep.s_inc.iter().all(|v| v.is_finite() && *v >= 0.0));
            assert!(sep.s_ref.iter().all(|v| v.is_finite() && *v >= 0.0));
            assert!(sep.kr_f.iter().all(|v| v.is_finite() && *v >= 0.0));
        }

        // 5 sondes à Kr = 0.40
        let probes_5 = [10.0, 10.17, 10.41, 10.73, 11.19];
        let series_5 = synth_multifreq_field(&probes_5, dt_s, n, depth_m, hm0_target, tp_s, 0.40, 0.0);
        let sep_5 = separer_mansard_funke(&probes_5, dt_s, &series_5, depth_m, Some(0.15), Some(2.5))
            .unwrap();
        assert!((sep_5.kr_global - 0.40).abs() < 0.005);

        // Géométrie régulière Δx = 0.5 m sur [0.2 ; 2.5] Hz => singularités k·Δx = nπ détectées.
        let singular_probes = [10.0, 10.5, 11.0];
        let s_singular = synth_multifreq_field(&singular_probes, dt_s, n, depth_m, hm0_target, tp_s, 0.35, 0.0);
        let sep_sing = separer_mansard_funke(&singular_probes, dt_s, &s_singular, depth_m, Some(0.2), Some(2.5))
            .unwrap();
        assert!(!sep_sing.singular_masked_bins.is_empty());
        assert!(sep_sing.kr_global.is_finite() && sep_sing.hm0_inc_m.is_finite());

        assert!(separer_mansard_funke(&[10.0, 10.3], dt_s, &series_5[..2], depth_m, None, None).is_err());
    }

    #[test]
    fn calibration_phase_resolue_verifie_critere_phase_a_et_bruit() {
        let probes = [10.0, 10.27, 10.71];
        let dt_s = 0.05;
        let n = 2048;
        let depth_m = 1.0;
        let hm0_target = 0.16;
        let tp_target = 1.80;

        let clean = synth_multifreq_field(&probes, dt_s, n, depth_m, hm0_target, tp_target, 0.38, 0.0);
        let cal_ok = calibrer_jumeau(
            &probes,
            dt_s,
            &clean,
            depth_m,
            hm0_target,
            tp_target,
            3.3,
            Some(0.15),
            Some(2.5),
        )
        .unwrap();
        assert!(cal_ok.residuals.within_3pct, "res={:?}", cal_ok.residuals);
        assert!(cal_ok.residuals.delta_hm0_pct.abs() <= 3.0);
        assert!(cal_ok.residuals.delta_tp_pct.abs() <= 3.0);
        assert!(cal_ok.residuals.rmse_m < 0.005);
        assert!((cal_ok.calibrated_kr - 0.38).abs() < 0.02);
        assert_eq!(cal_ok.time_s.len(), n);
        assert_eq!(cal_ok.reconstructed_eta.len(), n);
        assert_eq!(cal_ok.simulated_eta.len(), n);

        // Hors tolérance ±3 % sur Hm0 (+5 %)
        let cal_bad_hs = calibrer_jumeau(
            &probes,
            dt_s,
            &clean,
            depth_m,
            hm0_target / 1.05,
            tp_target,
            3.3,
            Some(0.15),
            Some(2.5),
        )
        .unwrap();
        assert!(!cal_bad_hs.residuals.within_3pct);
        assert!(cal_bad_hs.residuals.delta_hm0_pct > 3.0);

        // Hors tolérance ±3 % sur Tp (-5 %)
        let cal_bad_tp = calibrer_jumeau(
            &probes,
            dt_s,
            &clean,
            depth_m,
            hm0_target,
            tp_target * 1.05,
            3.3,
            Some(0.15),
            Some(2.5),
        )
        .unwrap();
        assert!(!cal_bad_tp.residuals.within_3pct);

        // Bruit non dispersif => RMSE non nul
        let noisy = synth_multifreq_field(&probes, dt_s, n, depth_m, hm0_target, tp_target, 0.38, 0.015);
        let cal_noisy = calibrer_jumeau(
            &probes,
            dt_s,
            &noisy,
            depth_m,
            hm0_target,
            tp_target,
            3.3,
            Some(0.15),
            Some(2.5),
        )
        .unwrap();
        assert!(cal_noisy.residuals.rmse_m > 0.005);
    }

    #[test]
    fn froude_bidirectionnel_et_garde_fous_physiques() {
        let bassin = Bassin::default();
        let conv_m = ConversionFroude::convertir(
            &bassin,
            SensFroude::PrototypeVersModele,
            9.60,
            14.20,
            Some(12.0),
            Some(21_600.0),
        )
        .unwrap();
        assert!((conv_m.lambda_l - (1.0 / 60.0)).abs() < 1e-12);
        assert!((conv_m.lambda_t - (1.0 / 60.0_f64).sqrt()).abs() < 1e-12);
        assert!((conv_m.lambda_q - (1.0 / 60.0_f64).powf(1.5)).abs() < 1e-12);
        assert!((conv_m.lambda_m - (1.0 / 60.0_f64).powi(3)).abs() < 1e-12);

        let conv_back = ConversionFroude::convertir(
            &bassin,
            SensFroude::ModeleVersPrototype,
            conv_m.hm0_modele_m,
            conv_m.tp_modele_s,
            conv_m.q_modele_m3_s_m,
            conv_m.masse_modele_kg,
        )
        .unwrap();
        assert!((conv_back.hm0_prototype_m - 9.60).abs() < 1e-12);
        assert!((conv_back.tp_prototype_s - 14.20).abs() < 1e-12);
        assert!((conv_back.q_prototype_m3_s_m.unwrap() - 12.0).abs() < 1e-12);
        assert!((conv_back.masse_prototype_kg.unwrap() - 21_600.0).abs() < 1e-9);

        let cotes = crate::ouvrage::CotesOuvrage::default();
        let narrow_small = Bassin {
            largeur_m: 0.40,
            echelle: 120.0,
            ..bassin
        };
        let eval_small = BilanSimilitude::evaluer(&narrow_small, &cotes, 3.0, 10.0);
        assert!(eval_small.reynolds_bloc < 3.0e4);
        assert!(eval_small.nb_blocs_largeur < 25.0);
        assert!(!eval_small.alertes.is_empty());

        // Garde d_mod <= 0.02 m (AG-06)
        let shallow_cap = Bassin {
            profondeur_m: 0.02,
            ..bassin
        };
        let eval_cap = BilanSimilitude::evaluer(&shallow_cap, &cotes, 0.5, 8.0);
        assert!(
            eval_cap
                .alertes
                .iter()
                .any(|a| a.critere == "Tension superficielle" && a.critique),
            "d_mod <= 0.02 doit déclencher alerte capillaire critique : {:?}",
            eval_cap.alertes
        );

        let eval_dens = BilanSimilitude::evaluer_avec_densite(
            &bassin,
            &cotes,
            9.60,
            14.20,
            RHO_EAU_MER,
            RHO_EAU_DOUCE,
        )
        .unwrap();
        assert!((eval_dens.ratio_densite - 1.025).abs() < 1e-12);
        assert!((eval_dens.facteur_pression_proto_sur_modele - 61.5).abs() < 1e-9);
        assert!(BilanSimilitude::evaluer_avec_densite(&bassin, &cotes, 9.60, 14.20, 0.0, 1000.0).is_err());

        let eval_break = BilanSimilitude::evaluer(&bassin, &cotes, 50.0, 14.20);
        assert!(eval_break.rapport_h_sur_d >= 0.78);
        assert!(eval_break.alertes.iter().any(|a| a.critique));
    }

    #[test]
    fn plan_capteurs_presets_conditionnement_et_zelt_skjelbreia_multi_sondes() {
        let b = Bassin::default();
        for preset in [
            PresetPlanCapteurs::RampeCanal1D,
            PresetPlanCapteurs::ReseauOblique2D,
            PresetPlanCapteurs::ProfilMusoir,
            PresetPlanCapteurs::MixteCaisson,
        ] {
            let plan = PlanCapteurs::preset(preset, &b, 30.0).unwrap();
            assert!(plan.nb_sondes_resistives() >= 3);
            let cond = verifier_conditionnement_sondes(&plan, 1.0, 0.35, 1.2, 20.0, 20).unwrap();
            assert!(cond.est_exploitable, "{:?} non exploitable", preset);
        }

        // Garde N < 3 rejeté
        assert!(PlanCapteurs::depuis_sondes_1d("2 sondes", &[5.0, 6.0]).is_err());

        // Fixture §3.5 #3 : signal synthétique f = 0.10 Hz, d = 13 m, kx = 0.060991, R = 0.60
        let d_m = 13.0;
        let t_s = 10.0;
        let k = lem_physics::houle::resoudre_k(t_s, d_m).unwrap();
        let l_half = std::f64::consts::PI / k;
        let a_i = Complexe::from_polar(2.0, 0.3);
        let a_r = Complexe::from_polar(1.2, -0.7);
        let mk_meas = |plan: &PlanCapteurs, beta_deg: f64| -> Vec<Complexe> {
            let br = beta_deg.to_radians();
            let kx = k * br.cos();
            let ky = k * br.sin();
            plan.coordonnees_resistives()
                .into_iter()
                .map(|(x, y)| {
                    a_i.mul(Complexe::from_polar(1.0, -kx * x - ky * y))
                        .add(a_r.mul(Complexe::from_polar(1.0, kx * x - ky * y)))
                })
                .collect()
        };

        // Plan 3 sondes totalement singulières [0, L/2, L] -> rejet sin^2(k_x Δx) == 0 !
        let plan_sing = PlanCapteurs::depuis_sondes_1d("Singulier", &[0.0, l_half, 2.0 * l_half]).unwrap();
        let cond_sing = verifier_conditionnement_sondes(&plan_sing, d_m, 0.0998, 0.1002, 0.0, 3).unwrap();
        assert!(!cond_sing.sans_singularite);
        assert!(!cond_sing.est_exploitable);
        assert!(cond_sing.det_norm_min < 1e-12);
        assert!(separer_ondes_multi_sondes(&plan_sing, &mk_meas(&plan_sing, 0.0), None, t_s, d_m, 0.0).is_err());

        // Plan 4 sondes [0, L/2, 12, 31] (contenant une paire singulière mais sauvé par les 2 autres!)
        let plan_4 = PlanCapteurs::depuis_sondes_1d("4-Sondes", &[0.0, l_half, 12.0, 31.0]).unwrap();
        let r4 = separer_ondes_multi_sondes(&plan_4, &mk_meas(&plan_4, 0.0), None, t_s, d_m, 0.0).unwrap();
        assert!((r4.a_incident.module() - 2.0).abs() < 1e-10);
        assert!((r4.a_reflechi.module() - 1.2).abs() < 1e-10);
        assert!((r4.coefficient_reflexion - 0.60).abs() < 1e-10);

        // Réseau 2D oblique (y != 0) à beta = 25° : restitution exacte < 1e-10 !
        let plan_2d = PlanCapteurs::nouveau(
            "Oblique2D",
            vec![
                TypeCapteur::SondeResistive { id: "O1".into(), x_m: 0.0, y_m: -2.0, role: RoleSonde::Oblique2D },
                TypeCapteur::SondeResistive { id: "O2".into(), x_m: 8.5, y_m: 1.5, role: RoleSonde::Oblique2D },
                TypeCapteur::SondeResistive { id: "O3".into(), x_m: 21.0, y_m: 3.0, role: RoleSonde::Oblique2D },
                TypeCapteur::SondeResistive { id: "O4".into(), x_m: 31.0, y_m: -1.0, role: RoleSonde::Oblique2D },
            ],
        ).unwrap();
        let r_obl = separer_ondes_multi_sondes(&plan_2d, &mk_meas(&plan_2d, 25.0), None, t_s, d_m, 25.0).unwrap();
        assert!((r_obl.a_incident.module() - 2.0).abs() < 1e-10);
        assert!((r_obl.coefficient_reflexion - 0.60).abs() < 1e-10);

        // Échantillonnage dynamique de champ sur PlanCapteurs oblique
        let champ = ChampHoule::construire(&b, 9.60, 14.20, 3.3, 20.0).unwrap();
        let plan_champ = PlanCapteurs::preset(PresetPlanCapteurs::ReseauOblique2D, &b, 30.0).unwrap();
        let rel = plan_champ.echantillonner_champ(&champ, 20.0).unwrap();
        assert_eq!(rel.sondes.len(), 5);
        assert_eq!(rel.nb_bacs_franchissement, 1);
    }

    #[test]
    fn separation_spectrale_plan_capteurs_oblique_et_rejet_singulier() {
        let probes_5 = [10.0, 10.17, 10.41, 10.73, 11.19];
        let dt_s = 0.05;
        let n = 2048;
        let depth_m = 1.0;
        let series = synth_multifreq_field(&probes_5, dt_s, n, depth_m, 0.16, 1.80, 0.42, 0.0);
        let plan = PlanCapteurs::depuis_sondes_1d("Rampe 5 sondes", &probes_5).unwrap();
        let sep = separer_spectre_plan_capteurs(&plan, dt_s, &series, depth_m, 0.0, Some(0.15), Some(2.5))
            .unwrap();
        assert!((sep.kr_global - 0.42).abs() < 0.01, "kr={}", sep.kr_global);

        // Obliquité hors domaine >= 90° -> ErreurDomaine
        assert!(separer_spectre_plan_capteurs(&plan, dt_s, &series, depth_m, 90.0, None, None).is_err());

        // Réseau 2D oblique sur ChampHoule à beta = 20° et Kr = 0.55
        let b = Bassin::default();
        let champ = ChampHoule::construire_avec_options(&b, 9.60, 14.20, 3.3, 20.0, 64, 0.55).unwrap();
        let plan_2d = PlanCapteurs::preset(PresetPlanCapteurs::ReseauOblique2D, &b, 30.0).unwrap();
        let coords = plan_2d.coordonnees_resistives();
        let series_2d: Vec<Vec<f64>> = coords
            .iter()
            .map(|&(x, y)| (0..2048).map(|i| champ.elevation(x, y, i as f64 * 0.05)).collect())
            .collect();
        let sep_2d = separer_spectre_plan_capteurs(&plan_2d, 0.05, &series_2d, 1.0, 20.0, Some(0.2), Some(2.5))
            .unwrap();
        let hm0_champ = champ.hm0_reconstitue();
        assert!(
            (sep_2d.kr_global - 0.55).abs() < 0.05,
            "Kr 2D oblique attendu ~0.55, obtenu {}",
            sep_2d.kr_global
        );
        assert!(
            (sep_2d.hm0_inc_m - hm0_champ).abs() / hm0_champ < 0.08,
            "Hm0_inc 2D oblique attendu ~{hm0_champ:.4}, obtenu {:.4}",
            sep_2d.hm0_inc_m
        );
    }
}
