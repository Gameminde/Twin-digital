p="docs/audits/AUDIT_EXIGENCES.md"
t=open(p,encoding="utf-8").read()
subs=[
 ("`vues.rs:1845-1855`, `aucun_nom_anglais_dans_les_libelles`",
  "`vues.rs:1846-1856`, `aucun_nom_anglais_dans_les_libelles`"),
 ("le seul garde-fou est un test (`vues.rs:1821`)",
  "le seul garde-fou est un test (`vues.rs:1837`, `for t in TOUS`)"),
 ("(`vues.rs:1187`)", "(`vues.rs:1305`)"),
 ("l'itérer dans `vues.rs:782`", "l'itérer dans `vues.rs:787`"),
]
n=0
for a,b in subs:
    if a in t: t=t.replace(a,b); n+=1
    else: print("INTROUVABLE:",a[:70])
# ajout d'une note de datation en tete
note = """
> ⚠️ **Note de datation.** Le code de `crates/` a été modifié **pendant** cet audit par d'autres agents en parallèle. Toutes les références ci-dessous ont été **revérifiées à 00:55** après relocalisation. Deux constats ont été corrigés en conséquence : **H-4** (`residu.rs` réactivé) et les numéros de ligne de `vues.rs` (décalage de +5 dans la zone `rho_*`, +5 pour `nom_du_type`). Si le code bouge encore, **rejouer les vérifications** avant toute correction — ne pas se fier à ces numéros sans les contrôler.
"""
t = t.replace("---\n\n## Tableau de synthèse", note + "\n---\n\n## Tableau de synthèse",1)
open(p,"w",encoding="utf-8").write(t)
print(f"{n} corrections + note de datation")
