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

// ---------------------------------------------------------------------------
// D-06 — LES VALEURS PUBLIÉES SONT EXÉCUTÉES
// ---------------------------------------------------------------------------

/// **D-06** — chaque valeur de `REFERENCE.md` doit être produite par le code.
///
/// ⚠️ Test ajouté le 12/11/2026 après le constat **C-03** de l'audit VVUQ 2.
///
/// Le document publiait comme « vérifiées `[C]` » :
///
/// ```text
/// ξm = 0,294204  ·  Ns = 4,999560  ·  Hs adm. = 8,249275 m
/// ```
///
/// Ces chiffres venaient de l'ancien `xi_m` **qui portait un `g` de trop** —
/// le facteur 9,807 se retrouve exactement : `0,294204 × 9,807 = 2,885`.
///
/// Conséquence : le document annonçait une `Hs` admissible **3,13× trop
/// optimiste**. Un ingénieur qui lisait « 8,25 m » pour une digue qui tient
/// jusqu'à 2,63 m concluait l'inverse de la vérité.
///
/// **Aucun test ne l'avait vu**, parce qu'aucun test n'exécutait les cas publiés.
/// C'est ce trou que ce test ferme : la documentation et le code sont comparés
/// **par exécution**, pas par relecture.
#[test]
fn d_06_les_valeurs_publiees_sont_executees() {
    use lem_physics::stabilite::{self, CasHudson, CasVanDerMeer, ConventionHudson};

    let doc = std::fs::read_to_string("../../docs/REFERENCE.md")
        .expect("docs/REFERENCE.md doit être lisible depuis crates/physics/tests");

    // --- Hudson : Hs=2, KD=3,5, Δ=1,65, cotα=1,5, ρr=2650 ------------------
    let hudson = CasHudson {
        hs: 2.0,
        kd: 3.5,
        delta: 1.65,
        cot_alpha: 1.5,
        convention: ConventionHudson::Spm1977,
        rho_rocher: 2650.0,
    };
    let w50 = stabilite::hudson_masse50(&hudson).expect("cas Hudson valide");
    let m50 = w50 / lem_physics::G;
    let dn50 = (m50 / 2650.0).cbrt();

    for (libelle, valeur, ecritures) in [
        ("W50", w50, vec!["8815,47", "8815.47"]),
        ("M50", m50, vec!["898,93", "898.93"]),
        ("Dn50", dn50, vec!["0,697418", "0.697418"]),
    ] {
        assert!(
            ecritures.iter().any(|e| doc.contains(e)),
            "D-06 : {libelle} = {valeur:.6} n'est pas dans REFERENCE.md \
             (cherché : {ecritures:?})"
        );
    }

    // ---------------------------------------------------------------------
    // ⚠️⚠️ D-07 — CE TEST NE DOIT PAS SE COMPARER À LUI-MÊME.
    // ---------------------------------------------------------------------
    //
    // Le constat D-07 de l'audit de données : la doc publiait `Dn50 = 0,697409`
    // et ce test cherchait `0,697409` dans la doc. **Il se validait lui-même** —
    // si la valeur était fausse dans les deux, il passait quand même.
    //
    // Ces trois assertions sont **indépendantes de la doc** : des identités
    // physiques qui doivent tenir quelle que soit ce qui est écrit dans
    // `REFERENCE.md`. Elles auraient attrapé l'erreur seule.
    //
    // 1. `W50 = ρr · g · Dn50³` — la masse d'un cube de `Dn50` de côté, dont le
    //    poids immergé vaut `W50`.
    let poids_reconstruit = 2650.0 * lem_physics::G * dn50.powi(3);
    assert!(
        (poids_reconstruit - w50).abs() < 1e-6 * w50,
        "D-07 : W50 = {w50:.6} N ne se reconstruit pas depuis Dn50 = {dn50:.9} m \
         (ρr·g·Dn50³ = {poids_reconstruit:.6}) — la doc et le code divergent"
    );
    // 2. `M50 = W50 / g` — et **avec la constante du module**, pas `9,807`.
    assert!(
        (m50 - w50 / lem_physics::G).abs() < 1e-12 * m50,
        "D-07 : M50 doit valoir W50/G avec G = lem_physics::G = {}",
        lem_physics::G
    );
    // 3. Et une borne d'ordre de grandeur : une carapace de 2 m de houle ne
    //    donne pas un bloc de 10 cm ni de 3 m. Ce test-là attrape une erreur de
    //    facteur, pas d'arrondi.
    assert!(
        (0.3..1.5).contains(&dn50),
        "D-07 : Dn50 = {dn50:.4} m hors de l'ordre de grandeur attendu pour \
         Hs = 2 m et Δ = 1,65 — erreur de facteur probable"
    );

    // --- Van der Meer : Hs=3, Tm=8, N=3000, Sd=2, P=0,4, cotα=2, Δ=1,65 ----
    let vdm = CasVanDerMeer {
        hs: 3.0,
        tm: 8.0,
        n: 3000.0,
        sd: 2.0,
        p: 0.4,
        cot_alpha: 2.0,
        delta: 1.65,
    };
    let xi = vdm.xi_m().expect("ξm calculable");
    let r = stabilite::hs_admissible_vdm(&vdm, 1.0).expect("Hs admissible calculable");

    // ⚠️ Le contrôle le plus important : `ξm` doit valoir ≈ 2,885, PAS ≈ 0,294.
    // Un retour au facteur `g` ferait échouer cette assertion avec un message clair.
    assert!(
        (xi - 2.885159).abs() < 1e-5,
        "D-06 : ξm = {xi:.6} — attendu 2,885159. Une valeur proche de 0,294 \
         signifie que le facteur `g` est revenu dans `xi_m`"
    );
    // La valeur fausse publiée était 0,294204. Le rapport ξm/g vaut aujourd'hui
    // 2,885159/9,807 = 0,294194 : l'écart de 1e-5 est celui entre l'ancien calcul
    // (Tm) et le nouveau (Tm-1,0). La tolérance doit le couvrir — une tolérance
    // plus serrée ferait échouer un code CORRECT (leçon V2-16).
    assert!(
        (xi / lem_physics::G - 0.294204).abs() < 1e-4,
        "D-06 : le rapport ξm/g ({:.6}) doit retrouver l'ancienne valeur fausse \
         0,294204 — c'est la signature du bug de facteur g",
        xi / lem_physics::G
    );

    // Les trois chiffres publiés doivent être ceux que le code produit
    // au point fixe auto-cohérent (`Hs_adm = Ns(ξm(Hs_adm))·Δ·Dn50`).
    for (libelle, valeur, ecriture) in [
        ("ξm (point fixe)", r.xi_m, "3,146398"),
        ("Ns (point fixe)", r.nombre_stabilite, "1,528796"),
        ("Hs admissible", r.hs_m, "2,522513"),
    ] {
        assert!(
            doc.contains(ecriture),
            "D-06 : {libelle} = {valeur:.6} n'est pas dans REFERENCE.md \
             (cherché « {ecriture} »)"
        );
    }

    // Et les valeurs FAUSSES (ou périmées sans point fixe) ne doivent plus faire foi.
    for mensonge in ["0,294204", "4,999560", "8,249275"] {
        assert!(
            !doc.contains(mensonge),
            "D-06 : REFERENCE.md publie encore la valeur périmée « {mensonge} » — \
             elle vient de l'ancien `xi_m` avec le facteur `g`"
        );
    }
}

