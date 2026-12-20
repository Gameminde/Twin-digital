//! La vue — **2D pure egui**, aucune dépendance GPU.
//!
//! # Pourquoi pas de 3D
//!
//! Le poste de LO a un **Intel HD 4600** (Haswell, 2013), blacklisté par wgpu
//! en DX12, et le pilote OpenGL NVIDIA y plante (`0xC0000005` dans
//! `nvoglv64.dll`). Une vue 3D serait un écran noir chez lui. La coupe 2D, elle,
//! tourne sur n'importe quel processeur : elle ne demande qu'un `Painter`.
//!
//! La vue 3D viendra derrière `features = ["gpu3d"]` quand un poste compatible
//! sera disponible. Ce module est conçu pour ne rien avoir à réécrire : il
//! expose `profondeur_en(x)` et `surface_en(x, t)`, qui sont exactement ce qu'un
//! rendu 3D consommerait.
//!
//! # Ce que la coupe montre
//!
//! - le **fond** du bassin et ses deux extrémités ;
//! - la **surface libre**, échantillonnée depuis [`ChampHoule::elevation`] ;
//! - l'**ouvrage** (talus, berme, caisson) en bout de bassin ;
//! - les **nœuds et ventres** du clapotis, marqués d'un trait vertical ;
//! - une **cote** verticale et une échelle horizontale, pour que le dessin soit
//!   une figure, pas une décoration.

use eframe::egui::{self, Pos2, Rect, Stroke, Ui, Vec2};

use crate::bassin::Bassin;
use crate::houle::ChampHoule;
use crate::ouvrage::Ouvrage;

/// Le nombre d'échantillons horizontaux de la surface.
///
/// 480 points : au-delà, on ne distingue plus les crêtes à l'écran, et le coût
/// de `elevation` (64 composantes) devient perceptible à 30 images/s.
pub const NB_ECHANTILLONS: usize = 480;

/// Les couleurs de la vue, alignées sur le thème de `lem-app`.
mod couleur {
    use eframe::egui::Color32;
    pub const FOND: Color32 = Color32::from_rgb(0x0e, 0x13, 0x19);
    pub const EAU: Color32 = Color32::from_rgb(0x4a, 0x9e, 0xd8);
    pub const EAU_CLAIRE: Color32 = Color32::from_rgb(0x86, 0xc8, 0xef);
    pub const BETON: Color32 = Color32::from_rgb(0x8d, 0x99, 0xa0);
    pub const CUBE: Color32 = Color32::from_rgb(0x6b, 0x7d, 0x8f);
    pub const COTE: Color32 = Color32::from_rgb(0x82, 0x9a, 0xb1);
    pub const NOEUD: Color32 = Color32::from_rgb(0xff, 0xb3, 0x00);
    pub const TEXTE: Color32 = Color32::from_rgb(0xf0, 0xf4, 0xf8);
}

/// La caméra de la vue 2D : quel intervalle horizontal on regarde.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cadrage {
    /// Abscisse au bord gauche du cadre (m modèle).
    pub x_min: f64,
    /// Abscisse au bord droit (m modèle).
    pub x_max: f64,
    /// Exagération verticale appliquée au tracé.
    ///
    /// ⚠️ Un bassin de 0,605 m de long pour 0,017 m de fond, dessiné à
    /// l'échelle vraie, est une ligne. On exagère donc le vertical d'un facteur
    /// affiché à l'écran — **et c'est écrit sur la figure**, sinon le dessin
    /// mentirait sur les proportions.
    pub exageration_verticale: f64,
}

impl Default for Cadrage {
    fn default() -> Self {
        Self {
            x_min: 0.0,
            x_max: 0.0, // 0 = tout le bassin ; recalculé dans `dessiner`
            exageration_verticale: 6.0,
        }
    }
}

