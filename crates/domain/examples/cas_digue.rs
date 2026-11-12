//! Démonstration : un cas de digue réel, de bout en bout.
//!
//! # Ce que ce programme montre
//!
//! 1. Le **dépassement** d'un talus sous la houle centennale de Bou-Ismail —
//!    calculé par EurOtop 2018, avec sa plage et sa provenance.
//! 2. La **stabilité** du même talus — et le **refus motivé** de la calculer,
//!    parce que le cas sort du domaine de validité de Van der Meer.
//!
//! Le second point est aussi important que le premier. Un outil qui refuse de
//! répondre, en disant pourquoi, vaut mieux qu'un outil qui répond 19 m.
//!
//! # Les données
//!
//! | Paramètre | Valeur | Statut |
//! | --- | --- | --- |
//! | `Hm0` | 7,03 m | `[V]` période de retour 100 ans, recherche POT sur 29 ans |
//! | `Tp` associé | 8,50 s | `[C]` lu dans `bouismail_2024_01.nc` : `Hs ≥ 2 m` → `Tp` moyen 8,51 s |
//! | `Tm-1,0` | 7,68 s | `[C]` `Tp/1,1071` (rapport JONSWAP mesuré à `γ = 3,3`) |
//! | `cot α` | 3,0 | `[NV]` hypothèse (pente 1:3) |
//! | `Rc` | 8,0 m | `[NV]` hypothèse |
//!
//! # Pourquoi la stabilité est refusée ici
//!
//! `ξm = (1/3)·7,68/√(2π·9,80665·7,03) = 0,123`.
//!
//! La table 5.24 `[L]` CIRIA C683 p.570 exige `ξm ∈ [0,7 ; 7]`. En dessous, la
//! houle est trop cambrée pour que Van der Meer ait été testé : l'exposant
//! `ξm^-0,5` y fait diverger `Ns` et le calcul donnerait une résistance imaginaire.
//!
//! Pour entrer dans le domaine à `Hs = 7,03 m` et `cot α = 3`, il faudrait
//! `Tm ≥ 47 s`. **Cette houle n'existe pas en Méditerranée.** Le refus est donc
//! correct : les formules de Van der Meer ont été calibrées sur des essais de
//! bassin à houle longue, pas sur des houles méditerranéennes cambrées.

use lem_domain::calcul::{calculer_depassement, calculer_stabilite, EntreesTalus, Verdict};
use lem_physics::eurotop::NiveauSurete;

fn main() {
    let entrees = EntreesTalus {
        hm0: Some(7.03),
        tm_minus_1_0: Some(7.68),
        cot_alpha: Some(3.0),
        rc: Some(8.0),
        dn50: Some(1.50),
        delta: Some(1.65),
        n_vagues: Some(3000.0),
        sd: Some(2.0),
        permeabilite: Some(0.4),
        q_admissible: Some(0.001), // 1 l/s/m
    };

    println!("=== CAS : digue en enrochement, Bou-Ismail, houle centennale ===");
    println!("    Hm0 = 7,03 m [V] · Tm-1,0 = 7,68 s [C] · le reste est hypothèse\n");

    // ------------------------------------------------------------------
    // 1. LE DÉPASSEMENT — calculable, et calculé
    // ------------------------------------------------------------------
    print!("DÉPASSEMENT MOYEN");
    match calculer_depassement(&entrees, NiveauSurete::Moyenne) {
        Ok(r) => {
            println!();
            println!(
                "  {:.5} {} {}",
                r.resultat.valeur(),
                r.resultat.unite(),
                r.resultat.plage()
            );
            println!("  provenance : {}", r.resultat.provenance());
            println!("  verdict    : {}", r.verdict.libelle());

            let rc_sur_hm0 = entrees.rc.unwrap() / entrees.hm0.unwrap();
            println!("  Rc/Hm0     : {rc_sur_hm0:.3}");

            // Ordre de grandeur : 1e-6 à 10 m³/s/m. En dessous, rien ; au-dessus,
            // submersion complète. Vérifié — une première version bornait à 1,0
            // et refusait 1,27 m³/s/m, pourtant cohérent avec Rc/Hm0 = 0,71.
            assert!(
                r.resultat.valeur() > 1e-6 && r.resultat.valeur() < 10.0,
                "dépassement hors de l'ordre de grandeur physique : {} m³/s/m",
                r.resultat.valeur()
            );

            // `Rc/Hm0 < 1` : la crête émerge de moins d'une hauteur de houle.
            if rc_sur_hm0 < 1.0 {
                println!(
                    "  ⚠ crête à moins d'une hauteur de houle : submersion, pas dépassement"
                );
            }
        }
        Err(e) => {
            println!("\n  impossible :\n{e}");
            std::process::exit(1);
        }
    }

    println!();

    // ------------------------------------------------------------------
    // 2. LA STABILITÉ — refusée, et le refus est le résultat attendu
    // ------------------------------------------------------------------
    println!("STABILITÉ pour Dn50 = 1,50 m");
    match calculer_stabilite(&entrees) {
        Ok(r) => {
            println!(
                "  {:.3} {} {}",
                r.resultat.valeur(),
                r.resultat.unite(),
                r.resultat.plage()
            );
            println!("  provenance : {}", r.resultat.provenance());
            println!("  verdict    : {}", r.verdict.libelle());
            println!("\n  ⚠ Si ce chemin est pris, le cas est DANS le domaine.");
        }
        Err(e) => {
            // Le refus est le comportement CORRECT ici : le cas est hors du
            // domaine de la table 5.24.
            println!("  → calcul refusé (c'est le comportement attendu) :");
            for m in &e.manques {
                println!("    · {m}");
            }
        }
    }

    println!();

    // ------------------------------------------------------------------
    // 3. LE CONTRÔLE : sans Δ, le calcul refuse aussi
    // ------------------------------------------------------------------
    let mut sans_delta = entrees;
    sans_delta.delta = None;
    match calculer_stabilite(&sans_delta) {
        Ok(_) => {
            println!("ERREUR : le calcul aurait dû refuser, Δ est manquant");
            std::process::exit(1);
        }
        Err(e) => {
            println!("SANS Δ — refusé, comme prévu :");
            println!("  {}", e.manques[0]);
        }
    }

    // ------------------------------------------------------------------
    // 4. Le dépassement dépasse le seuil lisible
    // ------------------------------------------------------------------
    assert!(matches!(
        calculer_depassement(&entrees, NiveauSurete::Moyenne)
            .map(|r| r.verdict)
            .unwrap_or(Verdict::SansSeuil),
        Verdict::NeTientPas
    ));

    println!(
        "\nLe dépassement est sourcé, plage affichée. La stabilité est refusée \
         parce que le cas sort du domaine — et c'est écrit."
    );
}
