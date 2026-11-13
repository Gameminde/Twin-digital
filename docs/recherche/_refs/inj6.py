import pathlib, sys
sys.stdout.reconfigure(encoding="utf-8")
p = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\residu.rs")
t = p.read_text(encoding="utf-8")
assert "pub const XI_MIN: f64 = 0.7;" in t
t = t.replace("pub const XI_MIN: f64 = 0.7;", "pub const XI_MIN: f64 = -1e300;")
t = t.replace("pub const XI_MAX: f64 = 7.0;", "pub const XI_MAX: f64 = 1e300;")
p.write_text(t, encoding="utf-8")
print("XI élargi")
