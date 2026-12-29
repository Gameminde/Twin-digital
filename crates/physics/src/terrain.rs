//! [C] Terrain de référence, grille locale régulière. Convention LEM : +Z vers la côte.
//! Interpolation bilinéaire Q1 (produit des bases linéaires des deux axes).
//! Les cotes sont positives vers le haut, en m ZH, avant ouvrage et dragage.

use std::sync::Arc;

pub mod immersion;

#[derive(Clone, Debug)]
pub struct Terrain {
    nx: usize,
    nz: usize,
    largeur: f64,
    longueur: f64,
    cotes: Arc<[f64]>,
}

impl Terrain {
    pub fn grille(nx: usize, nz: usize, largeur: f64, longueur: f64, cotes: Vec<f64>) -> Result<Self, &'static str> {
        if !(2..=256).contains(&nx) || !(2..=256).contains(&nz) || cotes.len() != nx * nz {
            return Err("La grille complète doit compter 2 à 256 nœuds par axe.");
        }
        if !(40.0..=5000.0).contains(&largeur) || !(40.0..=5000.0).contains(&longueur) {
            return Err("Chaque côté du levé doit mesurer entre 40 et 5 000 m.");
        }
        if cotes.iter().any(|c| !(-200.0..=200.0).contains(c)) {
            return Err("Cote absente ou hors des limites de calcul (−200 à +200 m ZH).");
        }
        Ok(Self { nx, nz, largeur, longueur, cotes: cotes.into() })
    }

    pub fn cotes(&self) -> &[f64] {
        &self.cotes
    }

    /// Profondeur moyenne à la frontière amont (intégration par trapèzes).
    pub fn profondeur_large(&self, niveau: f64) -> Result<f64, &'static str> {
        let bord = &self.cotes[..self.nx];
        if bord.iter().any(|c| !(0.5..=200.0).contains(&(niveau - c))) {
            return Err("Bord −Z : profondeur requise de 0,5 à 200 m sur toute la frontière au large.");
        }
        let moyenne = bord.windows(2).map(|w| (w[0] + w[1]) * 0.5).sum::<f64>() / (self.nx - 1) as f64;
        Ok(niveau - moyenne)
    }

    pub fn cote(&self, x: f64, z: f64) -> Option<f64> {
        fn axe(v: f64, span: f64, n: usize) -> Option<(usize, f64)> {
            // Tolérance limitée aux arrondis du dernier nœud du domaine.
            let u = v / span + 0.5;
            if !(-1e-12..=1.0 + 1e-12).contains(&u) {
                return None;
            }
            let t = u.clamp(0.0, 1.0) * (n - 1) as f64;
            let i = (t as usize).min(n - 2);
            Some((i, t - i as f64))
        }
        let (ix, tx) = axe(x, self.largeur, self.nx)?;
        let (iz, tz) = axe(z, self.longueur, self.nz)?;
        let i = iz * self.nx + ix;
        let row = |j: usize| self.cotes[j] * (1.0 - tx) + self.cotes[j + 1] * tx;
        Some(row(i) * (1.0 - tz) + row(i + self.nx) * tz)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grille_non_carree_cotes_et_datum() {
        let t = Terrain::grille(3, 2, 200., 80., vec![-12., -8., -4., -4., 0., 4.]).unwrap();
        assert_eq!(t.cote(-100., -40.), Some(-12.));
        assert_eq!(t.cote(100., 40.), Some(4.));
        assert_eq!(t.cote(-50., 20.), Some(-4.));
        assert_eq!(t.cote(101., 0.), None);
        assert_eq!(t.profondeur_large(1.), Ok(9.));
        assert!(t.profondeur_large(-4.).is_err());
        assert!(Terrain::grille(2, 2, 100., 100., vec![f64::NAN; 4]).is_err());
    }
}
