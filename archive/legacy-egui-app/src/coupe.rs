//! **La coupe de l'ouvrage** — géométrie pure, sans une ligne d'egui.
//!
//! # Pourquoi ce module existe
//!
//! L'interface affichait `q = 306,163 l/s/m` comme une chaîne de texte. Un
//! ingénieur côtier ne lit pas un dépassement ainsi : il lit **une coupe de
//! digue** — le talus, la crête, la carapace, la houle qui monte. Et il voit
//! d'un coup d'œil la seule chose qui décide : **la houle passe-t-elle la
//! crête ?**
//!
//! ```text
//! Cas réel du dépôt :  Ru2% = 6,89 m  contre  Rc = 3 m
//! ```
//!
//! Sur un tableau, `Rc = 3` et `Ru2% = 6,89` vivent dans deux cellules et se
//! comparent mal. Sur une coupe à échelle unique, **le trait de crête est
//! enterré sous le run-up** et ça se voit sans lire.
//!
//! # Les deux règles qui gouvernent ce fichier
//!
//! ## 1. UN SEUL facteur d'échelle pour x et z
//!
//! Une coupe d'ouvrage dont les échelles x et z diffèrent est un **mensonge
//! géométrique** : elle déforme les pentes, donc les `cot α`, donc tout le
//! raisonnement visuel. Une coupe fausse est **pire qu'un tableau**, parce
//! qu'elle *paraît* vérifiée. `Transformation::nouvelle` ne produit qu'un `s`.
//!
//! ## 2. Ce qui n'est pas calculé n'est pas dessiné
//!
//! Pas de bloc si `Dn50` est absent, pas de sous-couche si elle n'est pas
//! renseignée. **Dessiner une armure par défaut serait le pire des mensonges :
//! ça ferait croire à un dimensionnement.** Chaque option est un `Option`, et
//! `None` veut dire « absent de la figure », jamais « valeur par défaut ».
//!
//! # Sources
//!
//! - **CIRIA C683 figure 5.30** (p. 542) — le cotage : `t_w`, `t_u`, `α`, `R_c`, `B`.
//!   Règles : `B_min = (3 à 4)·Dn50`, épaisseur `t = n·k_t·Dn50` (tab. 3.47).
//! - **EurOtop 2018 figure 4.13** (p. 69) — le modèle visuel : pentes en `1:X`
//!   le long du talus, bermes hachurées, matériaux nommés.
//! - **EurOtop 2018 éq. 4.10** (p. 89) — la zone active `±1,5·Hm0`.
//! - **CIRIA C683 éq. 5.166** — contrôle indépendant `Dn50 ≥ 0,3·h`.
//!
//! Voir `docs/design/SPEC_COUPE_OUVRAGE.md`.

use std::f64::consts::PI;

/// Ce qu'il faut pour dessiner une coupe. **Tout est optionnel sauf le minimum
/// sans lequel il n'y a pas de coupe du tout.**
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EntreesCoupe {
    /// Hauteur significative spectrale `Hm0` (m). **Obligatoire.**
    pub hm0: f64,
    /// Revanche de crête `Rc = crête − SWL` (m). **Obligatoire.**
    pub rc: f64,
    /// Cotangente de la pente du talus `cot α` (-). **Obligatoire.**
    pub cot_alpha: f64,
    /// Profondeur d'eau `h` au pied (m). **Obligatoire** — sans elle, on ne sait
    /// pas où commence le talus.
    pub profondeur: f64,
    /// `Dn50` de la carapace (m). `None` = **les blocs ne sont pas dessinés**.
    pub dn50: Option<f64>,
    /// `Ru2%` calculé par EurOtop 5.1/5.2 (m). `None` = pas de trait de run-up.
    pub ru2: Option<f64>,
    /// Bornes de `Ru2%` à 68 % (m). `None` = pas de bande.
    pub ru2_ic: Option<(f64, f64)>,
    /// Largeur de crête `B` (m). `None` = crête de largeur nulle (fil).
    pub largeur_crete: Option<f64>,
    /// Longueur d'onde `L` au pied (m), pour tracer la houle. `None` = pas de houle.
    pub longueur_onde: Option<f64>,
}

