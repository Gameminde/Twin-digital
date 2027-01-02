use super::*;
use crate::dispersion_p01::{CanalRepartiP01, Discretisation, LoiDispersion};

const GRILLE: Discretisation = Discretisation {
    profondeur_m: 10.,
    dx_m: 2.,
    dz_m: 2.,
    dt_s: 1. / 32.,
};
const RHO: f64 = 1025.;

// Quadrature du continuum extérieur, indépendante des séries du moteur.
struct Oscillateur {
    poids: f64,
    t: f64,
    u: f64,
    v: f64,
}

fn exterieur(nx: usize, m: usize, n: usize) -> Vec<Oscillateur> {
    let h = GRILLE.dx_m;
    let x = PI * m as f64 / (2. * nx as f64);
    let sx = (2.25 * x.sin() - (3. * x).sin() / 12.) / h;
    let freq = |z: f64| {
        let l = sx * sx + z * z;
        98.0665 * l * (15. + 100. * l) / (15. + 600. * l)
    };
    let a = freq(0.).sqrt();
    let bande = (freq(7. / (3. * GRILLE.dz_m)) - freq(0.)).sqrt();
    let c0 = 98.0665_f64.sqrt();
    let mut termes = vec![Oscillateur {
        poids: c0 * a / ((1. + (a / bande).powi(2)).sqrt() + a / bande),
        t: 0.,
        u: 0.,
        v: 0.,
    }];
    for j in 0..n {
        let angle = PI * (j as f64 + 0.5) / (2. * n as f64);
        let z = bande * angle.sin();
        let nu = (a * a + z * z).sqrt();
        termes.push(Oscillateur {
            poids: c0 * bande * (z * angle.cos() / nu).powi(2) / n as f64,
            t: nu * GRILLE.dt_s / 2.,
            u: 0.,
            v: 0.,
        });
    }
    termes
}

fn avance_exterieure(termes: &mut [Oscillateur], e: f64) -> (f64, f64) {
    let mut q = 0.;
    let mut stock = 0.;
    for o in termes {
        let u = (o.u - o.t * o.v + GRILLE.dt_s * e / 2.) / (1. + o.t * o.t);
        let v = o.v + o.t * u;
        o.u = 2. * u - o.u;
        o.v = 2. * v - o.v;
        q += o.poids * u;
        stock += 0.5 * o.poids * (o.u * o.u + o.v * o.v);
    }
    (q, stock)
}

fn cuve(nx: usize, nz: usize) -> CuveDispersiveP01 {
    CuveDispersiveP01::sans_debit_initial(GRILLE, nx, nz, &vec![0.; nx * nz], RHO).unwrap()
}

#[test]
fn serie_et_integrateur_contre_oscillateurs() {
    let g = cuve(128, 4).grille;
    for m in [0, 1, 7, 10, 13] {
        let guide = Guide::preparer(g, m).unwrap();
        let mut noyau = Noyau::creer(&guide, GRILLE.dt_s).unwrap();
        let mut reference = exterieur(128, m, 512);
        for i in 0..512 {
            noyau.preparer_indice(i).unwrap();
            let (q, _) = avance_exterieure(&mut reference, if i == 0 { 1. } else { 0. });
            assert!((q - noyau.poids[i]).abs() < 1e-10, "m={m} i={i}");
        }
    }
}

#[test]
fn depot_transversal_non_normalise_et_limite_uniforme() {
    let ancien = CanalRepartiP01::nouveau(cuve(4, 192), false).unwrap();
    let normal = CanalRayonnantP01::nouveau(cuve(4, 192), 0, false).unwrap();
    for (a, b) in ancien.poids_amont().iter().zip(normal.poids_amont()) {
        assert!((a - b).abs() < 1e-13);
    }
    let guide = CanalRayonnantP01::nouveau(cuve(128, 192), 7, false).unwrap();
    let somme = guide.poids_amont().iter().sum::<f64>();
    assert!((somme - 0.8810967299802701).abs() < 1e-12);
}

