//! Les vues de l'interface — bandeau, corps, pied.
//!
//! Chaque vue obéit à la même règle : **une valeur s'affiche avec sa provenance,
//! sa plage et ses réserves, ou ne s'affiche pas**.

use crate::theme;
use eframe::egui::{RichText, Ui};

/// Le bandeau : le nom du produit, et l'état du calcul.
pub fn bandeau(ui: &mut Ui, titre: &str) {
    ui.horizontal(|ui| {
        ui.label(
            RichText::new("LEM")
                .strong()
                .size(22.0)
                .color(theme::ACCENT),
        );
        ui.label(RichText::new(titre).size(15.0).color(theme::TEXTE));
    });
    ui.add_space(2.0);
    ui.label(
        RichText::new("Plateforme d'études maritimes — outil interne")
            .small()
            .color(theme::TEXTE_SECONDAIRE),
    );
}

/// Le pied : la convention de repère et les rappels de provenance.
pub fn pied(ui: &mut Ui) {
    ui.horizontal(|ui| {
        ui.label(
            RichText::new("Convention : z vers le haut depuis le fond (CACE). Surface libre z = 0.")
                .small()
                .color(theme::TEXTE_SECONDAIRE),
        );
        ui.separator();
        ui.label(
            RichText::new("[V] vérifié · [L] ouvrage · [C] calculé · [NV] non vérifié")
                .small()
                .color(theme::TEXTE_SECONDAIRE),
        );
    });
}

/// Le corps : les deux zones du banc de réponse.
pub fn corps(ui: &mut Ui) {
    ui.horizontal_top(|ui| {
        ui.vertical(|ui| {
            ui.set_min_width(320.0);
            choix_du_cas(ui);
        });

        ui.separator();

        ui.vertical(|ui| {
            resultat(ui);
        });
    });
}

/// La colonne de gauche : ce qu'on choisit.
///
/// Chaque type de structure affiche s'il est **calculable**, et sinon **pourquoi**.
/// C'est l'exigence de `docs/SPEC_DOMAINE.md` §2.1 : une absence nommée vaut mieux
/// qu'une absence muette.
fn choix_du_cas(ui: &mut Ui) {
    ui.heading("Nouveau cas d'étude");
    ui.add_space(6.0);

    ui.label(RichText::new("Type de structure").color(theme::TEXTE_SECONDAIRE));
    ui.add_space(4.0);

    use lem_domain::StructureType;

    // Les six types décidés par le LEM, chacun avec son état.
    let types = [
        StructureType::Protection,
        StructureType::Port,
        StructureType::Navire,
        StructureType::Sablette,
        StructureType::Barrage,
        StructureType::Dessalement,
    ];

    for t in types {
        let calculable = t.est_calculable();
        let libelle = nom_du_type(t);

        ui.horizontal(|ui| {
            if calculable {
                ui.label(RichText::new("●").color(theme::ACCENT));
                ui.label(RichText::new(libelle).color(theme::TEXTE));
            } else {
                // Une absence nommée : gris, jamais accentué.
                ui.label(RichText::new("○").color(theme::TEXTE_NON_VERIFIE));
                ui.label(RichText::new(libelle).color(theme::TEXTE_NON_VERIFIE));
            }
        });

        if let Some(raison) = t.raison_indisponibilite() {
            ui.label(
                RichText::new(format!("    {raison}"))
                    .small()
                    .color(theme::TEXTE_NON_VERIFIE),
            );
        }
    }

    ui.add_space(10.0);
    ui.separator();
    ui.add_space(6.0);

    ui.label(RichText::new("Site").color(theme::TEXTE_SECONDAIRE));
    ui.label(
        RichText::new("Bou-Ismail — 36,646° N · 2,625° E — profondeur inconnue")
            .small()
            .color(theme::TEXTE),
    );
    ui.label(
        RichText::new("    profondeur non renseignée : les calculs qui en dépendent sont écartés")
            .small()
            .color(theme::AVERTISSEMENT),
    );

    ui.add_space(10.0);
    ui.label(RichText::new("Question").color(theme::TEXTE_SECONDAIRE));
    ui.label(
        RichText::new("Cette digue tient-elle sous Hs = 3,18 m ?")
            .small()
            .color(theme::TEXTE),
    );
}

