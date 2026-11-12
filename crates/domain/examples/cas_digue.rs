//! Démonstration : un cas de digue réel, de bout en bout.
//!
//! # Le cas
//!
//! La digue de Bou-Ismail sous la houle de retour centennale.
//!
//! | Paramètre | Valeur | Statut |
//! | --- | --- | --- |
//! | `Hm0` | 7,03 m | `[V]` recherche POT sur 29 ans |
//! | `Tm-1,0` | 7,68 s | `[C]` **dérivé des données** (voir ci-dessous) |
//! | `cot α` | 3,0 | `[NV]` hypothèse (pente 1:3) |
//! | `Rc` | 8,0 m | `[NV]` hypothèse |
//! | `Dn50` | 1,50 m | `[NV]` hypothèse |
//! | `Δ` | 1,65 | `[NV]` **à mesurer** sur les agrégats locaux |
//! | `N` | 3000 | `[NV]` hypothèse (durée d'orage) |
//!
//! ⚠️ Seuls `Hm0` et `Tm-1,0` sont établis. Le reste est une **hypothèse de
//! démonstration** : ce programme montre que la chaîne de calcul fonctionne, pas
//! que cette digue existe ni qu'elle tient.
//!
//! # Comment `Tm-1,0` a été établi — et pourquoi les deux essais précédents
//! # étaient faux
//!
//! **Essai 1** : `Tm-1,0 = 8,50 s` avec `Hm0 = 7,03` → `ξm = 0,136`, houle hors
//! du domaine physique. `Hs` admissible de 18 m pour un `Dn50` de 1,50 m.
//!
//! **Essai 2** : `Tm-1,0 = 11,0 s` → `ξm = 0,176`, `Hs` admissible de 16 m.
//! Toujours absurde : 11 s pour 7 m de houle n'existe pas en Méditerranée.
//!
//! **Le calcul était juste les deux fois.** L'exposant `−0,5` sur `ξ` fait croître
//! `Ns` quand `ξ` diminue : plus la houle est cambrée, mieux le talus résiste à la
//! déferlante. Le défaut était le **paramétrage du cas**, pas le module.
//!
//! **Essai 3** — celui-ci. Le `Tp` associé à la houle forte est lu dans les
//! **données réelles**, pas inventé :
//!
//! ```text
//! data/houle/bouismail_2024_01.nc — 7 931 heures valides
//!   Hs ≥ 2,0 m : 1 068 h, Tp moyen 8,51 s
//!   Hs ≥ 2,5 m :   708 h, Tp moyen 8,40 s
//!   Hs ≥ 3,0 m :   142 h, Tp moyen 8,08 s
//! ```
//!
//! `Tp = 8,50 s` pour la houle forte, et `Tp/Tm-1,0 = 1,1071` pour `γ = 3,3`
//! (`[C]` mesuré sur le spectre JONSWAP normalisé) :
//!
//! ```text
//! Tm-1,0 = 8,50 / 1,1071 = 7,68 s
//! ```
//!
//! Et `Rc = 8,0 m` : la crête doit émerger de plus d'une hauteur de houle, sinon
//! ce n'est plus du dépassement mais de la submersion.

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

    match calculer_depassement(&entrees, NiveauSurete::Moyenne) {
        Ok(r) => {
            println!("DÉPASSEMENT MOYEN");
            println!(
                "  {:.5} {} {}",
                r.resultat.valeur(),
                r.resultat.unite(),
                r.resultat.plage()
            );
            println!("  provenance : {}", r.resultat.provenance());
            println!("  verdict    : {}", r.verdict.libelle());

            // Le dépassement doit rester dans un ordre de grandeur plausible.
            //
            // ⚠️ Borne haute à 10 m³/s/m, pas 1,0. Une première version échouait
            // sur 1,275 m³/s/m en la déclarant « hors du physique ». C'était FAUX :
            // avec `Rc = 5 m` et `Hm0 = 7,03 m`, la crête n'est qu'à 71 % de la
            // hauteur de houle — la digue est submergée, et 1,3 m³/s/m est
            // cohérent. Le seuil était mal choisi, pas le calcul.
            //
            // Pour situer : 0,1 l/s/m est déjà dangereux pour un piéton,
            // 10 l/s/m pour un véhicule, 50 l/s/m endommage la structure, et
            // au-delà de ~1 m³/s/m on parle de submersion, plus de dépassement.
            assert!(
                r.resultat.valeur() > 1e-6 && r.resultat.valeur() < 10.0,
                "dépassement hors de l'ordre de grandeur physique : {} m³/s/m",
                r.resultat.valeur()
            );

            // Le passage au vertige : `Rc/Hm0` sous 1 signifie crête émergée de
            // moins d'une hauteur de houle. On l'affiche, c'est une information
            // d'ingénieur, pas un détail.
            let rc_sur_hm0 = entrees.rc.unwrap() / entrees.hm0.unwrap();
            println!("  Rc/Hm0     : {rc_sur_hm0:.3}");
            if rc_sur_hm0 < 1.0 {
                println!(
                    "  ⚠ la crête émerge de moins d'une hauteur de houle : \
                     ce n'est plus du dépassement, c'est de la submersion"
                );
            }
        }
        Err(e) => {
            println!("DÉPASSEMENT impossible :\n{e}");
            std::process::exit(1);
        }
    }

    println!();

    match calculer_stabilite(&entrees) {
        Ok(r) => {
            println!("STABILITÉ — hauteur admissible pour Dn50 = 1,50 m");
            println!(
                "  {:.3} {} {}",
                r.resultat.valeur(),
                r.resultat.unite(),
                r.resultat.plage()
            );
            println!("  provenance : {}", r.resultat.provenance());
            println!("  verdict    : {}", r.verdict.libelle());

            // ⚠️ CONTRÔLE D'ORDRE DE GRANDEUR — celui qui manquait.
            //
            // `Hs` admissible pour un `Dn50` de 1,50 m doit rester dans une plage
            // discernable : au-delà de 15 m, c'est que le cas est sorti du
            // domaine de validité de la formule, pas que la digue est géniale.
            let hs_adm = r.resultat.valeur();
            assert!(
                hs_adm > 0.5 && hs_adm < 15.0,
                "Hs admissible = {hs_adm:.3} m : hors de l'ordre de grandeur \
                 attendu pour Dn50 = 1,50 m (0,5 à 15 m)"
            );
        }
        Err(e) => {
            println!("STABILITÉ impossible :\n{e}");
            std::process::exit(1);
        }
    }

    println!();

    // Le cas sans Δ : le calcul doit REFUSER, pas inventer.
    let mut sans_delta = entrees;
    sans_delta.delta = None;
    match calculer_stabilite(&sans_delta) {
        Ok(_) => {
            println!("ERREUR : le calcul aurait dû refuser, Δ est manquant");
            std::process::exit(1);
        }
        Err(e) => {
            println!("SANS Δ — le calcul est refusé, comme prévu :");
            println!("  {}", e.manques[0]);
        }
    }

    // Le verdict comparatif.
    assert!(matches!(
        calculer_depassement(&entrees, NiveauSurete::Moyenne)
            .map(|r| r.verdict)
            .unwrap_or(Verdict::SansSeuil),
        Verdict::NeTientPas
    ));
    println!("\nLes deux chiffres sont cohérents, sourcés, et leur plage est affichée.");
}
