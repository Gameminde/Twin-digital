//! Cuve rectangulaire fermée, homogène. L'inconnue du système implicite
//! est un potentiel au centre, pas deux débits résolus indépendamment.

use super::{CORRECTION, Discretisation, ErreurDomaine, G, LoiDispersion, MODELE, positif};

mod canal;
pub use canal::{
    AccordP01, BordP01, CanalModalP01, CanalP01, CanalRayonnantP01, CanalRepartiP01,
    CommandeRepartieP01, EchangeBordP01, PasCanalP01,
};

#[derive(Clone, Copy)]
struct Grille {
    nx: usize,
    nz: usize,
    pas: Discretisation,
    loi: LoiDispersion,
}

// Pour chaque cellule, flux sur sa face droite et sa face supérieure.
// Les faces au bord positif sont nulles et les deux autres murs implicites.
type Faces = Vec<[f64; 2]>;

impl Grille {
    fn gradient(self, eta: &[f64], q: &mut [[f64; 2]]) {
        for (i, face) in q.iter_mut().enumerate() {
            for (axe, j, n, s, h) in [
                (0, i % self.nx, self.nx, 1, self.pas.dx_m),
                (1, i / self.nx, self.nz, self.nx, self.pas.dz_m),
            ] {
                if j + 1 == n {
                    face[axe] = 0.;
                    continue;
                }
                let centre = eta[i + s] - eta[i];
                // Prolongement pair de la surface : différence nulle au mur.
                let avant = if j + 2 < n {
                    eta[i + 2 * s] - eta[i + s]
                } else {
                    0.
                };
                let arriere = if j > 0 { eta[i] - eta[i - s] } else { 0. };
                face[axe] = (centre + CORRECTION * (2. * centre - avant - arriere)) / h;
            }
        }
    }

    // G = R D ; sur les faces intérieures R est symétrique. Gᵀ = Dᵀ R.
    fn transpose(self, q: &[[f64; 2]], sortie: &mut [f64]) {
        sortie.fill(0.);
        for (i, face) in q.iter().enumerate() {
            for (axe, j, n, s, h) in [
                (0, i % self.nx, self.nx, 1, self.pas.dx_m),
                (1, i / self.nx, self.nz, self.nx, self.pas.dz_m),
            ] {
                if j + 1 == n {
                    continue;
                }
                let avant = if j + 2 < n { q[i + s][axe] } else { 0. };
                let arriere = if j > 0 { q[i - s][axe] } else { 0. };
                let flux = (face[axe] + CORRECTION * (2. * face[axe] - avant - arriere)) / h;
                sortie[i] -= flux;
                sortie[i + s] += flux;
            }
        }
    }

    fn laplacien_positif(self, x: &[f64], sortie: &mut [f64], tmp: &mut Faces) {
        self.gradient(x, tmp);
        self.transpose(tmp, sortie);
    }

    // L=GᵀG. A=D(d² L)+r L N(d² L). Horner, sans matrice ou tampon supplémentaire.
    fn appliquer(self, x: &[f64], sortie: &mut [f64], lx: &mut [f64], tmp: &mut Faces) {
        let d = self.pas.profondeur_m;
        let r = (0.5 * self.pas.dt_s).powi(2) * G * d;
        let c = self.loi.coefficients();
        let a1 = c.d1 * d * d + r;
        let a2 = r * c.n1 * d * d;
        self.laplacien_positif(x, lx, tmp);
        if self.loi == LoiDispersion::Pade22 {
            let a2 = a2 + c.d2 * d.powi(4);
            let a3 = r * c.n2 * d.powi(4);
            for i in 0..x.len() {
                sortie[i] = a2 * x[i] + a3 * lx[i];
            }
            self.laplacien_positif(sortie, lx, tmp);
            for i in 0..x.len() {
                lx[i] += a1 * x[i];
            }
            self.laplacien_positif(lx, sortie, tmp);
            for i in 0..x.len() {
                sortie[i] += x[i];
            }
            return;
        }
        self.laplacien_positif(lx, sortie, tmp);
        for i in 0..x.len() {
            sortie[i] = x[i] + a1 * lx[i] + a2 * sortie[i];
        }
    }
}

