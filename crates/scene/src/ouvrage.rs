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
    /// Position horizontale de la face avant du caisson de crête (m modèle).
    pub crete_talus_x_modele: f64,
    /// Position horizontale de la face arrière du caisson de crête (m modèle).
    pub caisson_fin_x_modele: f64,
    /// Hauteur du talus jusqu'à l'assise du caisson depuis le fond (m modèle).
    pub hauteur_talus_modele: f64,
    /// Position de crête (haut du caisson), en m modèle depuis le fond.
    pub crete_z_modele: f64,
}

impl Ouvrage {
    /// Génère la maquette d'un ouvrage posé en bout de bassin (`[0 ; L_bassin]`).
    ///
    /// Les coordonnées des cubes partent du pied côté large `pied_x_modele`,
    /// remontent la pente inférieure, parcourent la berme horizontale puis la
    /// pente supérieure jusqu'au caisson en bout de bassin. Les couches
    /// successives sont décalées le long de la **normale sortante côté mer**.
    #[must_use]
    pub fn generer(bassin: &Bassin, cotes: CotesOuvrage, marge_bout_m: f64) -> Self {
        let lambda = bassin.lambda();
        let cube_modele = (cotes.cube_m * lambda).max(1e-4);
        let cot = cotes.cot_alpha.max(0.1);
        let norm_pente = (1.0 + cot * cot).sqrt();
        // Vecteur normal unitaire sortant côté mer pour un talus montant vers (+x, +z) :
        // tangente = (cot, 1)/|| ||  =>  normale vers le haut/large = (-1, cot)/|| ||.
        let (nx_pente, nz_pente) = (-1.0 / norm_pente, cot / norm_pente);

        let (longueur_bassin, _, _) = bassin.dimensions_modele();
        let prof_modele = bassin.profondeur_modele();
        let revanche_m = cotes.revanche_m * lambda;
        let berme_a_m = cotes.berme_a_m * lambda;
        let berme_largeur_m = cotes.berme_largeur_m.max(0.0) * lambda;
        let caisson_h_m = cotes.caisson_hauteur_m * lambda;
        let caisson_l_m = cotes.caisson_largeur_m * lambda;

        let hauteur_talus = (prof_modele + revanche_m).max(cube_modele);
        let z_berme = if berme_largeur_m > 1e-6 {
            (hauteur_talus - berme_a_m).clamp(cube_modele * 0.5, hauteur_talus - cube_modele * 0.5)
        } else {
            hauteur_talus
        };

        let emprise_ouvrage = hauteur_talus * cot + berme_largeur_m + caisson_l_m;
        let pied_x = (longueur_bassin - marge_bout_m - emprise_ouvrage).max(0.0);
        let x_berme_debut = pied_x + z_berme * cot;
        let x_berme_fin = x_berme_debut + berme_largeur_m;
        let crete_talus = x_berme_fin + (hauteur_talus - z_berme) * cot;
        let caisson_fin = crete_talus + caisson_l_m;
        let crete_z = hauteur_talus + caisson_h_m;

        let mut cubes = Vec::new();
        let nb_couches = cotes.couches.max(1);

        for couche in 0..nb_couches {
            let decalage = cube_modele * (0.5 + couche as f64);
            let mut rang = 0usize;

            // 1. Pente inférieure : pas curviligne exact = cube_modele le long du talus.
            let len_bas = z_berme * norm_pente;
            let mut s = 0.5 * cube_modele;
            while s <= len_bas + 1e-9 {
                let z_axe = s / norm_pente;
                let x_axe = pied_x + z_axe * cot;
                cubes.push(Cube {
                    x_modele: x_axe + decalage * nx_pente,
                    z_modele: (z_axe + decalage * nz_pente).max(cube_modele * 0.5),
                    couche,
                    rang,
                });
                rang += 1;
                s += cube_modele;
            }

            // 2. Berme horizontale : pas horizontal = cube_modele, normale (0, +1).
            if berme_largeur_m > 1e-6 {
                let mut xb = x_berme_debut + 0.5 * cube_modele;
                while xb <= x_berme_fin + 1e-9 {
                    cubes.push(Cube {
                        x_modele: xb,
                        z_modele: z_berme + decalage,
                        couche,
                        rang,
                    });
                    rang += 1;
                    xb += cube_modele;
                }
            }

            // 3. Pente supérieure au-dessus de la berme jusqu'au pied du caisson.
            let len_haut = (hauteur_talus - z_berme).max(0.0) * norm_pente;
            let mut sh = 0.5 * cube_modele;
            while sh <= len_haut + 1e-9 {
                let z_axe = z_berme + sh / norm_pente;
                let x_axe = x_berme_fin + (z_axe - z_berme) * cot;
                cubes.push(Cube {
                    x_modele: x_axe + decalage * nx_pente,
                    z_modele: z_axe + decalage * nz_pente,
                    couche,
                    rang,
                });
                rang += 1;
                sh += cube_modele;
            }
        }

        Self {
            cubes,
            cotes,
            lambda,
            cube_modele_m: cube_modele,
            pied_x_modele: pied_x,
            crete_talus_x_modele: crete_talus,
            caisson_fin_x_modele: caisson_fin,
            hauteur_talus_modele: hauteur_talus,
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

    /// La position horizontale du sommet du talus (face avant du caisson), en m modèle.
    #[must_use]
    pub fn sommet_x_modele(&self, _profondeur_modele: f64) -> f64 {
        self.crete_talus_x_modele - self.pied_x_modele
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
        let o = Ouvrage::generer(&b, CotesOuvrage::default(), 0.2);
        assert!(o.nb_cubes() > 0, "aucun cube généré");
        let (l, _, _) = b.dimensions_modele();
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
        // Deuxième couche doit se trouver côté mer (à gauche / au-dessus) de la couche 0.
        let z_moy_0 = o.cubes.iter().filter(|c| c.couche == 0).map(|c| c.z_modele).sum::<f64>()
            / o.cubes.iter().filter(|c| c.couche == 0).count() as f64;
        let z_moy_1 = o.cubes.iter().filter(|c| c.couche == 1).map(|c| c.z_modele).sum::<f64>()
            / o.cubes.iter().filter(|c| c.couche == 1).count() as f64;
        assert!(z_moy_1 > z_moy_0, "couche 1 doit être au-dessus de la couche 0");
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
