//! Référence MS92 du demi-guide, un seul indice en X, convolution sans troncature.
//! Dérivation et domaine : docs/IMPEDANCE_MODALE_P01.md.
use super::{
    BordP01, CuveDispersiveP01, Entree, ErreurDomaine, Fermeture, G, Grille, PI, PasCanalP01,
    Projection, erreur, symbole_face, trace_guide,
};
use crate::dispersion_p01::{LoiDispersion, positif};

#[cfg(test)]
mod tests;

struct Guide {
    y0: f64,
    c0: f64,
    coupure: f64,
    bande: f64,
}

impl Guide {
    fn preparer(g: Grille, m: usize) -> Result<Self, ErreurDomaine> {
        if g.loi != LoiDispersion::Ms92 {
            return Err(g
                .loi
                .attribuer(erreur("loi", 0., "rayonnement limité à MS92")));
        }
        if m >= g.nx {
            return Err(erreur(
                "mode_transversal",
                m as f64,
                "indice hors base cosinus",
            ));
        }
        let h = g.pas.dx_m;
        let d = g.pas.profondeur_m;
        let sx = symbole_face(PI * m as f64 / g.nx as f64 / h, h);
        let y0 = (d * sx).powi(2);
        let c0 = (G * d).sqrt();
        let coupure = c0 * sx * ((1. + y0 / 15.) / (1. + 0.4 * y0)).sqrt();
        if m > 0 {
            positif("coupure_rad_s", coupure)?;
        }
        let limite = (7. / 3.) / g.pas.dz_m;
        let bande = limite * rapport(c0, y0, y0 + (d * limite).powi(2));
        positif("bande_rad_s", bande)?;
        Ok(Self {
            y0,
            c0,
            coupure,
            bande,
        })
    }

    fn projection(&self, g: Grille, m: usize) -> Result<Projection, ErreurDomaine> {
        let h = g.pas.dz_m;
        let mut filtre = Vec::with_capacity(g.nz);
        for j in 0..g.nz {
            let angle = PI * j as f64 / g.nz as f64;
            let sz = symbole_face(angle / h, h);
            let y = self.y0 + (sz * g.pas.profondeur_m).powi(2);
            let u = rapport(self.c0, self.y0, y);
            let (sin, cos) = (angle / 2.).sin_cos();
            let pente = self.c0.powi(2) * (1. + (2. + 0.4 * y) * y / 15.) / (1. + 0.4 * y).powi(2);
            let derivee = pente * cos * (1. + 0.5 * sin * sin) / u;
            let densite = (1. - (sz * u / self.bande).powi(2)).sqrt();
            let p = (derivee * densite / (self.c0 * (1. + y / 15.))).sqrt() / cos;
            positif("filtre_modal", p)?;
            filtre.push(p);
        }
        trace_guide(g, Some(&filtre), m)
    }
}

// β/Sz par différence factorisée, y compris à kz=0.
fn rapport(c0: f64, y0: f64, y: f64) -> f64 {
    c0 * ((1. + (y + y0 + 0.4 * y * y0) / 15.) / ((1. + 0.4 * y) * (1. + 0.4 * y0))).sqrt()
}

// Coefficients de √[b²(1−ζ)²+f²(1+ζ)²]. Ne pas fusionner les deux
// racines : la récurrence du produit dérive pour la coupure nulle.
struct Racine {
    c: f64,
    serie: Vec<f64>,
}

impl Racine {
    fn creer(b: f64, f: f64) -> Self {
        let norme = b.hypot(f);
        Self {
            c: (b / norme).powi(2) - (f / norme).powi(2),
            serie: vec![norme],
        }
    }

    fn suivant(&self) -> f64 {
        let i = self.serie.len();
        if i == 1 {
            return -self.c * self.serie[0];
        }
        let n = i as f64;
        ((2. * n - 3.) * self.c * self.serie[i - 1] - (n - 3.) * self.serie[i - 2]) / n
    }
}

struct Noyau {
    bas: Racine,
    haut: Racine,
    facteur: f64,
    poids: Vec<f64>,
}

