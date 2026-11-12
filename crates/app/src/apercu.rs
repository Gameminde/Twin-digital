//! L'**aperçu de la mer** — une coupe de la surface, calculée par [`crate::mer`].
//!
//! # Ce que ce module n'est pas
//!
//! Ce n'est **pas** la scène 3D. La 3D (`wgpu`) viendra ensuite, avec la
//! structure sur la rive. Ici, on montre **la forme de la houle** pour que
//! l'ingénieur voie ce qu'il vient de demander : `Hm0`, `Tp`, profondeur.
//!
//! # Pourquoi c'est indispensable maintenant
//!
//! `crate::mer::Mer` calcule physiquement une surface `η(x, y, t)` depuis un
//! spectre JONSWAP et une profondeur réels. Si rien ne l'affiche, c'est du code
//! mort — exactement le défaut qu'a trouvé l'audit de la vague 4 avec
//! `rendu::afficher`, défini et jamais appelé.
//!
//! Ce module est le plus petit branchement qui rende `Mer` **utile** : une coupe
//! 2D tracée dans `egui`, sans GPU, sans dépendance.

use crate::mer::Mer;
use crate::theme;
use eframe::egui::{self, RichText, Sense, Stroke, Ui};

/// Trace une coupe de la surface libre.
///
/// `t` est l'instant d'évaluation (s), `largeur` la longueur de la coupe (m).
///
/// # L'échelle verticale est **exagérée**, et c'est dit
///
/// Une houle de 2 m sur 200 m de long est invisible à l'échelle 1:1. On applique
/// un facteur d'exagération **affiché à l'écran** : un dessin qui trahit
/// l'échelle sans le dire est un mensonge.
pub fn coupe(ui: &mut Ui, mer: &Mer, t: f64) {
    let hauteur_dispo = 140.0;
    let (reponse, peintre) =
        ui.allocate_painter(egui::vec2(ui.available_width(), hauteur_dispo), Sense::hover());
    let rect = reponse.rect;
    let largeur_m = 200.0_f64;

    // Fond.
    peintre.rect_filled(rect, 2.0, theme::CREUX);

    // Le niveau moyen `z = 0`.
    let y_zero = rect.center().y;
    peintre.line_segment(
        [egui::pos2(rect.left(), y_zero), egui::pos2(rect.right(), y_zero)],
        Stroke::new(1.0, theme::BORDURE),
    );

    // Trouver l'amplitude réelle pour fixer l'exagération.
    let mut eta_max: f64 = 0.0;
    let n_points = 400usize;
    let mut points: Vec<f64> = Vec::with_capacity(n_points);
    for i in 0..n_points {
        let x = largeur_m * i as f64 / (n_points - 1) as f64;
        let eta = mer.elevation(x, 0.0, t);
        eta_max = eta_max.max(eta.abs());
        points.push(eta);
    }

    // Sans houle, pas de trait : `eta_max` nul signifie mer plate.
    if eta_max <= 1e-9 {
        peintre.text(
            rect.center(),
            egui::Align2::CENTER_CENTER,
            "surface plate",
            egui::FontId::proportional(12.0),
            theme::TEXTE_SECONDAIRE,
        );
        return;
    }

    // Échelle verticale : 90 % de la demi-hauteur disponible pour `eta_max`.
    let demi = f64::from(rect.height()) * 0.45;
    let echelle = demi / eta_max;
    let exageration = if largeur_m > 0.0 {
        // Rapport entre l'échelle verticale (px/m) et l'échelle horizontale.
        (echelle / (f64::from(rect.width()) / largeur_m)).round()
    } else {
        0.0
    };

    // La courbe.
    let pts: Vec<egui::Pos2> = points
        .iter()
        .enumerate()
        .map(|(i, eta)| {
            let x = rect.left() + rect.width() * i as f32 / (n_points - 1) as f32;
            let y = y_zero - (eta * echelle) as f32;
            egui::pos2(x, y)
        })
        .collect();
    peintre.add(egui::Shape::line(pts, Stroke::new(1.5, theme::ACCENT)));

    // L'échelle, dite en clair.
    peintre.text(
        egui::pos2(rect.left() + 6.0, rect.top() + 4.0),
        egui::Align2::LEFT_TOP,
        format!(
            "coupe {largeur_m:.0} m · η max {eta_max:.2} m · exagération verticale ×{exageration:.0}"
        ),
        egui::FontId::proportional(11.0),
        theme::TEXTE_SECONDAIRE,
    );

    // La cambrure cumulée : au-delà de 1, la somme d'ondes se replie.
    let s = mer.cambrure_cumulee();
    if s >= 1.0 {
        peintre.text(
            egui::pos2(rect.left() + 6.0, rect.bottom() - 14.0),
            egui::Align2::LEFT_BOTTOM,
            format!("⚠ Σ k·a = {s:.2} ≥ 1 : la surface se replie, l'aperçu n'est plus physique"),
            egui::FontId::proportional(11.0),
            theme::AVERTISSEMENT,
        );
    }
}

