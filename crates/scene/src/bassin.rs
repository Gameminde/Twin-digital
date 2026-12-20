//! Le bassin — **paramétrique**, parce que les cotes réelles viendront.
//!
//! # Ce que ce module décide
//!
//! Il ne décide de rien de physique : il **décrit** une cuve et convertit des
//! grandeurs réelles vers l'échelle du modèle. La physique (dispersion,
//! réflexion) est dans [`crate::houle`].
//!
//! # Pourquoi tout est paramétrique
//!
//! Les rapports du LEM donnent, pour Djen Djen :
//!
//! - bassin N°01 (musoirs) : **36,3 × 26,0 m**, profondeur d'eau **1,0 m** ;
//! - bassin N°02 (points singuliers) : 18,0 × 26,0 m, 1,0 m ;
//! - échelle **1/60**, similitude de **Froude**.
//!
//! Mais LO a écrit : « pour Djen Djen on a élargi le bassin ». Les cotes
//! définitives ne sont donc **pas** connues. Coder 36,3 en dur serait figer une
//! valeur provisoire ; on la garde comme défaut, et tout le reste la lit.

use lem_physics::erreur::ErreurDomaine;
use lem_physics::houle::resoudre_k;

/// La gravité, en m·s⁻² — **reprise de `lem_physics`, valeur unique**.
pub use lem_physics::G;

/// Masse volumique de référence de l'eau de mer prototype (kg/m³) selon `SPEC_PHYSIQUE_V2 §0.2`.
pub const RHO_EAU_MER: f64 = 1025.0;

/// Masse volumique de référence de l'eau douce du bassin laboratoire (kg/m³) selon `AG-06`.
pub const RHO_EAU_DOUCE: f64 = 1000.0;

/// Le comportement des parois latérales et du fond.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Parois {
    /// Parois qui **absorbent** l'énergie — pas d'onde réfléchie.
    ///
    /// C'est l'état d'un bassin équipé de plages absorbantes ou de dissipateurs
    /// en bout de cuve.
    Absorbantes,
    /// Parois **réfléchissantes** — l'onde revient.
    ///
    /// C'est l'état d'une cuve fermée à parois lisses. Deux trains d'onde
    /// contraires interfèrent et forment un **clapotis** : des nœuds et des
    /// ventres qui ne bougent pas en x. C'est le régime réel d'un bassin de
    /// recherche mal amorti, et c'est ce que la vue doit montrer.
    Reflechissantes,
}

impl Parois {
    /// Libellé français, pour l'interface.
    #[must_use]
    pub fn libelle(self) -> &'static str {
        match self {
            Self::Absorbantes => "Absorbantes",
            Self::Reflechissantes => "Réfléchissantes",
        }
    }
}

/// Un bassin à houle : une cuve rectangulaire en **mètres laboratoire**, une échelle, des parois.
///
/// Important : `longueur_m`, `largeur_m` et `profondeur_m` expriment les
/// **cotes physiques réelles du bassin en laboratoire** (par exemple
/// `36,3 × 26,0 × 1,0 m` pour le bassin N°01 au `1/60`), jamais des dimensions
/// prototype à re-diviser par 60.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bassin {
    /// Longueur de la cuve au laboratoire, en m modèle (`x`, ex. `36,3 m`).
    pub longueur_m: f64,
    /// Largeur de la cuve au laboratoire, en m modèle (`y`, ex. `26,0 m`).
    pub largeur_m: f64,
    /// Profondeur d'eau de référence au laboratoire, en m modèle (ex. `1,0 m`).
    pub profondeur_m: f64,
    /// Échelle de similitude, **sans dimension** : `1,0/60,0` pour le 1/60.
    pub echelle: f64,
    /// Le comportement des parois.
    pub parois: Parois,
}

/// Les valeurs par défaut du bassin N°01 de Djen Djen.
///
/// Dimensions réelles de la cuve au laboratoire : `36,3 × 26,0 × 1,0 m` à `1/60`
/// (ce qui équivaut à `2178 × 1560 × 60 m` en nature).
pub const DEFAUT: Bassin = Bassin {
    longueur_m: 36.3,
    largeur_m: 26.0,
    profondeur_m: 1.0,
    echelle: 1.0 / 60.0,
    parois: Parois::Reflechissantes,
};

