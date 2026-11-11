//! Le thème visuel — **instrument en salle sombre**, repris de `apps/web/DESIGN.md`.
//!
//! # Pourquoi ce fichier existe
//!
//! `sandbox_ui_mockups/` contient quatre directions visuelles explorées (dont un
//! « Kongsberg bridge »). Elles chargent three.js par CDN — interdit hors ligne —
//! mais leurs **tokens de couleur** sont réutilisables `[C]`.
//!
//! Le monde retenu : **passerelle maritime**. Fond sombre, une seule teinte
//! d'accent, et surtout **une échelle de gris qui distingue une valeur mesurée
//! d'une valeur absente**.

use eframe::egui::{self, Color32, Stroke};

/// Le fond : bleu-gris de salle technique.
///
/// `#11161d`, repris de `proto_4_kongsberg_bridge.html` `[C]`.
pub const FOND: Color32 = Color32::from_rgb(0x11, 0x16, 0x1d);

/// Le fond des modules, un cran plus clair.
pub const MODULE: Color32 = Color32::from_rgb(0x19, 0x22, 0x2c);
/// Le fond des zones creuses (champs, tableaux).
pub const CREUX: Color32 = Color32::from_rgb(0x0e, 0x13, 0x19);

/// La bordure des modules.
pub const BORDURE: Color32 = Color32::from_rgb(0x2b, 0x38, 0x46);
/// La bordure d'un élément actif.
pub const BORDURE_ACTIVE: Color32 = Color32::from_rgb(0x48, 0x65, 0x81);

/// Le texte principal — `#f0f4f8`.
pub const TEXTE: Color32 = Color32::from_rgb(0xf0, 0xf4, 0xf8);
/// Le texte secondaire — `#829ab1`.
pub const TEXTE_SECONDAIRE: Color32 = Color32::from_rgb(0x82, 0x9a, 0xb1);

/// L'accent : **bleu marine**, pas un vert « phosphore ».
///
/// Un vert de terminal donnerait au produit l'air d'un jeu ; le laboratoire est
/// un instrument de mesure. `#2196f3` du prototype, désaturé pour tenir sur fond
/// sombre sans fatiguer.
pub const ACCENT: Color32 = Color32::from_rgb(0x4a, 0x9e, 0xd8);

/// La couleur d'une **valeur non vérifiée**.
///
/// ⚠️ **JAMAIS un accent.** `PRODUCT.md` : une valeur absente ou `[NV]` ne doit
/// jamais paraître plus belle qu'une valeur mesurée. Ce gris est plus terne que
/// [`TEXTE_SECONDAIRE`], exprès.
pub const TEXTE_NON_VERIFIE: Color32 = Color32::from_rgb(0x5a, 0x6b, 0x7c);

/// L'avertissement — un biais connu, un manque. Ambre, pas rouge : ce n'est pas
/// une alarme, c'est une réserve.
pub const AVERTISSEMENT: Color32 = Color32::from_rgb(0xff, 0xb3, 0x00);

/// L'erreur bloquante.
pub const ERREUR: Color32 = Color32::from_rgb(0xf4, 0x43, 0x36);

