use tract_onnx::prelude::{Framework, InferenceModelExt};
fn main() {
    let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent().unwrap().parent().unwrap().join("data/clash/clash_residual.onnx");
    let m = tract_onnx::onnx().model_for_path(&p).expect("load");
    match m.into_optimized() {
        Ok(_) => println!("OK"),
        Err(e) => {
            println!("=== DEBUG COMPLET ===");
            println!("{e:?}");
            println!("=== DISPLAY ===");
            println!("{e}");
        }
    }
}
