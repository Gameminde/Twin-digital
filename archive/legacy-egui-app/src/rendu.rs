//! Le rendu d'un [`Resultat`] — **la fonction la plus importante de l'interface**.
//!
//! # Ce que cette fonction doit rendre impossible
//!
//! Trois mensonges visuels, que `PRODUCT.md` interdit :
//!
//! 1. **Un chiffre nu.** Une valeur s'affiche toujours avec sa plage.
//! 2. **Un `[NV]` qui a l'air d'un résultat.** Il est rendu dans la couleur la
//!    plus terne de la palette, et **précédé** de son marqueur.
//! 3. **Un manque qui disparaît.** Les biais et les manques sont **sous** le
//!    chiffre, pas dans un panneau replié.
//!
//! # La hiérarchie d'un écran de réponse
//!
//! ```text
//! ┌──────────────────────────────────────────┐
//! │  LA VALEUR                    (40 pt)    │  ← le plus grand élément
//! │  [plage] · unité                         │
//! │  [L] CIRIA C683 ch.5 p.567               │  ← d'où ça vient
//! ├──────────────────────────────────────────┤
//! │  3 biais connus                          │  ← ambre
//! │  2 manques                               │  ← ambre
//! └──────────────────────────────────────────┘
//! ```

use crate::theme;
use eframe::egui::{self, RichText, Ui};
use lem_domain::resultat::OrigineBorne;
use lem_domain::Resultat;

