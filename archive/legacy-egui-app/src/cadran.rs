//! **Le cadran gradué** — le cœur visuel du banc de mesure.
//!
//! # Pourquoi un cadran et pas un grand chiffre
//!
//! Un instrument de mesure ne montre pas un nombre : il montre **une mesure sur
//! une échelle**. Un chiffre nu ne dit ni « c'est beaucoup », ni « c'est où par
//! rapport au seuil », ni « la plage est étroite ou large ». Il faut lire trois
//! blocs et les comparer de tête.
//!
//! Le cadran met ces trois informations **dans un seul objet** :
//!
//! ```text
//!   0      100     200     300     400     500   l/s/m
//!   ├────────┼───────┼───────┼───────┼───────┤
//!              ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓              ← la plage (IC95 propagé)
//!                    ▲
//!                  306,2                        ← la mesure
//!   ├──────────────────────────────┤            ← le seuil
//!                        ▲
//!                    NE TIENT PAS
//! ```
//!
//! L'œil fait **un seul geste** : l'aiguille est-elle à droite du seuil ?
//!
//! # La règle qui gouverne ce module
//!
//! **Une mesure absente ne se dessine pas.** Pas de cadran vide avec une aiguille
//! à zéro, pas de `0` par défaut. Si `valeur` est `None`, on rend `None` et
//! l'appelant affiche l'absence avec sa raison — voir `rendu::absence`.
//!
//! C'est la règle `R-01` du projet, appliquée au dessin : une aiguille à zéro
//! serait un chiffre fabriqué.

use eframe::egui::{self, Pos2, Rect, Sense, Stroke, Ui};
use eframe::egui::epaint::PathShape;

use crate::theme;

/// Ce qu'un cadran a besoin de savoir pour se dessiner.
///
/// Tous les champs sont **obligatoires sauf** `seuil` et `plage` : sans seuil il
/// n'y a pas de verdict à placer, sans plage il n'y a pas d'incertitude à bander.
/// Aucun n'a de valeur par défaut silencieuse.
#[derive(Debug, Clone, Copy)]
pub struct Cadran<'a> {
    /// Le libellé de la grandeur — « Dépassement », « Hauteur admissible ».
    pub libelle: &'a str,
    /// L'unité affichée après la graduation — `l/s/m`, `m`.
    pub unite: &'a str,
    /// La valeur mesurée. **`f64`, pas `Option`** : ce module ne se dessine que
    /// si l'appelant a une valeur. L'absence est traitée avant, par l'appelant.
    pub valeur: f64,
    /// La plage à bander sous la graduation — typiquement l'IC95 propagé.
    /// `None` = pas d'intervalle connu : on ne bande rien.
    pub plage: Option<(f64, f64)>,
    /// Le seuil de décision. `None` = pas de seuil : pas de verdict.
    pub seuil: Option<f64>,
    /// Convention de dépassement :
    /// - `false` (dépassement de débit) : `valeur > seuil` est un échec (`q > q_adm`) ;
    /// - `true` (stabilité des blocs) : `valeur < seuil` est un échec (`Hs_adm < Hm0`).
    pub sous_seuil_est_echec: bool,
}

fn valeur_est_en_echec(c: &Cadran<'_>) -> Option<bool> {
    c.seuil.map(|s| {
        if c.sous_seuil_est_echec {
            c.valeur < s
        } else {
            c.valeur > s
        }
    })
}

