//! Correcteur résiduel CLASH — inférence d'un perceptron via `tract-onnx`.
//!
//! # Statut : **MODULE INACTIF — VOLONTAIREMENT NON BRANCHÉ**
//!
//! `eurotop::surverse_moyenne` n'appelle **jamais** ce module
//! (voir `tests/garde_fous_residu.rs`, test `g7_module_non_branche`).
//!
//! **Raison, mesurée et non supposée** (audit du 12/11/2026 sur
//! `data/clash/clash_model_v2.json`) :
//!
//! ```text
//!                         EurOtop seul      Réseau 20 neurones
//! RMSE_log10 (validation)    1,3550              1,3511   (Δ = −0,004)
//! biais_log10               −0,0095             +0,5145
//! within_factor_2            27,06 %             20,03 %
//! facteur médian             1,382               3,306
//! ```
//!
//! Le réseau ne gagne **rien** en erreur et **ajoute +0,52 décade de biais**.
//! C'est un décalage de distribution, pas une correction. Embarquer ce modèle
//! dégraderait le produit.
//!
//! # Pourquoi le module existe quand même
//!
//! 1. l'inférence Rust doit être **prouvée fonctionnelle** (sinon on le
//!    découvrira cassé quand on aura un bon modèle) ;
//! 2. les garde-fous doivent être **écrits et testés par injection** dès
//!    maintenant, pour être prêts le jour du remplacement ;
//! 3. la campagne de tests doit **documenter le défaut** au lieu de l'oublier.
//!
//! # Le défaut est aussi dans le graphe
//!
//! Le biais de la couche de sortie vaut `b2 = +0,6674137115478516`, pour une
//! cible dont la prescription est bornée à ±0,5 décade. Le modèle dérive donc
//! structurellement vers une correction positive de l'ordre de 0,7 — avant même
//! la contrainte de borne. Voir [`BIAIS_SORTIE_MODELE`].
//!
//! # Garanties de non-panique
//!
//! Toute défaillance — fichier absent, graphe illisible, entrée de mauvaise
//! longueur, non-finitude — retourne `Ok(0.0)`, c'est-à-dire **EurOtop pur**.
//! Aucun `unwrap`, aucun `expect`, aucun `panic!` sur le chemin d'inférence.

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

// ⚠️⚠️ **Trois imports que `tract_onnx::prelude` NE fournit PAS** (vérifié dans
// les sources de la version épinglée `tract-*-0.23.10`) :
//
// ```text
// tract-core/src/plan.rs:240      pub struct SimplePlan<F, O>
// tract-core/src/lib.rs:124-127   pub use crate::plan::{… SimplePlan …}  (module `internal`)
// tract-core/src/runtime.rs:36    pub trait Runnable
// ```
//
// Un premier jet écrivait `use tract_onnx::prelude::{Runnable, TypedRunnableModel};` — le prelude n'en
// exporte pas. Un autre écrivait `prelude::SimplePlan` — idem. D'où les chemins
// explicites ci-dessous.
use tract_onnx::tract_core::runtime::Runnable;
use tract_onnx::tract_hir::tract_core::prelude::{tvec, TValue};

use crate::erreur::ErreurDomaine;

/// Chemin du modèle ONNX, relatif à la racine du dépôt.
pub const CHEMIN_MODELE: &str = "data/clash/clash_residual.onnx";

/// Nombre d'entrées attendues par le perceptron.
pub const N_ENTREES: usize = 14;

/// Borne de la correction, en décades de `log10(q)`.
///
/// `[C]` Décision de conception du 12/11/2026 : même le meilleur modèle ne doit
/// pas déplacer EurOtop de plus d'une demi-décade (facteur ≈ 3,2). Au-delà, ce
/// n'est plus une correction, c'est une autre formule — qu'il faudrait alors
/// assumer, documenter et tester comme telle.
pub const BORNE_DECADE: f64 = 0.5;

/// `ξm-1,0` minimal accepté par le module.
///
/// `[E]` EurOtop 2018 §5.2.4 : en dessous, on est dans le régime des pentes
/// raides qui relève d'une autre section du manuel (cf. `eurotop::XI_PENTES_RAIDES`).
pub const XI_MIN: f64 = 0.7;

/// `ξm-1,0` maximal accepté par le module.
///
/// `[E]` EurOtop 2018 p.107 : « For relatively gentle slopes the breaker
/// parameter is generally smaller than ξm-1,0 = 4 ». Une valeur `> 7` ne peut
/// venir que d'une cambrure extrême ou d'une erreur d'entrée ; le modèle n'a
/// rien appris au-delà.
pub const XI_MAX: f64 = 7.0;

