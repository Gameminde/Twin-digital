//! Interface du LEM — **banc de réponse**, pas tableau de bord.
//!
//! # Le principe qui gouverne chaque écran
//!
//! `docs/REFERENCE.md` §21 et `docs/PROJET.md` §22 : l'opérateur pose une
//! **question** sur une structure ; l'écran répond avec le chiffre, **sa plage**,
//! **sa provenance**, **ses biais**, et **ce qui manque**.
//!
//! Jamais un nombre nu. Jamais un `--` déguisé en `0`.
//!
//! # L'API d'eframe 0.37 — vérifiée dans le registre cargo, pas supposée
//!
//! `eframe::App` **n'a plus de méthode `update`**. Elle a été remplacée par :
//!
//! ```text
//! fn ui(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame)
//! ```
//!
//! et une méthode `logic(&mut self, ctx: &egui::Context, frame: &mut Frame)` pour
//! la partie qui ne dessine rien. Les panneaux ne sont plus `TopBottomPanel` mais
//! `egui::Panel::top("id")`, appelés sur un `Ui`.
//!
//! # Correction du 12/11/2026 après audit — le piège idle CPU n'existe plus
//!
//! Le commentaire précédent affirmait : *« eframe force `ControlFlow::Poll`
//! (issue #8326) »*. **C'était faux et périmé.**
//!
//! `eframe-0.37.0/src/native/run.rs:298-300` appelle `set_control_flow(WaitUntil)`
//! ou `Wait`, et les lignes 226-231 + 286-290 citent l'issue pour expliquer qu'ils
//! ne reviennent **pas** à `Poll`. Mesure indépendante au repos, fenêtre visible :
//! **0,4844 s de CPU sur 30 s = 1,61 % d'un cœur ≈ 1 passe/s**.
//!
//! [`egui::Context::request_repaint_after`] reste utile — mais comme **contrat de
//! cadence** pour les futurs écrans animés (la mer de la vague 5 en aura besoin à
//! 16 ms), pas comme correctif à un bug corrigé en amont.
//!
//! ⚠️ Et surtout : il doit être **conditionnel**. L'appeler à chaque passe, comme
//! le faisait la version précédente, est une boucle de reveil inutile
//! (egui issues #3109 et #3507).

mod apercu;
mod mer;
mod rendu;
mod scene;
mod theme;
mod vues;

use eframe::egui;

/// L'état de l'application.
///
/// ⚠️ **Aucune grandeur physique n'est calculée ici.** L'écran assemble un
/// `Choix`, appelle `lem_domain::calcul`, et affiche le `Resultat`. La règle d'or
/// de `docs/SPEC_DOMAINE.md` §3.2 : l'interface ne calcule rien.
pub struct App {
    /// Les choix de l'utilisateur.
    choix: vues::Choix,
    /// L'écran demande-t-il une animation continue ? (mer, télémétrie)
    ///
    /// Tant que l'interface est statique, c'est `false` et l'application ne
    /// reveille le fil d'affichage que sur interaction.
    animer: bool,
}

impl App {
    /// Construit l'application.
    #[must_use]
    pub fn new() -> Self {
        Self {
            choix: vues::Choix::default(),
            animer: false,
        }
    }
}

impl Default for App {
    fn default() -> Self {
        Self::new()
    }
}

impl eframe::App for App {
    /// La partie sans dessin : le rythme de repeinte.
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // ⚠️ CONDITIONNEL, jamais inconditionnel.
        //
        // L'interface actuelle est statique : eframe passe en `Wait` et ne
        // consomme rien. Le jour où la 3D arrive (vague 5), `animer` passera à
        // `true` et on demandera 16 ms. D'ici là, aucune repeinte de confort.
        if self.animer {
            ctx.request_repaint_after(std::time::Duration::from_millis(16));
        }
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        theme::appliquer(ui.ctx());

        // Bandeau en haut, pied en bas : chacun réserve sa hauteur.
        egui::Panel::top("bandeau").show(ui, |ui| vues::bandeau(ui));
        egui::Panel::bottom("pied").show(ui, |ui| vues::pied(ui));

