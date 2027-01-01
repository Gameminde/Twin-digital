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

// Barrage (exigence P-03) — débit de déversoir `Q = C·L·H^1.5`, SI strict.
// Source : USBR *Design of Small Dams* via Şentürk DOI 10.18400/tjce.1427060 ;
// la conversion des coefficients US->SI est documentée dans le module.
pub mod affouillement;
pub mod barrage;
pub mod bassin;
pub mod caisson;
pub mod cinematique;
pub mod cummins_6dof;
pub mod dean;
pub mod dispersion_p01;
pub mod erreur;
pub mod eurotop;
pub mod extremes;
pub mod houle;
pub mod immersed_sdf;
pub mod morison;
pub mod port_agitation;
pub mod propagation;
pub mod qualification_p01;
pub mod solveur_2d;
pub mod solveur_celeris;
pub mod solveur_nlsw;
pub mod spectre;
pub mod stabilite;
pub mod terrain;

pub use erreur::{ErreurDomaine, Provenance};

/// Constante d'accélération de la pesanteur (m·s⁻²).
///
/// Valeur normale conventionnelle du Système international. Utilisée partout
/// dans le crate plutôt que recopiée : une constante qui diverge d'un module à
/// l'autre est un défaut invisible.
pub const G: f64 = 9.80665;



