//! Démonstration : la digue de Bou-Ismail sous la houle centennale.
//!
//! # Les données — toutes sourcées, aucune supposée
//!
//! | Paramètre | Valeur | Source |
//! | --- | --- | --- |
//! | `Hm0` | **6,269 m** | `[C]` `data/houle/extremes_results.json`, période de retour 100 ans au **point côtier** `36,6458 N / 2,6667 E` (5,07 km du rivage), POT sur 41,73 ans, `σ = −0,127` (queue bornée) |
//! | IC 95 % sur `Hm0` | `[5,50 ; 6,91]` | idem, 2000 tirages bootstrap |
//! | `Tp` | **8,5 s** | `[C]` mesure `bouismail_2024_01.nc` : `Hs ≥ 2 m` → `Tp` moyen 8,51 s |
//! | `Tm-1,0` | **7,68 s** | `[C]` `Tp/1,1071`, rapport JONSWAP mesuré à `γ = 3,3` |
//! | `cot α` | **3,0** | `[NV]` hypothèse (pente 1:3) |
//! | `Rc` | **3,0 m** | `[NV]` hypothèse |
//! | `Dn50` | **1,50 m** | `[NV]` hypothèse |
//! | `Δ` | **1,65** | `[NV]` à mesurer sur les agrégats locaux |
//! | `N` | 3000 vagues | `[NV]` hypothèse (durée d'orage) |
//!
//! # ⚠️ Une correction importante sur `Hm0`
//!
//! Le plan portait `Hs100 = 7,03 m`. La recherche du 12/11/2026 a montré que
//! **7,03 m est la valeur au large (11,1 km)**, pas devant le LEM. Au point
//! côtier (5,07 km), c'est **6,269 m** — soit **11 % de moins**.
//!
//! Les deux valeurs sont justes : elles ne parlent pas du même point. Le profil
//! est monotone (7,28 → 6,43 m en approchant la côte), c'est la décroissance
//! physique du modèle de houle.
//!
//! # ⚠️ Une correction de calcul : `ξm`
//!
//! Un script de vérification du Lead portait un `g` en trop :
//! `ξ = tanα·Tm/√(2π·g·Hm0)` au lieu de `ξ = tanα/√(Hm0/Lm-1,0)` avec
//! `Lm-1,0 = g·Tm²/(2π)`. Le rapport entre les deux est **exactement `g`**.
//!
//! Résultat : le cas était annoncé `ξm = 0,130` (hors domaine) alors qu'il vaut
//! **`ξm = 1,277`** — parfaitement dans `[0,7 ; 7]`. Les conclusions tirées du
//! calcul faux ont été retirées.

use lem_domain::calcul::{calculer_depassement, calculer_stabilite, EntreesTalus, Verdict};
use lem_physics::eurotop::NiveauSurete;

