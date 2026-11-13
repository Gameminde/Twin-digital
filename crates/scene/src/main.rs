//! La fenêtre du bassin numérique.
//!
//! # Ce que l'application est, et n'est pas
//!
//! C'est un **jumeau numérique** : elle calcule un champ de houle et le montre.
//! Ce n'est pas un visualiseur de fichiers, ni un dessin animé. Chaque courbe
//! tracée vient de `lem_physics` ; si une entrée manque, rien n'est dessiné et
//! l'écran le dit.
//!
//! # Le choix du backend
//!
//! eframe est configuré en **glow** (OpenGL) et non en wgpu pour la cohérence
//! avec `lem-app` — mais surtout, la vue elle-même n'utilise **aucune** API
//! graphique : elle ne peint que des polygones et du texte egui. Elle
//! fonctionne donc même si l'accélération matérielle tombe en logiciel.

use eframe::egui;
use lem_scene::{Bassin, CotesOuvrage, Ouvrage, Parois};
use lem_scene::essais;
use lem_scene::houle::ChampHoule;
use lem_scene::vue::{self, Cadrage, OptionsVue};

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([1180.0, 780.0])
            .with_min_inner_size([820.0, 560.0])
            .with_title("LEM — Bassin à houle (Djen Djen)"),
        ..Default::default()
    };

    eframe::run_native(
        "LEM — Bassin à houle",
        options,
        Box::new(|_cc| Ok(Box::new(App::default()))),
    )
}

/// L'état de l'application.
struct App {
    bassin: Bassin,
    cotes: CotesOuvrage,

    // --- Les entrées de houle, en RÉEL ---
    hm0_reel: f64,
    tp_reel: f64,
    gamma: f64,
    direction_deg: f64,

    // --- Le temps ---
    instant: f64,
    en_cours: bool,
    vitesse: f64,

    /// Niveau d'eau au-dessus du zéro hydrographique (m ZH).
    ///
    /// Entrée **distincte** de la houle : c'est elle qui règle le tirant d'eau
    /// de la maquette, donc la houle relative. Les essais de la campagne
    /// couvrent deux familles (pleine mer jusqu'à +0,90, basse mer jusqu'à
    /// −0,51) ; ignorer ce paramètre reviendrait à ne simuler qu'une seule
    /// famille.
    niveau_eau_m: f64,

    /// L'essai de la campagne actuellement chargé, si un bouton a été cliqué.
    essai_actif: Option<&'static str>,

    // --- Mise en cache du champ ---
    //
    // Reconstruire le champ à chaque image coûterait 64 résolutions de
    // dispersion (régula falsi) par image. On le reconstruit seulement quand une
    // entrée change.
    champ: Option<ChampHoule>,
    champ_valide_pour: Option<Signature>,

    cadrage: Cadrage,
    options_vue: OptionsVue,
    message: Option<String>,
}

/// Une empreinte des entrées qui déterminent le champ.
///
/// Comparer des `f64` par égalité exacte est correct ici : la valeur vient d'un
/// curseur, elle ne subit aucun calcul flottant entre deux images.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Signature {
    longueur: f64,
    largueur: f64,
    profondeur: f64,
    echelle: f64,
    parois: Parois,
    hm0: f64,
    tp: f64,
    gamma: f64,
    direction: f64,
}

impl Default for App {
    fn default() -> Self {
        Self {
            bassin: Bassin::default(),
            cotes: CotesOuvrage::default(),
            hm0_reel: 9.60,
            tp_reel: 14.20,
            gamma: 3.3,
            direction_deg: 0.0,
            instant: 0.0,
            en_cours: true,
            vitesse: 1.0,
            // A-6 est le cas de contrôle de la loi de Froude (Hs 9,60 · Tp 14,20).
            niveau_eau_m: 0.87,
            essai_actif: Some("A-6"),
            champ: None,
            champ_valide_pour: None,
            cadrage: Cadrage::default(),
            options_vue: OptionsVue::default(),
            message: None,
        }
    }
}

impl App {
    fn signature(&self) -> Signature {
        Signature {
            longueur: self.bassin.longueur_m,
            largueur: self.bassin.largeur_m,
            profondeur: self.bassin.profondeur_m,
            echelle: self.bassin.echelle,
            parois: self.bassin.parois,
            hm0: self.hm0_reel,
            tp: self.tp_reel,
            gamma: self.gamma,
            direction: self.direction_deg,
        }
    }

