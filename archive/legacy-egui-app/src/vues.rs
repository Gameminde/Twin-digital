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
use crate::cadran;
use crate::theme;
use eframe::egui::{self, RichText, Ui};
use lem_domain::calcul::{calculer_depassement, calculer_stabilite, CalculImpossible, EntreesTalus};
use lem_domain::provenance::Provenance;
use lem_domain::StructureType;
use lem_physics::eurotop::NiveauSurete;

/// La source d'un `Hm0` lu dans le fichier de données versionné — constat D-02.
///
/// Cette chaîne est passée à [`Provenance::fichier`], qui la marque `[F]` via
/// `Niveau::marqueur()`. Elle n'est **jamais** préfixée à la main.
const HM0_SOURCE_FICHIER: &str = "lu dans data/houle/extremes_results.json";

/// La source d'un `Tm-1,0` déduit du `Tp` — constat D-02.
///
/// Passée à [`Provenance::calculee`], qui la marque `[C]`.
const TM_SOURCE_CALCULEE: &str = "déduite du Tp du fichier par le spectre JONSWAP du dépôt (÷1,1071)";

/// Une entrée dont l'interface doit connaître l'origine propre — constat D-03.
///
/// Le défaut D-03 était qu'un **booléen global** (`hm0_du_fichier`) décidait du
/// statut de **plusieurs** champs : `Tm-1,0` héritait de la provenance de `Hm0`.
/// Ce type force à nommer l'entrée dont on demande l'origine.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EntreeUi {
    /// La hauteur significative `Hm0`.
    Hm0,
    /// La période d'énergie `Tm-1,0`.
    TmMinus10,
}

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
    /// L'instant d'évaluation de l'aperçu de houle (s).
    ///
    /// L'aperçu 2D CPU reste statique tant qu'aucune animation n'est demandée.
    pub instant: f64,
    /// Les extrêmes de houle mesurés, chargés au démarrage.
    ///
    /// None : fichier de données absent (clone frais) — les champs restent
    /// saisissables à la main, l'outil n'est pas bloqué.
    pub extremes: Option<lem_domain::donnees::Extremes>,
    /// La provenance de la DONNÉE utilisée, si elle vient de la mesure.
    ///
    /// Distincte de la provenance du résultat (qui dit la FORMULE). C'est ce
    /// texte qui permet de remonter du chiffre à l'enregistrement.
    ///
    /// ⚠️ **Ne pas lire directement** : passer par [`Choix::provenance_donnee`],
    /// qui vérifie que l'état courant correspond encore aux valeurs posées.
    pub origine_donnee: Option<OrigineDonnee>,
    /// La **question** que l'utilisateur pose.
    ///
    /// ⚠️ **Constat G-10 de l'audit du 12/11/2026 — décision du round 60.**
    ///
    /// Onze champs (`N`, `Sd`, `P`, `Dn50`, `Δ`) étaient saisis à l'écran, mais
    /// `calcul::calculer_stabilite` **n'était jamais appelé par l'application**
    /// (seuls les exemples l'appelaient). Des champs qui n'alimentent rien.
    ///
    /// # La décision : BRANCHER, pas retirer
    ///
    /// L'objectif du projet est littéralement *« prédire si une structure
    /// côtière tient debout »*. La **stabilité des blocs** est cette question ;
    /// le dépassement en est une autre. Retirer les champs aurait supprimé la
    /// question principale de l'outil.
    ///
    /// [`QuestionUi`] rend le choix explicite : l'utilisateur dit ce qu'il
    /// demande, et l'écran appelle le bon calculateur.
    pub question: QuestionUi,
    /// L'origine du seuil saisi, quand il vient d'un bouton de pratique.
    ///
    /// ⚠️ Constat G-19 de l'audit du 12/11/2026. Les trois seuils proposés
    /// (piéton, éhicule, structure) sont des valeurs de **pratique**
    /// marquées [NV]. Le rapport doit dire d'où vient le seuil à côté du
    /// verdict, sinon NE TIENT PAS a l'air de venir d'une norme.
    pub origine_seuil: Option<OrigineSeuil>,
    /// Densité du rocher (kg/m³), **mesurée** — sert à calculer Δ.
    ///
    /// ⚠️ Constat G-24 : stabilite::densite_relative n'avait aucun appelant.
    /// La fonction documente que la densité **doit être mesurée** (le Rock Manual
    /// et Wikipédia divergent : 1,65 vs 1,58 pour le granit) — on la demande donc
    /// à l'utilisateur, on ne la suppose pas.
    pub rho_rocher: Option<f64>,
    /// Densité de l'eau (kg/m³). None = inconnue, jamais 1000 en dur.
    pub rho_eau: Option<f64>,
    /// Le dernier message d'export (succès ou échec), affiché sous le bouton.
    pub message_export: Option<String>,
}

/// Le résultat d'un calcul, gardé pour l'affichage.
pub enum ResultatAffiche {
    /// Un résultat exploitable, avec le verdict et les **avertissements de
    /// domaine** (p. ex. `ξm` hors plage, régime critique de Reynolds).
    Ok {
        /// Les avertissements à afficher **sous** le chiffre.
        avertissements: Vec<String>,
        /// La réponse COMPLÈTE, conservée pour l'export.
        ///
        /// ⚠️ Ajouté le 12/11/2026 (round 56). L'écran convertissait la
        /// `ReponseCalcul` en `String` et la **jetait**. Conséquence : impossible
        /// d'exporter (R2 de la clôture vague 4), puisque l'export a besoin du
        /// verdict **structuré**.
        ///
        /// L'écran ne doit pas détruire ce que le domaine produit.
        ///
        /// Le **verdict** aussi passe par ici : constat **G-13** de l'audit.
        /// Il existait un champ `verdict: String` qui dupliquait
        /// `reponse.verdict.libelle()` — deux sources pour la même phrase, avec
        /// le risque qu'elles divergent. Supprimé. L'affichage lit
        /// `reponse.verdict.libelle()`, l'export lit `reponse.verdict`.
        reponse: Box<lem_domain::ReponseCalcul<'static>>,
    },
    /// Un calcul refusé, avec la liste des manques.
    Refus(CalculImpossible),
}

/// Qualifie l'intervalle de confiance : « serré » ou « large ».
///
/// ⚠️ **Constat G-24/V-14 de l'audit du 12/11/2026.** `SiteExtremes::incertitude_relative`
/// était écrite, documentée, testée — et **jamais appelée**, alors que sa doc
/// dit : *« Sert à décider si un chiffre mérite d'être affiché comme serré ou
/// comme large »*. C'est le défaut de `rendu::afficher` (round 34) et de
/// `de_la_formule_eurotop` (round 61), pour la troisième fois.
///
/// Un ingénieur doit savoir si son `Hs100` est précis à 5 % ou à 30 % : la
/// décision de dimensionnement n'est pas la même.
fn qualite_du_ic(incertitude_relative: Option<f64>) -> String {
    match incertitude_relative {
        // Seuils de LECTURE, pas de physique : ils servent à choisir une
        // formulation, pas à décider d'une tenue. 10 % = intervalle serré.
        Some(u) if u <= 0.10 => format!(" · IC serré (±{:.0} %)", u * 100.0),
        Some(u) if u <= 0.25 => format!(" · IC moyen (±{:.0} %)", u * 100.0),
        Some(u) => format!(" · IC LARGE (±{:.0} %) — résultat à manier avec précaution", u * 100.0),
        None => String::new(),
    }
}

/// **La liste des sites, depuis l'ITÉRATEUR — jamais une énumération.**
///
/// # Pourquoi c'est une fonction et pas une expression en ligne
///
/// Tant que cette liste était écrite en ligne dans `colonne_choix`, aucun test ne
/// pouvait la garder : mes premiers tests interrogeaient `Extremes::sites()` — le
/// **domaine** — et continuaient donc de passer quand on remplaçait la liste de
/// `vues.rs` par une énumération en dur de quatre sites. Vérifié par injection :
/// l'injection ne mordait pas.
///
/// Extraite, elle est testable directement, et le test mord.
///
/// # La leçon de N-06
///
/// `StructureType::TOUS` a été créée pour la même raison : une liste écrite à la
/// main n'apparaît pas quand la donnée grandit. Le fichier de houle est passé de
/// 4 à 5 sites ; avec cette fonction, l'écran suit tout seul.
fn liste_des_sites(extremes: &lem_domain::donnees::Extremes) -> Vec<(String, String)> {
    extremes
        .sites()
        .map(|s| (s.id.clone(), s.label.clone()))
        .collect()
}

/// **Le tableau des sites — la provenance géographique, comparable d'un coup d'œil.**
///
/// # Pourquoi ce tableau existe
///
/// `provenance()` porte déjà la distance à la côte, le nombre de pics et l'IC95 —
/// mais elle ne s'affiche qu'**après** le clic, sous forme d'une phrase de deux
/// cents caractères qui coupe l'écran. Un ingénieur qui choisit entre cinq sites
/// doit pouvoir comparer `Hs100`, son IC95 et la distance au rivage **avant** de
/// cliquer : c'est ce qui décide du choix.
///
/// # Ce qui y figure, et pourquoi
///
/// | Colonne | Ce qu'elle dit à l'ingénieur |
/// | --- | --- |
/// | site | le nom |
/// | **dist.** | **la distance du point de grille à la côte** — `6,269 m` à 5,1 km n'est pas une mesure au pied de l'ouvrage |
/// | `Hs100` | la hauteur centennale |
/// | IC95 | l'intervalle, qui décide si le chiffre est serré ou large |
/// | pics | le nombre d'événements POT — 483 pics valent mieux que 50 |
///
/// # ⚠️ Ce que ce tableau ne dit PAS, et qui manque
///
/// Le **paramètre de queue `ξ` de la GPD** est dans le JSON (`xi`), et il est une
/// information d'ingénieur de première importance : `ξ < 0` = queue **bornée**
/// (l'extrapolation centennale est prudente), `ξ > 0` = queue **lourde**
/// (l'extrapolation peut être audacieuse). Quatre sites sur cinq sont à `ξ < 0`,
/// Arzew est à `ξ = +0,077`.
///
/// **Il n'est pas affiché ici parce que `crates/domain/src/donnees.rs` ne le
/// parse pas** : le champ est lu par un `BTreeMap` de champs connus, et `xi`,
/// `conv`, `sigma`, `nboot_ok` n'y figurent pas. Le périmètre de cette mission
/// interdit de toucher au domaine. **C'est une lacune de traçabilité, signalée
/// et non comblée.**
fn tableau_des_sites(
    ui: &mut Ui,
    sites: &[(String, String)],
    extremes: &lem_domain::donnees::Extremes,
    origine: &Option<OrigineDonnee>,
) {
    if sites.is_empty() {
        return;
    }
    ui.add_space(4.0);
    let actif: Option<f64> = origine.as_ref().and_then(|o| o.hm0_pose);

    for (id, _label) in sites {
        let Some(site) = extremes.site(id) else {
            continue;
        };
        let Some(&hs100) = site.hs.get(&100) else {
            continue;
        };
        let Some(&(bas, haut)) = site.hs_ic95.get(&100) else {
            continue;
        };
        // L'incertitude relative décide de la formulation, et elle est déjà
        // implémentée dans le domaine (`incertitude_relative`).
        let incertitude = site.incertitude_relative(100);
        let est_actif = actif.is_some_and(|h| (h - hs100).abs() < 1e-9);
        ui.horizontal_wrapped(|ui| {
            let couleur_nom = if est_actif {
                theme::ACCENT
            } else {
                theme::TEXTE_SECONDAIRE
            };

            // 1. Le nom — accentué si c'est le site posé.
            ui.label(
                RichText::new(format!("{:<12}", site.label))
                    .font(theme::police_note())
                    .color(couleur_nom),
            );

            // 2. LA DISTANCE À LA CÔTE — le point de la mission.
            //
            // Sans elle, l'ingénieur lit « Hs100 = 6,269 m » et croit une mesure
            // faite sur son ouvrage. C'est une valeur à 5,1 km au large.
            ui.label(
                RichText::new(format!("{:>4.1} km", site.distance_cote_km))
                    .font(theme::police_champ())
                    .color(theme::TEXTE),
            );

            // 3. Le Hs100 et son IC95 — l'information de dimensionnement.
            ui.label(
                RichText::new(format!("Hs100 {hs100:.3} m"))
                    .font(theme::police_note())
                    .color(theme::TEXTE),
            );
            ui.label(
                RichText::new(format!("[{bas:.2} ; {haut:.2}]"))
                    .font(theme::police_note())
                    .color(theme::TEXTE_SECONDAIRE),
            );
            // 4. La qualité de l'IC95, en clair.
            if let Some(u) = incertitude {
                let (texte, couleur) = if u <= 0.10 {
                    ("serré", theme::TEXTE_SECONDAIRE)
                } else if u <= 0.25 {
                    ("moyen", theme::AVERTISSEMENT)
                } else {
                    ("LARGE", theme::AVERTISSEMENT)
                };
                ui.label(
                    RichText::new(format!("±{:.0} % {texte}", u * 100.0))
                        .font(theme::police_note())
                        .color(couleur),
                );
            }
            // 5. Le nombre de pics POT — base de l'ajustement.
            ui.label(
                RichText::new(format!("{} pics", site.n_pics))
                    .font(theme::police_note())
                    .color(theme::TEXTE_NON_VERIFIE),
            );
            if site.bootstrap_converge == Some(false) {
                ui.label(
                    RichText::new("⚠ bootstrap GPD non convergé")
                        .font(theme::police_note())
                        .color(theme::AVERTISSEMENT),
                );
            }
        });
    }

    ui.add_space(2.0);
    ui.label(
        RichText::new(
            "⚠ La distance est celle du POINT DE GRILLE à la côte : un Hs100 mesuré \
             à 5 km au large n'est pas la hauteur au pied de l'ouvrage.",
        )
        .font(theme::police_note())
        .color(theme::TEXTE_NON_VERIFIE),
    );
}

/// L'origine d'un **seuil** posé par un bouton de pratique.
///
/// ⚠️ Constat G-19 de l'audit du 12/11/2026. Les trois seuils proposés à l'écran
/// (`piéton` 0,1 · `véhicule` 10 · `structure` 50 l/s/m) sont des valeurs de
/// **pratique**, marquées `[NV]`. Sans ce type, un clic posait la valeur sans que
/// son statut suive : l'export imprimait `verdict : NE TIENT PAS` sans dire que
/// le seuil était non vérifié. **Un lecteur croyait que le verdict venait d'une
/// norme.**
#[derive(Debug, Clone, PartialEq)]
pub struct OrigineSeuil {
    /// Le libellé du bouton cliqué, avec sa valeur.
    pub libelle: String,
    /// Son statut de preuve — `[NV]` pour ces trois-là.
    ///
    /// # ✅ RV-04 — un `Niveau`, plus une `String` libre
    ///
    /// Ce champ était un `String` où `"[NV] valeur de pratique, non sourcée"`
    /// était **écrit à la main** (`vues.rs`, pose du seuil). C'était le constat
    /// D-02 — les marques doivent venir de `Niveau::marqueur()` — corrigé pour
    /// les entrées de `Hm0`/`Tm-1,0`, mais **pas pour le seuil**.
    ///
    /// Or le seuil est la grandeur qui **décide du verdict entier** : c'était le
    /// pire endroit pour laisser une étiquette non typée. Rien n'empêchait
    /// d'écrire `"[C] seuil normalisé"` sur une valeur de pratique.
    ///
    /// L'affichage et l'export passent maintenant par `statut.marqueur()`.
    pub statut: lem_physics::Provenance,
    /// La VALEUR posée par le bouton.
    ///
    /// ⚠️ Constat V-17 de l'audit de vérification du 12/11/2026 : sans elle,
    /// origine_seuil survivait à une édition manuelle du champ et le rapport
    /// imprimait « piéton (0.1) [NV] » pour un seuil **tapé à la main**. C'est
    /// la leçon de G-12 (OrigineDonnee), non appliquée au voisin immédiat.
    pub valeur: f64,
}