/// Applique le thème au contexte egui.
pub fn appliquer(ctx: &egui::Context) {
    let mut visuals = egui::Visuals::dark();

    visuals.panel_fill = FOND;
    visuals.window_fill = MODULE;
    visuals.extreme_bg_color = CREUX;
    visuals.faint_bg_color = MODULE;

    visuals.widgets.noninteractive.bg_fill = MODULE;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, BORDURE);
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0, TEXTE);

    visuals.widgets.inactive.bg_fill = CREUX;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, BORDURE);
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0, TEXTE_SECONDAIRE);

    visuals.widgets.hovered.bg_fill = MODULE;
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, BORDURE_ACTIVE);
    visuals.widgets.hovered.fg_stroke = Stroke::new(1.0, TEXTE);

    visuals.widgets.active.bg_fill = MODULE;
    visuals.widgets.active.bg_stroke = Stroke::new(1.5, ACCENT);
    visuals.widgets.active.fg_stroke = Stroke::new(1.0, ACCENT);

    visuals.selection.bg_fill = ACCENT.gamma_multiply(0.35);

    ctx.set_visuals(visuals);

    // ⚠️ API egui 0.37 — VÉRIFIÉE, PAS SUPPOSÉE.
    //
    // `ctx.style()` et `ctx.set_style()` n'existent PLUS. Ils ont été remplacés
    // par `ctx.all_styles_mut(f)` (applique aux deux thèmes clair et sombre d'un
    // coup) et `ctx.set_global_style(s)`. Un tutoriel egui 0.29 aurait donné le
    // code qui ne compile pas.
    //
    // Vérifié dans `~/.cargo/registry/.../egui-0.37.0/src/context.rs`,
    // lignes 2599 à 2674.
    ctx.all_styles_mut(|style| {
        // La hiérarchie de tailles : `docs/PROJET.md` §22 exige que la mesure
        // soit le plus grand élément. La valeur de tête est rendue par
        // `police_mesure()` (40 pt), très au-dessus de `Heading` (20 pt).
        style.text_styles.insert(
            egui::TextStyle::Heading,
            egui::FontId::new(20.0, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Body,
            egui::FontId::new(14.0, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Button,
            egui::FontId::new(14.0, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Small,
            egui::FontId::new(11.0, egui::FontFamily::Proportional),
        );
        style.text_styles.insert(
            egui::TextStyle::Monospace,
            egui::FontId::new(13.0, egui::FontFamily::Monospace),
        );

        style.spacing.item_spacing = egui::vec2(8.0, 6.0);
    });
}

/// Le style de police de la **valeur de tête**.
///
/// C'est le plus grand corps de l'écran, par construction : 40 points, bien
/// au-delà de `Heading`. `docs/PROJET.md` §22 l'exige.
#[must_use]
pub fn police_mesure() -> egui::FontId {
    egui::FontId::new(40.0, egui::FontFamily::Monospace)
}

/// Le style de police d'une valeur secondaire.
#[must_use]
pub fn police_secondaire() -> egui::FontId {
    egui::FontId::new(15.0, egui::FontFamily::Monospace)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// La valeur de tête doit dominer `Heading` — c'est une exigence de design
    /// mesurable, pas un jugement.
    #[test]
    fn la_mesure_domine_le_titre() {
        let mesure = police_mesure().size;
        let heading = 20.0_f32;
        assert!(
            mesure >= heading * 1.8,
            "la valeur de tête ({mesure}) doit être au moins 1,8x un titre ({heading})"
        );
    }

    /// Le gris `[NV]` est **plus terne** que le texte secondaire : la règle
    /// « une valeur absente ne doit pas paraître plus belle ».
    #[test]
    fn le_non_verifie_est_plus_terne_que_le_secondaire() {
        let luminance = |c: Color32| 0.2126 * c.r() as f32 + 0.7152 * c.g() as f32 + 0.0722 * c.b() as f32;
        assert!(
            luminance(TEXTE_NON_VERIFIE) < luminance(TEXTE_SECONDAIRE),
            "[NV] ({}) doit être plus terne que le secondaire ({})",
            luminance(TEXTE_NON_VERIFIE),
            luminance(TEXTE_SECONDAIRE)
        );
    }

    /// L'accent n'est pas vert : un vert de terminal dirait « jeu », pas
    /// « instrument ».
    #[test]
    fn l_accent_n_est_pas_un_vert_de_terminal() {
        assert!(ACCENT.b() > ACCENT.g(), "l'accent doit tirer vers le bleu");
    }

    /// Le fond est plus sombre que les modules.
    #[test]
    fn le_fond_est_plus_sombre_que_les_modules() {
        assert!(FOND.r() < MODULE.r());
        assert!(FOND.g() < MODULE.g());
        assert!(FOND.b() < MODULE.b());
    }
}
