p = "docs/ARCHITECTURE.md"
t = open(p, encoding="utf-8").read()
subs = [
 # line counts (mesures reelles)
 ("| **`lem-physics`** | ~4 400 |", "| **`lem-physics`** | **5 539** |"),
 ("| **`lem-domain`** | ~5 500 |", "| **`lem-domain`** | **6 136** |"),
 ("| **`lem-app`** | ~5 500 |", "| **`lem-app`** | **6 004** |"),
 ("| **`lem-scene`** | ~2 900 |", "| **`lem-scene`** | **2 903** |"),
 # cas.rs matchs
 ("(`cas.rs:72`, `:90`, `vues.rs:1624`)", "(`cas.rs:104`, `:122`, `vues.rs:1859`)"),
 # main.rs current_exe
 ("`main.rs:128-131` remonte exactement 3 niveaux", "`main.rs:145-148` remonte exactement 3 niveaux"),
 ("`main.rs:128-131` remonte 3 niveaux", "`main.rs:145-148` remonte 3 niveaux"),
 ("**Repairer le chemin `data/`** (`main.rs:128-131`)", "**Repairer le chemin `data/`** (`main.rs:145-148`)"),
 # physics lib residu
 ("**Compilé** (`lib.rs:46`)", "**Compilé** (`lib.rs:50`)"),
 # vues nom_du_type
 ("`vues.rs:1624`", "`vues.rs:1859`"),
 # scene cargo
 ("`crates/scene/Cargo.toml` le documente", "`crates/scene/Cargo.toml:19` le documente"),
]
n = 0
for a, b in subs:
    if a in t:
        if a != b:
            t = t.replace(a, b); n += 1
    else:
        print("INTROUVABLE:", a[:70])
open(p, "w", encoding="utf-8").write(t)
print(f"{n} corrections")