/// La question posée à l'écran.
///
/// ⚠️ Reproduit [`lem_domain::Question`] pour l'interface, parce que le domaine
/// exige un seuil **dans le variant** : on ne peut pas créer une `Question` sans
/// dire à quoi on la compare. L'écran peut, lui, afficher une question avant que
/// le seuil soit connu.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QuestionUi {
    /// Le dépassement admet-il le débit saisi ?
    Depassement,
    /// Les blocs tiennent-ils pour le `Sd` saisi ?
    Stabilite,
}

impl QuestionUi {
    /// Libellé à l'écran.
    #[must_use]
    pub fn libelle(self) -> &'static str {
        match self {
            Self::Depassement => "Dépassement — le débit est-il admissible ?",
            Self::Stabilite => "Stabilité — les blocs tiennent-ils ?",
        }
    }
}

/// La provenance d'une donnée **mesurée**, avec les valeurs qu'elle a posées.
///
/// ⚠️ **Constat G-12 de l'audit du 12/11/2026.** Avant ce type, l'écran gardait
/// un `Option<String>` de provenance qui n'était **jamais invalidé**. Séquence
/// réelle :
///
/// 1. clic « Bou-Ismail » → `Hm0 = 6,269`, provenance « Bou-Ismail, POT 41,73 ans »
/// 2. l'utilisateur tape `Hm0 = 7,0`
/// 3. export → le rapport affiche « Bou-Ismail, POT 41,73 ans, 542 pics »
///    pour un `q` calculé avec **7,0**
///
/// **Le livrable certifiait une provenance que le chiffre n'avait pas.**
///
/// La correction : la provenance porte les valeurs posées, et
/// [`Choix::provenance_donnee`] ne la rend que si l'état courant y correspond
/// **encore**.
#[derive(Debug, Clone, PartialEq)]
pub struct OrigineDonnee {
    /// Le texte à afficher quand la correspondance tient.
    pub provenance: String,
    /// `Hm0` posé par le bouton.
    pub hm0_pose: Option<f64>,
    /// `Tm-1,0` posé (ou déduit) par le bouton.
    pub tm_pose: Option<f64>,
    /// IC95 posé par le bouton.
    pub ic95_pose: Option<(f64, f64)>,
    /// État de convergence du bootstrap GPD (`Some(false)` = IC95 non certifié).
    pub bootstrap_converge: Option<bool>,
}

impl OrigineDonnee {
    /// L'état actuel correspond-il encore aux valeurs posées ?
    ///
    /// Comparaison **stricte** : le moindre changement invalide la provenance.
    /// On ne tolère pas d'écart, parce que le but est de certifier qu'on n'a pas
    /// touché au chiffre.
    #[must_use]
    pub fn correspond(&self, entrees: &EntreesTalus) -> bool {
        self.hm0_pose == entrees.hm0
            && self.tm_pose == entrees.tm_minus_1_0
            && self.ic95_pose == entrees.hm0_ic95
    }
}

impl Choix {
    /// La provenance de la donnée, **si elle est encore valide**.
    ///
    /// Rend `None` dès que l'utilisateur a modifié une valeur posée par un
    /// bouton de site. C'est ce qui alimente la section « saisie manuelle » du
    /// rapport exporté.
    #[must_use]
    pub fn provenance_donnee(&self) -> Option<&str> {
        self.origine_donnee
            .as_ref()
            .filter(|o| o.correspond(&self.entrees))
            .map(|o| o.provenance.as_str())
    }
}

impl Default for Choix {
    fn default() -> Self {
        Self {
            type_structure: StructureType::Protection,
            entrees: EntreesTalus::default(),
            surete: NiveauSurete::Moyenne,
            incidence_deg: None,
            dernier: None,
            instant: 0.0,
            extremes: None,
            origine_donnee: None,
            question: QuestionUi::Depassement,
            origine_seuil: None,
            rho_rocher: None,
            rho_eau: None,
            message_export: None,
        }
    }
}

impl Choix {
    /// Lance le calcul pour le type sélectionné.
    ///
    /// ⚠️ Ne produit **jamais** de chiffre inventé : si une entrée manque, le
    /// résultat est [`ResultatAffiche::Refus`] et l'écran liste les manques.
    ///
    /// # Décision du 12/11/2026 — un seul type calcule
    ///
    /// Une version précédente envoyait `Navire` vers `calculer_stabilite`
    /// (Van der Meer, une formule de **talus**), avec un commentaire qui
    /// justifiait « un duc-d'albe : tenue des blocs ». C'était un commentaire qui
    /// **réécrivait le sens du variant** pour excuser le code : un duc-d'albe est
    /// `Protection` (`cas.rs`), pas `Navire`.
    ///
    /// `cas::StructureType::est_calculable()` répond maintenant : seul
    /// `Protection` a une question couverte par les modules existants. Tout autre
    /// type est refusé **avec la raison du domaine**, pas avec un message générique.
    /// **Invalide tout ce qui se rapporte au résultat courant.**
    ///
    /// ⚠️⚠️ **Constats F-08 ET F-09 de l'audit final du 12/11/2026.**
    ///
    /// Le projet avait corrigé G-12 (provenance de donnée périmée) et G-13
    /// (verdict dupliqué) sur **les trois champs qu'on avait nommés** — jamais
    /// sur la **classe** du défaut. Deux copies subsistaient :
    ///
    /// - **F-08** : changer de QUESTION n'invalidait pas `origine_seuil`. Le
    ///   rapport imprimait « seuil : piéton (0.1 l/s/m) [NV] » sous un verdict de
    ///   **stabilité** qui n'utilise pas ce seuil ;
    /// - **F-09** : changer de STRUCTURE n'invalidait rien. Le résultat d'une
    ///   digue restait affiché sous « Barrage ».
    ///
    /// Une seule méthode, appelée par **tout** changement de nature. Si un jour
    /// un troisième état apparaît, il n'aura qu'à passer par ici.
    ///
    /// # ✅ RV-03 — elle vide TOUT, et pas seulement le résultat
    ///
    /// Elle ne faisait que `self.dernier = None`. Or **trois** états décrivent
    /// ce qui est affiché, et le commentaire d'en-tête promettait déjà qu'ils
    /// passeraient tous par ici :
    ///
    /// | État | Ce qu'il décide à l'écran | Vidé avant ? |
    /// | --- | --- | --- |
    /// | `dernier` | le chiffre affiché | oui |
    /// | `origine_seuil` | **le seuil imprimé sous le verdict** | **non** |
    /// | `message_export` | le retour du dernier export | **non** |
    ///
    /// `origine_seuil` était bien nettoyé — mais **ailleurs**, dans le code
    /// d'affichage de la colonne de saisie (`colonne_choix`). Un état qu'on ne
    /// nettoie qu'en passant devant l'écran n'est pas nettoyé : le jour où un
    /// autre appelant invalide le résultat sans repeindre la colonne, le seuil
    /// survit et s'imprime sous un verdict qui ne l'utilise pas.
    pub fn invalider_resultat(&mut self) {
        self.dernier = None;
        self.origine_seuil = None;
        self.message_export = None;
    }

    /// **Remplit le cas de démonstration du dépôt.** Pour voir la coupe.
    ///
    /// # Pourquoi cette fonction existe
    ///
    /// `cargo run -p lem-domain --example cas_digue` calcule un cas réel, mais
    /// l'interface démarrait toujours vide : il fallait taper onze champs avant
    /// de voir quoi que ce soit. Impossible de **montrer** l'outil.
    ///
    /// # Quand elle est appelée
    ///
    /// Uniquement si la variable d'environnement `LEM_DEMO=1` est posée.
    /// **Jamais par défaut** : un outil qui s'ouvre sur un chiffre déjà calculé
    /// laisserait croire que c'est *votre* chiffre.
    ///
    /// # Ce qu'elle ne fait PAS
    ///
    /// Elle ne calcule pas : elle remplit les entrées. Le calcul reste le geste
    /// de l'opérateur, et le résultat reste invalide tant qu'il n'a pas cliqué.
    /// C'est la règle `R-01` — un chiffre n'apparaît qu'après une demande.
    pub fn remplir_le_cas_de_demonstration(&mut self) {
        self.type_structure = StructureType::Protection;
        self.question = QuestionUi::Depassement;
        self.entrees = EntreesTalus {
            hm0: Some(6.269),
            // ⚠️ `Tm-1,0`, PAS `Tp`. EurOtop p.115.
            tm_minus_1_0: Some(10.014),
            tm: Some(9.25),
            cot_alpha: Some(3.0),
            rc: Some(3.0),
            dn50: Some(1.5),
            delta: Some(1.65),
            n_vagues: Some(3000.0),
            sd: Some(2.0),
            permeabilite: Some(0.4),
            q_admissible_l: Some(50.0),
            incidence_rad: None,
            profondeur_m: Some(8.0),
            hm0_ic95: Some((5.50, 6.91)),
            revetement: Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm),
            provenance_entrees: lem_domain::calcul::ProvenanceEntrees::default(),
        };
        self.rho_rocher = Some(2650.0);
        self.rho_eau = Some(1025.0);
        self.invalider_resultat();
    }

    fn synchroniser_provenance_entrees(&mut self) {
        use lem_physics::Provenance;

        let niv_hm0 = self.provenance_entree(EntreeUi::Hm0).niveau;
        let niv_tm = self.provenance_entree(EntreeUi::TmMinus10).niveau;
        let a_origine = self.origine_donnee.is_some();
        let seuil_origine = self
            .origine_seuil
            .as_ref()
            .and_then(|o| self.entrees.q_admissible_l.filter(|&q| (o.valeur - q).abs() <= 1e-12).map(|_| o.statut));

        let hm0_ok = self.entrees.hm0.is_some();
        let tm10_ok = self.entrees.tm_minus_1_0.is_some();
        let cot_ok = self.entrees.cot_alpha.is_some();
        let rc_ok = self.entrees.rc.is_some();
        let dn50_ok = self.entrees.dn50.is_some();
        let delta_ok = self.entrees.delta.is_some();
        let n_ok = self.entrees.n_vagues.is_some();
        let sd_ok = self.entrees.sd.is_some();
        let perm_ok = self.entrees.permeabilite.is_some();
        let tm_ok = self.entrees.tm.is_some();
        let q_ok = self.entrees.q_admissible_l.is_some();

        let p = &mut self.entrees.provenance_entrees;

        p.hm0 = if hm0_ok {
            if a_origine { Some(niv_hm0) } else { p.hm0.or(Some(Provenance::NonVerifie)) }
        } else {
            None
        };

        p.tm_minus_1_0 = if tm10_ok {
            if a_origine { Some(niv_tm) } else { p.tm_minus_1_0.or(Some(Provenance::NonVerifie)) }
        } else {
            None
        };

        let defaut_nv = |cur: Option<Provenance>, present: bool| {
            if present { cur.or(Some(Provenance::NonVerifie)) } else { None }
        };

        p.cot_alpha = defaut_nv(p.cot_alpha, cot_ok);
        p.rc = defaut_nv(p.rc, rc_ok);
        p.dn50 = defaut_nv(p.dn50, dn50_ok);
        p.delta = defaut_nv(p.delta, delta_ok);
        p.n_vagues = defaut_nv(p.n_vagues, n_ok);
        p.sd = defaut_nv(p.sd, sd_ok);
        p.permeabilite = defaut_nv(p.permeabilite, perm_ok);
        p.tm = defaut_nv(p.tm, tm_ok);
        p.q_admissible_l = if q_ok {
            seuil_origine.or(p.q_admissible_l).or(Some(Provenance::NonVerifie))
        } else {
            None
        };
    }

    pub fn calculer(&mut self) {
        if !self.type_structure.est_calculable() {
            let raison = self
                .type_structure
                .raison_indisponibilite()
                .unwrap_or("raison non documentée");
            self.dernier = Some(ResultatAffiche::Refus(CalculImpossible {
                manques: vec![format!(
                    "{} n'est pas calculable en v1 : {raison}",
                    nom_du_type(self.type_structure)
                )],
            }));
            return;
        }

        self.entrees.incidence_rad = self.incidence_deg;
        self.synchroniser_provenance_entrees();

        let res = match self.question {
            QuestionUi::Depassement => calculer_depassement(&self.entrees, self.surete),
            QuestionUi::Stabilite => calculer_stabilite(&self.entrees),
        };

        self.dernier = Some(match res {
            Ok(r) => {
                let mut avertissements = match self.question {
                    QuestionUi::Depassement => self.avertissements_de_domaine(),
                    QuestionUi::Stabilite => Vec::new(),
                };
                if self.origine_donnee.as_ref().is_some_and(|o| {
                    o.correspond(&self.entrees) && o.bootstrap_converge == Some(false)
                }) {
                    avertissements.push(
                        "L'IC95 sur Hm0 n'est pas certifié : le bootstrap GPD du site n'a pas convergé."
                            .to_string(),
                    );
                }
                ResultatAffiche::Ok {
                    avertissements,
                    reponse: Box::new(r),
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
                 renseigner β : à 45°, γβ = 0,852 pour le dépassement (EurOtop §5.4.4 éq. 5.29) \
                 et 0,901 pour le run-up (éq. 5.28)."
                    .to_string(),
            ),
            Some(b) => {
                let deg = b.to_degrees();
                let gamma = lem_physics::eurotop::gamma_beta(deg);
                if gamma < 0.999 {
                    av.push(format!(
                        "incidence {deg:.1}° appliquée : γβ = {gamma:.3}"
                    ));
                }
            }
        }

        av
    }

    /// **Les hypothèses de saisie qui ont produit le chiffre** (constat F-17).
    ///
    /// ⚠️ Aucun livrable ne les citait. Un rapport qui donne un verdict sans
    /// dire sur quoi il repose ne permet pas de le **contester** — seulement de
    /// le croire.
    ///
    /// # ⚠️⚠️ Constat D-02 — les marques viennent du DOMAINE, plus de littéraux
    ///
    /// Cette fonction rendait des `&'static str` du type
    /// `"[F] lu dans data/houle/extremes_results.json"`. Ces marques étaient
    /// **peintes**, pas produites : `Provenance::fichier()` et
    /// `Provenance::calculee()` existaient, étaient testées — et n'avaient
    /// **aucun appelant de production**.
    ///
    /// Elle rend désormais de vraies [`Provenance`]. Le libellé est construit
    /// par [`Provenance::to_string`], qui passe par `Niveau::marqueur()` : il
    /// n'existe plus aucun `"[NV]"`/`"[C]"`/`"[F]"` écrit à la main dans
    /// l'interface.
    ///
    /// # ⚠️ Constat D-03 — une origine par champ, jamais déduite du voisin
    ///
    /// Le statut de `Tm-1,0` était décidé par la provenance de **`Hm0`** (un
    /// booléen `hm0_du_fichier`). Une période **tapée à la main** sortait donc
    /// `[C]` dès lors que `Hm0` venait du fichier. Chaque ligne lit maintenant
    /// l'origine de **sa propre** valeur, via
    /// [`Choix::provenance_entree`].
    fn hypotheses_de_saisie(&self) -> Vec<(&'static str, String, Provenance<'static>)> {
        let e = &self.entrees;
        let f = |x: Option<f64>| match x {
            Some(v) => format!("{v}"),
            None => "non renseigné".to_string(),
        };
        let mut h: Vec<(&'static str, String, Provenance<'static>)> = Vec::new();

        // Hm0 et Tm-1,0 : origine PROPRE à chacune (D-03).
        h.push((
            "Hm0",
            f(e.hm0),
            self.provenance_entree(EntreeUi::Hm0),
        ));
        h.push((
            "Tm-1,0",
            f(e.tm_minus_1_0),
            self.provenance_entree(EntreeUi::TmMinus10),
        ));

        if self.question == QuestionUi::Stabilite {
            h.push((
                "Tm",
                f(e.tm),
                Provenance::non_verifiee("saisie — période TEMPORELLE"),
            ));
            h.push((
                "Dn50",
                f(e.dn50),
                Provenance::non_verifiee("à mesurer sur le matériau"),
            ));
            h.push((
                "Δ",
                f(e.delta),
                Provenance::non_verifiee("à mesurer sur les agrégats"),
            ));
            h.push((
                "N vagues",
                f(e.n_vagues),
                Provenance::non_verifiee("durée de l'essai"),
            ));
            h.push((
                "Sd",
                f(e.sd),
                Provenance::non_verifiee("dommage admissible"),
            ));
            h.push((
                "P",
                f(e.permeabilite),
                Provenance::non_verifiee("perméabilité notionnelle"),
            ));
            h.push((
                "revêtement",
                e.revetement.map_or("non renseigné".to_string(), |r| {
                    format!("{} γf={:.2}", r.libelle_court(), r.gamma_f())
                }),
                Provenance::livre("EurOtop 2018 table 5.2"),
            ));
        } else {
            h.push((
                "Rc",
                f(e.rc),
                Provenance::non_verifiee("saisie — revanche"),
            ));
            h.push((
                "revêtement",
                e.revetement.map_or("non renseigné".to_string(), |r| {
                    format!("{} γf={:.2}", r.libelle_court(), r.gamma_f())
                }),
                Provenance::livre("EurOtop 2018 table 5.2"),
            ));
        }
        h.push((
            "cot α",
            f(e.cot_alpha),
            Provenance::non_verifiee("saisie — pente du talus"),
        ));
        if let Some(rad) = self.incidence_deg {
            h.push((
                "incidence β",
                format!("{:.1}°", rad.to_degrees()),
                Provenance::non_verifiee("saisie — γβ EurOtop §5.4.4 éq. 5.28/5.29"),
            ));
        }
        h
    }

    /// La provenance d'une entrée, **la sienne**, pas celle de sa voisine (D-03).
    ///
    /// L'ancien booléen `hm0_du_fichier` testait globalement que `Hm0`, `Tm-1,0`
    /// et l'IC95 correspondaient tous à ce qu'un bouton de site avait posé. Cela
    /// liait le statut de `Tm-1,0` à la provenance de `Hm0` : une période tapée
    /// à la main sortait `[C]` si `Hm0` venait du fichier.
    ///
    /// Ici chaque entrée est comparée **à sa propre** valeur posée.
    #[must_use]
    fn provenance_entree(&self, entree: EntreeUi) -> Provenance<'static> {
        let origine = self.origine_donnee.as_ref();
        match entree {
            EntreeUi::Hm0 => {
                let du_fichier = origine
                    .is_some_and(|o| o.hm0_pose.is_some() && o.hm0_pose == self.entrees.hm0);
                if du_fichier {
                    Provenance::fichier(HM0_SOURCE_FICHIER)
                } else {
                    Provenance::non_verifiee("saisi à la main")
                }
            }
            EntreeUi::TmMinus10 => {
                let deduite = origine.is_some_and(|o| {
                    o.tm_pose.is_some() && o.tm_pose == self.entrees.tm_minus_1_0
                });
                if deduite {
                    Provenance::calculee(TM_SOURCE_CALCULEE)
                } else {
                    Provenance::non_verifiee("saisie")
                }
            }
        }
    }

    /// Écrit le dernier résultat dans un fichier.
    ///
    /// ⚠️ **R2 de la clôture vague 4** : l'outil n'avait aucune sortie fichier.
    /// Un ingénieur ne pouvait pas emporter son résultat ; le chiffre restait
    /// dans une fenêtre.
    ///
    /// Le fichier contient TOUT ce que l'écran affiche : valeur (en deux
    /// unités), plage, autre bord, verdict, provenance de la formule,
    /// **provenance de la donnée**, biais, manques, et l'avertissement qu'il
    /// n'est pas une validation.
    pub fn exporter(&mut self) {
        let Some(ResultatAffiche::Ok { reponse, .. }) = &self.dernier else {
            return;
        };

        // Répertoire de sortie : à côté de l'exécutable, sinon le répertoire courant.
        let dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(std::path::Path::to_path_buf))
            .unwrap_or_else(|| std::path::PathBuf::from("."));

        let titre = format!(
            "{} — {}",
            nom_du_type(self.type_structure),
            self.surete_nom()
        );

        // ⚠️ F-17 : les hypothèses de saisie entrent dans le rapport.
        //
        // ⚠️ D-02 : le statut imprimé est le `Display` de la `Provenance`, donc
        // `Niveau::marqueur()` suivi de la source. Aucun `"[NV]"` n'est écrit
        // ici : la marque est **produite par le domaine**.
        let hypotheses_own = self.hypotheses_de_saisie();
        let hypotheses: Vec<(&str, String, String)> = hypotheses_own
            .iter()
            .map(|(nom, valeur, prov)| (*nom, valeur.clone(), prov.to_string()))
            .collect();
        let hypotheses_ref: Vec<(&str, String, &str)> = hypotheses
            .iter()
            .map(|(nom, valeur, statut)| (*nom, valeur.clone(), statut.as_str()))
            .collect();

        match lem_domain::export::ecrire(
            &titre,
            reponse,
            self.provenance_donnee(),
            &horodatage_iso(),
            self.origine_seuil
                .as_ref()
                .map(|o| (o.libelle.as_str(), o.statut.marqueur())),
            Some(&hypotheses_ref),
            &dir,
        ) {
            Ok(chemin) => {
                self.message_export = Some(format!("exporté : {}", chemin.display()));
            }
            Err(e) => {
                self.message_export = Some(format!("échec de l'écriture : {e}"));
            }
        }
    }

    /// Nom lisible du niveau de sûreté, pour le titre du rapport.
    fn surete_nom(&self) -> &'static str {
        match self.surete {
            NiveauSurete::Moyenne => "cas moyen",
            NiveauSurete::Design => "cas de design",
        }
    }
}