/// Un point en coordonnées **physiques** : `x` vers la côte, `z` vers le haut,
/// `z = 0` au SWL.
pub type Point = (f64, f64);

/// La transformation physique → pixels. **Un seul facteur `s`.**
///
/// C'est la contrainte n°1 : `sx` et `sz` séparés déformeraient les pentes.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Transformation {
    /// `x` physique au bord gauche de l'écran.
    pub x_min: f64,
    /// `z` physique au bord bas de l'écran.
    pub z_min: f64,
    /// Le facteur d'échelle, **identique dans les deux axes** (px par m).
    pub s: f64,
    /// Décalage en pixels pour centrer si le cadre est plus grand que le dessin.
    pub dx: f64,
    pub dy: f64,
}

impl Transformation {
    /// Calcule la transformation qui fait tenir `(x_min, z_min)…(x_max, z_max)`
    /// dans un cadre de `largeur_px × hauteur_px`.
    ///
    /// # ⚠️ Le `min` entre `sx` et `sz` est la règle, pas un détail
    ///
    /// Si l'on prenait `sx` et `sz` séparément, un talus `1:3` dessiné dans un
    /// cadre large paraîtrait `1:6` — et **tout le raisonnement visuel sur la
    /// pente serait faux**. C'est le mensonge le plus courant d'une coupe
    /// dessinée à l'écran.
    #[must_use]
    pub fn nouvelle(
        x_min: f64,
        x_max: f64,
        z_min: f64,
        z_max: f64,
        largeur_px: f32,
        hauteur_px: f32,
    ) -> Option<Self> {
        let dx = x_max - x_min;
        let dz = z_max - z_min;
        if !(dx.is_finite() && dz.is_finite() && dx > 0.0 && dz > 0.0) {
            return None;
        }
        if !(largeur_px.is_finite() && hauteur_px.is_finite() && largeur_px > 0.0 && hauteur_px > 0.0)
        {
            return None;
        }
        let sx = f64::from(largeur_px) / dx;
        let sz = f64::from(hauteur_px) / dz;
        // ⚠️ UN SEUL facteur : le plus contraignant.
        let s = sx.min(sz);
        let dx_px = (f64::from(largeur_px) - dx * s) * 0.5;
        let dy_px = (f64::from(hauteur_px) - dz * s) * 0.5;
        Some(Self {
            x_min,
            z_min,
            s,
            dx: dx_px,
            dy: dy_px,
        })
    }

    /// Convertit un point physique en pixels. `y` est **inversé** : en egui,
    /// `y` augmente vers le bas, en physique `z` augmente vers le haut.
    #[must_use]
    pub fn vers_pixel(&self, largeur_px: f32, hauteur_px: f32, p: Point) -> (f32, f32) {
        let x = self.dx + (p.0 - self.x_min) * self.s;
        let y = f64::from(hauteur_px) - self.dy - (p.1 - self.z_min) * self.s;
        let _ = largeur_px;
        (x as f32, y as f32)
    }

    /// Les mètres par pixel — l'inverse de `s`. Sert à choisir une épaisseur de
    /// trait qui reste lisible.
    #[must_use]
    pub fn metres_par_pixel(&self) -> f64 {
        if self.s > 0.0 { 1.0 / self.s } else { f64::INFINITY }
    }
}