/// Limites géométriques et angulaires du générateur de houle (batteurs) en mètres modèle.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LimitesBatteurs {
    /// Abscisse longitudinale du front des volets du batteur (m modèle).
    pub x_batteur_m: f64,
    /// Angle d'attaque oblique minimal permis par le batteur (deg).
    pub obliquite_min_deg: f64,
    /// Angle d'attaque oblique maximal permis par le batteur (deg).
    pub obliquite_max_deg: f64,
    /// Abscisse maximale de zone d'essai utile devant les absorbeurs (m modèle).
    pub x_utile_max_m: f64,
    /// Demi-largeur utile transversale centrée sur `y = 0` hors effets de bords latéraux (m modèle).
    pub demi_largeur_utile_m: f64,
    /// Indique si le batteur est directionnel multi-volets (`true`) ou piston 2D normal (`false`).
    pub directionnel: bool,
}

/// Zones d'amortissement passif (plages poreuses / graviers) dans la cuve en mètres modèle.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ZonesAmortissement {
    /// Abscisse de début de l'absorbeur passif en bout de cuve (m modèle).
    pub x_absorbeur_debut_m: f64,
    /// Longueur de l'absorbeur passif longitudinal (m modèle).
    pub longueur_absorbeur_m: f64,
    /// Largeur des bandes absorbantes sur les deux parois latérales (m modèle, 0 si paroi vitrée).
    pub largeur_amortisseur_lateral_m: f64,
    /// Coefficient de réflexion résiduel nominal de l'absorbeur lorsque `Parois::Absorbantes` est actif.
    pub kr_nominal_absorbeur: f64,
}

/// Préréglages normalisés d'enceintes physiques du laboratoire LEM (Option A V2).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum EnceinteBassin {
    /// Bassin 3D N°01 (Musoirs) du LEM : `36,3 × 26,0 × 1,0 m`, échelle `1/60` (`[L]`).
    LemN01Musoir,
    /// Bassin 3D N°02 (Points singuliers) du LEM : `18,0 × 26,0 × 1,0 m`, échelle `1/60` (`[L]`).
    LemN02,
    /// Canal à houle 2D officiel du LEM Hydra : `40,0 × 0,60 × 1,0 m` (`[L]` lem-dz.com/moyens-materiels/).
    LemCanal2DHydra {
        /// Échelle de similitude (`1/40` nominal, ou dénominateur `> 1`).
        echelle: f64,
    },
    /// Bassin à houle 3D standard du LEM Hydra (4 cuves) : `26,0 × 19,0 × 1,0 m` (`[L]` lem-dz.com).
    LemBassin3D26x19 {
        /// Échelle de similitude (`1/60` nominal).
        echelle: f64,
    },
    /// Grand bassin à houle 3D du LEM Hydra : `34,0 × 19,0 × 1,0 m` (`[L]` lem-dz.com).
    LemBassin3D34x19 {
        /// Échelle de similitude (`1/60` nominal).
        echelle: f64,
    },
    /// Canal à houle 2D paramétrable (batteur normal uniquement, `β = 0°`, `[NV]` si cotes custom).
    LemCanal2D {
        /// Longueur utile du canal (m modèle).
        longueur_m: f64,
        /// Largeur entre parois vitrées (m modèle).
        largeur_m: f64,
        /// Profondeur d'eau modèle (m modèle).
        profondeur_m: f64,
        /// Échelle de similitude (`λ = L_m / L_p < 1` ou dénominateur `> 1`).
        echelle: f64,
    },
    /// Bassin personnalisé calibré avec emprise batteur/absorbeurs explicite.
    CustomBasin {
        /// Paramètres géométriques de la cuve.
        bassin: Bassin,
        /// Incidence maximale supportée par le batteur (deg, symétrique `±obliquite_max_deg`).
        obliquite_max_deg: f64,
        /// Longueur de plage absorbante en bout de cuve (m modèle).
        longueur_absorbeur_m: f64,
    },
}

impl EnceinteBassin {
    /// Canal 2D nominal aux cotes LEM Hydra (`40,0 × 0,60 × 1,0 m`), modifiable (`[NV]` si customisé).
    #[must_use]
    pub const fn canal_2d_nominal() -> Self {
        Self::LemCanal2D {
            longueur_m: 40.0,
            largeur_m: 0.60,
            profondeur_m: 1.0,
            echelle: 1.0 / 40.0,
        }
    }

