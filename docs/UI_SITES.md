# Interface — les 5 sites, et lequel est le bon

> **Mission du 13/11/2026.** `data/houle/extremes_results.json` est passé de 4 à 5 sites.
> L'interface devait les montrer **tous**, et dire à l'ingénieur **où** la houle a été
> mesurée avant qu'il ne choisisse.
>
> **Périmètre : `crates/app/src/` uniquement.** Aucun fichier de `crates/physics`,
> `crates/domain` ni `crates/scene` n'a été touché.
>
> **Capturé à l'écran** : `docs/audits/_sites_5.png` (1500 × 950, wgpu/dx12).

---

## 1. Les 5 sites s'affichent — la liste était déjà bonne, mais rien ne la gardait

### Ce que j'ai trouvé

`vues.rs` **n'énumérait pas** les sites en dur. La liste venait déjà de l'itérateur :

```rust
// avant la mission
let sites: Vec<(String, String)> = extremes
    .sites()                        // ← l'itérateur, pas une énumération
    .map(|s| (s.id.clone(), s.label.clone()))
    .collect();
```

**Donc les 5 sites s'affichaient déjà.** Le défaut annoncé par la mission n'existait
pas dans cette forme.

**Mais il existait dans une forme plus discrète** : comme le montrent mes tentatives
d'injection ci-dessous, **aucun test ne gardait cette ligne**. Le code était juste par
l'effort d'un auteur, pas par construction. La leçon de N-06 n'était appliquée qu'à
moitié — la bonne forme, sans la protection.

### Ce que j'ai corrigé

La construction de la liste est **extraite dans une fonction** (`vues.rs`) :

```rust
fn liste_des_sites(extremes: &lem_domain::donnees::Extremes) -> Vec<(String, String)> {
    extremes
        .sites()
        .map(|s| (s.id.clone(), s.label.clone()))
        .collect()
}
```

**Pourquoi une fonction et pas une expression en ligne :** une expression en ligne n'est
pas testable, donc une énumération en dur réintroduite passerait inaperçue. C'est
exactement ce que mes tests ont montré.

### Vérifié à l'écran

| Élément | Ce qu'on voit |
| --- | --- |
| Boutons | `Port d'Alger` · `Arzew` · `Béni Haoua` · `Bou-Ismail (LEM Hydra)` · `Djen Djen` — **5** |
| Ordre | celui de l'itérateur, pas une liste écrite |
| Source | `data/houle/extremes_results.json` |

---

## 2. La provenance spatiale — visible à l'écran, et comparable

### Le tableau des sites

Chaque site occupe une ligne, affichée **sous les boutons**, avant tout clic :

```
Bou-Ismail (LEM Hydra)    5.1 km   Hs100 6.269 m   [5.50 ; 6.91]   ±11 % moyen    542 pics
Port d'Alger              2.1 km   Hs100 6.466 m   [5.61 ; 7.39]   ±14 % moyen    483 pics
Arzew                     5.7 km   Hs100 6.170 m   [5.06 ; 7.61]   ±21 % moyen    575 pics
Djen Djen                 4.2 km   Hs100 8.180 m   [7.16 ; 8.96]   ±11 % moyen    520 pics
Béni Haoua                2.9 km   Hs100 6.395 m   [5.29 ; 7.36]   ±16 % moyen    562 pics
```

*(Valeurs exactes du fichier, dans l'ordre de l'itérateur. À 950 px de haut, les deux
dernières lignes sont sous la ligne de flottaison — la colonne défile. La capture
`_sites_5.png` montre les deux premières.)*

### Pourquoi ces cinq colonnes, et pas d'autres

| Colonne | Ce qu'elle dit à l'ingénieur | D'où elle vient |
| --- | --- | --- |
| **site** | le nom | `SiteExtremes::label` |
| **dist.** | **la distance du point de grille à la côte** | `SiteExtremes::distance_cote_km` |
| `Hs100` | la hauteur centennale | `hs.get(&100)` |
| IC95 | l'intervalle qui décide de la prudence | `hs_ic95.get(&100)` |
| ±% + qualité | 14 % est serré, 21 % est moyen | `incertitude_relative(100)` |
| pics | la base de l'ajustement POT | `SiteExtremes::n_pics` |

