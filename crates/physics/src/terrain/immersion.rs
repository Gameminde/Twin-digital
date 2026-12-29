//! [C] Aire horizontale et intégrale de la hauteur positive sur le maillage
//! triangulé de l'atelier. Ce n'est ni l'interpolation Q1 de Terrain::cote
//! ni une simulation du remplissage des dépressions connectées à la mer.

use super::Terrain;
use crate::{ErreurDomaine, Provenance};

pub const MODELE: &str = "lem.terrain.immersion.triangles.v1";
pub const PROVENANCE: Provenance = Provenance::Calcule;

#[derive(Debug)]
pub struct Immersion {
    pub aire_m2: f64,
    pub volume_m3: f64,
}

// Démonstration : sur un triangle d'aire A à champ affine, ∫ h dA est
// A fois la moyenne des trois hauteurs. Les coupes à h=0 découpent les
// arêtes dans le rapport h_humide / (h_humide - h_sec). On somme les
// sous-triangles positifs sans soustraire deux volumes presque égaux.
fn fraction(mut h: [f64; 3]) -> (f64, f64) {
    h.sort_unstable_by(f64::total_cmp);
    let [a, b, c] = h;
    if c <= 0. {
        (0., 0.)
    } else if a >= 0. {
        (1., (a + b + c) / 3.)
    } else if b <= 0. {
        let f = (c / (c - a)) * (c / (c - b));
        (f, f * c / 3.)
    } else {
        let f = b / (b - a);
        let g = (1. - f) * c / (c - a);
        (f + g, (f * (b + c) + g * c) / 3.)
    }
}

impl Terrain {
    /// Niveau horizontal uniforme, en m ZH. Diagonale (i,j) -> (i+1,j+1).
    pub fn immersion(&self, niveau_m: f64) -> Result<Immersion, ErreurDomaine> {
        if !(-200.0..=200.0).contains(&niveau_m) {
            return Err(ErreurDomaine::new(
                MODELE,
                "niveau_m",
                niveau_m,
                (-200., 200.),
                "niveau géométrique hors du domaine vertical du terrain",
            ));
        }
        let aire = self.largeur * self.longueur / (2 * (self.nx - 1) * (self.nz - 1)) as f64;
        let mut aire_m2 = 0.;
        let mut volume_m3 = 0.;
        for z in 0..self.nz - 1 {
            for x in 0..self.nx - 1 {
                let i = z * self.nx + x;
                let h = |k: usize| niveau_m - self.cotes[k];
                for j in [i + 1, i + self.nx] {
                    let (part, moyenne) = fraction([h(i), h(j), h(i + self.nx + 1)]);
                    aire_m2 += part * aire;
                    volume_m3 += moyenne * aire;
                }
            }
        }
        Ok(Immersion { aire_m2, volume_m3 })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seuil_sec_et_fond_horizontal() {
        let t = Terrain::grille(2, 2, 80., 40., vec![-2.; 4]).unwrap();
        for niveau in [-5., -2.] {
            let v = t.immersion(niveau).unwrap();
            assert_eq!((v.aire_m2, v.volume_m3), (0., 0.));
        }
        let v = t.immersion(1.).unwrap();
        assert_eq!((v.aire_m2, v.volume_m3), (3200., 9600.));
        assert!(t.immersion(f64::NAN).is_err());
        assert!(t.immersion(201.).is_err());
    }

    #[test]
    fn rampe_lineaire_tronquee_invariante_au_raffinement() {
        for n in [2, 5, 51] {
            let ligne: Vec<_> = (0..n)
                .map(|i| -2. + 4. * i as f64 / (n - 1) as f64)
                .collect();
            let t = Terrain::grille(n, 2, 80., 40., ligne.repeat(2)).unwrap();
            for eta in [-1.7, 0., 0.4, 2.] {
                let v = t.immersion(eta).unwrap();
                let aire = (eta + 2.) * 20. * 40.;
                assert!((v.aire_m2 - aire).abs() < 1e-8);
                assert!((v.volume_m3 - aire * (eta + 2.) / 2.).abs() < 1e-8);
            }
        }
    }

    #[test]
    fn selle_suit_la_diagonale_du_rendu() {
        let t = Terrain::grille(2, 2, 100., 80., vec![1., -1., -1., 1.]).unwrap();
        let v = t.immersion(0.).unwrap();
        assert_eq!(v.aire_m2, 2000.);
        assert!((v.volume_m3 - 2000. / 3.).abs() < 1e-9);
    }
}