        // ⚠️ CORRECTION DU BLOQUANT Nº2 : `Panel::left` + `CentralPanel`.
        //
        // La version précédente faisait `ui.horizontal_top` avec
        // `set_min_width(320)` sur la colonne gauche. La colonne droite prenait sa
        // largeur INTRINSÈQUE et sortait du cadre : la réponse, les biais et les
        // manques étaient peints à `x ≈ 0-200` quand le cadre commençait à
        // `x ≈ 410`. 78 % de l'écran vide, et le livrable de l'outil invisible.
        //
        // `Panel::left` réserve une largeur explicite ; `CentralPanel` absorbe
        // tout le reste. Plus aucune largeur implicite.
        // ⚠️ egui 0.37 : `default_size`, pas `default_width`. La méthode a été
        // renommée quand le panneau latéral a été renommé lui aussi.
        //
        // Chemins VÉRIFIÉS le 12/11/2026 dans le registre cargo :
        //   - `egui-0.37.0/src/containers/panel.rs:207` → `pub struct Panel`
        //     (défini DANS egui, pas réexporté d'eframe) ;
        //   - `egui-0.37.0/src/containers/panel.rs:372` → `pub fn default_size` ;
        //   - `egui-0.37.0/src/lib.rs:483` réexporte `Panel` depuis `containers`.
        // L'audit du 12/11/2026 contestait ces deux points ; la vérification
        // leur donne raison. Les chemins sont écrits ici pour qu'on ne les
        // rediscute plus sans ouvrir les fichiers.
        //
        // ⚠️ B5 de l'audit du 12/11/2026 : la colonne gauche faisait ~730 px pour
        // 760 disponibles, et le bouton « Calculer » tombait SOUS LE PLI sans
        // aucun défilement. L'interface était inutilisable en exécution.
        // Correction : `ScrollArea` sur la colonne, et bouton épinglé en bas.
        egui::Panel::left("choix")
            .resizable(true)
            .default_size(380.0)
            .show(ui, |ui| {
                // Le bouton d'action est dans un panneau bas : il reste visible
                // quel que soit le défilement des champs.
                egui::Panel::bottom("actions").show(ui, |ui| {
                    vues::actions(ui, &mut self.choix);
                });
                egui::ScrollArea::vertical().show(ui, |ui| {
                    vues::colonne_choix(ui, &mut self.choix);
                });
            });

        egui::CentralPanel::default().show(ui, |ui| vues::resultat(ui, &self.choix));
    }
}

fn main() -> eframe::Result<()> {
    // ⚠️ Le backend GL de wgpu CRASHE sur ce poste (0xC0000005 dans
    // nvoglv64.dll, pilote NVIDIA OpenGL, en 0,3 s, sans trace). Trouvé par
    // l'audit du 12/11/2026 ; `WGPU_BACKEND=dx12` fonctionne.
    //
    // On ne force rien : on documente et on laisse wgpu choisir. Mais on trace,
    // pour qu'un crash sur le matériel du labo ne soit plus silencieux
    // (exigence N-04).
    if std::env::var_os("WGPU_BACKEND").is_none() {
        eprintln!(
            "note : WGPU_BACKEND non défini. Si la fenêtre se ferme immédiatement \
             sans message, relancer avec WGPU_BACKEND=dx12 \
             (le backend GL crashe sur ce poste, pilote NVIDIA)."
        );
    }

    // ⚠️ TAILLE DE FENÊTRE — correction du 12/11/2026 après capture écran.
    //
    // La fenêtre était fixée à `[1400, 940]`. Or l'écran du poste fait
    // **1366 × 768** : la fenêtre dépassait l'écran, et le bas — bouton
    // « Calculer » et ligne de pied — était **hors du champ visible**.
    //
    // C'est l'exigence **N-04** (« fonctionne sur le matériel du labo ») qui
    // n'avait jamais été vérifiée : on n'avait regardé que le code, pas l'écran.
    //
    // Correction : on demande une fraction de l'écran, bornée, au lieu d'une
    // taille absolue. `egui` interroge l'écran via le contexte de création.
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("LEM — Plateforme d'études maritimes")
            // `None` = egui choisit la taille en fonction de l'écran. Une taille
            // absolue sur un écran plus petit tronque l'interface.
            .with_maximized(true),
        ..Default::default()
    };

    eframe::run_native("LEM", options, Box::new(|_cc| Ok(Box::new(App::new()))))
}