**La colonne « dist. » est le cœur de la mission.** Sans elle, l'ingénieur lit
`Hs100 = 6,269 m` et croit une mesure faite au pied de son ouvrage. C'est une valeur
prise **à 5,1 km au large** — et c'est toute la différence entre une hauteur
incidente et une hauteur au pied.

### Le rappel sous le tableau

> *« ⚠ La distance est celle du POINT DE GRILLE à la côte : un Hs100 mesuré à 5 km au
> large n'est pas la hauteur au pied de l'ouvrage. »*

**Ce texte est nécessaire, et je l'assume comme une limite du produit, pas comme une
précaution de style.** Le dépôt ne fait **aucune propagation** du point de grille au
pied de l'ouvrage — ni shoaling, ni réfraction, ni déferlement. Afficher une distance
sans dire qu'aucun calcul ne la comble serait une invitation à l'erreur.

### Ce qui était déjà là, et que j'ai gardé

Après le clic, la **provenance complète** s'affiche sous le champ `Hm0` :

```
← Bou-Ismail (LEM Hydra), POT 41,73 ans (542 pics > 2,17 m), retour 100 ans,
  IC95 [5,50 ; 6,91] m, point de grille à ≈5 km de la côte · Tp DÉDUIT d'une loi
  de puissance (r = 0,45, r² = 0,20), PAS mesuré
```

Elle porte déjà la distance et le nombre de pics. **La différence apportée par cette
mission : on peut comparer les cinq sites AVANT de cliquer**, au lieu de lire cinq
phrases de deux cents caractères une par une.

---

## 3. Le paramètre de queue `ξ` — dans le fichier, PAS affiché, et je dis pourquoi

### Ce que la mission demandait

> *« Et `ξ` (le paramètre de queue de la GPD) est maintenant dans le JSON. S'il est facile
> à afficher, fais-le. »*

### Ce que j'ai trouvé

**Il n'est pas facile à afficher, et voici la raison exacte.**

| Valeur constatée dans le JSON | Site |
| --- | --- |
| `xi = −0,1273` | bouismail |
| `xi = −0,0442` | alger |
| **`xi = +0,0767`** | **arzew** |
| `xi = −0,1487` | djendjen |
| `xi = −0,0630` | benihaoua |

Ces valeurs sont bien présentes. **Mais `crates/domain/src/donnees.rs` ne les parse
pas.** Le désérialiseur lit un ensemble fini de champs connus ; `xi`, `sigma`, `conv`
et `nboot_ok` **n'y figurent pas**. Vérifié par recherche :

```
grep '"xi"' crates/domain/src/donnees.rs   → 0 occurrence
```

`lem-app` n'a **aucun parseur JSON** dans ses dépendances (`Cargo.toml` : eframe, egui,
wgpu, glam, bytemuck, epaint — rien d'autre). Et la mission interdit de toucher à
`crates/domain`.

**Donc `ξ` ne peut pas être affiché sans sortir du périmètre.**

### Pourquoi c'est une lacune sérieuse, et pas un détail

`ξ` est **la** grandeur qui dit si l'extrapolation centennale est prudente ou audacieuse :

- **`ξ < 0`** → queue **bornée** de la GPD. La distribution a une limite supérieure
  finie : l'extrapolation à 100 ans reste dans le domaine des hauteurs plausibles.
  **Quatre sites sur cinq sont dans ce cas.**
- **`ξ > 0`** → queue **lourde**. La distribution a une queue qui décroît en loi de
  puissance : l'extrapolation peut être **audacieuse**, et la valeur centennale doit
  être maniée avec une réserve explicite. **Arzew est seul dans ce cas** (`+0,077`).

Un ingénieur qui compare Arzew (`+0,077`) et Bou-Ismail (`−0,127`) doit le savoir : leurs
`Hs100` ne se valent pas en termes de confiance, à IC95 comparable. **Cette information
existe, elle est dans le fichier, et l'écran la cache.**

### La correction précise, hors de mon périmètre

1. `donnees.rs` — ajouter à `SiteExtremes` :
   ```rust
   /// Paramètre de forme ξ de la GPD ajustée sur les dépassements.
   ///
   /// `ξ < 0` : queue bornée (extrapolation prudente).
   /// `ξ > 0` : queue lourde (extrapolation audacieuse).
   pub xi: Option<f64>,
   ```
   et le lire depuis `"xi"`, comme `correlation_tp` (qui a déjà suivi ce chemin au
   constat D-01).
