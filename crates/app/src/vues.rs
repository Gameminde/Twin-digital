//! Les vues de l'interface — **banc de réponse**, pas tableau de bord.
//!
//! # Ce que l'audit du 12/11/2026 a corrigé ici
//!
//! Sept défauts bloquants ont été trouvés, tous du **câblage d'affichage** :
//!
//! | # | Défaut | Correction |
//! | --- | --- | --- |
//! | 1 | `rendu::afficher` jamais appelé | appelé dans [`resultat`] |
//! | 2 | **colonne de résultats peinte hors écran** | `Panel::left` + `CentralPanel` |
//! | 3 | pied hors écran | idem |
//! | 4 | `[NV]` illisible (2,93:1) | `#7d8fa0` → 4,83:1 |
//! | 5 | **aucun contrôle cliquable** | [`Choix`] et `egui::Button` |
//! | 6 | `Question` sans contrôle à l'écran | [`Choix`] porte la question |
//! | 7 | aucune sortie fichier | à faire en vague suivante |
//!
//! # La cause du défaut nº2
//!
//! `ui.horizontal_top` + `set_min_width(320)` sur la colonne gauche : la colonne
//! droite prenait sa largeur **intrinsèque** et sortait du cadre. La capture le
//! montrait — 78 % de la surface vide, la réponse décalée à `x ≈ 0-200` quand le
//! cadre commençait à `x ≈ 410`.
//!
//! La correction est structurelle : `egui::Panel::left` réserve une largeur fixe,
//! `CentralPanel` prend **tout le reste**. Plus de largeur implicite.

use crate::rendu;
use crate::theme;
use eframe::egui::{self, RichText, Ui};
use lem_domain::calcul::{calculer_depassement, calculer_stabilite, CalculImpossible, EntreesTalus};
use lem_domain::StructureType;
use lem_physics::eurotop::NiveauSurete;

/// Ce que l'utilisateur a choisi dans l'interface.
///
/// ⚠️ L'état de l'écran est **explicite et typé**. Une version précédente
/// affichait six `ui.label` inertes : rien n'était cliquable, et le type
/// `Question` du domaine n'avait aucun contrôle pour le renseigner.
pub struct Choix {
    /// Le type de structure sélectionné.
    pub type_structure: StructureType,
    /// Les entrées numériques saisies.
    pub entrees: EntreesTalus,
    /// Le niveau de sûreté demandé.
    pub surete: NiveauSurete,
    /// Le résultat du dernier calcul, s'il y en a un.
    pub dernier: Option<ResultatAffiche>,
}

