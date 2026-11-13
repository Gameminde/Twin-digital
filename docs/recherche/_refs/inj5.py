import pathlib, sys
sys.stdout.reconfigure(encoding="utf-8")
p = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\eurotop.rs")
t = p.read_text(encoding="utf-8")
marque = "    let q_norm = q_normalise.min(plafond);"
assert marque in t, "marque introuvable"
t = t.replace(marque, marque + "\n    let q_norm = q_norm * crate::residu::correction_residuel(&[0.0; 14]).map(|c| 10f64.powf(c)).unwrap_or(1.0);")
p.write_text(t, encoding="utf-8")
print("patch applique, contient 'crate::residu' :", "crate::residu" in p.read_text(encoding="utf-8"))
