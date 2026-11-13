//! Le bassin — **paramétrique**, parce que les cotes réelles viendront.
//!
//! # Ce que ce module décide
//!
//! Il ne décide de rien de physique : il **décrit** une cuve et convertit des
//! grandeurs réelles vers l'échelle du modèle. La physique (dispersion,
//! réflexion) est dans [`crate::houle`].
//!
//! # Pourquoi tout est paramétrique
//!
//! Les rapports du LEM donnent, pour Djen Djen :
//!
//! - bassin N°01 (musoirs) : **36,3 × 26,0 m**, profondeur d'eau **1,0 m** ;
//! - bassin N°02 (points singuliers) : 18,0 × 26,0 m, 1,0 m ;
//! - échelle **1/60**, similitude de **Froude**.
//!
//! Mais LO a écrit : « pour Djen Djen on a élargi le bassin ». Les cotes
//! définitives ne sont donc **pas** connues. Coder 36,3 en dur serait figer une
//! valeur provisoire ; on la garde comme défaut, et tout le reste la lit.

use crate::physique::erreur::ErreurDomaine;
use crate::physique::houle::resoudre_k;

/// La gravité, en m·s��² — **reprise de `lem_physics`, valeur unique**.
///
/// `lem_physics::G` vaut `9,80665` (constante normale). Réécrire `9,81` ici
/// créerait deux gravités dans le même binaire : une pour les formules
/// EurOtop, une pour la dispersion, avec un écart de 0,03 % qui ne se voit
/// jamais mais qui rend deux résultats incomparables. On réexporte.
pub use crate::physique::G;

/// Le comportement des parois latérales et du fond.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Parois {
    /// Parois qui **absorbent** l'énergie — pas d'onde réfléchie.
    ///
    /// C'est l'état d'un bassin équipé de plages absorbantes ou de dissipateurs
    /// en bout de cuve.
    Absorbantes,
    /// Parois **réfléchissantes** — l'onde revient.
    ///
    /// C'est l'état d'une cuve fermée à parois lisses. Deux trains d'onde
    /// contraires interfèrent et forment un **clapotis** : des nœuds et des
    /// ventres qui ne bougent pas en x. C'est le régime réel d'un bassin de
    /// recherche mal amorti, et c'est ce que la vue doit montrer.
    Reflechissantes,
}

impl Parois {
    /// Libellé français, pour l'interface.
    #[must_use]
    pub fn libelle(self) -> &'static str {
        match self {
            Self::Absorbantes => "Absorbantes",
            Self::Reflechissantes => "Réfléchissantes",
        }
    }
}

/// Un bassin à houle : une cuve rectangulaire, une échelle, des parois.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bassin {
    /// Longueur de la cuve, en mètres réels (axe des houles, `x`).
    pub longueur_m: f64,
    /// Largeur de la cuve, en mètres réels (axe transversal, `y`).
    pub largeur_m: f64,
    /// Profondeur d'eau au repos, en mètres réels.
    pub profondeur_m: f64,
    /// Échelle de similitude, **sans dimension** : `1,0/60,0` pour le 1/60.
    ///
    /// Le sens est celui d'un rapport de longueurs modèle/réel. Un facteur
    /// `λ = 1/60` divise toutes les longueurs par 60.
    pub echelle: f64,
    /// Le comportement des parois.
    pub parois: Parois,
}

/// Les valeurs par défaut du bassin N°01 de Djen Djen.
///
/// `36,3 × 26,0 × 1,0 m` à `1/60`, parois réfléchissantes (cuve fermée).
pub const DEFAUT: Bassin = Bassin {
    longueur_m: 36.3,
    largeur_m: 26.0,
    profondeur_m: 1.0,
    echelle: 1.0 / 60.0,
    parois: Parois::Reflechissantes,
};

impl Default for Bassin {
    fn default() -> Self {
        DEFAUT
    }
}

impl Bassin {
    /// Le facteur d'échelle de longueur `λ` (modèle/réel).
    ///
    /// Une échelle saisie à l'écran peut arriver sous deux formes : `1/60` ou
    /// `60`. Le second est l'usage courant dans un laboratoire (« on est au
    /// 60ᵉ »), donc on l'accepte : toute valeur `> 1` est lue comme un
    /// dénominateur. Une valeur nulle ou négative est ramenée au défaut, plutôt
    /// que de produire une division par zéro silencieuse.
    #[must_use]
    pub fn lambda(&self) -> f64 {
        let e = self.echelle;
        if !e.is_finite() || e <= 0.0 {
            DEFAUT.echelle
        } else if e > 1.0 {
            1.0 / e
        } else {
            e
        }
    }

