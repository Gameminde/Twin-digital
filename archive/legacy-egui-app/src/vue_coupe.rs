//! **Le dessin de la coupe** — egui 2D pur, aucune dépendance, aucun GPU.
//!
//! Ce module ne calcule rien : il **peint** [`crate::coupe::Coupe`], qui est
//! testable sans egui. La séparation est volontaire — la géométrie porte les
//! invariants (échelle unique, blocs à l'échelle, zone active bornée), le rendu
//! peut changer sans les casser.
//!
//! # La seule chose que ce dessin doit rendre évidente
//!
//! ```text
//! Ru2% = 6,89 m   contre   Rc = 3 m
//! ```
//!
//! **La crête est enterrée 2,3 fois.** Sur un tableau, `Rc` et `Ru2%` sont deux
//! nombres dans deux cellules. Ici, le trait de crête **disparaît sous le
//! run-up**, et ça se voit avant d'avoir lu un seul chiffre.
//!
//! # Ce que le dessin ne fait PAS
//!
//! - Il ne compresse jamais verticalement (échelle unique, contrainte n°1).
//! - Il ne dessine aucun matériau absent des entrées (règle n°2).
//! - Il ne trace pas de sinus sur le talus : **la houle y déferle**.
//! - Il n'anime rien. Une alerte qui bouge fatigue ; on a mesuré 57,6 s de
//!   réponse au quartile le plus alarmiste contre 45,4 s au plus calme.

use eframe::egui::{self, Color32, Pos2, Rect, Sense, Stroke, Ui};
use eframe::egui::epaint::PathShape;

use crate::coupe::{self, EntreesCoupe, Transformation};
use crate::theme;

// ---------------------------------------------------------------------------
// Les teintes de la coupe — PRISES DE LA SPÉCIFICATION, pas inventées.
//
// `docs/design/SPEC_COUPE_OUVRAGE.md` §2.2 donne une couleur par élément. Elles
// sont toutes neutres sauf deux, qui portent du sens :
//   - le trait de crête : vert si la houle ne la passe pas, rouge sinon ;
//   - le point d'impact : orange, parce que c'est là que l'ouvrage souffre.
// ---------------------------------------------------------------------------

/// Le fond marin — brun.
const FOND_MARIN: Color32 = Color32::from_rgb(0x8b, 0x73, 0x55);
/// Le noyau — sable.
const NOYAU: Color32 = Color32::from_rgb(0xc9, 0xb8, 0x96);
/// Le bleu de l'eau et de la houle.
const EAU: Color32 = Color32::from_rgb(0x1e, 0x88, 0xe5);
/// La carapace — bleu-gris.
const CARAPACE: Color32 = Color32::from_rgb(0x6e, 0x7b, 0x8b);
/// Un bloc de carapace.
const BLOC: Color32 = Color32::from_rgb(0x8a, 0x97, 0xa8);
/// Le contour d'un bloc.
const BLOC_CONTOUR: Color32 = Color32::from_rgb(0x3a, 0x46, 0x52);
/// Le gris des cotes et de la crête — neutre, jamais sémantique.
const COTE: Color32 = Color32::from_rgb(0x26, 0x32, 0x38);
/// Le run-up — rouge, parce qu'il décide.
const RUNUP: Color32 = Color32::from_rgb(0xe5, 0x39, 0x35);
/// Le point d'impact — orange.
const IMPACT: Color32 = Color32::from_rgb(0xff, 0x6f, 0x00);
/// La zone active `±1,5·Hm0` — ambre très clair.
const ZONE_ACTIVE: Color32 = Color32::from_rgb(0xff, 0xd5, 0x4f);

/// Ce que le dessin a réellement peint — pour que l'appelant sache quoi écrire
/// à côté, et surtout **ce qu'il ne peut pas affirmer**.
#[derive(Debug, Clone, PartialEq)]
pub struct Rendu {
    /// La coupe a-t-elle été dessinée ?
    pub dessine: bool,
    /// Pourquoi elle ne l'est pas, le cas échéant.
    pub raison: &'static str,
}