/// Affiche un résultat complet.
///
/// ⚠️ Cette fonction **ne décide pas** si le résultat est présentable : le type
/// [`Resultat`] le sait déjà, et `est_presentable()` le dit. Elle **rend
/// visible** ce que le type garantit.
pub fn afficher(ui: &mut Ui, resultat: &Resultat<'_>) {
    let presentable = resultat.est_presentable();

    // ------------------------------------------------------------------
    // 1. LA VALEUR — le plus grand élément de l'écran
    // ------------------------------------------------------------------
    //
    // Un `[NV]` n'a JAMAIS la couleur d'accent : il est terne, exprès.
    let couleur_valeur = if presentable {
        theme::TEXTE
    } else {
        theme::TEXTE_NON_VERIFIE
    };

    ui.horizontal(|ui| {
        ui.label(
            RichText::new(format!("{:.3}", resultat.valeur()))
                .font(theme::police_mesure())
                .color(couleur_valeur),
        );
        ui.add_space(8.0);
        ui.vertical(|ui| {
            // L'unite est calee en BAS du chiffre, pas en haut : elle doit
            // s'asseoir sur la ligne de base, sinon elle flotte au-dessus.
            ui.add_space(theme::POLICE_MESURE * 0.62);
            ui.label(
                RichText::new(resultat.unite())
                    .font(theme::police_unite())
                    .color(theme::TEXTE_SECONDAIRE),
            );
        });
    });

    // ------------------------------------------------------------------
    // 2. LA PLAGE — jamais optionnelle, jamais discrète
    // ------------------------------------------------------------------
    //
    // ⚠️ Constat C-05 de l'audit VVUQ 2 (12/11/2026) : le chiffre affiché est
    // TOUJOURS sur un bord de l'intervalle, parce que l'intervalle est l'ensemble
    // des deux évaluations d'EurOtop (moyenne et design) et que la valeur en est
    // une. Afficher « 906,455 [906.46 ; 1128.65] » ne dit donc rien.
    //
    // Ce qui informe l'ingénieur, c'est **l'autre borne** : « 1129 en cas de
    // design ». On l'écrit en toutes lettres, avec son origine.
    //
    // ⚠️ Et on CONVERTIT l'unité au lieu de la supposer : `afficher` sert aussi
    // à la stabilité (mètres). Une première version faisait `* 1000.0` en dur,
    // ce qui aurait affiché « 3032 m » pour une hauteur en mètres — exactement le
    // bug d'unité que ce round corrige par ailleurs.
    // ⚠️⚠️ CONSTATS G-04 ET F-02 — MÊME CORRECTION QU'`export.rs`.
    //
    // Le code choisissait la borne utile par sa POSITION :
    //
    // ```text
    // let (borne, nom) = if (valeur - min).abs() < (valeur - max).abs() { (max, …) } else { (min, …) };
    // ```
    //
    // Juste par coïncidence, tant que `q` était exactement l'une des deux
    // bornes. **On ne déduit plus rien** : la plage est un encadrement
    // `[q(CasMoyen) ; q(CasDesign)]`, garanti par `calculer_depassement`.
    // Si l'origine n'est pas celle d'un encadrement moyenne/design, on
    // **refuse d'afficher** plutôt que d'inventer une étiquette.
    let plage = resultat.plage();
    let bornes = match (plage.origine_min, plage.origine_max) {
        (OrigineBorne::CasMoyen, o) => Some((plage.max, o.libelle())),
        (OrigineBorne::CasDesign, o) => Some((plage.min, o.libelle())),
        _ => None,
    };

    // `q` est calculé en m³/s/m mais l'utilisateur lit des l/s/m : la conversion
    // est décidée par l'unité déclarée, pas par le site d'appel.
    let facteur = if resultat.unite().contains("m³/s/m") {
        1000.0
    } else {
        1.0
    };

    let texte = match bornes {
        Some((borne_utile, nom_borne)) => format!(
            "plage {plage} à {:.0} % · l'autre bord vaut {:.2} ({nom_borne})",
            plage.niveau * 100.0,
            borne_utile * facteur
        ),
        None => format!(
            "plage {plage} à {:.0} % · origine des bornes non tracée",
            plage.niveau * 100.0
        ),
    };
    ui.label(
        RichText::new(texte)
            .font(theme::police_secondaire())
            .color(theme::TEXTE_SECONDAIRE),
    );

    // ------------------------------------------------------------------
    // 3. LA PROVENANCE — d'où vient le chiffre
    // ------------------------------------------------------------------
    let prov = resultat.provenance();
    let couleur_prov = if prov.est_presentable() {
        theme::ACCENT
    } else {
        theme::TEXTE_NON_VERIFIE
    };
    ui.add_space(4.0);
    ui.label(
        RichText::new(format!("{}", prov))
            .font(theme::police_note())
            .color(couleur_prov),
    );

    // Un résultat non vérifié le DIT en toutes lettres, au-dessus du chiffre.
    if !presentable {
        ui.add_space(6.0);
        ui.label(
            RichText::new(
                "⚠ VALEUR NON VÉRIFIÉE — ne peut pas être présentée comme un résultat",
            )
            .font(theme::police_champ())
            .color(theme::AVERTISSEMENT),
        );
    }

    // ------------------------------------------------------------------
    // 4. LES BIAIS — sous le chiffre, jamais dans un panneau replié
    // ------------------------------------------------------------------
    if !resultat.biais().is_empty() {
        ui.add_space(12.0);
        ui.separator();
        ui.add_space(6.0);
        ui.label(
            RichText::new(format!("{} biais connu(s)", resultat.biais().len()))
                .color(theme::TEXTE_SECONDAIRE),
        );
        for b in resultat.biais() {
            ui.label(
                RichText::new(format!("  · {}", b.description()))
                    .font(theme::police_note())
                    .color(theme::AVERTISSEMENT),
            );
        }
    }

    // ------------------------------------------------------------------
    // 5. LES MANQUES — ce qui empêcherait de répondre mieux
    // ------------------------------------------------------------------
    if !resultat.manques().is_empty() {
        ui.add_space(10.0);
        ui.label(
            RichText::new(format!("{} manque(s)", resultat.manques().len()))
                .color(theme::TEXTE_SECONDAIRE),
        );
        for m in resultat.manques() {
            ui.label(
                RichText::new(format!("  · {m}"))
                    .font(theme::police_note())
                    .color(theme::AVERTISSEMENT),
            );
        }
    }

    // ------------------------------------------------------------------
    // 6. L'INCOHÉRENCE INTERNE — une valeur hors de sa propre plage
    // ------------------------------------------------------------------
    //
    // Si elle survient, c'est un défaut du calcul, pas du résultat : on le
    // montre en rouge plutôt que de le masquer.
    if resultat.incoherence_interne() {
        ui.add_space(8.0);
        ui.label(
            RichText::new(format!(
                "✖ INCOHÉRENCE : la valeur {:.4} sort de sa propre plage {} — \
                 la plage a été calculée sur autre chose que la valeur",
                resultat.valeur(),
                plage
            ))
            .font(theme::police_champ())
            .color(theme::ERREUR),
        );
    }
}

