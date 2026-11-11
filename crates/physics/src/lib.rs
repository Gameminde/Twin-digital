//! Noyau physique du LEM — formules sourcées, vérifiées, traçables.
//!
//! # Règle absolue du crate
//!
//! **Aucune formule sans source.** Chaque module exporte son identifiant, sa
//! provenance (`[V]` / `[L]` / `[C]` / `[NV]`) et son domaine de validité.
//! Un calcul hors domaine retourne une [`ErreurDomaine`], jamais une valeur
//! extrapolée en silence.
//!
//! # Hiérarchie VVUQ (ASME V&V 10)
//!
//! Ce crate vise le **niveau 2 : vérification de code**. Les tests de
//! `tests/verification_codage.rs` vérifient la solution manufacturée et l'ordre
//! de convergence — pas seulement « ça a l'air juste ».
//!
//! Voir `docs/PLAN_VV.md` pour les critères chiffrés.

pub mod cinematique;
pub mod erreur;
pub mod eurotop;
pub mod houle;
pub mod morison;
pub mod spectre;
pub mod stabilite;

pub use erreur::{ErreurDomaine, Provenance};

/// Constante d'accélération de la pesanteur (m·s⁻²).
///
/// Valeur normale conventionnelle du Système international. Utilisée partout
/// dans le crate plutôt que recopiée : une constante qui diverge d'un module à
/// l'autre est un défaut invisible.
pub const G: f64 = 9.80665;
