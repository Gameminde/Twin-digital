import pathlib, sys
sys.stdout.reconfigure(encoding="utf-8")
p = pathlib.Path(r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\residu.rs")
t = p.read_text(encoding="utf-8")
avant = t.count("brut.clamp(-BORNE_DECADE, BORNE_DECADE)")
t = t.replace("Ok(brut.clamp(-BORNE_DECADE, BORNE_DECADE))", "Ok(brut)")
p.write_text(t, encoding="utf-8")
print(f"occurrences avant={avant}, apres={t.count('min(plafond)') if False else t.count('Ok(brut.clamp')}")
