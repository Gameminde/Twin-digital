use lem_physics::eurotop::{self, NiveauSurete, Revetement, Talus};
fn main() {
    println!("cot_a  tan_a   xi     q (m3/s/m)     q_norm      plafond?");
    for k in 0..10 {
        let cot = 1.5 + k as f64 * 0.5;
        let t = Talus { hm0: 1.0, tm_minus_1_0: 5.0, tan_alpha: 1.0/cot, rc: 1.0,
                        revetement: Revetement::Lisse, gamma_b: 1.0, gamma_beta: 1.0 };
        let q = eurotop::surverse_moyenne(&t, NiveauSurete::Moyenne).unwrap();
        let xi = eurotop::xi_m_minus_1_0(t.tan_alpha, t.hm0, t.tm_minus_1_0).unwrap();
        let qn = q / (lem_physics::G * t.hm0.powi(3)).sqrt();
        println!("{cot:4.1}  {:.4}  {xi:5.3}  {q:.6e}  {qn:.6e}", t.tan_alpha);
    }
}