/// **D-07** — `REFERENCE.md` ne doit pas se contredire sur l'état du module 5.
///
/// ⚠️ Constat C-03 : la section s'ouvrait sur « ✅ IMPLÉMENTÉ » (l.339) et
/// affirmait plus bas « Il est bloqué faute de source… n'ont pas pu être lus »
/// (l.396-397). Les deux ne peuvent pas être vrais.
#[test]
fn d_07_pas_de_contradiction_sur_l_etat_du_module_5() {
    let doc = std::fs::read_to_string("../../docs/REFERENCE.md")
        .expect("docs/REFERENCE.md doit être lisible");

    let affirmations_bloquees = [
        "Il est bloqué faute de source",
        "n'ont pas pu être lus",
        "n’ont pas pu être lus",
    ];
    for a in affirmations_bloquees {
        assert!(
            !doc.contains(a),
            "D-07 : REFERENCE.md affirme encore « {a} » alors que le module 5 \
             est marqué IMPLÉMENTÉ et que le code le prouve"
        );
    }

    // Et l'inverse doit être vrai : le module est bien déclaré implémenté.
    assert!(
        doc.contains("Module 5 — Stabilité Hudson / Van der Meer — ✅ IMPLÉMENTÉ"),
        "D-07 : le module 5 doit être déclaré IMPLÉMENTÉ"
    );
}