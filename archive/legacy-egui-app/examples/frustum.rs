fn main() {
    use glam::Vec3;
    let cible = Vec3::new(0.0, 0.0, 3.0);
    let (distance, azimut, elevation) = (180.0_f32, -0.6_f32, 0.25_f32);
    let h = distance * elevation.cos();
    let oeil = cible + Vec3::new(h * azimut.cos(), h * azimut.sin(), distance * elevation.sin());
    println!("oeil  = ({:.1}, {:.1}, {:.1})", oeil.x, oeil.y, oeil.z);
    println!("cible = ({:.1}, {:.1}, {:.1})", cible.x, cible.y, cible.z);
    println!();
    println!("PROBLEME : la cible est (0,0,3) mais le SOL est a y=130");
    println!("           et la DIGUE a y=72. La camera regarde le large (y=0),");
    println!("           pas la rive. Les ouvrages sont hors champ.");
}
