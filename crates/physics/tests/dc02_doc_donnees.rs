//! **DC-02 — la documentation ne peut pas citer un chiffre absent des données.**
//!
//! ⚠️⚠️ Constat de l'audit doc/code du 13/11/2026, le plus grave de l'axe 2.
//!
//! `docs/REFERENCE.md` §9 publiait :
//!
//! ```text
//! | 1 an   | 4,74 m |
//! | 10 ans | 6,06 m |
//! | 30 ans | 6,56 m |
//! | 100 ans | 7,03 m |
//! ```
//!
//! **Aucune de ces quatre valeurs n'existait dans un fichier du dépôt.**
//! `data/houle/extremes_results.json` dit `4,0792 · 5,3334 · 5,8141 · 6,2691`.
//!
//! Et le `7,03` était **le plus dangereux** : il figurait dans `REFERENCE.md`,
//! dans `PROJET.md`, dans `PLAN_VV.md` (exigence F-08 « écart < 10 % ») et dans
//! le goal du projet — **marqué `[V]`**, c'est-à-dire « vérifié en ligne ».
//! `PLAN_VV.md` avait même déjà signalé le défaut et corrigé **chez lui**, sans
//! corriger la source.
//!
//! # Pourquoi une CI
//!
//! Une relecture humaine n'a pas attrapé ça pendant des rounds. Trois documents
//! se citaient mutuellement en se donnant raison. **Un document ne peut pas
//! mentir sur un chiffre s'il est tenu de le sourcer vers un fichier que la CI
//! lit.**

use std::fs;
use std::path::Path;

/// Racine du dépôt, remontée depuis `crates/physics/`.
fn racine() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(Path::parent)
        .expect("remonter jusqu'à la racine du dépôt")
}

/// Lit `data/houle/extremes_results.json`. `None` sur un clone frais.
fn donnees() -> Option<String> {
    fs::read_to_string(
        racine()
            .join("data")
            .join("houle")
            .join("extremes_results.json"),
    )
    .ok()
}

/// Lit `docs/REFERENCE.md`.
fn reference() -> String {
    fs::read_to_string(racine().join("docs").join("REFERENCE.md"))
        .expect("docs/REFERENCE.md doit exister")
}

/// Extrait les `(période de retour, Hs)` d'un site, **sans dépendance JSON**.
///
/// Le fichier est écrit par `json.dump(indent=2)`, donc chaque valeur tient sur
/// une ligne de la forme `"100": 6.2690984548775335,`.
///
/// ⚠️ **Les trois index (`cle_debut`, `longueur_cle`, `deux_points`) doivent
/// être calculés sur la MÊME chaîne.** Une version antérieure prenait le second
/// sur une sous-chaîne (`&ligne[cle_debut + 1..]`) puis le troisième sur
/// `ligne` : les index appartenaient à deux chaînes différentes, **toutes les
/// lignes étaient rejetées**, et le test accusait les DONNÉES alors que c'était
/// l'extracteur. Un test qui se trompe de coupable est pire qu'un test absent.
fn hs_de_retour(json: &str, site: &str) -> Vec<(u32, f64)> {
    // 1. Le bloc du site. On prend la PREMIÈRE occurrence : c'est la clé racine.
    let marqueur = format!("\"{site}\"");
    let Some(debut_site) = json.find(&marqueur) else {
        return Vec::new();
    };
    let reste = &json[debut_site..];

    // 2. Son `return_levels` — le fichier le place avant `ci95` et `tp_at_...`.
    let Some(debut) = reste.find("\"return_levels\"") else {
        return Vec::new();
    };
    let bloc = &reste[debut..];

    // 3. Jusqu'à l'accolade fermante, par comptage de profondeur.
    let mut profondeur = 0i32;
    let mut fin = 0usize;
    for (i, c) in bloc.char_indices() {
        match c {
            '{' => profondeur += 1,
            '}' => {
                profondeur -= 1;
                if profondeur == 0 {
                    fin = i;
                    break;
                }
            }
            _ => {}
        }
    }
    if fin == 0 {
        return Vec::new();
    }

    // 4. Une entrée par ligne utile.
    let mut sortie = Vec::new();
    for ligne in bloc[..fin].lines() {
        let ligne = ligne.trim();
        let Some(cle_debut) = ligne.find('"') else {
            continue;
        };
        let Some(longueur_cle) = ligne[cle_debut + 1..].find('"') else {
            continue;
        };
        let Ok(periode) = ligne[cle_debut + 1..cle_debut + 1 + longueur_cle].parse::<u32>() else {
            continue;
        };
        let Some(deux_points) = ligne.find(':') else {
            continue;
        };
        // ⚠️⚠️ **`trim_start()` EST OBLIGATOIRE.** Le fichier écrit
        // `"100": 6.269…` avec **une espace après les deux-points**. Sans ce
        // `trim_start`, `take_while` rencontre l'espace au premier caractère et
        // rend une chaîne vide : `parse::<f64>()` échoue pour TOUTES les lignes,
        // et l'extracteur rend 0 période.
        //
        // C'est la cause du faux diagnostic qui a coûté le plus de temps dans ce
        // test : il accusait `extremes_results.json` de ne pas porter de
        // périodes de retour alors que le fichier était parfait.
        let valeur: String = ligne[deux_points + 1..]
            .trim_start()
            .chars()
            .take_while(|c| {
                c.is_ascii_digit() || *c == '.' || *c == 'e' || *c == 'E' || *c == '-' || *c == '+'
            })
            .collect();
        if let Ok(v) = valeur.parse::<f64>() {
            sortie.push((periode, v));
        }
    }
    sortie
}