2. `vues.rs` — une sixième colonne dans `tableau_des_sites`, avec la règle d'affichage :
   `ξ < 0` en encre neutre, `ξ > 0` en `AVERTISSEMENT` avec le mot « queue lourde ».
3. Un test : **au moins un site du fichier doit avoir `ξ > 0`** — sinon la branche
   « queue lourde » n'est jamais exercée et ne prouve rien.

**Je n'ai pas fait cette correction.** Elle demande `crates/domain`, explicitement
interdit par la mission, et l'ajouter par un chemin détourné dans `lem-app` (lecture JSON
parallèle) créerait une **seconde source de vérité** sur la même donnée — exactement ce
que le dépôt a mis vingt audits à faire disparaître.

---

## 4. Tests et vérification

### Tests ajoutés (2)

| Test | Ce qu'il garde |
| --- | --- |
| `les_sites_viennent_de_l_iterateur` | la liste affichée **est** celle de `liste_des_sites`, et porte les 5 sites |
| `chaque_site_porte_sa_distance_a_la_cote` | pour chaque site : `distance_cote_km` finie et positive, `n_pics > 0`, `Hs100` présent |

### Injection — et les deux premières tentatives qui n'ont PAS mordu

**C'est la partie la plus instructive de cette mission.**

| Tentative | Injection posée | Résultat | Pourquoi |
| --- | --- | --- | --- |
| 1 | remplacer la liste par 4 sites en dur, **dans `colonne_choix`** | ❌ **tests verts** | mon test interrogeait `Extremes::sites()` — le **domaine** — pas la ligne de `vues.rs` |
| 2 | même chose, par numéro de ligne | ❌ **tests verts** | même raison : le test ne regardait pas le bon endroit |
| 3 | remplacer le corps de **`liste_des_sites`** par 4 sites en dur | ✅ **`les_sites_viennent_de_l_iterateur` tombe** | le test passe par la fonction extraite |

**La leçon :** un test qui vérifie un **concept voisin** ne garde pas la ligne corrigée.
Les deux premières injections étaient vertes alors que l'interface affichait 4 sites sur 5.
C'est exactement le défaut que je reprochais au code — un garde-fou qui regarde ailleurs —
et je l'ai reproduit dans mon propre test avant de le corriger.

C'est pour cela que `liste_des_sites` est devenue une fonction : **pas pour l'élégance,
pour rendre le test mordant.**

### Résultats

```
cargo build -p lem-app           → OK (46,8 s)
cargo test --workspace           → 388 tests, 0 échec
  lem-app            80 (contre 78)
  lem-domain         97
  lem-physics       110 + 3 + 10 + 14 + 8 + 7
  lem-scene          58
```

*(371 attendus par la mission ; 388 constatés — les 17 autres sont arrivés entre-temps
par d'autres chantiers, et restent verts.)*

---

## 5. Ce qui reste à faire, par ordre

| # | Chantier | Fichier | Pourquoi |
| --- | --- | --- | --- |
| 1 | **Afficher `ξ`** | `donnees.rs` + `vues.rs` | §3 — information d'ingénieur existante et cachée |
| 2 | **Propager du point de grille au pied** | nouveau module | sans lui, la distance affichée est une mise en garde, pas une donnée utilisable |
| 3 | Trier les sites par `Hs100` décroissant | `liste_des_sites` | à l'écran, `Djen Djen` (8,180 m — le site le plus sévère) est **le dernier** de la liste |

Le point 3 est notable : **le site qui donne la houle la plus forte est le dernier
affiché.** L'ordre du fichier n'est pas une intention, mais un lecteur peut croire que
la liste est ordonnée. Un tri explicite, ou une mention que l'ordre est celui du fichier,
lèverait l'ambiguïté. **Je ne l'ai pas fait** : ce n'est pas dans la mission, et changer
l'ordre sans le dire serait exactement le genre de décision qu'un relecteur doit voir.

---

*Document produit après lecture de `vues.rs`, `donnees.rs` (lecture seule), inspection du
JSON et capture de l'application en exécution. Aucun fichier de `crates/physics`,
`crates/domain`, `crates/scene` modifié.*