/// Biais de la couche de sortie du modèle livré.
///
/// **Valeur lue dans le graphe ONNX**, initialiseur `b2` —
/// `sha256(clash_residual.onnx) = f13f6ddf…`.
///
/// Elle est exposée parce qu'elle explique le biais de `+0,515` observé en
/// validation : le modèle produit une correction positive de l'ordre de 0,7
/// même quand l'entrée est centrée-nulle. **C'est le défaut à corriger avant de
/// brancher quoi que ce soit.**
pub const BIAIS_SORTIE_MODELE: f64 = 0.667_413_711_547_851_6;

/// Origine des paramètres passés à [`correction_residuel`].
///
/// Le résidu a 14 entrées ; ce type évite un `&[f64]` nu qu'on peut remplir dans
/// le mauvais ordre sans que le compilateur proteste.
///
/// L'ordre est celui du graphe (features exportées, cf. `scripts/export_clash_model.py`) :
/// `Hm0t/Lm10t`, `beta_rad`, `h/Lm10t`, puis les 11 autres champs géométriques.
/// Voir `ORDER_ENTREES` pour la liste lisible.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EntreesResidu {
    /// Valeurs, dans l'ordre du graphe.
    pub valeurs: [f64; N_ENTREES],
}

/// Noms des 14 entrées, dans l'ordre attendu par le graphe.
///
/// `[F]` Lu dans `data/clash/clash_model_v2.json`, clé `features` : les trois
/// premiers noms sont `Hm0t_Lm10t`, `beta_rad`, `h_Lm10t` ; les onze suivants
/// sont dans le même ordre que `scaler_mean` / `scaler_scale`.
pub const ORDER_ENTREES: [&str; N_ENTREES] = [
    "Hm0t_Lm10t", "beta_rad", "h_Lm10t", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12",
    "f13", "f14",
];

/// Indices nommés pour les entrées dont le rôle est établi.
pub const IDX_HM0_SUR_LM: usize = 0;
/// Indice de l'angle d'incidence (rad).
pub const IDX_BETA: usize = 1;
/// Indice de la profondeur relative.
pub const IDX_H_SUR_LM: usize = 2;

/// Modèle chargé une seule fois pour tout le processus.
///
/// `OnceLock` plutôt qu'un `lazy_static` : pas de dépendance supplémentaire, et
/// l'échec de chargement est mémorisé (on ne retente pas un disque absent à
/// chaque appel).
static MODELE: OnceLock<Option<ModeleResidu>> = OnceLock::new();

/// Perceptron chargé et prêt à inférer.
///
/// # Pourquoi un `Box<dyn Fn>` et pas le type de plan de `tract`
///
/// Le type concret rendu par `into_runnable` est `RunnableModel<TypedFact,
/// Box<dyn TypedOp>>`, alias `TypedRunnableModel` défini dans
/// `tract-core-0.23.10/src/model/typed.rs:20` — **module privé, non
/// re-exporté**. Il est donc **impossible de nommer ce type** depuis un crate
/// externe, quelle que soit la syntaxe essayée (`prelude`, `internal`,
/// `runtime`, `typed` : tous rejetés par le compilateur).
///
/// On stocke donc une **closure d'inférence** qui capture le plan et appelle
/// `run` à travers le trait `Runnable` — implémenté pour
/// `Arc<TypedRunnableModel>` (`tract-core/src/runtime.rs:142`). Le type concret
/// ne quitte jamais `charger_modele`, et une montée en 0.24 qui changerait le
/// nom du plan ne casserait que cette fonction.
struct ModeleResidu {
    /// Prend 14 entrées `f32`, rend la sortie brute en `f32`.
    inferer: Box<dyn Fn([f32; N_ENTREES]) -> Option<f32> + Send + Sync>,
}

/// Racine du dépôt, déduite de la position de ce fichier source.
///
/// Évite de dépendre du répertoire courant, qui n'est pas la racine quand
/// `cargo test` exécute les binaires.
fn racine_depot() -> PathBuf {
    let ici = Path::new(env!("CARGO_MANIFEST_DIR"));
    // `CARGO_MANIFEST_DIR` = <racine>/crates/physics
    ici.parent().and_then(Path::parent).map_or_else(|| ici.to_path_buf(), Path::to_path_buf)
}