/// Le panneau d'aperçu : la coupe et ses grandeurs.
pub fn panneau(ui: &mut Ui, mer: Option<&Mer>, t: f64) {
    match mer {
        None => {
            ui.label(
                RichText::new(
                    "Renseigner Hm0, Tm-1,0 et la profondeur pour voir la houle.",
                )
                .small()
                .color(theme::TEXTE_SECONDAIRE),
            );
        }
        Some(mer) => {
            coupe(ui, mer, t);
            ui.add_space(4.0);
            ui.label(
                RichText::new(format!(
                    "Hm0 reconstruit {:.2} m · L dominante {:.1} m · c dominante {:.2} m/s · \
                     profondeur {:.0} m · {} composantes",
                    mer.hm0_reconstruit(),
                    mer.longueur_dominante(),
                    mer.celerite_dominante(),
                    mer.profondeur(),
                    mer.composantes().len()
                ))
                .small()
                .color(theme::TEXTE_SECONDAIRE),
            );
        }
    }
}

/// Construit une mer depuis les entrées de l'écran.
///
/// # Erreurs
///
/// `None` si `Hm0`, `Tm-1,0` ou la profondeur manquent — jamais une valeur par
/// défaut.
#[must_use]
pub fn mer_depuis_entrees(
    hm0: Option<f64>,
    tp: Option<f64>,
    profondeur: Option<f64>,
) -> Option<Mer> {
    let (hm0, tp, d) = (hm0?, tp?, profondeur?);
    // `Hm0` et `Tp` → spectre JONSWAP standard (γ = 3,3).
    let spectre = lem_physics::spectre::Spectre::jonswap(hm0, 1.0 / tp, 3.3).ok()?;
    Mer::depuis_spectre(&spectre, d, 24, 0.0).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use lem_physics::spectre::Spectre;

    fn mer() -> Mer {
        let s = Spectre::jonswap(2.0, 0.125, 3.3).unwrap();
        Mer::depuis_spectre(&s, 20.0, 24, 0.0).unwrap()
    }

    /// La mer se construit depuis les entrées d'écran, sans valeur par défaut.
    #[test]
    fn la_mer_se_construit_depuis_les_entrees() {
        assert!(mer_depuis_entrees(Some(2.0), Some(8.0), Some(20.0)).is_some());

        // Un seul champ manquant → pas de mer. Jamais de valeur par défaut.
        assert!(mer_depuis_entrees(None, Some(8.0), Some(20.0)).is_none());
        assert!(mer_depuis_entrees(Some(2.0), None, Some(20.0)).is_none());
        assert!(mer_depuis_entrees(Some(2.0), Some(8.0), None).is_none());
        assert!(mer_depuis_entrees(None, None, None).is_none());
    }

    /// Une profondeur nulle ne produit pas de mer (pas d'infini silencieux).
    #[test]
    fn une_profondeur_nulle_ne_produit_rien() {
        assert!(mer_depuis_entrees(Some(2.0), Some(8.0), Some(0.0)).is_none());
    }

    /// La coupe change quand l'instant change : la mer n'est pas figée.
    #[test]
    fn la_coupe_change_avec_l_instant() {
        let m = mer();
        let a = m.elevation(50.0, 0.0, 0.0);
        let b = m.elevation(50.0, 0.0, 1.0);
        assert!((a - b).abs() > 1e-6, "η ne bouge pas entre t=0 et t=1 : {a} = {b}");
    }
}
