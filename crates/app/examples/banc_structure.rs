//! Banc d''essai 2 : la STRUCTURE réelle — Panel::left + bottom + ScrollArea.
//!
//! Le banc 1 (CentralPanel nu) fonctionne : `2,0` → `Some(2.0)`.
//! Ce banc-ci reproduit `main.rs` : panneau gauche, panneau bas, zone defilante.
//! Question : est-ce la STRUCTURE qui casse la saisie ?

use eframe::egui;

struct Banc {
    champs: [Option<f64>; 3],
    textes: [String; 3],
}

impl Default for Banc {
    fn default() -> Self {
        Self { champs: [None; 3], textes: Default::default() }
    }
}

const LIBELLES: [&str; 3] = ["Hm0 (m)", "Tm-1,0 (s)", "profondeur d (m)"];

impl eframe::App for Banc {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        egui::Panel::left("gauche").resizable(true).default_size(380.0).show(ui, |ui| {
            egui::Panel::bottom("bas").show(ui, |ui| {
                ui.label("bouton epingle ici");
            });
            egui::ScrollArea::vertical().show(ui, |ui| {
                for i in 0..3 {
                    ui.horizontal(|ui| {
                        ui.label(LIBELLES[i]);
                        ui.add(
                            egui::TextEdit::singleline(&mut self.textes[i])
                                .desired_width(90.0)
                                .hint_text("—"),
                        );
                    });
                    let n = self.textes[i].trim().replace(',', ".");
                    self.champs[i] = n.parse::<f64>().ok();
                }
            });
        });
        egui::CentralPanel::default().show(ui, |ui| {
            for i in 0..3 {
                ui.label(format!("{} : texte={:?} valeur={:?}", LIBELLES[i], self.textes[i], self.champs[i]));
            }
        });
    }
}

fn main() -> eframe::Result<()> {
    eframe::run_native(
        "Banc2",
        eframe::NativeOptions {
            viewport: egui::ViewportBuilder::default().with_inner_size([1000.0, 600.0]),
            ..Default::default()
        },
        Box::new(|_cc| Ok(Box::new(Banc::default()))),
    )
}
