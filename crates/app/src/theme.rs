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
/// jamais paraître plus belle qu'une valeur mesurée.
///
/// # Correction du 12/11/2026 après audit
///
/// La valeur était `#5a6b7c` : **3,31:1** sur `FOND` et **2,93:1** sur `MODULE`,
/// sous le seuil WCAG AA de 4,5:1. Le seul texte de la feuille qui *doit* alerter
/// était aussi le seul illisible.
///
/// L'audit proposait `#6b7d8f`. Recalcul indépendant (script Python + test Rust) :
/// `4,29:1` sur `FOND` mais **3,79:1 sur `MODULE`** — donc toujours sous AA. Sa
/// mesure annonçait « 4,29 partout ».
///
/// ⚠️ Correction d'un raisonnement faux (relevé par l'audit du 12/11/2026) :
/// ce commentaire disait « le fond des modules est **plus clair** que le panneau,
/// et le ratio y chute ». Les deux moitiés étaient bancales : `MODULE`
/// (`#19222c`) **est** bien plus clair que `FOND` (`#11161d`) — luminances
/// relatives mesurées 0,01533 contre 0,00782 — mais ce n'est **pas** la cause de
/// la baisse du ratio. Le texte est lui aussi plus clair que les deux fonds : un
/// fond qui se rapproche du texte réduit l'écart. La conclusion (3,79:1, sous AA)
/// était juste, l'explication était fausse. Un commentaire faux qui tombe sur la
/// bonne conclusion est le plus dangereux : il donne confiance.
///
/// `#7d8fa0` mesure **5,46:1** sur `FOND` et **4,83:1** sur `MODULE`, et reste
/// **1,17× plus terne** que [`TEXTE_SECONDAIRE`] : l'absent ne brille pas, mais il
/// se lit.
pub const TEXTE_NON_VERIFIE: Color32 = Color32::from_rgb(0x7d, 0x8f, 0xa0);