fn produit(x: &[f64], y: &[f64]) -> f64 {
    x.iter().zip(y).map(|(a, b)| a * b).sum()
}

fn erreur(nom: &'static str, x: f64, raison: &'static str) -> ErreurDomaine {
    ErreurDomaine::new(MODELE, nom, x, (-f64::MAX, f64::MAX), raison)
}

struct Travail {
    gradient: Faces,
    second: Vec<f64>,
    potentiel: Vec<f64>,
    lap: Vec<f64>,
    residu: Vec<f64>,
    direction: Vec<f64>,
    image: Vec<f64>,
}

impl Travail {
    fn nouveau(n: usize) -> Self {
        Self {
            gradient: vec![[0.; 2]; n],
            second: vec![0.; n],
            potentiel: vec![0.; n],
            lap: vec![0.; n],
            residu: vec![0.; n],
            direction: vec![0.; n],
            image: vec![0.; n],
        }
    }

    fn resoudre(&mut self, g: Grille) -> Result<(usize, f64), ErreurDomaine> {
        const TOL: f64 = 1e-11;
        const MAX: usize = 1024;
        self.potentiel.fill(0.);
        let norme2 = produit(&self.second, &self.second);
        if norme2 == 0. && self.second.iter().all(|&x| x == 0.) {
            return Ok((0, 0.));
        }
        positif("norme2_second_membre", norme2)?;
        self.residu.copy_from_slice(&self.second);
        self.direction.copy_from_slice(&self.second);
        let mut rr = norme2;
        for it in 1..=MAX {
            g.appliquer(
                &self.direction,
                &mut self.image,
                &mut self.lap,
                &mut self.gradient,
            );
            let denom = produit(&self.direction, &self.image);
            positif("courbure_cg", denom)?;
            let alpha = rr / denom;
            for i in 0..self.second.len() {
                self.potentiel[i] += alpha * self.direction[i];
                self.residu[i] -= alpha * self.image[i];
            }
            let nouveau = produit(&self.residu, &self.residu);
            if !nouveau.is_finite() {
                return Err(erreur(
                    "residu_cg",
                    nouveau,
                    "résidu non fini ; état conservé",
                ));
            }
            if nouveau <= TOL * TOL * norme2 || it == MAX {
                // Recalcul indépendant de la récurrence avant acceptation.
                g.appliquer(
                    &self.potentiel,
                    &mut self.image,
                    &mut self.lap,
                    &mut self.gradient,
                );
                for i in 0..self.second.len() {
                    self.residu[i] = self.second[i] - self.image[i];
                }
                rr = produit(&self.residu, &self.residu);
                let relatif = (rr / norme2).sqrt();
                if relatif <= TOL {
                    return Ok((it, relatif));
                }
                if it == MAX || !relatif.is_finite() {
                    return Err(ErreurDomaine::new(
                        MODELE,
                        "residu_relatif",
                        relatif,
                        (0., TOL),
                        "système implicite non résolu ; état conservé",
                    ));
                }
                self.direction.copy_from_slice(&self.residu);
            } else {
                let beta = nouveau / rr;
                for i in 0..self.second.len() {
                    self.direction[i] = self.residu[i] + beta * self.direction[i];
                }
                rr = nouveau;
            }
        }
        unreachable!("résidu vérifié à la dernière itération")
    }
}

/// Bilan propre au modèle linéaire, sans déduction de pertes inconnues.
#[derive(Debug, Clone, Copy)]
pub struct BilanCuve {
    pub temps_s: f64,
    /// Intégrale signée de l'élévation, hors volume au repos.
    pub anomalie_volume_m3: f64,
    pub energie_j: f64,
    pub iterations: usize,
    pub residu_relatif: f64,
}

/// Surface au centre, débits aux faces (m²/s). Indice i = z * nx + x.
/// Destinée aux perturbations faibles, pas au mouillage ni au déferlement.
pub struct CuveDispersiveP01 {
    grille: Grille,
    eta: Vec<f64>,
    debit: Faces,
    eta_suivante: Vec<f64>,
    debit_suivant: Faces,
    travail: Travail,
    bilan: BilanCuve,
    masse_volumique_kg_m3: f64,
}

