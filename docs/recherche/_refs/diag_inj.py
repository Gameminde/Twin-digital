import subprocess, sys, pathlib, os
sys.stdout.reconfigure(encoding="utf-8")
base = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard")
env = dict(os.environ); env["CARGO_TARGET_DIR"] = r"D:\cargo-target-lem"
p = subprocess.run("cargo test -p lem-physics --test garde_fous_residu",
                   cwd=base, capture_output=True, text=True, env=env, shell=True)
print("RC =", p.returncode)
print("STDOUT (300 premiers):", p.stdout[:300])
print("STDERR (300):", p.stderr[:300])