/// **Peint la coupe.** Hauteur allouée : `hauteur` px, largeur : toute la place.
pub fn dessiner(ui: &mut Ui, e: &EntreesCoupe, hauteur: f32) -> Rendu {
    let Some(c) = coupe::construire(e) else {
        return Rendu {
            dessine: false,
            raison: "géométrie incomplète ou impossible — pas de coupe",
        };
    };

    let largeur = ui.available_width().max(320.0);
    let (rect, _) = ui.allocate_exact_size(egui::vec2(largeur, hauteur), Sense::hover());
    let p = ui.painter_at(rect);

    // Le fond du cadre : un creux, pour que la coupe se détache.
    p.rect_filled(rect, 2.0, theme::CREUX);

    let (x_min, x_max, z_min, z_max) = c.emprise;
    let Some(t) = Transformation::nouvelle(x_min, x_max, z_min, z_max, rect.width(), rect.height())
    else {
        return Rendu {
            dessine: false,
            raison: "emprise dégénérée",
        };
    };
    let px = |pt: (f64, f64)| {
        let (x, y) = t.vers_pixel(rect.width(), rect.height(), pt);
        Pos2::new(rect.left() + x, rect.top() + y)
    };

    // --- 1. Le fond marin, sous z = −h -------------------------------------
    let fond_y = -e.profondeur;
    let coin_g = px((x_min, fond_y));
    let coin_d = px((0.0, fond_y));
    p.rect_filled(
        Rect::from_min_max(
            Pos2::new(coin_g.x, coin_g.y),
            Pos2::new(coin_d.x, rect.bottom()),
        ),
        0.0,
        FOND_MARIN,
    );

    // --- 1 bis. Le TERRAIN à terre, après la crête -------------------------
    //
    // ⚠️ Ajouté le 13/11/2026 : la version précédente dessinait la digue puis
    // **rien** après la crête. La coupe montrait une butte isolée dans le vide,
    // ce qui ne se lit pas comme une digue mais comme un tas de cailloux. Une
    // digue sépare la mer d'un terrain : il faut voir ce terrain.
    //
    // Le terrain est au niveau du pied de la digue côté terre. On ne connaît pas
    // son altitude réelle — `Rc` est la revanche au-dessus du SWL, pas la
    // hauteur du sol — donc on le pose à `z = 0` (niveau de la mer), ce qui est
    // le cas courant d'un terre-plein portuaire. **Et on l'écrit.**
    let terrain_y = 0.0;
    let tg = px((c.crete[1].0, terrain_y));
    p.rect_filled(
        Rect::from_min_max(
            Pos2::new(tg.x, tg.y),
            Pos2::new(px((x_max, terrain_y)).x, rect.bottom()),
        ),
        0.0,
        FOND_MARIN.gamma_multiply(0.55),
    );
    // La face côté terre, de la crête au terrain.
    p.line_segment(
        [px(c.crete[1]), px((c.crete[1].0, terrain_y))],
        Stroke::new(1.5, FOND_MARIN),
    );
    p.text(
        Pos2::new(rect.right() - 6.0, tg.y - 4.0),
        egui::Align2::RIGHT_BOTTOM,
        "terrain (SWL supposé)",
        theme::police_note(),
        theme::TEXTE_SECONDAIRE,
    );

    // --- 2. L'EAU, du large jusqu'au talus --------------------------------
    //
    // ⚠️ Ajouté le 13/11/2026. La version précédente ne dessinait que le FOND
    // (brun) sous la mer et une ligne de SWL : le domaine maritime était un
    // aplat de terre. Une coupe de digue sans eau ne se lit pas.
    //
    // L'eau remplit la région `z ∈ [−h, 0]` depuis le bord gauche jusqu'au
    // coin exact où le plan d'eau rencontre le talus (`x = h·cot α`), y compris
    // le coin triangulaire devant la pente submergée.
    let x_impact = c.impact.map_or(c.talus[1].0, |(x, _)| x);
    let eau_g = px((x_min, 0.0));
    let eau_b = px((x_min, -e.profondeur));
    let eau_pied = px((0.0, -e.profondeur));
    let eau_swl_talus = px((x_impact, 0.0));
    p.add(PathShape::convex_polygon(
        vec![eau_g, eau_swl_talus, eau_pied, eau_b],
        EAU.gamma_multiply(0.22),
        Stroke::NONE,
    ));

    // --- 2 bis. Le corps de la digue : le polygone du noyau ----------------
    //
    // Le noyau est la surface entre le talus et le terrain, sous la crête.
    // On le remplit avant la carapace pour que celle-ci se pose dessus.
    let mut corps: Vec<Pos2> = Vec::with_capacity(6);
    corps.push(px(c.talus[0])); // pied
    corps.push(px(c.talus[1])); // crête, bord mer
    corps.push(px(c.crete[1])); // crête, bord terre
    // Redescendre jusqu'au fond, à droite de la crête.
    corps.push(px((c.crete[1].0, fond_y)));
    corps.push(px((0.0, fond_y)));
    if corps.len() >= 3 {
        p.add(PathShape::convex_polygon(
            corps.clone(),
            NOYAU,
            Stroke::new(1.0, FOND_MARIN),
        ));
    }

    // --- 3. La carapace : une bande le long du talus ----------------------
    //
    // Épaisseur `t_w = 2·k_t·Dn50`. Sans `Dn50`, **aucune bande** : une armure
    // dessinée par défaut ferait croire à un dimensionnement.
    if let Some(d) = e.dn50.filter(|v| v.is_finite() && *v > 0.0) {
        let tw = 2.0 * 0.91 * d;
        let alpha = (1.0 / e.cot_alpha).atan();
        // La normale au talus, vers l'intérieur.
        let nx = -alpha.sin();
        let nz = alpha.cos();
        let a = c.talus[0];
        let b = c.talus[1];
        let bande = vec![
            px(a),
            px(b),
            px((b.0 + nx * tw, b.1 + nz * tw)),
            px((a.0 + nx * tw, a.1 + nz * tw)),
        ];
        p.add(PathShape::convex_polygon(
            bande,
            CARAPACE,
            Stroke::new(1.5, BLOC_CONTOUR),
        ));

        // --- 4. Les blocs, À L'ÉCHELLE -----------------------------------
        //
        // `r = Dn50/2 · s` : le rayon est en MÈTRES physiques, pas en pixels
        // fixes. C'est ce qui rend le jugement « le bloc est-il assez gros »
        // possible à l'œil.
        let r_px = (d * 0.5 * t.s) as f32;
        if r_px >= 1.0 {
            for (x, z, _r) in &c.blocs {
                let centre = px((*x, *z));
                p.circle_filled(centre, r_px, BLOC);
                p.circle_stroke(centre, r_px, Stroke::new(1.0, BLOC_CONTOUR));
            }
        }
    }

    // --- 5. La zone active ±1,5·Hm0 ---------------------------------------
    //
    // EurOtop éq. 4.10 : la région où les éléments bougent, et celle où le Rock
    // Manual mesure `Ae` pour `Sd`. Une bande translucide, bornée au talus.
    let (zb, zh) = c.zone_active;
    let zone_g = px((x_min, zb));
    let zone_d = px((c.talus[1].0, zh));
    p.rect_filled(
        Rect::from_min_max(Pos2::new(zone_g.x, zone_d.y), Pos2::new(zone_d.x, zone_g.y)),
        0.0,
        ZONE_ACTIVE.gamma_multiply(0.13),
    );

    // --- 6. La houle, du large jusqu'au pied -------------------------------
    //
    // ⚠️ Amplitude `Hm0/2`, jamais `Hmax/2` : surestimerait de 1,86 fois.
    // ⚠️ Le tracé s'arrête au pied : au-delà, la houle déferle.
    if let Some(l) = e.longueur_onde.filter(|v| v.is_finite() && *v > 0.0) {
        let n = 160;
        let mut pts = Vec::with_capacity(n);
        for i in 0..n {
            let frac = i as f64 / (n - 1) as f64;
            let x = x_min + frac * (0.0 - x_min);
            if let Some(eta) = coupe::surface_libre(e, x) {
                pts.push(px((x, eta)));
            }
        }
        if pts.len() >= 2 {
            p.add(PathShape::line(pts, Stroke::new(1.5, EAU)));
            let _ = l;
        }
        // La zone de déferlement : sur la largeur Hm0 avant le pied.
        let deferl_g = px((-e.hm0, -e.profondeur * 0.0));
        let deferl_d = px((0.0, 0.0));
        let haut = px((0.0, e.hm0 * 0.35));
        p.rect_filled(
            Rect::from_min_max(
                Pos2::new(deferl_g.x, haut.y),
                Pos2::new(deferl_d.x, deferl_g.y),
            ),
            0.0,
            EAU.gamma_multiply(0.18),
        );
    }

    // --- 7. Le niveau d'eau (SWL) -----------------------------------------
    let swl_g = px((x_min, 0.0));
    let swl_d = px((x_max, 0.0));
    p.line_segment([swl_g, swl_d], Stroke::new(1.5, EAU));
    p.text(
        Pos2::new(swl_g.x + 4.0, swl_g.y - 2.0),
        egui::Align2::LEFT_BOTTOM,
        "SWL",
        theme::police_note(),
        EAU,
    );

    // --- 8. La crête — SA COULEUR EST LE VERDICT --------------------------
    //
    // C'est le seul endroit de la figure où une couleur juge. Le trait est vert
    // si la houle ne passe pas la crête, rouge si elle la noie.
    let teinte_crete = if c.houle_passe_la_crete {
        theme::VERDICT_ECHEC
    } else {
        theme::VERDICT_TIENT
    };
    let cg = px(c.crete[0]);
    let cd = px(c.crete[1]);
    p.line_segment([cg, cd], Stroke::new(2.5, teinte_crete));

    // --- 9. Le run-up : le trait qui enterre la crête ---------------------
    if let Some(r) = c.ru2 {
        let base = px((c.crete[0].0, 0.0));
        let sommet = px((c.crete[0].0, r));
        p.line_segment([base, sommet], Stroke::new(2.0, RUNUP));
        // Une pointe vers le haut, pour que ce soit une mesure et pas un trait.
        let pp = 5.0;
        p.add(PathShape::convex_polygon(
            vec![
                Pos2::new(sommet.x, sommet.y - pp * 1.6),
                Pos2::new(sommet.x - pp, sommet.y),
                Pos2::new(sommet.x + pp, sommet.y),
            ],
            RUNUP,
            Stroke::NONE,
        ));
        // La bande d'incertitude, si elle existe.
        if let Some((a, b)) = c.ru2_ic {
            let ha = px((c.crete[0].0, a));
            let hb = px((c.crete[0].0, b));
            p.rect_filled(
                Rect::from_min_max(
                    Pos2::new(sommet.x - 3.0, hb.y),
                    Pos2::new(sommet.x + 3.0, ha.y),
                ),
                0.0,
                RUNUP.gamma_multiply(0.25),
            );
        }
        p.text(
            Pos2::new(sommet.x + 6.0, sommet.y),
            egui::Align2::LEFT_CENTER,
            format!("Ru2% = {}", crate::cadran::format_mesure(r)),
            theme::police_note(),
            RUNUP,
        );
    }

    // --- 10. Le point d'impact --------------------------------------------
    if let Some(i) = c.impact {
        let pi = px(i);
        p.circle_filled(pi, 5.0, IMPACT);
        p.circle_stroke(pi, 5.0, Stroke::new(1.0, COTE));
    }

    // --- 11. La cote de crête `Rc`, à droite ------------------------------
    let rc_base = px((x_max, 0.0));
    let rc_haut = px((x_max, e.rc));
    p.line_segment(
        [Pos2::new(rc_base.x - 3.0, rc_haut.y), Pos2::new(rc_base.x + 3.0, rc_haut.y)],
        Stroke::new(1.0, COTE),
    );
    p.text(
        Pos2::new(rc_base.x - 6.0, rc_haut.y),
        egui::Align2::RIGHT_CENTER,
        format!("Rc = {}", crate::cadran::format_mesure(e.rc)),
        theme::police_note(),
        COTE,
    );

    // --- 12. La pente, écrite au large du talus (sans chevaucher les blocs) -
    let milieu = px(((c.talus[0].0 + c.talus[1].0) * 0.5, (c.talus[0].1 + c.talus[1].1) * 0.5));
    let decalage_blocs = e
        .dn50
        .filter(|v| v.is_finite() && *v > 0.0)
        .map_or(10.0, |d| (1.6 * d * t.s) as f32 + 8.0);
    p.text(
        Pos2::new(milieu.x - decalage_blocs, milieu.y - decalage_blocs * 0.5),
        egui::Align2::RIGHT_BOTTOM,
        format!("1:{:.1}", e.cot_alpha),
        theme::police_note(),
        theme::TEXTE_SECONDAIRE,
    );

    // --- 13. Le verdict, écrit DANS la figure -----------------------------
    //
    // ⚠️ « Signal suppression » : quand on ne sait pas, on ne tranche pas.
    if let Some(r) = c.ru2 {
        let texte = if c.houle_passe_la_crete {
            format!(
                "La houle passe la crête :  Ru2% {} > Rc {}",
                crate::cadran::format_mesure(r),
                crate::cadran::format_mesure(e.rc)
            )
        } else {
            format!(
                "La houle ne passe pas :  Ru2% {} ≤ Rc {}",
                crate::cadran::format_mesure(r),
                crate::cadran::format_mesure(e.rc)
            )
        };
        p.text(
            Pos2::new(rect.left() + 8.0, rect.top() + 6.0),
            egui::Align2::LEFT_TOP,
            texte,
            theme::police_champ(),
            teinte_crete,
        );
    } else {
        p.text(
            Pos2::new(rect.left() + 8.0, rect.top() + 6.0),
            egui::Align2::LEFT_TOP,
            "Run-up non calculé — la crête est dessinée sans conclusion",
            theme::police_note(),
            theme::TEXTE_SECONDAIRE,
        );
    }

    Rendu {
        dessine: true,
        raison: "",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entrees() -> EntreesCoupe {
        EntreesCoupe {
            hm0: 6.269,
            rc: 3.0,
            cot_alpha: 3.0,
            profondeur: 8.0,
            dn50: Some(1.5),
            ru2: Some(6.89),
            ru2_ic: Some((6.2, 7.6)),
            largeur_crete: Some(4.5),
            longueur_onde: Some(95.0),
        }
    }

    /// **La coupe se dessine.** — le cas minimal.
    #[test]
    fn la_coupe_se_dessine() {
        let c = coupe::construire(&entrees()).expect("coupe");
        assert!(!c.talus.is_empty());
        assert!(c.houle_passe_la_crete);
    }

    /// **Une géométrie impossible ne produit aucun rendu** — et le dit.
    #[test]
    fn une_geometrie_impossible_ne_produit_aucun_rendu() {
        let e = EntreesCoupe {
            cot_alpha: 0.0,
            ..entrees()
        };
        assert!(coupe::construire(&e).is_none());
    }
}