impl CuveDispersiveP01 {
    /// Départ sans débit. Les centres sont à (i+1/2)Δ depuis les murs.
    /// Le profil initial doit rester dans la bande physique du modèle.
    pub fn sans_debit_initial(
        pas: Discretisation,
        nx: usize,
        nz: usize,
        eta_initiale_m: &[f64],
        masse_volumique_kg_m3: f64,
    ) -> Result<Self, ErreurDomaine> {
        Self::initialiser(
            LoiDispersion::Ms92,
            pas,
            nx,
            nz,
            eta_initiale_m,
            None,
            masse_volumique_kg_m3,
        )
    }

    /// Départ à t = 0 avec surface et débits synchrones, dans la bande linéaire.
    /// Un couple [P, Q] par cellule, aux faces +X et +Z comme dans
    /// [Self::debits_m2_s]. Les normales aux murs doivent être exactement nulles.
    pub fn avec_debits_initiaux(
        pas: Discretisation,
        nx: usize,
        nz: usize,
        eta_initiale_m: &[f64],
        debits_initiaux_m2_s: &[[f64; 2]],
        masse_volumique_kg_m3: f64,
    ) -> Result<Self, ErreurDomaine> {
        Self::initialiser(
            LoiDispersion::Ms92,
            pas,
            nx,
            nz,
            eta_initiale_m,
            Some(debits_initiaux_m2_s),
            masse_volumique_kg_m3,
        )
    }

    /// Ordre explicite. Même convention que [Self::avec_debits_initiaux] ;
    /// sans faces fournies, l'intégralité du débit est nulle au départ.
    pub fn selon_loi(
        loi: LoiDispersion,
        pas: Discretisation,
        nx: usize,
        nz: usize,
        eta_initiale_m: &[f64],
        faces: Option<&[[f64; 2]]>,
        masse_volumique_kg_m3: f64,
    ) -> Result<Self, ErreurDomaine> {
        Self::initialiser(
            loi,
            pas,
            nx,
            nz,
            eta_initiale_m,
            faces,
            masse_volumique_kg_m3,
        )
        .map_err(|e| loi.attribuer(e))
    }

    fn initialiser(
        loi: LoiDispersion,
        pas: Discretisation,
        nx: usize,
        nz: usize,
        eta_initiale_m: &[f64],
        faces: Option<&[[f64; 2]]>,
        masse_volumique_kg_m3: f64,
    ) -> Result<Self, ErreurDomaine> {
        pas.verifier()?;
        positif("masse_volumique_kg_m3", masse_volumique_kg_m3)?;
        let n = eta_initiale_m.len();
        if nx < 4 || nz < 4 || nx.checked_mul(nz) != Some(n) {
            return Err(erreur(
                "taille",
                n as f64,
                "prévoir nx × nz cotes et au moins quatre cellules par axe",
            ));
        }
        let debit = if let Some(q) = faces {
            if q.len() != n {
                return Err(erreur(
                    "taille_debits",
                    q.len() as f64,
                    "prévoir nx × nz couples de débits",
                ));
            }
            for (i, &[p, r]) in q.iter().enumerate() {
                for (nom, valeur, mur) in [
                    ("debit_x_m2_s", p, i % nx == nx - 1),
                    ("debit_z_m2_s", r, i / nx == nz - 1),
                ] {
                    if !valeur.is_finite() {
                        return Err(erreur(nom, valeur, "débit de face non fini"));
                    }
                    if mur && valeur != 0. {
                        return Err(ErreurDomaine::new(
                            MODELE,
                            nom,
                            valeur,
                            (0., 0.),
                            "débit normal non nul sur un mur fermé",
                        ));
                    }
                }
            }
            q.to_vec()
        } else {
            vec![[0.; 2]; n]
        };
        let g = Grille { nx, nz, pas, loi };
        let mut travail = Travail::nouveau(n);
        let bilan = g.mesurer(eta_initiale_m, &debit, &mut travail, masse_volumique_kg_m3)?;
        Ok(Self {
            grille: g,
            eta: eta_initiale_m.to_vec(),
            debit,
            eta_suivante: vec![0.; n],
            debit_suivant: vec![[0.; 2]; n],
            travail,
            bilan,
            masse_volumique_kg_m3,
        })
    }