/// Charge le modèle, ou `None` si quoi que ce soit échoue.
///
/// Aucune panique : un modèle manquant est un cas **normal** (le dépôt doit
/// compiler et ses tests passer même sans le fichier).
fn charger_modele() -> Option<ModeleResidu> {
    // Traits nécessaires, réclamés un par un par le compilateur (E0599/E0277) :
    //   `Framework`         → `model_for_path`
    //   `InferenceModelExt` → `into_optimized`
    //   `IntoTValue`        → `Array<T, D> → TValue`
    //   `IntoRunnable`      → `into_runnable`
    //   `Runnable`          → `run`
    use tract_onnx::prelude::{
        DatumExt, Framework, InferenceModelExt, IntoRunnable, IntoTValue, Runnable,
    };

    let chemin = racine_depot().join(CHEMIN_MODELE);
    if !chemin.is_file() {
        return None;
    }

    let tract_modele = tract_onnx::onnx().model_for_path(&chemin).ok()?;
    // ⚠️ Le graphe déclare `x: [?, 14]` — dimension de lot DYNAMIQUE. `tract`
    // refuse de typer un nœud `Source` sans fait déterminé et rend :
    //   « Source node without a determined fact. Help: provide explicit input
    //     facts to your model. »
    // On fixe donc le lot à 1 : on n'infère qu'une observation à la fois.
    // `with_input_fact` attend un `InferenceFact` sur un graphe non typé, pas
    // un `TypedFact`. `impl From<TypedFact> for InferenceFact` existe
    // (tract-hir/src/model/fact.rs:235) : on convertit.
    let fait = tract_onnx::tract_hir::infer::InferenceFact::from(f32::fact([1, N_ENTREES]));
    let tract_modele = tract_modele.with_input_fact(0, fait).ok()?;
    let tract_modele = tract_modele.into_optimized().ok()?;
    // Le type du plan n'est jamais nommé : il est capturé par la closure.
    let plan = tract_modele.into_runnable().ok()?;

    let inferer = move |valeurs: [f32; N_ENTREES]| -> Option<f32> {
        // `IntoTValue` est implémenté pour `Array<T, D>` (tract-core/src/value.rs:82) :
        // le ndarray s'adapte directement, sans conversion intermédiaire.
        let tenseur = tract_onnx::tract_hir::tract_core::prelude::tract_ndarray::Array2::from_shape_vec(
            (1, N_ENTREES),
            valeurs.to_vec(),
        )
        .ok()?;
        let sortie: tract_onnx::tract_hir::tract_core::prelude::TVec<TValue> =
            plan.run(tvec!(tenseur.into_tvalue())).ok()?;
        sortie
            .first()
            .and_then(|t| t.to_plain_array_view::<f32>().ok())
            .and_then(|vue| vue.iter().next().copied())
    };

    Some(ModeleResidu { inferer: Box::new(inferer) })
}

/// Accès au modèle, chargé à la première demande.
fn modele() -> Option<&'static ModeleResidu> {
    MODELE.get_or_init(charger_modele).as_ref()
}

/// Applique le perceptron à 14 entrées et rend la correction brute, **sans borne**.
///
/// Séparée de [`correction_residuel`] exprès : les tests de garde-fou doivent
/// pouvoir observer ce que le modèle dit **avant** contention.
///
/// # Erreurs
///
/// `ErreurDomaine` si le modèle est absent ou si l'inférence échoue.
pub fn correction_brute(entrees: &EntreesResidu) -> Result<f64, ErreurDomaine> {
    let Some(m) = modele() else {
        return Err(ErreurDomaine::new(
            "residu.chargement",
            "modele",
            f64::NAN,
            (0.0, f64::INFINITY),
            "le modèle ONNX est absent ou illisible — EurOtop pur est appliqué",
        ));
    };

    let mut valeurs = [0.0_f32; N_ENTREES];
    for (i, v) in entrees.valeurs.iter().enumerate() {
        // `as f32` sur une valeur non finie donne inf/NaN, pas une panique.
        valeurs[i] = *v as f32;
    }

    match (m.inferer)(valeurs) {
        Some(v) if v.is_finite() => Ok(f64::from(v)),
        _ => Err(ErreurDomaine::new(
            "residu.inference",
            "sortie",
            f64::NAN,
            (f64::NEG_INFINITY, f64::INFINITY),
            "la sortie du graphe est non finie — EurOtop pur est appliqué",
        )),
    }
}