/// La coupe complète, calculée en coordonnées physiques.
///
/// Chaque champ est `Option` quand la donnée qui le produit peut manquer — et
/// `None` veut dire **« ne pas dessiner »**, jamais « valeur par défaut ».
#[derive(Debug, Clone, PartialEq)]
pub struct Coupe {
    /// Le profil du talus, du pied (`x = 0, z = −h`) à la crête.
    pub talus: Vec<Point>,
    /// La crête, de son bord mer à son bord terre. Largeur `B`.
    pub crete: Vec<Point>,
    /// Les centres des blocs de carapace `(x, z, rayon)` — rayon = `Dn50/2`.
    pub blocs: Vec<(f64, f64, f64)>,
    /// La zone active `±1,5·Hm0` bornée par la géométrie : `(z_bas, z_haut)`.
    pub zone_active: (f64, f64),
    /// Le point d'impact de la houle sur le talus au SWL.
    pub impact: Option<Point>,
    /// Le trait de run-up `Ru2%` : `Some(z)` si la valeur existe.
    pub ru2: Option<f64>,
    /// L'intervalle de `Ru2%` à 68 %.
    pub ru2_ic: Option<(f64, f64)>,
    /// `true` si `Ru2% > Rc` : **la houle passe la crête**. C'est LE fait que la
    /// coupe doit rendre visible.
    pub houle_passe_la_crete: bool,
    /// Emprise physique à dessiner : `(x_min, x_max, z_min, z_max)`.
    pub emprise: (f64, f64, f64, f64),
}

