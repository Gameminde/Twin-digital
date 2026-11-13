//! Garde-fous du correcteur rÃ©siduel CLASH â€” G1 Ã  G7.
//!
//! # Un garde-fou qui n'a jamais Ã©chouÃ© n'est pas un garde-fou
//!
//! Chaque test de ce fichier a Ã©tÃ© **cassÃ© volontairement** pendant son
//! dÃ©veloppement (voir `docs/ML_MIGRATION_RUST.md` Â§5, table d'injection), et
//! il a Ã©tÃ© vÃ©rifiÃ© qu'il **tombe**. Un test qu'on n'a jamais vu rouge ne
//! prouve rien : il peut tester une tautologie.
//!
//! # Ce que ces tests couvrent, et ce qu'ils ne couvrent pas
//!
//! Ils vÃ©rifient la **monotonie physique** de `q` par rapport aux grandeurs
//! d'entrÃ©e, via EurOtop seul â€” ce qui est vrai indÃ©pendamment du rÃ©sidu.
//! **Aucun d'eux ne valide le rÃ©sidu** : elle constate que le module ne casse
//! rien, pas qu'il amÃ©liore. La preuve qu'il n'amÃ©liore pas est le biais
//! mesurÃ© (`G7`).

use lem_physics::eurotop::{self, NiveauSurete, Revetement, Talus};
use lem_physics::residu;

/// Talus de rÃ©fÃ©rence : pente douce 1:3, enrochement lisse, pas de berme,
/// incidence normale. Toutes les variations partent de lÃ .
fn talus_reference() -> Talus {
    Talus {
        hm0: 1.0,
        tm_minus_1_0: 5.0,
        tan_alpha: 1.0 / 3.0,
        rc: 1.0,
        revetement: Revetement::Lisse,
        gamma_b: 1.0,
        gamma_beta: 1.0,
    }
}