#[test]
fn travail_et_projection_en_temps() {
    let (nx, nz) = (8, 16);
    for m in [0, 1, 3] {
        let phi: Vec<_> = (0..nx)
            .map(|i| (m as f64 * PI * (i as f64 + 0.5) / nx as f64).cos())
            .collect();
        let norme = phi.iter().map(|x| x * x).sum::<f64>();
        let facteur = RHO * G * GRILLE.dx_m * norme;
        let mut canal = CanalRayonnantP01::nouveau(cuve(nx, nz), m, false).unwrap();
        let mut milieux = [exterieur(nx, m, 256), exterieur(nx, m, 256)];
        let mut apporte = 0.;
        let mut volume = 0.;
        for i in 0..256 {
            let commande = if i < 128 {
                0.02 * (i as f64 / 16.).sin()
            } else {
                0.
            };
            let pas = canal.avancer(commande).unwrap();
            assert!(pas.residu_energie_j.abs() < 1e-8);
            assert!(pas.residu_volume_m3.abs() < 1e-11);
            apporte += pas.amont.travail_commande_j;
            let stock = canal.stock_exterieur_j();
            for (j, bord) in [pas.amont, pas.aval].iter().enumerate() {
                let (q, s) = avance_exterieure(&mut milieux[j], bord.effort_m);
                let injection = if j == 0 { commande } else { 0. };
                assert!((bord.debit_sortant_m2_s + injection - q).abs() < 1e-10);
                assert!((stock[j] - s * facteur).abs() < 1e-7);
                assert_eq!(bord.energie_absorbee_j, 0.);
                let dv = if m == 0 {
                    GRILLE.dt_s * nx as f64 * GRILLE.dx_m * (q - injection)
                } else {
                    0.
                };
                assert!((bord.volume_sortant_m3 - dv).abs() < 1e-10);
                volume += dv;
            }
            assert!((pas.etat.anomalie_volume_m3 + volume).abs() < 1e-9);
            assert!((pas.etat.energie_j + stock[0] + stock[1] - apporte).abs() < 1e-7);
            for ligne in canal.cuve().eta_m().chunks_exact(nx) {
                let a = ligne.iter().zip(&phi).map(|(x, p)| x * p).sum::<f64>() / norme;
                for (x, p) in ligne.iter().zip(&phi) {
                    assert!((x - a * p).abs() < 1e-11);
                }
            }
        }
        assert!(apporte > 0. && canal.stock_exterieur_j()[1] > 0.);
    }
}

#[test]
fn refus_atomique_et_mur() {
    assert!(CanalRayonnantP01::nouveau(cuve(8, 16), 8, false).is_err());
    let pade =
        CuveDispersiveP01::selon_loi(LoiDispersion::Pade22, GRILLE, 8, 16, &[0.; 128], None, RHO)
            .unwrap();
    assert!(CanalRayonnantP01::nouveau(pade, 1, false).is_err());
    let creer = || CanalRayonnantP01::nouveau(cuve(8, 16), 1, true).unwrap();
    let (mut canal, mut temoin) = (creer(), creer());
    for j in 0..32 {
        if j == 9 {
            let stock = canal.stock_exterieur_j();
            for invalide in [f64::NAN, 1e6] {
                assert!(canal.avancer(invalide).is_err());
                assert_eq!(canal.cuve().bilan().temps_s, 9. * GRILLE.dt_s);
                assert_eq!(stock, canal.stock_exterieur_j());
            }
        }
        let p = canal.avancer(0.012).unwrap();
        temoin.avancer(0.012).unwrap();
        assert_eq!(p.aval.debit_sortant_m2_s, 0.);
        assert_eq!(p.aval.energie_sortante_j, 0.);
        assert_eq!(canal.cuve().eta_m(), temoin.cuve().eta_m());
        assert_eq!(canal.stock_exterieur_j(), temoin.stock_exterieur_j());
        assert_eq!(canal.stock_exterieur_j()[1], 0.);
    }
}
