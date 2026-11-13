import re
p = "docs/audits/AUDIT_EXIGENCES.md"
t = open(p, encoding="utf-8").read()

subs = [
 # N-03 : lignes dechaines anglaises
 ("`vues.rs:1059`, `vues.rs:1061`", "`vues.rs:1064`, `vues.rs:1066`"),
 ("**1** | `crates/app/src/vues.rs:1059` | `champ(ui, \"rho_rocher\", &mut choix.rho_rocher)`",
  "**1** | `crates/app/src/vues.rs:1064` | `champ(ui, \"rho_rocher\", &mut choix.rho_rocher)`"),
 ("**2** | `crates/app/src/vues.rs:1061` | `champ(ui, \"rho_eau\", &mut choix.rho_eau)`",
  "**2** | `crates/app/src/vues.rs:1066` | `champ(ui, \"rho_eau\", &mut choix.rho_eau)`"),
 ("// crates/app/src/vues.rs:1058-1061  — ACTUEL", "// crates/app/src/vues.rs:1063-1066  — ACTUEL"),
 ("la ligne 1058 affiche déjà `ρrocher (kg/m³)`, et la ligne 1059 réaffiche",
  "la ligne 1063 affiche déjà `ρrocher (kg/m³)`, et la ligne 1064 réaffiche"),
 ("la ligne 1058 affiche `ρrocher (kg/m³)` **puis** la 1059 affiche",
  "la ligne 1063 affiche `ρrocher (kg/m³)` **puis** la 1064 affiche"),
 ("les `ui.label` des lignes 1058 et 1061", "les `ui.label` des lignes 1063 et 1066"),
 ("`ρrocher (kg/m³)` (`vues.rs:1058`)", "`ρrocher (kg/m³)` (`vues.rs:1063`)"),
 # N-05 / N-06
 ("`vues.rs:1619`, `vues.rs:783-788`", "`vues.rs:1624`, `vues.rs:787-794`"),
 ("**3** | `crates/app/src/vues.rs:1619` — `nom_du_type()`", "**3** | `crates/app/src/vues.rs:1624` — `nom_du_type()`"),
 ("**4** | `crates/app/src/vues.rs:783-788` — liste des types dans `colonne_choix`",
  "**4** | `crates/app/src/vues.rs:787-794` — liste des types dans `colonne_choix`"),
 ("`crates/domain/src/cas.rs:355-377` + `crates/app/src/vues.rs:1821-1826`",
  "`crates/domain/src/cas.rs:355-377` + `crates/app/src/vues.rs:1838-1843`"),
 ("`vues.rs:782-789` énumère les six types à la main", "`vues.rs:787-794` énumère les six types à la main"),
 ("`vues.rs:783`", "`vues.rs:788`"),
 ("`vues.rs:782-789`", "`vues.rs:787-794`"),
 ("le test qui les interdit", "le test qui les interdit"),
 ("`vues.rs:1829-1838`, `aucun_nom_anglais_dans_les_libelles`",
  "`vues.rs:1845-1855`, `aucun_nom_anglais_dans_les_libelles`"),
 ("le seul garde-fou est un test (`vues.rs:1821`)", "le seul garde-fou est un test (`vues.rs:1838`)"),
 ("la liste `vues.rs:783-788` n'est pas exhaustive", "la liste `vues.rs:787-794` n'est pas exhaustive"),
 ("`vues.rs:782`", "`vues.rs:787`"),
 ("l'itérer dans `vues.rs:782`", "l'itérer dans `vues.rs:787`"),
 # main.rs GL
 ("`main.rs:351-357`", "`main.rs:351-357`"),
 # H-4 : residu est REACTIVE
 ("| **H-4** | **`residu.rs` présent mais désactivé** — `crates/physics/src/residu.rs` (14 Ko) ne compile pas (5 erreurs E0252, E0308, E0599) et est **commenté** dans `lib.rs:37`. Un fichier annoncé « désactivé tant qu'il ne compile pas » est une dette visible ; il faut soit le terminer, soit le retirer du dossier. | `physics/src/residu.rs`, `lib.rs:23-37` | MINEUR (le build est vert) |",
  "| **H-4** | *(périmé, corrigé en cours d'audit)* `residu.rs` était désactivé à 00:30 et **réactivé à 00:50** par un autre agent (`lib.rs:46`, `pub mod residu`). `cargo build -p lem-physics` passe (exit 0). Il reste **3 avertissements** dans `residu.rs` (dont un import inutilisé ligne 59). | `physics/src/lib.rs:46` · `physics/src/residu.rs:59` | MINEUR |"),
]
n=0
for a,b in subs:
    if a in t:
        if a!=b: t=t.replace(a,b); n+=1
    else:
        print("INTROUVABLE:", a[:75])
open(p,"w",encoding="utf-8").write(t)
print(f"{n} corrections")