    /// Reconstruit le champ si une entrée a changé.
    fn assurer_champ(&mut self) {
        let sig = self.signature();
        if self.champ_valide_pour == Some(sig) && self.champ.is_some() {
            return;
        }
        match ChampHoule::construire(
            &self.bassin,
            self.hm0_reel,
            self.tp_reel,
            self.gamma,
            self.direction_deg,
        ) {
            Ok(c) => {
                self.champ = Some(c);
                self.message = None;
            }
            Err(e) => {
                self.champ = None;
                self.message = Some(e);
            }
        }
        self.champ_valide_pour = Some(sig);
    }
}

impl eframe::App for App {
    /// La logique : le temps avance ici, pas dans `ui`.
    ///
    /// ⚠️ Séparer les deux est ce qui rend l'animation **indépendante du taux de
    /// rafraîchissement de l'interface**. Si on avançait le temps dans `ui`, une
    /// fenêtre masquée (qui ne redessine pas) figerait la mer ; ici, `logic` est
    /// appelé à cadence régulière et le temps reste justé.
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        let pas = ctx.input(|i| i.stable_dt).min(0.1) as f64;

        if self.en_cours {
            self.instant += pas * self.vitesse;
            // Le temps est BORNÉ : au-delà d'une période de retour, les `f64`
            // de phase perdent en précision et le tracé se dégrade (crêtes qui
            // sautent). On reboucle sur 1000 s, ce qui est invisible à l'œil
            // parce que la mer n'est pas périodique sur cette durée.
            if self.instant > 1000.0 {
                self.instant -= 1000.0;
            }
            ctx.request_repaint();
        }

        self.assurer_champ();
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        self.assurer_champ();

