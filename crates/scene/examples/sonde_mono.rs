// Le test décisif : amplitude temporelle mesurée AVEC la formule stationnaire.
// a·cos(Ψ−ωt) + a·cos(−Ψ+δ+ωt) = 2a·cos((δ)/2)·cos(Ψ − ωt + δ/2)
// => amplitude temporelle en x = |2a·cos(Ψ - δ/2)|  (indépendante de t)
use lem_scene::bassin::{Bassin, Parois};
use lem_scene::houle::{ChampHoule, Composante};
use std::f64::consts::TAU;

fn main() {
    let b = Bassin::default();
    let d = b.profondeur_modele();
    let (_, tp_m) = b.houle_modele(9.60, 14.20);
    let k = lem_physics::houle::resoudre_k(tp_m, d).unwrap();
    let omega = TAU / tp_m;
    let a = 0.01;
    let long = b.longueur_m * b.lambda();
    let delta = 2.0 * k * long;

    println!("k={k:.4}  Δ=2kL={delta:.4} rad  (mod 2π = {:.4})", delta % TAU);

    for parois in [Parois::Absorbantes, Parois::Reflechissantes] {
        let r = if parois == Parois::Reflechissantes { 1.0 } else { 0.0 };
        let c = ChampHoule {
            composantes: vec![Composante { amplitude: a, k, omega, theta: 0.0, phase: 0.0, cx: 1.0, cy: 0.0 }],
            longueur: long, largeur: b.largeur_m * b.lambda(), profondeur: d, parois,
            coefficient_reflexion: r,
        };
        // amplitude temporelle analytique : on échantillonne t finement À x fixe
        let n_t = 2000;
        let n_x = 2000;
        let mut max_amp_x = 0.0f64; // max sur x de l'amplitude temporelle
        for i in 0..=n_x {
            let x = long * i as f64 / n_x as f64;
            let mut amp = 0.0f64;
            for j in 0..n_t {
                let t = tp_m * j as f64 / n_t as f64;
                amp = amp.max(c.elevation(x, 0.0, t).abs());
            }
            max_amp_x = max_amp_x.max(amp);
        }
        println!("{parois:?} : amplitude temporelle max = {max_amp_x:.6}  (attendu {:.6})",
                 a * (1.0 + r));
    }
}