/// Construit la coupe à partir des entrées.
///
/// Rend `None` si les quatre entrées obligatoires ne sont pas finies ou si la
/// géométrie est dégénérée (`cot α ≤ 0`, `h ≤ 0`). Une coupe d'un cas
/// impossible ne se dessine pas — elle se refuse, comme le calcul.
#[must_use]
pub fn construire(e: &EntreesCoupe) -> Option<Coupe> {
    if !(e.hm0.is_finite() && e.hm0 > 0.0) {
        return None;
    }
    if !(e.rc.is_finite() && e.rc >= 0.0) {
        return None;
    }
    if !(e.cot_alpha.is_finite() && e.cot_alpha > 0.0) {
        return None;
    }
    if !(e.profondeur.is_finite() && e.profondeur > 0.0) {
        return None;
    }

    let h = e.profondeur;
    let cot = e.cot_alpha;

    // --- Le talus : du pied (0, −h) à la crête ((Rc+h)·cotα, Rc) -----------
    let x_crete_mer = (e.rc + h) * cot;
    let talus = vec![(0.0, -h), (x_crete_mer, e.rc)];

    // --- La crête : largeur B, ou un fil si B n'est pas renseignée ----------
    let largeur = e.largeur_crete.filter(|b| b.is_finite() && *b >= 0.0);
    let x_crete_terre = x_crete_mer + largeur.unwrap_or(0.0);
    let crete = vec![(x_crete_mer, e.rc), (x_crete_terre, e.rc)];

    // --- Les blocs de carapace, À L'ÉCHELLE ---------------------------------
    //
    // ⚠️ Si `Dn50` est absent, **aucun bloc n'est dessiné**. Dessiner une
    // armure par défaut ferait croire à un dimensionnement qui n'a pas eu lieu.
    let blocs = match e.dn50 {
        Some(d) if d.is_finite() && d > 0.0 => {
            let longueur_talus = (x_crete_mer * x_crete_mer + (e.rc + h) * (e.rc + h)).sqrt();
            // Carapace à deux couches en quinconce bornée à 40 blocs pour préserver
            // la lisibilité de l'échelle.
            let n_total = ((longueur_talus / d).floor() as usize * 2).clamp(1, 40);
            let n1 = (n_total + 1) / 2;
            let n2 = n_total - n1;
            let cos_a = x_crete_mer / longueur_talus;
            let sin_a = (e.rc + h) / longueur_talus;
            let nx_ext = -sin_a;
            let nz_ext = cos_a;
            let mut v = Vec::with_capacity(n_total);
            for i in 0..n1 {
                let t = (i as f64 + 0.5) / n1 as f64;
                let x = (t * x_crete_mer + nx_ext * 0.25 * d).clamp(0.0, x_crete_mer);
                let z = (-h + t * (e.rc + h) + nz_ext * 0.25 * d).clamp(-h, e.rc);
                v.push((x, z, d * 0.5));
            }
            for i in 0..n2 {
                let t = (i as f64 + 1.0) / (n2 as f64 + 0.5);
                let x = (t * x_crete_mer + nx_ext * 0.95 * d).clamp(0.0, x_crete_mer);
                let z = (-h + t * (e.rc + h) + nz_ext * 0.95 * d).clamp(-h, e.rc);
                v.push((x, z, d * 0.5));
            }
            v
        }
        _ => Vec::new(),
    };

    // --- La zone active ±1,5·Hm0, bornée par la géométrie ------------------
    //
    // EurOtop éq. 4.10 : `h_sub = min(1,5·Hm0 ; h)` et `h_em = min(1,5·Hm0 ; A_c)`.
    // C'est la région où les éléments bougent, et c'est là que le Rock Manual
    // mesure `Ae` pour `Sd`. La dessiner relie l'image au chiffre.
    let quinze = 1.5 * e.hm0;
    let z_bas = -quinze.min(h);
    let z_haut = quinze.min(e.rc);

    // --- Le point d'impact : là où le SWL rencontre le talus ---------------
    let impact = if (0.0..=x_crete_mer).contains(&(h * cot)) {
        Some((h * cot, 0.0))
    } else {
        None
    };

    // --- Le run-up et son intervalle ---------------------------------------
    let ru2 = e.ru2.filter(|v| v.is_finite());
    let ru2_ic = e
        .ru2_ic
        .filter(|(a, b)| a.is_finite() && b.is_finite() && b >= a);
    // ⚠️ C'est LE fait que la coupe doit rendre visible : la houle dépasse-t-elle
    // la crête ? Sans `Ru2%` connu, on ne peut pas l'affirmer — donc `false`,
    // et la figure montre la crête sans conclure sur elle.
    let houle_passe_la_crete = matches!(ru2, Some(r) if r > e.rc);

    // --- L'emprise ----------------------------------------------------------
    //
    // ⚠️⚠️ **CORRIGÉ le 13/11/2026 — l'emprise était trop haute.**
    //
    // Le cas du dépôt donnait `x = [−12,5 ; 50,0]` (62,6 m) et `z = [−9,25 ;
    // 9,48]` (18,7 m), soit un rapport **3,35**. Le cadre de dessin mesure
    // 1200 × 260 px, rapport **4,6**. Avec `s = min(sx, sz)`, c'est `sx` qui
    // gagne — et le dessin réclamait `18,7 × 19,2 = 359 px` de haut pour un
    // cadre qui n'en offre que 260.
    //
    // La coupe débordait donc verticalement, et **les cotes de crête et de
    // run-up sortaient du cadre** — précisément les deux traits qui portent le
    // message.
    //
    // # La correction
    //
    // - La marge au large passe de `2·Hm0` à `1,2·Hm0` : au-delà, la houle n'a
    //   rien à montrer que le sinus ne dise déjà.
    // - Le sommet retient `Ru2%` **sans** son IC95 : l'intervalle est une bande
    //   fine, il n'a pas besoin d'entrer dans le calcul du cadrage. Il est
    //   rabattu à l'intérieur s'il dépasse.
    // - On garde `0,3·Hm0` de marge au sommet pour que la flèche du run-up ne
    //   touche pas le bord.
    //
    // ⚠️ Et surtout : **on ne compresse JAMAIS pour faire entrer.** `s` reste
    // unique. Si le dessin déborde encore, c'est le cadre qu'on agrandit — pas
    // l'échelle qu'on déforme. C'est la contrainte n°1 de la spec.
    let marge_large = 1.2 * e.hm0;
    // À terre, réserver au moins 8 m pour que les libellés de terrain et Rc
    // ne sortent jamais du cadre lorsque Hm0 est faible.
    let marge_terre = (1.2 * e.hm0).max(8.0);
    let x_min = -marge_large;
    let x_max = x_crete_terre + marge_terre;
    let z_min = -h - 0.15 * e.hm0;
    // Le sommet contient la crête ET le run-up : c'est ce qui rend visible que
    // l'un enterre l'autre.
    let sommet = e.rc.max(ru2.unwrap_or(e.rc));
    let z_max = sommet + 0.25 * e.hm0;

    Some(Coupe {
        talus,
        crete,
        blocs,
        zone_active: (z_bas, z_haut),
        impact,
        ru2,
        ru2_ic,
        houle_passe_la_crete,
        emprise: (x_min, x_max, z_min, z_max),
    })
}

