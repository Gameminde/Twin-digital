// Diagnostic : elevation() produit-il l'enveloppe annoncee par enveloppe() ?
use lem_scene::bassin::Bassin;
use lem_scene::houle::{ChampHoule, Composante};
use std::f64::consts::TAU;

fn main() {
    let b = Bassin::default();
    let d = b.profondeur_modele();
    let (_, tp_m) = b.houle_modele(9.60, 14.20);
    let k = lem_scene::physique::houle::resoudre_k(tp_m, d).unwrap();
    let omega = TAU / tp_m;
    let a = 0.01;
    let l = b.longueur_m * b.lambda();

    let c = ChampHoule {
        composantes: vec![Composante { amplitude: a, k, omega, theta: 0.0, phase: 0.0, cx: 1.0, cy: 0.0 }],
        longueur: l, largeur: b.largeur_m * b.lambda(), profondeur: d,
        parois: lem_scene::bassin::Parois::Reflechissantes,
        coefficient_reflexion: 1.0,
    };

    println!("k={k:.5}  L={l:.5}  T={tp_m:.5}  omega={omega:.5}");
    println!("k*L = {:.5}  ; 2kL = {:.5}  ; 2kL mod 2pi = {:.5}\n", k*l, 2.0*k*l, (2.0*k*l) % TAU);

    // Balayage en t a x=0.2359 (le ventre trouve par enveloppe)
    let x = 0.2359;
    println!("A x={x} : enveloppe() = {:.6}", c.enveloppe(x, 0.0));
    let mut mx = 0.0f64; let mut mx_t = 0.0;
    for j in 0..2000 {
        let t = tp_m * j as f64 / 2000.0;
        let v = c.elevation(x, 0.0, t).abs();
        if v > mx { mx = v; mx_t = t; }
    }
    println!("  max|elevation| sur t = {mx:.6} a t={mx_t:.4}");

    // Formule analytique : incidente + reflechie
    // incidente = a cos(kx - wt)
    // reflechie = a cos(-kx + wt + 2kL)
    println!("\nDecomposition a t=0 :");
    let inc = a * (k*x).cos();
    let ref_ = a * (-k*x + 2.0*k*l).cos();
    println!("  incidente = {inc:+.6}   reflechie = {ref_:+.6}   somme = {:+.6}", inc+ref_);

    // Pour que la somme soit maximale (=2a), il faut kx = -kx+2kL (mod 2pi)
    // => 2kx = 2kL => x = L. Or x=L est le bord !
    println!("\nCondition de ventre : 2kx = 2kL (mod 2pi)  =>  x = L (mod pi/k)");
    println!("pi/k = {:.5} m ; L/(pi/k) = {:.4}", std::f64::consts::PI/k, l/(std::f64::consts::PI/k));
    println!("\n=> les ventres tombent a x = L - n*pi/k :");
    let n = 5;
    for i in 0..n {
        println!("   x = {:.4} m", l - i as f64 * std::f64::consts::PI/k);
    }
}