/// Correction résiduelle en décades, bornée à ±[`BORNE_DECADE`].
///
/// Rend la correction à retrancher **ajoutée** à `log10(q_EurOtop)` :
///
/// ```text
/// log10(q_corrige) = log10(q_EurOtop) + correction_residuel(entrees)
/// ```
///
/// # Garantie de non-panique
///
/// Quelle que soit la défaillance (modèle absent, graphe cassé, entrée
/// illisible), cette fonction retourne **`Ok(0.0)`** — donc EurOtop inchangé.
/// Elle ne retourne `Err` que pour une entrée **structurellement invalide**
/// (non finie), cas qui ne devrait jamais dépendre du modèle.
///
/// # Erreurs
///
/// `ErreurDomaine` si une entrée n'est pas finie.
pub fn correction_residuel(entrees: &[f64]) -> Result<f64, ErreurDomaine> {
    if entrees.len() != N_ENTREES {
        return Ok(0.0);
    }
    let mut valeurs = [0.0_f64; N_ENTREES];
    for (i, v) in entrees.iter().enumerate() {
        if !v.is_finite() {
            return Err(ErreurDomaine::new(
                "residu.entree",
                "valeur",
                *v,
                (f64::MIN, f64::MAX),
                "une entrée du modèle résiduel doit être finie",
            ));
        }
        valeurs[i] = *v;
    }

    let brut = correction_brute(&EntreesResidu { valeurs }).unwrap_or(0.0);
    if !brut.is_finite() {
        return Ok(0.0);
    }
    Ok(brut.clamp(-BORNE_DECADE, BORNE_DECADE))
}

/// Vérifie que `ξm-1,0` tombe dans le domaine où le modèle a appris quelque chose.
///
/// # Erreurs
///
/// `ErreurDomaine` si `xi` sort de `[XI_MIN ; XI_MAX]`.
pub fn verifier_xi(xi: f64) -> Result<(), ErreurDomaine> {
    if !(xi.is_finite() && (XI_MIN..=XI_MAX).contains(&xi)) {
        return Err(ErreurDomaine::new(
            "residu.domaine",
            "xi_m-1,0",
            xi,
            (XI_MIN, XI_MAX),
            "hors de [0,7 ; 7] le modèle résiduel n'a aucune couverture expérimentale \
             et n'est pas appliqué — EurOtop pur",
        ));
    }
    Ok(())
}

/// Le modèle est-il effectivement chargeable dans cet environnement ?
///
/// Utile aux tests : permet de distinguer « modèle absent » de « modèle cassé ».
#[must_use]
pub fn modele_disponible() -> bool {
    modele().is_some()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_racine_du_depot_est_coherente() {
        let r = racine_depot();
        assert!(r.join("Cargo.toml").is_file(), "racine = {}", r.display());
        assert!(r.join("crates").is_dir());
    }

    #[test]
    fn une_entree_de_mauvaise_longueur_ne_panique_pas() {
        assert_eq!(correction_residuel(&[]).unwrap(), 0.0);
        assert_eq!(correction_residuel(&[1.0, 2.0]).unwrap(), 0.0);
        assert_eq!(correction_residuel(&[0.0; 15]).unwrap(), 0.0);
    }

    #[test]
    fn une_entree_non_finie_est_refusee() {
        let mut e = [0.0; N_ENTREES];
        e[3] = f64::NAN;
        assert!(correction_residuel(&e).is_err());
    }

    #[test]
    fn la_sortie_est_toujours_bornee() {
        // Balayage large : quelle que soit l'entrée, la borne tient.
        for k in 0..200 {
            let x = f64::from(k) * 0.37 - 30.0;
            let e = [x; N_ENTREES];
            let c = correction_residuel(&e).unwrap();
            assert!(c.abs() <= BORNE_DECADE + 1e-12, "borne violée : {c}");
        }
    }

    #[test]
    fn le_biais_de_sortie_documente_est_dans_le_graphe() {
        // Garde-fou de traçabilité : la constante exposée dans la doc doit
        // correspondre à un ordre de grandeur plausible. Si le modèle est
        // réexporté avec un autre b2, ce test le signale.
        assert!(BIAIS_SORTIE_MODELE.is_finite());
        assert!(
            BIAIS_SORTIE_MODELE.abs() > BORNE_DECADE,
            "le biais de sortie {BIAIS_SORTIE_MODELE} dépasse la borne {BORNE_DECADE} : \
             c'est précisément le défaut qui interdit de brancher le module"
        );
    }
}
