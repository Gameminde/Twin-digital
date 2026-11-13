import subprocess, sys, pathlib
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard")
euro = base / "crates/physics/src/eurotop.rs"
res  = base / "crates/physics/src/residu.rs"
env = {"CARGO_TARGET_DIR": r"D:\cargo-target-lem", "PATH": __import__("os").environ["PATH"]}

def run_tests():
    p = subprocess.run(["cargo","test","-p","lem-physics","--test","garde_fous_residu"],
                       cwd=base, capture_output=True, text=True, env=env, shell=True)
    out = p.stdout + p.stderr
    echecs = [l.strip() for l in out.splitlines() if l.strip().startswith("test ") and "FAILED" in l]
    return echecs

# --- injection 3 : retirer le plafond
orig = euro.read_bytes()
txt = orig.decode("utf-8")
assert "q_normalise.min(plafond)" in txt
euro.write_bytes(txt.replace("q_normalise.min(plafond)", "q_normalise").encode("utf-8"))
print("INJECTION 3 (plafond 5.11 supprimé) ->", run_tests() or "AUCUN TEST NE TOMBE (trou !)")
euro.write_bytes(orig)

# --- injection 4 : retirer la borne
orig2 = res.read_bytes()
txt2 = orig2.decode("utf-8")
assert "brut.clamp(-BORNE_DECADE, BORNE_DECADE)" in txt2
res.write_bytes(txt2.replace("Ok(brut.clamp(-BORNE_DECADE, BORNE_DECADE))", "Ok(brut)").encode("utf-8"))
print("INJECTION 4 (borne retirée)        ->", run_tests() or "AUCUN TEST NE TOMBE (trou !)")
res.write_bytes(orig2)

# --- injection 5 : brancher le residu dans eurotop (G8 doit tomber)
orig3 = euro.read_bytes()
txt3 = orig3.decode("utf-8")
marque = "    let q_norm = q_normalise.min(plafond);"
assert marque in txt3
txt3 = txt3.replace(marque, marque + "\n    let q_norm = q_norm * 10f64.powf(crate::residu::correction_residuel(&[0.0;14]).unwrap_or(0.0));")
euro.write_bytes(txt3.encode("utf-8"))
print("INJECTION 5 (residu branché)       ->", run_tests() or "AUCUN TEST NE TOMBE (trou !)")
euro.write_bytes(orig3)
print("TOUT RESTAURÉ")
