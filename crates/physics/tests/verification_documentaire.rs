//! VÉRIFICATION DOC ↔ CODE — le test qui interdit les mensonges documentaires.
//!
//! # Pourquoi ce fichier existe
//!
//! L'audit du 12/11/2026 a trouvé **quatre commentaires faux**, dont deux qui
//! décrivaient une physique différente du code :
//!
//! | Fichier | Ce que le commentaire affirmait | La vérité |
//! | --- | --- | --- |
//! | `eurotop.rs` | « l'éq. 5.1 n'utilise pas `γβ` » | EurOtop p.107 l'inclut — run-up surestimé de **38,7 %** |
//! | `morison.rs` | « on suit DNV `(Re, KC, Δ)` » | `Re` **n'entre jamais** dans `CD` |
//! | `spectre.rs` | renvoie vers `Self::spectre_normalise` | cette méthode **n'existe pas** |
//!
//! Et **deux formules fausses dans `REFERENCE.md`**, le document que tout le monde
//! lit en premier :
//!
//! - l.147 annonçait « Newton » là où le code refuse Newton explicitement ;
//! - l.217 écrivait `0,023·√tanα/γb` au lieu de `0,023/√tanα·γb` — racine et
//!   `γb` inversés, **facteur `cot α`** sur `q`.
//!
//! # Ce que ces tests protègent
//!
//! Un commentaire faux est pire qu'une absence de commentaire : il donne confiance
//! à celui qui le lit. Ces tests relisent la **documentation** et la comparent au
//! **code**, pour que le mensonge ne puisse pas revenir en silence.

use lem_physics::eurotop;
use std::fs;
use std::path::Path;

/// Racine du dépôt, remontée depuis `crates/physics/`.
fn racine() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(Path::parent)
        .expect("remonter jusqu'à la racine du dépôt")
}

/// Lit `docs/REFERENCE.md`.
fn reference() -> String {
    fs::read_to_string(racine().join("docs").join("REFERENCE.md"))
        .expect("docs/REFERENCE.md doit exister")
}

/// **D-01** — `REFERENCE.md` ne doit **pas** annoncer Newton pour la dispersion.
///
/// `houle.rs` emploie une régula falsi et **refuse** Newton : `tanh(kd)` sature en
/// eau profonde, la dérivée machine s'annule, un Newton naïf produit `NaN` ou
/// diverge en silence. Documenter Newton est donc une erreur de méthode, pas de
/// frappe.
#[test]
fn d01_reference_ne_recommande_pas_newton() {
    let doc = reference();
    // On cherche toute ligne de résolution de la dispersion, sans dépendre d'un
    // marqueur précis : une version précédente exigeait `f(k)` et échouait après
    // une réécriture qui l'avait retiré. Le test doit vérifier le SENS, pas la
    // lettre.
    let ligne = doc
        .lines()
        .find(|l| l.contains("Résolution") && l.contains("tdispersion_longue_placeholder"))
        .or_else(|| doc.lines().find(|l| l.contains("Résolution :")))
        .expect("une ligne de résolution doit exister dans REFERENCE.md");

    assert!(
        ligne.contains("régula falsi") || ligne.contains("regula falsi"),
        "REFERENCE.md doit décrire la régula falsi, pas Newton : « {ligne} »"
    );
    assert!(
        !ligne.starts_with("Résolution : Newton"),
        "REFERENCE.md recommande encore Newton : « {ligne} »"
    );
}

/// **D-02** — La formule EurOtop 5.10 de `REFERENCE.md` doit avoir `γb` au
/// **numérateur** et la racine au **dénominateur**.
///
/// L'écriture fausse `0,023·√tanα/γb` sous-estime `q` d'un facteur `cot α` :
/// à `cot α = 6`, elle donne un dépassement **six fois trop faible**. C'est
/// exactement le genre d'erreur qui rassure à tort.
#[test]
fn d02_reference_formule_eurotop_correcte() {
    let doc = reference();
    let ligne = doc
        .lines()
        .find(|l| l.contains("0,023") && l.contains("ξm-1,0"))
        .expect("la formule 5.10 doit figurer dans REFERENCE.md");

    // Forme correcte : `0,023/√(tanα)) · γb`
    assert!(
        ligne.contains("0,023/√(tanα)") || ligne.contains("0,023 / √(tanα)"),
        "REFERENCE.md doit écrire 0,023/√(tanα) : « {ligne} »"
    );
    // Forme fausse : `0,023·√(tanα)`
    assert!(
        !ligne.contains("0,023·√(tanα)"),
        "REFERENCE.md a encore la forme fausse 0,023·√(tanα) : « {ligne} »"
    );
    // Et `γb` doit multiplier, pas diviser.
    assert!(
        !ligne.contains("/γb · ξm-1,0"),
        "γb est encore au dénominateur : « {ligne} »"
    );
}