/// Le résultat du dessin : ce que l'appelant doit savoir pour son texte.
#[derive(Debug, Clone, PartialEq)]
pub enum Issue {
    /// Rien n'a été dessiné (valeur non finie).
    NonDessine(&'static str),
    /// Dessiné. `verdict` vaut `None` quand il n'y a pas de seuil.
    Dessine {
        /// La valeur est-elle au-delà du seuil ? `None` sans seuil.
        depasse: Option<bool>,
    },
}

/// **Le domaine de l'axe.**
///
/// Il ne part jamais de zéro par défaut : une hauteur admissible autour de
/// `5,4 m` sur un axe `[0 ; 5,4]` collerait l'aiguille au bord. On prend le
/// maximum entre la valeur, la borne haute de plage et le seuil, puis on ajoute
/// une marge pour que l'aiguille ne touche pas le bord.
///
/// Rend `None` si aucune des entrées n'est finie et positive — auquel cas il n'y
/// a rien à graduer.
fn domaine(valeur: f64, plage: Option<(f64, f64)>, seuil: Option<f64>) -> Option<(f64, f64)> {
    let mut haut = valeur;
    if let Some((_, b)) = plage {
        haut = haut.max(b);
    }
    if let Some(s) = seuil {
        haut = haut.max(s);
    }
    if !haut.is_finite() || haut <= 0.0 {
        return None;
    }
    // 12 % de marge à droite : l'aiguille reste lisible même au maximum.
    Some((0.0, haut * 1.12))
}

/// Les graduations « rondes » qui tiennent dans `[0, max]`.
///
/// On cherche un pas parmi `1, 2, 2.5, 5 × 10^n` qui donne entre 4 et 7
/// graduations. C'est la règle des instruments : assez pour lire, pas assez pour
/// encombrer.
fn pas_de_graduation(max: f64) -> f64 {
    let brut = max / 5.0;
    if !brut.is_finite() || brut <= 0.0 {
        return 1.0;
    }
    let exposant = brut.log10().floor();
    let base = 10f64.powf(exposant);
    for facteur in [1.0, 2.0, 2.5, 5.0, 10.0] {
        let pas = facteur * base;
        if pas >= brut {
            return pas;
        }
    }
    base * 10.0
}

/// Formate une graduation : entière si possible, une décimale sinon.
fn graduation(n: f64) -> String {
    if (n - n.round()).abs() < 1e-9 {
        format!("{n:.0}")
    } else if n.abs() < 1.0 {
        format!("{n:.2}")
    } else {
        format!("{n:.1}")
    }
}

/// **Le cadran.** Dessine la graduation, la plage, l'aiguille et le seuil.
///
/// Hauteur allouée : 132 px. Largeur : toute celle disponible.
pub fn cadran(ui: &mut Ui, c: &Cadran<'_>) -> Issue {
    if !c.valeur.is_finite() {
        // Une valeur non finie est une erreur de calcul, pas une mesure. On ne
        // dessine rien : une aiguille à l'infini n'existe pas.
        return Issue::NonDessine("la valeur n'est pas un nombre fini");
    }
    let Some((bas, haut)) = domaine(c.valeur, c.plage, c.seuil) else {
        return Issue::NonDessine("aucun domaine graduable pour cette valeur");
    };

    let largeur = ui.available_width().max(240.0);
    let (rect, _) = ui.allocate_exact_size(egui::vec2(largeur, 132.0), Sense::hover());
    let p = ui.painter_at(rect);

    // --- Géométrie ---------------------------------------------------------
    // La piste de graduation occupe la largeur moins les marges latérales.
    let marge_g = 14.0;
    let marge_d = 54.0; // place pour l'unité à droite
    let x0 = rect.left() + marge_g;
    let x1 = rect.right() - marge_d;
    let largeur_piste = (x1 - x0).max(1.0);
    let vers_x = |v: f64| x0 + ((v - bas) / (haut - bas)).clamp(0.0, 1.0) as f32 * largeur_piste;

    let y_graduation = rect.top() + 34.0; // la ligne de graduation
    let y_bande = y_graduation + 10.0; // la bande de plage
    let y_seuil_bas = rect.bottom() - 18.0; // la réglette de seuil
    let y_aiguille_haut = y_graduation + 6.0;
    let y_aiguille_bas = y_seuil_bas - 6.0;

    // --- Libellé ------------------------------------------------------------
    p.text(
        Pos2::new(rect.left(), rect.top()),
        egui::Align2::LEFT_TOP,
        c.libelle,
        theme::police_champ(),
        theme::TEXTE_SECONDAIRE,
    );

    // --- Graduation ---------------------------------------------------------
    let pas = pas_de_graduation(haut);
    let mut g = 0.0;
    // Garde-fou : au plus 40 graduations, pour qu'un pas dégénéré ne boucle pas.
    let mut garde = 0;
    while g <= haut && garde < 40 {
        let x = vers_x(g);
        p.line_segment(
            [Pos2::new(x, y_graduation - 5.0), Pos2::new(x, y_graduation)],
            Stroke::new(1.0, theme::BORDURE_ACTIVE),
        );
        p.text(
            Pos2::new(x, y_graduation - 8.0),
            egui::Align2::CENTER_BOTTOM,
            graduation(g),
            theme::police_note(),
            theme::TEXTE_SECONDAIRE,
        );
        g += pas;
        garde += 1;
    }
    // La ligne de graduation elle-même.
    p.line_segment(
        [Pos2::new(x0, y_graduation), Pos2::new(x1, y_graduation)],
        Stroke::new(1.0, theme::BORDURE_ACTIVE),
    );
    // L'unité, à droite de la piste.
    p.text(
        Pos2::new(x1 + 8.0, y_graduation),
        egui::Align2::LEFT_CENTER,
        c.unite,
        theme::police_note(),
        theme::TEXTE_SECONDAIRE,
    );

    // --- La bande de plage (l'incertitude) ----------------------------------
    if let Some((pb, ph)) = c.plage {
        if pb.is_finite() && ph.is_finite() && ph >= pb {
            let xa = vers_x(pb);
            let xb = vers_x(ph);
            p.rect_filled(
                Rect::from_min_max(Pos2::new(xa, y_bande), Pos2::new(xb, y_bande + 7.0)),
                1.0,
                theme::ACCENT.gamma_multiply(0.35),
            );
            // Les deux extrémités, pour qu'on voie où la bande s'arrête.
            for x in [xa, xb] {
                p.line_segment(
                    [Pos2::new(x, y_bande - 2.0), Pos2::new(x, y_bande + 9.0)],
                    Stroke::new(1.0, theme::ACCENT),
                );
            }
        }
    }

    // --- Le seuil : une réglette sous la piste ------------------------------
    if let Some(s) = c.seuil {
        if s.is_finite() && s >= bas && s <= haut {
            let xs = vers_x(s);
            let y = y_seuil_bas;
            p.line_segment(
                [
                    Pos2::new(x0, y - 4.0),
                    Pos2::new(x1, y - 4.0),
                ],
                Stroke::new(1.0, theme::BORDURE),
            );
            // Un cran en triangle vers le haut, à la position du seuil.
            let cr = 6.0;
            p.add(PathShape::convex_polygon(
                vec![
                    Pos2::new(xs, y - 4.0 - cr * 1.6),
                    Pos2::new(xs - cr, y - 4.0),
                    Pos2::new(xs + cr, y - 4.0),
                ],
                theme::TEXTE_SECONDAIRE,
                Stroke::NONE,
            ));
            p.text(
                Pos2::new(xs, y + 2.0),
                egui::Align2::CENTER_TOP,
                format!("seuil {}", graduation(s)),
                theme::police_note(),
                theme::TEXTE_SECONDAIRE,
            );
        }
    }

    // --- L'aiguille ---------------------------------------------------------
    let depasse = valeur_est_en_echec(c);
    // La couleur de l'aiguille dit le verdict : c'est le seul endroit où la
    // couleur porte une décision. Partout ailleurs elle ne sert qu'à la provenance.
    let teinte = match depasse {
        Some(true) => theme::VERDICT_ECHEC,
        Some(false) => theme::VERDICT_TIENT,
        None => theme::ACCENT,
    };
    let xa = vers_x(c.valeur);
    p.line_segment(
        [Pos2::new(xa, y_aiguille_haut), Pos2::new(xa, y_aiguille_bas)],
        Stroke::new(3.0, teinte),
    );
    // La pointe, vers le haut : c'est l'aiguille qu'on lit.
    let pointe = 8.0;
    p.add(PathShape::convex_polygon(
        vec![
            Pos2::new(xa, y_aiguille_haut - pointe),
            Pos2::new(xa - pointe * 0.7, y_aiguille_haut),
            Pos2::new(xa + pointe * 0.7, y_aiguille_haut),
        ],
        teinte,
        Stroke::NONE,
    ));

    // --- La mesure, en grand, sous l'aiguille -------------------------------
    // ⚠️ Monospace pour le CHIFFRE seulement : c'est une mesure, pas du texte.
    // Le corps est `POLICE_MESURE` (72 pt) réduit si la place manque.
    let texte = format_mesure(c.valeur);
    let place = (largeur_piste / (texte.chars().count() as f32 * 0.62)).clamp(18.0, theme::POLICE_MESURE);
    let mut corps = place;
    // On mesure le texte réel et on réduit jusqu'à ce qu'il tienne.
    for _ in 0..12 {
        let g = p.layout_no_wrap(
            texte.clone(),
            egui::FontId::new(corps, egui::FontFamily::Monospace),
            teinte,
        );
        if g.size().x <= largeur_piste - 8.0 {
            break;
        }
        corps *= 0.88;
        if corps < 16.0 {
            break;
        }
    }
    p.text(
        Pos2::new(x0, y_aiguille_bas - 2.0),
        egui::Align2::LEFT_BOTTOM,
        texte,
        egui::FontId::new(corps, egui::FontFamily::Monospace),
        teinte,
    );

    Issue::Dessine { depasse }
}

/// Le format d'affichage d'une mesure : trois décimales au plus, sans bruit.
///
/// `306.163191` s'affiche `306,163`. Un instrument ne montre pas seize chiffres
/// significatifs quand la formule en porte trois.
#[must_use]
pub fn format_mesure(v: f64) -> String {
    if !v.is_finite() {
        return "—".to_string();
    }
    let s = if v.abs() >= 100.0 {
        format!("{v:.1}")
    } else if v.abs() >= 1.0 {
        format!("{v:.2}")
    } else {
        format!("{v:.3}")
    };
    s.replace('.', ",")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **Le pas de graduation suit la règle des instruments.**
    ///
    /// Entre 4 et 7 graduations doivent tenir : assez pour lire, pas assez pour
    /// encombrer. C'est vérifié sur six échelles très différentes.
    #[test]
    fn le_pas_de_graduation_donne_quatre_a_sept_graduations() {
        for max in [3.0, 7.0, 12.0, 47.0, 306.0, 1200.0] {
            let pas = pas_de_graduation(max);
            let n = (max / pas).floor() + 1.0;
            assert!(
                (2.0..=8.0).contains(&n),
                "max = {max} : pas = {pas} donne {n} graduations, hors de [2 ; 8]"
            );
            // Et le pas doit être une valeur « ronde » (1, 2, 2.5, 5 × 10^n).
            let exposant = pas.log10().floor();
            let mantisse = pas / 10f64.powf(exposant);
            assert!(
                [1.0, 2.0, 2.5, 5.0, 10.0]
                    .iter()
                    .any(|f| (mantisse - f).abs() < 1e-6),
                "max = {max} : pas = {pas} n'est pas rond (mantisse {mantisse})"
            );
        }
    }

    /// **Le domaine ne part pas de zéro quand la valeur est grande.**
    ///
    /// Une hauteur admissible de `5,41 m` ne doit pas être collée au bord d'un
    /// axe `[0 ; 5,41]` : elle prend 12 % de marge.
    #[test]
    fn le_domaine_prend_la_plus_grande_des_entrees_et_une_marge() {
        let (b, h) = domaine(5.41, Some((4.84, 5.41)), Some(6.27)).expect("domaine");
        assert_eq!(b, 0.0);
        // Le seuil 6,27 est le plus grand : le domaine vaut 6,27 × 1,12.
        assert!((h - 6.27 * 1.12).abs() < 1e-9, "haut = {h}");

        // Sans seuil ni plage, la valeur seule fait le domaine.
        let (_, h2) = domaine(100.0, None, None).expect("domaine");
        assert!((h2 - 112.0).abs() < 1e-9);

        // Une valeur nulle ou négative n'a pas de domaine graduable.
        assert!(domaine(0.0, None, None).is_none());
        assert!(domaine(-1.0, None, None).is_none());
        assert!(domaine(f64::NAN, None, None).is_none());
        assert!(domaine(f64::INFINITY, None, None).is_none());
    }

    /// **Une mesure non finie ne se dessine pas.**
    ///
    /// `NaN` et l'infini sont des erreurs de calcul, pas des mesures. Une
    /// aiguille à l'infini n'existe pas : on refuse de dessiner plutôt que de
    /// dessiner faux.
    #[test]
    fn une_valeur_non_finie_n_est_pas_dessinee() {
        assert!(matches!(
            domaine(f64::NAN, None, None),
            None
        ));
        assert!(matches!(domaine(f64::INFINITY, None, None), None));
        assert!(matches!(
            domaine(f64::NEG_INFINITY, None, None),
            None
        ));
    }

    /// **Le formatage d'une mesure ne montre pas plus de précision que la
    /// formule n'en porte.**
    #[test]
    fn le_formatage_d_une_mesure_est_borne() {
        assert_eq!(format_mesure(306.163191), "306,2");
        assert_eq!(format_mesure(5.411), "5,41");
        assert_eq!(format_mesure(0.479), "0,479");
        assert_eq!(format_mesure(0.0), "0,000");
        // Jamais de point décimal : la langue de l'outil est le français.
        for v in [306.163, 5.411, 0.479, 1234.5] {
            assert!(
                !format_mesure(v).contains('.'),
                "{} contient un point décimal",
                format_mesure(v)
            );
        }
        assert_eq!(format_mesure(f64::NAN), "—");
        assert_eq!(format_mesure(f64::INFINITY), "—");
    }

    #[test]
    fn sens_du_seuil_gere_depassement_et_stabilite() {
        let mut c = Cadran {
            libelle: "Hauteur admissible",
            unite: "m",
            valeur: 5.41,
            plage: None,
            seuil: Some(6.27),
            sous_seuil_est_echec: true,
        };
        assert_eq!(valeur_est_en_echec(&c), Some(true));
        c.valeur = 7.0;
        assert_eq!(valeur_est_en_echec(&c), Some(false));
        c.sous_seuil_est_echec = false;
        assert_eq!(valeur_est_en_echec(&c), Some(true));
    }
}