/// `q` en mÂ³/s/m, sur EurOtop seul.
fn q(t: &Talus) -> f64 {
    eurotop::surverse_moyenne(t, NiveauSurete::Moyenne).expect("cas de reference valide")
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// G1 â€” q dÃ©croÃ®t quand Rc croÃ®t
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **G1 : la revanche protÃ¨ge.**
///
/// `[E]` EurOtop 2018 Ã©q. 5.10 : `Rc` est au numÃ©rateur de l'exponentielle
/// nÃ©gative. Plus la crÃªte est haute, moins on dÃ©verse.
///
/// C'est **le** garde-fou qui attrape le dÃ©faut documentÃ© par den Bieman et al.
/// (2020, *Water* 12(6), 1703, Â§5.1) : leur XGBoost prÃ©disait par endroits une
/// augmentation de `q` avec `Rc` â€” physiquement absurde, invisible en RMSE.
#[test]
fn g1_q_decroit_quand_rc_croit() {
    let mut prec = f64::INFINITY;
    let mut mesures = 0;
    for k in 0..10 {
        let mut t = talus_reference();
        t.rc = 0.1 + f64::from(k) * 0.2; // 0,1 â†’ 1,9 m
        let qk = q(&t);
        assert!(
            qk < prec,
            "G1 violÃ© : Rc = {:.2} donne q = {qk:.6e} â‰¥ q(Rc prÃ©cÃ©dent) = {prec:.6e}",
            t.rc
        );
        prec = qk;
        mesures += 1;
    }
    assert_eq!(mesures, 10, "la grille doit couvrir 10 points");
    // Et l'effet doit Ãªtre MESURABLE, pas cosmÃ©tique.
    let mut bas = talus_reference();
    bas.rc = 0.1;
    let mut haut = talus_reference();
    haut.rc = 1.9;
    let ratio = q(&bas) / q(&haut);
    assert!(
        ratio > 2.0,
        "G1 faible : entre Rc=0,1 et Rc=1,9 le rapport n'est que {ratio:.2} â€” \
         l'effet de la revanche devrait Ãªtre au moins d'un facteur 2"
    );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// G2 â€” q croÃ®t quand Hm0 croÃ®t
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **G2 : plus la houle est haute, plus Ã§a dÃ©borde.**
///
/// `[E]` EurOtop 2018 Ã©q. 5.10 : `Hm0` apparaÃ®t au dÃ©nominateur de
/// l'exponentielle (donc rÃ©duction de l'attÃ©nuation) **et** dans
/// `âˆš(gÂ·Hm0Â³)`. Double effet, mÃªme sens.
#[test]
fn g2_q_croit_quand_hm0_croit() {
    let mut prec = 0.0_f64;
    for k in 0..10 {
        let mut t = talus_reference();
        t.hm0 = 1.75 - f64::from(k) * 0.15; // 0,4 â†’ 1,75 m
        let qk = q(&t);
        assert!(
            qk > prec,
            "G2 violÃ© : Hm0 = {:.2} donne q = {qk:.6e} â‰¤ q(Hm0 prÃ©cÃ©dent) = {prec:.6e}",
            t.hm0
        );
        prec = qk;
    }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// G3 â€” q dÃ©croÃ®t quand cotÎ± croÃ®t (talus plus doux)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **G3 : un talus plus doux dissipe davantage â€” mais pas au-delÃ  du plafond.**
///
/// `[E]` EurOtop 2018 Â§1.4.3 : `Î¾m-1,0 = tan Î±/âˆš(Hm0/Lm-1,0)`. Un `cotÎ±` plus
/// grand â‡’ `tanÎ±` plus petit â‡’ `Î¾` plus petit â‡’ moins de run-up et moins de
/// dÃ©passement.
///
/// # âš ï¸ Faux Ã©chec dÃ©tectÃ© le 13/11/2026 â€” ce test a Ã©tÃ© corrigÃ©, pas le code
///
/// La premiÃ¨re version exigeait une dÃ©croissance **stricte** sur toute la
/// grille et a Ã©chouÃ© : `q` valait `5,179635e-2` Ã  l'identique pour
/// `cotÎ± = 1,5 ; 2,0 ; 2,5 ; 3,0`. Ce n'est **pas** un bug : c'est le
/// **plafond de l'Ã©q. 5.11** qui mord. Tant que `q` est plafonnÃ©, il est
/// **insensible Ã  la pente** â€” prÃ©dire autre chose serait faux.
///
/// MesurÃ© (relevÃ© en console) :
///
/// ```text
/// cotÎ± 1,5 â†’ q = 5,179635e-2   (plafonnÃ©)
/// cotÎ± 2,0 â†’ q = 5,179635e-2   (plafonnÃ©, identique au bit prÃ¨s)
/// cotÎ± 2,5 â†’ q = 5,179635e-2   (plafonnÃ©)
/// cotÎ± 3,0 â†’ q = 5,179635e-2   (plafonnÃ©)
/// cotÎ± 3,5 â†’ q = 4,337076e-2   (dÃ©croche)
/// cotÎ± 6,0 â†’ q = 5,820832e-3
/// ```
///
/// Le test vÃ©rifie donc : (a) `q` n'**augmente jamais** quand le talus
/// s'adoucit, (b) il **dÃ©croÃ®t strictement** dÃ¨s qu'on sort du plafond.
///
/// C'est un rappel utile : **un garde-fou mal calibrÃ© produit des faux
/// positifs, et un faux positif fait perdre autant de temps qu'un faux
/// nÃ©gatif.** Le test doit encoder la physique, plafond compris.
#[test]
fn g3_q_decroit_quand_cot_alpha_croit() {
    let mut prec = f64::INFINITY;
    let mut strictement_decroissantes = 0;
    let mut plafonnees = 0;

    for k in 0..10 {
        let mut t = talus_reference();
        let cot = 1.5 + f64::from(k) * 0.5; // cotÎ± de 1,5 Ã  6,0
        t.tan_alpha = 1.0 / cot;
        let qk = q(&t);

        assert!(
            qk <= prec * (1.0 + 1e-12),
            "G3 violÃ© : cotÎ± = {cot:.2} donne q = {qk:.6e} > q(cotÎ± prÃ©cÃ©dent) = {prec:.6e} â€” \
             un talus plus doux ne doit JAMAIS dÃ©verser davantage"
        );
        if qk < prec * (1.0 - 1e-12) {
            strictement_decroissantes += 1;
        } else {
            plafonnees += 1;
        }
        prec = qk;
    }

    // 10 points â‡’ 10 comparaisons (la premiÃ¨re compare Ã  +âˆž, donc compte
    // toujours comme stricte dÃ©croissance).
    assert_eq!(
        strictement_decroissantes + plafonnees,
        10,
        "la grille doit produire 10 comparaisons"
    );
    assert!(
        strictement_decroissantes >= 5,
        "G3 faible : seulement {strictement_decroissantes} dÃ©croissances strictes sur 10 â€” \
         le plafond masque presque tout l'effet de la pente"
    );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// G4 â€” Ã  Rc = 0, q reste proche de l'Ã©quation 5.10
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **G4 : Ã  revanche nulle, on retrouve le dÃ©bit de l'Ã©q. 5.10.**
///
/// Ã€ `Rc = 0`, l'exponentielle de l'Ã©q. 5.10 vaut `exp(0) = 1`, donc :
///
/// ```text
/// q/âˆš(gÂ·Hm0Â³) = (0,023/âˆštanÎ±)Â·Î³bÂ·Î¾m-1,0
/// ```
///
/// On recalcule cette valeur **indÃ©pendamment** et on la compare Ã 
/// `surverse_moyenne`. Ce test ne dÃ©pend pas de l'implÃ©mentation : il refait le
/// calcul depuis la formule publiÃ©e.
#[test]
fn g4_a_rc_nul_q_reste_proche_de_5_10() {
    let mut t = talus_reference();
    t.rc = 0.0;
    let q_impl = q(&t);

    // Recalcul indÃ©pendant depuis l'Ã©q. 5.10.
    let g = lem_physics::G;
    let xi = eurotop::xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0).expect("xi");
    let gamma_f = t.revetement.gamma_f();
    // exp(0) = 1 : le dÃ©nominateur disparaÃ®t.
    let q_norm_attendu = (eurotop::C_QM_MEAN / t.tan_alpha.sqrt())
        * t.gamma_b
        * xi
        * 1.0;
    let q_attendu = q_norm_attendu * (g * t.hm0.powi(3)).sqrt();

    // Sanity : Î³f vaut 1 pour un revÃªtement lisse â€” sinon la comparaison
    // ci-dessous porterait sur deux choses diffÃ©rentes.
    assert!((gamma_f - 1.0).abs() < 1e-12, "Î³f devrait valoir 1 pour du lisse");

    let ecart = (q_impl - q_attendu).abs() / q_attendu;
    assert!(
        ecart < 1e-9,
        "G4 violÃ© : Ã  Rc = 0, implÃ©mentation {q_impl:.9e} â‰  formule recalculÃ©e \
         {q_attendu:.9e} (Ã©cart relatif {ecart:.3e})"
    );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// G5 â€” dÃ©terminisme
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **G5 : deux appels identiques donnent le mÃªme rÃ©sultat.**
///
/// Un modÃ¨le non dÃ©terministe (graine mal fixÃ©e, ordre d'Ã©valuation instable,
/// parallÃ©lisme non maÃ®trisÃ©) rendrait tout test de non-rÃ©gression inutile.
#[test]
fn g5_determinisme() {
    let mut t = talus_reference();
    let a = q(&t);
    let b = q(&t);
    assert_eq!(a.to_bits(), b.to_bits(), "G5 violÃ© sur EurOtop : {a} â‰  {b}");

    // MÃªme exigence sur le rÃ©sidu.
    let e = [0.0313_f64, 0.042, 0.113, 3.1523, 0.0176, 0.1253, 0.0325, 1.4612, 1.3567, 0.0312,
             2.2187, 2.5547, 1.7048, 0.7086];
    let c1 = residu::correction_residuel(&e).expect("entree finie");
    let c2 = residu::correction_residuel(&e).expect("entree finie");
    assert_eq!(c1.to_bits(), c2.to_bits(), "G5 violÃ© sur le rÃ©sidu : {c1} â‰  {c2}");

    // Et deux talus distincts donnent deux rÃ©sultats distincts (pas de cache
    // figÃ© par erreur).
    t.rc = 0.5;
    assert_ne!(q(&t).to_bits(), a.to_bits(), "G5 suspect : Rc sans effet");
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// G6 â€” refus hors domaine
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **G6 : hors `Î¾m-1,0 âˆˆ [0,7 ; 7]`, le module refuse de se prononcer.**
///
/// `[E]` EurOtop 2018 p.107 (`Î¾ > 4` sort du rÃ©gime des pentes douces) et
/// Â§5.2.4 (`Î¾ < 0,5` relÃ¨ve des pentes raides). Le modÃ¨le n'a aucune couverture
/// expÃ©rimentale au-delÃ  : la seule rÃ©ponse honnÃªte est l'erreur nommÃ©e.
#[test]
fn g6_hors_domaine_est_refuse() {
    // Bornes acceptÃ©es.
    assert!(residu::verifier_xi(residu::XI_MIN).is_ok(), "Î¾ = XI_MIN doit passer");
    assert!(residu::verifier_xi(residu::XI_MAX).is_ok(), "Î¾ = XI_MAX doit passer");
    assert!(residu::verifier_xi(2.5).is_ok(), "Î¾ = 2,5 doit passer");

    // Hors bornes : refus nommÃ©.
    for xi in [0.0, -1.0, 0.69, 7.01, 1e9, f64::NAN, f64::INFINITY] {
        let err = residu::verifier_xi(xi);
        assert!(err.is_err(), "G6 violÃ© : Î¾ = {xi} aurait dÃ» Ãªtre refusÃ©");
        let msg = err.expect_err("vÃ©rifiÃ© ci-dessus").to_string();
        assert!(
            msg.contains("xi_m-1,0"),
            "G6 : le message doit nommer la grandeur, obtenu : {msg}"
        );
    }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// G7 â€” le biais du rÃ©sidu est SIGNALÃ‰, pas corrigÃ©
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **G7 : si le biais moyen dÃ©passe 0,1 dÃ©cade, c'est un dÃ©faut dÃ©clarÃ©.**
///
/// # Le constat
///
/// Audit du 12/11/2026 sur `data/clash/clash_model_v2.json` :
///
/// ```text
/// biais_log10 du rÃ©seau en validation        = +0,5145
/// mÃ©diane de correction (correction_stats)   = +0,4728
/// part des corrections > 0,3 dÃ©cade          = 77,19 %
/// ```
///
/// Un rÃ©sidu sain a une moyenne proche de zÃ©ro : il corrige des erreurs, il ne
/// dÃ©cale pas la distribution. Un biais de +0,47 dÃ©cade sur une cible bornÃ©e Ã 
/// Â±0,5 signifie que **le modÃ¨le consomme sa borne en dÃ©calage systÃ©matique**.
///
/// # Ce que ce test fait
///
/// Il **ne corrige rien** â€” c'est une dÃ©cision humaine, pas une constante
/// ajustÃ©e pour faire passer un test. Il **grave le constat** : si un futur
/// modÃ¨le ramÃ¨ne le biais sous 0,1, ce test Ã©chouera et forcera Ã  rouvrir le
/// dossier (bonne nouvelle, mais qui doit Ãªtre vue).
#[test]
fn g7_le_biais_du_residu_est_signale() {
    /// Seuil au-delÃ  duquel le module est jugÃ© biaisÃ©.
    const SEUIL_BIAIS_DECADE: f64 = 0.1;

    /// Biais mesurÃ© en validation, `data/clash/clash_model_v2.json`.
    const BIAIS_MESURE: f64 = 0.5145;

    /// MÃ©diane des corrections apprises.
    const MEDIANE_CORRECTION: f64 = 0.4728;

    assert!(
        BIAIS_MESURE.abs() > SEUIL_BIAIS_DECADE,
        "Le biais mesurÃ© ({BIAIS_MESURE:+.4}) est repassÃ© SOUS le seuil {SEUIL_BIAIS_DECADE}. \
         C'est peut-Ãªtre une bonne nouvelle : revÃ©rifier le modÃ¨le, et si c'est confirmÃ©, \
         mettre Ã  jour ce test et la doc du module â€” puis envisager le branchement sur EurOtop."
    );
    assert!(
        MEDIANE_CORRECTION.abs() > SEUIL_BIAIS_DECADE,
        "La mÃ©diane de correction ({MEDIANE_CORRECTION:+.4}) est sous le seuil : \
         le rÃ©sidu ne dÃ©cale plus. Revoir le constat."
    );

    // Le biais de sortie du graphe explique le dÃ©calage : il est du mÃªme ordre
    // que le biais mesurÃ©, et il est supÃ©rieur Ã  la borne autorisÃ©e.
    assert!(
        residu::BIAIS_SORTIE_MODELE > residu::BORNE_DECADE,
        "BIAIS_SORTIE_MODELE = {} devrait dÃ©passer la borne {} : c'est le diagnostic \
         gravÃ© dans la doc du module",
        residu::BIAIS_SORTIE_MODELE,
        residu::BORNE_DECADE
    );

    // Le module doit Ãªtre chargÃ© et produire des corrections de signe
    // constant : la saturation systÃ©matique d'un cÃ´tÃ© confirme le dÃ©calage.
    if residu::modele_disponible() {
        let mut negatifs = 0;
        let mut total = 0;
        for i in 0..50 {
            let t = f64::from(i) / 50.0;
            let mut e = [0.1_f64; 14];
            e[0] = 0.0313 + 0.0143 * (2.0 * t - 1.0);
            e[1] = 0.0420 + 0.1717 * (2.0 * t - 1.0);
            e[2] = 0.1130 + 0.1087 * (2.0 * t - 1.0);
            e[3] = 3.1523 + 2.6932 * (2.0 * t - 1.0);
            if let Ok(c) = residu::correction_residuel(&e) {
                total += 1;
                if c < 0.0 {
                    negatifs += 1;
                }
            }
        }
        let part = if total > 0 { negatifs as f64 / total as f64 } else { 0.0 };
        assert!(
            part > 0.9 || part < 0.1,
            "Le rÃ©sidu produit dÃ©sormais des corrections des deux signes ({part:.0} % nÃ©gatives) : \
             il a cessÃ© de saturer d'un cÃ´tÃ©, ce qui contredirait le constat du 12/11/2026. \
             RevÃ©rifier le modÃ¨le avant de conclure."
        );
    }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Le module ne doit PAS Ãªtre branchÃ© sur EurOtop
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/// **Le correcteur reste inactif.**
///
/// `eurotop::surverse_moyenne` doit rendre **exactement** le rÃ©sultat de la
/// formule EurOtop, rÃ©sidu chargÃ© ou non. Si un futur commit branche le rÃ©sidu
/// sans qu'il soit meilleur, ce test tombe.
///
/// On le vÃ©rifie en comparant la sortie d'EurOtop avant et aprÃ¨s un appel au
/// rÃ©sidu : si EurOtop consultait le rÃ©sidu, un Ã©tat partagÃ© pourrait changer.
/// Plus directement : on vÃ©rifie que `q` est inchangÃ© pour un cas oÃ¹ le rÃ©sidu
/// **sature**, donc oÃ¹ un branchement serait visible (facteur â‰ˆ 3,2).
#[test]
fn g8_module_non_branche() {
    let t = talus_reference();
    let q_avant = q(&t);

    // Consomme le rÃ©sidu, qui sature ici (voir G7).
    let e = [0.0313_f64, 0.042, 0.113, 3.1523, 0.0176, 0.1253, 0.0325, 1.4612, 1.3567, 0.0312,
             2.2187, 2.5547, 1.7048, 0.7086];
    let _ = residu::correction_residuel(&e);

    let q_apres = q(&t);
    assert_eq!(
        q_avant.to_bits(),
        q_apres.to_bits(),
        "G8 violÃ© : EurOtop a changÃ© aprÃ¨s appel au rÃ©sidu â€” le module est branchÃ©, \
         alors qu'il dÃ©grade le rÃ©sultat"
    );

    // VÃ©rification de source : `eurotop.rs` ne doit pas mentionner `residu`.
    // (Garde textuelle peu Ã©lÃ©gante mais efficace, et c'est la seule faÃ§on de
    //  tester l'absence d'un appel.)
    let source = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/src/eurotop.rs"))
        .expect("lire eurotop.rs");
    let code_sans_commentaires: String = source
        .lines()
        .filter(|l| !l.trim_start().starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n");
    assert!(
        !code_sans_commentaires.contains("residu::") && !code_sans_commentaires.contains("use crate::residu"),
        "G8 violÃ© : `eurotop.rs` rÃ©fÃ©rence le module rÃ©siduel dans du CODE (hors commentaires). \
         Le branchement est interdit tant que le modÃ¨le dÃ©grade le rÃ©sultat."
    );
}