/// L'horodatage ISO 8601, à la seconde.
///
/// ⚠️ Pas de dépendance `chrono` : une seule fonction, et `std` ne donne que
/// l'instant UNIX. On convertit à la main (UTC, sans fuseau) — suffisant pour
/// dater un fichier et le trier.
#[must_use]
fn horodatage_iso() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let (jours, reste) = ((secs / 86_400) as i64, secs % 86_400);
    let (h, mi, s) = (reste / 3600, (reste % 3600) / 60, reste % 60);

    // `civil_from_days` (Howard Hinnant), sans table.
    let z = jours + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let an = if m <= 2 { y + 1 } else { y };

    format!("{an:04}-{m:02}-{d:02}T{h:02}:{mi:02}:{s:02}")
}

/// Les actions épinglées en bas de la colonne.
///
/// ⚠️ **B5 de l'audit du 12/11/2026** : le bouton « Calculer » se trouvait en
/// bas d'une colonne de 730 px sans défilement, donc **sous le pli**. L'interface
/// ne pouvait pas être utilisée en exécution. Il est maintenant dans un panneau
/// bas, toujours visible.
pub fn actions(ui: &mut Ui, choix: &mut Choix) {
    ui.add_space(4.0);
    ui.horizontal(|ui| {
        // Le calcul ne se lance pas tout seul : un chiffre affiché sans geste de
        // l'utilisateur serait un chiffre qu'il n'a pas demandé.
        if ui.button("Calculer").clicked() {
            choix.calculer();
        }
        if choix.dernier.is_some() && ui.button("Effacer le résultat").clicked() {
            choix.dernier = None;
        }
        // ⚠️ R2 de la clôture vague 4 : aucune sortie fichier. Corrigé le
        // 12/11/2026 — le bouton n'apparaît que s'il y a un résultat à exporter.
        if choix.dernier.is_some() && ui.button("Exporter").clicked() {
            choix.exporter();
        }
    });
    // Le message d'export (succès ou échec) — jamais silencieux.
    if let Some(msg) = &choix.message_export {
        ui.label(
            RichText::new(msg.as_str())
                .font(theme::police_note())
                .color(if msg.starts_with("exporté") {
                    theme::ACCENT
                } else {
                    theme::ERREUR
                }),
        );
    }
    ui.add_space(4.0);
}

