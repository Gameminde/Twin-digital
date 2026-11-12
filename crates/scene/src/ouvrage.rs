//! L'ouvrage — **généré depuis les cotes**, pas chargé d'un GLB.
//!
//! # Pourquoi géométrique
//!
//! Un maillage importé ne sait pas dire ce qu'il représente. Ici chaque cube
//! porte sa position **réelle**, sa position **modèle**, et sa provenance dans
//! le profil. Quand LO élargira le bassin ou changera la carapace, on change
//! une cote et la géométrie suit.
//!
//! # L'ouvrage de Djen Djen
//!
//! - carapace en **cubes BCR de 2,0 m** de côté (nature) ;
//! - talus à **3H:1V** (`cot α = 3`) ;
//! - **berme** à 8,10 m du sommet (nature), largeur 13,5 cm au modèle ;
//! - **caisson vertical** en crête.
//!
//! À `1/60`, le cube de 2,0 m devient **3,33 cm**. C'est le contrôle de
//! vraisemblance du module : si un cube mesure autre chose, l'échelle est mal
//! appliquée et toute la vue est fausse.

use crate::bassin::Bassin;

/// Une cote de l'ouvrage exprimée en **mètres réels**.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct CotesOuvrage {
    /// Arête d'un cube BCR, en m (nature). `2,0 m` pour Djen Djen.
    pub cube_m: f64,
    /// Pente du talus, `cot α` (`3,0` = 3H:1V).
    pub cot_alpha: f64,
    /// Altitude de crête au-dessus du niveau d'eau, en m réels.
    pub revanche_m: f64,
    /// Distance horizontale du sommet à l'axe de la berme, en m réels.
    pub berme_a_m: f64,
    /// Largeur de la berme, en m réels.
    pub berme_largeur_m: f64,
    /// Hauteur du caisson de crête, en m réels.
    pub caisson_hauteur_m: f64,
    /// Épaisseur (largeur horizontale) du caisson, en m réels.
    pub caisson_largeur_m: f64,
    /// Nombre de couches de cubes (1 ou 2).
    pub couches: u32,
}

impl Default for CotesOuvrage {
    fn default() -> Self {
        // Cotes de Djen Djen citées dans les rapports du LEM.
        Self {
            cube_m: 2.0,
            cot_alpha: 3.0,
            revanche_m: 6.0,
            berme_a_m: 8.10,
            berme_largeur_m: 8.10,
            caisson_hauteur_m: 4.0,
            caisson_largeur_m: 10.0,
            couches: 2,
        }
    }
}

/// Un cube de carapace, positionné.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cube {
    /// Position du centre, en **mètres modèle** : depuis le pied du talus vers
    /// le large (négatif = côté mer).
    pub x_modele: f64,
    /// Position verticale du centre, en **mètres modèle**, depuis le fond.
    pub z_modele: f64,
    /// Rang dans la couche (0 = première couche au contact du noyau).
    pub couche: u32,
    /// Rang le long du talus.
    pub rang: usize,
}

/// La maquette générée.
#[derive(Debug, Clone)]
pub struct Ouvrage {
    /// Les cubes posés sur le talus.
    pub cubes: Vec<Cube>,
    /// Les cotes réelles ayant servi.
    pub cotes: CotesOuvrage,
    /// L'échelle appliquée (modèle/réel).
    pub lambda: f64,
    /// Arête de cube **modèle** (m).
    pub cube_modele_m: f64,
    /// Position du pied du talus, en m modèle depuis l'origine du bassin.
    pub pied_x_modele: f64,
    /// Position de crête (haut du caisson), en m modèle.
    pub crete_z_modele: f64,
}