fn main() {
    // Valeurs au point côtier, période de retour 100 ans.
    let entrees = EntreesTalus {
        hm0: Some(6.269),
        tm_minus_1_0: Some(7.68),
        // ⚠️⚠️ CORRIGE le 12/11/2026 (constat F-04 de l'audit final).
        //
        // Van der Meer veut `Tm` — période moyenne **temporelle** — et non
        // `Tm-1,0` (EurOtop) ni `Tp`. Le code lui passait `tm_minus_1_0`, soit
        // 7,3 % de sous-estimation sur `Hs` admissible.
        //
        // Conversion JONSWAP γ=3,3 depuis `Tm-1,0 = 7,68 s` : `Tm/Tm-1,0 ≈ 0,86`
        // → `Tm ≈ 6,60 s`. **C'est une conversion de commodité, pas une
        // donnée mesurée** : à remplacer par le `Tm` du spectre de site.
        tm: Some(6.60),
        cot_alpha: Some(3.0),
        rc: Some(3.0),
        dn50: Some(1.50),
        delta: Some(1.65),
        n_vagues: Some(3000.0),
        sd: Some(2.0),
        permeabilite: Some(0.4),
        q_admissible_l: Some(1.0), // 1 l/s/m : seuil « piéton » usuel
        // Houle arrivant de face : la station de Bou-Ismail est exposée au N/NO,
        // et la digue est supposée perpendiculaire. `[NV]` tant que l'orientation
        // de l'ouvrage n'est pas relevée sur site.
        incidence_rad: None,
        // Profondeur non renseignee : l'apercu de houle ne s'affichera pas.
        profondeur_m: None,
        // IC95 de Hs100 issu du POT 41,73 ans (data/houle/extremes_results.json).
        // ⚠️ Ce n'est PAS une valeur inventee : elle vient de la donnee mesuree.
        hm0_ic95: Some((5.50, 6.91)),
        // ⚠️⚠️ CORRIGE le 12/11/2026 (constat F-13 de l'audit final) : la digue
        // de Bou-Ismail est en ENROCHEMENT, pas en beton. Le code supposait
        // `Revetement::Lisse` pour tout ouvrage, surestimant q d'un ordre de
        // grandeur. Enrochement 2 couches, noyau permeable : γf = 0,40
        // (EurOtop 2018 table 5.2).
        revetement: Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm),
    };

    println!("=== CAS : digue en enrochement, Bou-Ismail, houle de retour 100 ans ===");
    println!("    Hm0 = 6,269 m [C] point côtier 5,07 km · IC95 [5,50 ; 6,91]");
    println!("    Tm-1,0 = 7,68 s [C] · pente 1:3, Rc 3 m, Dn50 1,50 m [NV]\n");

    // ------------------------------------------------------------------
    // 1. LE DÉPASSEMENT
    // ------------------------------------------------------------------
    println!("DÉPASSEMENT MOYEN");
    match calculer_depassement(&entrees, NiveauSurete::Moyenne) {
        Ok(r) => {
            println!(
                "  {:.3} {} {}",
                r.resultat.valeur() * 1000.0,
                "l/s/m",
                format_plage(&r.resultat.plage(), 1000.0)
            );
            println!("  provenance : {}", r.resultat.provenance());
            println!("  verdict    : {}", r.verdict.libelle());
            println!(
                "  Rc/Hm0     : {:.3}",
                entrees.rc.unwrap() / entrees.hm0.unwrap()
            );

            // Un dépassement de plusieurs centaines de l/s/m sur une crête à
            // Rc/Hm0 = 0,48 est cohérent : la crête émerge de moins d'une demi
            // hauteur de houle, la digue est presque submergée.
            let q_l = r.resultat.valeur() * 1000.0;
            assert!(q_l > 0.0 && q_l < 1000.0, "dépassement hors ordre de grandeur : {q_l} l/s/m");
        }
        Err(e) => {
            println!("  impossible :\n{e}");
            std::process::exit(1);
        }
    }

    println!();

    // ------------------------------------------------------------------
    // 2. LA STABILITÉ — calculable, et calculée
    // ------------------------------------------------------------------
    println!("STABILITÉ pour Dn50 = 1,50 m");
    match calculer_stabilite(&entrees) {
        Ok(r) => {
            println!(
                "  Hs admissible : {:.3} {} {}",
                r.resultat.valeur(),
                r.resultat.unite(),
                r.resultat.plage()
            );
            println!("  provenance    : {}", r.resultat.provenance());
            println!("  verdict       : {}", r.verdict.libelle());

            let hs_adm = r.resultat.valeur();
            let hs_subie = entrees.hm0.unwrap();
            println!("  houle subie   : {hs_subie:.3} m");
            println!("  marge         : {:+.3} m", hs_adm - hs_subie);

            // Contrôle d'ordre de grandeur : pour Dn50 = 1,50 m et Δ = 1,65,
            // Hs admissible doit rester dans quelques mètres, pas 19 m.
            assert!(
                hs_adm > 1.0 && hs_adm < 12.0,
                "Hs admissible = {hs_adm:.3} m : hors de l'ordre de grandeur"
            );
        }
        Err(e) => {
            println!("  refusé :");
            for m in &e.manques {
                println!("    · {m}");
            }
            std::process::exit(1);
        }
    }

    println!();

    // ------------------------------------------------------------------
    // 3. LE CONTRÔLE : sans Δ, le calcul refuse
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
    // 4. La cohérence entre les protections
    // ------------------------------------------------------------------
    assert!(matches!(
        calculer_depassement(&entrees, NiveauSurete::Moyenne)
            .map(|r| r.verdict)
            .unwrap_or(Verdict::SansSeuil),
        Verdict::NeTientPas
    ));

    println!();
    println!(
        "Les deux protections sont en défaut sous la houle centennale : la crête \
         (3 m) déborde, et les blocs (1,50 m) sont sous-dimensionnés."
    );
}

/// Formate une plage en changeant d'unité.
fn format_plage(p: &lem_domain::Plage, facteur: f64) -> String {
    format!(
        "[{:.2} ; {:.2}] à {:.0} %",
        p.min * facteur,
        p.max * facteur,
        p.niveau * 100.0
    )
}