        // --- Panneau des contrôles ---------------------------------------
        egui::Panel::left("controles")
            .resizable(true)
            .default_size(320.0)
            .show(ui, |ui| {
                egui::ScrollArea::vertical().show(ui, |ui| {
                    ui.heading("Bassin à houle");
                    ui.label(
                        egui::RichText::new("Jumeau numérique — bassin N°01, Djen Djen")
                            .small()
                            .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                    );
                    ui.separator();

                    // ---- Les essais de la campagne ----------------------
                    //
                    // Neuf essais, du tableau 4.1 du rapport d'étude. Cliquer
                    // charge Hs, Tp ET le niveau d'eau. Le niveau est une entrée
                    // distincte : il détermine le tirant d'eau de la maquette,
                    // donc la houle relative.
                    ui.label(
                        egui::RichText::new("ESSAIS DE LA CAMPAGNE (Djen Djen)")
                            .small()
                            .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                    );
                    ui.label(
                        egui::RichText::new(
                            "Tableau 4.1 · houles réfractées MODIMAR, secteur N340°",
                        )
                        .small()
                        .color(egui::Color32::from_rgb(0x5a, 0x6b, 0x7c)),
                    );
                    ui.horizontal_wrapped(|ui| {
                        for e in essais::ESSAIS {
                            let actif = self.essai_actif == Some(e.code);
                            if ui
                                .selectable_label(actif, e.code)
                                .on_hover_text(e.libelle_long())
                                .clicked()
                            {
                                // Choisir un essai charge ses conditions.
                                self.hm0_reel = e.hs_m;
                                self.tp_reel = e.tp_s;
                                self.niveau_eau_m = e.niveau_m;
                                self.direction_deg = 0.0; // Hs est déjà réfracté
                                self.essai_actif = Some(e.code);
                                self.en_cours = true;
                                self.instant = 0.0;
                            }
                        }
                    });
                    if let Some(e) = self.essai_actif.and_then(essais::par_code) {
                        ui.label(
                            egui::RichText::new(format!(
                                "{} : TR {:.0} ans · niveau {:+.2} m ZH · {:.0} min",
                                e.code, e.periode_retour_ans as f64, e.niveau_m, e.duree_min
                            ))
                            .small()
                            .color(egui::Color32::from_rgb(0x4a, 0x9e, 0xd8)),
                        );
                    }

                    ui.add_space(6.0);
                    ui.separator();

                    // ---- Houle réelle ----
                    ui.label(
                        egui::RichText::new("HOULE (pleine échelle)")
                            .small()
                            .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                    );
                    ui.add(
                        egui::Slider::new(&mut self.hm0_reel, 6.00..=10.50)
                            .text("Hs (m)")
                            .suffix(" m")
                            .fixed_decimals(2),
                    );
                    ui.add(
                        egui::Slider::new(&mut self.tp_reel, 12.00..=15.30)
                            .text("Tp (s)")
                            .suffix(" s")
                            .fixed_decimals(2),
                    );
                    // Le niveau d'eau : entrée DISTINCTE de la houle. Il fixe le
                    // tirant d'eau de la maquette, et donc ce que la houle a
                    // devant elle. Les essais couvrent deux familles (pleine et
                    // basse mer) : le curseur va donc de −0,60 à +1,00 m ZH.
                    ui.add(
                        egui::Slider::new(&mut self.niveau_eau_m, -0.60..=1.00)
                            .text("niveau d'eau (ZH)")
                            .suffix(" m")
                            .fixed_decimals(2),
                    );
                    ui.add(
                        egui::Slider::new(&mut self.gamma, 1.0..=5.0)
                            .text("γ JONSWAP")
                            .fixed_decimals(1),
                    );
                    ui.add(
                        egui::Slider::new(&mut self.direction_deg, -80.0..=80.0)
                            .text("incidence (°)")
                            .suffix("°")
                            .fixed_decimals(0),
                    );

                    ui.add_space(6.0);
                    ui.separator();

                    // ---- Le bassin ----
                    ui.label(
                        egui::RichText::new("BASSIN (cotes réelles)")
                            .small()
                            .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                    );
                    ui.add(
                        egui::Slider::new(&mut self.bassin.longueur_m, 10.0..=60.0)
                            .text("longueur")
                            .suffix(" m")
                            .fixed_decimals(1),
                    );
                    ui.add(
                        egui::Slider::new(&mut self.bassin.largeur_m, 6.0..=40.0)
                            .text("largeur")
                            .suffix(" m")
                            .fixed_decimals(1),
                    );
                    ui.add(
                        egui::Slider::new(&mut self.bassin.profondeur_m, 0.4..=3.0)
                            .text("profondeur d'eau")
                            .suffix(" m")
                            .fixed_decimals(2),
                    );
                    // L'échelle : on saisit le DÉNOMINATEUR, c'est l'usage au labo.
                    let mut denominateur = 1.0 / self.bassin.lambda();
                    if ui
                        .add(
                            egui::Slider::new(&mut denominateur, 10.0..=100.0)
                                .text("échelle 1/n")
                                .fixed_decimals(0),
                        )
                        .changed()
                    {
                        self.bassin.echelle = 1.0 / denominateur;
                    }

                    ui.horizontal(|ui| {
                        ui.label("parois");
                        ui.selectable_value(
                            &mut self.bassin.parois,
                            Parois::Absorbantes,
                            "absorbe",
                        );
                        ui.selectable_value(
                            &mut self.bassin.parois,
                            Parois::Reflechissantes,
                            "réfléchit",
                        );
                    });
                    if self.bassin.parois == Parois::Reflechissantes {
                        ui.label(
                            egui::RichText::new(
                                "cuve fermée → clapotis (nœuds fixes, tracés en ambre)",
                            )
                            .small()
                            .color(egui::Color32::from_rgb(0xff, 0xb3, 0x00)),
                        );
                    }

                    ui.add_space(6.0);
                    ui.separator();

                    // ---- Le temps ----
                    ui.label(
                        egui::RichText::new("TEMPS")
                            .small()
                            .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                    );
                    ui.horizontal(|ui| {
                        let libelle = if self.en_cours { "⏸ pause" } else { "▶ lecture" };
                        if ui.button(libelle).clicked() {
                            self.en_cours = !self.en_cours;
                        }
                        if ui.button("⟲ t = 0").clicked() {
                            self.instant = 0.0;
                        }
                    });
                    ui.add(
                        egui::Slider::new(&mut self.vitesse, 0.0..=4.0)
                            .text("vitesse")
                            .fixed_decimals(1),
                    );
                    ui.label(format!("t = {:.3} s modèle", self.instant));

                    ui.add_space(6.0);
                    ui.separator();
                    ui.label(
                        egui::RichText::new("AFFICHAGE")
                            .small()
                            .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                    );
                    ui.checkbox(&mut self.options_vue.montrer_noeuds, "nœuds du clapotis");
                    ui.checkbox(&mut self.options_vue.montrer_cubes, "cubes de carapace");
                    ui.checkbox(&mut self.options_vue.montrer_cotes, "cotes");
                    ui.add(
                        egui::Slider::new(&mut self.cadrage.exageration_verticale, 1.0..=20.0)
                            .text("exagération verticale")
                            .fixed_decimals(1),
                    );
                });
            });