/// Complète le [`crate::cadran`] lorsque celui-ci a dessiné la valeur :
/// affiche l'autre borne de design, la provenance de formule, l'alerte `[NV]`,
/// les manques et toute incohérence interne (sans dupliquer la valeur ni les biais).
pub fn completer_cadran(ui: &mut Ui, resultat: &Resultat<'_>) {
    let plage = resultat.plage();
    let bornes = match (plage.origine_min, plage.origine_max) {
        (OrigineBorne::CasMoyen, o) => Some((plage.max, o.libelle())),
        (o, OrigineBorne::CasDesign) => Some((plage.min, o.libelle())),
        _ => None,
    };
    if let Some((autre, nom_autre)) = bornes {
        ui.label(
            RichText::new(format!(
                "autre borne ({nom_autre}) : {:.3} {}",
                autre,
                resultat.unite()
            ))
            .font(theme::police_note())
            .color(theme::TEXTE_SECONDAIRE),
        );
    }

    let prov = resultat.provenance();
    let couleur_prov = if prov.est_presentable() {
        theme::ACCENT
    } else {
        theme::TEXTE_NON_VERIFIE
    };
    ui.label(
        RichText::new(format!("{prov}"))
            .font(theme::police_note())
            .color(couleur_prov),
    );

    if !resultat.est_presentable() {
        ui.add_space(4.0);
        ui.label(
            RichText::new(
                "⚠ VALEUR NON VÉRIFIÉE — contient au moins une entrée [NV], \
                 ne peut pas être présentée comme un résultat certifié",
            )
            .font(theme::police_champ())
            .color(theme::AVERTISSEMENT),
        );
    }

    if !resultat.manques().is_empty() {
        ui.add_space(6.0);
        ui.label(
            RichText::new(format!("{} manque(s)", resultat.manques().len()))
                .color(theme::TEXTE_SECONDAIRE),
        );
        for m in resultat.manques() {
            ui.label(
                RichText::new(format!("  · {m}"))
                    .font(theme::police_note())
                    .color(theme::AVERTISSEMENT),
            );
        }
    }

    if resultat.incoherence_interne() {
        ui.add_space(6.0);
        ui.label(
            RichText::new(format!(
                "✖ INCOHÉRENCE : la valeur {:.4} sort de sa propre plage {}",
                resultat.valeur(),
                plage
            ))
            .font(theme::police_champ())
            .color(theme::ERREUR),
        );
    }
}

/// Affiche la **sensibilité du résultat aux bornes de l'IC95 de `Hm0`** — D-04.
///
/// # ⚠️⚠️ Pourquoi cette section existe
///
/// `calculer_depassement` paie **trois évaluations EurOtop** pour produire
/// `SensibiliteHm0`, et le résultat était stocké puis **jeté** : 0 mention à
/// l'écran, 0 ligne dans l'export. L'ingénieur ne savait pas que son `Hm0` avait
/// un IC95, ni que `q` variait d'un ordre de grandeur sur cet intervalle.
///
/// # Le libellé est une décision, pas une décoration
///
/// Ce n'est **pas** un intervalle de confiance sur `q`. Aucune loi de
/// probabilité n'est calculée ici. C'est : *« la même formule, au même niveau de
/// sûreté, évaluée au bas puis au haut de l'IC95 de son entrée `Hm0` »*. Le
/// texte le dit en toutes lettres, parce qu'un lecteur pressé lira le contraire.
pub fn sensibilite_ic95(ui: &mut Ui, sensibilite: &lem_domain::calcul::SensibiliteHm0) {
    ui.add_space(10.0);
    cadre(ui, "SENSIBILITÉ À L'IC95 SUR Hm0", |ui| {
        ui.label(
            RichText::new(
                "La même formule, au MÊME niveau de sûreté, évaluée aux bornes de \
                 l'intervalle de confiance à 95 % de son entrée Hm0.",
            )
            .font(theme::police_note())
            .color(theme::TEXTE_SECONDAIRE),
        );
        ui.add_space(4.0);
        ui.label(
            RichText::new(format!(
                "  Hm0 bas  = {:.3} m  →  q = {:.4} m³/s/m",
                sensibilite.hm0_bas, sensibilite.q_a_hm0_bas
            ))
            .color(theme::TEXTE),
        );
        ui.label(
            RichText::new(format!(
                "  Hm0 haut = {:.3} m  →  q = {:.4} m³/s/m",
                sensibilite.hm0_haut, sensibilite.q_a_hm0_haut
            ))
            .color(theme::TEXTE),
        );
        ui.add_space(4.0);
        // Le mot qui empêche la lecture fautive. Il est sur sa propre ligne,
        // en ambre : c'est une réserve, pas une information neutre.
        ui.label(
            RichText::new(
                "⚠️ Ce n'est PAS un intervalle de confiance sur q. C'est la \
                 sensibilité du résultat à l'incertitude de sa donnée d'entrée.",
            )
            .font(theme::police_note())
            .color(theme::AVERTISSEMENT),
        );
    });
}