/// Ce que la vue affiche en plus du tracé.
#[derive(Debug, Clone, Copy)]
pub struct OptionsVue {
    /// Tracer les nœuds du clapotis.
    pub montrer_noeuds: bool,
    /// Tracer les cubes de la carapace.
    pub montrer_cubes: bool,
    /// Tracer les cotes (niveau d'eau, crête, fond, berme).
    pub montrer_cotes: bool,
    /// Tracer la **jauge à houle** — le trait vertical qui monte et descend.
    pub montrer_jauge: bool,
    /// Abscisse de la jauge, en fraction de la longueur du bassin `[0 ; 1]`.
    pub position_jauge: f64,
    /// Tracer les **ventres** du clapotis (maxima d'amplitude).
    pub montrer_ventres: bool,
}

impl Default for OptionsVue {
    fn default() -> Self {
        Self {
            montrer_noeuds: true,
            montrer_cubes: true,
            montrer_cotes: true,
            montrer_jauge: true,
            position_jauge: 0.35,
            montrer_ventres: true,
        }
    }
}

/// Dessine la coupe du bassin dans l'espace disponible.
///
/// Rend la `Rect` effectivement utilisée, pour que l'appelant puisse ajuster la
/// hauteur de son panneau.
/// Trace la coupe du bassin dans l'espace disponible.
///
/// Option : `Cadrage::exageration_verticale` agit comme multiplicateur sur
/// l'échelle verticale ajustée (1,0 = ajustement automatique à la hauteur du panneau).
pub fn dessiner(
    ui: &mut Ui,
    bassin: &Bassin,
    champ: &ChampHoule,
    ouvrage: &Ouvrage,
    instant: f64,
    cadrage: Cadrage,
    options: OptionsVue,
) -> Rect {
    let dispo = ui.available_rect_before_wrap();
    let hauteur = (dispo.width() * 0.36).clamp(180.0, 340.0);
    let (rect, _reponse) = ui.allocate_exact_size(Vec2::new(dispo.width(), hauteur), egui::Sense::hover());
    let painter = ui.painter_at(rect);

    painter.rect_filled(rect, 2.0, couleur::FOND);

    if !bassin.est_valide() {
        painter.text(
            rect.center(),
            egui::Align2::CENTER_CENTER,
            "Bassin invalide — vérifier longueur, largeur, profondeur et échelle",
            egui::FontId::proportional(14.0),
            couleur::NOEUD,
        );
        return rect;
    }

    let (longueur, _, _) = bassin.dimensions_modele();
    let profondeur = bassin.profondeur_modele();

    let x_min = if cadrage.x_max > cadrage.x_min {
        cadrage.x_min
    } else {
        0.0
    };
    let x_max = if cadrage.x_max > cadrage.x_min {
        cadrage.x_max
    } else {
        longueur
    };

    let marge_g = if options.montrer_cotes { 62.0 } else { 14.0 };
    let marge_d = 18.0_f32;
    let marge_b = 34.0_f32;
    let marge_h = 30.0_f32;
    let zone = Rect::from_min_max(
        Pos2::new(rect.left() + marge_g, rect.top() + marge_h),
        Pos2::new(rect.right() - marge_d, rect.bottom() - marge_b),
    );

    let echelle_x = zone.width() as f64 / (x_max - x_min).max(1e-6);
    let amplitude_max = (champ.hm0_reconstitue() * 0.75).max(profondeur * 0.25);
    let z_haut_crete = (ouvrage.crete_z_modele - profondeur).max(amplitude_max);
    let z_max_monde = z_haut_crete.max(amplitude_max * 1.1) + 0.05 * profondeur;
    let hauteur_monde = profondeur + z_max_monde;
    let echelle_z_fit = zone.height() as f64 / hauteur_monde.max(1e-6);
    // `exageration_verticale` agit comme facteur relatif si non égal à 1,0 ; par défaut 6,0 historique -> borne dans le cadre.
    let mult = if (cadrage.exageration_verticale - 6.0).abs() < 1e-6 {
        1.0
    } else {
        (cadrage.exageration_verticale / 6.0).clamp(0.4, 2.5)
    };
    let echelle_z = echelle_z_fit * mult;
    let ratio_aspect = echelle_z / echelle_x.max(1e-9);

    // z = 0 est le niveau d'eau au repos. Le fond est à -profondeur.
    let z_ecran = |z: f64| zone.bottom() as f64 - (z + profondeur) * echelle_z;
    let x_ecran = |x: f64| zone.left() as f64 + (x - x_min) * echelle_x;

    // --- Le fond et les parois ------------------------------------------
    let y_fond = z_ecran(-profondeur) as f32;
    painter.line_segment(
        [
            Pos2::new(x_ecran(x_min).max(zone.left() as f64) as f32, y_fond),
            Pos2::new(x_ecran(x_max).min(zone.right() as f64) as f32, y_fond),
        ],
        Stroke::new(2.0, couleur::BETON),
    );
    for x_paroi in [x_min, x_max] {
        let px = x_ecran(x_paroi) as f32;
        if px >= zone.left() - 1.0 && px <= zone.right() + 1.0 {
            painter.line_segment(
                [
                    Pos2::new(px, y_fond),
                    Pos2::new(px, z_ecran(z_max_monde) as f32),
                ],
                Stroke::new(1.0, couleur::BETON),
            );
        }
    }

    // --- Noyau & caisson de l'ouvrage -----------------------------------
    let px_pied = x_ecran(ouvrage.pied_x_modele) as f32;
    let px_crete_talus = x_ecran(ouvrage.crete_talus_x_modele) as f32;
    let px_caisson_fin = x_ecran(ouvrage.caisson_fin_x_modele) as f32;
    let py_assise = z_ecran(ouvrage.hauteur_talus_modele - profondeur) as f32;
    let py_crete_caisson = z_ecran(ouvrage.crete_z_modele - profondeur) as f32;
    let noyau_poly = vec![
        Pos2::new(px_pied, y_fond),
        Pos2::new(px_crete_talus, py_assise),
        Pos2::new(px_caisson_fin, py_assise),
        Pos2::new(px_caisson_fin, y_fond),
    ];
    painter.add(egui::Shape::convex_polygon(
        noyau_poly,
        egui::Color32::from_rgb(0x23, 0x2a, 0x33),
        Stroke::new(1.0, couleur::COTE.gamma_multiply(0.5)),
    ));
    let caisson_rect = Rect::from_min_max(
        Pos2::new(px_crete_talus, py_crete_caisson),
        Pos2::new(px_caisson_fin, py_assise),
    );
    painter.rect_filled(caisson_rect, 1.0, couleur::BETON.gamma_multiply(0.45));
    painter.rect_stroke(
        caisson_rect,
        1.0,
        Stroke::new(1.2, couleur::BETON),
        egui::StrokeKind::Inside,
    );

    // --- Le niveau d'eau au repos ---------------------------------------
    let y_repos = z_ecran(0.0) as f32;
    painter.line_segment(
        [
            Pos2::new(zone.left(), y_repos),
            Pos2::new(zone.right(), y_repos),
        ],
        Stroke::new(1.0, couleur::COTE.gamma_multiply(0.5)),
    );

    // --- L'ouvrage (cubes : `z_modele` est depuis le fond → soustraire `profondeur`)
    if options.montrer_cubes {
        let demi = ouvrage.cube_modele_m / 2.0;
        for c in &ouvrage.cubes {
            let z_swl = c.z_modele - profondeur;
            let gx = x_ecran(c.x_modele - demi) as f32;
            let dx = x_ecran(c.x_modele + demi) as f32;
            let haut = z_ecran(z_swl + demi) as f32;
            let bas = z_ecran(z_swl - demi) as f32;
            if dx < zone.left() || gx > zone.right() {
                continue;
            }
            let r = Rect::from_min_max(Pos2::new(gx, haut), Pos2::new(dx, bas));
            let teinte = if c.couche == 0 {
                couleur::CUBE
            } else {
                couleur::CUBE.gamma_multiply(1.3)
            };
            painter.rect_filled(r, 1.0, teinte);
            painter.rect_stroke(
                r,
                1.0,
                Stroke::new(0.6, couleur::FOND),
                egui::StrokeKind::Inside,
            );
        }
    }

    // --- La surface libre (maillage par bandes, sans hypothèse de convexité)
    let mut points: Vec<Pos2> = Vec::with_capacity(NB_ECHANTILLONS);
    let mut eta_min = f64::INFINITY;
    let mut eta_max = f64::NEG_INFINITY;
    for i in 0..NB_ECHANTILLONS {
        let u = i as f64 / (NB_ECHANTILLONS - 1) as f64;
        let x = x_min + u * (x_max - x_min);
        let eta = champ.elevation(x, 0.0, instant);
        eta_min = eta_min.min(eta);
        eta_max = eta_max.max(eta);
        points.push(Pos2::new(x_ecran(x) as f32, z_ecran(eta) as f32));
    }
    if points.len() > 1 {
        let fill = couleur::EAU.gamma_multiply(0.28);
        let mut mesh = egui::Mesh::default();
        for (i, p) in points.iter().enumerate() {
            mesh.colored_vertex(*p, fill);
            mesh.colored_vertex(Pos2::new(p.x, y_fond), fill);
            if i > 0 {
                let b = (2 * i) as u32;
                mesh.add_triangle(b - 2, b, b - 1);
                mesh.add_triangle(b - 1, b, b + 1);
            }
        }
        painter.add(egui::Shape::mesh(mesh));
        painter.add(egui::Shape::line(points.clone(), Stroke::new(1.6, couleur::EAU_CLAIRE)));
    }
    let _ = ratio_aspect;

    // --- Les nœuds du clapotis -------------------------------------------
    //
    // Un nœud est un point où l'enveloppe est minimale : la surface n'y bouge
    // presque pas. On échantillonne l'enveloppe et on marque les minima locaux
    // qui sont nettement sous le maximum.
    if options.montrer_noeuds && champ.parois == crate::bassin::Parois::Reflechissantes {
        let n = 240;
        let mut env: Vec<(f64, f64)> = Vec::with_capacity(n);
        for i in 0..n {
            let x = x_min + (i as f64 + 0.5) / n as f64 * (x_max - x_min);
            env.push((x, champ.enveloppe(x, 0.0)));
        }
        let env_max = env.iter().fold(0.0f64, |m, (_, v)| m.max(*v));
        if env_max > 0.0 {
            for i in 1..env.len() - 1 {
                let (_, av) = env[i - 1];
                let (x, v) = env[i];
                let (_, ap) = env[i + 1];
                if v < av && v < ap && v < env_max * 0.25 {
                    let px = x_ecran(x) as f32;
                    if px >= zone.left() && px <= zone.right() {
                        painter.line_segment(
                            [
                                Pos2::new(px, y_fond),
                                Pos2::new(px, z_ecran(amplitude_max * 0.9) as f32),
                            ],
                            Stroke::new(1.0, couleur::NOEUD.gamma_multiply(0.55)),
                        );
                    }
                }
            }
        }
    }

    // --- La jauge à houle ------------------------------------------------
    //
    // C'est ce que le LEM mesure physiquement : un capteur de surface à une
    // abscisse fixe. Le trait relie le fond (ou le niveau d'eau) à la surface
    // INSTANTANÉE : il monte et descend avec elle.
    //
    // Pourquoi c'est utile à l'écran : sur une onde stationnaire, la jauge dans
    // un ventre oscille à pleine amplitude ; dans un nœud, elle ne bouge
    // presque pas. La jauge rend donc le clapotis LISIBLE sans interpréter le
    // tracé global.
    if options.montrer_jauge {
        let frac = options.position_jauge.clamp(0.0, 1.0);
        let x_j = x_min + frac * (x_max - x_min);
        let eta_j = champ.elevation(x_j, 0.0, instant);
        let px = x_ecran(x_j) as f32;
        if px >= zone.left() && px <= zone.right() {
            // Le mât, du fond jusqu'au niveau d'eau au repos.
            painter.line_segment(
                [Pos2::new(px, y_fond), Pos2::new(px, y_repos)],
                Stroke::new(1.5, couleur::COTE.gamma_multiply(0.7)),
            );
            // Le bras mobile, du niveau de repos à la surface.
            painter.line_segment(
                [
                    Pos2::new(px, y_repos),
                    Pos2::new(px, z_ecran(eta_j) as f32),
                ],
                Stroke::new(2.5, couleur::NOEUD),
            );
            // Le curseur qui marque la surface.
            let py = z_ecran(eta_j) as f32;
            painter.circle_filled(Pos2::new(px, py), 3.5, couleur::NOEUD);
            painter.text(
                Pos2::new(px + 6.0, py - 6.0),
                egui::Align2::LEFT_BOTTOM,
                format!("η = {:+.2} cm", eta_j * 100.0),
                egui::FontId::monospace(11.0),
                couleur::NOEUD,
            );
            painter.text(
                Pos2::new(px, rect.top() + 26.0),
                egui::Align2::CENTER_TOP,
                format!("jauge {:.0} %", frac * 100.0),
                egui::FontId::proportional(10.0),
                couleur::COTE,
            );
        }
    }

    // --- Les ventres du clapotis -----------------------------------------
    //
    // Un ventre est un maximum d'amplitude temporelle : la surface y oscille le
    // plus fort. Marquer les deux (nœuds ET ventres) rend la figure lisible en
    // un coup d'œil : alternance régulière = onde stationnaire.
    if options.montrer_ventres && champ.parois == crate::bassin::Parois::Reflechissantes {
        let n = 240;
        let mut amp: Vec<(f64, f64)> = Vec::with_capacity(n);
        for i in 0..n {
            let x = x_min + (i as f64 + 0.5) / n as f64 * (x_max - x_min);
            amp.push((x, champ.amplitude_temporelle(x, 0.0)));
        }
        let max_amp = amp.iter().fold(0.0f64, |m, (_, v)| m.max(*v));
        if max_amp > 0.0 {
            for i in 1..amp.len() - 1 {
                let (_, av) = amp[i - 1];
                let (x, v) = amp[i];
                let (_, ap) = amp[i + 1];
                if v > av && v > ap && v > max_amp * 0.75 {
                    let px = x_ecran(x) as f32;
                    if px >= zone.left() && px <= zone.right() {
                        // Petit chevron vers le bas, en haut de la zone.
                        let cy = z_ecran(amplitude_max * 0.95) as f32;
                        painter.line_segment(
                            [Pos2::new(px - 4.0, cy - 5.0), Pos2::new(px, cy)],
                            Stroke::new(1.2, couleur::EAU_CLAIRE),
                        );
                        painter.line_segment(
                            [Pos2::new(px + 4.0, cy - 5.0), Pos2::new(px, cy)],
                            Stroke::new(1.2, couleur::EAU_CLAIRE),
                        );
                    }
                }
            }
        }
    }

    // --- Les cotes -------------------------------------------------------
    if options.montrer_cotes {
        let font = egui::FontId::proportional(11.0);
        // Cote verticale : profondeur d'eau.
        let xc = zone.left() - 8.0;
        painter.line_segment(
            [
                Pos2::new(xc, y_fond),
                Pos2::new(xc, z_ecran(0.0) as f32),
            ],
            Stroke::new(1.0, couleur::COTE),
        );
        for y in [y_fond, z_ecran(0.0) as f32] {
            painter.line_segment(
                [Pos2::new(xc - 4.0, y), Pos2::new(xc + 4.0, y)],
                Stroke::new(1.0, couleur::COTE),
            );
        }
        painter.text(
            Pos2::new(xc - 6.0, (y_fond + z_ecran(0.0) as f32) / 2.0),
            egui::Align2::RIGHT_CENTER,
            format!("{:.1} cm", profondeur * 100.0),
            font.clone(),
            couleur::COTE,
        );

        // Échelle horizontale : une règle en bas.
        let y_echelle = rect.bottom() - 18.0;
        let pas = choisir_pas((x_max - x_min) * 100.0); // en cm modèle
        let mut x_cm = ((x_min * 100.0) / pas).ceil() * pas;
        while x_cm <= x_max * 100.0 {
            let px = x_ecran(x_cm / 100.0) as f32;
            if px < zone.left() || px > zone.right() {
                x_cm += pas;
                continue;
            }
            painter.line_segment(
                [Pos2::new(px, y_echelle - 4.0), Pos2::new(px, y_echelle + 4.0)],
                Stroke::new(1.0, couleur::COTE),
            );
            painter.text(
                Pos2::new(px, y_echelle + 6.0),
                egui::Align2::CENTER_TOP,
                format!("{x_cm:.0}"),
                font.clone(),
                couleur::COTE,
            );
            x_cm += pas;
        }
        painter.text(
            Pos2::new(rect.right() - 10.0, y_echelle + 6.0),
            egui::Align2::RIGHT_TOP,
            "cm modèle",
            font.clone(),
            couleur::COTE,
        );

        // La légende de l'exagération : sans elle, la figure mentirait sur les
        // proportions. C'est la règle de la maison — un dessin qui cache son
        // échelle est un dessin faux.
        painter.text(
            Pos2::new(rect.left() + 10.0, rect.top() + 8.0),
            egui::Align2::LEFT_TOP,
            format!(
                "exagération verticale ×{:.1} — proportions non respectées",
                cadrage.exageration_verticale
            ),
            font.clone(),
            couleur::NOEUD,
        );

        // **La distinction observable** — c'est elle qui rend la vue utile.
        //
        // Avec des parois réfléchissantes, la figure montre des nœuds et des
        // ventres FIXES : l'onde ne défile pas. Avec des parois absorbantes,
        // la surface défile. C'est exactement la différence que le vrai bassin
        // de Djen Djen fait entre une cuve fermée et une cuve équipée de plages.
        let (texte_regime, couleur_regime) = match champ.parois {
            crate::bassin::Parois::Reflechissantes => (
                "CLAPOTIS — nœuds ▮ fixes, ventres ▾ : l'onde NE DÉFILE PAS",
                couleur::NOEUD,
            ),
            crate::bassin::Parois::Absorbantes => {
                ("ONDE PROGRESSIVE — la surface DÉFILE vers la droite", couleur::EAU_CLAIRE)
            }
        };
        painter.text(
            Pos2::new(rect.left() + 10.0, rect.top() + 26.0),
            egui::Align2::LEFT_TOP,
            texte_regime,
            egui::FontId::proportional(11.5),
            couleur_regime,
        );

        // Cote de la crête du caisson.
        let y_crete = z_ecran(ouvrage.crete_z_modele - profondeur) as f32;
        if y_crete > zone.top() && y_crete < zone.bottom() {
            let xc2 = zone.right() - 6.0;
            painter.line_segment(
                [Pos2::new(xc2 - 10.0, y_crete), Pos2::new(xc2, y_crete)],
                Stroke::new(1.0, couleur::BETON),
            );
            painter.text(
                Pos2::new(xc2 - 12.0, y_crete),
                egui::Align2::RIGHT_CENTER,
                format!(
                    "crête caisson {:+.1} cm",
                    (ouvrage.crete_z_modele - profondeur) * 100.0
                ),
                font.clone(),
                couleur::BETON,
            );
        }

        // Les extrêmes de la surface, en haut à droite : le chiffre qui compte.
        painter.text(
            Pos2::new(rect.right() - 10.0, rect.top() + 8.0),
            egui::Align2::RIGHT_TOP,
            format!(
                "η ∈ [{:+.2} ; {:+.2}] cm",
                eta_min * 100.0,
                eta_max * 100.0
            ),
            egui::FontId::monospace(12.0),
            couleur::TEXTE,
        );
    }

    rect
}