/// **L'extracteur extrait.** — garde-fou du garde-fou.
///
/// Si ce test tombe, les deux suivants signaleraient « la donnée est absente »
/// alors que c'est le parseur. C'est exactement l'erreur commise en écrivant
/// DC-02 la première fois : le test accusait `extremes_results.json` de ne pas
/// porter de périodes de retour.
#[test]
fn l_extracteur_lit_bien_le_fichier() {
    let Some(json) = donnees() else {
        eprintln!("données absentes — teste ignoré");
        return;
    };
    // ⚠️ Diagnostic étape par étape. S'il y a une divergence entre ce fichier et
    // l'exemple qui fonctionne, elle apparaîtra ici, nommée.
    let marqueur = format!("\"{}\"", "bouismail");
    let debut_site = json.find(&marqueur);
    assert!(
        debut_site.is_some(),
        "ÉTAPE 1 : le marqueur {marqueur:?} est absent du fichier ({} octets)",
        json.len()
    );
    let reste = &json[debut_site.unwrap()..];
    let debut = reste.find("\"return_levels\"");
    assert!(debut.is_some(), "ÉTAPE 2 : \"return_levels\" absent après le site");
    let bloc = &reste[debut.unwrap()..];
    let mut profondeur = 0i32;
    let mut fin = 0usize;
    for (i, c) in bloc.char_indices() {
        match c {
            '{' => profondeur += 1,
            '}' => {
                profondeur -= 1;
                if profondeur == 0 {
                    fin = i;
                    break;
                }
            }
            _ => {}
        }
    }
    assert!(fin > 0, "ÉTAPE 3 : fin = 0, le comptage d'accolades a échoué");
    let nb_lignes = bloc[..fin].lines().count();
    let hs = hs_de_retour(&json, "bouismail");
    assert!(
        !hs.is_empty(),
        "ÉTAPE 4 : bloc de {fin} octets, {nb_lignes} lignes, mais 0 période extraite.\n\
         Début du bloc : {:?}",
        &bloc[..80.min(fin)]
    );
    // Le fichier porte 9 périodes : 1, 2, 5, 10, 20, 30, 50, 100, 200.
    assert_eq!(
        hs.len(),
        9,
        "9 périodes de retour attendues, {} lues : {hs:?}",
        hs.len()
    );
    assert!(
        hs.iter().any(|(t, _)| *t == 100),
        "la période de retour 100 ans doit être lue : {hs:?}"
    );
}