    /// Libellé français descriptif de l'enceinte.
    #[must_use]
    pub fn libelle(self) -> &'static str {
        match self {
            Self::LemN01Musoir => "LEM N°01 — Bassin Musoirs Djen Djen (36,3 × 26,0 × 1,0 m)",
            Self::LemN02 => "LEM N°02 — Bassin Points Singuliers (18,0 × 26,0 × 1,0 m)",
            Self::LemCanal2DHydra { .. } => "LEM Hydra — Canal 2D à houle (40,0 × 0,60 × 1,0 m)",
            Self::LemBassin3D26x19 { .. } => "LEM Hydra — Bassin 3D Standard (26,0 × 19,0 × 1,0 m)",
            Self::LemBassin3D34x19 { .. } => "LEM Hydra — Grand Bassin 3D (34,0 × 19,0 × 1,0 m)",
            Self::LemCanal2D { .. } => "LEM Canal 2D paramétrable (parois vitrées, β = 0°)",
            Self::CustomBasin { .. } => "Bassin personnalisé calibré",
        }
    }

    /// Balise de provenance géométrique (`[L]` pour les installations documentées LEM Hydra, `[NV]` sinon).
    #[must_use]
    pub const fn provenance(self) -> &'static str {
        match self {
            Self::LemN01Musoir
            | Self::LemN02
            | Self::LemCanal2DHydra { .. }
            | Self::LemBassin3D26x19 { .. }
            | Self::LemBassin3D34x19 { .. } => "[L]",
            Self::LemCanal2D { .. } | Self::CustomBasin { .. } => "[NV]",
        }
    }

    /// Convertit l'enceinte typée en [`Bassin`] paramétrique, après vérification de domaine.
    pub fn to_bassin(self) -> Result<Bassin, ErreurDomaine> {
        let b = match self {
            Self::LemN01Musoir => DEFAUT,
            Self::LemN02 => Bassin {
                longueur_m: 18.0,
                largeur_m: 26.0,
                profondeur_m: 1.0,
                echelle: 1.0 / 60.0,
                parois: Parois::Reflechissantes,
            },
            Self::LemCanal2DHydra { echelle } => Bassin {
                longueur_m: 40.0,
                largeur_m: 0.60,
                profondeur_m: 1.0,
                echelle,
                parois: Parois::Absorbantes,
            },
            Self::LemBassin3D26x19 { echelle } => Bassin {
                longueur_m: 26.0,
                largeur_m: 19.0,
                profondeur_m: 1.0,
                echelle,
                parois: Parois::Absorbantes,
            },
            Self::LemBassin3D34x19 { echelle } => Bassin {
                longueur_m: 34.0,
                largeur_m: 19.0,
                profondeur_m: 1.0,
                echelle,
                parois: Parois::Absorbantes,
            },
            Self::LemCanal2D {
                longueur_m,
                largeur_m,
                profondeur_m,
                echelle,
            } => Bassin {
                longueur_m,
                largeur_m,
                profondeur_m,
                echelle,
                parois: Parois::Absorbantes,
            },
            Self::CustomBasin { bassin, .. } => bassin,
        };
        if !b.echelle.is_finite() || b.echelle <= 0.0 || !b.est_valide() {
            return Err(ErreurDomaine::new(
                "EnceinteBassin",
                "dimensions / echelle",
                b.longueur_m.min(b.largeur_m).min(b.profondeur_m).min(b.echelle),
                (f64::MIN_POSITIVE, f64::INFINITY),
                "Les dimensions du bassin et son échelle doivent être strictement positives et finies.",
            ));
        }
        Ok(b)
    }

    /// Limites physiques et directionnelles du batteur associé à l'enceinte.
    pub fn limites_batteurs(self) -> Result<LimitesBatteurs, ErreurDomaine> {
        let b = self.to_bassin()?;
        let amort = self.zones_amortissement()?;
        let (directionnel, obliq_max, marge_lat) = match self {
            Self::LemN01Musoir
            | Self::LemN02
            | Self::LemBassin3D26x19 { .. }
            | Self::LemBassin3D34x19 { .. } => (true, 45.0, amort.largeur_amortisseur_lateral_m),
            Self::LemCanal2DHydra { .. } | Self::LemCanal2D { .. } => (false, 0.0, 0.0),
            Self::CustomBasin {
                obliquite_max_deg, ..
            } => {
                if !obliquite_max_deg.is_finite() || !(0.0..89.9).contains(&obliquite_max_deg) {
                    return Err(ErreurDomaine::new(
                        "EnceinteBassin::limites_batteurs",
                        "obliquite_max_deg",
                        obliquite_max_deg,
                        (0.0, 89.9),
                        "L'obliquité maximale du batteur doit appartenir à [0° ; 89,9°).",
                    ));
                }
                (obliquite_max_deg > 0.0, obliquite_max_deg, amort.largeur_amortisseur_lateral_m)
            }
        };
        Ok(LimitesBatteurs {
            x_batteur_m: 0.0,
            obliquite_min_deg: -obliq_max,
            obliquite_max_deg: obliq_max,
            x_utile_max_m: (b.longueur_m - amort.longueur_absorbeur_m).max(0.1 * b.longueur_m),
            demi_largeur_utile_m: (0.5 * b.largeur_m - marge_lat).max(0.1 * b.largeur_m),
            directionnel,
        })
    }

    /// Géométrie des zones d'amortissement passif (plage arrière et bords latéraux).
    pub fn zones_amortissement(self) -> Result<ZonesAmortissement, ErreurDomaine> {
        let b = self.to_bassin()?;
        let (long_abs, larg_lat, kr_nom) = match self {
            Self::LemN01Musoir => (3.5, 1.0, 0.08),
            Self::LemN02 => (2.5, 1.0, 0.08),
            Self::LemBassin3D26x19 { .. } => (2.5, 0.8, 0.08),
            Self::LemBassin3D34x19 { .. } => (3.0, 0.9, 0.08),
            Self::LemCanal2DHydra { .. } => (4.0, 0.0, 0.05),
            Self::LemCanal2D { .. } => (3.0_f64.min(0.25 * b.longueur_m), 0.0, 0.05),
            Self::CustomBasin {
                longueur_absorbeur_m,
                ..
            } => {
                if !longueur_absorbeur_m.is_finite()
                    || longueur_absorbeur_m < 0.0
                    || longueur_absorbeur_m >= b.longueur_m
                {
                    return Err(ErreurDomaine::new(
                        "EnceinteBassin::zones_amortissement",
                        "longueur_absorbeur_m",
                        longueur_absorbeur_m,
                        (0.0, b.longueur_m),
                        "La longueur d'absorbeur doit appartenir à [0 ; L_bassin).",
                    ));
                }
                (longueur_absorbeur_m, 0.0, 0.08)
            }
        };
        Ok(ZonesAmortissement {
            x_absorbeur_debut_m: (b.longueur_m - long_abs).max(0.0),
            longueur_absorbeur_m: long_abs,
            largeur_amortisseur_lateral_m: larg_lat,
            kr_nominal_absorbeur: kr_nom,
        })
    }

    /// Vérifie qu'un angle d'attaque oblique `beta_deg` respecte la capacité du batteur de l'enceinte.
    pub fn verifier_angle_attaque(self, beta_deg: f64) -> Result<(), ErreurDomaine> {
        if !beta_deg.is_finite() {
            return Err(ErreurDomaine::new(
                "EnceinteBassin::verifier_angle_attaque",
                "beta_deg",
                beta_deg,
                (-89.9, 89.9),
                "L'angle d'attaque doit être fini.",
            ));
        }
        let lim = self.limites_batteurs()?;
        if beta_deg < lim.obliquite_min_deg || beta_deg > lim.obliquite_max_deg {
            return Err(ErreurDomaine::new(
                "EnceinteBassin::verifier_angle_attaque",
                "beta_deg",
                beta_deg,
                (lim.obliquite_min_deg, lim.obliquite_max_deg),
                if !lim.directionnel {
                    "Le canal 2D ne génère que des houles frontales (β = 0°)."
                } else {
                    "Angle d'attaque hors plage du batteur directionnel de cette enceinte."
                },
            ));
        }
        Ok(())
    }

    /// Vérifie qu'un point `(x_m, y_m)` se trouve dans la veine d'essai utile de l'enceinte.
    pub fn contient_point_utile(self, x_m: f64, y_m: f64) -> Result<bool, ErreurDomaine> {
        if !x_m.is_finite() || !y_m.is_finite() {
            return Err(ErreurDomaine::new(
                "EnceinteBassin::contient_point_utile",
                "coordonnees",
                x_m,
                (0.0, f64::INFINITY),
                "Les coordonnées (x, y) doivent être finies.",
            ));
        }
        let lim = self.limites_batteurs()?;
        Ok(x_m >= lim.x_batteur_m
            && x_m <= lim.x_utile_max_m
            && y_m.abs() <= lim.demi_largeur_utile_m)
    }
}