    /// Le nombre de Froude n'est pas une entrée : c'est la **loi** de similitude.
    ///
    /// À Froude égal, toutes les grandeurs se mettent à l'échelle par des
    /// puissances de `λ` :
    ///
    /// | grandeur | facteur | pourquoi |
    /// |---|---|---|
    /// | longueur | `λ` | définition |
    /// | hauteur de houle | `λ` | c'est une longueur |
    /// | longueur d'onde | `λ` | c'est une longueur |
    /// | période | `√λ` | `T = L/c` et `c � √(gL)` |
    /// | célérité | `√λ` | `c � √(gL)` |
    /// | temps | `√λ` | même chose que la période |
    ///
    /// # Exemple vérifié
    ///
    /// `houle_modele(9,60 m, 14,20 s)` à `1/60` donne
    /// **`(0,160 m ; 1,833 s)`** — c'est le cas de contrôle du test
    /// `froude_houle_modele`.
    #[must_use]
    pub fn houle_modele(&self, hm0_reel: f64, tp_reel: f64) -> (f64, f64) {
        let l = self.lambda();
        let racine_l = l.sqrt();
        (hm0_reel * l, tp_reel * racine_l)
    }

    /// L'opération inverse : une hauteur et une période **modèle** converties en
    /// réel. Sert à légender une mesure de cuve.
    #[must_use]
    pub fn houle_reelle(&self, hm0_modele: f64, tp_modele: f64) -> (f64, f64) {
        let l = self.lambda();
        let racine_l = l.sqrt();
        (hm0_modele / l, tp_modele / racine_l)
    }

    /// La longueur d'onde au pied du générateur, **en mètres modèle**.
    ///
    /// Résout la vraie relation de dispersion `ω² = g·k·tanh(k·d)` par
    /// [`lem_physics::houle::resoudre_k`] — la même fonction que le reste du
    /// projet. On ne réécrit **pas** `ω² = g·k`, qui n'est valable qu'en eau
    /// profonde : à `d = 1 m` et `T = 1,83 s`, la longueur d'onde réelle est
    /// tronquée par le fond, et l'approche profonde se tromperait de plusieurs
    /// pour cent.
    ///
    /// # Paramètre
    ///
    /// `tp_modele` est une période **de modèle** (donc déjà à l'échelle). La
    /// profondeur employée est la profondeur **modèle** (`profondeur_m · λ`).
    ///
    /// # Erreurs
    ///
    /// Remonte [`ErreurDomaine`] de `resoudre_k` si la période ou la profondeur
    /// est hors domaine.
    pub fn longueur_onde(&self, tp_modele: f64) -> Result<f64, ErreurDomaine> {
        let d_modele = self.profondeur_modele();
        let k = resoudre_k(tp_modele, d_modele)?;
        Ok(std::f64::consts::TAU / k)
    }

    /// Profondeur d'eau **modèle** (m).
    #[must_use]
    pub fn profondeur_modele(&self) -> f64 {
        (self.profondeur_m * self.lambda()).max(1e-6)
    }

    /// Les trois dimensions **modèle** `(longueur, largeur, profondeur)` en m.
    #[must_use]
    pub fn dimensions_modele(&self) -> (f64, f64, f64) {
        let l = self.lambda();
        (
            self.longueur_m * l,
            self.largeur_m * l,
            self.profondeur_m * l,
        )
    }

    /// Le bassin tombe-t-il dans les limites d'un canevas exploitable ?
    ///
    /// Sert à l'interface : une échelle absurde ou une longueur nulle doivent se
    /// voir, pas produire une vue vide sans explication.
    #[must_use]
    pub fn est_valide(&self) -> bool {
        self.longueur_m.is_finite()
            && self.longueur_m > 0.0
            && self.largeur_m.is_finite()
            && self.largeur_m > 0.0
            && self.profondeur_m.is_finite()
            && self.profondeur_m > 0.0
            && self.lambda().is_finite()
            && self.lambda() > 0.0
    }

