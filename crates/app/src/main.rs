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
//! # L'API d'eframe 0.37 — vérifiée, pas supposée
//!
//! ⚠️ `eframe::App` **n'a plus de méthode `update`**. Elle a été remplacée par :
//!
//! ```text
//! fn ui(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame)
//! ```
//!
//! et une méthode `logic(&mut self, ctx: &egui::Context, frame: &mut Frame)` pour
//! la partie qui ne dessine rien. Les panneaux ne sont plus `TopBottomPanel` mais
//! `egui::Panel::top("id")`, appelés sur un `Ui` et non sur un `Context`.
//!
//! **C'est la règle de fraîcheur des sources** : un tutoriel eframe 0.27 aurait
//! donné `update(ctx, frame)` et ne compilerait pas. Vérifié dans
//! `~/.cargo/registry/.../eframe-0.37.0/src/epi.rs` et `.../egui-0.37.0/src/containers/panel.rs`.

mod rendu;
mod theme;
mod vues;

use eframe::egui;

/// L'état de l'application.
///
/// ⚠️ **Aucune grandeur physique n'est calculée ici.** L'interface assemble un
/// `Cas` du domaine et affiche son `Resultat`. La règle d'or de
/// `docs/SPEC_DOMAINE.md` §3.2 : l'interface ne calcule rien.
pub struct App {
    /// Le titre de la fenêtre.
    titre: String,
}

impl App {
    /// Construit l'application.
    #[must_use]
    pub fn new() -> Self {
        Self {
            titre: "Plateforme d'études maritimes".to_owned(),
        }
    }
}

impl Default for App {
    fn default() -> Self {
        Self::new()
    }
}

impl eframe::App for App {
    /// La partie sans dessin : c'est là qu'on gère le rythme de repeinte.
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // PIÈGE DE L'IDLE CPU — voir docs/recherche/E_stack_rust_2026.md.
        //
        // `eframe` force `ControlFlow::Poll` (issue #8326, ouverte 2026-07-19,
        // toujours présente après 0.37). Sans cette ligne, l'application repeint
        // en continu et sature un cœur même immobile.
        //
        // La parade : demander une repeinte toutes les secondes en repos. Les
        // zones qui ont besoin de plus (télémétrie en direct) appelleront
        // `ctx.request_repaint()` elles-mêmes.
        ctx.request_repaint_after(std::time::Duration::from_secs(1));
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        theme::appliquer(ui.ctx());

        egui::Panel::top("bandeau").show(ui, |ui| {
            vues::bandeau(ui, &self.titre);
        });

        egui::Panel::bottom("pied").show(ui, |ui| {
            vues::pied(ui);
        });

        egui::CentralPanel::default().show(ui, |ui| {
            vues::corps(ui);
        });
    }
}

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([1400.0, 900.0])
            .with_min_inner_size([900.0, 600.0])
            .with_title("LEM — Plateforme d'études maritimes"),
        ..Default::default()
    };

    eframe::run_native(
        "LEM",
        options,
        Box::new(|_cc| Ok(Box::new(App::new()))),
    )
}
