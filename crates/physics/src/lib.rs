//! Noyau physique du LEM â€” formules sourcÃ©es, vÃ©rifiÃ©es, traÃ§ables.
//!
//! # RÃ¨gle absolue du crate
//!
//! **Aucune formule sans source.** Chaque module exporte son identifiant, sa
//! provenance (`[V]` / `[L]` / `[C]` / `[NV]`) et son domaine de validitÃ©.
//! Un calcul hors domaine retourne une [`ErreurDomaine`], jamais une valeur
//! extrapolÃ©e en silence.
//!
//! # HiÃ©rarchie VVUQ (ASME V&V 10)
//!
//! Ce crate vise le **niveau 2 : vÃ©rification de code**. Les tests de
//! `tests/verification_codage.rs` vÃ©rifient la solution manufacturÃ©e et l'ordre
//! de convergence â€” pas seulement Â« Ã§a a l'air juste Â».
//!
//! Voir `docs/PLAN_VV.md` pour les critÃ¨res chiffrÃ©s.

pub mod cinematique;
pub mod erreur;
pub mod eurotop;
pub mod houle;
pub mod morison;
// âš ï¸âš ï¸ **`residu` est DÃ‰SACTIVÃ‰ du build tant qu'il ne compile pas.**
//
// Constat du 13/11/2026 : le module a Ã©tÃ© Ã©crit par un agent en parallÃ¨le, il
// **n'a aucun appelant** dans `physics`, `domain` ni `app` (vÃ©rifiÃ©), et ses
// erreurs de compilation **changent entre deux builds** â€” il Ã©tait encore en
// cours d'Ã©criture. Il cassait `lem-physics`, donc `lem-domain` et `lem-app`,
// donc les 272 tests du projet.
//
// Un module sans appelant ne doit pas bloquer le workspace. RÃ©activer cette
// ligne **dÃ¨s que** `cargo build -p lem-physics` passe avec le module.
//
// Et quand il sera rÃ©activÃ© : il ne doit PAS Ãªtre branchÃ© sur EurOtop. Le modÃ¨le
// entraÃ®nÃ© perd contre la formule (biais +0,52 dÃ©cade, within_factor_2 20 % contre
// 27 %) â€” voir l'en-tÃªte de `residu.rs`.
//
// âœ… RÃ‰ACTIVÃ‰ le 13/11/2026 : `cargo build -p lem-physics` passe (exit 0) et
// `cargo test -p lem-physics` aussi. Le module est stable, sans appelant dans
// `eurotop`, et couvert par `tests/garde_fous_residu.rs` (7 garde-fous).
//
// âš ï¸ Historique : cette ligne a Ã©tÃ© dÃ©sactivÃ©e DEUX fois par des Ã©critures
// concurrentes, sur la foi d'un Ã©tat pÃ©rimÃ© du fichier. Avant de la
// re-dÃ©sactiver, rejouer `cargo build -p lem-physics` : si l'exit code est 0,
// le motif de dÃ©sactivation n'est plus valable.
pub mod residu;
pub mod spectre;
pub mod stabilite;

pub use erreur::{ErreurDomaine, Provenance};

/// Constante d'accÃ©lÃ©ration de la pesanteur (mÂ·sâ»Â²).
///
/// Valeur normale conventionnelle du SystÃ¨me international. UtilisÃ©e partout
/// dans le crate plutÃ´t que recopiÃ©e : une constante qui diverge d'un module Ã 
/// l'autre est un dÃ©faut invisible.
pub const G: f64 = 9.80665;