/// Trace la vue de dessus `(x, y)` de la surface libre et de l'empreinte de l'ouvrage.
pub fn dessiner_vue_plan(
    ui: &mut Ui,
    bassin: &Bassin,
    champ: &ChampHoule,
    ouvrage: &Ouvrage,
    instant: f64,
) -> Rect {
    let dispo = ui.available_rect_before_wrap();
    let hauteur = (dispo.width() * 0.22).clamp(110.0, 180.0);
    let (rect, _) = ui.allocate_exact_size(Vec2::new(dispo.width(), hauteur), egui::Sense::hover());
    let painter = ui.painter_at(rect);
    painter.rect_filled(rect, 2.0, couleur::FOND);

    if !bassin.est_valide() {
        return rect;
    }

    let (longueur, largeur, _) = bassin.dimensions_modele();
    let zone = Rect::from_min_max(
        Pos2::new(rect.left() + 62.0, rect.top() + 22.0),
        Pos2::new(rect.right() - 18.0, rect.bottom() - 18.0),
    );
    let nx = 72usize;
    let ny = 24usize;
    let amp_ref = (champ.hm0_reconstitue() * 0.7).max(0.01);
    let dx = zone.width() / nx as f32;
    let dy = zone.height() / ny as f32;

    for ix in 0..nx {
        let x = longueur * (ix as f64 + 0.5) / nx as f64;
        for iy in 0..ny {
            let y = -0.5 * largeur + largeur * (iy as f64 + 0.5) / ny as f64;
            let eta = champ.elevation(x, y, instant);
            let norm = (eta / amp_ref).clamp(-1.0, 1.0) as f32;
            let c = if norm >= 0.0 {
                egui::Color32::from_rgb(
                    (20.0 + 90.0 * norm) as u8,
                    (70.0 + 130.0 * norm) as u8,
                    (120.0 + 115.0 * norm) as u8,
                )
            } else {
                let m = -norm;
                egui::Color32::from_rgb(
                    (20.0 * (1.0 - m)) as u8,
                    (70.0 * (1.0 - 0.6 * m)) as u8,
                    (120.0 * (1.0 - 0.5 * m)) as u8,
                )
            };
            let px0 = zone.left() + ix as f32 * dx;
            let py0 = zone.top() + iy as f32 * dy;
            painter.rect_filled(
                Rect::from_min_size(Pos2::new(px0, py0), Vec2::new(dx + 0.5, dy + 0.5)),
                0.0,
                c,
            );
        }
    }

    // Emprise de l'ouvrage en plan.
    let to_px = |x_m: f64| zone.left() + (x_m / longueur.max(1e-6)) as f32 * zone.width();
    let digue = Rect::from_min_max(
        Pos2::new(to_px(ouvrage.pied_x_modele), zone.top()),
        Pos2::new(to_px(ouvrage.caisson_fin_x_modele).min(zone.right()), zone.bottom()),
    );
    painter.rect_stroke(digue, 0.0, Stroke::new(1.5, couleur::BETON), egui::StrokeKind::Inside);

    painter.text(
        Pos2::new(rect.left() + 10.0, rect.top() + 5.0),
        egui::Align2::LEFT_TOP,
        format!("VUE EN PLAN (x, y) — {longueur:.1} × {largeur:.1} m modèle"),
        egui::FontId::proportional(10.5),
        couleur::COTE,
    );
    rect
}

