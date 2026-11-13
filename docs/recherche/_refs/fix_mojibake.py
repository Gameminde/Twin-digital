import sys, io
sys.stdout.reconfigure(encoding="utf-8")
# Le fichier contient de l'UTF-8 valide MAIS texte = mojibake (decodage latin1->utf8)
# On tente de reparer : encoder en latin1 puis decoder en utf-8.
for path in [r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\src\residu.rs",
             r"C:\Users\youcefcheriet\D\sbg-ops-dashboard\crates\physics\tests\garde_fous_residu.rs"]:
    raw = open(path, "rb").read()
    txt = raw.decode("utf-8", errors="strict")
    before = txt.count("\u00c3") + txt.count("\u00e2\u20ac")
    try:
        repaired = txt.encode("latin-1").decode("utf-8", errors="strict")
        after = repaired.count("\u00c3") + repaired.count("\u00e2\u20ac")
        open(path, "w", encoding="utf-8", newline="\n").write(repaired)
        print(f"{path.split(chr(92))[-1]}: mojibake {before} -> {after}")
    except Exception as e:
        print(f"{path.split(chr(92))[-1]}: ECHEC ({type(e).__name__}) — laisse tel quel")