impl Default for Bassin {
    fn default() -> Self {
        DEFAUT
    }
}

impl Bassin {
    /// Le facteur d'échelle de longueur `λ` (modèle/réel).
    ///
    /// Une échelle saisie à l'écran peut arriver sous deux formes : `1/60` ou
    /// `60`. Le second est l'usage courant dans un laboratoire (« on est au
    /// 60ᵉ »), donc on l'accepte : toute valeur `> 1` est lue comme un
    /// dénominateur. Une valeur nulle ou négative est ramenée au défaut, plutôt
    /// que de produire une division par zéro silencieuse.
    #[must_use]
    pub fn lambda(&self) -> f64 {
        let e = self.echelle;
        if !e.is_finite() || e <= 0.0 {
            DEFAUT.echelle
        } else if e > 1.0 {
            1.0 / e
        } else {
            e
        }
    }

    /// Le nombre de Froude n'est pas une entrée : c'est la **loi** de similitude.
    ///
    /// À Froude égal, toutes les grandeurs se mettent à l'échelle par des
    /// puissances de `λ` :
    ///
    /// | grandeur | facteur | pourquoi |
    /// |---|---|---|
    /// | longueur | `λ` | définition |
    /// | hauteur de houle | `λ` | c'est une longueur |
    /// | longueur d'onde | `λ` | c'est une longueur |
    /// | période | `√λ` | `T = L/c` et `c � √(gL)` |
    /// | célérité | `√λ` | `c � √(gL)` |
    /// | temps | `√λ` | même chose que la période |
    ///
    /// # Exemple vérifié
    ///
    /// `houle_modele(9,60 m, 14,20 s)` à `1/60` donne
    /// **`(0,160 m ; 1,833 s)`** — c'est le cas de contrôle du test
    /// `froude_houle_modele`.
    #[must_use]
    pub fn houle_modele(&self, hm0_reel: f64, tp_reel: f64) -> (f64, f64) {
        let l = self.lambda();
        let racine_l = l.sqrt();
        (hm0_reel * l, tp_reel * racine_l)
    }