/// **D-03** — Le run-up doit dépendre de `γβ`, et le code doit le dire.
///
/// `[E]` EurOtop 2018 p.107 : `Ru2%/Hm0 = 1,65·γb·γf·γβ·ξm-1,0`. Le code
/// omettait `γβ` **et** un commentaire affirmait que l'éq. 5.1 ne l'utilise pas.
#[test]
fn d03_run_up_depend_de_gamma_beta() {
    let talus = eurotop::Talus {
        hm0: 2.0,
        tm_minus_1_0: 6.0,
        tan_alpha: 1.0 / 3.0,
        rc: 3.0,
        revetement: eurotop::Revetement::Lisse,
        gamma_b: 1.0,
        gamma_beta: 1.0,
    };
    let oblique = eurotop::Talus {
        gamma_beta: eurotop::gamma_beta(45.0),
        ..talus
    };

    let normal = eurotop::run_up_2pct(&talus, eurotop::NiveauSurete::Moyenne).unwrap();
    let obl = eurotop::run_up_2pct(&oblique, eurotop::NiveauSurete::Moyenne).unwrap();

    assert!(
        obl < normal,
        "γβ doit réduire le run-up : {obl:.4} vs {normal:.4}"
    );

    // Et l'en-tête du module ne doit plus affirmer le contraire.
    //
    // ⚠️ On ne cherche PAS la chaîne « n'utilise pas γβ » : le commentaire qui
    // documente l'erreur historique la cite forcément. On cherche une **ligne de
    // code** qui omet `γβ` dans l'équation 5.1 — c'est-à-dire `let forme = c1 *
    // talus.gamma_b * gf * xi;` sans `gamma_beta`.
    let source = fs::read_to_string(racine().join("crates/physics/src/eurotop.rs"))
        .expect("eurotop.rs");
    let ligne_forme = source
        .lines()
        .find(|l| l.trim().starts_with("let forme ="))
        .expect("la ligne de calcul du run-up doit exister");
    assert!(
        ligne_forme.contains("gamma_beta"),
        "l'équation 5.1 n'utilise pas γβ : « {ligne_forme} »"
    );

    // Le plafond est écrit sur deux lignes physiques (`let plafond =` puis
    // l'expression) : on cherche l'expression, pas la déclaration.
    let ligne_plafond = source
        .lines()
        .find(|l| l.trim().starts_with("c2 * gf"))
        .expect("l'expression du plafond du run-up doit exister");
    assert!(
        ligne_plafond.contains("gamma_beta"),
        "l'équation 5.2 n'utilise pas γβ : « {ligne_plafond} »"
    );
}

/// **D-04** — `morison.rs` ne doit jamais prétendre que `Re` entre dans `CD`.
///
/// Le module n'implémente que `(KC, Δ)`. Figure 6-6 de DNV n'est pas lue. Le
/// commentaire doit le **dire**, pas annoncer `(Re, KC, Δ)`.
#[test]
fn d04_morison_avoue_ne_pas_utiliser_reynolds() {
    let source = fs::read_to_string(racine().join("crates/physics/src/morison.rs"))
        .expect("morison.rs");

    assert!(
        source.contains("CE MODULE N'IMPLÉMENTE QUE"),
        "morison.rs doit avouer explicitement qu'il n'implémente pas Re"
    );
    assert!(
        source.contains("surestime"),
        "morison.rs doit nommer le SENS de l'erreur : il surestime la traînée"
    );

    // Et le champ `re` doit exister dans le résultat, même s'il ne sert pas au calcul.
    let cylindre = lem_physics::morison::Cylindre {
        diametre: 1.0,
        hauteur: 2.0,
        periode: 8.0,
        rugosite: 0.0,
        nu: lem_physics::morison::NU_EAU_MER,
    };
    let force = cylindre.force_lineique(1.5, 0.0, 1025.0).unwrap();
    assert!(
        force.re > 0.0,
        "le Reynolds doit être exposé au diagnostic, pas jeté"
    );
    // `Re = v·D/ν = 1,5·1,0/1,05e-6 ≈ 1,43e6`
    assert!(
        (force.re / 1.428_571e6 - 1.0).abs() < 1e-3,
        "Re = {:.4e}, attendu ≈ 1,4286e6",
        force.re
    );
}

/// **D-05** — Aucune doc Rust ne doit renvoyer vers une méthode inexistante.
///
/// `spectre.rs` citait `Self::spectre_normalise`, qui n'a jamais existé. Un lien
/// cassé dans une doc Rust ne fait pas échouer la compilation : il faut le
/// chercher.
///
/// ⚠️ On cherche la référence **dans un lien de doc** (`[`Self::...`]`), pas la
/// simple occurrence du nom : le commentaire qui documente l'erreur historique le
/// cite forcément.
#[test]
fn d05_pas_de_reference_a_une_methode_inexistante() {
    let source = fs::read_to_string(racine().join("crates/physics/src/spectre.rs"))
        .expect("spectre.rs");

    // Un lien de doc intra-document : `[`Self::nom`]`.
    assert!(
        !source.contains("[`Self::spectre_normalise`]"),
        "spectre.rs contient un lien de doc vers une méthode inexistante"
    );
    assert!(
        !source.contains("[`Self::spectre_normalise() `]"),
        "spectre.rs contient un lien de doc vers une méthode inexistante"
    );
}
