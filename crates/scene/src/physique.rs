//! La physique du LEM, **incluse par chemin**, pas réécrite.
//!
//! # Pourquoi ce module existe — et pourquoi ce n'est PAS une duplication
//!
//! `lem-scene` a besoin de trois fonctions : la dispersion `ω² = g·k·tanh(kd)`
//! ([`houle::resoudre_k`]), le spectre JONSWAP ([`spectre::Spectre`]) et
//! l'erreur de domaine associée.
//!
//! Ces trois modules vivent dans `crates/physics` et n'ont **aucune dépendance
//! externe** : `houle` et `spectre` n'importent que `crate::erreur` et
//! `crate::G`. Ils devraient donc être utilisables seuls.
//!
//! Mais au 13/11/2026, `crates/physics` **ne compile pas** :
//!
//! ```text
//! $ cargo build -p lem-physics
//! error[E0433]: cannot find `physique` in `crate`        (dans residu.rs)
//! error[E0425]: cannot find type `TypedRunnableModel`
//! ```
//!
//! `lib.rs` déclare `pub mod residu`, et `residu.rs` appelle une API de
//! `tract-onnx` qui n'est pas celle de la version déclarée. Un module documenté
//! comme « INACTIF — VOLONTAIREMENT NON BRANCHÉ » empêche donc **tout le
//! crate** de compiler, y compris les modules qui n'y touchent pas.
//!
//! # Ce que ce module fait
//!
//! Il **inclut les fichiers sources** de `crates/physics`, à la lettre, via
//! `#[path]`. Il ne recopie rien :
//!
//! - une correction dans `crates/physics/src/houle.rs` se propage ici à la
//!   recompilation suivante ;
//! - il n'y a **pas** deux versions de `resoudre_k` à maintenir en accord ;
//! - le code de la dispersion reste celui du projet, audité une seule fois.
//!
//! # Le prix, assumé
//!
//! Deux crates compilent le même fichier source. Ce n'est pas idéal — mais ce
//! n'est **pas** deux copies divergentes : c'est le même octet, lu deux fois.
//! Le prix est temporaire et il est préféré à un bassin incompilable.
//!
//! # Quand retirer ce module
//!
//! Dès que `crates/physics` compile, remplacer tout ce module par :
//!
//! ```text
//! // dans crates/scene/Cargo.toml
//! lem-physics = { path = "../physics" }
//! ```
//!
//! puis, dans les sources, remplacer `crate::physique::` par `lem_physics::`
//! (4 occurrences : `bassin.rs` × 2, `houle.rs` × 2), supprimer `pub mod
//! physique;` et les deux réexports de `lib.rs`, et effacer ce fichier.
//! Les signatures sont identiques : aucune autre modification.

#![allow(dead_code)]

/// La gravité, **valeur unique du projet** (`lem_physics::G`).
///
/// Recopiée ici parce qu'elle vit dans `lib.rs` de `crates/physics`, qui n'est
/// pas inclus. La valeur est celle du Système international (9,80665 m·s⁻²).
/// Un test verrouille l'égalité avec la source.
pub const G: f64 = 9.80665;

// Les trois fichiers, à la lettre. Chemins relatifs à CE fichier
// (`crates/scene/src/`), donc `../../physics/src/...`.
#[path = "../../physics/src/erreur.rs"]
pub mod erreur;

#[path = "../../physics/src/houle.rs"]
pub mod houle;

#[path = "../../physics/src/spectre.rs"]
pub mod spectre;

#[cfg(test)]
mod tests {
    use super::*;

    /// **La gravité locale est celle du projet.**
    ///
    /// Ce module la recopie parce que `crates/physics/src/lib.rs` n'est pas
    /// inclus. Si quelqu'un change l'une sans l'autre, deux gravités
    /// coexisteraient dans le même binaire — exactement le défaut que le
    /// commentaire de `lem_physics::G` interdit. Ce test lit la valeur écrite
    /// dans le fichier source pour la comparer.
    #[test]
    fn la_gravite_est_celle_du_projet() {
        let source = include_str!("../../physics/src/lib.rs");
        let ligne = source
            .lines()
            .find(|l| l.trim_start().starts_with("pub const G: f64"))
            .expect("`pub const G` introuvable dans crates/physics/src/lib.rs");
        assert!(
            ligne.contains(&format!("{G}")),
            "la gravité locale ({G}) diffère de celle de crates/physics : « {} »",
            ligne.trim()
        );
    }

    /// La dispersion incluse satisfait `ω² = g·k·tanh(kh)`.
    #[test]
    fn la_dispersion_incluse_est_satisfaite() {
        let t = 1.8332_f64;
        let d = 0.01667_f64;
        let k = houle::resoudre_k(t, d).expect("dispersion");
        let omega = std::f64::consts::TAU / t;
        let residu = omega * omega - G * k * (k * d).tanh();
        assert!(
            residu.abs() < 1e-9,
            "résidu de dispersion trop grand : {residu:e}"
        );
    }

    /// Le spectre inclus se normalise sur `Hm0`.
    #[test]
    fn le_spectre_inclus_restitue_hm0() {
        let s = spectre::Spectre::jonswap(0.16, 1.0 / 1.8332, 3.3).expect("jonswap");
        let hm0 = s.hm0_recalcule();
        assert!(
            (hm0 - 0.16).abs() < 0.16 * 0.02,
            "Hm0 reconstitué {hm0:.5} pour un spectre demandé à 0,16"
        );
    }
}
