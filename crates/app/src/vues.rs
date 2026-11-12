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
    /// Angle d'incidence de la houle, en **radians** (`None` = attaque normale).
    ///
    /// ⚠️ Ajouté le 12/11/2026 : l'écran n'exposait aucun contrôle d'incidence,
    /// donc `γβ` restait figé à 1 et le run-up était surestimé dès que la houle
    /// arrivait de biais.
    pub incidence_deg: Option<f64>,
    /// Le résultat du dernier calcul, s'il y en a un.
    pub dernier: Option<ResultatAffiche>,
}

/// Le résultat d'un calcul, gardé pour l'affichage.
pub enum ResultatAffiche {
    /// Un résultat exploitable, avec le verdict et les **avertissements de
    /// domaine** (p. ex. `ξm` hors plage, régime critique de Reynolds).
    Ok {
        /// Le résultat à rendre.
        resultat: Box<lem_domain::Resultat<'static>>,
        /// Le verdict par rapport au seuil.
        verdict: String,
        /// Les avertissements à afficher **sous** le chiffre.
        avertissements: Vec<String>,
    },
    /// Un calcul refusé, avec la liste des manques.
    Refus(CalculImpossible),
}

impl Default for Choix {
    fn default() -> Self {
        Self {
            type_structure: StructureType::Protection,
            entrees: EntreesTalus::default(),
            surete: NiveauSurete::Moyenne,
            incidence_deg: None,
            dernier: None,
        }
    }
}