impl Ouvrage {
    /// Génère la maquette d'un ouvrage posé en bout de bassin.
    ///
    /// # Géométrie
    ///
    /// Le talus part du fond (`z = 0`) à `pied_x_modele` et monte vers
    /// `+x` avec une pente `1/cot α`. La berme est une plateforme horizontale
    /// insérée à `berme_a_m` du sommet, de largeur `berme_largeur_m`. Le caisson
    /// couronne le tout.
    ///
    /// **Ce que le module ne fait pas** : il ne vérifie pas la stabilité des
    /// cubes (c'est `lem_physics::stabilite`, Van der Meer), il ne connaît pas
    /// la pondération. Il pose des cubes là où le profil en demande.
    ///
    /// # Paramètres
    ///
    /// - `bassin` : la cuve, pour l'échelle et la profondeur ;
    /// - `cotes` : les cotes réelles ;
    /// - `marge_bout_m` : distance en m **modèle** entre le pied du talus et la
    ///   paroi du fond du bassin.
    #[must_use]
    pub fn generer(bassin: &Bassin, cotes: CotesOuvrage, marge_bout_m: f64) -> Self {
        let lambda = bassin.lambda();
        let cube_modele = cotes.cube_m * lambda;

        // Toutes les cotes réelles passent en modèle ICI, une seule fois.
        let revanche_m = cotes.revanche_m * lambda;
        let berme_a_m = cotes.berme_a_m * lambda;
        let berme_largeur_m = cotes.berme_largeur_m * lambda;
        let caisson_h_m = cotes.caisson_hauteur_m * lambda;
        let caisson_l_m = cotes.caisson_largeur_m * lambda;

        // Le pied du talus part du bout du bassin, moins la marge.
        let pied_x = (bassin.longueur_m * lambda - marge_bout_m).max(0.0);

        // Le sommet du talus théorique (sans caisson) est à revanche_m.
        // Hauteur à franchir : revanche + profondeur d'eau.
        let hauteur_talus = revanche_m + bassin.profondeur_modele();

        let mut cubes = Vec::new();
        let nb_couches = cotes.couches.max(1);

        for couche in 0..nb_couches {
            // Le centre de la couche k est décalé d'une demi-arête vers le
            // large, plus k arêtes pour les couches suivantes.
            let decalage = cube_modele * (0.5 + couche as f64);

            // On avance le long du talus par pas verticaux d'une arête.
            let mut z = decalage;
            let mut rang = 0usize;
            while z <= hauteur_talus + 1e-9 {
                // Position horizontale : le talus remonte vers +x avec la pente.
                // À z donné, la distance horizontale depuis le pied vaut
                // z · cot α.
                let sur_berme =
                    z > (berme_a_m - berme_largeur_m / 2.0) && z < (berme_a_m + berme_largeur_m / 2.0);

                // Sur la berme, la surface est HORIZONTALE : on n'avance plus.
                let x = if sur_berme {
                    pied_x + (berme_a_m - berme_largeur_m / 2.0) * cotes.cot_alpha
                } else {
                    pied_x + z * cotes.cot_alpha
                };
                // Le décalage de couche se fait **le long du talus**, donc en
                // normal à la pente, pas seulement horizontalement.
                let nx = decalage / (1.0_f64 + cotes.cot_alpha * cotes.cot_alpha).sqrt();
                let nz = decalage * cotes.cot_alpha / (1.0_f64 + cotes.cot_alpha * cotes.cot_alpha).sqrt();

                cubes.push(Cube {
                    x_modele: x + nx,
                    z_modele: (z + nz).max(cube_modele * 0.5),
                    couche,
                    rang,
                });
                rang += 1;
                z += cube_modele;
            }
        }

        // Le caisson couronne la crête : sa base est au sommet du talus.
        let crete_talus = pied_x + hauteur_talus * cotes.cot_alpha;
        let crete_z = hauteur_talus + caisson_h_m;
        // Le caisson n'est pas une liste de cubes : c'est un bloc unique, que
        // la vue dessine à partir de `caisson_longueur_modele`.
        let _ = (caisson_l_m, crete_talus);

        Self {
            cubes,
            cotes,
            lambda,
            cube_modele_m: cube_modele,
            pied_x_modele: pied_x,
            crete_z_modele: crete_z,
        }
    }

    /// Le nombre de cubes générés.
    #[must_use]
    pub fn nb_cubes(&self) -> usize {
        self.cubes.len()
    }

    /// L'arête de cube **modèle**, en mètres — pour le contrôle d'échelle.
    #[must_use]
    pub fn cube_modele(&self) -> f64 {
        self.cube_modele_m
    }

