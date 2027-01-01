//! Propagation à fréquence fixée. Les deux ordres partagent les mêmes
//! opérateurs de face, la même convention de phase et le même pas temporel.
use super::{
    B, C, Discretisation, ErreurDomaine, G, MODELE, calculer_propagation, k_modele, positif,
    symbole_face,
};

/// Approximations de tanh(kd)/(kd), en y = (kd)². Fond constant uniquement.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LoiDispersion {
    Ms92,
    Pade22,
}

#[derive(Clone, Copy)]
pub(super) struct Coefficients {
    pub n1: f64,
    pub n2: f64,
    pub d1: f64,
    pub d2: f64,
}

impl LoiDispersion {
    pub(super) fn attribuer(self, mut erreur: ErreurDomaine) -> ErreurDomaine {
        if erreur.modele == MODELE {
            erreur.modele = self.identifiant();
        }
        erreur
    }

    pub fn identifiant(self) -> &'static str {
        match self {
            Self::Ms92 => MODELE,
            Self::Pade22 => "lem.p01.pade22.lineaire.faces4.milieu.v1",
        }
    }

    pub(super) fn coefficients(self) -> Coefficients {
        match self {
            Self::Ms92 => Coefficients {
                n1: B,
                n2: 0.,
                d1: C,
                d2: 0.,
            },
            // TU Delft, Boussinesq modelling with higher-order dispersion, (3.12).
            Self::Pade22 => Coefficients {
                n1: 1. / 9.,
                n2: 1. / 945.,
                d1: 4. / 9.,
                d2: 1. / 63.,
            },
        }
    }

    pub(super) fn nombre_onde(self, omega: f64, d: f64) -> Result<f64, ErreurDomaine> {
        if self == Self::Ms92 {
            return k_modele(omega, d);
        }
        // 1/15 <= N/D <= 1 et k² N/D strictement croissant sur k >= 0.
        let c = self.coefficients();
        let k0 = omega / (G * d).sqrt();
        let (mut lo, mut hi) = (k0, 15_f64.sqrt() * k0);
        positif("borne_k_rad_m", hi)?;
        for _ in 0..60 {
            let k = lo + (hi - lo) / 2.;
            let y = (k * d).powi(2);
            let rapport = (1. + y * (c.n1 + c.n2 * y)) / (1. + y * (c.d1 + c.d2 * y));
            positif("rapport_pade", rapport)?;
            if k * rapport.sqrt() < k0 {
                lo = k;
            } else {
                hi = k;
            }
        }
        Ok(hi)
    }

    // Dérivée analytique de la pulsation par rapport à chaque composante de k.
    pub(super) fn groupe(
        self,
        grille: Discretisation,
        direction: [f64; 2],
        k: f64,
        espace: bool,
        temps: bool,
    ) -> [f64; 2] {
        let d = grille.profondeur_m;
        let axe = |u: f64, h: f64| {
            if !espace {
                return (k * u, 1.);
            }
            let a = 0.5 * k * u * h;
            (
                symbole_face(k * u, h),
                a.cos() * (1. + 0.5 * a.sin().powi(2)),
            )
        };
        let (x, dx) = axe(direction[0], grille.dx_m);
        let (z, dz) = axe(direction[1], grille.dz_m);
        let norme = x.hypot(z);
        let y = (norme * d).powi(2);
        let c = self.coefficients();
        let n = 1. + y * (c.n1 + c.n2 * y);
        let den = 1. + y * (c.d1 + c.d2 * y);
        let phase = (G * d * n / den).sqrt();
        let pente = (c.n1 + 2. * c.n2 * y) / n - (c.d1 + 2. * c.d2 * y) / den;
        let mut cg = phase * (1. + y * pente);
        if temps {
            cg /= 1. + (0.5 * grille.dt_s * phase * norme).powi(2);
        }
        [cg * (x / norme) * dx, cg * (z / norme) * dz]
    }

    /// Direction de propagation depuis +Z vers +X, et distance au plan de contrôle.
    pub fn propagation(
        self,
        grille: Discretisation,
        periode_s: f64,
        direction_deg: f64,
        trajet_m: f64,
    ) -> Result<PropagationP01, ErreurDomaine> {
        calculer_propagation(self, grille, periode_s, direction_deg, trajet_m)
            .map_err(|e| self.attribuer(e))
    }
}

#[derive(Debug, Clone, Copy)]
pub struct OndeP01 {
    pub k_rad_m: f64,
    pub phase_m_s: f64,
    pub groupe_xz_m_s: [f64; 2],
    pub groupe_axial_m_s: f64,
    /// Temps du centre d'une enveloppe étroite jusqu'au plan normal à k.
    pub temps_groupe_s: f64,
    /// Écart sur ce plan, positif vers les angles croissants.
    pub derive_transverse_m: f64,
}

impl OndeP01 {
    pub(super) fn nouvelle(
        k: f64,
        omega: f64,
        [x, z]: [f64; 2],
        groupe: [f64; 2],
        trajet: f64,
    ) -> Result<Self, ErreurDomaine> {
        let [gx, gz] = groupe;
        let axial = gx * x + gz * z;
        let t = trajet / axial;
        let derive = t * (gx * z - gz * x);
        positif("phase_m_s", omega / k)?;
        positif("groupe_axial_m_s", axial)?;
        positif("temps_groupe_s", t)?;
        if !derive.is_finite() {
            return Err(ErreurDomaine::new(
                MODELE,
                "derive_transverse_m",
                derive,
                (-f64::MAX, f64::MAX),
                "dérive non représentable",
            ));
        }
        Ok(Self {
            k_rad_m: k,
            phase_m_s: omega / k,
            groupe_xz_m_s: groupe,
            groupe_axial_m_s: axial,
            temps_groupe_s: t,
            derive_transverse_m: derive,
        })
    }
}

/// Même période, même direction de k ; chaque étage résout son propre nombre d'onde.
#[derive(Debug, Clone, Copy)]
pub struct PropagationP01 {
    pub airy: OndeP01,
    pub continu: OndeP01,
    pub espace: OndeP01,
    pub complet: OndeP01,
}