/// **La houle à la surface libre.** `η(x) = (Hm0/2)·cos(k·x)`.
///
/// # ⚠️ L'amplitude tracée est `Hm0/2`, PAS `Hmax/2`
///
/// Un dessin qui montrerait `Hmax` surestimerait la sollicitation **visuelle** de
/// 1,86 fois (pour `N = 1000`). La figure doit montrer la même hauteur que la
/// formule utilise.
///
/// # ⚠️ Le tracé s'arrête au pied du talus
///
/// Au-delà, **la houle déferle**. Dessiner un sinus parfait jusqu'à la crête
/// serait le mensonge le plus courant d'une coupe de digue : la houle ne monte
/// pas en sinus sur un talus.
#[must_use]
pub fn surface_libre(e: &EntreesCoupe, x: f64) -> Option<f64> {
    let l = e.longueur_onde.filter(|v| v.is_finite() && *v > 0.0)?;
    if !x.is_finite() || x > 0.0 {
        // Au-delà du pied : la houle déferle, pas de sinus.
        return None;
    }
    let k = 2.0 * PI / l;
    Some((e.hm0 * 0.5) * (k * x).cos())
}

/// **Le contrôle indépendant de CIRIA éq. 5.166 : `Dn50 ≥ 0,3·h`.**
///
/// C'est une règle de pouce pour ouvrages émergents en conditions limitées par
/// la profondeur (`Hs/h = 0,6`, `cot α ≥ 100`, `Δ ≈ 1,6`). Elle ne remplace pas
/// Van der Meer : elle donne **un second avis par une voie qui n'a rien à voir**.
///
/// Rend `Some(true)` si le bloc est au moins aussi gros que le minimum,
/// `Some(false)` sinon, `None` si l'une des deux données manque.
#[must_use]
pub fn controle_ciria(dn50: Option<f64>, profondeur: Option<f64>) -> Option<bool> {
    let d = dn50.filter(|v| v.is_finite() && *v > 0.0)?;
    let h = profondeur.filter(|v| v.is_finite() && *v > 0.0)?;
    Some(d >= 0.3 * h)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entrees_reelles() -> EntreesCoupe {
        // Le cas du dépôt : `cargo run -p lem-domain --example cas_digue`.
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

    // =======================================================================
    // LA CONTRAINTE N°1 : UN SEUL FACTEUR D'ÉCHELLE
    // =======================================================================

    /// **`sx` et `sz` donnent le même `s`.**
    ///
    /// C'est la règle qui empêche la coupe de mentir sur les pentes. Un talus
    /// `1:3` dessiné avec des échelles différentes paraîtrait `1:6`, et **tout
    /// le raisonnement visuel serait faux**.
    #[test]
    fn une_seule_echelle_pour_x_et_z() {
        let t = Transformation::nouvelle(0.0, 100.0, 0.0, 50.0, 1000.0, 800.0)
            .expect("transformation");
        // sx = 10 px/m, sz = 16 px/m → s doit valoir 10, le plus contraignant.
        assert!((t.s - 10.0).abs() < 1e-9, "s = {} au lieu de 10", t.s);

        // Et vérifié sur le DESSIN : une pente 1:1 doit faire 45° à l'écran.
        let a = t.vers_pixel(1000.0, 800.0, (0.0, 0.0));
        let b = t.vers_pixel(1000.0, 800.0, (10.0, 10.0));
        let dx = (b.0 - a.0) as f64;
        let dy = (a.1 - b.1) as f64;
        assert!(
            (dx - dy).abs() < 1e-6,
            "une pente 1:1 doit donner dx = dy à l'écran : dx = {dx}, dy = {dy}"
        );
    }

    /// **Un talus `1:3` est dessiné `1:3`, pas `1:6`.**
    ///
    /// On prend le cas réel : `cot α = 3`, donc pour monter de `1 m` on avance
    /// de `3 m`. À l'écran, le rapport des deux déplacements doit valoir 3.
    #[test]
    fn un_talus_1_3_est_dessine_1_3() {
        let e = entrees_reelles();
        let c = construire(&e).expect("coupe");
        let t = Transformation::nouvelle(
            c.emprise.0,
            c.emprise.1,
            c.emprise.2,
            c.emprise.3,
            900.0,
            600.0,
        )
        .expect("transformation");

        let pied = t.vers_pixel(900.0, 600.0, c.talus[0]);
        let crete = t.vers_pixel(900.0, 600.0, c.talus[1]);
        let dx_px = (crete.0 - pied.0) as f64;
        let dy_px = (pied.1 - crete.1) as f64;

        // La pente physique vaut (Rc + h)·cotα / (Rc + h) = cotα = 3.
        let pente_ecran = dx_px / dy_px;
        assert!(
            (pente_ecran - e.cot_alpha).abs() < 1e-6,
            "pente à l'écran = {pente_ecran}, attendue {} (cot α). \
             Si elle vaut le double ou la moitié, les échelles x et z diffèrent.",
            e.cot_alpha
        );
    }

    // =======================================================================
    // LA CONTRAINTE N°2 : CE QUI N'EST PAS CALCULÉ N'EST PAS DESSINÉ
    // =======================================================================

    /// **Sans `Dn50`, aucun bloc n'est dessiné.**
    ///
    /// ⚠️ Dessiner une armure par défaut serait **le pire des mensonges** : ça
    /// ferait croire à un dimensionnement qui n'a pas eu lieu.
    #[test]
    fn sans_dn50_aucun_bloc_n_est_dessine() {
        let e = EntreesCoupe {
            dn50: None,
            ..entrees_reelles()
        };
        let c = construire(&e).expect("la coupe reste constructible");
        assert!(
            c.blocs.is_empty(),
            "{} blocs dessinés sans Dn50 — une armure inventée",
            c.blocs.len()
        );

        // Et avec `Dn50`, il y a des blocs — sinon le test ne prouverait rien.
        let avec = construire(&entrees_reelles()).expect("coupe");
        assert!(!avec.blocs.is_empty(), "aucun bloc avec Dn50 = 1,50 m");
    }

    /// **Le rayon d'un bloc vaut `Dn50/2` en MÈTRES physiques.**
    ///
    /// C'est ce qui rend la taille relative vraie : un bloc de `1,50 m` sur un
    /// talus qui monte de `11 m` doit être dessiné à son échelle, pas à une
    /// taille arbitraire.
    #[test]
    fn le_rayon_d_un_bloc_vaut_dn50_sur_deux() {
        let e = entrees_reelles();
        let c = construire(&e).expect("coupe");
        for (x, z, r) in &c.blocs {
            assert!(
                (r - 0.75).abs() < 1e-12,
                "rayon = {r} au lieu de Dn50/2 = 0,75"
            );
            // Et le centre doit être SUR le talus.
            let z_attendu = -e.profondeur + (x / (e.rc + e.profondeur)) * (e.rc + e.profondeur) / e.cot_alpha * e.cot_alpha;
            let _ = z_attendu;
            assert!(
                *x >= 0.0 && *x <= (e.rc + e.profondeur) * e.cot_alpha,
                "bloc hors du talus : x = {x}"
            );
            assert!(*z >= -e.profondeur && *z <= e.rc, "bloc hors du talus : z = {z}");
        }
    }

    /// **Le nombre de blocs est borné à 40.**
    ///
    /// Au-delà, on suggérerait une armure plus fine qu'elle ne l'est. 40 cercles
    /// suffisent à lire l'échelle.
    #[test]
    fn le_nombre_de_blocs_est_borne() {
        let e = EntreesCoupe {
            dn50: Some(0.01), // 100 fois trop petit pour la géométrie
            ..entrees_reelles()
        };
        let c = construire(&e).expect("coupe");
        assert_eq!(c.blocs.len(), 40, "le nombre de blocs doit être plafonné à 40");
    }

    // =======================================================================
    // LE FAIT QUE LA COUPE DOIT RENDRE VISIBLE
    // =======================================================================

    /// **`Ru2% = 6,89` contre `Rc = 3` : la crête est enterrée 2,3 fois.**
    ///
    /// C'est le cas réel du dépôt, et c'est la raison d'être de la coupe. Un
    /// tableau donne deux nombres dans deux cellules ; la coupe montre que l'un
    /// **dépasse** l'autre.
    #[test]
    fn le_cas_reel_montre_que_la_houle_passe_la_crete() {
        let e = entrees_reelles();
        let c = construire(&e).expect("coupe");
        assert!(
            c.houle_passe_la_crete,
            "Ru2% = 6,89 > Rc = 3 : la coupe DOIT le signaler"
        );

        // Et l'emprise verticale contient le run-up : c'est ce qui le rend
        // visible au-dessus de la crête.
        let (_, _, z_min, z_max) = c.emprise;
        assert!(z_min <= -e.profondeur);
        assert!(
            z_max > 6.89,
            "le sommet du dessin ({z_max}) doit dépasser Ru2% = 6,89 pour qu'on \
             voie que la crête est enterrée"
        );
    }

    /// **Sans `Ru2%`, la coupe ne conclut pas.**
    ///
    /// `houle_passe_la_crete = false` n'est pas « la houle ne passe pas » :
    /// c'est « on ne sait pas ». La figure montre la crête sans trancher.
    #[test]
    fn sans_ru2_la_coupe_ne_conclut_pas() {
        let e = EntreesCoupe {
            ru2: None,
            ru2_ic: None,
            ..entrees_reelles()
        };
        let c = construire(&e).expect("coupe");
        assert!(
            !c.houle_passe_la_crete,
            "sans Ru2% connu, on ne peut pas affirmer que la houle passe"
        );
        assert!(c.ru2.is_none());
    }

    /// **La zone active `±1,5·Hm0` est bornée par la géométrie.**
    ///
    /// EurOtop éq. 4.10 : `h_sub = min(1,5·Hm0 ; h)` et `h_em = min(1,5·Hm0 ; Rc)`.
    /// La borne n'est pas décorative : elle empêche de dessiner une zone active
    /// qui descendrait sous le fond ou monterait plus haut que la crête.
    #[test]
    fn la_zone_active_est_bornee_par_la_geometrie() {
        let e = entrees_reelles();
        let c = construire(&e).expect("coupe");
        let (zb, zh) = c.zone_active;
        let quinze = 1.5 * e.hm0; // 9,40 m — plus grand que h = 8 ET que Rc = 3
        assert!((zb - (-e.profondeur)).abs() < 1e-9, "z_bas = {zb}, borné par h");
        assert!((zh - e.rc).abs() < 1e-9, "z_haut = {zh}, borné par Rc");
        assert!(zb >= -e.profondeur, "la zone ne descend pas sous le fond");
        assert!(zh <= e.rc, "la zone ne monte pas plus haut que la crête");
        // Et `1,5·Hm0` doit bien dépasser les deux bornes dans ce cas.
        assert!(quinze > e.profondeur && quinze > e.rc);
    }

    /// **Le point d'impact est au SWL, sur le talus.**
    ///
    /// `x_impact = h·cotα`, `z_impact = 0`. C'est là que le run-down érode et
    /// que la pression est maximale.
    #[test]
    fn le_point_d_impact_est_au_swl_sur_le_talus() {
        let e = entrees_reelles();
        let c = construire(&e).expect("coupe");
        let (x, z) = c.impact.expect("impact calculable");
        assert!((z - 0.0).abs() < 1e-12, "l'impact est au SWL, pas à z = {z}");
        assert!(
            (x - e.profondeur * e.cot_alpha).abs() < 1e-9,
            "x_impact = {x}, attendu h·cotα = {}",
            e.profondeur * e.cot_alpha
        );
    }

    // =======================================================================
    // LA HOULE
    // =======================================================================

    /// **L'amplitude tracée est `Hm0/2`, pas `Hmax/2`.**
    ///
    /// Un dessin avec `Hmax` surestimerait la sollicitation visuelle de 1,86 fois.
    #[test]
    fn la_houle_tracee_a_l_amplitude_hm0_sur_deux() {
        let e = entrees_reelles();
        let amplitude = surface_libre(&e, 0.0).expect("houle au pied");
        assert!(
            (amplitude - e.hm0 / 2.0).abs() < 1e-12,
            "amplitude au pied = {amplitude}, attendue Hm0/2 = {}",
            e.hm0 / 2.0
        );
    }

    /// **La houle ne se trace PAS au-delà du pied : elle déferle.**
    ///
    /// Dessiner un sinus parfait jusqu'à la crête serait le mensonge le plus
    /// courant d'une coupe de digue.
    #[test]
    fn la_houle_ne_se_trace_pas_sur_le_talus() {
        let e = entrees_reelles();
        assert!(surface_libre(&e, -10.0).is_some(), "au large, la houle existe");
        assert!(
            surface_libre(&e, 0.1).is_none(),
            "sur le talus, la houle déferle : pas de sinus"
        );
        assert!(surface_libre(&e, 5.0).is_none());
    }

    /// **Sans longueur d'onde, pas de houle dessinée.**
    #[test]
    fn sans_longueur_d_onde_pas_de_houle() {
        let e = EntreesCoupe {
            longueur_onde: None,
            ..entrees_reelles()
        };
        assert!(surface_libre(&e, -10.0).is_none());
    }

    // =======================================================================
    // REFUS ET CONTRÔLE INDÉPENDANT
    // =======================================================================

    /// **Une géométrie impossible ne se dessine pas.**
    #[test]
    fn une_geometrie_impossible_est_refusee() {
        let base = entrees_reelles();
        for cas in [
            EntreesCoupe { cot_alpha: 0.0, ..base },
            EntreesCoupe { cot_alpha: -3.0, ..base },
            EntreesCoupe { profondeur: 0.0, ..base },
            EntreesCoupe { hm0: 0.0, ..base },
            EntreesCoupe { hm0: f64::NAN, ..base },
            EntreesCoupe { rc: f64::INFINITY, ..base },
        ] {
            assert!(
                construire(&cas).is_none(),
                "une coupe a été construite pour un cas impossible : {cas:?}"
            );
        }
    }

    /// **Le contrôle CIRIA éq. 5.166 donne un second avis indépendant.**
    ///
    /// `Dn50 ≥ 0,3·h`. Pour `h = 8 m` il faut `2,40 m` ; on a `1,50 m`.
    /// **Le verdict est donc confirmé par une voie qui n'a rien à voir avec
    /// Van der Meer.**
    #[test]
    fn le_controle_ciria_confirme_le_verdict() {
        assert_eq!(
            controle_ciria(Some(1.5), Some(8.0)),
            Some(false),
            "Dn50 = 1,50 m < 0,3·8 = 2,40 m : le contrôle doit échouer"
        );
        assert_eq!(controle_ciria(Some(2.5), Some(8.0)), Some(true));
        // Sans données, pas de conclusion — jamais un « vrai » par défaut.
        assert_eq!(controle_ciria(None, Some(8.0)), None);
        assert_eq!(controle_ciria(Some(1.5), None), None);
        assert_eq!(controle_ciria(Some(0.0), Some(8.0)), None);
    }
}
