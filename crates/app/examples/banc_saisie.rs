//! Banc d'essai : UN SEUL champ, sans Panel ni ScrollArea.
//!
//! Isole la cause du défaut trouvé le 12/11/2026 : la saisie ne prend pas dans
//! l''écran réel, alors que les tests unitaires de `Tampon` passent.
//!
//! Ce banc ne teste **qu''une chose** : est-ce que la frappe arrive au champ ?

use eframe::egui;

struct Banc {
    texte: String,
    valeur: Option<f64>,
}

impl Default for Banc {
    fn default() -> Self {
        Self { texte: String::new(), valeur: None }
    }
}

impl eframe::App for Banc {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        egui::CentralPanel::default().show(ui, |ui| {
            ui.heading("Banc d''essai — un seul champ");
            ui.add_space(10.0);

            ui.horizontal(|ui| {
                ui.label("valeur :");
                ui.add(egui::TextEdit::singleline(&mut self.texte).desired_width(120.0));
            });

            // Parse en continu, comme `Tampon::interpreter`.
            let normalise = self.texte.trim().replace(',', ".");
            self.valeur = normalise.parse::<f64>().ok();

            ui.add_space(10.0);
            ui.label(format!("texte tapé   : {:?}", self.texte));
            ui.label(format!("valeur lue    : {:?}", self.valeur));
        });
    }
}

fn main() -> eframe::Result<()> {
    eframe::run_native(
        "Banc",
        eframe::NativeOptions::default(),
        Box::new(|_cc| Ok(Box::new(Banc::default()))),
    )
}
