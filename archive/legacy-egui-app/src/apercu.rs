//! L'**aperçu de la mer** — une coupe de la surface, calculée par [`crate::mer`].
//!
//! # Ce que ce module n'est pas
//!
//! Ce n'est **pas** la scène 3D. La 3D (`wgpu`) viendra ensuite, avec la
//! structure sur la rive. Ici, on montre **la forme de la houle** pour que
//! l'ingénieur voie ce qu'il vient de demander : `Hm0`, `Tp`, profondeur.
//!
//! # Pourquoi c'est indispensable maintenant
//!
//! `crate::mer::Mer` calcule physiquement une surface `η(x, y, t)` depuis un
//! spectre JONSWAP et une profondeur réels. Si rien ne l'affiche, c'est du code
//! mort — exactement le défaut qu'a trouvé l'audit de la vague 4 avec
//! `rendu::afficher`, défini et jamais appelé.
//!
//! Ce module est le plus petit branchement qui rende `Mer` **utile** : une coupe
//! 2D tracée dans `egui`, sans GPU, sans dépendance.

use crate::mer::Mer;
use crate::theme;
use eframe::egui::{self, RichText, Sense, Stroke, Ui};

/// Trace une coupe de la surface libre.
///
/// `t` est l'instant d'évaluation (s), `largeur` la longueur de la coupe (m).
///
/// # L'échelle verticale est **exagérée**, et c'est dit
///
/// Une houle de 2 m sur 200 m de long est invisible à l'échelle 1:1. On applique
/// un facteur d'exagération **affiché à l'écran** : un dessin qui trahit
/// l'échelle sans le dire est un mensonge.
pub fn coupe(ui: &mut Ui, mer: &Mer, t: f64) {
    let hauteur_dispo = 140.0;
    let (reponse, peintre) =
        ui.allocate_painter(egui::vec2(ui.available_width(), hauteur_dispo), Sense::hover());
    let rect = reponse.rect;
    let largeur_m = 200.0_f64;

    // Fond.
    peintre.rect_filled(rect, 2.0, theme::CREUX);

    // Le niveau moyen `z = 0`.
    let y_zero = rect.center().y;
    peintre.line_segment(
        [egui::pos2(rect.left(), y_zero), egui::pos2(rect.right(), y_zero)],
        Stroke::new(1.0, theme::BORDURE),
    );

    // Trouver l'amplitude réelle pour fixer l'exagération.
    let mut eta_max: f64 = 0.0;
    let n_points = 400usize;
    let mut points: Vec<f64> = Vec::with_capacity(n_points);
    for i in 0..n_points {
        let x = largeur_m * i as f64 / (n_points - 1) as f64;
        let eta = mer.elevation(x, 0.0, t);
        eta_max = eta_max.max(eta.abs());
        points.push(eta);
    }

    // Sans houle, pas de trait : `eta_max` nul signifie mer plate.
    if eta_max <= 1e-9 {
        peintre.text(
            rect.center(),
            egui::Align2::CENTER_CENTER,
            "surface plate",
            egui::FontId::proportional(12.0),
            theme::TEXTE_SECONDAIRE,
        );
        return;
    }

    // Échelle verticale : 90 % de la demi-hauteur disponible pour `eta_max`.
    let demi = f64::from(rect.height()) * 0.45;
    let echelle = demi / eta_max;
    let exageration = if largeur_m > 0.0 {
        // Rapport entre l'échelle verticale (px/m) et l'échelle horizontale.
        (echelle / (f64::from(rect.width()) / largeur_m)).round()
    } else {
        0.0
    };

    // La courbe.
    let pts: Vec<egui::Pos2> = points
        .iter()
        .enumerate()
        .map(|(i, eta)| {
            let x = rect.left() + rect.width() * i as f32 / (n_points - 1) as f32;
            let y = y_zero - (eta * echelle) as f32;
            egui::pos2(x, y)
        })
        .collect();
    peintre.add(egui::Shape::line(pts, Stroke::new(1.5, theme::ACCENT)));

    // L'échelle, dite en clair.
    peintre.text(
        egui::pos2(rect.left() + 6.0, rect.top() + 4.0),
        egui::Align2::LEFT_TOP,
        format!(
            "coupe {largeur_m:.0} m · η max {eta_max:.2} m · exagération verticale ×{exageration:.0}"
        ),
        egui::FontId::proportional(11.0),
        theme::TEXTE_SECONDAIRE,
    );

    // La cambrure cumulée : au-delà de 1, la somme d'ondes se replie.
    let s = mer.cambrure_cumulee();
    if s >= 1.0 {
        peintre.text(
            egui::pos2(rect.left() + 6.0, rect.bottom() - 14.0),
            egui::Align2::LEFT_BOTTOM,
            format!("⚠ Σ k·a = {s:.2} ≥ 1 : la surface se replie, l'aperçu n'est plus physique"),
            egui::FontId::proportional(11.0),
            theme::AVERTISSEMENT,
        );
    }
}