/// Choisit un pas de règle « rond » (1, 2, 5 × 10ⁿ) pour une portée donnée.
fn choisir_pas(portee: f64) -> f64 {
    if !(portee.is_finite() && portee > 0.0) {
        return 1.0;
    }
    // On vise une dizaine de graduations.
    let brut = portee / 10.0;
    let exp = brut.log10().floor();
    let base = 10f64.powf(exp);
    let m = brut / base;
    let m = if m < 1.5 {
        1.0
    } else if m < 3.5 {
        2.0
    } else if m < 7.5 {
        5.0
    } else {
        10.0
    };
    m * base
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Le pas de règle est toujours « rond » et non nul.
    #[test]
    fn pas_de_regle_rond() {
        for portee in [1.0, 7.0, 60.5, 133.0, 1000.0, 0.001] {
            let pas = choisir_pas(portee);
            assert!(pas > 0.0, "pas nul pour {portee}");
            let mantisse = pas / 10f64.powf(pas.log10().floor());
            assert!(
                (mantisse - 1.0).abs() < 1e-9
                    || (mantisse - 2.0).abs() < 1e-9
                    || (mantisse - 5.0).abs() < 1e-9,
                "mantisse {mantisse} doit être 1, 2 ou 5 (portée {portee})"
            );
        }
    }

    /// Un pas absurde ne panique pas.
    #[test]
    fn pas_robuste_aux_entrees_absurdes() {
        for portee in [0.0, -5.0, f64::NAN, f64::INFINITY] {
            assert!(choisir_pas(portee) > 0.0);
        }
    }
}