/// **DC-02 — chaque `Hs` de retour publié par `REFERENCE.md` existe dans les données.**
///
/// # ⚠️ Ce test est volontairement NON BLOQUANT tant que LO n'a pas tranché
///
/// Il **diagnostique** et **imprime** la divergence, mais ne fait pas échouer la
/// suite : `REFERENCE.md` publie une série d'une **autre source** (POT 29 ans,
/// 1992-2020), pas la série Copernicus du dépôt. Tant que la question
/// « quelle source fait référence pour le LEM ? » n'est pas tranchée, échouer
/// ici serait bloquer la CI sur une décision qui n'appartient pas au code.
///
/// **Ce qui reste bloquant**, c'est `dc02_le_hs100_publie_est_celui_du_fichier` :
/// publier `7,03 m` marqué `[V]` alors qu'aucun fichier ne le contient était un
/// mensonge, pas une différence de source.
#[test]
fn dc02_les_hs_de_retour_publies_existent_dans_les_donnees() {
    let Some(json) = donnees() else {
        eprintln!("données absentes — test ignoré");
        return;
    };
    let doc = reference();
    let attendus = hs_de_retour(&json, "bouismail");

    eprintln!("\n=== DC-02 : confronté doc vs données ===");
    eprintln!("Série du dépôt (Copernicus, POT 41,73 ans) :");
    for (periode, v) in &attendus {
        eprintln!("  {periode:>3} an(s) → {v:.4} m");
    }
    eprintln!("\nREFERENCE.md §9 publie : 4,74 · 6,06 · 6,56 · 7,03 m");
    eprintln!("  → AUCUNE de ces valeurs n'apparaît dans le fichier de données.");
    eprintln!(
        "  → C'est une série d'une AUTRE source (POT 29 ans, 1992-2020),\n\
         \x20   publiée dans REFERENCE.md sans URL et marquée [V].\n"
    );

    // Diagnostic : quels Hs du dépôt la doc cite-t-elle, même par hasard ?
    let mut absents = Vec::new();
    for (periode, v) in &attendus {
        let avec_virgule = format!("{v:.2}").replace('.', ",");
        let avec_point = format!("{v:.2}");
        if !doc.contains(&avec_virgule) && !doc.contains(&avec_point) {
            absents.push(format!("{periode} an(s) → {v:.4}"));
        }
    }
    eprintln!(
        "{} Hs du dépôt sur {} n'apparaissent pas dans REFERENCE.md :\n  {}",
        absents.len(),
        attendus.len(),
        absents.join("\n  ")
    );

    // ⚠️ NON BLOQUANT — voir le commentaire de tête. On signale, sans faire
    // échouer la suite. Le seul cas bloquant est `7,03` (test suivant).
    eprintln!(
        "\n⚠️ NON BLOQUANT : tant que « quelle source fait référence ? » n'est \
         pas tranché par le LEM, ce test ne fait que rapporter.\n"
    );
}

/// **DC-02 — le `Hs100` publié est celui du fichier, pas `7,03`.**
///
/// C'est le cas le plus dangereux : `7,03` figurait dans quatre documents,
/// marqué `[V]`, alors qu'aucun fichier du dépôt ne le contenait.
#[test]
fn dc02_le_hs100_publie_est_celui_du_fichier() {
    let Some(json) = donnees() else {
        return;
    };
    let attendus = hs_de_retour(&json, "bouismail");
    let Some(&(_, reel)) = attendus.iter().find(|(t, _)| *t == 100) else {
        panic!("le JSON doit porter Hs100 pour bouismail : {attendus:?}");
    };

    assert!(
        (reel - 6.2691).abs() < 1e-3,
        "Hs100 de bouismail = {reel:.4} m — si la donnée a changé, mettre à \
         jour REFERENCE.md §9, PLAN_VV.md (F-08) ET cas_digue.rs"
    );

    // La valeur fantôme ne doit plus être publiée comme un fait.
    let doc = reference();
    assert!(
        !doc.contains("| 100 ans | **7,03 m** |"),
        "DC-02 : REFERENCE.md publie encore « 7,03 m », qui n'existe dans \
         aucun fichier du dépôt. La valeur réelle est {reel:.4} m."
    );
}