/// La colonne de droite : la réponse, dans l'ordre d'importance.
fn resultat(ui: &mut Ui) {
    ui.heading("Résultat");
    ui.add_space(8.0);

    // ⚠️ AUCUN RÉSULTAT N'EST ENCORE BRANCHÉ.
    //
    // Afficher un chiffre ici serait exactement ce que le projet interdit. On
    // affiche donc l'absence, en nommant ce qui manque pour l'obtenir.
    ui.label(
        RichText::new("Aucun cas n'est encore calculé.")
            .size(15.0)
            .color(theme::TEXTE_SECONDAIRE),
    );
    ui.add_space(8.0);

    ui.label(RichText::new("Ce qui manque pour produire une réponse :").color(theme::TEXTE_SECONDAIRE));
    for manque in [
        "la profondeur au droit du site (bathymétrie)",
        "la densité relative Δ des agrégats — à mesurer, le Rock Manual et Wikipédia divergent (1,65 vs 1,58)",
        "la cotangente de pente et le Dn50 de l'ouvrage",
        "le branchement du calcul : le domaine sait porter un cas, l'écran ne l'appelle pas encore",
    ] {
        ui.label(
            RichText::new(format!("  · {manque}"))
                .small()
                .color(theme::AVERTISSEMENT),
        );
    }

    ui.add_space(14.0);
    ui.separator();
    ui.add_space(8.0);

    // Les trois biais du bassin, affichés AVANT tout futur résultat.
    ui.label(RichText::new("Biais connus du bassin — affichés avec tout résultat").color(theme::TEXTE_SECONDAIRE));
    ui.add_space(4.0);
    for b in lem_domain::BiaisConnu::systematiques() {
        ui.label(
            RichText::new(format!("  · {}", b.description()))
                .small()
                .color(theme::AVERTISSEMENT),
        );
    }
}

/// Le nom français d'un type de structure.
///
/// Le code reste en anglais (`docs/PRODUCT.md`), l'interface est en français.
#[must_use]
fn nom_du_type(t: lem_domain::StructureType) -> &'static str {
    use lem_domain::StructureType as T;
    match t {
        T::Port => "Port — agitation, tenue à quai",
        T::Protection => "Protection côtière — digue, brise-lames, duc-d'albe",
        T::Navire => "Tenue de navire — 6 degrés de liberté",
        T::Sablette => "Sablette, chenal",
        // ⚠️ Le libellé doit dire ce que le LEM y étudie, pas seulement le mot.
        // Une première version portait juste « Barrage », identique au nom du
        // variant : un ingénieur ne pouvait pas savoir s'il s'agissait d'un
        // barrage de rivière ou d'un ouvrage de submersion côtière.
        T::Barrage => "Barrage — ouvrage hydraulique, crue et stabilité",
        T::Dessalement => "Station de dessalement — saumure et rejet en mer",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use lem_domain::StructureType;

    const TOUS: [StructureType; 6] = [
        StructureType::Port,
        StructureType::Protection,
        StructureType::Navire,
        StructureType::Sablette,
        StructureType::Barrage,
        StructureType::Dessalement,
    ];

    /// Chaque type a un libellé **non vide** et qui tient en une ligne d'écran.
    ///
    /// ⚠️ Ne PAS exiger que le libellé diffère de l'identifiant : « Sablette »
    /// est à la fois le nom du variant et le mot français. Une première version
    /// de ce test exigeait `libelle != format!("{t:?}")` et échouait sur ce cas
    /// légitime — le test était faux, pas le code.
    #[test]
    fn les_six_types_ont_un_libelle_utilisable() {
        for t in TOUS {
            let n = nom_du_type(t);
            assert!(!n.trim().is_empty(), "{t:?} n'a pas de libellé");
            assert!(
                n.chars().count() <= 60,
                "« {n} » est trop long pour une ligne de choix"
            );
        }
    }

    /// L'interface est en français : **aucun nom de variant anglais ne doit
    /// apparaître tel quel** dans un libellé.
    ///
    /// « Port », « Protection » et « Sablette » sont des mots français : ils
    /// sont exclus de la liste des mots anglais à bannir. Ce sont `Vessel`,
    /// `Beach`, `Dam`, `Desalination` — les noms anglais des types — qui ne
    /// doivent jamais s'afficher.
    #[test]
    fn aucun_nom_anglais_dans_les_libelles() {
        let mots_anglais = ["Vessel", "Beach", "Dam", "Desalination", "Overtopping", "Structure"];
        for t in TOUS {
            let n = nom_du_type(t);
            for mot in mots_anglais {
                assert!(
                    !n.contains(mot),
                    "« {n} » contient le mot anglais « {mot} » (exigence N-03)"
                );
            }
        }
    }

    /// Les libellés en disent **plus que le seul nom du type**.
    ///
    /// Un ingénieur qui lit « Protection » ne sait pas s'il s'agit d'une digue,
    /// d'un brise-lames ou d'un duc-d'albe. Le critère n'est pas « contient un
    /// tiret cadratin » — première version du test, trop rigide : « Sablette,
    /// chenal » est parfaitement lisible sans tiret. Le vrai critère est
    /// **longueur du libellé strictement supérieure à celle du nom du type**.
    #[test]
    fn les_libelles_expliquent_le_sujet() {
        for t in TOUS {
            let n = nom_du_type(t);
            let nom_du_variant = format!("{t:?}");
            assert!(
                n.chars().count() > nom_du_variant.chars().count(),
                "« {n} » n'apporte rien de plus que le nom du variant « {nom_du_variant} »"
            );
        }
    }
}