    /// L'opération inverse : une hauteur et une période **modèle** converties en
    /// réel. Sert à légender une mesure de cuve.
    #[must_use]
    pub fn houle_reelle(&self, hm0_modele: f64, tp_modele: f64) -> (f64, f64) {
        let l = self.lambda();
        let racine_l = l.sqrt();
        (hm0_modele / l, tp_modele / racine_l)
    }

    /// La longueur d'onde au pied du générateur, **en mètres modèle**.
    ///
    /// Résout la vraie relation de dispersion `ω² = g·k·tanh(k·d)` par
    /// [`lem_physics::houle::resoudre_k`] — la même fonction que le reste du
    /// projet. On ne réécrit **pas** `ω² = g·k`, qui n'est valable qu'en eau
    /// profonde : à `d = 1 m` et `T = 1,83 s`, la longueur d'onde réelle est
    /// tronquée par le fond, et l'approche profonde se tromperait de plusieurs
    /// pour cent.
    ///
    /// # Paramètre
    ///
    /// `tp_modele` est une période **de modèle** (donc déjà à l'échelle). La
    /// profondeur employée est la profondeur **modèle** (`profondeur_m · λ`).
    ///
    /// # Erreurs
    ///
    /// Remonte [`ErreurDomaine`] de `resoudre_k` si la période ou la profondeur
    /// est hors domaine.
    pub fn longueur_onde(&self, tp_modele: f64) -> Result<f64, ErreurDomaine> {
        let d_modele = self.profondeur_modele();
        let k = resoudre_k(tp_modele, d_modele)?;
        Ok(std::f64::consts::TAU / k)
    }

    /// Profondeur d'eau **modèle** au laboratoire (m).
    #[must_use]
    pub fn profondeur_modele(&self) -> f64 {
        self.profondeur_m.max(1e-6)
    }

    /// Profondeur d'eau équivalente **prototype** (m nature) = `profondeur_modele / λ`.
    #[must_use]
    pub fn profondeur_prototype(&self) -> f64 {
        self.profondeur_modele() / self.lambda()
    }