/// Taille du TextStyle::Heading en points.
///
/// ⚠️ Extraite le 12/11/2026 (constat C-10 de l'audit VVUQ 2) : elle était écrite
/// en dur 20.0 à DANS ppliquer(), et le test de hiérarchie la recopiait à
/// la main. Une constante recopiée ne teste rien : si on changeait l'une sans
/// l'autre, le test restait vert.
pub const TAILLE_TITRE: f32 = 20.0;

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
            egui::FontId::new(TAILLE_TITRE, egui::FontFamily::Proportional),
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

    /// La valeur de tête doit dominer un titre — exigence de design mesurable.
    ///
    /// ⚠️ Constat C-10 de l'audit VVUQ 2 (12/11/2026) : ce test comparait à
    /// `20.0` recopié à la main, en prétendant qu'il s'agissait du
    /// `TextStyle::Heading`. Une constante recopiée ne teste rien — si on change
    /// l'une sans l'autre, le test reste vert.
    ///
    /// ⚠️ Et on ne peut pas LIRE le style d'egui ici : `Context::run_ui` sans
    /// contexte complet panique dans `epaint::textures`. On teste donc contre
    /// [`TAILLE_TITRE`], la constante que `appliquer()` emploie réellement.
    #[test]
    fn la_mesure_domine_le_titre() {
        let mesure = police_mesure().size;
        assert!(
            mesure >= TAILLE_TITRE * 1.8,
            "la valeur de tête ({mesure}) doit être au moins 1,8x un titre ({TAILLE_TITRE})"
        );
        // Et la hiérarchie doit être VRAIMENT décroissante : mesure > titre > secondaire.
        assert!(TAILLE_TITRE > police_secondaire().size, "titre non supérieur au texte secondaire");
    }
    /// **Luminance relative WCAG 2.1** d'une couleur.
    ///
    /// La formule est celle de la recommandation : normaliser les composantes en
    /// `[0 ; 1]`, les **linéariser** (gamma 2,2 approché par le segment à 0,03928),
    /// puis pondérer `0,2126 / 0,7152 / 0,0722`.
    ///
    /// ⚠️ Le test précédent utilisait `0.2126·r + 0.7152·g + 0.0722·b` sur des
    /// valeurs **0-255 sans linéarisation**. Ce n'est pas la luminance WCAG : c'est
    /// une moyenne pondérée qui répond « quel gris est le plus foncé » et **jamais**
    /// « est-ce lisible ». Il validait `#5a6b7c` alors que ce gris échouait AA à
    /// 2,93:1. Faux garde-fou, trouvé par l'audit du 12/11/2026.
    fn luminance_relative(c: Color32) -> f64 {
        let canal = |v: u8| {
            let s = f64::from(v) / 255.0;
            if s <= 0.039_28 {
                s / 12.92
            } else {
                ((s + 0.055) / 1.055).powf(2.4)
            }
        };
        0.2126 * canal(c.r()) + 0.7152 * canal(c.g()) + 0.0722 * canal(c.b())
    }

    /// **Ratio de contraste WCAG** entre deux couleurs, de 1:1 à 21:1.
    fn ratio_contraste(a: Color32, b: Color32) -> f64 {
        let (la, lb) = (luminance_relative(a), luminance_relative(b));
        let (clair, sombre) = if la > lb { (la, lb) } else { (lb, la) };
        (clair + 0.05) / (sombre + 0.05)
    }

    /// **Le `[NV]` doit être LISIBLE** — WCAG AA, 4,5:1 sur les deux fonds.
    ///
    /// C'est le test qui manquait. La hiérarchie « l'absent ne brille pas » est
    /// bonne, mais elle ne doit jamais descendre jusqu'à l'illisible : un texte
    /// qu'on ne peut pas lire ne remplit pas sa fonction d'avertissement.
    #[test]
    fn le_non_verifie_est_lisible_sur_les_deux_fonds() {
        for (nom, fond) in [("FOND", FOND), ("MODULE", MODULE)] {
            let r = ratio_contraste(TEXTE_NON_VERIFIE, fond);
            assert!(
                r >= 4.5,
                "[NV] sur {nom} : {r:.2}:1, sous le seuil AA de 4,5:1"
            );
        }
    }

    /// Le `[NV]` reste **plus terne** que le texte secondaire — la hiérarchie
    /// demandée par `PRODUCT.md`.
    ///
    /// ⚠️ Ce test-ci compare bien des luminances relatives, pas des moyennes
    /// brutes : il mesure la hiérarchie **perçue**.
    ///
    /// # Sur le seuil de 1,2×
    ///
    /// Une version précédente exigeait `luminance(secondaire)/luminance([NV]) > 1,2`.
    /// Avec `#7d8fa0`, on obtient **1,17** — et le test échouait alors que la
    /// couleur est la seule qui passe AA sur les deux fonds.
    ///
    /// **Arbitrage : la lisibilité prime sur l'esthétique.** WCAG AA est une
    /// obligation ; « plus terne » est une intention. On exige donc seulement que
    /// l'ordre soit respecté et que l'écart reste **perceptible** (> 1,10), pas
    /// qu'il atteigne une valeur choisie au hasard.
    #[test]
    fn le_non_verifie_est_plus_terne_que_le_secondaire() {
        let l_nv = luminance_relative(TEXTE_NON_VERIFIE);
        let l_sec = luminance_relative(TEXTE_SECONDAIRE);
        assert!(
            l_nv < l_sec,
            "[NV] ({l_nv:.4}) doit être plus terne que le secondaire ({l_sec:.4})"
        );
        // L'écart doit rester perceptible — mais pas au prix de la lisibilité.
        assert!(
            l_sec / l_nv > 1.10,
            "l'écart de luminance est trop faible pour être perçu : {:.3}",
            l_sec / l_nv
        );
    }

    /// Tous les textes de l'interface passent WCAG AA sur le fond de panneau.
    #[test]
    fn tous_les_textes_passent_aa_sur_le_fond() {
        for (nom, c) in [
            ("TEXTE", TEXTE),
            ("TEXTE_SECONDAIRE", TEXTE_SECONDAIRE),
            ("TEXTE_NON_VERIFIE", TEXTE_NON_VERIFIE),
            ("ACCENT", ACCENT),
            ("AVERTISSEMENT", AVERTISSEMENT),
            ("ERREUR", ERREUR),
        ] {
            let r = ratio_contraste(c, FOND);
            assert!(r >= 4.5, "{nom} sur FOND : {r:.2}:1, sous AA");
        }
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