        // --- Panneau central ---------------------------------------------
        egui::CentralPanel::default().show(ui, |ui| {
            match (&self.champ, &self.message) {
                (Some(champ), _) => {
                    let ouvrage = Ouvrage::generer(&self.bassin, self.cotes, 0.02);
                    vue::dessiner(
                        ui,
                        &self.bassin,
                        champ,
                        &ouvrage,
                        self.instant,
                        self.cadrage,
                        self.options_vue,
                    );

                    ui.add_space(8.0);
                    self.panneau_mesures(ui, champ, &ouvrage);
                }
                (None, Some(msg)) => {
                    ui.label(
                        egui::RichText::new("Aucun champ calculable")
                            .size(24.0)
                            .color(egui::Color32::from_rgb(0x7d, 0x8f, 0xa0)),
                    );
                    ui.add_space(4.0);
                    ui.label(
                        egui::RichText::new(msg.as_str())
                            .size(14.0)
                            .color(egui::Color32::from_rgb(0xff, 0xb3, 0x00)),
                    );
                    ui.add_space(8.0);
                    ui.label("Un cas sans champ n'affiche pas de courbe — il n'affiche pas zéro.");
                }
                (None, None) => {
                    ui.label("Calcul en cours…");
                }
            }
        });
    }
}

impl App {
    /// Le tableau des grandeurs — la même information que le tracé, en chiffres.
    ///
    /// ⚠️ C'est ce panneau qui rend la vue **vérifiable** : un tracé sans
    /// valeurs ne se contrôle pas, un tableau si.
    fn panneau_mesures(&self, ui: &mut egui::Ui, champ: &ChampHoule, ouvrage: &Ouvrage) {
        let (hm0_m, tp_m) = self.bassin.houle_modele(self.hm0_reel, self.tp_reel);
        let l_m = self.bassin.longueur_onde(tp_m).ok();
        let fr = self.bassin.nombre_froude(tp_m);

        egui::Frame::new()
            .fill(egui::Color32::from_rgb(0x19, 0x22, 0x2c))
            .stroke(egui::Stroke::new(1.0, egui::Color32::from_rgb(0x2b, 0x38, 0x46)))
            .inner_margin(10)
            .show(ui, |ui| {
                ui.label(
                    egui::RichText::new("GRANDEURS — modèle / réel")
                        .small()
                        .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                );
                ui.add_space(4.0);

                egui::Grid::new("mesures")
                    .num_columns(3)
                    .spacing([18.0, 4.0])
                    .show(ui, |ui| {
                        let entete = |ui: &mut egui::Ui, t: &str| {
                            ui.label(
                                egui::RichText::new(t)
                                    .small()
                                    .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                            );
                        };
                        entete(ui, "grandeur");
                        entete(ui, "modèle");
                        entete(ui, "réel");
                        ui.end_row();

                        let ligne = |ui: &mut egui::Ui, nom: &str, m: String, r: String| {
                            ui.label(nom);
                            ui.label(egui::RichText::new(m).monospace());
                            ui.label(egui::RichText::new(r).monospace());
                            ui.end_row();
                        };

                        ligne(
                            ui,
                            "Hm0",
                            format!("{hm0_m:.4} m"),
                            format!("{:.2} m", self.hm0_reel),
                        );
                        ligne(
                            ui,
                            "Tp",
                            format!("{tp_m:.4} s"),
                            format!("{:.2} s", self.tp_reel),
                        );
                        match l_m {
                            Some(l) => ligne(
                                ui,
                                "longueur d'onde L",
                                format!("{l:.4} m"),
                                format!("{:.2} m", l / self.bassin.lambda()),
                            ),
                            None => ligne(ui, "longueur d'onde L", "non résolue".into(), "—".into()),
                        }
                        ligne(
                            ui,
                            "profondeur d",
                            format!("{:.4} m", self.bassin.profondeur_modele()),
                            format!("{:.2} m", self.bassin.profondeur_m),
                        );
                        ligne(
                            ui,
                            "échelle",
                            "1 modèle".into(),
                            format!("1/{:.0}", 1.0 / self.bassin.lambda()),
                        );
                    });

                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    ui.label(format!("{} composantes", champ.nb_composantes()));
                    ui.separator();
                    ui.label(format!("Hm0 reconstitué {:.4} m", champ.hm0_reconstitue()));
                    if let Some(fr) = fr {
                        ui.separator();
                        ui.label(format!("Fr = {fr:.3}"));
                    }
                });
                ui.add_space(4.0);
                ui.label(
                    egui::RichText::new(format!(
                        "Ouvrage : {} cubes de {:.2} cm · talus 1:{:.1} · berme {:.1} cm",
                        ouvrage.nb_cubes(),
                        ouvrage.cube_modele() * 100.0,
                        ouvrage.cotes.cot_alpha,
                        ouvrage.cotes.berme_largeur_m * ouvrage.lambda * 100.0,
                    ))
                    .small()
                    .color(egui::Color32::from_rgb(0x82, 0x9a, 0xb1)),
                );
            });
    }
}
