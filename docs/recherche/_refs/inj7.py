import pathlib, sys
sys.stdout.reconfigure(encoding="utf-8")
p = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\tests\garde_fous_residu.rs")
t = p.read_text(encoding="utf-8")
assert "const BIAIS_MESURE: f64 = 0.5145;" in t
t = t.replace("const BIAIS_MESURE: f64 = 0.5145;", "const BIAIS_MESURE: f64 = 0.02;")
p.write_text(t, encoding="utf-8")
print("BIAIS_MESURE abaissé à 0.02")