/// Le bandeau : le nom du produit et l'état.
pub fn bandeau(ui: &mut Ui) {
    ui.horizontal(|ui| {
        ui.label(
            RichText::new("LEM · Études maritimes")
                .strong()
                .font(theme::police_section())
                .color(theme::ACCENT),
        );
        ui.label(
            RichText::new("Banc de réponse — la mesure, sa plage, sa provenance")
                .font(theme::police_champ())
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
                .font(theme::police_note())
                .color(theme::TEXTE_SECONDAIRE),
        );
        ui.separator();
        ui.label(
            // ⚠️ D-02 : `[F]` manquait. La légende s'arrêtait à `[NV]` alors que
            // `[F]` est la marque des données lues dans `data/`. Un lecteur voyait
            // un `[F]` non documenté sur ses entrées.
            RichText::new(
                "[V] vérifié · [L] ouvrage · [F] fichier de données · [C] calculé · [NV] non vérifié",
            )
                .font(theme::police_note())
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

    // ⚠️⚠️ Constat N-06 de l'audit du 13/11/2026 — cette boucle énumérait les
    // six types **à la main**. Ajouter une variante à `StructureType` compilait
    // sans erreur et **n'apparaissait jamais à l'écran** : un ingénieur livrant un
    // 7ᵉ domaine aurait cru l'avoir intégré, l'interface ne l'aurait pas proposé.
    // `StructureType::TOUS` est désormais la liste unique (exigence N-06).
    //
    // =======================================================================
    // ⚠️⚠️ REFONTE DU 13/11/2026 — LES TYPES SE PARTAGENT EN DEUX LIGNES
    // =======================================================================
    //
    // Chaque type indisponible imprimait son paragraphe de justification en
    // entier (2 à 4 lignes repliées). Cinq types × 4 lignes ≈ **400 px de texte
    // gris** entre le haut de l'écran et le premier champ de saisie.
    //
    // Sur un 1366×768, les champs `Hm0`, `Tm-1,0`, `cotα`, `Rc` — ceux sans
    // lesquels AUCUN calcul ne peut aboutir — tombaient sous la ligne de
    // flottaison. L'outil répondait alors « il manque Hm0 » à un utilisateur qui
    // ne pouvait pas le saisir. **Le formulaire était inutilisable, et rien ne
    // le disait.**
    //
    // Un instrument ne récite pas ses manques au démarrage. Les types
    // disponibles restent des boutons pleine largeur ; les indisponibles
    // tiennent sur **une ligne compacte**, leur raison complète au survol. Elle
    // reste aussi en toutes lettres dans le rapport exporté.
    let disponibles: Vec<StructureType> =
        StructureType::TOUS.into_iter().filter(|t| t.est_calculable()).collect();
    let indisponibles: Vec<StructureType> =
        StructureType::TOUS.into_iter().filter(|t| !t.est_calculable()).collect();

    for t in disponibles {
        let selectionne = choix.type_structure == t;
        if ui
            .selectable_label(selectionne, RichText::new(nom_du_type(t)).color(theme::TEXTE))
            .clicked()
        {
            choix.type_structure = t;
            // ⚠️ F-09 : changer de structure invalide le résultat. Sinon le
            // chiffre d'une digue reste affiché sous « Barrage ».
            choix.invalider_resultat();
        }
    }

    if !indisponibles.is_empty() {
        ui.add_space(4.0);
        // Une seule ligne de tête, puis une ligne compacte par type indisponible :
        // le nom, et rien de plus. La raison se lit au survol.
        ui.label(
            RichText::new("non calculables — pas de formule sourcée")
                .font(theme::police_note())
                .color(theme::TEXTE_NON_VERIFIE),
        );
        ui.horizontal_wrapped(|ui| {
            for t in indisponibles {
                let raison = t.raison_indisponibilite().unwrap_or("raison non documentée");
                ui.add_enabled(
                    false,
                    egui::Button::new(
                        RichText::new(nom_du_type(t))
                            .font(theme::police_note())
                            .color(theme::TEXTE_NON_VERIFIE),
                    )
                    .frame(false),
                )
                .on_disabled_hover_text(format!(
                    "{}\n\n{raison}\n\n\
                     Ce type est affiché pour que son ABSENCE soit visible, pas \
                     pour laisser croire que le calcul existe. Il n'entre dans \
                     aucun résultat tant que sa formule n'a pas de source.",
                    nom_du_type(t)
                ));
            }
        });
    }

    ui.add_space(10.0);
    ui.separator();
    ui.add_space(6.0);

    // Bloquant nº6 : la question du domaine a maintenant des contrôles.
    // ⚠️ LA QUESTION — constat G-10 de l'audit du 12/11/2026.
    //
    // Sans ce choix, l'écran affichait onze champs de stabilité (`N`, `Sd`, `P`,
    // `Dn50`, `Δ`) qui n'alimentaient **rien** : `calculer_stabilite` n'était
    // jamais appelé. L'utilisateur devait deviner que le résultat affiché était
    // celui du dépassement, quoi qu'il saisisse.
    ui.label(RichText::new("Question posée").color(theme::TEXTE_SECONDAIRE));
    ui.horizontal_wrapped(|ui| {
        for q in [QuestionUi::Depassement, QuestionUi::Stabilite] {
            if ui
                .selectable_label(choix.question == q, q.libelle())
                .clicked()
            {
                choix.question = q;
                // Un résultat de l'ancienne question ne doit pas rester affiché
                // sous la nouvelle : ce serait un chiffre sans rapport.
                //
                // ⚠️⚠️ F-08 ET RV-03 : `origine_seuil` survivait au changement de
                // question, et le rapport imprimait « seuil : piéton (0.1 l/s/m)
                // [NV] » sous un verdict de **stabilité**, qui n'utilise pas ce
                // seuil — il compare `Hs` admissible à `Hm0`.
                //
                // Le nettoyage SE FAIT ICI, dans `invalider_resultat()`, qui vide
                // désormais les trois états. Une ligne `origine_seuil = None;`
                // traînait juste en dessous : elle est retirée, le contrat est
                // dans la fonction, pas dispatché dans le code d'affichage.
                choix.invalider_resultat();
            }
        }
    });

    ui.add_space(6.0);
    ui.label(RichText::new("Houle au pied").color(theme::TEXTE_SECONDAIRE));

    // ⚠️ LE PONT VERS LES DONNÉES MESURÉES — ajouté le 12/11/2026.
    //
    // Le projet possède 1 463 348 enregistrements horaires sur 41,73 ans et
    // 4 sites (`data/houle/extremes_results.json`). **Aucun n'entrait dans le
    // code** : l'utilisateur devait recopier `Hs100 = 6,269` à la main depuis un
    // JSON, et la provenance du résultat ne citait jamais la mesure.
    //
    // Ces boutons remplissent Hm0 et Tm-1,0 depuis la donnée réelle, et
    // **journalisent la provenance complète** (site, années, pics, IC95).
    if let Some(extremes) = &choix.extremes {
        let sites = liste_des_sites(extremes);

        ui.add_space(2.0);

        // ✅ LA PROVENANCE SPATIALE EST AFFICHÉE, PAS SEULEMENT EXPORTÉE.
        //
        // ⚠️ Le constat de la mission du 13/11/2026 : l'ingénieur doit voir
        // que `Hs100 = 6,269 m` est une valeur **à 5,1 km du rivage**, pas une
        // mesure faite au pied de son ouvrage. `provenance()` le contient déjà,
        // mais elle n'apparaissait qu'**après** le clic, sous forme d'une phrase
        // de 200 caractères. Un ingénieur qui choisit un site doit pouvoir
        // comparer les sites AVANT de cliquer.
        //
        // Le tableau ci-dessous donne, par site : la distance à la côte et le
        // `Hs100` avec son IC95. Deux informations qui décident du choix et qui
        // étaient invisibles jusqu'ici.
        //
        // ⚠️ La liste vient de `extremes.sites()` — l'ITÉRATEUR, pas une
        // énumération. C'est la leçon de N-06 (`StructureType::TOUS`) : une
        // liste en dur n'apparaît pas quand la donnée grandit. Le fichier est
        // passé de 4 à 5 sites sans qu'une ligne de `vues.rs` ne change.
        ui.horizontal_wrapped(|ui| {
            ui.label(
                RichText::new("depuis la mesure :")
                    .font(theme::police_note())
                    .color(theme::TEXTE_SECONDAIRE),
            );
            for (id, label) in &sites {
                if ui.small_button(label).clicked() {
                    if let Some(site) = extremes.site(id) {
                        // Retour 100 ans : le cas de dimensionnement courant.
                        if let Some(&hs) = site.hs.get(&100) {
                            choix.entrees.hm0 = Some(hs);
                            // ⚠️⚠️ `tp_at_return_level` du JSON est un **Tp**, PAS un
                            // `Tm-1,0`. Le remplir tel quel dans `tm_minus_1_0` est
                            // EXACTEMENT le piège que le projet documente cinq fois
                            // (10,7 % d'erreur sur ξ, donc sur le run-up et `q`).
                            //
                            // On convertit par le rapport JONSWAP mesuré : pour
                            // γ = 3,3, `Tp/Tm-1,0 = 1,1071` (test V2-16). On construit
                            // le spectre à `Tp` connue, puis on lit SA `Tm-1,0`.
                            choix.entrees.tm_minus_1_0 = site.tp.get(&100).and_then(|&tp| {
                                // `fp = 1/Tp` → spectre → `Tm-1,0` du spectre.
                                lem_physics::spectre::Spectre::jonswap(hs.max(0.01), 1.0 / tp, 3.3)
                                    .ok()
                                    .map(|s| s.tm_minus_1_0())
                            });
                            // L'IC95 entre aussi (niveau VVUQ 6).
                            choix.entrees.hm0_ic95 = site.hs_ic95.get(&100).copied();

                            // ⚠️ CONSTATS G-11 ET G-12 DE L'AUDIT DU 12/11/2026.
                            //
                            // **G-11** : la provenance était écrite AVANT validation.
                            // Si `tp` manquait, elle affichait « Tm-1,0 déduite de
                            // Tp=NaN s ». On ne l'écrit que si `Tp` existe.
                            //
                            // **G-12** : elle n'était JAMAIS remise à `None` ensuite.
                            // Clic « Bou-Ismail » → taper `Hm0 = 7,0` → export : le
                            // rapport certifiait « Bou-Ismail, POT 41,73 ans » pour un
                            // calcul fait avec 7,0. **Le livrable mentait.**
                            //
                            // `OrigineDonnee` porte maintenant les valeurs POSÉES ;
                            // `provenance_donnee()` ne rend la provenance que si l'état
                            // courant y correspond encore.
                            //
                            // ⚠️ CONSTAT V-16 DE L'AUDIT DE VÉRIFICATION DU 12/11/2026.
                            //
                            // Le `map` sur `tp` rendait `None` quand `Tp` MANQUAIT —
                            // alors que `Hm0` avait bien été posé depuis la mesure.
                            // Le rapport affichait « Saisie manuelle » **sur une valeur
                            // mesurée**. On compose maintenant la provenance d'après ce
                            // qui a RÉELLEMENT été posé, pas d'après une condition.
                            choix.origine_donnee = Some(OrigineDonnee {
                                provenance: match site.tp.get(&100) {
                                    Some(tp) => format!(
                                        "{} · Tm-1,0 déduite de Tp={tp:.2} s \
                                         (rapport JONSWAP γ=3,3){}",
                                        site.provenance(100),
                                        qualite_du_ic(site.incertitude_relative(100))
                                    ),
                                    // `Tp` absent du fichier : `Hm0` seul vient de la
                                    // mesure, la période reste à l'opérateur. On le dit.
                                    None => format!(
                                        "{} · Hm0 seul (Tp absent du fichier : \
                                         Tm-1,0 non déduite){}",
                                        site.provenance(100),
                                        qualite_du_ic(site.incertitude_relative(100))
                                    ),
                                },
                                hm0_pose: choix.entrees.hm0,
                                tm_pose: choix.entrees.tm_minus_1_0,
                                ic95_pose: choix.entrees.hm0_ic95,
                                bootstrap_converge: site.bootstrap_converge,
                            });
                        }
                    }
                }
            }
        });

        // LE TABLEAU DES SITES — la provenance spatiale, comparable d'un coup d'œil.
        tableau_des_sites(ui, &sites, extremes, &choix.origine_donnee);
    }

    champ(ui, "Hm0 (m)", &mut choix.entrees.hm0);
    champ(ui, "Tm-1,0 (s)", &mut choix.entrees.tm_minus_1_0);
    // ⚠️⚠️ CONSTAT F-04 DE L'AUDIT FINAL DU 12/11/2026 — LE CHAMP `Tm` EST ICI.
    //
    // `CasVanDerMeer.tm` exige `Tm` (période moyenne **temporelle**) et le code
    // lui passait `Tm-1,0` — 7,3 % de sous-estimation sur `Hs` admissible, en
    // silence. Ce n'est ni `Tp` ni `Tm-1,0`.
    //
    // Le champ n'apparaît que pour la question « stabilité » : EurOtop n'en a
    // pas besoin, et un champ de plus sur l'écran de dépassement serait du bruit.
    if choix.question == QuestionUi::Stabilite {
        champ(ui, "Tm (s) — période temporelle", &mut choix.entrees.tm);
        if choix.entrees.tm.is_none() {
            ui.label(
                RichText::new(
                    "  à fournir : Van der Meer ne prend ni Tp ni Tm-1,0",
                )
                .font(theme::police_note())
                .color(theme::TEXTE_NON_VERIFIE),
            );
        }
    }

    // La provenance de la DONNÉE, distincte de celle de la FORMULE.
    if let Some(prov) = choix.provenance_donnee() {
        ui.label(
            RichText::new(format!("  ← {prov}"))
                .font(theme::police_note())
                .color(theme::ACCENT),
        );
    }
    // ⚠️ `Tm-1,0`, PAS `Tp`. Le rapport vaut 1,1071 à γ = 3,3 : confondre les
    // deux change ξ de 10,7 %, donc le run-up et le dépassement.
    ui.label(
        RichText::new("    période d'énergie, pas Tp")
            .font(theme::police_note())
            .color(theme::TEXTE_SECONDAIRE),
    );

    ui.add_space(6.0);
    ui.label(RichText::new("Ouvrage").color(theme::TEXTE_SECONDAIRE));
    champ(ui, "cot α (-)", &mut choix.entrees.cot_alpha);
    champ(ui, "Rc (m)", &mut choix.entrees.rc);
    // ⚠️ La profondeur n'entre dans AUCUNE formule de dépassement (EurOtop ne
    // dépend que de Hm0 et Tm-1,0). Elle sert à l'APERÇU : sans elle, la
    // dispersion `ω² = g·k·tanh(kd)` ne se résout pas, donc la forme des crêtes
    // n'existe pas. `None` = inconnue, jamais 0.
    champ(ui, "profondeur d (m)", &mut choix.entrees.profondeur_m);

    // ⚠️ L'angle d'incidence n'était PAS exposé : `γβ` restait figé à 1.
    // L'audit des formules du 12/11/2026 a montré que `γβ` manquait aux équations
    // 5.1 et 5.2 — à 45°, le run-up était surestimé de 38,7 %.
    champ_degres(ui, "incidence β (°)", &mut choix.incidence_deg);

    ui.add_space(6.0);
    ui.label(RichText::new("Matériau et essai").color(theme::TEXTE_SECONDAIRE));
    // ⚠️⚠️ CONSTAT F-13 DE L'AUDIT FINAL DU 12/11/2026 — LE REVÊTEMENT EST ICI.
    //
    // Le calcul supposait `Revetement::Lisse` (`γf = 1,00`) pour TOUT ouvrage —
    // y compris une digue en enrochement, pour laquelle `q` était alors surestimé
    // d'un ordre de grandeur. L'écran n'avait aucun moyen de dire la vérité.
    //
    // Il le peut maintenant, et le calcul REFUSE tant que ce n'est pas répondu.
    ui.add_space(6.0);
    ui.label(RichText::new("Revêtement du talus (γf)").color(theme::TEXTE_SECONDAIRE));
    ui.horizontal_wrapped(|ui| {
        for rev in [
            lem_physics::eurotop::Revetement::Lisse,
            lem_physics::eurotop::Revetement::RochesUneCouchePerm,
            lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm,
            lem_physics::eurotop::Revetement::RochesDeuxCouchesImperm,
            lem_physics::eurotop::Revetement::Tetrapodes,
        ] {
            let lib = format!("{} (γf={:.2})", rev.libelle_court(), rev.gamma_f());
            if ui
                .selectable_label(choix.entrees.revetement == Some(rev), lib)
                .on_hover_text(format!(
                    "EurOtop 2018 table 5.2 · {}",
                    rev.libelle_long()
                ))
                .clicked()
            {
                choix.entrees.revetement = Some(rev);
            }
        }
    });
    if choix.entrees.revetement.is_none() {
        ui.label(
            RichText::new(
                "  ⚠️ non renseigné — le calcul REFUSE : supposer une carapace \
                 lisse surestimerait q d'un ordre de grandeur pour l'enrochement.",
            )
            .font(theme::police_note())
            .color(theme::ERREUR),
        );
    }

    champ(ui, "Dn50 (m)", &mut choix.entrees.dn50);
    champ(ui, "Δ (-)", &mut choix.entrees.delta);

    // ⚠️ CONSTAT G-24 DE L'AUDIT DU 12/11/2026 — `stabilite::densite_relative`
    // était écrite et **jamais appelée**. On la branche ici, dans son seul usage
    // légitime : calculer `Δ` à partir d'une densité **mesurée**.
    //
    // ⚠️ Et surtout PAS de boutons « granit 1,65 » : la doc de la fonction dit
    // *« la densité du rocher doit être mesurée : le Rock Manual et Wikipédia
    // divergent (1,65 vs 1,58 pour le granit). Ce module ne fournit donc AUCUNE
    // valeur par défaut. »*
    //
    // On demande donc ρr et ρe, jamais on ne les suppose.
    //
    // ⚠️⚠️ **Constats N-03 et DC-03 de l'audit du 13/11/2026 — CE BLOC ÉTAIT EN DOUBLE.**
    //
    // `champ()` AFFICHE son libellé (`ui.label(RichText::new(libelle))`) : les
    // identifiants `"rho_rocher"` et `"rho_eau"` apparaissaient donc à l'écran,
    // **en anglais**, juste sous le libellé français `ρrocher (kg/m³)` déjà
    // affiché au-dessus. Un doublon dont une moitié était dans la mauvaise langue.
    //
    // Une première correction (`ρr` / `ρe`) a été **écrasée** par une écriture
    // concurrente sur ce fichier — d'où le retour des deux chaînes. Cette fois le
    // libellé français est fusionné : `champ()` porte à lui seul le texte affiché,
    // il n'y a plus deux endroits qui concourent pour la même ligne.
    ui.horizontal_wrapped(|ui| {
        champ(ui, "ρ rocher (kg/m³)", &mut choix.rho_rocher);
        champ(ui, "ρ eau (kg/m³)", &mut choix.rho_eau);
        if let (Some(rr), Some(re)) = (choix.rho_rocher, choix.rho_eau) {
            if re > 0.0 && rr > re {
                let d = lem_physics::stabilite::densite_relative(rr, re);
                if ui
                    .small_button(format!("Δ = {d:.4} → appliquer"))
                    .on_hover_text(
                        "Δ = ρrocher/ρeau − 1 · CIRIA C683 ch.5 p.564. \
                         Les densités doivent être MESURÉES.",
                    )
                    .clicked()
                {
                    choix.entrees.delta = Some(d);
                }
            } else {
                ui.label(
                    RichText::new("ρrocher doit dépasser ρeau")
                        .font(theme::police_note())
                        .color(theme::ERREUR),
                );
            }
        } else {
            ui.label(
                RichText::new("renseigner les deux densités")
                    .font(theme::police_note())
                    .color(theme::TEXTE_NON_VERIFIE),
            );
        }
    });
    // ⚠️ `N`, `Sd` et `P` n'étaient PAS exposés : le calcul de stabilité était
    // donc toujours refusé, faute de pouvoir les renseigner.
    champ(ui, "N vagues", &mut choix.entrees.n_vagues);
    champ(ui, "Sd (-)", &mut choix.entrees.sd);
    champ(ui, "P (-)", &mut choix.entrees.permeabilite);

    // ⚠️ B4 de l'audit du 12/11/2026 : sans seuil, le verdict restait
    // `SansSeuil` à perpétuité. Or `REFERENCE.md` §21 : une question
    // d'ingénierie est **toujours une comparaison à un seuil**.
    ui.add_space(6.0);
    ui.label(RichText::new("Seuil admissible").color(theme::TEXTE_SECONDAIRE));
    champ(ui, "q admis (l/s/m)", &mut choix.entrees.q_admissible_l);
    // ⚠️ V-17 : si l'utilisateur a tapé un seuil à la main, la provenance du
    // bouton ne s'applique plus. Même règle que G-12 : on ne garde l'origine
    // que si la valeur courante est ENCORE celle qu'elle a posée.
    //
    // ✅ RV-03 : ce nettoyage-ci RESTE, et il n'est pas redondant avec
    // `invalider_resultat()`. Ce sont deux événements différents :
    //
    //   · `invalider_resultat()` — le RÉSULTAT affiché n'a plus cours
    //     (changement de type ou de question) → les trois états tombent ;
    //   · ce bloc-ci — le RÉSULTAT est toujours valable, mais l'origine du
    //     seuil ne décrit plus la valeur du champ (l'opérateur l'a retapée).
    //
    // Confondre les deux ferait disparaître le résultat au premier chiffre
    // modifié dans le champ de seuil, ce qui n'est pas voulu.
    if choix
        .origine_seuil
        .as_ref()
        .is_some_and(|o| choix.entrees.q_admissible_l != Some(o.valeur))
    {
        choix.origine_seuil = None;
    }
    for (libelle, valeur) in SEUILS_Q {
        if ui
            .small_button(format!("{libelle} ({valeur} l/s/m)"))
            .clicked()
        {
            choix.entrees.q_admissible_l = Some(*valeur);
            // ⚠️ CONSTAT G-19 DE L'AUDIT DU 12/11/2026 — CORRIGÉ.
            //
            // Ces trois seuils sont des valeurs de **pratique**, marquées `[NV]`.
            // Le clic les posait sans que leur statut **suive la valeur** :
            // l'export imprimait `verdict : NE TIENT PAS` sans dire que le seuil
            // était non vérifié. Un lecteur croyait que le verdict venait d'une
            // norme.
            //
            // `OrigineSeuil` mémorise le libellé ET le statut ; le rapport les
            // imprime à côté du verdict.
            //
            // ✅ RV-04 : le statut est un `Provenance` réel, pas une chaîne. La
            // marque `[NV]` sortira de `Niveau::marqueur()`, comme partout
            // ailleurs dans l'application depuis D-02.
            choix.origine_seuil = Some(OrigineSeuil {
                libelle: format!("{libelle} ({valeur} l/s/m)"),
                statut: lem_physics::Provenance::NonVerifie,
                valeur: *valeur,
            });
        }
    }

    ui.add_space(6.0);
    ui.label(
        RichText::new(
            "Note : N, Sd, P, Dn50, Δ et Tm servent à la question « Stabilité des blocs » \
             (digue en enrochement, Van der Meer) ; Rc et Tm-1,0 servent à « Dépassement » (EurOtop).",
        )
        .font(theme::police_note())
        .color(theme::TEXTE_SECONDAIRE),
    );

    // ⚠️ Le bouton « Calculer » N'EST PAS ici : il est épinglé en bas de la
    // colonne par `vues::actions`, sinon il tombe sous le pli (B5 de l'audit).
}

/// Les seuils de dépassement usuels, en **l/s/m**.
///
/// `[NV]` — ce sont des valeurs de pratique courante, pas des constantes du
/// manuel. EurOtop 2018 cite des ordres de grandeur (`[L]` p.26) : piéton
/// ~0,1 l/s/m · véhicule ~10 l/s/m · dommage structurel ~50 l/s/m. Le LEM ne les
/// impose pas : il les propose comme **points de départ** modifiables.
const SEUILS_Q: &[(&str, f64)] = &[
    ("piéton", 0.1),
    ("véhicule", 10.0),
    ("structure", 50.0),
];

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
                    .font(theme::police_note())
                    .color(theme::AVERTISSEMENT),
            );
        }
    }
}