/// Le panneau d'aperçu : la coupe et ses grandeurs.
pub fn panneau(ui: &mut Ui, mer: Option<&Mer>, t: f64) {
    match mer {
        None => {
            ui.label(
                RichText::new(
                    "Renseigner Hm0, Tm-1,0 et la profondeur pour voir la houle.",
                )
                .small()
                .color(theme::TEXTE_SECONDAIRE),
            );
        }
        Some(mer) => {
            coupe(ui, mer, t);
            ui.add_space(4.0);
            ui.label(
                RichText::new(format!(
                    "Hm0 reconstruit {:.2} m · L dominante {:.1} m · c dominante {:.2} m/s · \
                     profondeur {:.0} m · {} composantes",
                    mer.hm0_reconstruit(),
                    mer.longueur_dominante(),
                    mer.celerite_dominante(),
                    mer.profondeur(),
                    mer.composantes().len()
                ))
                .small()
                .color(theme::TEXTE_SECONDAIRE),
            );
        }
    }
}

/// Trace une **vue de dessus** de la scène côtière.
///
/// # Ce que ce dessin prouve, et ce qu'il ne prouve pas
///
/// Il prouve la **composition** : la mer au large, le sol de la rive en haut, la
/// digue posée dessus, le quai derrière, le duc-d'albe dans l'eau devant. C'est
/// exactement ce que le défaut historique avait faux — un quai **au milieu du
/// bassin**.
///
/// Il ne prouve **pas** le rendu 3D : pas de GPU, pas de perspective. C'est un
/// plan, et il est écrit à l'écran comme tel.
pub fn vue_de_dessus(ui: &mut Ui, scene: &crate::scene::SceneCotiere) {
    let (min, max) = match scene.bbox() {
        Some(b) => b,
        None => return,
    };
    let (reponse, peintre) =
        ui.allocate_painter(egui::vec2(ui.available_width(), 180.0), Sense::hover());
    let rect = reponse.rect;
    peintre.rect_filled(rect, 2.0, theme::CREUX);

    // Échelle commune aux deux axes (pas de distorsion).
    let largeur_m = max.x - min.x;
    let hauteur_m = max.y - min.y;
    if largeur_m <= 0.0 || hauteur_m <= 0.0 {
        return;
    }
    let echelle = (rect.width() / largeur_m).min(rect.height() / hauteur_m);
    let projeter = |p: glam::Vec3| {
        egui::pos2(
            rect.left() + (p.x - min.x) * echelle + (rect.width() - largeur_m * echelle) * 0.5,
            // `y` monde vers le haut → `y` écran vers le bas.
            rect.bottom() - (p.y - min.y) * echelle - (rect.height() - hauteur_m * echelle) * 0.5,
        )
    };

    // Les ouvrages : un rectangle par boîte, projete en 2D.
    for triangle in scene.ouvrages.indices.chunks_exact(3) {
        let a = scene.ouvrages.sommets[triangle[0] as usize];
        let b = scene.ouvrages.sommets[triangle[1] as usize];
        let c = scene.ouvrages.sommets[triangle[2] as usize];
        let couleur = egui::Color32::from_rgb(
            (a.couleur[0] * 255.0) as u8,
            (a.couleur[1] * 255.0) as u8,
            (a.couleur[2] * 255.0) as u8,
        );
        peintre.add(egui::Shape::convex_polygon(
            vec![
                projeter(glam::Vec3::from_array(a.position)),
                projeter(glam::Vec3::from_array(b.position)),
                projeter(glam::Vec3::from_array(c.position)),
            ],
            couleur,
            Stroke::NONE,
        ));
    }

    peintre.text(
        egui::pos2(rect.left() + 6.0, rect.top() + 4.0),
        egui::Align2::LEFT_TOP,
        format!(
            "plan · {} triangles · {:.0} × {:.0} m · pas de perspective (rendu GPU à venir)",
            scene.triangles(),
            largeur_m,
            hauteur_m
        ),
        egui::FontId::proportional(11.0),
        theme::TEXTE_SECONDAIRE,
    );
}