    pub fn eta_m(&self) -> &[f64] {
        &self.eta
    }

    /// Faces vers +X et +Z ; les faces des murs −X et −Z sont implicitement nulles.
    pub fn debits_m2_s(&self) -> &[[f64; 2]] {
        &self.debit
    }

    pub fn bilan(&self) -> BilanCuve {
        self.bilan
    }

    pub fn loi(&self) -> LoiDispersion {
        self.grille.loi
    }

    /// Un point milieu implicite. Aucune mise à jour partielle en cas de refus.
    pub fn avancer_un_pas(&mut self) -> Result<BilanCuve, ErreurDomaine> {
        self.pas_implicite(None)
            .map(|(bilan, _)| bilan)
            .map_err(|e| self.grille.loi.attribuer(e))
    }

    fn pas_implicite(
        &mut self,
        entree: Option<canal::Entree<'_>>,
    ) -> Result<(BilanCuve, Option<PasCanalP01>), ErreurDomaine> {
        let g = self.grille;
        let w = &mut self.travail;
        let d = g.pas.profondeur_m;
        let dt = g.pas.dt_s;
        let t = self.bilan.temps_s + dt;
        if !t.is_finite() || t <= self.bilan.temps_s {
            return Err(erreur("temps_s", t, "pas non représentable à cet instant"));
        }
        // η libre au demi-pas ; b=N(d² L)(η + Δt/2 Gᵀq).
        let c = g.loi.coefficients();
        g.transpose(&self.debit, &mut w.second);
        for (s, &eta) in w.second.iter_mut().zip(&self.eta) {
            *s = eta + 0.5 * dt * *s;
        }
        let flux = if let Some(e) = &entree {
            e.demi_pas(g, &mut w.second)?
        } else {
            [0.; 2]
        };
        g.laplacien_positif(&w.second, &mut w.lap, &mut w.gradient);
        for (s, &l) in w.second.iter_mut().zip(&w.lap) {
            *s += c.n1 * d * d * l;
        }
        if c.n2 != 0. {
            g.laplacien_positif(&w.lap, &mut w.image, &mut w.gradient);
            for (s, &l2) in w.second.iter_mut().zip(&w.image) {
                *s += c.n2 * d.powi(4) * l2;
            }
        }
        let (iterations, residu) = w.resoudre(g)?;
        g.gradient(&w.potentiel, &mut w.gradient);
        for (i, face) in self.debit_suivant.iter_mut().enumerate() {
            for (axe, v) in face.iter_mut().enumerate() {
                let variation = dt * G * d * w.gradient[i][axe];
                *v = self.debit[i][axe] - variation;
                w.gradient[i][axe] = self.debit[i][axe] - 0.5 * variation;
            }
        }
        g.transpose(&w.gradient, &mut self.eta_suivante);
        for (s, &eta) in self.eta_suivante.iter_mut().zip(&self.eta) {
            *s = eta + dt * *s;
        }
        if let Some(e) = &entree {
            e.appliquer(g, flux, &mut self.eta_suivante);
        }
        let mut bilan = g.mesurer(
            &self.eta_suivante,
            &self.debit_suivant,
            w,
            self.masse_volumique_kg_m3,
        )?;
        bilan.temps_s = t;
        bilan.iterations = iterations;
        bilan.residu_relatif = residu;
        // Le bilan d'échange doit être valide avant de publier le nouvel état.
        let canal = if let Some(e) = entree {
            Some(e.mesurer_echanges(self, flux, bilan)?)
        } else {
            None
        };
        std::mem::swap(&mut self.eta, &mut self.eta_suivante);
        std::mem::swap(&mut self.debit, &mut self.debit_suivant);
        self.bilan = bilan;
        Ok((bilan, canal))
    }
}