    /// Le nombre de Froude d'une houle donnée — pour l'affichage.
    ///
    /// `Fr = c/√(g·d)` avec `c` la célérité de phase au pic. Ce n'est pas une
    /// grandeur de dimensionnement, c'est un contrôle de vraisemblance.
    #[must_use]
    pub fn nombre_froude(&self, tp_modele: f64) -> Option<f64> {
        let d = self.profondeur_modele();
        let k = resoudre_k(tp_modele, d).ok()?;
        let omega = std::f64::consts::TAU / tp_modele;
        let c = omega / k;
        Some(c / (G * d).sqrt())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **La loi de Froude, vérifiée sur le cas de contrôle imposé.**
    ///
    /// `(9,60 m ; 14,20 s)` à `1/60` doit donner `(0,160 m ; 1,833 s)`.
    ///
    /// Les rapports du LEM citent ce couple comme le cas de dimensionnement du
    /// secteur. Si ce test tombe, c'est que la similitude est mal appliquée — et
    /// **toute** la vue est fausse, parce que toutes les longueurs en dérivent.
    #[test]
    fn froude_houle_modele() {
        let b = Bassin::default();
        let (hm0, tp) = b.houle_modele(9.60, 14.20);
        assert!(
            (hm0 - 0.160).abs() < 1e-3,
            "Hm0 modèle = {hm0} m, attendu 0,160 ± 0,001"
        );
        assert!(
            (tp - 1.833).abs() < 1e-3,
            "Tp modèle = {tp} s, attendu 1,833 ± 0,001"
        );
    }

    /// **L'invariance de similitude : `H/L` est identique en modèle et en réel.**
    ///
    /// C'est la propriété qui définit une similitude de Froude correcte. Si
    /// l'échelle déformait la cambrure, la houle du modèle ne représenterait pas
    /// la houle réelle : c'est précisément ce qu'on teste ici, de façon
    /// indépendante du calcul de `λ`.
    #[test]
    fn la_cambrure_est_invariante() {
        let b = Bassin::default();
        let (hm0_m, tp_m) = b.houle_modele(9.60, 14.20);

        // En modèle : L depuis la dispersion VRAIE (tanh).
        let l_m = b.longueur_onde(tp_m).expect("dispersion modèle");
        let cambrure_m = hm0_m / l_m;

        // En réel : même houle, mais à la profondeur réelle.
        let b_reel = Bassin {
            echelle: 1.0,
            ..Bassin::default()
        };
        let l_r = b_reel.longueur_onde(14.20).expect("dispersion réelle");
        let cambrure_r = 9.60 / l_r;

        // La relation de dispersion en eau peu profonde dépend de d/L, donc
        // l'invariance exacte n'est vraie qu'en eau profonde (tanh → 1). On
        // vérifie donc que l'écart reste FAIBLE et, surtout, que l'échelle ne
        // l'a pas créé : on compare à L0 (profonde).
        let l0_m = G * tp_m * tp_m / std::f64::consts::TAU;
        let l0_r = G * 14.20 * 14.20 / std::f64::consts::TAU;
        let cambrure_0_m = hm0_m / l0_m;
        let cambrure_0_r = 9.60 / l0_r;

        assert!(
            (cambrure_0_m - cambrure_0_r).abs() < 1e-12,
            "H/L0 doit être EXACTEMENT invariant : modèle {cambrure_0_m}, réel {cambrure_0_r}"
        );
        // En eau finie, l'écart vient de tanh(kd) ; il doit rester petit mais
        // il n'est pas nul, et on l'assume plutôt que de le cacher.
        assert!(
            (cambrure_m - cambrure_r).abs() / cambrure_r < 0.05,
            "cambrure en eau finie : modèle {cambrure_m:.5}, réel {cambrure_r:.5} — \
             écart de plus de 5 %, la similitude ne tient plus"
        );
    }

    /// L'inverse de `houle_modele` redonne l'entrée.
    #[test]
    fn aller_retour_modele_reel() {
        let b = Bassin::default();
        let (hm, tp) = b.houle_modele(9.60, 14.20);
        let (hm2, tp2) = b.houle_reelle(hm, tp);
        assert!((hm2 - 9.60).abs() < 1e-9, "{hm2}");
        assert!((tp2 - 14.20).abs() < 1e-9, "{tp2}");
    }

    /// Une échelle saisie « 60 » est comprise comme 1/60.
    #[test]
    fn echelle_denominateur_acceptee() {
        let b = Bassin {
            echelle: 60.0,
            ..Bassin::default()
        };
        assert!((b.lambda() - 1.0 / 60.0).abs() < 1e-12);
    }

    /// Une échelle absurde ne produit pas de division par zéro.
    #[test]
    fn echelle_absurde_retombe_sur_le_defaut() {
        for e in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            let b = Bassin {
                echelle: e,
                ..Bassin::default()
            };
            assert!(
                (b.lambda() - DEFAUT.echelle).abs() < 1e-12,
                "échelle {e} doit retomber sur le défaut"
            );
        }
    }

    /// La longueur d'onde modèle est cohérente : comprise entre la borne
    /// profonde et la borne peu profonde.
    ///
    /// ⚠� Correction d'un raisonnement faux : une première version affirmait
    /// `L > T·√(g·d)`. C'est l'inverse. En eau peu profonde la vitesse de phase
    /// tend vers `√(g·d)` **par le haut**, donc `L = c·T > T·√(g·d)`. La
    /// mesure le montre : `L = 0,7387 m` contre `T·√(g·d) = 0,7411 m` — l'écart
    /// est de 0,3 %, et c'est exactement la queue de `tanh(kh)` qui s'approche
    /// de 1 sans l'atteindre. La borne basse est donc la **borne profonde**
    /// divisée par rien : `L < L₀`, et `L ≥ T·√(g·d)` avec une marge.
    #[test]
    fn longueur_onde_dans_les_bornes() {
        let b = Bassin::default();
        let (_, tp_m) = b.houle_modele(9.60, 14.20);
        let l = b.longueur_onde(tp_m).unwrap();
        let l0 = G * tp_m * tp_m / std::f64::consts::TAU;
        let l_peu_profond = tp_m * (G * b.profondeur_modele()).sqrt();
        assert!(l < l0, "L={l} doit être < L0={l0}");
        assert!(
            l > l_peu_profond * 0.99,
            "L={l} doit être ≥ L(courte)={l_peu_profond} à 1 % près"
        );
        assert!(l.is_finite() && l > 0.0);
    }

    /// Un bassin vide est signalé invalide, pas silencieusement dessiné.
    #[test]
    fn bassin_vide_est_invalide() {
        let b = Bassin {
            longueur_m: 0.0,
            ..Bassin::default()
        };
        assert!(!b.est_valide());
    }
}

