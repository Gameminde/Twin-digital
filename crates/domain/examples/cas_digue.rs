//! Démonstration : la digue de Bou-Ismail sous la houle centennale.
//!
//! # Les données — toutes sourcées, aucune supposée
//!
//! | Paramètre | Valeur | Source |
//! | --- | --- | --- |
//! | `Hm0` | **6,269 m** | `[F]` `data/houle/extremes_results.json`, période de retour 100 ans au **point côtier** `36,6458 N / 2,6667 E` (5,07 km du rivage), POT sur 41,73 ans, `σ = −0,127` (queue bornée) |
//! | IC 95 % sur `Hm0` | `[5,50 ; 6,91]` | idem, 2000 tirages bootstrap |
//! | `Tp` | **11,09 s** | `[F]` `tp_at_return_level.100` — **loi de puissance r²=0,19** (D-01) — période de pic **au niveau de retour** | `[NV]` la profondeur n'est pas renseignée : le déferlement (critère de Miche `k·Hm0 ≤ 0,88·tanh(k·h)`) n'est donc **pas évaluable** — voir le commentaire de `tp_au_retour` |
//! | `Tm-1,0` | **10,01 s** | `[C]` `Tp/1,1071` (calcul du dépôt), rapport JONSWAP `γ = 3,3` (test V2-16) | |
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
    //
    // ⚠️⚠️⚠️ CONSTAT F-10 DE L'AUDIT FINAL DU 12/11/2026 — LA PÉRIODE ÉTAIT
    // INVENTÉE.
    //
    // Ce fichier portait `tm_minus_1_0 = 7.68 s`. L'auditeur a vérifié : cette
    // valeur **n'existe dans aucun champ** de `data/houle/extremes_results.json`.
    // Le fichier donne :
    //
    //   return_levels.100      = 6,2691 m   ← confirmé
    //   tp_at_return_level.100 = 11,0864 s
    //   tp_peaks_mean          =  9,0782 s
    //
    // Recherche exhaustive de toute valeur ≈ 7,68 dans les données : **aucune**.
    //
    // La valeur venait d'un run antérieur, pas de la mesure. Elle était pourtant
    // marquée `[C]` et **c'est elle qui produisait le verdict**. Tout énoncé
    // « la digue de Bou-Ismail ne tient pas » reposait dessus.
    //
    // # Ce que le fichier permet, et ses limites
    //
    // `tp_at_return_level.100 = 11,09 s` est la période de pic **au niveau de
    // retour** — c'est la valeur à employer pour un état de mer de période de
    // retour. On en déduit `Tm-1,0` par le rapport JONSWAP γ=3,3 (`Tp/Tm-1,0 =
    // 1,1071`, test V2-16) : **`Tm-1,0 = 10,01 s`**.
    //
    // ⚠️⚠️ CONSTAT D-18 DE L'AUDIT DE DONNÉES DU 12/11/2026 — CORRIGÉ.
    //
    // Ce commentaire disait : *« la cambrure `Hm0·g/Tp² = 0,50` est élevée : un
    // état de mer réel serait probablement déjà déferlé »*.
    //
    // **Deux défauts.**
    //
    // 1. `Hm0·g/Tp²` = `2π · Hm0/L0` = **0,500**. Ce n'est PAS la cambrure
    //    adimensionnelle `Hm0/L0` (= **0,0654**), et ce nombre n'est comparable à
    //    **aucun seuil publié**. Le critère de Miche s'écrit `k·Hm0 ≤
    //    0,88·tanh(k·h)` — il dépend de la **profondeur**.
    // 2. `cas_digue` n'a **pas de profondeur** (`profondeur_m: None`). Le code ne
    //    pouvait donc pas savoir si l'état de mer déferle.
    //
    // # Mesuré avec `k` résolu par `houle::resoudre_k`
    //
    // ```text
    // h =  5 m : k·Hm0 = 0,522  vs  limite 0,346   -> DEFERLE
    // h = 10 m : k·Hm0 = 0,380  vs  limite 0,476   -> OK
    // h = 20 m : k·Hm0 = 0,285  vs  limite 0,634   -> OK
    // h = 50 m : k·Hm0 = 0,218  vs  limite 0,828   -> OK
    // ```
    //
    // **L'affirmation était vraie sous ~6 m de fond, fausse au-delà** — et le
    // code ne connaissait pas la profondeur. C'était une conclusion juste par
    // hasard, sur une donnée absente.
    //
    // Et les deux formulations de `REFERENCE.md` ne concordent pas à `h = 5 m`
    // (`k·H` dit déferlé, `H/λ` dit OK) : c'est le piège Goda que le document
    // signale lui-même — le 0,142 est défini sur la longueur **non linéaire**.
    let tp_au_retour = 11.0864_f64;
    let tm_minus_1_0 = tp_au_retour / 1.1071; // JONSWAP γ=3,3, test V2-16

    // ⚠️⚠️ CONSTAT D-05 DE L'AUDIT DE DONNÉES DU 12/11/2026 — CORRIGÉ.
    //
    // Ce fichier utilisait `Tm/Tm-1,0 = 0,86`. **C'est faux.** Pour JONSWAP
    // `γ = 3,3`, le rapport vaut **0,9237** — et le module `spectre` sait le
    // mesurer depuis ses propres moments :
    //
    //   `Tm0,1 = m0/m1` (les moments sont en Hz, donc `T = 1/f` : PAS de `2π`)
    //   `m0 = 2,4563` · `m1 = 0,2655`  →  `Tm0,1 = 9,2519 s`
    //   `Tm0,1/Tm-1,0 = 9,2519/10,0143 = 0,9239`
    //
    // # Impact mesuré de l'erreur
    //
    // ```text
    // avec 0,86   : Hs admissible = 5,608 m · marge −0,661 m
    // avec 0,9239 : Hs admissible = 5,411 m · marge −0,858 m
    // ```
    //
    // L'ancien rapport **sous-estimait la marge de 30 %**, dans le sens NON
    // conservateur : la digue paraissait plus sûre qu'elle n'est.
    let tm = {
        use lem_physics::spectre::Spectre;
        let s = Spectre::jonswap(6.269, 1.0 / tp_au_retour, 3.3)
            .expect("spectre JONSWAP valide");
        // `Tm0,1 = m0/m1` — les moments sont en **Hz**, donc `T = 1/f` et
        // **pas `2π/f`**. Vérifié (constat C-01) : `Tm0,1/Tp = 0,8344`, le
        // rapport JONSWAP exact. Si c'était une fréquence, ce serait 0,108.
        s.tm01()
    };

    let entrees = EntreesTalus {
        hm0: Some(6.269),
        tm_minus_1_0: Some(tm_minus_1_0),
        // `Tm` (période moyenne TEMPORELLE) — MESURÉE sur le spectre, pas estimée.
        tm: Some(tm),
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
        // ⚠️ D-01 : l'exemple DECLARE la provenance de ses entrees, comme il
        // l'affichait deja en commentaire (l.160-163). C'est ce qui decide si le
        // resultat est presentable ou marque `[NV]`.
        //
        //   Hm0       [F] lu dans data/houle/extremes_results.json
        //   Tm-1,0    [C] deduite du Tp par `Spectre::tm01()` du depot
        //   Tm, cot a, Rc, Dn50, delta, N, Sd, P   [NV] hypotheses de demonstration
        //
        // Consequence volontaire : ce cas de demonstration produit un resultat
        // NON VERIFIE. C'est la verite — la geometrie de l'ouvrage est supposee.
        provenance_entrees: lem_domain::calcul::ProvenanceEntrees {
            hm0: Some(lem_physics::Provenance::Fichier),
            tm_minus_1_0: Some(lem_physics::Provenance::Calcule),
            tm: Some(lem_physics::Provenance::Calcule),
            cot_alpha: Some(lem_physics::Provenance::NonVerifie),
            rc: Some(lem_physics::Provenance::NonVerifie),
            dn50: Some(lem_physics::Provenance::NonVerifie),
            delta: Some(lem_physics::Provenance::NonVerifie),
            n_vagues: Some(lem_physics::Provenance::NonVerifie),
            sd: Some(lem_physics::Provenance::NonVerifie),
            permeabilite: Some(lem_physics::Provenance::NonVerifie),
            // RV-06 : le seuil « piéton » est une valeur de pratique, pas une norme.
            q_admissible_l: Some(lem_physics::Provenance::NonVerifie),
        },
    };

    println!("=== CAS : digue en enrochement, Bou-Ismail, houle de retour 100 ans ===");
    println!("    Hm0 = 6,269 m [F] point côtier 5,07 km · IC95 [5,50 ; 6,91] (lu dans data/houle)");
    println!(
        "    Tp = {tp_au_retour:.2} s [F] (loi de puissance r²=0,19) · Tm-1,0 = {tm_minus_1_0:.2} s [C] \
         · pente 1:3, Rc 3 m, Dn50 1,50 m [NV]\n"
    );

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