impl Noyau {
    fn creer(guide: &Guide, dt: f64) -> Result<Self, ErreurDomaine> {
        let b = 2. / dt;
        let bas = Racine::creer(b, guide.coupure);
        let haut = Racine::creer(b, guide.coupure.hypot(guide.bande));
        let facteur = guide.c0 / (guide.bande * b);
        let direct = guide.c0 * (bas.serie[0] / b) * (guide.bande / (haut.serie[0] + bas.serie[0]));
        positif("coefficient_direct", direct)?;
        positif("facteur_memoire", facteur)?;
        Ok(Self {
            bas,
            haut,
            facteur,
            poids: vec![direct],
        })
    }

    // Produit des deux séries, puis division par 1−ζ². Les coefficients
    // ne dépendent pas du signal. Un pas refusé peut réutiliser le dernier.
    fn preparer_indice(&mut self, i: usize) -> Result<(), ErreurDomaine> {
        if i < self.poids.len() {
            return Ok(());
        }
        let a = self.bas.suivant();
        let b = self.haut.suivant();
        let u = &self.bas.serie;
        let v = &self.haut.serie;
        let somme = u[0] * (b - a)
            + a * (v[0] - u[0])
            + (1..i).map(|j| u[j] * (v[i - j] - u[i - j])).sum::<f64>();
        let poids = self.facteur * somme + if i >= 2 { self.poids[i - 2] } else { 0. };
        if !poids.is_finite() {
            return Err(erreur(
                "coefficient_memoire",
                poids,
                "convolution non représentable",
            ));
        }
        self.bas.serie.push(a);
        self.haut.serie.push(b);
        self.poids.push(poids);
        Ok(())
    }
}

/// Un mode transversal (zéro inclus), amont rayonnant, aval rayonnant ou mur.
/// Seul le mode choisi échange du travail. Les autres voient une cuve fermée.
/// Référence de laboratoire : coût cumulé quadratique en nombre de pas.
pub struct CanalRayonnantP01 {
    cuve: CuveDispersiveP01,
    projection: Projection,
    noyau: Noyau,
    efforts: Vec<[f64; 2]>,
    stock_j: [f64; 2],
    mur_aval: bool,
}

impl CanalRayonnantP01 {
    /// Extérieur initialement au repos, aucun passé de commande présumé.
    pub fn nouveau(
        cuve: CuveDispersiveP01,
        m: usize,
        mur_aval: bool,
    ) -> Result<Self, ErreurDomaine> {
        let g = cuve.grille;
        let guide = Guide::preparer(g, m)?;
        Ok(Self {
            cuve,
            projection: guide.projection(g, m)?,
            noyau: Noyau::creer(&guide, g.pas.dt_s)?,
            efforts: Vec::new(),
            stock_j: [0.; 2],
            mur_aval,
        })
    }

    pub fn cuve(&self) -> &CuveDispersiveP01 {
        &self.cuve
    }

    /// Travail cumulé reçu par les deux extérieurs, pas une dissipation locale.
    pub fn stock_exterieur_j(&self) -> [f64; 2] {
        self.stock_j
    }

    pub fn poids_amont(&self) -> &[f64] {
        &self.projection.poids
    }

    /// Commande amont f au milieu du pas ; débit sortant q = Y*e − f.
    pub fn avancer(&mut self, injection_m2_s: f64) -> Result<PasCanalP01, ErreurDomaine> {
        self.noyau.preparer_indice(self.efforts.len())?;
        let mut passe = [0.; 2];
        for (e, &p) in self.efforts.iter().rev().zip(&self.noyau.poids[1..]) {
            passe[0] += p * e[0];
            passe[1] += p * e[1];
        }
        let charge = |i: usize, injection| Fermeture::Convolution {
            direct: self.noyau.poids[0],
            passe: passe[i],
            injection,
            stock_j: self.stock_j[i],
        };
        let aval = if self.mur_aval {
            Fermeture::Ponctuelle(BordP01::Mur)
        } else {
            charge(1, 0.)
        };
        let entree = Entree {
            memoire: [0.; 2],
            trace: &self.projection,
            bords: [charge(0, injection_m2_s), aval],
            source: None,
        };
        let (_, bilan) = self.cuve.pas_implicite(Some(entree))?;
        let pas = bilan.expect("un pas avec échanges publie le bilan associé");
        self.efforts.push([pas.amont.effort_m, pas.aval.effort_m]);
        self.stock_j[0] += pas.amont.variation_stock_j;
        self.stock_j[1] += pas.aval.variation_stock_j;
        Ok(pas)
    }
}