impl Grille {
    fn mesurer(
        self,
        eta: &[f64],
        q: &Faces,
        w: &mut Travail,
        rho: f64,
    ) -> Result<BilanCuve, ErreurDomaine> {
        let d = self.pas.profondeur_m;
        let aire = self.pas.dx_m * self.pas.dz_m;
        positif("aire_m2", aire)?;
        let c = self.loi.coefficients();
        self.gradient(eta, &mut w.gradient);
        self.transpose(q, &mut w.lap);
        let mut somme = 0.;
        let mut energie = 0.;
        let carre = |[x, z]: [f64; 2]| x * x + z * z;
        for (i, &e) in eta.iter().enumerate() {
            if !e.is_finite() || e <= -d {
                return Err(erreur(
                    "eta_m",
                    e,
                    "surface non finie ou assèchement hors du modèle linéaire",
                ));
            }
            somme += e;
            energie += carre(q[i]) / d
                + c.d1 * d * w.lap[i].powi(2)
                + G * (e * e + c.n1 * d * d * carre(w.gradient[i]));
        }
        if self.loi == LoiDispersion::Pade22 {
            // <η,L²η> = ||Lη||² ; <q,(GGᵀ)²q> = ||GGᵀq||².
            self.transpose(&w.gradient, &mut w.second);
            self.gradient(&w.lap, &mut w.gradient);
            for (&l, &ggt) in w.second.iter().zip(&w.gradient) {
                energie += G * c.n2 * d.powi(4) * l * l + c.d2 * d.powi(3) * carre(ggt);
            }
        }
        let energie_j = 0.5 * rho * aire * energie;
        let volume = somme * aire;
        if !energie_j.is_finite() || !volume.is_finite() {
            return Err(erreur(
                "bilan",
                energie_j,
                "volume ou énergie non représentable",
            ));
        }
        Ok(BilanCuve {
            temps_s: 0.,
            anomalie_volume_m3: volume,
            energie_j,
            iterations: 0,
            residu_relatif: 0.,
        })
    }
}

#[cfg(test)]
mod controles {
    use super::*;

    const PAS: Discretisation = Discretisation {
        profondeur_m: 10.,
        dx_m: 2.,
        dz_m: 1.5,
        dt_s: 1. / 32.,
    };

    #[test]
    fn depart_en_mouvement_refuse_les_normales_pas_les_tangentes() {
        let creer = |q: &[[f64; 2]]| {
            CuveDispersiveP01::avec_debits_initiaux(PAS, 7, 5, &[0.; 35], q, 1025.)
        };
        let mut q = [[0.; 2]; 35];
        q[6][1] = 0.02;
        q[28][0] = -0.03;
        let cuve = creer(&q).unwrap();
        assert_eq!(cuve.debits_m2_s(), &q);
        assert!(cuve.bilan().energie_j > 0.);
        assert!(creer(&q[..34]).is_err());
        for (i, axe, valeur) in [
            (6, 0, 1e-15),
            (28, 1, -1e-15),
            (10, 1, f64::INFINITY),
            (0, 0, f64::NAN),
        ] {
            let mut autre = q;
            autre[i][axe] = valeur;
            assert!(creer(&autre).is_err());
        }
    }

    #[test]
    fn adjoint_aux_bords_et_pente_affine_interieure() {
        let (nx, nz) = (7, 5);
        let g = Grille {
            nx,
            nz,
            pas: PAS,
            loi: LoiDispersion::Ms92,
        };
        let pente: Vec<_> = (0..nx * nz)
            .map(|i| 3. * (i % nx) as f64 - 2.25 * (i / nx) as f64)
            .collect();
        let mut grad = vec![[0.; 2]; nx * nz];
        g.gradient(&pente, &mut grad);
        assert_eq!(grad[2 * nx + 3], [1.5, -1.5]);

        // Champ non modal et impulsion sur chaque face : contrôle aussi les coins.
        let eta: Vec<_> = (0..nx * nz)
            .map(|i| ((17 * i + i * i) % 23) as f64 - 11.)
            .collect();
        g.gradient(&eta, &mut grad);
        let mut q = vec![[0.; 2]; nx * nz];
        let mut transpose = vec![0.; nx * nz];
        for (i, face) in grad.iter().enumerate() {
            for (axe, &attendu) in face.iter().enumerate() {
                q[i][axe] = 1.;
                g.transpose(&q, &mut transpose);
                q[i][axe] = 0.;
                assert!((produit(&eta, &transpose) - attendu).abs() < 1e-14);
                assert!(transpose.iter().sum::<f64>().abs() < 1e-15);
            }
        }
    }
}
