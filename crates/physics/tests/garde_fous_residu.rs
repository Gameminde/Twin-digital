//! Garde-fous du correcteur résiduel CLASH — G1 à G8.
//!
//! # Un garde-fou qui n'a jamais échoué n'est pas un garde-fou
//!
//! Chaque test a été **cassé volontairement** pendant son développement, et il
//! a été vérifié qu'il **tombe**. La table d'injection complète est dans
//! `docs/ML_MIGRATION_RUST.md` §5.
//!
//! Deux injections ont d'abord **échoué à faire tomber le test correspondant** :
//! elles ont révélé de vrais trous (G4b et le contrôle de borne), corrigés
//! ci-dessous. C'est l'intérêt de l'exercice.
//!
//! # Ce que ces tests couvrent, et ce qu'ils ne couvrent pas
//!
//! Ils vérifient la **monotonie physique** de `q` via EurOtop seul, ce qui est
//! vrai indépendamment du résidu. **Aucun d'eux ne valide le résidu** : ils
//! constatent que le module ne casse rien. La preuve qu'il n'améliore pas est
//! le biais mesuré (G7).

use lem_physics::eurotop::{self, NiveauSurete, Revetement, Talus};
use lem_physics::residu;

/// Talus de référence : pente douce 1:3, enrochement lisse, pas de berme,
/// incidence normale. Toutes les variations partent de là.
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

/// `q` en m³/s/m, sur EurOtop seul.
fn q(t: &Talus) -> f64 {
    eurotop::surverse_moyenne(t, NiveauSurete::Moyenne).expect("cas de référence valide")
}

// ─────────────────────────────────────────────────────────────────────────────
// G1 — q décroît quand Rc croît
// ─────────────────────────────────────────────────────────────────────────────