/// Affiche le **VERDICT** — `TIENT` / `NE TIENT PAS`.
///
/// # Pourquoi cette fonction existe (correction du 13/11/2026)
///
/// Le verdict etait rendu en **16 pt, couleur `ACCENT`**, depuis `vues::resultat`.
/// Deux fautes, mesurees a l'ecran :
///
/// 1. **16 pt, plus petit que l'unite (18 pt) et que le chiffre (40 pt).**
///    Le verdict ne dominait rien, dans un ecran dont le metier est de dire
///    « ca tient » ou « ca ne tient pas ».
/// 2. **La couleur d'accent pour un echec.** L'accent est reserve a la
///    provenance d'un resultat verifie (`PRODUCT.md` : « la couleur ne decore
///    pas, elle signifie un etat »). Peindre `NE TIENT PAS` en bleu d'accent,
///    c'est peindre une alarme avec la teinte qui, partout ailleurs, veut dire
///    « tout va bien ».
///
/// Le verdict prend donc sa propre teinte, sa propre taille, et il est rendu
/// **dans un cadre** pour qu'il se detache du corps de texte.
pub fn verdict(ui: &mut Ui, verdict: lem_domain::Verdict) {
    use lem_domain::Verdict as V;

    let (couleur, encadre) = match verdict {
        V::Tient => (theme::VERDICT_TIENT, theme::MODULE),
        V::NeTientPas => (theme::VERDICT_ECHEC, theme::CREUX),
        // Pas de seuil : aucun jugement. On ne peint ni vert ni rouge — ce
        // serait fabriquer un verdict que le calcul n'a pas rendu.
        V::SansSeuil => (theme::TEXTE_NON_VERIFIE, theme::CREUX),
    };

    ui.add_space(10.0);
    egui::Frame::new()
        .fill(encadre)
        .stroke(egui::Stroke::new(2.0, couleur))
        .inner_margin(egui::Margin::symmetric(16, 10))
        .show(ui, |ui| {
            ui.label(
                RichText::new(verdict.libelle())
                    .font(theme::police_verdict())
                    .color(couleur),
            );
        });
    ui.add_space(6.0);
}

/// Affiche l'**absence** de résultat — et dit pourquoi.
///
/// ⚠️ C'est la fonction qui empêche le `--` déguisé en zéro. Un cas non résolu
/// n'affiche **aucun chiffre** : il affiche les manques.
pub fn absence(ui: &mut Ui, manques: &[String]) {
    ui.label(
        RichText::new("Aucun résultat")
            .font(theme::police_section())
            .color(theme::TEXTE_NON_VERIFIE),
    );
    ui.add_space(4.0);
    ui.label(
        RichText::new("Un cas sans calcul n'a pas de valeur — il n'affiche pas 0.")
            .font(theme::police_note())
            .color(theme::TEXTE_SECONDAIRE),
    );

    if !manques.is_empty() {
        ui.add_space(10.0);
        ui.label(RichText::new("Ce qui manque :").color(theme::TEXTE_SECONDAIRE));
        for m in manques {
            ui.label(
                RichText::new(format!("  · {m}"))
                    .font(theme::police_note())
                    .color(theme::AVERTISSEMENT),
            );
        }
    }
}

/// Le cadre d'un module de l'écran.
pub fn cadre<R>(ui: &mut Ui, titre: &str, contenu: impl FnOnce(&mut Ui) -> R) -> R {
    egui::Frame::new()
        .fill(theme::MODULE)
        .stroke(egui::Stroke::new(1.0, theme::BORDURE))
        .inner_margin(12)
        .outer_margin(4)
        .show(ui, |ui| {
            ui.label(RichText::new(titre).color(theme::TEXTE_SECONDAIRE));
            ui.add_space(6.0);
            contenu(ui)
        })
        .inner
}

#[cfg(test)]
mod tests {
    use super::*;
    use lem_domain::{Plage, Provenance};

    fn plage() -> Plage {
        Plage::new(9.0, 11.0, 0.90).unwrap()
    }

    /// Un résultat vérifié est **présentable**, et sa provenance porte `[L]`.
    #[test]
    fn un_resultat_verifie_est_presentable() {
        let r = Resultat::new(
            10.0,
            "m",
            plage(),
            Provenance::livre("CIRIA C683 ch.5 p.564"),
        )
        .unwrap();
        assert!(r.est_presentable());
        assert!(r.provenance().to_string().starts_with("[L]"));
    }

    /// Un résultat `[NV]` n'est **pas** présentable : la vue le signalera.
    #[test]
    fn un_resultat_non_verifie_n_est_pas_presentable() {
        let r = Resultat::non_verifie(
            10.0,
            "m",
            plage(),
            // `Provenance::new` retourne un `Result` depuis le 12/11/2026 :
            // une source vide vient d'un formulaire, pas d'un bug — donc pas de
            // panique.
            Provenance::new(lem_physics::Provenance::NonVerifie, "supposé").unwrap(),
        )
        .unwrap();
        assert!(!r.est_presentable());
    }

    /// Une valeur hors de sa plage est détectée par l'écran.
    #[test]
    fn une_valeur_hors_plage_est_signalee() {
        let r = Resultat::new(
            25.0,
            "m",
            plage(),
            Provenance::livre("x"),
        )
        .unwrap();
        assert!(r.incoherence_interne(), "25 n'est pas dans [9 ; 11]");
    }
}