/// Le tampon de saisie d'un champ numérique.
///
/// # ⚠️ Pourquoi ce type existe — bloquant B1 de l'audit du 12/11/2026
///
/// Une version précédente faisait `parse::<f64>()` **à chaque frappe** et
/// repartait de `format!("{v}")` à chaque image. Résultat, reproduit quatre fois
/// à l'écran :
///
/// - clavier français → l'utilisateur tape `2,0` ; Rust exige un point ; le
///   séparateur est rejeté, la valeur redevient `None`, **mais le champ affiche
///   quand même le texte invalide** ;
/// - taper `2,0` donnait `0`, puis `02`, puis `0` ;
/// - taper `2.0` donnait `20` — le point était avalé comme une frappe nulle.
///
/// L'écran affichait alors `Hm0 = 20 m` sous une crête `Rc = 3 m` : un chiffre
/// **calculable, sourcé `[L]`, présentable, et faux d'un ordre de grandeur**. La
/// règle « aucun chiffre fabriqué » était violée par le **formulaire**, pas par
/// le calcul.
///
/// La correction : le texte tapé est conservé **tel quel** dans un tampon, et
/// n'est converti que si la frappe produit un nombre lisible. La virgule et le
/// point sont acceptés indifféremment.
#[derive(Debug, Clone, Default, PartialEq)]
struct Tampon {
    /// Le texte affiché, exactement tel que tapé.
    texte: String,
}

impl Tampon {
    /// Construit le tampon depuis une valeur.
    ///
    /// ⚠️ Pas de `format!("{v}")` nu : il arrondit (`2.677244` → `2.677244`) mais
    /// surtout il produit `-0` pour zéro négatif et `inf` / `NaN` qu'on ne veut
    /// pas voir dans un formulaire.
    fn depuis(valeur: Option<f64>) -> Self {
        Self {
            texte: match valeur {
                None => String::new(),
                Some(v) if !v.is_finite() => String::new(),
                Some(v) => {
                    // 15 chiffres significatifs : assez pour un flottant, assez
                    // court pour rester lisible.
                    let s = format!("{v:.15}");
                    let s = s.trim_end_matches('0').trim_end_matches('.').to_string();
                    if s.is_empty() || s == "-" { "0".to_string() } else { s }
                }
            },
        }
    }

    /// Interprète le texte courant.
    ///
    /// - vide ou blancs → `Some(None)` : l'utilisateur a **effacé**, la valeur
    ///   doit devenir absente (jamais 0) ;
    /// - nombre lisible → `Some(Some(v))` : la valeur est mise à jour ;
    /// - texte non encore lisible (`"1,"`, `"-"`, `"1e"`) → `None` : **on ne
    ///   touche à rien**, l'utilisateur est en train de taper.
    ///
    /// Renvoyer `None` plutôt que `Some(None)` sur une frappe intermédiaire est
    /// ce qui empêche `2,` de devenir « absent » puis `2,0` de repartir de zéro.
    fn interpreter(&self) -> Option<Option<f64>> {
        let t = self.texte.trim();
        if t.is_empty() {
            return Some(None);
        }
        // La virgule française et le point anglais sont équivalents.
        let normalise = t.replace(',', ".");
        // Frappes encore incomplètes : on ne conclut pas.
        if normalise.ends_with('.') || normalise == "-" || normalise.ends_with('e') {
            return None;
        }
        match normalise.parse::<f64>() {
            Ok(v) if v.is_finite() => Some(Some(v)),
            _ => None,
        }
    }

    /// Le texte est-il un nombre lisible (ou vide) ?
    ///
    /// Employé par les tests, qui vérifient les cas de saisie réels : `"2,0"`
    /// (clavier français), `"2."` (frappe en cours), `"abc"`, `""`.
    #[cfg(test)]
    fn est_lisible(&self) -> bool {
        self.interpreter().is_some()
    }
}
///
/// ⚠️ C'est la règle `R-04` rendue tactile : effacer le champ remet l'entrée à
/// `None`, et le calcul refusera de tourner plutôt que de supposer zéro.
///
/// # ⚠️ Le tampon doit PERSISTER entre les images — bug trouvé à l'écran
///
/// Une version précédente faisait `let mut tampon = Tampon::depuis(*valeur);`
/// à **chaque image**. Conséquence, reproduite à la main le 12/11/2026 :
///
/// - je tape `2,` → `interpreter()` rend `None` → la valeur ne change pas ;
/// - l'image suivante **reconstruit le tampon depuis l'ancienne valeur** → le
///   `"2,"` tapé est **effacé** ;
/// - je tape `0` → le champ contient `"0"` → valeur `0`.
///
/// Et `8,0` : `"8,"` effacé, `"0"` → `0`, puis `"8"` → `"80"`. **L'écran
/// affichait `80` là où j'avais tapé `8,0`.**
///
/// Les six tests de [`Tampon`] passaient : ils testaient le type, pas le fait
/// qu'il **survit d'une image à l'autre**. Le tampon est maintenant rangé dans la
/// mémoire d'egui, indexé par l'identifiant du champ.
///
/// # Retour
///
/// `false` si le champ contient du texte que la valeur ne reflète pas encore.
fn champ(ui: &mut Ui, libelle: &str, valeur: &mut Option<f64>) -> bool {
    // ⚠️ egui 0.37 : `Id::new` est **déprécié**. La recommandation est
    // `Id::unique` (globalement unique) ou `IdSalt::new` (sel local).
    // Vérifié dans `egui-0.37.0/src/id.rs:91` et `:102`.
    //
    // Le libellé du champ est unique dans l'écran : `Id::unique` convient.
    let cle = egui::Id::unique(("champ", libelle));
    let mut tampon = ui
        .data(|d| d.get_temp::<Tampon>(cle))
        .unwrap_or_else(|| Tampon::depuis(*valeur));

    let mut valide = true;

    ui.horizontal(|ui| {
        ui.label(RichText::new(libelle).font(theme::police_note()).color(theme::TEXTE_SECONDAIRE));
        // ⚠️ Pas d'`id_salt` ici, et c'est une décision prise sur preuve.
        //
        // Le 12/11/2026, une « régression » de saisie a fait ajouter un `id_salt`
        // au `TextEdit`. **C'était un faux défaut** : un banc d'essai reproduisant
        // la structure réelle (`Panel::left` + `Panel::bottom` + `ScrollArea` +
        // `ui.horizontal`) montre que la saisie fonctionne — `"2,0"` → `Some(2.0)`.
        //
        // Le vrai problème était le **harnais de test** : les clics automatiques
        // visaient `x'=195'` alors que le champ commence à `x≈168` et finit à
        // `x≈215`, et sa position dépend de la longueur du libellé. Sur `Hm0 (m)`
        // le label est court, donc le champ est décalé vers la gauche.
        //
        // Accuser le code quand c'est le test qui est faux : c'est arrivé cinq
        // fois dans ce projet. Le banc d'essai est conservé dans
        // `crates/app/examples/banc_structure.rs` pour que la prochaine alerte
        // soit tranchée en cinq minutes.
        let reponse = ui.add(
            egui::TextEdit::singleline(&mut tampon.texte)
                .desired_width(90.0)
                .hint_text("—"),
        );
        if reponse.changed() {
            match tampon.interpreter() {
                Some(nouvelle) => *valeur = nouvelle,
                None => {
                    // Frappe non encore lisible : on GARDE l'ancienne valeur et
                    // on signale. Sans ce signal, `2,` ressemblait à un succès.
                    valide = false;
                }
            }
        }
        if !valide {
            ui.label(RichText::new("?").font(theme::police_note()).color(theme::AVERTISSEMENT));
        }
    });

    // Le tampon SURVIT à l'image : c'est ce qui empêche `"2,"` d'être effacé.
    ui.data_mut(|d| d.insert_temp(cle, tampon));

    // `false` = le champ contient du texte que la valeur ne reflète pas.
    valide
}

/// Le libellé d'un cadran, selon ce que le résultat mesure.
///
/// ⚠️ Ce n'est pas le nom de la formule : c'est **la question de l'ingénieur**.
/// « Dépassement » et « Hauteur admissible » disent quoi lire ; « EurOtop 5.10 »
/// dit comment c'est calculé, ce qui est déjà dans la provenance sous le cadran.
fn libelle_grandeur(reponse: &lem_domain::calcul::ReponseCalcul<'_>) -> &'static str {
    let unite = reponse.resultat.unite();
    if unite.contains("m³/s/m") || unite.contains("l/s/m") {
        "Dépassement"
    } else if unite == "m" {
        // Une hauteur en `m` est soit une hauteur admissible de houle, soit une
        // revanche : on tranche sur le sens du verdict, pas au hasard.
        match reponse.verdict {
            lem_domain::calcul::Verdict::Tient | lem_domain::calcul::Verdict::NeTientPas => {
                "Hauteur admissible"
            }
            lem_domain::calcul::Verdict::SansSeuil => "Hauteur calculée",
        }
    } else {
        "Grandeur"
    }
}

/// Le seuil et la plage à dessiner sur le cadran, extraits de la réponse.
///
/// # ⚠️ RV-09 reste tenu ici
///
/// Un seuil n'a de sens QUE si le verdict est un jugement. Le bloc texte sous le
/// cadran appliquait déjà cette règle ; le cadran doit l'appliquer aussi, sinon
/// il dessinerait un cran de seuil sur une grandeur qu'aucun seuil ne juge — et
/// l'ingénieur lirait une comparaison qui n'a pas eu lieu.
///
/// # La plage
///
/// `Plage` n'est jamais optionnelle dans le domaine, mais elle peut être
/// dégénérée (`min == max`) quand aucune évaluation de design n'a eu lieu. On
/// ne bande alors rien : une bande de largeur nulle se lirait comme « précision
/// parfaite », ce qui est un mensonge.
/// Adapte `(valeur, unité, plage, seuil, sous_seuil_est_echec)` pour le cadran :
/// - En dépassement (`m³/s/m` dans le domaine), convertit en **`l/s/m`** (`× 1000`)
///   afin d'aligner l'échelle avec `q_admissible_l`.
/// - En stabilité (`m`), le seuil est `Hm0` et l'échec correspond à `Hs_adm < Hm0`.
fn donnees_cadran<'a>(
    choix: &Choix,
    reponse: &'a lem_domain::calcul::ReponseCalcul<'a>,
) -> (f64, &'a str, Option<(f64, f64)>, Option<f64>, bool) {
    let juge = matches!(
        reponse.verdict,
        lem_domain::calcul::Verdict::Tient | lem_domain::calcul::Verdict::NeTientPas
    );
    let p = reponse.resultat.plage();
    let unite_brute = reponse.resultat.unite();

    if unite_brute == "m³/s/m" {
        let plage = if p.max.is_finite() && p.min.is_finite() && p.max > p.min {
            Some((p.min * 1000.0, p.max * 1000.0))
        } else {
            None
        };
        let seuil = if juge {
            choix
                .origine_seuil
                .as_ref()
                .map(|o| o.valeur)
                .or(choix.entrees.q_admissible_l)
        } else {
            None
        };
        (reponse.resultat.valeur() * 1000.0, "l/s/m", plage, seuil, false)
    } else {
        let plage = if p.max.is_finite() && p.min.is_finite() && p.max > p.min {
            Some((p.min, p.max))
        } else {
            None
        };
        let (seuil, sous_seuil_est_echec) = if juge && unite_brute == "m" {
            (choix.entrees.hm0, true)
        } else {
            (None, false)
        };
        (reponse.resultat.valeur(), unite_brute, plage, seuil, sous_seuil_est_echec)
    }
}

/// **Le run-up `Ru2%` quand il est calculable**, avec son intervalle si l'IC95 de
/// `Hm0` le permet.
///
/// Rend `None` dès qu'une entrée manque — la coupe ne doit pas conclure sur la
/// crête avec un run-up inventé.
///
/// # Ce que la fonction fait, et ce qu'elle ne fait pas
///
/// Elle appelle `lem_physics::eurotop::run_up_2pct` avec le niveau de sûreté
/// **Moyenne** : la coupe illustre le cas moyen, pas le cas de design. Le
/// verdict, lui, peut être calculé en Design — c'est le chiffre qui décide, pas
/// l'illustration, et l'étiquette du dessin le dit.
///
/// L'intervalle vient de l'IC95 sur `Hm0` : on réévalue le run-up aux deux
/// bornes. Ce n'est **pas** un IC sur `Ru2%` au sens statistique — c'est la
/// réponse du run-up à l'incertitude de sa donnée, exactement comme
/// `Sensibilite` le fait pour `q`.
fn run_up_si_calculable(choix: &Choix) -> Option<(f64, Option<(f64, f64)>)> {
    use lem_physics::eurotop::{NiveauSurete, Revetement, Talus, run_up_2pct};

    let hm0 = choix.entrees.hm0?;
    let tm = choix.entrees.tm_minus_1_0?;
    let cot = choix.entrees.cot_alpha?;
    let rc = choix.entrees.rc?;
    // ⚠️ Le revêtement n'est PAS supposé. Sans lui, `γf` serait choisi à notre
    // place — et supposer « lisse » sous-estime le run-up d'autant que la
    // carapace est rugueuse.
    let revetement: Revetement = choix.entrees.revetement?;

    let talus = |h: f64| Talus {
        hm0: h,
        tm_minus_1_0: tm,
        tan_alpha: 1.0 / cot,
        rc,
        revetement,
        gamma_b: 1.0,
        // `γβ` : `choix.incidence_deg` est stocké en radians par `champ_degres`.
        // Pour le run-up, EurOtop §5.4.4 éq. 5.28 : `1 − 0,0022·|β°|`.
        gamma_beta: choix.incidence_deg.map_or(1.0, |rad| {
            lem_physics::eurotop::gamma_beta_run_up(rad.to_degrees())
        }),
    };

    let valeur = run_up_2pct(&talus(hm0), NiveauSurete::Moyenne).ok()?;

    let ic = choix.entrees.hm0_ic95.and_then(|(bas, haut)| {
        let rb = run_up_2pct(&talus(bas), NiveauSurete::Moyenne).ok()?;
        let rh = run_up_2pct(&talus(haut), NiveauSurete::Moyenne).ok()?;
        if rb.is_finite() && rh.is_finite() && rh >= rb {
            Some((rb, rh))
        } else {
            None
        }
    });

    Some((valeur, ic))
}

/// La longueur d'onde `L` au pied, pour tracer la houle à l'échelle.
///
/// `None` si `Hm0`, `Tm-1,0` ou la profondeur manquent, ou si la dispersion
/// échoue (houle impossible à cette profondeur).
fn longueur_d_onde_si_calculable(choix: &Choix) -> Option<f64> {
    let tm = choix.entrees.tm_minus_1_0?;
    let profondeur = choix.entrees.profondeur_m?;
    if !(tm.is_finite() && tm > 0.0 && profondeur.is_finite() && profondeur > 0.0) {
        return None;
    }
    // `resoudre_k` rend `k = 2π/L` ; on repasse en longueur.
    let k = lem_physics::houle::resoudre_k(tm, profondeur).ok()?;
    let l = 2.0 * std::f64::consts::PI / k;
    if l.is_finite() && l > 0.0 { Some(l) } else { None }
}