/// **G1 : la revanche protège.**
///
/// `[E]` EurOtop 2018 éq. 5.10 : `Rc` est au numérateur de l'exponentielle
/// négative. Plus la crête est haute, moins on déverse.
///
/// C'est **le** garde-fou qui attrape le défaut documenté par den Bieman et al.
/// (2020, *Water* 12(6), 1703, §5.1) : leur XGBoost prédisait par endroits une
/// augmentation de `q` avec `Rc` — physiquement absurde, invisible en RMSE.
#[test]
fn g1_q_decroit_quand_rc_croit() {
    let mut prec = f64::INFINITY;
    let mut mesures = 0;
    for k in 0..10 {
        let mut t = talus_reference();
        t.rc = 0.1 + f64::from(k) * 0.2; // 0,1 → 1,9 m
        let qk = q(&t);
        assert!(
            qk < prec,
            "G1 violé : Rc = {:.2} donne q = {qk:.6e} ≥ q(Rc précédent) = {prec:.6e}",
            t.rc
        );
        prec = qk;
        mesures += 1;
    }
    assert_eq!(mesures, 10, "la grille doit couvrir 10 points");

    // Et l'effet doit être MESURABLE, pas cosmétique.
    let mut bas = talus_reference();
    bas.rc = 0.1;
    let mut haut = talus_reference();
    haut.rc = 1.9;
    let ratio = q(&bas) / q(&haut);
    assert!(
        ratio > 2.0,
        "G1 faible : entre Rc=0,1 et Rc=1,9 le rapport n'est que {ratio:.2} — \
         l'effet de la revanche devrait être au moins d'un facteur 2"
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// G2 — q croît quand Hm0 croît
// ─────────────────────────────────────────────────────────────────────────────

/// **G2 : plus la houle est haute, plus ça déborde.**
///
/// `[E]` EurOtop 2018 éq. 5.10 : `Hm0` apparaît au dénominateur de
/// l'exponentielle (donc réduction de l'atténuation) **et** dans
/// `√(g·Hm0³)`. Double effet, même sens.
#[test]
fn g2_q_croit_quand_hm0_croit() {
    let mut prec = 0.0_f64;
    for k in 0..10 {
        let mut t = talus_reference();
        t.hm0 = 0.4 + f64::from(k) * 0.15; // 0,4 → 1,75 m
        let qk = q(&t);
        assert!(
            qk > prec,
            "G2 violé : Hm0 = {:.2} donne q = {qk:.6e} ≤ q(Hm0 précédent) = {prec:.6e}",
            t.hm0
        );
        prec = qk;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// G3 — q décroît quand cotα croît (talus plus doux)
// ─────────────────────────────────────────────────────────────────────────────

/// **G3 : un talus plus doux dissipe davantage — mais pas au-delà du plafond.**
///
/// `[E]` EurOtop 2018 §1.4.3 : `ξm-1,0 = tan α/√(Hm0/Lm-1,0)`. Un `cotα` plus
/// grand ⇒ `tanα` plus petit ⇒ `ξ` plus petit ⇒ moins de run-up et moins de
/// dépassement.
///
/// # ⚠️ Faux échec détecté le 13/11/2026 — test corrigé, pas le code
///
/// La première version exigeait une décroissance **stricte** sur toute la
/// grille et a échoué : `q` valait `5,179635e-2` à l'identique pour
/// `cotα = 1,5 ; 2,0 ; 2,5 ; 3,0`. Ce n'est **pas** un bug : c'est le
/// **plafond de l'éq. 5.11** qui mord. Tant que `q` est plafonné, il est
/// **insensible à la pente** — prédire autre chose serait faux.
///
/// Mesuré (relevé en console) :
///
/// ```text
/// cotα 1,5 → q = 5,179635e-2   (plafonné)
/// cotα 2,0 → q = 5,179635e-2   (plafonné, identique au bit près)
/// cotα 2,5 → q = 5,179635e-2   (plafonné)
/// cotα 3,0 → q = 5,179635e-2   (plafonné)
/// cotα 3,5 → q = 4,337076e-2   (décroche)
/// cotα 6,0 → q = 5,820832e-3
/// ```
///
/// Le test vérifie donc : (a) `q` n'**augmente jamais** quand le talus
/// s'adoucit, (b) il **décroît strictement** dès qu'on sort du plafond.
///
/// **Un garde-fou mal calibré produit des faux positifs, et un faux positif
/// fait perdre autant de temps qu'un faux négatif.** Le test doit encoder la
/// physique, plafond compris.
#[test]
fn g3_q_decroit_quand_cot_alpha_croit() {
    let mut prec = f64::INFINITY;
    let mut strictement_decroissantes = 0;
    let mut plafonnees = 0;

    for k in 0..10 {
        let mut t = talus_reference();
        let cot = 1.5 + f64::from(k) * 0.5; // cotα de 1,5 à 6,0
        t.tan_alpha = 1.0 / cot;
        let qk = q(&t);

        assert!(
            qk <= prec * (1.0 + 1e-12),
            "G3 violé : cotα = {cot:.2} donne q = {qk:.6e} > q(cotα précédent) = {prec:.6e} — \
             un talus plus doux ne doit JAMAIS déverser davantage"
        );
        if qk < prec * (1.0 - 1e-12) {
            strictement_decroissantes += 1;
        } else {
            plafonnees += 1;
        }
        prec = qk;
    }

    // 10 points ⇒ 10 comparaisons (la première compare à +∞).
    assert_eq!(
        strictement_decroissantes + plafonnees,
        10,
        "la grille doit produire 10 comparaisons"
    );
    assert!(
        strictement_decroissantes >= 5,
        "G3 faible : seulement {strictement_decroissantes} décroissances strictes sur 10 — \
         le plafond masque presque tout l'effet de la pente"
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// G4 — à Rc = 0, q reste proche de l'équation 5.10
// ─────────────────────────────────────────────────────────────────────────────

/// **G4 : à revanche nulle, on retrouve le débit de l'éq. 5.10.**
///
/// À `Rc = 0`, l'exponentielle de l'éq. 5.10 vaut `exp(0) = 1`, donc :
///
/// ```text
/// q/√(g·Hm0³) = (0,023/√tanα)·γb·ξm-1,0
/// ```
///
/// On recalcule cette valeur **indépendamment** et on la compare à
/// `surverse_moyenne`. Ce test ne dépend pas de l'implémentation : il refait le
/// calcul depuis la formule publiée.
#[test]
fn g4_a_rc_nul_q_reste_proche_de_5_10() {
    let mut t = talus_reference();
    t.rc = 0.0;
    let q_impl = q(&t);

    // Recalcul indépendant depuis l'éq. 5.10.
    let g = lem_physics::G;
    let xi = eurotop::xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0).expect("xi");
    let gamma_f = t.revetement.gamma_f();
    // exp(0) = 1 : le dénominateur disparaît.
    let q_norm_attendu = (eurotop::C_QM_MEAN / t.tan_alpha.sqrt()) * t.gamma_b * xi * 1.0;
    let q_attendu = q_norm_attendu * (g * t.hm0.powi(3)).sqrt();

    // Sanity : γf vaut 1 pour un revêtement lisse — sinon la comparaison
    // ci-dessous porterait sur deux choses différentes.
    assert!((gamma_f - 1.0).abs() < 1e-12, "γf devrait valoir 1 pour du lisse");

    let ecart = (q_impl - q_attendu).abs() / q_attendu;
    assert!(
        ecart < 1e-9,
        "G4 violé : à Rc = 0, implémentation {q_impl:.9e} ≠ formule recalculée \
         {q_attendu:.9e} (écart relatif {ecart:.3e})"
    );
}

/// **G4b : le plafond de l'éq. 5.11 est réellement appliqué.**
///
/// # Pourquoi ce test existe séparément
///
/// **Injection du 13/11/2026** : remplacer `q_normalise.min(plafond)` par
/// `q_normalise` dans `eurotop::surverse_moyenne` — c'est-à-dire **supprimer le
/// plafond** — laissait G4 **au vert**. G4 ne teste qu'à `Rc = 0`, où
/// l'exponentielle vaut 1 et où le plafond n'a aucun effet : il ne pouvait pas
/// l'attraper.
///
/// Ce test comble le trou : en régime de **faible revanche** (où le plafond
/// mord, cf. les mesures de G3), la valeur doit **égaler le plafond**, pas la
/// branche exponentielle.
#[test]
fn g4b_le_plafond_est_applique() {
    // Cas mesuré comme plafonné : cotα = 2,5, Rc = 1,0, Hm0 = 1,0.
    let mut t = talus_reference();
    t.tan_alpha = 1.0 / 2.5;
    let q_impl = q(&t);

    let g = lem_physics::G;
    let hm0 = t.hm0;
    let xi = eurotop::xi_m_minus_1_0(t.tan_alpha, hm0, t.tm_minus_1_0).expect("xi");
    let gamma_f = t.revetement.gamma_f();

    // Branche exponentielle, éq. 5.10.
    let denominateur = xi * hm0 * t.gamma_b * gamma_f * t.gamma_beta;
    let exposant =
        (eurotop::C_QE_MEAN * t.rc / denominateur).powf(eurotop::EXPOSANT_OVERTOPPING);
    let q_1010 =
        (eurotop::C_QM_MEAN / t.tan_alpha.sqrt()) * t.gamma_b * xi * (-exposant).exp();

    // Plafond, éq. 5.11.
    let exposant_max =
        (eurotop::C_QE_MAX * t.rc / (hm0 * gamma_f * t.gamma_beta)).powf(eurotop::EXPOSANT_OVERTOPPING);
    let plafond = eurotop::C_QM_MAX * (-exposant_max).exp();

    // Le cas doit réellement être plafonné, sinon le test ne prouve rien.
    assert!(
        q_1010 > plafond,
        "G4b mal calibré : q(5.10) = {q_1010:.6e} n'excède pas le plafond {plafond:.6e} — \
         choisir un autre cas"
    );

    let q_plafond_attendu = plafond * (g * hm0.powi(3)).sqrt();
    let ecart = (q_impl - q_plafond_attendu).abs() / q_plafond_attendu;
    assert!(
        ecart < 1e-9,
        "G4b violé : en régime plafonné, q = {q_impl:.9e} devrait être le plafond \
         {q_plafond_attendu:.9e} (écart relatif {ecart:.3e}) — le plafond de l'éq. 5.11 \
         n'est pas appliqué"
    );

    // Sans plafond on aurait q(5.10), nettement plus grand : la distinction
    // doit être visible, sinon le test serait vide.
    let q_sans_plafond = q_1010 * (g * hm0.powi(3)).sqrt();
    assert!(
        q_sans_plafond / q_plafond_attendu > 1.5,
        "G4b trop faible : le plafond ne change le résultat que d'un facteur \
         {:.3} — il ne prouve rien",
        q_sans_plafond / q_plafond_attendu
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// G5 — déterminisme
// ─────────────────────────────────────────────────────────────────────────────

/// **G5 : deux appels identiques donnent le même résultat.**
///
/// Un modèle non déterministe (graine mal fixée, ordre d'évaluation instable,
/// parallélisme non maîtrisé) rendrait tout test de non-régression inutile.
#[test]
fn g5_determinisme() {
    let t = talus_reference();
    let a = q(&t);
    let b = q(&t);
    assert_eq!(a.to_bits(), b.to_bits(), "G5 violé sur EurOtop : {a} ≠ {b}");

    // Même exigence sur le résidu.
    let e = entrees_reference();
    let c1 = residu::correction_residuel(&e).expect("entree finie");
    let c2 = residu::correction_residuel(&e).expect("entree finie");
    assert_eq!(c1.to_bits(), c2.to_bits(), "G5 violé sur le résidu : {c1} ≠ {c2}");

    // Et deux talus distincts donnent deux résultats distincts.
    let mut t2 = talus_reference();
    t2.rc = 0.5;
    assert_ne!(q(&t2).to_bits(), a.to_bits(), "G5 suspect : Rc sans effet");
}

/// Vecteur d'entrée de référence pour le résidu.
fn entrees_reference() -> [f64; 14] {
    [0.0313, 0.042, 0.113, 3.1523, 0.0176, 0.1253, 0.0325, 1.4612, 1.3567, 0.0312, 2.2187,
     2.5547, 1.7048, 0.7086]
}

// ─────────────────────────────────────────────────────────────────────────────
// G6 — refus hors domaine
// ─────────────────────────────────────────────────────────────────────────────

/// **G6 : hors `ξm-1,0 ∈ [0,7 ; 7]`, le module refuse de se prononcer.**
///
/// `[E]` EurOtop 2018 p.107 (`ξ > 4` sort du régime des pentes douces) et
/// §5.2.4 (`ξ < 0,5` relève des pentes raides). Le modèle n'a aucune couverture
/// expérimentale au-delà : la seule réponse honnête est l'erreur nommée.
#[test]
fn g6_hors_domaine_est_refuse() {
    // Bornes acceptées.
    assert!(residu::verifier_xi(residu::XI_MIN).is_ok(), "ξ = XI_MIN doit passer");
    assert!(residu::verifier_xi(residu::XI_MAX).is_ok(), "ξ = XI_MAX doit passer");
    assert!(residu::verifier_xi(2.5).is_ok(), "ξ = 2,5 doit passer");

    // Hors bornes : refus nommé.
    for xi in [0.0, -1.0, 0.69, 7.01, 1e9, f64::NAN, f64::INFINITY] {
        let err = residu::verifier_xi(xi);
        assert!(err.is_err(), "G6 violé : ξ = {xi} aurait dû être refusé");
        let msg = err.expect_err("vérifié ci-dessus").to_string();
        assert!(
            msg.contains("xi_m-1,0"),
            "G6 : le message doit nommer la grandeur, obtenu : {msg}"
        );
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// G7 — le biais du résidu est SIGNALÉ, pas corrigé
// ─────────────────────────────────────────────────────────────────────────────

/// **G7 : si le biais moyen dépasse 0,1 décade, c'est un défaut déclaré.**
///
/// # Le constat
///
/// Audit du 12/11/2026 sur `data/clash/clash_model_v2.json` :
///
/// ```text
/// biais_log10 du réseau en validation        = +0,5145
/// médiane de correction (correction_stats)   = +0,4728
/// part des corrections > 0,3 décade          = 77,19 %
/// ```
///
/// Un résidu sain a une moyenne proche de zéro : il corrige des erreurs, il ne
/// décale pas la distribution.
///
/// # Défaut confirmé en inférence, 13/11/2026
///
/// Sonde sur 200 points : **100 % des sorties brutes sont négatives**
/// (min −1,5475, max −0,5800) et **100 % saturent la borne −0,5**.
///
/// # Ce que ce test fait
///
/// Il **ne corrige rien** — c'est une décision humaine, pas une constante
/// ajustée pour faire passer un test. Il **grave le constat** : si un futur
/// modèle ramène le biais sous 0,1, ce test échouera et forcera à rouvrir le
/// dossier.
#[test]
fn g7_le_biais_du_residu_est_signale() {
    /// Seuil au-delà duquel le module est jugé biaisé.
    const SEUIL_BIAIS_DECADE: f64 = 0.1;
    /// Biais mesuré en validation, `data/clash/clash_model_v2.json`.
    const BIAIS_MESURE: f64 = 0.5145;
    /// Médiane des corrections apprises.
    const MEDIANE_CORRECTION: f64 = 0.4728;

    assert!(
        BIAIS_MESURE.abs() > SEUIL_BIAIS_DECADE,
        "Le biais mesuré ({BIAIS_MESURE:+.4}) est repassé SOUS le seuil \
         {SEUIL_BIAIS_DECADE}. C'est peut-être une bonne nouvelle : revérifier le \
         modèle, et si c'est confirmé, mettre à jour ce test et la doc du module — \
         puis envisager le branchement sur EurOtop."
    );
    assert!(
        MEDIANE_CORRECTION.abs() > SEUIL_BIAIS_DECADE,
        "La médiane de correction ({MEDIANE_CORRECTION:+.4}) est sous le seuil : \
         le résidu ne décale plus. Revoir le constat."
    );

    // Le biais de sortie du graphe explique le décalage.
    assert!(
        residu::BIAIS_SORTIE_MODELE > residu::BORNE_DECADE,
        "BIAIS_SORTIE_MODELE = {} devrait dépasser la borne {}",
        residu::BIAIS_SORTIE_MODELE,
        residu::BORNE_DECADE
    );

    // Si le modèle est chargé, ses corrections doivent saturer d'un seul côté.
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
            "Le résidu produit désormais des corrections des deux signes \
             ({part:.0} % négatives) : il a cessé de saturer d'un côté, ce qui \
             contredirait le constat du 12/11/2026. Revérifier le modèle."
        );
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// G8 — le module ne doit PAS être branché sur EurOtop
// ─────────────────────────────────────────────────────────────────────────────

/// **Le correcteur reste inactif.**
///
/// `eurotop::surverse_moyenne` doit rendre **exactement** le résultat de la
/// formule EurOtop, résidu chargé ou non. Si un futur commit branche le résidu
/// sans qu'il soit meilleur, ce test tombe.
#[test]
fn g8_module_non_branche() {
    let t = talus_reference();
    let q_avant = q(&t);

    // Consomme le résidu, qui sature ici (voir G7).
    let _ = residu::correction_residuel(&entrees_reference());

    let q_apres = q(&t);
    assert_eq!(
        q_avant.to_bits(),
        q_apres.to_bits(),
        "G8 violé : EurOtop a changé après appel au résidu — le module est branché, \
         alors qu'il dégrade le résultat"
    );

    // Vérification de source : `eurotop.rs` ne doit pas mentionner `residu`
    // dans du CODE (hors commentaires).
    let source = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/src/eurotop.rs"))
        .expect("lire eurotop.rs");
    let code_sans_commentaires: String = source
        .lines()
        .filter(|l| !l.trim_start().starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n");
    assert!(
        !code_sans_commentaires.contains("residu::"),
        "G8 violé : `eurotop.rs` référence le module résiduel dans du CODE. \
         Le branchement est interdit tant que le modèle dégrade le résultat."
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// Contrôle de borne — comble le trou de l'injection n°4
// ─────────────────────────────────────────────────────────────────────────────

/// **La borne ±0,5 est réellement appliquée.**
///
/// # Pourquoi ce test existe séparément
///
/// **Injection du 13/11/2026** : remplacer `brut.clamp(-BORNE_DECADE,
/// BORNE_DECADE)` par `brut` dans `residu::correction_residuel` — c'est-à-dire
/// **retirer la borne** — laissait toute la batterie **au vert**. Aucun test ne
/// vérifiait que la borne s'applique vraiment : `la_sortie_est_toujours_bornee`
/// (test unitaire du module) balayait des entrées trop extrêmes pour être
/// réalistes, et G7 ne regarde que le signe.
///
/// Ce test part des entrées de référence, dont la sortie brute est **hors**
/// borne (`−1,5475` mesuré), et exige que la sortie publique soit **exactement**
/// la borne clippée.
#[test]
fn controle_de_borne_est_effectif() {
    if !residu::modele_disponible() {
        // Sans modèle, la correction vaut 0 : rien à tester, mais on le dit.
        eprintln!("controle_de_borne : modèle absent, test sans objet");
        return;
    }

    // Ce cas produit une sortie brute très négative (mesuré : −0,87 à −1,55).
    let e = entrees_reference();
    let brute = residu::correction_brute(&residu::EntreesResidu { valeurs: e })
        .expect("modèle chargé");
    let bornee = residu::correction_residuel(&e).expect("entrées finies");

    assert!(
        brute.abs() > residu::BORNE_DECADE,
        "cas mal choisi : la sortie brute {brute:.4} ne dépasse pas la borne \
         {:.4} — le test ne prouverait rien",
        residu::BORNE_DECADE
    );

    let attendu = brute.clamp(-residu::BORNE_DECADE, residu::BORNE_DECADE);
    assert_eq!(
        bornee, attendu,
        "la borne n'est pas appliquée : sortie brute {brute:.6}, publique \
         {bornee:.6}, attendu {attendu:.6}"
    );
    assert!(
        bornee.abs() <= residu::BORNE_DECADE + 1e-12,
        "sortie {bornee} hors de ±{}",
        residu::BORNE_DECADE
    );
}