    /// Profondeur effective **modèle** tenant compte du niveau d'eau nature (m ZH).
    #[must_use]
    pub fn profondeur_effective_modele(&self, niveau_eau_reel_m: f64) -> f64 {
        let dh = if niveau_eau_reel_m.is_finite() {
            niveau_eau_reel_m * self.lambda()
        } else {
            0.0
        };
        (self.profondeur_m + dh).max(1e-6)
    }

    /// Renvoie une copie du bassin avec un niveau d'eau nature appliqué en modèle.
    #[must_use]
    pub fn avec_niveau_eau(&self, niveau_eau_reel_m: f64) -> Self {
        Self {
            profondeur_m: self.profondeur_effective_modele(niveau_eau_reel_m),
            ..*self
        }
    }

    /// Les trois dimensions **modèle** `(longueur, largeur, profondeur)` en m laboratoire.
    #[must_use]
    pub fn dimensions_modele(&self) -> (f64, f64, f64) {
        (self.longueur_m, self.largeur_m, self.profondeur_m)
    }

    /// Le bassin tombe-t-il dans les limites d'un canevas exploitable ?
    ///
    /// Sert à l'interface : une échelle absurde ou une longueur nulle doivent se
    /// voir, pas produire une vue vide sans explication.
    #[must_use]
    pub fn est_valide(&self) -> bool {
        self.longueur_m.is_finite()
            && self.longueur_m > 0.0
            && self.largeur_m.is_finite()
            && self.largeur_m > 0.0
            && self.profondeur_m.is_finite()
            && self.profondeur_m > 0.0
            && self.lambda().is_finite()
            && self.lambda() > 0.0
    }

    /// Construit un [`Bassin`] à partir d'une enceinte LEM typée.
    pub fn depuis_enceinte(enceinte: EnceinteBassin) -> Result<Self, ErreurDomaine> {
        enceinte.to_bassin()
    }

    /// Ratio strict des masses volumiques prototype / modèle `ρ_p / ρ_m` (`AG-06`).
    ///
    /// Typiquement `1025.0 / 1000.0 = 1.025` entre eau de mer prototype et eau douce du LEM.
    pub fn facteur_densite(rho_prototype: f64, rho_modele: f64) -> Result<f64, ErreurDomaine> {
        if !rho_prototype.is_finite()
            || rho_prototype <= 0.0
            || !rho_modele.is_finite()
            || rho_modele <= 0.0
        {
            return Err(ErreurDomaine::new(
                "Bassin::facteur_densite",
                "rho_prototype / rho_modele",
                rho_prototype.min(rho_modele),
                (f64::MIN_POSITIVE, f64::INFINITY),
                "Les masses volumiques ρ_prototype et ρ_modele doivent être strictement positives et finies.",
            ));
        }
        Ok(rho_prototype / rho_modele)
    }

    /// Rapport d'échelle de Froude prototype / modèle pour les **forces** hydrodynamiques
    /// `F_proto / F_mod = (1 / λ)³ · (ρ_p / ρ_m)` (soit inversement `F_mod / F_proto = λ³ · (ρ_m / ρ_p)`).
    pub fn facteur_force_proto_sur_modele(
        &self,
        rho_prototype: f64,
        rho_modele: f64,
    ) -> Result<f64, ErreurDomaine> {
        let ratio_rho = Self::facteur_densite(rho_prototype, rho_modele)?;
        let l = self.lambda();
        Ok(ratio_rho / (l * l * l))
    }

    /// Rapport d'échelle de Froude prototype / modèle pour les **pressions et contraintes**
    /// `p_proto / p_mod = (1 / λ) · (ρ_p / ρ_m)` selon `AG-06`.
    pub fn facteur_pression_proto_sur_modele(
        &self,
        rho_prototype: f64,
        rho_modele: f64,
    ) -> Result<f64, ErreurDomaine> {
        let ratio_rho = Self::facteur_densite(rho_prototype, rho_modele)?;
        Ok(ratio_rho / self.lambda())
    }

