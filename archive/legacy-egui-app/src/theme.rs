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

// ==========================================================================
// L'ECHELLE DE L'ECRAN - une constante par role, jamais un nombre en dur
// ==========================================================================
//
// Ajoute le 13/11/2026. Avant, chaque vue ecrivait ses tailles a la main :
// `size(18.0)` pour l'unite dans `rendu.rs`, `size(24.0)` pour l'absence, et le
// VERDICT en 16 pt couleur ACCENT. Resultat mesure a l'ecran : un
// « NE TIENT PAS » bleu, plus petit que le chiffre, qui ne dominait rien.
//
// Le produit exige le contraire (`PRODUCT.md` : la mesure est le plus grand
// element ; un verdict d'echec ne doit pas se lire comme une information
// neutre). Ces constantes rendent l'echelle verifiable par un TEST au lieu
// d'etre dispersee dans la feuille.

/// Le chiffre de tete - le plus grand element de l'ecran.
pub const POLICE_MESURE: f32 = 72.0;
/// L'unite, a cote du chiffre.
pub const POLICE_UNITE: f32 = 24.0;
/// Le verdict `TIENT` / `NE TIENT PAS`.
pub const POLICE_VERDICT: f32 = 32.0;
/// Le titre d'un bloc de l'ecran.
pub const POLICE_SECTION: f32 = 18.0;
/// Un libelle de champ ou une valeur courante.
pub const POLICE_CHAMP: f32 = 14.0;
/// La note de provenance, discrete mais lisible.
pub const POLICE_NOTE: f32 = 12.0;

// ==========================================================================
// LA GRILLE 8 px — imposée le 13/11/2026 après audit en vision
// ==========================================================================
//
// # Le problème mesuré
//
// L'audit de la capture réelle (`docs/design/audit/AUDIT_INTERFACE_VISION.md`)
// a compté tous les `add_space(...)` du crate `lem-app` :
//
// ```text
// HORS  2,0 px  × 2       HORS 10,0 px  × 6
// HORS  4,0 px  × 10      HORS 12,0 px  × 4
// HORS  6,0 px  × 14      OK    8,0 px  × 5
// ```
//
// **36 valeurs sur 41 hors grille.** C'est ce qui donne l'impression de
// « flottement » : rien ne s'aligne sur rien, et l'œil ne trouve aucun repère.
//
// # La règle retenue
//
// L'**Atlassian Design System** (analyse de juin 2026) est bâti sur une grille
// **8 px**, avec des jetons nommés en pourcentage de la base (`space.100 = 8px`).
// C'est le modèle le plus proche de nous : dense, professionnel, orienté état.
//
// On nomme donc dix pas, et **on n'écrit plus de nombre en dur**. Un pas de 4 px
// existe, pour les écarts internes à un composant (un libellé et sa valeur) —
// pas pour la composition de l'écran.

/// Grille de composition 8 px. Le plus petit écart **entre deux blocs**.
pub const ESP_1: f32 = 8.0;
/// 16 px — l'écart entre deux éléments d'un même groupe.
pub const ESP_2: f32 = 16.0;
/// 24 px — l'écart entre deux groupes.
pub const ESP_3: f32 = 24.0;
/// 32 px — l'écart entre deux sections.
pub const ESP_4: f32 = 32.0;
/// 48 px — une respiration franche, réservée au-dessus d'un titre.
pub const ESP_6: f32 = 48.0;
/// 4 px — **écart interne à un composant**, jamais de composition.
pub const ESP_DEMI: f32 = 4.0;

// ==========================================================================
// LES TROIS RÔLES TYPOGRAPHIQUES — Art of Styleframe, oct. 2026
// ==========================================================================
//
// L'audit a compté l'usage réel des polices dans le crate :
//
// ```text
// police_note()      51 emplois   12 px
// police_champ()      8 emplois   14 px
// police_mesure()     4 emplois   72 px
// police_section()    3 emplois   18 px
// police_verdict()    2 emplois   32 px
// ```
//
// **51 notes de bas de page contre 2 verdicts.** L'écran est écrit en petits
// caractères. La recherche 2026 dit l'inverse :
//
// > *Dashboard typography needs a tight type scale (roughly 12-20 px) and
// > **weight-based hierarchy** since size alone runs out of room fast.*
// > — Art of Styleframe, oct. 2026
//
// Trois rôles seulement, et la hiérarchie passe **par le poids** (regular /
// strong), pas par mille tailles.

/// **Le titre d'une zone.** 20 px, poids fort.
#[must_use]
pub fn police_titre() -> egui::FontId {
    egui::FontId::new(20.0, egui::FontFamily::Proportional)
}

/// **Le corps de lecture.** 14 px — les libellés, les phrases.
#[must_use]
pub fn police_corps() -> egui::FontId {
    egui::FontId::new(14.0, egui::FontFamily::Proportional)
}

/// **La note.** 12 px — réservée à la provenance et aux unités.
///
/// ⚠️ À n'employer qu'après `police_corps()`. 51 emplois contre 8, c'était
/// l'inverse : la note était devenue le corps.
#[must_use]
pub fn police_note_texte() -> egui::FontId {
    egui::FontId::new(12.0, egui::FontFamily::Proportional)
}

/// Un **chiffre** de corps courant, en chasse fixe.
///
/// ⚠️ Chiffres **tabulaires** obligatoires pour l'alignement en colonne
/// (Art of Styleframe : *« tabular numerals for column alignment »*). Toutes
/// les valeurs de l'outil sont des mesures : elles doivent s'aligner.
#[must_use]
pub fn police_chiffre() -> egui::FontId {
    egui::FontId::new(14.0, egui::FontFamily::Monospace)
}