    /// La position horizontale du sommet du talus, en m modèle.
    #[must_use]
    pub fn sommet_x_modele(&self, profondeur_modele: f64) -> f64 {
        let hauteur = self.cotes.revanche_m * self.lambda + profondeur_modele;
        self.pied_x_modele + hauteur * self.cotes.cot_alpha
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bassin::Bassin;

    /// **Le cube de 2,0 m fait 3,33 cm au modèle 1/60.**
    ///
    /// C'est le contrôle d'échelle du module. Si ce test tombe, tout l'ouvrage
    /// est dessiné à la mauvaise taille, et la vue ne représente plus le bassin
    /// réel.
    #[test]
    fn cube_2m_fait_3_33cm_au_1_60() {
        let b = Bassin::default();
        let o = Ouvrage::generer(&b, CotesOuvrage::default(), 1.0);
        let cm = o.cube_modele() * 100.0;
        assert!(
            (cm - 3.333).abs() < 0.01,
            "cube modèle = {cm:.3} cm, attendu 3,33 cm"
        );
    }

    /// La berme de 8,10 m fait 13,5 cm au modèle.
    #[test]
    fn berme_fait_13_5cm_au_1_60() {
        let b = Bassin::default();
        let o = Ouvrage::generer(&b, CotesOuvrage::default(), 1.0);
        let cm = o.cotes.berme_largeur_m * o.lambda * 100.0;
        assert!(
            (cm - 13.5).abs() < 0.01,
            "berme modèle = {cm:.3} cm, attendu 13,5 cm"
        );
    }

    /// Les cubes sont générés, tous à l'intérieur du bassin.
    #[test]
    fn cubes_dans_le_bassin() {
        let b = Bassin::default();
        let o = Ouvrage::generer(&b, CotesOuvrage::default(), 1.0);
        assert!(o.nb_cubes() > 0, "aucun cube généré");
        let l = b.longueur_m * b.lambda();
        for c in &o.cubes {
            assert!(
                c.x_modele >= 0.0 && c.x_modele <= l + 1e-6,
                "cube hors bassin : x = {} (L = {l})",
                c.x_modele
            );
            assert!(c.z_modele >= 0.0, "cube sous le fond : z = {}", c.z_modele);
            assert!(
                c.x_modele.is_finite() && c.z_modele.is_finite(),
                "position non finie"
            );
        }
    }

    /// Deux couches couvrent la même étendue et posent au moins autant de
    /// cubes — mais pas exactement le double.
    ///
    /// ⚠️ Une première version exigeait `nb(2) == 2·nb(1)`. C'est faux : le
    /// nombre de rangées le long du talus est `⌊hauteur/arête⌋`, qui vaut ici
    /// **7**. On ne peut pas empiler 2×7 rangées en 7 pas : la seconde couche
    /// est décalée d'une demi-arête en normale à la pente, si bien qu'elle
    /// occupe une étendue légèrement différente. Exiger l'égalité exacte
    /// testait la parité du nombre de rangées, pas la génération.
    ///
    /// Ce qui est vrai et qu'on vérifie : plus de couches → plus de cubes, et
    /// chaque couche est présente.
    #[test]
    fn deux_couches_ajoutent_des_cubes() {
        let b = Bassin::default();
        let une = Ouvrage::generer(
            &b,
            CotesOuvrage {
                couches: 1,
                ..CotesOuvrage::default()
            },
            1.0,
        );
        let deux = Ouvrage::generer(
            &b,
            CotesOuvrage {
                couches: 2,
                ..CotesOuvrage::default()
            },
            1.0,
        );
        assert!(
            deux.nb_cubes() > une.nb_cubes(),
            "deux couches ({}) doivent poser plus de cubes qu'une ({})",
            deux.nb_cubes(),
            une.nb_cubes()
        );
        // Les deux couches sont réellement présentes.
        assert!(deux.cubes.iter().any(|c| c.couche == 0), "couche 0 absente");
        assert!(deux.cubes.iter().any(|c| c.couche == 1), "couche 1 absente");
    }

    /// Le talus monte : le dernier cube est plus haut que le premier.
    #[test]
    fn le_talus_monte() {
        let b = Bassin::default();
        let o = Ouvrage::generer(
            &b,
            CotesOuvrage {
                couches: 1,
                ..CotesOuvrage::default()
            },
            1.0,
        );
        let premier = o.cubes.first().unwrap();
        let dernier = o.cubes.last().unwrap();
        assert!(
            dernier.z_modele > premier.z_modele,
            "le talus doit monter : {} vs {}",
            premier.z_modele,
            dernier.z_modele
        );
        assert!(
            dernier.x_modele > premier.x_modele,
            "le talus doit avancer vers le large"
        );
    }

    /// Une pente plus raide donne un ouvrage plus court.
    #[test]
    fn pente_raide_ouvrage_court() {
        let b = Bassin::default();
        let doux = Ouvrage::generer(
            &b,
            CotesOuvrage {
                cot_alpha: 3.0,
                ..CotesOuvrage::default()
            },
            1.0,
        );
        let raide = Ouvrage::generer(
            &b,
            CotesOuvrage {
                cot_alpha: 1.5,
                ..CotesOuvrage::default()
            },
            1.0,
        );
        let prof = b.profondeur_modele();
        assert!(
            raide.sommet_x_modele(prof) < doux.sommet_x_modele(prof),
            "cot α = 1,5 doit être plus court que 3,0"
        );
    }
}