    /// Le nombre de Froude d'une houle donnée — pour l'affichage.
    ///
    /// `Fr = c/√(g·d)` avec `c` la célérité de phase au pic. Ce n'est pas une
    /// grandeur de dimensionnement, c'est un contrôle de vraisemblance.
    #[must_use]
    pub fn nombre_froude(&self, tp_modele: f64) -> Option<f64> {
        let d = self.profondeur_modele();
        let k = resoudre_k(tp_modele, d).ok()?;
        let omega = std::f64::consts::TAU / tp_modele;
        let c = omega / k;
        Some(c / (G * d).sqrt())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **La loi de Froude, vérifiée sur le cas de contrôle imposé.**
    ///
    /// `(9,60 m ; 14,20 s)` à `1/60` doit donner `(0,160 m ; 1,833 s)`.
    ///
    /// Les rapports du LEM citent ce couple comme le cas de dimensionnement du
    /// secteur. Si ce test tombe, c'est que la similitude est mal appliquée — et
    /// **toute** la vue est fausse, parce que toutes les longueurs en dérivent.
    #[test]
    fn froude_houle_modele() {
        let b = Bassin::default();
        let (hm0, tp) = b.houle_modele(9.60, 14.20);
        assert!(
            (hm0 - 0.160).abs() < 1e-3,
            "Hm0 modèle = {hm0} m, attendu 0,160 ± 0,001"
        );
        assert!(
            (tp - 1.833).abs() < 1e-3,
            "Tp modèle = {tp} s, attendu 1,833 ± 0,001"
        );
    }

    /// **L'invariance de similitude : `H/L` est identique en modèle et en réel.**
    ///
    /// C'est la propriété qui définit une similitude de Froude correcte. Si
    /// l'échelle déformait la cambrure, la houle du modèle ne représenterait pas
    /// la houle réelle : c'est précisément ce qu'on teste ici, de façon
    /// indépendante du calcul de `λ`.
    #[test]
    fn la_cambrure_est_invariante() {
        let b = Bassin::default();
        let (hm0_m, tp_m) = b.houle_modele(9.60, 14.20);

        // Bassin réel 1,0 m au laboratoire -> Hm0_m = 0,16 m -> H/d = 0,16 (physique, non déferlé).
        assert!(hm0_m / b.profondeur_modele() < 0.78);

        // En modèle : L depuis la dispersion VRAIE (tanh) à d_mod = 1,0 m.
        let l_m = b.longueur_onde(tp_m).expect("dispersion modèle");
        let cambrure_m = hm0_m / l_m;

        // En réel : même houle à la profondeur prototype équivalente d_proto = 60,0 m.
        let b_reel = Bassin {
            echelle: 1.0,
            profondeur_m: b.profondeur_prototype(),
            ..b
        };
        let l_r = b_reel.longueur_onde(14.20).expect("dispersion réelle");
        let cambrure_r = 9.60 / l_r;

        let l0_m = G * tp_m * tp_m / std::f64::consts::TAU;
        let l0_r = G * 14.20 * 14.20 / std::f64::consts::TAU;
        let cambrure_0_m = hm0_m / l0_m;
        let cambrure_0_r = 9.60 / l0_r;

        assert!(
            (cambrure_0_m - cambrure_0_r).abs() < 1e-12,
            "H/L0 doit être EXACTEMENT invariant : modèle {cambrure_0_m}, réel {cambrure_0_r}"
        );
        // En similitude exacte (d_proto = d_mod / λ), H/L en eau finie est
        // lui aussi invariant à la précision numérique.
        assert!(
            (cambrure_m - cambrure_r).abs() / cambrure_r < 1e-9,
            "cambrure en eau finie : modèle {cambrure_m:.9}, réel {cambrure_r:.9}"
        );
    }

    /// L'inverse de `houle_modele` redonne l'entrée.
    #[test]
    fn aller_retour_modele_reel() {
        let b = Bassin::default();
        let (hm, tp) = b.houle_modele(9.60, 14.20);
        let (hm2, tp2) = b.houle_reelle(hm, tp);
        assert!((hm2 - 9.60).abs() < 1e-9, "{hm2}");
        assert!((tp2 - 14.20).abs() < 1e-9, "{tp2}");
    }

    /// Une échelle saisie « 60 » est comprise comme 1/60.
    #[test]
    fn echelle_denominateur_acceptee() {
        let b = Bassin {
            echelle: 60.0,
            ..Bassin::default()
        };
        assert!((b.lambda() - 1.0 / 60.0).abs() < 1e-12);
    }

    /// Une échelle absurde ne produit pas de division par zéro.
    #[test]
    fn echelle_absurde_retombe_sur_le_defaut() {
        for e in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            let b = Bassin {
                echelle: e,
                ..Bassin::default()
            };
            assert!(
                (b.lambda() - DEFAUT.echelle).abs() < 1e-12,
                "échelle {e} doit retomber sur le défaut"
            );
        }
    }