impl Choix {
    /// Lance le calcul pour le type sélectionné.
    ///
    /// ⚠️ Ne produit **jamais** de chiffre inventé : si une entrée manque, le
    /// résultat est [`ResultatAffiche::Refus`] et l'écran liste les manques.
    ///
    /// # Quel calculateur pour quel type ?
    ///
    /// | Type | Calculateur | Pourquoi |
    /// | --- | --- | --- |
    /// | `Protection` | `calculer_depassement` | une digue : `q` d'abord |
    /// | `Port` | `calculer_depassement` | même physique de talus |
    /// | `Navire` | `calculer_stabilite` | un duc-d'albe : tenue des blocs |
    ///
    /// ⚠️ Ce choix est **provisoire** : `Port` devrait un jour interroger
    /// l'agitation dans le bassin, et `Navire` les 6 degrés de liberté
    /// (`docs/SPEC_DOMAINE.md` §2.1). Aucun des deux n'existe en v1.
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
                let avertissements = self.avertissements_de_domaine();
                ResultatAffiche::Ok {
                    resultat: Box::new(r.resultat),
                    verdict,
                    avertissements,
                }
            }
            Err(e) => ResultatAffiche::Refus(e),
        });
    }

    /// Les avertissements de **domaine de validité** à afficher avec le résultat.
    ///
    /// # Pourquoi c'est séparé du calcul
    ///
    /// Le calculateur refuse ou accepte ; il ne **nuance** pas. Or un résultat
    /// peut être calculable et néanmoins hors de la zone où la formule a été
    /// ajustée — c'est exactement ce qui s'est produit avec Van der Meer et
    /// `ξm = 0,130`. Ces nuances doivent apparaître **sous** le chiffre, pas
    /// disparaître.
    #[must_use]
    fn avertissements_de_domaine(&self) -> Vec<String> {
        let mut av = Vec::new();

        // `ξm-1,0` sous le seuil des pentes raides : EurOtop renvoie au §5.2.4.
        if let (Some(hm0), Some(tm), Some(cot)) =
            (self.entrees.hm0, self.entrees.tm_minus_1_0, self.entrees.cot_alpha)
        {
            if let Ok(xi) = lem_physics::eurotop::xi_m_minus_1_0(1.0 / cot, hm0, tm) {
                if let Some(msg) = lem_physics::eurotop::diagnostiquer_domaine(xi)
                    .avertissement()
                {
                    av.push(msg.to_string());
                }
            }
        }

        // Incidence oblique : dire quel `γβ` a été appliqué, ou qu'il vaut 1.
        match self.incidence_deg {
            None => av.push(
                "incidence normale supposée (γβ = 1,0). Si la houle arrive de biais, \
                 renseigner β : à 45°, γβ = 0,72 et le run-up est 28 % plus faible."
                    .to_string(),
            ),
            Some(b) => {
                let gamma = lem_physics::eurotop::gamma_beta(b.to_degrees());
                if gamma < 0.999 {
                    av.push(format!(
                        "incidence {:.1}° appliquée : γβ = {gamma:.3}",
                        b.to_degrees()
                    ));
                }
            }
        }

        av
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
    // ⚠️ `Tm-1,0`, PAS `Tp`. Le rapport vaut 1,1071 à γ = 3,3 : confondre les
    // deux change ξ de 10,7 %, donc le run-up et le dépassement.
    ui.label(
        RichText::new("    période d'énergie, pas Tp")
            .small()
            .color(theme::TEXTE_SECONDAIRE),
    );

    ui.add_space(6.0);
    ui.label(RichText::new("Ouvrage").color(theme::TEXTE_SECONDAIRE));
    champ(ui, "cot α (-)", &mut choix.entrees.cot_alpha);
    champ(ui, "Rc (m)", &mut choix.entrees.rc);

    // ⚠️ L'angle d'incidence n'était PAS exposé : `γβ` restait figé à 1.
    // L'audit des formules du 12/11/2026 a montré que `γβ` manquait aux équations
    // 5.1 et 5.2 — à 45°, le run-up était surestimé de 38,7 %.
    champ_degres(ui, "incidence β (°)", &mut choix.incidence_deg);

    ui.add_space(6.0);
    ui.label(RichText::new("Matériau et essai").color(theme::TEXTE_SECONDAIRE));
    champ(ui, "Dn50 (m)", &mut choix.entrees.dn50);
    champ(ui, "Δ (-)", &mut choix.entrees.delta);
    // ⚠️ `N`, `Sd` et `P` n'étaient PAS exposés : le calcul de stabilité était
    // donc toujours refusé, faute de pouvoir les renseigner.
    champ(ui, "N vagues", &mut choix.entrees.n_vagues);
    champ(ui, "Sd (-)", &mut choix.entrees.sd);
    champ(ui, "P (-)", &mut choix.entrees.permeabilite);

    ui.add_space(10.0);
    ui.horizontal(|ui| {
        // Le calcul ne se lance pas tout seul : un chiffre affiché sans geste
        // de l'utilisateur serait un chiffre qu'il n'a pas demandé.
        if ui.button("Calculer").clicked() {
            choix.calculer();
        }
    });
}

