import re
# N-06 : combien d'endroits faudrait-il modifier pour ajouter un 7e domaine ?
# On cherche TOUS les matchs exhaustifs sur StructureType (ou sur un binding
# qui en vient) en Rust, hors tests.
CIBLES = ["crates/domain/src/cas.rs","crates/app/src/vues.rs","crates/domain/src/calcul.rs",
          "crates/app/src/rendu.rs","crates/app/src/main.rs"]
VAR = ["Port","Protection","Navire","Sablette","Barrage","Dessalement"]
for f in CIBLES:
    try: src=open(f,encoding="utf-8").read().split("\n")
    except: continue
    for i,line in enumerate(src,1):
        # un bras de match qui cite une variante
        for v in VAR:
            if re.search(r"(Self::|StructureType::)"+v+r"\b", line):
                print(f'{f.split("/")[-1]}:{i:<5} {line.strip()[:100]}')
                break
