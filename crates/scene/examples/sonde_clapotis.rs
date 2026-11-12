// Sonde honnête : elle appelle ChampHoule et mesure ce que le code FAIT.
use lem_scene::bassin::{Bassin, Parois};
use lem_scene::houle::ChampHoule;

fn main() {
    // Une composante unique, fabriquée à la main pour isoler le phénomène.
    let b_ref = Bassin { parois: Parois::Reflechissantes, ..Bassin::default() };
    let b_abs = Bassin { parois: Parois::Absorbantes, ..Bassin::default() };
    let l = b_ref.longueur_m * b_ref.lambda();

    let cr = ChampHoule::construire(&b_ref, 9.60, 14.20, 3.3, 0.0).unwrap();
    let ca = ChampHoule::construire(&b_abs, 9.60, 14.20, 3.3, 0.0).unwrap();

    println!("L = {l:.4} m  ;  {} composantes", cr.nb_composantes());
    println!("R = {:.2}", cr.coefficient_reflexion);

    println!("\n  x/L    eta_ref(t=0) eta_ref(t=0.5)  eta_abs(t=0)   |env_ref|  |env_abs|");
    for i in 0..=10 {
        let x = l * i as f64 / 10.0;
        let e0 = cr.elevation(x, 0.0, 0.0);
        let e1 = cr.elevation(x, 0.0, 0.5);
        let a0 = ca.elevation(x, 0.0, 0.0);
        println!(
            "  {:.2}   {e0:+.6}      {e1:+.6}       {a0:+.6}     {:.6}   {:.6}",
            x / l,
            cr.enveloppe(x, 0.0),
            ca.enveloppe(x, 0.0)
        );
    }

    // Mesure de l'amplitude temporelle : max sur t, par position.
    let mut max_ref = vec![0.0f64; 21];
    let mut max_abs = vec![0.0f64; 21];
    for j in 0..=200 {
        let t = 3.0 * j as f64 / 200.0;
        for i in 0..=20 {
            let x = l * i as f64 / 20.0;
            max_ref[i] = max_ref[i].max(cr.elevation(x, 0.0, t).abs());
            max_abs[i] = max_abs[i].max(ca.elevation(x, 0.0, t).abs());
        }
    }
    let moy_ref: f64 = max_ref.iter().sum::<f64>() / 21.0;
    let moy_abs: f64 = max_abs.iter().sum::<f64>() / 21.0;
    println!(
        "\namplitude temporelle moyenne : reflechissant {moy_ref:.6}  absorbant {moy_abs:.6}  RAPPORT {:.3}",
        moy_ref / moy_abs
    );
    println!("amplitude temporelle MAX     : reflechissant {:.6}  absorbant {:.6}  RAPPORT {:.3}",
        max_ref.iter().fold(0.0f64, |m, v| m.max(*v)),
        max_abs.iter().fold(0.0f64, |m, v| m.max(*v)),
        max_ref.iter().fold(0.0f64, |m, v| m.max(*v)) / max_abs.iter().fold(0.0f64, |m, v| m.max(*v)));
}