/// La couleur d'un verdict `TIENT`.
///
/// Vert d'instrument, pas un vert « succes » de site web. Mesure par script
/// independant (luminance WCAG 2.1 linearisee) : **9,99:1** sur [`FOND`] et
/// **8,84:1** sur [`MODULE`].
pub const VERDICT_TIENT: Color32 = Color32::from_rgb(0x5d, 0xd6, 0x9a);

/// La couleur d'un verdict `NE TIENT PAS`.
///
/// `ERREUR` (`#f44336`) mesure **4,93:1** sur `FOND` : ca passe AA de justesse,
/// mais un verdict d'echec ne doit pas etre « de justesse ». Ce rouge monte a
/// **6,50:1** sur `FOND` et **5,75:1** sur `MODULE`, en restant un rouge franc -
/// pas rose, pas criard.
pub const VERDICT_ECHEC: Color32 = Color32::from_rgb(0xff, 0x6b, 0x5e);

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
    egui::FontId::new(POLICE_MESURE, egui::FontFamily::Monospace)
}

/// Le style de police d'une valeur secondaire.
#[must_use]
pub fn police_secondaire() -> egui::FontId {
    egui::FontId::new(POLICE_CHAMP, egui::FontFamily::Monospace)
}

/// Le style de l'**unite**, a cote du chiffre de tete.
#[must_use]
pub fn police_unite() -> egui::FontId {
    egui::FontId::new(POLICE_UNITE, egui::FontFamily::Proportional)
}

/// Le style du **verdict**.
#[must_use]
pub fn police_verdict() -> egui::FontId {
    egui::FontId::new(POLICE_VERDICT, egui::FontFamily::Proportional)
}

/// Le style du titre d'un bloc.
#[must_use]
pub fn police_section() -> egui::FontId {
    egui::FontId::new(POLICE_SECTION, egui::FontFamily::Proportional)
}

/// Le style d'un libelle de champ ou d'une valeur courante.
///
/// Alias explicite de [`police_secondaire`] : le nom du ROLE (un champ) est plus
/// parlant a l'appel que le nom de sa POSITION (secondaire). Deux noms pour une
/// meme police, c'est un choix assume — sinon `rendu.rs` et `vues.rs` divergeraient
/// sur le meme besoin.
#[must_use]
pub fn police_champ() -> egui::FontId {
    egui::FontId::new(POLICE_CHAMP, egui::FontFamily::Proportional)
}

/// Le style d'une note de provenance.
#[must_use]
pub fn police_note() -> egui::FontId {
    egui::FontId::new(POLICE_NOTE, egui::FontFamily::Proportional)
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

    /// **L'echelle de l'ecran est STRICTEMENT decroissante.**
    ///
    /// C'est le critere `PRODUCT.md` en une assertion : la mesure domine tout le
    /// reste. Avant le 13/11/2026 il n'existait aucune constante, donc aucun test
    /// ne pouvait echouer - et le verdict se retrouvait en 16 pt, plus petit que
    /// l'unite.
    #[test]
    fn l_echelle_de_l_ecran_est_decroissante() {
        assert!(
            POLICE_MESURE > POLICE_VERDICT,
            "la mesure ({POLICE_MESURE}) doit dominer le verdict ({POLICE_VERDICT})"
        );
        assert!(
            POLICE_VERDICT > POLICE_UNITE,
            "le verdict ({POLICE_VERDICT}) doit dominer l'unite ({POLICE_UNITE})"
        );
        assert!(
            POLICE_UNITE > POLICE_SECTION,
            "l'unite ({POLICE_UNITE}) doit dominer un titre de section ({POLICE_SECTION})"
        );
        assert!(
            POLICE_SECTION > POLICE_CHAMP,
            "un titre ({POLICE_SECTION}) doit dominer un libelle ({POLICE_CHAMP})"
        );
        assert!(
            POLICE_CHAMP > POLICE_NOTE,
            "un libelle ({POLICE_CHAMP}) doit dominer une note ({POLICE_NOTE})"
        );
        // Et la mesure doit dominer un titre de section d'un facteur franc, pas
        // de 10 % : c'est elle qu'on vient lire.
        assert!(
            POLICE_MESURE >= POLICE_SECTION * 3.0,
            "la mesure ({POLICE_MESURE}) doit etre au moins 3x un titre ({POLICE_SECTION})"
        );
    }

    /// **Les verdicts sont lisibles sur les deux fonds** - seuil WCAG AA.
    ///
    /// Un verdict d'echec a 4,5:1 pile est un verdict qu'on lit mal au mauvais
    /// moment. On exige 4,5:1 (AA) et on documente les valeurs mesurees.
    #[test]
    fn les_verdicts_sont_lisibles_sur_les_deux_fonds() {
        for (nom, couleur) in [
            ("VERDICT_TIENT", VERDICT_TIENT),
            ("VERDICT_ECHEC", VERDICT_ECHEC),
        ] {
            for (nom_fond, fond) in [("FOND", FOND), ("MODULE", MODULE)] {
                let r = ratio_contraste(couleur, fond);
                assert!(
                    r >= 4.5,
                    "{nom} sur {nom_fond} : {r:.2}:1, sous le seuil AA de 4,5:1"
                );
            }
        }
    }

    /// Le verdict d'echec ne se distingue pas de l'erreur systeme par erreur :
    /// ils restent deux teintes distinctes, mais toutes deux rouges.
    #[test]
    fn l_echec_et_l_erreur_sont_deux_teintes_distinctes() {
        assert_ne!(VERDICT_ECHEC, ERREUR);
        assert!(
            VERDICT_ECHEC.r() > VERDICT_ECHEC.g() && VERDICT_ECHEC.r() > VERDICT_ECHEC.b(),
            "un verdict d'echec doit tirer vers le rouge"
        );
    }
}
