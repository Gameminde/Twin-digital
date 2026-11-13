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
pub mod ouvrage;
pub mod physique;
pub mod vue;

// ⚠️ RÉEXPORTS ATTENDUS PAR LES FICHIERS INCLUS — ne pas retirer.
//
// Les fichiers de `crates/physics` inclus par `#[path]` dans [`physique`]
// écrivent `use crate::erreur::ErreurDomaine;` et `use crate::G;`. Dans leur
// crate d'origine, `crate` désigne `lem-physics` ; inclus ici, il désigne
// `lem-scene`. Ces deux réexports rendent les chemins valides **sans modifier
// une ligne** des fichiers d'origine — condition pour qu'il n'y ait qu'UNE
// seule version de la dispersion dans le projet.
pub use physique::erreur;
pub use physique::G;

pub use bassin::{Bassin, Parois};
pub use houle::ChampHoule;
pub use ouvrage::{CotesOuvrage, Ouvrage};