    /// La longueur d'onde modèle est cohérente : comprise entre la borne
    /// profonde et la borne peu profonde.
    ///
    /// ⚠� Correction d'un raisonnement faux : une première version affirmait
    /// `L > T·√(g·d)`. C'est l'inverse. En eau peu profonde la vitesse de phase
    /// tend vers `√(g·d)` **par le haut**, donc `L = c·T > T·√(g·d)`. La
    /// mesure le montre : `L = 0,7387 m` contre `T·√(g·d) = 0,7411 m` — l'écart
    /// est de 0,3 %, et c'est exactement la queue de `tanh(kh)` qui s'approche
    /// de 1 sans l'atteindre. La borne basse est donc la **borne profonde**
    /// divisée par rien : `L < L₀`, et `L ≥ T·√(g·d)` avec une marge.
    #[test]
    fn longueur_onde_dans_les_bornes() {
        let b = Bassin::default();
        let (_, tp_m) = b.houle_modele(9.60, 14.20);
        let l = b.longueur_onde(tp_m).unwrap();
        let l0 = G * tp_m * tp_m / std::f64::consts::TAU;
        let l_peu_profond = tp_m * (G * b.profondeur_modele()).sqrt();
        assert!(l > 0.0 && l.is_finite());
        assert!(l < l0, "L={l} doit être < L0={l0}");
        assert!(
            l < l_peu_profond,
            "L={l} doit être < L(courte)={l_peu_profond}"
        );
        let k = std::f64::consts::TAU / l;
        let omega = std::f64::consts::TAU / tp_m;
        let residu = (omega * omega - G * k * (k * b.profondeur_modele()).tanh()).abs();
        assert!(residu < 1e-10, "résidu dispersion = {residu}");
    }

    /// Un bassin vide est signalé invalide, pas silencieusement dessiné.
    #[test]
    fn bassin_vide_est_invalide() {
        let b = Bassin {
            longueur_m: 0.0,
            ..Bassin::default()
        };
        assert!(!b.est_valide());
    }

    #[test]
    fn enceintes_lem_limites_et_densite_froude() {
        let n01 = EnceinteBassin::LemN01Musoir;
        let b01 = Bassin::depuis_enceinte(n01).unwrap();
        assert_eq!(b01.dimensions_modele(), (36.3, 26.0, 1.0));
        assert_eq!(n01.provenance(), "[L]");
        assert!(n01.verifier_angle_attaque(30.0).is_ok());
        assert!(n01.verifier_angle_attaque(60.0).is_err());

        let n02 = EnceinteBassin::LemN02;
        let b02 = n02.to_bassin().unwrap();
        assert_eq!(b02.dimensions_modele(), (18.0, 26.0, 1.0));
        assert!(n02.contient_point_utile(8.0, 4.0).unwrap());
        assert!(!n02.contient_point_utile(17.9, 0.0).unwrap()); // dans la plage amortissante

        let canal = EnceinteBassin::canal_2d_nominal();
        assert_eq!(canal.provenance(), "[NV]");
        assert!(canal.verifier_angle_attaque(0.0).is_ok());
        assert!(canal.verifier_angle_attaque(10.0).is_err());

        // Facteur de densité eau de mer (1025) vs eau douce (1000) selon AG-06
        let ratio = Bassin::facteur_densite(RHO_EAU_MER, RHO_EAU_DOUCE).unwrap();
        assert!((ratio - 1.025).abs() < 1e-12);
        let fac_p = b01.facteur_pression_proto_sur_modele(RHO_EAU_MER, RHO_EAU_DOUCE).unwrap();
        let fac_f = b01.facteur_force_proto_sur_modele(RHO_EAU_MER, RHO_EAU_DOUCE).unwrap();
        assert!((fac_p - 60.0 * 1.025).abs() < 1e-9);
        assert!((fac_f - 60.0_f64.powi(3) * 1.025).abs() < 1e-6);

        // Rejets domaine AG-03
        assert!(Bassin::facteur_densite(0.0, 1000.0).is_err());
        assert!(Bassin::facteur_densite(1025.0, -1.0).is_err());
    }
}