/// Le résultat d'un calcul, gardé pour l'affichage.
pub enum ResultatAffiche {
    /// Un résultat exploitable.
    Ok(Box<lem_domain::Resultat<'static>>, String),
    /// Un calcul refusé, avec la liste des manques.
    Refus(CalculImpossible),
}

impl Default for Choix {
    fn default() -> Self {
        Self {
            type_structure: StructureType::Protection,
            entrees: EntreesTalus::default(),
            surete: NiveauSurete::Moyenne,
            dernier: None,
        }
    }
}

impl Choix {
    /// Lance le calcul pour le type sélectionné.
    ///
    /// ⚠️ Ne produit **jamais** de chiffre inventé : si une entrée manque, le
    /// résultat est [`ResultatAffiche::Refus`] et l'écran liste les manques.
    pub fn calculer(&mut self) {
        let res = match self.type_structure {
            StructureType::Protection | StructureType::Port => {
                calculer_depassement(&self.entrees, self.surete)
            }
            StructureType::Navire => calculer_stabilite(&self.entrees),
            _ => {
                self.dernier = Some(ResultatAffiche::Refus(CalculImpossible {
                    manques: vec![format!(
                        "{:?} n'est pas calculable en v1 — voir la raison dans la liste",
                        self.type_structure
                    )],
                }));
                return;
            }
        };

        self.dernier = Some(match res {
            Ok(r) => {
                let verdict = r.verdict.libelle().to_string();
                ResultatAffiche::Ok(Box::new(r.resultat), verdict)
            }
            Err(e) => ResultatAffiche::Refus(e),
        });
    }
}

/// Le bandeau : le nom du produit et l'état.
pub fn bandeau(ui: &mut Ui) {
    ui.horizontal(|ui| {
        ui.label(RichText::new("LEM").strong().size(20.0).color(theme::ACCENT));
        ui.label(
            RichText::new("Plateforme d'études maritimes")
                .size(14.0)
                .color(theme::TEXTE_SECONDAIRE),
        );
    });
}

/// Le pied : convention de repère et légende de provenance.
///
/// L'audit a montré que ce pied était **hors écran** ; il est maintenant dans un
/// `Panel::bottom`, qui réserve sa hauteur.
pub fn pied(ui: &mut Ui) {
    ui.horizontal(|ui| {
        ui.label(
            RichText::new("z vers le haut depuis le fond · surface libre z = 0")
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

/// La colonne de gauche : les contrôles.
///
/// Bloquant nº5 de l'audit — « rien à poser, les six types sont des `label` ».
/// Les types sont maintenant des boutons qui changent l'état.
pub fn colonne_choix(ui: &mut Ui, choix: &mut Choix) {
    ui.heading("Nouveau cas");
    ui.add_space(6.0);

    ui.label(RichText::new("Type de structure").color(theme::TEXTE_SECONDAIRE));
    ui.add_space(4.0);

    for t in [
        StructureType::Protection,
        StructureType::Port,
        StructureType::Navire,
        StructureType::Sablette,
        StructureType::Barrage,
        StructureType::Dessalement,
    ] {
        let calculable = t.est_calculable();
        let selectionne = choix.type_structure == t;

        // Un type non calculable est **désactivé**, avec sa raison dessous.
        ui.add_enabled_ui(calculable, |ui| {
            let texte = RichText::new(nom_du_type(t)).color(if calculable {
                theme::TEXTE
            } else {
                theme::TEXTE_NON_VERIFIE
            });
            if ui.selectable_label(selectionne, texte).clicked() {
                choix.type_structure = t;
            }
        });

        if let Some(raison) = t.raison_indisponibilite() {
            ui.label(
                RichText::new(format!("   {raison}"))
                    .small()
                    .color(theme::TEXTE_NON_VERIFIE),
            );
        }
    }

    ui.add_space(10.0);
    ui.separator();
    ui.add_space(6.0);

    // Bloquant nº6 : la question du domaine a maintenant des contrôles.
    ui.label(RichText::new("Houle au pied").color(theme::TEXTE_SECONDAIRE));
    champ(ui, "Hm0 (m)", &mut choix.entrees.hm0);
    champ(ui, "Tm-1,0 (s)", &mut choix.entrees.tm_minus_1_0);

    ui.add_space(6.0);
    ui.label(RichText::new("Ouvrage").color(theme::TEXTE_SECONDAIRE));
    champ(ui, "cot α (-)", &mut choix.entrees.cot_alpha);
    champ(ui, "Rc (m)", &mut choix.entrees.rc);
    champ(ui, "Dn50 (m)", &mut choix.entrees.dn50);
    champ(ui, "Δ (-)", &mut choix.entrees.delta);

    ui.add_space(10.0);
    ui.horizontal(|ui| {
        // Le calcul ne se lance pas tout seul : un chiffre affiché sans geste
        // de l'utilisateur serait un chiffre qu'il n'a pas demandé.
        if ui.button("Calculer").clicked() {
            choix.calculer();
        }
    });
}

/// Un champ numérique optionnel : vide = **absent**, jamais 0.
///
/// ⚠️ C'est la règle `R-04` rendue tactile : effacer le champ remet l'entrée à
/// `None`, et le calcul refusera de tourner plutôt que de supposer zéro.
fn champ(ui: &mut Ui, libelle: &str, valeur: &mut Option<f64>) {
    ui.horizontal(|ui| {
        ui.label(RichText::new(libelle).small().color(theme::TEXTE_SECONDAIRE));
        let mut texte = valeur.map(|v| format!("{v}")).unwrap_or_default();
        let reponse = ui.add(
            egui::TextEdit::singleline(&mut texte)
                .desired_width(80.0)
                .hint_text("—"),
        );
        if reponse.changed() {
            *valeur = if texte.trim().is_empty() {
                None
            } else {
                texte.trim().parse::<f64>().ok()
            };
        }
    });
}

/// La colonne de droite : la réponse.
pub fn resultat(ui: &mut Ui, choix: &Choix) {
    ui.heading("Résultat");
    ui.add_space(8.0);

    match &choix.dernier {
        None => {
            // L'absence est affichée avec ses raisons — jamais un 0.
            rendu::absence(
                ui,
                &[
                    "les entrées du cas (champs à gauche)".to_string(),
                    "le geste de lancer le calcul".to_string(),
                ],
            );
        }
        Some(ResultatAffiche::Refus(e)) => {
            rendu::absence(ui, &e.manques);
        }
        Some(ResultatAffiche::Ok(r, verdict)) => {
            // Bloquant nº1 : `rendu::afficher` était défini et **jamais appelé**.
            rendu::afficher(ui, r);
            ui.add_space(10.0);
            ui.label(
                RichText::new(format!("Verdict : {verdict}"))
                    .size(16.0)
                    .color(theme::ACCENT),
            );
        }
    }

    ui.add_space(12.0);
    rendu::cadre(ui, "BIAIS CONNUS DU BASSIN", |ui| {
        for b in lem_domain::BiaisConnu::systematiques() {
            ui.label(
                RichText::new(format!("  · {}", b.description()))
                    .small()
                    .color(theme::AVERTISSEMENT),
            );
        }
    });
}

/// Le nom français d'un type de structure.
#[must_use]
fn nom_du_type(t: StructureType) -> &'static str {
    match t {
        StructureType::Port => "Port — agitation, tenue à quai",
        StructureType::Protection => "Protection côtière — digue, brise-lames, duc-d'albe",
        StructureType::Navire => "Tenue de navire — 6 degrés de liberté",
        StructureType::Sablette => "Sablette, chenal",
        StructureType::Barrage => "Barrage — ouvrage hydraulique, crue et stabilité",
        StructureType::Dessalement => "Station de dessalement — saumure et rejet en mer",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOUS: [StructureType; 6] = [
        StructureType::Port,
        StructureType::Protection,
        StructureType::Navire,
        StructureType::Sablette,
        StructureType::Barrage,
        StructureType::Dessalement,
    ];

    /// Chaque type a un libellé utilisable sur une ligne.
    #[test]
    fn les_six_types_ont_un_libelle_utilisable() {
        for t in TOUS {
            let n = nom_du_type(t);
            assert!(!n.trim().is_empty());
            assert!(n.chars().count() <= 60, "« {n} » est trop long");
        }
    }

    /// Aucun nom de variant anglais ne doit s'afficher.
    #[test]
    fn aucun_nom_anglais_dans_les_libelles() {
        let mots_anglais = ["Vessel", "Beach", "Dam", "Desalination", "Overtopping"];
        for t in TOUS {
            let n = nom_du_type(t);
            for mot in mots_anglais {
                assert!(!n.contains(mot), "« {n} » contient « {mot} » (exigence N-03)");
            }
        }
    }

    /// Les libellés en disent plus que le seul nom du variant.
    #[test]
    fn les_libelles_expliquent_le_sujet() {
        for t in TOUS {
            let n = nom_du_type(t);
            let nom_variant = format!("{t:?}");
            assert!(
                n.chars().count() > nom_variant.chars().count(),
                "« {n} » n'apporte rien de plus que « {nom_variant} »"
            );
        }
    }

    /// **Bloquant nº6** : un type non calculable ne lance jamais de calcul.
    #[test]
    fn un_type_non_calculable_ne_calcule_pas() {
        let mut c = Choix {
            type_structure: StructureType::Barrage,
            ..Choix::default()
        };
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Refus(e)) => {
                assert!(e.manques[0].contains("pas calculable"));
            }
            _ => panic!("un type non calculable doit être refusé"),
        }
    }

    /// Les entrées vides produisent un **refus listant les manques**, jamais un 0.
    #[test]
    fn des_entrees_vides_produisent_un_refus() {
        let mut c = Choix::default();
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Refus(e)) => {
                assert!(!e.manques.is_empty(), "au moins un manque doit être listé");
            }
            _ => panic!("des entrées vides ne peuvent pas produire un résultat"),
        }
    }

    /// Un cas complet produit une réponse présentable.
    #[test]
    fn un_cas_complet_produit_une_reponse() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        c.entrees.rc = Some(3.0);
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Ok(r, _)) => {
                assert!(r.est_presentable(), "la réponse doit être présentable");
                assert!(r.valeur() > 0.0);
            }
            Some(ResultatAffiche::Refus(e)) => panic!("refus inattendu : {e}"),
            None => panic!("aucun résultat produit"),
        }
    }
}