/// Un champ d'angle en **degrés**, stocké en radians.
///
/// L'utilisateur saisit des degrés ; la physique travaille en radians. La
/// conversion est faite **ici**, à un seul endroit.
fn champ_degres(ui: &mut Ui, libelle: &str, valeur: &mut Option<f64>) {
    let mut en_degres = valeur.map(f64::to_degrees);
    let avant = en_degres;
    champ(ui, libelle, &mut en_degres);
    if en_degres != avant {
        *valeur = en_degres.map(f64::to_radians);
    }
    if let Some(d) = en_degres {
        if d.abs() > 90.0 {
            ui.label(
                RichText::new("    une incidence est comprise entre −90° et +90°")
                    .small()
                    .color(theme::AVERTISSEMENT),
            );
        }
    }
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
        Some(ResultatAffiche::Ok {
            resultat,
            verdict,
            avertissements,
        }) => {
            // Bloquant nº1 : `rendu::afficher` était défini et **jamais appelé**.
            rendu::afficher(ui, resultat);
            ui.add_space(10.0);
            ui.label(
                RichText::new(format!("Verdict : {verdict}"))
                    .size(16.0)
                    .color(theme::ACCENT),
            );

            // Les avertissements de domaine SOUS le chiffre — jamais dans un
            // panneau replié (`PRODUCT.md` : un biais caché est un mensonge).
            if !avertissements.is_empty() {
                ui.add_space(8.0);
                for a in avertissements {
                    ui.label(
                        RichText::new(format!("⚠ {a}"))
                            .small()
                            .color(theme::AVERTISSEMENT),
                    );
                }
            }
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

    /// Un cas complet de **dépassement** produit une réponse présentable.
    #[test]
    fn un_cas_complet_produit_une_reponse() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        c.entrees.rc = Some(3.0);
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Ok {
                resultat,
                verdict,
                avertissements,
            }) => {
                assert!(
                    resultat.est_presentable(),
                    "la réponse doit être présentable"
                );
                assert!(resultat.valeur() > 0.0);
                assert!(!verdict.is_empty(), "un verdict doit être fourni");
                // Sans incidence renseignée, « γβ = 1,0 supposé » doit apparaître :
                // c'est une information d'ingénieur, pas un détail d'implémentation.
                assert!(
                    avertissements.iter().any(|a| a.contains("γβ = 1,0")),
                    "l'avertissement d'incidence normale manque : {avertissements:?}"
                );
            }
            Some(ResultatAffiche::Refus(e)) => panic!("refus inattendu : {e}"),
            None => panic!("aucun résultat produit"),
        }
    }

    /// **Le calcul de stabilité est maintenant atteignable depuis l'écran.**
    ///
    /// ⚠️ Avant le 12/11/2026, l'écran n'exposait ni `N`, ni `Sd`, ni `P` : le
    /// calcul de stabilité était donc **toujours refusé**, faute de pouvoir
    /// renseigner ses entrées. Ce test prouve qu'il est atteignable.
    #[test]
    fn la_stabilite_est_atteignable_depuis_l_ecran() {
        let mut c = Choix {
            type_structure: StructureType::Navire,
            ..Choix::default()
        };
        c.entrees.hm0 = Some(3.0);
        c.entrees.tm_minus_1_0 = Some(12.0);
        c.entrees.cot_alpha = Some(2.0);
        c.entrees.dn50 = Some(1.0);
        c.entrees.delta = Some(1.65);
        c.entrees.n_vagues = Some(2100.0);
        c.entrees.sd = Some(5.0);
        c.entrees.permeabilite = Some(0.4);
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Ok { resultat, .. }) => {
                assert!(resultat.est_presentable());
                // `Hs` admissible ≈ 3,033 m pour Dn50 = 1 m.
                //
                // ⚠️ Une première version attendait 2,677 m : c'était la valeur
                // de l'équation 5.136 (**déferlante**). Or ici
                // `ξ = 4,328 > ξcr = 3,768` → branche **glissante** (éq. 5.137),
                // qui donne `Ns = 1,8379` et `Hs = 3,0325 m`.
                // Le code avait raison ; c'est la vérification qui avait choisi
                // la mauvaise branche.
                assert!(
                    (resultat.valeur() - 3.0325).abs() < 0.01,
                    "Hs admissible = {:.4} m, attendu ≈ 3,0325 m (branche glissante)",
                    resultat.valeur()
                );
            }
            Some(ResultatAffiche::Refus(e)) => panic!("refus inattendu : {e}"),
            None => panic!("aucun résultat produit"),
        }
    }

    /// Une incidence oblique doit produire un avertissement **chiffré**.
    #[test]
    fn une_incidence_oblique_est_signalee() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        c.entrees.rc = Some(3.0);
        c.incidence_deg = Some(45.0_f64.to_radians());
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Ok { avertissements, .. }) => {
                assert!(
                    avertissements.iter().any(|a| a.contains("45.0°")),
                    "l'angle appliqué doit être affiché : {avertissements:?}"
                );
                // `γβ` vaut **0,72 exactement** à partir de 45° (valeur plafond
                // d'EurOtop), pas `1 − 0,0062×45 = 0,721`. La branche `< 45°`
                // donnerait 0,721 ; le plafond `≥ 45°` donne 0,72.
                assert!(
                    avertissements.iter().any(|a| a.contains("0.720")),
                    "γβ doit être affiché : {avertissements:?}"
                );
            }
            _ => panic!("un résultat était attendu"),
        }
    }
}
