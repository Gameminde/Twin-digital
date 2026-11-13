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
pub mod barrage;
pub mod cinematique;
pub mod erreur;
pub mod eurotop;
pub mod houle;
pub mod morison;
// ⚠️⚠️ **`residu` est DÉSACTIVÉ du build tant qu'il ne compile pas.**
//
// Constat du 13/11/2026 : le module a été écrit par un agent en parallèle, il
// **n'a aucun appelant** dans `physics`, `domain` ni `app` (vérifié), et ses
// erreurs de compilation **changent entre deux builds** — il était encore en
// cours d'écriture. Il cassait `lem-physics`, donc `lem-domain` et `lem-app`,
// donc les 272 tests du projet.
//
// Un module sans appelant ne doit pas bloquer le workspace. Réactiver cette
// ligne **dès que** `cargo build -p lem-physics` passe avec le module.
//
// Et quand il sera réactivé : il ne doit PAS être branché sur EurOtop. Le modèle
// entraîné perd contre la formule (biais +0,52 décade, within_factor_2 20 % contre
// 27 %) — voir l'en-tête de `residu.rs`.
//
// ✅ RÉACTIVÉ le 13/11/2026 : `cargo build -p lem-physics` passe (exit 0) et
// `cargo test -p lem-physics` aussi. Le module est stable, sans appelant dans
// `eurotop`, et couvert par `tests/garde_fous_residu.rs` (7 garde-fous).
//
// ⚠️ Historique : cette ligne a été désactivée DEUX fois par des écritures
// concurrentes, sur la foi d'un état périmé du fichier. Avant de la
// re-désactiver, rejouer `cargo build -p lem-physics` : si l'exit code est 0,
// le motif de désactivation n'est plus valable.
pub mod residu;
pub mod spectre;
pub mod stabilite;

pub use erreur::{ErreurDomaine, Provenance};

/// Constante d'accélération de la pesanteur (m·s⁻²).
///
/// Valeur normale conventionnelle du Système international. Utilisée partout
/// dans le crate plutôt que recopiée : une constante qui diverge d'un module à
/// l'autre est un défaut invisible.
pub const G: f64 = 9.80665;