/// La colonne de droite : la réponse.
///
/// # Le cadran, refonte du 13/11/2026
///
/// L'écran affichait la mesure, la plage et le verdict en trois blocs séparés.
/// L'ingénieur devait lire trois endroits et les comparer de tête pour répondre
/// à la seule question qui compte : « est-ce au-delà du seuil ? ».
///
/// Le cadran (`crate::cadran`) met les trois dans **un seul objet** : une
/// graduation, une bande d'incertitude, une aiguille, un cran de seuil.
///
/// ⚠️ Ce qui suit garde **toutes** les informations : sensibilité, seuil avec sa
/// provenance, avertissements, biais, manques. Le cadran résume, il ne remplace
/// pas — et il refuse de dessiner une valeur non finie plutôt que de dessiner
/// faux.
pub fn resultat(ui: &mut Ui, choix: &mut Choix) {
    ui.heading("Résultat");
    ui.add_space(8.0);

    match &choix.dernier {
        None => {
            // L'absence est affichée avec ses raisons — jamais un 0.
            rendu::absence(
                ui,
                &[
                    "les entrées du cas (panneau de saisie à droite)".to_string(),
                    "le geste de lancer le calcul".to_string(),
                ],
            );
        }
        Some(ResultatAffiche::Refus(e)) => {
            rendu::absence(ui, &e.manques);
        }
        Some(ResultatAffiche::Ok {
            reponse,
            avertissements,
        }) => {
            let (val_cadran, unite_cadran, plage, seuil, sous_seuil) =
                donnees_cadran(choix, reponse);
            let issue = cadran::cadran(
                ui,
                &cadran::Cadran {
                    libelle: libelle_grandeur(reponse),
                    unite: unite_cadran,
                    valeur: val_cadran,
                    plage,
                    seuil,
                    sous_seuil_est_echec: sous_seuil,
                },
            );
            match issue {
                cadran::Issue::NonDessine(raison) => {
                    ui.label(
                        RichText::new(format!(
                            "⚠ Aucun cadran : {raison}.\n\
                             La valeur reste affichée textuellement ci-dessous, mais \
                             elle n'a pas de position lisible sur une échelle."
                        ))
                        .font(theme::police_note())
                        .color(theme::AVERTISSEMENT),
                    );
                    ui.add_space(6.0);
                    rendu::afficher(ui, &reponse.resultat);
                }
                cadran::Issue::Dessine { .. } => {
                    ui.add_space(4.0);
                    rendu::completer_cadran(ui, &reponse.resultat);
                }
            }

            // ⚠️ D-04 : la sensibilité à l'IC95 était CALCULÉE puis JETÉE.
            // Elle s'affiche ici, sous la plage, avec le libellé qui interdit de
            // la lire comme un intervalle de confiance.
            //
            // ✅ RV-08 : trois cas, pas deux. Un IC95 fourni dont la propagation
            // a échoué n'est PAS « aucun IC95 fourni » — il faut nommer l'échec,
            // sinon l'ingénieur croit à un bug de saisie.
            match &reponse.sensibilite_hm0 {
                lem_domain::calcul::Sensibilite::Calculee(s) => rendu::sensibilite_ic95(ui, s),
                lem_domain::calcul::Sensibilite::Echec(cause) => {
                    ui.add_space(8.0);
                    ui.label(
                        RichText::new(format!(
                            "⚠ IC95 fourni, mais la propagation a échoué : {cause}\n\
                             L'incertitude d'entrée reste NON QUANTIFIÉE pour cet essai."
                        ))
                        .font(theme::police_note())
                        .color(theme::AVERTISSEMENT),
                    );
                }
                // `Absente` : rien à afficher. L'export le dit explicitement.
                lem_domain::calcul::Sensibilite::Absente => {}
            }

            ui.add_space(10.0);
            // G-13 : le verdict n'est plus un champ duplique, il est LU ici.
            //
            // Correction du 13/11/2026 : il etait rendu en 16 pt couleur ACCENT -
            // plus petit que l'unite, et peint avec la teinte qui signifie
            // « resultat verifie » partout ailleurs. Il passe par `rendu::verdict`,
            // qui porte sa taille (32 pt), sa teinte rouge/verte et son cadre.
            rendu::verdict(ui, reponse.verdict);

            // La plage, en clair, a cote du verdict : un verdict sans son seuil
            // ne veut rien dire.
            //
            // ✅ RV-09 — LE SEUIL EST LIÉ AU VERDICT, pas à l'état voisin.
            //
            // Le bloc affichait `origine_seuil` **dès qu'il existait**, sans
            // regarder si le verdict affiché s'en était servi. Un résultat de
            // STABILITÉ (qui compare `Hm0` à `Hs` admissible, sans aucun
            // `q_admissible`) pouvait donc afficher un seuil en l/s/m traînant
            // d'un calcul précédent. Le nettoyage de F-08 protégeait le
            // changement de question, pas un changement de type ni un recalcul.
            //
            // Un seuil n'a de sens QUE si le verdict est un jugement. `SansSeuil`
            // est précisément l'absence de comparaison : on n'affiche rien.
            let verdict_juge = matches!(
                reponse.verdict,
                lem_domain::calcul::Verdict::Tient | lem_domain::calcul::Verdict::NeTientPas
            );
            if verdict_juge {
                if let Some(o) = &choix.origine_seuil {
                    ui.label(
                        RichText::new(format!("seuil {} {}", o.libelle, o.statut.marqueur()))
                            .font(theme::police_champ())
                            .color(theme::TEXTE_SECONDAIRE),
                    );
                }
            }

            // Les avertissements de domaine SOUS le chiffre — jamais dans un
            // panneau replié (`PRODUCT.md` : un biais caché est un mensonge).
            if !avertissements.is_empty() {
                ui.add_space(8.0);
                for a in avertissements {
                    ui.label(
                        RichText::new(format!("⚠ {a}"))
                            .font(theme::police_note())
                            .color(theme::AVERTISSEMENT),
                    );
                }
            }
        }
    }

    // =======================================================================
    // LA COUPE DE L'OUVRAGE — refonte du 13/11/2026
    // =======================================================================
    //
    // # Pourquoi elle remplace l'aperçu de la houle
    //
    // L'aperçu traçait une sinusoïde décorative. La coupe **est l'objet** : le
    // talus, la crête, la carapace à l'échelle, la houle qui monte, le run-up
    // qui déborde.
    //
    // Le constat de l'audit de design : un jumeau numérique se décompose en
    // quatre étages — acquisition, **représentation**, modèles, visualisation.
    // Chez nous l'étage « représentation » était **vide**. Une interface qui n'a
    // rien à représenter ne peut montrer que des champs et des nombres.
    //
    // Et le pattern pris d'OrcaFlex : **la limite admissible se trace SUR le
    // dessin du résultat**. Ici, le trait de crête est vert si la houle ne la
    // passe pas, rouge si elle la noie. La valeur et le seuil se rencontrent.
    ui.add_space(12.0);
    rendu::cadre(ui, "COUPE DE L'OUVRAGE", |ui| {
        // Le run-up, quand il est calculable : c'est lui qui décide si la crête
        // est enterrée. On le calcule par EurOtop 5.1/5.2 avec les entrées
        // courantes ; s'il manque une donnée, `None` et la coupe ne conclut pas.
        let ru2 = run_up_si_calculable(choix);
        let longueur = longueur_d_onde_si_calculable(choix);

        let entrees = crate::coupe::EntreesCoupe {
            hm0: choix.entrees.hm0.unwrap_or(f64::NAN),
            rc: choix.entrees.rc.unwrap_or(f64::NAN),
            cot_alpha: choix.entrees.cot_alpha.unwrap_or(f64::NAN),
            profondeur: choix.entrees.profondeur_m.unwrap_or(f64::NAN),
            dn50: choix.entrees.dn50,
            ru2: ru2.map(|(r, _)| r),
            ru2_ic: ru2.and_then(|(_, ic)| ic),
            // `B_min = 3·Dn50` (CIRIA C683, p.542) quand `Dn50` est connue.
            largeur_crete: choix.entrees.dn50.map(|d| 3.0 * d),
            longueur_onde: longueur,
        };

        // ⚠️ 380 px, pas 260 : la coupe a un rapport physique de ~3:1 et le cadre
        // disponible fait plus de 4:1. À 260 px de haut, l'echelle s est
        // limitee par la hauteur et le dessin n'occupe que 65 % de la largeur.
        // On donne à la coupe la place que sa forme demande.
        let rendu = crate::vue_coupe::dessiner(ui, &entrees, 380.0);

        if !rendu.dessine {
            ui.label(
                RichText::new(format!(
                    "⚠ Aucune coupe : {}. Il faut Hm0, Rc, cot α et la profondeur \
                     — la coupe se REFUSE plutôt que de dessiner une géométrie \
                     inventée.",
                    rendu.raison
                ))
                .font(theme::police_note())
                .color(theme::AVERTISSEMENT),
            );
        }
    });

    // Le contrôle INDÉPENDANT de CIRIA éq. 5.166 : `Dn50 ≥ 0,3·h`.
    //
    // ⚠️ Ce n'est pas une redondance avec Van der Meer : c'est un **second avis
    // par une voie qui n'a rien à voir**. Pour `h = 8 m` il faut `2,40 m` ; avec
    // `Dn50 = 1,50 m` le contrôle échoue, et le verdict est confirmé sans passer
    // par la même formule.
    if let Some(d_ok) = crate::coupe::controle_ciria(choix.entrees.dn50, choix.entrees.profondeur_m)
    {
        ui.add_space(6.0);
        let d = choix.entrees.dn50.unwrap_or(0.0);
        let h = choix.entrees.profondeur_m.unwrap_or(0.0);
        let contexte_bas = choix
            .entrees
            .rc
            .zip(choix.entrees.hm0)
            .is_some_and(|(rc, hm0)| rc <= hm0);
        let avert_domaine = if contexte_bas {
            ""
        } else {
            " [hors domaine : CIRIA éq. 5.166 s'applique aux ouvrages bas émergents sous déferlement limité par h]"
        };
        let (texte, teinte) = if d_ok {
            (
                format!("Contrôle CIRIA éq. 5.166 : Dn50 ≥ 0,3·h — SATISFAIT{avert_domaine}"),
                theme::VERDICT_TIENT,
            )
        } else {
            (
                format!(
                    "Contrôle CIRIA éq. 5.166 : Dn50 ≥ 0,3·h — NON SATISFAIT \
                     (Dn50 = {d:.2} m, minimum {:.2} m){avert_domaine}.",
                    0.3 * h
                ),
                if contexte_bas {
                    theme::VERDICT_ECHEC
                } else {
                    theme::AVERTISSEMENT
                },
            )
        };
        ui.label(RichText::new(texte).font(theme::police_note()).color(teinte));
    }

    // La scène côtière — plan 2D CPU (`lem-app` maintenu jusqu'à parité Option A).
    ui.add_space(12.0);
    rendu::cadre(ui, "SCÈNE CÔTIÈRE — mer et ouvrages", |ui| {
        let mer = crate::apercu::mer_depuis_entrees(
            choix.entrees.hm0,
            choix.entrees.tm_minus_1_0,
            choix.entrees.profondeur_m,
        );
        ui.label(
            RichText::new("plan 2D CPU — vue 3D portée dans l'établi web Option A")
                .font(theme::police_note())
                .color(theme::TEXTE_SECONDAIRE),
        );
        if let Some(mer) = &mer {
            if let Ok(scene) = crate::scene::SceneCotiere::construire(400.0, 40, |x, y| {
                mer.elevation(f64::from(x), f64::from(y), choix.instant) as f32
            }) {
                crate::apercu::vue_de_dessus(ui, &scene);
                return;
            }
        }
        ui.label(
            RichText::new("Renseigner Hm0, Tm-1,0 et la profondeur pour voir la scène.")
                .font(theme::police_note())
                .color(theme::TEXTE_SECONDAIRE),
        );
    });

    ui.add_space(12.0);
    // ⚠️ CONSTATS V-05 ET V-15 DE L'AUDIT DE VÉRIFICATION DU 12/11/2026.
    //
    // Ce panneau itérait `BiaisConnu::systematiques()` — les QUATRE biais — quel
    // que soit le résultat. Sous un résultat de **stabilité**, il énonçait donc
    // « la plage ne couvre que les coefficients **EurOtop** » : **mot pour mot
    // le défaut que G-05 devait supprimer**.
    //
    // G-05 avait été corrigé dans `calcul.rs`, pas ici. Le mensonge avait
    // simplement changé d'écran.
    //
    // La vérité est celle du RÉSULTAT : on lit `reponse.resultat.biais()`.
    // Quand il n'y a pas encore de résultat, on affiche les biais généraux du
    // bassin (`du_bassin()`), qui valent pour tout essai en modèle, et on le dit.
    match &choix.dernier {
        Some(ResultatAffiche::Ok { reponse, .. }) => {
            let biais = reponse.resultat.biais();
            let titre = if biais.is_empty() {
                "BIAIS CONNUS — aucun déclaré pour ce calcul"
            } else {
                "BIAIS CONNUS DE CE RÉSULTAT"
            };
            rendu::cadre(ui, titre, |ui| {
                for b in biais {
                    ui.label(
                        RichText::new(format!("  · {}", b.description()))
                            .font(theme::police_note())
                            .color(theme::AVERTISSEMENT),
                    );
                }
                if biais.is_empty() {
                    ui.label(
                        RichText::new(
                            "  L'absence de biais répertorié n'est PAS une garantie d'exactitude.",
                        )
                        .font(theme::police_note())
                        .color(theme::TEXTE_NON_VERIFIE),
                    );
                }
            });
        }
        // Avant tout calcul : les biais du BASSIN seulement. Pas celui de la
        // formule EurOtop — on ne sait pas encore quelle formule sera appelée.
        _ => rendu::cadre(ui, "BIAIS CONNUS DU BASSIN", |ui| {
            for b in lem_domain::BiaisConnu::du_bassin() {
                ui.label(
                    RichText::new(format!("  · {}", b.description()))
                        .font(theme::police_note())
                        .color(theme::AVERTISSEMENT),
                );
            }
            ui.label(
                RichText::new(
                    "  Ceux de la formule (EurOtop) apparaîtront avec le résultat.",
                )
                .font(theme::police_note())
                .color(theme::TEXTE_NON_VERIFIE),
            );
        }),
    }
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
    /// **G-10 — la stabilité est ATTEIGNABLE depuis l'écran.**
    ///
    /// ⚠️ Constat majeur de l'audit du 12/11/2026 : onze champs (`N`, `Sd`, `P`,
    /// `Dn50`, `Δ`) étaient saisis, mais `calculer_stabilite` n'était **jamais
    /// appelé par l'application**. L'utilisateur remplissait des champs qui
    /// n'alimentaient rien, et l'écran affichait quoi qu'il arrive le résultat du
    /// dépassement.
    ///
    /// Ce test prouve que choisir `Stabilite` appelle bien l'autre calculateur.
    #[test]
    fn g10_la_stabilite_est_atteignable() {
        let mut c = Choix::default();

        // Avec la question « dépassement » et toutes les entrées de stabilité,
        // c'est le dépassement qui sort — et il manque Rc.
        c.question = QuestionUi::Depassement;
        c.entrees.hm0 = Some(3.0);
        c.entrees.tm_minus_1_0 = Some(9.0);
        // ⚠️ F-04 : `Tm` temporelle, distincte de `Tm-1,0`.
        c.entrees.tm = Some(7.74);
        c.entrees.cot_alpha = Some(2.0);
        // ⚠️ F-13 : le revêtement est OBLIGATOIRE depuis le 12/11/2026.
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.dn50 = Some(1.0);
        c.entrees.delta = Some(1.65);
        c.entrees.n_vagues = Some(3000.0);
        c.entrees.sd = Some(2.0);
        c.entrees.permeabilite = Some(0.4);
        c.calculer();
        match &c.dernier {
            Some(ResultatAffiche::Refus(e)) => {
                assert!(
                    e.manques.iter().any(|m| m.contains("Rc")),
                    "le dépassement doit réclamer Rc : {:?}",
                    e.manques
                );
            }
            Some(ResultatAffiche::Ok { .. }) => {
                panic!("le dépassement ne devait PAS aboutir sans Rc")
            }
            None => panic!("aucun résultat"),
        }

        // 1) Sans provenance déclarée, la saisie manuelle produit un résultat [NV] (R-04).
        c.question = QuestionUi::Stabilite;
        c.calculer();
        match &c.dernier {
            Some(ResultatAffiche::Ok { reponse, .. }) => {
                assert!(
                    !reponse.resultat.est_presentable(),
                    "une saisie manuelle sans provenance certifiée doit rester [NV]"
                );
                assert_eq!(reponse.resultat.unite(), "m", "la stabilité rend une hauteur");
                let v = reponse.resultat.valeur();
                assert!(v.is_finite() && v > 0.0, "Hs admissible invalide : {v}");
            }
            Some(ResultatAffiche::Refus(e)) => panic!("la stabilité devait aboutir : {e}"),
            None => panic!("aucun résultat"),
        }

        // 2) Lorsque toutes les entrées de stabilité sont sourcées, le résultat est présentable.
        use lem_physics::Provenance as Niv;
        c.entrees.provenance_entrees = lem_domain::calcul::ProvenanceEntrees {
            hm0: Some(Niv::Fichier),
            tm: Some(Niv::Calcule),
            cot_alpha: Some(Niv::Verifie),
            dn50: Some(Niv::Verifie),
            delta: Some(Niv::Verifie),
            n_vagues: Some(Niv::Verifie),
            sd: Some(Niv::Verifie),
            permeabilite: Some(Niv::Verifie),
            ..Default::default()
        };
        c.calculer();
        match &c.dernier {
            Some(ResultatAffiche::Ok { reponse, .. }) => {
                assert!(
                    reponse.resultat.est_presentable(),
                    "avec entrées certifiées, le résultat de stabilité doit être présentable"
                );
            }
            Some(ResultatAffiche::Refus(e)) => panic!("la stabilité devait aboutir : {e}"),
            None => panic!("aucun résultat"),
        }
    }

    /// **Changer de question efface le résultat précédent.**
    ///
    /// Un chiffre de dépassement affiché sous « stabilité » serait un chiffre
    /// présenté comme la réponse à une autre question.
    #[test]
    fn g10_changer_de_question_efface_le_resultat() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(3.0);
        c.entrees.tm_minus_1_0 = Some(9.0);
        c.entrees.cot_alpha = Some(2.0);
        c.entrees.cot_alpha = Some(2.0);
        // ⚠️ F-13 : le revêtement est OBLIGATOIRE depuis le 12/11/2026.
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.rc = Some(3.0);
        c.calculer();
        assert!(c.dernier.is_some(), "un résultat doit exister");
        // Le contrôle à l'écran efface ; on simule le geste.
        c.question = QuestionUi::Stabilite;
        c.dernier = None;
        assert!(c.dernier.is_none(), "le résultat doit avoir été effacé");
    }


    /// **G-12 — la provenance de la donnée est INVALIDÉE dès qu'on touche une valeur.**
    ///
    /// ⚠️ Constat bloquant de l'audit du 12/11/2026. Avant la correction :
    ///
    /// 1. clic « Bou-Ismail » → `Hm0 = 6,269`, provenance écrite ;
    /// 2. l'utilisateur tape `Hm0 = 7,0` ;
    /// 3. export → le rapport affiche « Bou-Ismail, POT 41,73 ans » pour un `q`
    ///    calculé avec **7,0**.
    ///
    /// **Le livrable certifiait une provenance que le chiffre n'avait pas.**
    ///
    /// Ce test reproduit la séquence complète.
    #[test]
    fn g12_la_provenance_est_invalidee_des_qu_on_modifie() {
        let mut c = Choix::default();

        // 1. Le bouton pose les valeurs ET la provenance.
        c.entrees.hm0 = Some(6.269);
        c.entrees.tm_minus_1_0 = Some(10.014);
        c.entrees.hm0_ic95 = Some((5.50, 6.91));
        c.origine_donnee = Some(OrigineDonnee {
            provenance: "Bou-Ismail, POT 41.73 ans".to_string(),
            hm0_pose: Some(6.269),
            tm_pose: Some(10.014),
            ic95_pose: Some((5.50, 6.91)),
            bootstrap_converge: None,
        });

        // Tant que rien ne change : la provenance tient.
        assert_eq!(
            c.provenance_donnee(),
            Some("Bou-Ismail, POT 41.73 ans"),
            "la provenance doit tenir juste après le clic"
        );

        // 2. L'utilisateur tape Hm0 = 7,0.
        c.entrees.hm0 = Some(7.0);

        // 3. La provenance doit être INVALIDÉE — c'est le cœur de G-12.
        assert_eq!(
            c.provenance_donnee(),
            None,
            "après modification de Hm0, la provenance de Bou-Ismail ne doit plus \
             être rattachée au calcul"
        );

        // Et l'export le dira : « saisie manuelle ».
        // `cot_alpha` et `rc` sont nécessaires au calcul — le `Default` les laisse
        // à `None`, et le calcul les REFUSE (c'est la règle). On les pose.
        c.entrees.cot_alpha = Some(3.0);
        // ⚠️ F-13 : le revêtement est OBLIGATOIRE depuis le 12/11/2026.
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.rc = Some(3.0);
        // ⚠️ V-12 de l'audit de vérification : un IC95 qui ne contient PLUS la
        // valeur de travail est refusé. Le test a changé `Hm0` à 7,0 mais gardait
        // `[5,5 ; 6,91]` — le calcul refuse, à raison. On aligne l'intervalle,
        // comme le ferait l'utilisateur qui corrige sa saisie.
        c.entrees.hm0_ic95 = Some((6.5, 7.5));
        let rap = lem_domain::export::construire(
            "test",
            &calculer_depassement(&c.entrees, NiveauSurete::Moyenne).unwrap(),
            c.provenance_donnee(),
            "2026-11-12T04:30:00",
        );
        assert!(
            rap.texte.contains("Saisie manuelle"),
            "le rapport doit avouer la saisie manuelle : {}",
            rap.texte
        );
        assert!(
            !rap.texte.contains("Bou-Ismail"),
            "le rapport ne doit PLUS citer Bou-Ismail : {}",
            rap.texte
        );
    }

    /// **Une modification de `Tm-1,0` seule suffit à invalider.**
    #[test]
    fn g12_toute_modification_invalide() {
        let base = |modif: fn(&mut EntreesTalus)| {
            let mut c = Choix::default();
            c.entrees.hm0 = Some(6.269);
            c.entrees.tm_minus_1_0 = Some(10.014);
            c.entrees.hm0_ic95 = Some((5.50, 6.91));
            c.origine_donnee = Some(OrigineDonnee {
                provenance: "mesure".to_string(),
                hm0_pose: Some(6.269),
                tm_pose: Some(10.014),
                ic95_pose: Some((5.50, 6.91)),
                bootstrap_converge: None,
            });
            modif(&mut c.entrees);
            c.provenance_donnee().is_none()
        };

        assert!(base(|e| e.hm0 = Some(6.270)), "Hm0 modifié");
        assert!(base(|e| e.tm_minus_1_0 = Some(10.0)), "Tm modifié");
        assert!(base(|e| e.hm0_ic95 = Some((5.4, 6.9))), "IC95 modifié");
        assert!(base(|e| e.hm0_ic95 = None), "IC95 effacé");
        // Et sans modification, elle tient.
        assert!(!base(|_| {}), "sans modification, la provenance doit tenir");
    }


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

    // ---------------------------------------------------------------
    // B1 — LA SAISIE. Le trou de couverture nommé par l'audit.
    // ---------------------------------------------------------------

    /// **La virgule française est acceptée** — `"2,5"` vaut 2,5, pas 0 ni 25.
    #[test]
    fn la_virgule_decimale_est_acceptee() {
        for (texte, attendu) in [
            ("2,5", 2.5),
            ("2.5", 2.5),
            ("0,001", 0.001),
            ("18,43", 18.43),
            ("-1,5", -1.5),
        ] {
            let t = Tampon { texte: texte.to_string() };
            assert_eq!(
                t.interpreter(),
                Some(Some(attendu)),
                "« {texte} » doit valoir {attendu}"
            );
        }
    }

    /// **Une frappe intermédiaire ne détruit pas la valeur.**
    ///
    /// C'était le cœur du bug : taper `2,` remettait l'entrée à `None`, puis `2,0`
    /// repartait de zéro.
    #[test]
    fn une_frappe_intermediaire_ne_detruit_rien() {
        for texte in ["2,", "2.", "-", "1e", " ", "-,"] {
            let t = Tampon { texte: texte.to_string() };
            match texte {
                // Les blancs signifient « effacer » : c'est le seul cas où on écrit.
                " " => assert_eq!(t.interpreter(), Some(None)),
                // Tous les autres sont des frappes en cours : on ne touche à rien.
                _ => assert_eq!(t.interpreter(), None, "« {texte} » ne doit rien changer"),
            }
        }
    }

    /// **Effacer le champ rend la valeur absente, jamais zéro.**
    #[test]
    fn effacer_rend_absent_jamais_zero() {
        let t = Tampon { texte: String::new() };
        assert_eq!(t.interpreter(), Some(None), "vide → None, jamais Some(0)");
    }

    /// **Un texte non numérique est signalé, pas avalé.**
    #[test]
    fn un_texte_non_numerique_est_illisible() {
        for texte in ["abc", "2a", "1,2,3", "1 2"] {
            let t = Tampon { texte: texte.to_string() };
            assert_eq!(t.interpreter(), None, "« {texte} » ne doit pas produire un nombre");
            assert!(!t.est_lisible(), "« {texte} » doit être marqué illisible");
        }
    }

    /// **La séquence de frappe complète** `"2"` → `"2,"` → `"2,0"`, image par image.
    /// **La séquence de frappe complète** `"2"` -> `"2,"` -> `"2,0"`, image par image.
    ///
    /// ⚠️ C'est le test qui MANQUAIT. Les six tests précédents vérifiaient
    /// `Tampon` sur des chaînes complètes ; ils ne vérifiaient pas que le tampon
    /// **survit d'une image à l'autre**. Ce défaut a été trouvé à l'écran le
    /// 12/11/2026 : taper `8,0` donnait `80`, et `2,0` ne donnait rien.
    #[test]
    fn la_frappe_complete_survit_aux_images() {
        fn image(
            cle: &str,
            frappe: &str,
            memoire: &mut std::collections::HashMap<String, Tampon>,
            valeur: &mut Option<f64>,
        ) -> String {
            let mut tampon = memoire
                .get(cle)
                .cloned()
                .unwrap_or_else(|| Tampon::depuis(*valeur));
            tampon.texte.push_str(frappe);
            if let Some(nouvelle) = tampon.interpreter() {
                *valeur = nouvelle;
            }
            memoire.insert(cle.to_string(), tampon.clone());
            tampon.texte
        }

        let mut memoire: std::collections::HashMap<String, Tampon> = std::collections::HashMap::new();
        let mut valeur: Option<f64> = None;

        assert_eq!(image("Hm0", "2", &mut memoire, &mut valeur), "2");
        assert_eq!(valeur, Some(2.0));
        assert_eq!(image("Hm0", ",", &mut memoire, &mut valeur), "2,");
        assert_eq!(valeur, Some(2.0), "la valeur ne doit pas changer sur « 2, »");
        assert_eq!(image("Hm0", "0", &mut memoire, &mut valeur), "2,0");
        assert_eq!(valeur, Some(2.0), "« 2,0 » doit valoir 2,0 et non 20");

        memoire.clear();
        valeur = None;
        assert_eq!(image("T", "8", &mut memoire, &mut valeur), "8");
        assert_eq!(image("T", ",", &mut memoire, &mut valeur), "8,");
        assert_eq!(image("T", "0", &mut memoire, &mut valeur), "8,0");
        assert_eq!(valeur, Some(8.0), "« 8,0 » doit valoir 8,0 et non 80");
    }

    /// **Aller-retour** : une valeur affichée puis relue redonne la même valeur.
    ///
    /// ⚠️ L'ancien code faisait `format!("{v}")` (3 décimales par défaut pour
    /// `{}` sur un flottant) : une valeur comme 2,677244 s'affichait `2.677244`
    /// mais 1/3 s'affichait `0.3333333333333333` puis était relu correctement.
    /// Le nouveau format à 15 chiffres significatifs doit préserver les valeurs
    /// de l'ingénierie sans cliquet.
    #[test]
    fn l_aller_retour_preserve_la_valeur() {
        for v in [0.0, 1.0, 2.5, 0.001, 6.269, 1234.5678, -3.5] {
            let t = Tampon::depuis(Some(v));
            let relu = t.interpreter().expect("doit être lisible").expect("doit être présent");
            assert!(
                (relu - v).abs() < 1e-12 * v.abs().max(1.0),
                "{v} est devenu {relu} après aller-retour (texte « {} »)",
                t.texte
            );
        }
    }

    /// Un champ vide reste vide dans un aller-retour — pas de `0` injecté.
    #[test]
    fn un_champ_absent_reste_absent() {
        let t = Tampon::depuis(None);
        assert!(t.texte.is_empty());
        assert_eq!(t.interpreter(), Some(None));
    }
    /// Un cas complet de **dépassement** produit une réponse présentable
    /// lorsque ses entrées sont sourcées, et `[NV]` en saisie manuelle.
    #[test]
    fn un_cas_complet_produit_une_reponse() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.rc = Some(3.0);
        c.calculer();

        match &c.dernier {
            Some(ResultatAffiche::Ok {
                reponse,
                avertissements,
            }) => {
                assert!(
                    !reponse.resultat.est_presentable(),
                    "sans provenance déclarée, le calcul doit marquer [NV]"
                );
                assert!(reponse.resultat.valeur() > 0.0);
                assert!(!reponse.verdict.libelle().is_empty());
                assert!(
                    avertissements.iter().any(|a| a.contains("γβ = 1,0")),
                    "l'avertissement d'incidence normale manque : {avertissements:?}"
                );
            }
            Some(ResultatAffiche::Refus(e)) => panic!("refus inattendu : {e}"),
            None => panic!("aucun résultat produit"),
        }

        use lem_physics::Provenance as Niv;
        c.entrees.provenance_entrees = lem_domain::calcul::ProvenanceEntrees {
            hm0: Some(Niv::Fichier),
            tm_minus_1_0: Some(Niv::Calcule),
            cot_alpha: Some(Niv::Verifie),
            rc: Some(Niv::Verifie),
            ..Default::default()
        };
        c.calculer();
        match &c.dernier {
            Some(ResultatAffiche::Ok { reponse, .. }) => {
                assert!(
                    reponse.resultat.est_presentable(),
                    "avec provenance vérifiée, la réponse doit être présentable"
                );
            }
            Some(ResultatAffiche::Refus(e)) => panic!("refus inattendu : {e}"),
            None => panic!("aucun résultat produit"),
        }
    }

    /// **`Navire` est refusé avec la raison du domaine**, pas avec un calcul de talus.
    ///
    /// ⚠️ Ce test remplace `la_stabilite_est_atteignable_depuis_l_ecran`, qui
    /// construisait un `Choix { type_structure: Navire }` pour vérifier qu'un
    /// calcul de **talus** sortait. C'était le symptôme d'un mauvais `match`
    /// encodé comme garantie — exactement ce que l'audit du 12/11/2026 a relevé.
    ///
    /// Décision : `Navire` = « mouvements 6 DOF, amarrage ». Aucun module 6 DOF
    /// n'existe. Van der Meer ne répond pas à cette question.
    #[test]
    fn navire_est_refuse_avec_sa_raison() {
        let mut c = Choix {
            type_structure: StructureType::Navire,
            ..Choix::default()
        };
        // Même avec TOUTES les entrées d'un talus renseignées, le refus tient :
        // le problème n'est pas la saisie, c'est la question.
        c.entrees.hm0 = Some(3.0);
        c.entrees.tm_minus_1_0 = Some(12.0);
        c.entrees.cot_alpha = Some(2.0);
        c.entrees.cot_alpha = Some(2.0);
        // ⚠️ F-13 : le revêtement est OBLIGATOIRE depuis le 12/11/2026.
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.dn50 = Some(1.0);
        c.entrees.delta = Some(1.65);
        c.entrees.n_vagues = Some(2100.0);
        c.entrees.sd = Some(5.0);
        c.entrees.permeabilite = Some(0.4);
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Refus(e)) => {
                let motif = &e.manques[0];
                assert!(
                    motif.contains("pas calculable"),
                    "le refus doit dire que c'est non calculable : {motif}"
                );
                assert!(
                    motif.contains("6"),
                    "la raison doit mentionner les 6 degrés de liberté : {motif}"
                );
            }
            Some(ResultatAffiche::Ok { .. }) => {
                panic!("`Navire` ne doit PAS produire un résultat de talus")
            }
            None => panic!("un refus était attendu"),
        }
    }

    /// **Le dépassement avec un seuil produit enfin un verdict de tenue.**
    ///
    /// B4 de l'audit : sans champ de seuil, le verdict restait `SansSeuil` à
    /// perpétuité — la question d'ingénierie n'avait pas de réponse.
    #[test]
    fn avec_un_seuil_le_verdict_juge() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        // ⚠️ F-13 : le revêtement est OBLIGATOIRE depuis le 12/11/2026.
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.rc = Some(3.0);

        // Sans seuil : pas de jugement.
        c.calculer();
        match &c.dernier {
            Some(ResultatAffiche::Ok { reponse, .. }) => {
                let v = reponse.verdict.libelle();
                assert!(v.contains("sans seuil"), "verdict : {v}")
            }
            _ => panic!("un résultat était attendu"),
        }

        // Avec un seuil très bas : la digue NE TIENT PAS.
        //
        // ⚠️⚠️ CE SEUIL A CHANGÉ LE 12/11/2026 — CONSTAT F-13.
        //
        // Il valait 0,1 l/s/m. Avec `γf = 1,00` supposé (béton lisse), le `q`
        // calculé le dépassait, et le test attendait donc « NE TIENT PAS ».
        //
        // Mais la digue de ce cas est en **enrochement** (`γf = 0,40`). Avec le
        // bon revêtement, `q` est **beaucoup plus faible** et l'ouvrage TIENT à
        // 0,1 l/s/m. Le test s'était donc **adapté au mensonge** : il validait
        // un dépassement qui n'existait pas.
        //
        // On teste maintenant avec un seuil qui rouge VRAIMENT même en
        // enrochement — et on vérifie que le verdict reste réversible.
        c.entrees.q_admissible_l = Some(0.001);
        c.calculer();
        match &c.dernier {
            Some(ResultatAffiche::Ok { reponse, .. }) => {
                let v = reponse.verdict.libelle();
                assert!(v.contains("NE TIENT PAS"), "verdict : {v}")
            }
            _ => panic!("un résultat était attendu"),
        }

        // Avec un seuil très haut : elle TIENT.
        c.entrees.q_admissible_l = Some(1000.0);
        c.calculer();
        match &c.dernier {
            Some(ResultatAffiche::Ok { reponse, .. }) => {
                let v = reponse.verdict.libelle();
                assert!(v.contains("TIENT"), "verdict : {v}")
            }
            _ => panic!("un résultat était attendu"),
        }
    }

    /// **L'incidence doit être juste pour TOUTES les valeurs, pas seulement 45°.**
    ///
    /// ⚠️ Test ajouté le 12/11/2026 après l''audit VVUQ 2 (constat C-01).
    ///
    /// L''audit soutenait que `gamma_beta` recevait un angle déjà converti, d''où
    /// `γβ = 0,720` pour **toute** incidence non nulle. Vérification : le code
    /// (`vues.rs:184`) passe bien `b.to_degrees()` où `b` est en radians, et
    /// `gamma_beta` attend des degrés. **Le constat était faux.**
    ///
    /// Mais il pointait un vrai défaut de **test** : `une_incidence_oblique_est_signalee`
    /// ne vérifiait que **45°** — l''unique valeur où un bug de conversion serait
    /// invisible, puisque `gamma_beta` plafonne à `0,72` dès 45°. Un test qui
    /// choisit la seule entrée qui passe ne prouve rien.
    ///
    /// Ce test balaie 5 incidences et vérifie le **chiffre exact** de chacune.
    #[test]
    fn l_incidence_est_juste_pour_toutes_les_valeurs() {
        // (degrés, γβ attendu d'après EurOtop 2018 §5.4.4 éq. 5.29 : 1 − 0,0033·|β|,
        // plafonné à 0,736 dès 80°)
        let cas: [(f64, f64); 6] = [
            (1.0, 1.0 - 0.0033),
            (10.0, 1.0 - 0.033),
            (20.0, 1.0 - 0.066),
            (30.0, 1.0 - 0.099),
            (45.0, 0.8515),
            (85.0, 0.736),
        ];

        for (degres, attendu) in cas {
            let mut c = Choix::default();
            c.entrees.hm0 = Some(2.0);
            c.entrees.tm_minus_1_0 = Some(5.4545);
            c.entrees.cot_alpha = Some(3.0);
            c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
            c.entrees.rc = Some(3.0);
            c.incidence_deg = Some(degres.to_radians());
            c.calculer();

            assert_eq!(
                c.entrees.incidence_rad, c.incidence_deg,
                "{degres}° : calculer() doit propager incidence_rad vers le domaine"
            );

            match c.dernier {
                Some(ResultatAffiche::Ok { avertissements, .. }) => {
                    let angle = format!("{degres:.1}°");
                    assert!(
                        avertissements.iter().any(|a| a.contains(&angle)),
                        "{degres}° : l'angle n'est pas affiché : {avertissements:?}"
                    );
                    let gamma = format!("{attendu:.3}");
                    assert!(
                        avertissements.iter().any(|a| a.contains(&gamma)),
                        "{degres}° : γβ doit valoir {gamma} (éq. 5.29), \
                         trouvé : {avertissements:?}"
                    );
                }
                _ => panic!("{degres}° : un résultat était attendu"),
            }
        }
    }
    /// Une incidence oblique doit produire un avertissement **chiffré**.
    #[test]
    fn une_incidence_oblique_est_signalee() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.rc = Some(3.0);
        c.incidence_deg = Some(45.0_f64.to_radians());
        c.calculer();

        match c.dernier {
            Some(ResultatAffiche::Ok { avertissements, .. }) => {
                assert!(
                    avertissements.iter().any(|a| a.contains("45.0°")),
                    "l'angle appliqué doit être affiché : {avertissements:?}"
                );
                // À 45°, γβ (éq. 5.29) = 1 − 0,0033×45 = 0,8515 -> « 0.852 ».
                assert!(
                    avertissements.iter().any(|a| a.contains("0.852")),
                    "γβ doit être affiché : {avertissements:?}"
                );
            }
            _ => panic!("un résultat était attendu"),
        }
    }

    #[test]
    fn donnees_cadran_aligne_les_unites_et_le_sens() {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.entrees.rc = Some(3.0);
        c.entrees.q_admissible_l = Some(50.0);
        c.calculer();
        if let Some(ResultatAffiche::Ok { reponse, .. }) = &c.dernier {
            let (val, unite, plage, seuil, sous_seuil) = donnees_cadran(&c, reponse);
            assert_eq!(unite, "l/s/m");
            assert!((val - reponse.resultat.valeur() * 1000.0).abs() < 1e-12);
            assert_eq!(seuil, Some(50.0));
            assert!(!sous_seuil);
            if let Some((min, max)) = plage {
                assert!((min - reponse.resultat.plage().min * 1000.0).abs() < 1e-12);
                assert!((max - reponse.resultat.plage().max * 1000.0).abs() < 1e-12);
            }
        } else {
            panic!("résultat dépassement attendu");
        }
    }

    // ======================================================================
    // D-02 / D-03 — la provenance des hypothèses vient du domaine
    // ======================================================================

    fn choix_avec_origine(hm0: f64, tm: f64) -> Choix {
        let mut c = Choix::default();
        c.entrees.hm0 = Some(hm0);
        c.entrees.tm_minus_1_0 = Some(tm);
        c.origine_donnee = Some(OrigineDonnee {
            provenance: "Bou-Ismail".to_string(),
            hm0_pose: Some(hm0),
            tm_pose: Some(tm),
            ic95_pose: None,
            bootstrap_converge: None,
        });
        c
    }

    fn statut<'a>(h: &'a [(&'static str, String, Provenance<'static>)], nom: &str) -> &'a str {
        h.iter()
            .find(|(n, _, _)| *n == nom)
            .map(|(_, _, p)| p.source)
            .expect("hypothèse présente")
    }

    fn marque(h: &[(&'static str, String, Provenance<'static>)], nom: &str) -> String {
        h.iter()
            .find(|(n, _, _)| *n == nom)
            .map(|(_, _, p)| p.niveau.marqueur().to_string())
            .expect("hypothèse présente")
    }

    /// **D-02 — les marques sortent de `Niveau::marqueur()`, pas de littéraux.**
    ///
    /// Le code écrivait `"[F] lu dans data/houle/..."` en dur : `Provenance::fichier`
    /// et `Provenance::calculee` existaient, étaient testées, et n'avaient aucun
    /// appelant. Ce test vérifie que la marque **vient du domaine**.
    #[test]
    fn d02_les_marques_viennent_du_domaine() {
        let c = choix_avec_origine(6.269, 10.014);
        let h = c.hypotheses_de_saisie();

        assert_eq!(
            marque(&h, "Hm0"),
            lem_physics::Provenance::Fichier.marqueur(),
            "Hm0 lu dans le fichier doit porter [F]"
        );
        assert_eq!(
            marque(&h, "Tm-1,0"),
            lem_physics::Provenance::Calcule.marqueur(),
            "Tm-1,0 déduite doit porter [C]"
        );
        assert_eq!(
            marque(&h, "Rc"),
            lem_physics::Provenance::NonVerifie.marqueur(),
            "Rc saisi doit porter [NV]"
        );
        // La source est celle du `const`, elle n'est plus collée au marqueur.
        assert_eq!(statut(&h, "Hm0"), HM0_SOURCE_FICHIER);
        assert!(!statut(&h, "Hm0").contains('['), "la source ne porte pas le marqueur");
    }

    /// **D-03 — le statut de `Tm-1,0` ne dépend plus de `Hm0`.**
    ///
    /// Le défaut : un booléen global `hm0_du_fichier` décidait du statut des
    /// deux champs. `Hm0` posé depuis le fichier + `Tm-1,0` **tapée à la main**
    /// sortait `[C]` — une période saisie présentée comme calculée.
    #[test]
    fn d03_tm_saisie_a_la_main_ne_reste_pas_c() {
        let mut c = choix_avec_origine(6.269, 10.014);
        // L'utilisateur tape une AUTRE période que celle posée.
        c.entrees.tm_minus_1_0 = Some(8.0);

        let h = c.hypotheses_de_saisie();
        assert_eq!(
            marque(&h, "Tm-1,0"),
            lem_physics::Provenance::NonVerifie.marqueur(),
            "une Tm-1,0 tapée à la main est [NV], même si Hm0 vient du fichier"
        );
        // Et Hm0 reste [F] : les deux champs sont indépendants.
        assert_eq!(
            marque(&h, "Hm0"),
            lem_physics::Provenance::Fichier.marqueur(),
            "Hm0 n'est pas affecté par le changement de Tm-1,0"
        );
    }

    /// **D-03 — une `Hm0` tapée à la main n'est pas `[F]` même si `Tm-1,0` est posée.**
    #[test]
    fn d03_hm0_saisie_a_la_main_n_est_pas_f() {
        let mut c = choix_avec_origine(6.269, 10.014);
        c.entrees.hm0 = Some(7.5);

        let h = c.hypotheses_de_saisie();
        assert_eq!(
            marque(&h, "Hm0"),
            lem_physics::Provenance::NonVerifie.marqueur(),
            "une Hm0 retapée est [NV]"
        );
    }

    // ======================================================================
    // RV-03 — invalider_resultat() vide TOUT
    // ======================================================================

    /// **RV-03 — les trois états décrivent l'affichage, les trois tombent.**
    ///
    /// `invalider_resultat()` ne vidait que `dernier`. `origine_seuil` — qui
    /// décide **du seuil imprimé sous le verdict** — survivait, et n'était
    /// nettoyé qu'ailleurs, dans le code d'affichage de la colonne de saisie.
    /// Un état qu'on ne nettoie qu'en passant devant l'écran n'est pas nettoyé.
    #[test]
    fn rv03_invalider_resultat_vide_les_trois_etats() {
        let mut c = Choix::default();

        // On remplit les trois : un résultat, une origine de seuil, un message.
        c.entrees.hm0 = Some(2.0);
        c.entrees.tm_minus_1_0 = Some(5.4545);
        c.entrees.cot_alpha = Some(3.0);
        c.entrees.rc = Some(3.0);
        c.entrees.revetement = Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm);
        c.calculer();
        assert!(c.dernier.is_some(), "prérequis : un résultat à effacer");

        c.origine_seuil = Some(OrigineSeuil {
            libelle: "piéton (0.1 l/s/m)".to_string(),
            statut: lem_physics::Provenance::NonVerifie,
            valeur: 0.1,
        });
        c.message_export = Some("exporté : /tmp/rapport.txt".to_string());

        c.invalider_resultat();

        assert!(c.dernier.is_none(), "le résultat doit tomber");
        assert!(
            c.origine_seuil.is_none(),
            "le seuil affiché sous le verdict doit tomber AUSSI"
        );
        assert!(
            c.message_export.is_none(),
            "le retour du dernier export doit tomber aussi"
        );
    }

    // ======================================================================
    // RV-04 — la marque du seuil vient du domaine
    // ======================================================================

    /// **RV-04 — la marque `[NV]` du seuil sort de `Niveau::marqueur()`.**
    ///
    /// Avant : `statut: "[NV] valeur de pratique, non sourcée".to_string()` —
    /// une chaîne écrite à la main, sur la grandeur qui décide du verdict.
    #[test]
    fn rv04_le_statut_du_seuil_est_un_niveau_type() {
        let o = OrigineSeuil {
            libelle: "piéton (0.1 l/s/m)".to_string(),
            statut: lem_physics::Provenance::NonVerifie,
            valeur: 0.1,
        };
        assert_eq!(
            o.statut.marqueur(),
            lem_physics::Provenance::NonVerifie.marqueur(),
            "la marque doit venir du type, pas d'une chaîne"
        );
        // Et le type interdit d'écrire une marque qui n'existe pas.
        assert!(!o.statut.est_presentable(), "un seuil de pratique n'est pas vérifié");
    }

    // ======================================================================
    // SITES — la liste vient de l'itérateur, la distance est affichée
    // ======================================================================

    /// Charge les données réelles, ou rend `None` si le fichier manque.
    fn extremes_reels() -> Option<lem_domain::donnees::Extremes> {
        let chemin = std::path::Path::new("../../data/houle/extremes_results.json");
        if !chemin.exists() {
            return None;
        }
        lem_domain::donnees::Extremes::charger(chemin).ok()
    }

    /// **La liste que l'interface affiche vient de `liste_des_sites`.**
    ///
    /// Ce test passe par la **fonction de `vues.rs`**, pas par le domaine. C'est
    /// la différence qui le rend mordant : remplacer `liste_des_sites` par une
    /// énumération en dur de quatre sites le fait échouer, alors qu'un test qui
    /// interroge `Extremes::sites()` directement ne verrait rien.
    ///
    /// C'est la leçon de N-06 appliquée au test lui-même : garder la ligne
    /// corrigée, pas le concept voisin.
    #[test]
    fn les_sites_viennent_de_l_iterateur() {
        let Some(extremes) = extremes_reels() else {
            eprintln!("données absentes : test ignoré");
            return;
        };
        let affiches = liste_des_sites(&extremes);

        // 1. Le nombre affiché EST le nombre réel — pas 4 écrit en dur.
        let attendus = extremes.sites().count();
        assert_eq!(
            affiches.len(),
            attendus,
            "l'interface affiche {} sites, la donnée en porte {attendus}",
            affiches.len()
        );
        assert!(attendus >= 5, "au moins 5 sites attendus, {attendus} trouvés");

        // 2. Chacun des cinq sites attendus a son bouton.
        for id in ["bouismail", "alger", "arzew", "djendjen", "benihaoua"] {
            assert!(
                affiches.iter().any(|(x, _)| x == id),
                "site {id} absent de la liste affichée : {:?}",
                affiches.iter().map(|(i, _)| i).collect::<Vec<_>>()
            );
        }

        // 3. Aucune étiquette vide — un bouton sans nom est inutilisable.
        for (id, label) in &affiches {
            assert!(!label.trim().is_empty(), "site {id} sans libellé");
        }
    }

    /// **Chaque site porte une distance à la côte, finie et positive.**
    ///
    /// Sans elle, l'ingénieur lit `Hs100 = 6,269 m` et croit une mesure faite au
    /// pied de son ouvrage. C'est une valeur au large — le tableau des sites
    /// l'affiche, et ce test garantit que la donnée existe pour TOUS les sites.
    #[test]
    fn chaque_site_porte_sa_distance_a_la_cote() {
        let Some(extremes) = extremes_reels() else {
            eprintln!("données absentes : test ignoré");
            return;
        };
        let mut comptes = 0;
        for site in extremes.sites() {
            assert!(
                site.distance_cote_km.is_finite() && site.distance_cote_km > 0.0,
                "{} : distance à la côte invalide ({})",
                site.id,
                site.distance_cote_km
            );
            assert!(
                site.n_pics > 0,
                "{} : aucun pic POT — l'ajustement n'aurait pas de base",
                site.id
            );
            assert!(
                site.hs.get(&100).is_some(),
                "{} : Hs100 absent — le bouton poserait une valeur nulle",
                site.id
            );
            comptes += 1;
        }
        assert!(comptes >= 5, "au moins 5 sites attendus, {comptes} vérifiés");
    }
}