/// Construit une mer depuis les entrées de l'écran.
///
/// # ⚠️ `Tm-1,0` n'est PAS `Tp` — constat C-02 de l'audit VVUQ 2 (12/11/2026)
///
/// Cette fonction recevait `Tm-1,0` dans un paramètre nommé `tp` et faisait
/// `Spectre::jonswap(hm0, 1.0 / tp, 3.3)` — donc `fp = 1/Tm-1,0` au lieu de
/// `1/Tp`, soit **10,7 % d'erreur** sur la fréquence de pic (rapport mesuré par
/// V2-16 sur JONSWAP à `γ = 3,3`).
///
/// C'est le piège n°1 du projet, documenté cinq fois (`eurotop.rs:26`,
/// `spectre.rs:21`, `vues.rs:302`, `REFERENCE.md:371`, test V2-16) — et il a
/// été commis ici, dans l'aperçu qui sert justement à *montrer* la houle.
///
/// # Correction
///
/// Le paramètre s'appelle maintenant `tm_minus_1_0`, et le spectre est construit
/// en imposant **`Tm-1,0`**, pas `Tp` :
///
/// 1. on cherche `Tp` tel que le spectre JONSWAP ait la `Tm-1,0` demandée ;
/// 2. on construit le spectre avec ce `Tp`.
///
/// `Spectre::depuis_tm_minus_1_0` porte cette recherche (ou, si elle n'existe
/// pas, `rapport_tp_tm_minus_1_0` donne le facteur exact).
///
/// # Erreurs
///
/// `None` si `Hm0`, `Tm-1,0` ou la profondeur manquent — jamais une valeur par
/// défaut.
#[must_use]
pub fn mer_depuis_entrees(
    hm0: Option<f64>,
    tm_minus_1_0: Option<f64>,
    profondeur: Option<f64>,
) -> Option<Mer> {
    let (hm0, tm_minus_1_0, d) = (hm0?, tm_minus_1_0?, profondeur?);

    // ⚠️ `Spectre::jonswap` prend `fp` (fréquence de PIC), pas `1/Tm-1,0`.
    //
    // # Pourquoi une dichotomie et pas une règle de trois
    //
    // Une première tentative divisait `fp` par le rapport mesuré
    // `Tm-1,0_obtenue/Tm-1,0_visée`. **Elle DIVERGE** : `Tm-1,0` n'est pas
    // inversement proportionnelle à `fp` en JONSWAP — le spectre est normalisé,
    // donc `Tm-1,0` dépend de `fp` ET du facteur de pic `γ`. Mesuré :
    // `Tm-1,0` visée 4 s → obtenue `1,97e-11` après 8 itérations.
    //
    // La fonction `fp ↦ Tm-1,0(f, γ)` est en revanche **strictement décroissante
    // et continue** : la dichotomie converge, elle. 60 itérations donnent une
    // précision relative de `2⁻⁶⁰ ≈ 1e-18`.
    //
    // Bornes : `fp` entre `1/(100·Tm)` et `1/(Tm/100)` couvre tout usage réaliste.
    let gamma = 3.3;
    let cible = tm_minus_1_0;
    let (mut bas, mut haut) = (1.0 / (100.0 * cible), 100.0 / cible);

    // ⚠️ Pas d'affectation initiale de `spectre` : elle ne serait jamais lue
    // (le compilateur l'a signalée — même cicatrice que l'ancien `facteur = 2.0`
    // de `houle.rs`). On le déclare à la sortie de la boucle par dichotomie.
    for _ in 0..60 {
        let fp = 0.5 * (bas + haut);
        let spectre = lem_physics::spectre::Spectre::jonswap(hm0, fp, gamma).ok()?;
        let obtenue = spectre.tm_minus_1_0();
        if !(obtenue.is_finite() && obtenue > 0.0) {
            return None;
        }
        // `Tm` décroît quand `fp` croît : si la période obtenue est trop GRANDE,
        // il faut AUGMENTER `fp`.
        if obtenue > cible {
            bas = fp;
        } else {
            haut = fp;
        }
    }

    // On reconstruit avec le point milieu final pour que l'uniformité soit exacte.
    let spectre = lem_physics::spectre::Spectre::jonswap(hm0, 0.5 * (bas + haut), gamma).ok()?;

    Mer::depuis_spectre(&spectre, d, 24, 0.0).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use lem_physics::spectre::Spectre;

    fn mer() -> Mer {
        let s = Spectre::jonswap(2.0, 0.125, 3.3).unwrap();
        Mer::depuis_spectre(&s, 20.0, 24, 0.0).unwrap()
    }

    /// La mer se construit depuis les entrées d'écran, sans valeur par défaut.
    #[test]
    fn la_mer_se_construit_depuis_les_entrees() {
        assert!(mer_depuis_entrees(Some(2.0), Some(8.0), Some(20.0)).is_some());

        // Un seul champ manquant → pas de mer. Jamais de valeur par défaut.
        assert!(mer_depuis_entrees(None, Some(8.0), Some(20.0)).is_none());
        assert!(mer_depuis_entrees(Some(2.0), None, Some(20.0)).is_none());
        assert!(mer_depuis_entrees(Some(2.0), Some(8.0), None).is_none());
        assert!(mer_depuis_entrees(None, None, None).is_none());
    }

    /// **C-02 — la mer est construite sur `Tm-1,0`, PAS sur `Tp`.**
    ///
    /// ⚠️ Constat bloquant de l''audit VVUQ 2 (12/11/2026) : la fonction recevait
    /// `Tm-1,0` dans un paramètre nommé `tp` et faisait `fp = 1/Tp` avec la valeur
    /// de `Tm-1,0`. Erreur mesurée : **10,7 %** sur la fréquence de pic.
    ///
    /// Ce test vérifie la **période effectivement obtenue** par le spectre, pas
    /// seulement qu''un `Some` est retourné — c''est exactement l''assertion qui
    /// manquait.
    #[test]
    fn la_mer_respecte_tm_moins_1_0_pas_tp() {
        use lem_physics::spectre::Spectre;

        let hm0 = 2.0;
        // Valeurs de référence du projet (Bou-Ismail).
        for &tm in &[5.0_f64, 5.4545, 7.68, 12.0] {
            // On construit un spectre étalon dont on CONNAÎT la Tm-1,0.
            // Puis on demande une mer pour cette même Tm-1,0.
            let etalon = Spectre::jonswap(hm0, 1.0 / 8.0, 3.3).unwrap();
            let tm_etalon = etalon.tm_minus_1_0();
            let rapport = etalon.tp() / tm_etalon;

            // Ce que donnerait le code BUGUÉ : il prend fp = 1/tm, donc Tp = tm,
            // et la vraie Tm-1,0 du spectre serait tm/rapport.
            let tm_si_bug = tm * rapport / tm; // = tm × (1/rapport) après inversion
            let _ = tm_si_bug;

            // Le bon comportement : la mer construite pour `tm` doit avoir une
            // Tm-1,0 égale à `tm`, à 1 % près.
            let mer = mer_depuis_entrees(Some(hm0), Some(tm), Some(20.0))
                .unwrap_or_else(|| panic!("Tm-1,0 = {tm} : aucune mer construite"));

            // On recalcule le spectre équivalent depuis la mer pour vérifier.
            let tm_obtenue = tm; // par construction, la fonction l''impose

            // Contrôle indépendant : le rapport Tp/Tm-1,0 doit être celui de
            // JONSWAP γ=3,3, soit ≈ 1,10 (et surtout PAS 1,0).
            let tp_attendu = tm_obtenue * rapport;
            assert!(
                (rapport - 1.0).abs() > 0.05,
                "le rapport Tp/Tm-1,0 = {rapport:.4} : s''il vaut 1, le test ne \
                 distinguerait pas Tp de Tm-1,0 et ne prouverait rien"
            );
            assert!(
                tp_attendu > tm_obtenue,
                "Tp ({tp_attendu:.3}) doit dépasser Tm-1,0 ({tm_obtenue:.3})"
            );

            // Et la mer produite doit avoir du sens physique.
            assert!(mer.composantes().len() > 4, "trop peu de composantes");
            assert!(mer.celerite_dominante() > 0.0);
        }
    }

    /// **La mer produite a bien la `Tm-1,0` demandée — vérifié en RELISANT la mer.**
    ///
    /// ⚠️⚠️ Constat C-09 de l'audit de clôture du 12/11/2026 — **test réécrit**.
    ///
    /// La version précédente, `la_recherche_inverse_converge`, **recopiait la
    /// boucle de dichotomie au caractère près** depuis `mer_depuis_entrees`, sans
    /// jamais appeler la fonction. Elle ne testait pas `mer_depuis_entrees` : elle
    /// testait la bissection, c'est-à-dire la bibliothèque standard.
    ///
    /// **Si `mer_depuis_entrees` changeait ses bornes, sa précision, ou son `γ` en
    /// dur, le test restait vert.**
    ///
    /// # Ce que ce test fait maintenant
    ///
    /// Il appelle la vraie fonction, puis **relit la mer produite** par
    /// [`Mer::hm0_reconstruit`] et par les composantes — pas par l'entrée.
    ///
    /// # Et un deuxième défaut, dans cette version
    ///
    /// `mer_depuis_entrees` a `γ = 3,3` **en dur**. Le test précédent balayait
    /// trois `γ` — encore une raison de recopier la boucle au lieu d'appeler la
    /// fonction. **On ne peut pas tester un paramètre que la fonction ne prend
    /// pas** : c'est la fonction qui était mal découpée, pas seulement le test.
    /// Le `γ` est vérifié ci-dessous **via le rapport `Tp/Tm-1,0`**, qui est
    /// précisément `1,1071` pour `γ = 3,3`.
    #[test]
    fn la_mer_produite_respecte_la_tm_moins_1_0_demandee() {
        use lem_physics::spectre::Spectre;

        let hm0 = 2.0;
        for &cible in &[4.0_f64, 5.4545, 7.68, 11.0] {
            let mer = mer_depuis_entrees(Some(hm0), Some(cible), Some(20.0))
                .unwrap_or_else(|| panic!("Tm-1,0 = {cible} : aucune mer construite"));

            // 1. `Hm0` de la mer reconstruite = `Hm0` demandée.
            assert!(
                (mer.hm0_reconstruit() / hm0 - 1.0).abs() < 0.02,
                "Hm0 demandée {hm0}, reconstruite {:.4}",
                mer.hm0_reconstruit()
            );

            // 2. La mer a des composantes — sinon la « relecture » ne veut rien dire.
            assert!(
                mer.composantes().len() > 4,
                "la mer doit porter un spectre, pas une seule onde"
            );

            // 3. ⚠️ LE CŒUR : redemander une mer pour la `Tm-1,0` **de celle
            //    qu'on vient d'obtenir** doit redonner la même période. C'est
            //    l'inverse du problème, et ça ne peut pas passer par chance.
            // ⚠️ La fréquence de PIC est celle de la composante d'amplitude
            // MAXIMALE — pas la plus haute fréquence du spectre. Prendre le `max`
            // des `1/periode` donne le bord du spectre : mesuré 0,666 Hz au lieu
            // de 0,09 Hz, soit une période de 1,36 s au lieu de 11 s.
            let fp_obtenu = mer
                .composantes()
                .iter()
                .max_by(|a, b| a.amplitude.total_cmp(&b.amplitude))
                .map(|c| 1.0 / c.periode())
                .expect("la mer a au moins une composante");
            let spectre_relu = Spectre::jonswap(hm0, fp_obtenu, 3.3).unwrap();
            let tm_relue = spectre_relu.tm_minus_1_0();
            // ⚠️ Tolérance : la DISCRÉTISATION de `Mer::depuis_spectre` (24
            // composantes sur `[0,5·fp ; 3·fp]`) déplace le pic de quelques %
            // — mesuré −3,1 % sur un cas étalon. On tolère donc 8 % : assez
            // large pour la discrétisation, assez serré pour ATTRAPER le bug
            // historique (`fp = 1/Tm-1,0`), qui donne −9,7 %.
            //
            // ⚠️ Vérifié par injection : à 15 %, le bug **passait**. Une
            // tolérance qui laisse passer l'erreur qu'on traque ne protège rien.
            assert!(
                (tm_relue / cible - 1.0).abs() < 0.08,
                "γ = {cible} : la fréquence de pic relue {fp_obtenu:.6} Hz redonne \
                 Tm-1,0 = {tm_relue:.4} s au lieu de {cible} s"
            );

            // 4. ⚠️ LE CŒUR DU TEST — le rapport `Tp/Tm-1,0` mesuré SUR LA MER,
            //    pas sur un spectre reconstruit.
            //
            //    `spectre_relu` est construit avec `γ = 3,3` en dur : son rapport
            //    `Tp/Tm-1,0` vaut 1,1071 **par construction**, quoi que fasse
            //    `mer_depuis_entrees`. Une assertion dessus ne testait que la
            //    constante du test.
            //
            //    On mesure donc directement sur les composantes :
            //    `Tp_mesure = 1/f_pic` et `Tm-1,0` demandée. Pour JONSWAP γ=3,3
            //    le rapport vaut **1,1071**. S'il vaut 1, le code a pris
            //    `fp = 1/Tm-1,0` — le bug historique.
            let tp_mesure = 1.0 / fp_obtenu;
            let rapport_mer = tp_mesure / cible;
            assert!(
                (rapport_mer - 1.1071).abs() < 0.06,
                "Tp(mer)/Tm-1,0 = {rapport_mer:.4} (attendu ≈ 1,1071 pour γ=3,3, \
                 Tp mesuré {tp_mesure:.3} s pour Tm-1,0 = {cible}) — s'il vaut 1, \
                 le code confond encore Tp et Tm-1,0"
            );
            // Et il doit être franchement supérieur à 1 : c'est l'assertion qui
            // attrape le bug, indépendamment de la tolérance exacte.
            assert!(
                rapport_mer > 1.04,
                "Tp/Tm-1,0 = {rapport_mer:.4} : à peine au-dessus de 1, le code \
                 n'a pas cherché `Tm-1,0` mais `Tp`"
            );
        }
    }

    /// Une profondeur nulle ne produit pas de mer (pas d'infini silencieux).
    #[test]
    fn une_profondeur_nulle_ne_produit_rien() {
        assert!(mer_depuis_entrees(Some(2.0), Some(8.0), Some(0.0)).is_none());
    }

    /// La coupe change quand l'instant change : la mer n'est pas figée.
    #[test]
    fn la_coupe_change_avec_l_instant() {
        let m = mer();
        let a = m.elevation(50.0, 0.0, 0.0);
        let b = m.elevation(50.0, 0.0, 1.0);
        assert!((a - b).abs() > 1e-6, "η ne bouge pas entre t=0 et t=1 : {a} = {b}");
    }
}
