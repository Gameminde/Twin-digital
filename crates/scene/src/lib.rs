//! # `lem-scene` — le jumeau numérique du bassin à houle
//!
//! **Ce crate simule, il ne dessine pas.** La surface libre est un champ
//! résolu par la physique du projet (`lem_physics`) ; la vue ne fait que lire
//! ce champ.
//!
//! # Les trois couches
//!
//! | module | rôle | dépend de |
//! |---|---|---|
//! | [`bassin`] | la cuve, l'échelle, la loi de Froude | `lem_physics::houle` |
//! | [`houle`] | le champ `η(x, y, t)`, clapotis compris | `lem_physics::spectre` |
//! | [`ouvrage`] | la maquette générée depuis les cotes | [`bassin`] |
//! | [`vue`] | le tracé 2D | [`houle`], [`ouvrage`] |
//!
//! # Ce qui est vérifiable, et comment
//!
//! Chaque module porte ses tests de propriété physique :
//!
//! - `bassin` : la loi de Froude sur le cas de contrôle `(9,60 m ; 14,20 s)`
//!   à 1/60 → `(0,160 m ; 1,833 s)` ;
//! - `bassin` : l'invariance de la cambrure `H/L` entre modèle et réel ;
//! - `houle` : le clapotis double l'amplitude, et ses ventres ne se déplacent
//!   pas dans le temps ;
//! - `ouvrage` : le cube de 2,0 m fait 3,33 cm au 1/60.
//!
//! # Ce qui n'est PAS dans ce crate, volontairement
//!
//! - Aucun rendu 3D par défaut. La vue est en **2D pure egui** : elle demande
//!   zéro GPU et tourne sur n'importe quel poste, y compris ceux dont le pilote
//!   graphique est blacklisté.
//! - Aucun chiffre de laboratoire en dur dans la physique : les cotes sont
//!   paramétriques, les valeurs par défaut sont documentées comme provisoires.

#![forbid(unsafe_code)]
#![warn(missing_docs)]

pub mod bassin;
pub mod essais;
pub mod houle;
pub mod jumeau;
pub mod ouvrage;
#[cfg(feature = "gui")]
pub mod vue;

pub use lem_physics::erreur;
pub use lem_physics::G;

pub use bassin::{
    Bassin, EnceinteBassin, LimitesBatteurs, Parois, RHO_EAU_DOUCE, RHO_EAU_MER, ZonesAmortissement,
};
pub use houle::ChampHoule;
pub use jumeau::{
    BancSondes, BilanConditionnementSondes, BilanSimilitude, BilanSimilitudeDensite,
    ConfrontationMesure, PlanCapteurs, PresetPlanCapteurs, RelevePlanCapteurs, RoleSonde,
    TypeCapteur, separer_ondes_multi_sondes, separer_spectre_plan_capteurs,
    verifier_conditionnement_positions, verifier_conditionnement_sondes,
};
pub use ouvrage::{CotesOuvrage, Ouvrage};
