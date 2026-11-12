# AUDIT DE PROVENANCE DES DONNÉES — 12 novembre 2026

> **Ceci n'est pas un audit de code.** C'est un audit de **provenance** : chaque valeur
> numérique du dépôt qui prétend venir d'une donnée est confrontée au fichier qui est
> censé la contenir.
>
> Méthode : ouverture des trois sources (`extremes_results.json`, `bouismail_2024_01.nc`,
> `clash_clean.csv`), extraction de tous les champs, puis recherche exhaustive dans
> `crates/`, `docs/` et `README*` de toute valeur marquée `[C]`, « mesuré », « calculé »,
> « issu du fichier » ou « vérifié ». Recalcul indépendant en Python de chaque valeur
> contestée, et exécution du code Rust (`cargo run -p lem-domain --example cas_digue`,
> `cargo run -p lem-physics --example recalcul_reference`,
> `cargo run -p lem-domain --example validation_clash`,
> `cargo test -p lem-physics --test verification_documentaire`).
>
> **Aucun fichier du dépôt n'a été modifié.** Ce rapport est le seul livrable.

---

## 0. Résumé exécutif

Les trois erreurs qui ont motivé cet audit avaient une cause unique et non traitée :
**le dépôt ne possède aucun mécanisme qui relie une valeur affichée au champ
exact dont elle sort.** Il possède des tests de *cohérence* (la valeur est-elle
monotone ? l'IC encadre-t-il la valeur ?), jamais des tests d'*identité*
(la valeur est-elle, bit pour bit, celle de `site.champ[retour]` ?).

Cet audit a trouvé **19 constats** : 2 BLOQUANTS, 7 MAJEURS, 10 MINEURS.

Le constat central, qui n'apparaissait dans aucun audit précédent :

> **`tp_at_return_level` n'est pas une mesure.** C'est le résultat d'une **loi de
> puissance** `Tp = a·Hs^b` ajustée sur les pointes (r² ≈ 0,19–0,24). La valeur
> `11,0864 s` du cas de démonstration est reproduite à **`0,00e+00`** par
> `6,7816 × 6,2691^0,2678`. Le dépôt la présente pourtant comme
> « `[C]` `tp_at_return_level.100` — période de pic **au niveau de retour** ».
> Le cas de démonstration — **le seul résultat d'ingénierie du produit** — repose
> donc sur une période **fabriquée par une régression à r² = 0,19**, présentée
> comme mesurée.

---

## 1. Inventaire des sources de données

### 1.1 `data/houle/extremes_results.json` — 68 956 octets

| Élément | Valeur **exacte**, lue dans le fichier |
| --- | --- |
| Racine | objet à **4** clés : `bouismail`, `alger`, `arzew`, `djendjen` |
| `n_records` (par site) | **365 837** — les quatre sites ont le **même** nombre |
| Total | 4 × 365 837 = **1 463 348** ✅ (le chiffre du mandat est exact) |
| `n_years` | **41,7336** — identique aux quatre sites |
| `t0` / `t1` | `1985-01-01T00:00:00` / `2026-09-30T00:00:00` |
| `dt_h` | **1.0** (horaire) |
| `point` | objet `{lat, lon, dist_km}` — **pas** un tableau |

**Champs vectoriels par site (50 champs au total) :**

- **Houle** : `hs_mean`, `hs_std`, `hs_max`, `hs_max_time`, `hs_max_dir`, `hs_max_tp`,
  `hs_p50`, `hs_p90`, `hs_p99`
- **Période** : `tp_mean`, `tp_std`, `tp_min`, `tp_max` (échantillonnés, continus)
- **POT** : `threshold` (p97.5), `threshold_q` = 97,5, `window_h` = 48, `n_peaks`,
  `lam_annual`, `xi`, `sigma`, `conv`, `sigma_over_u`
- **Sortie POT** : `return_levels` (clés `1,2,5,10,20,30,50,100,200`), `ci95` (mêmes clés,
  paires `[bas, haut]`), `nboot_ok` = 2000
- **Pics** : `tp_peaks_mean`, `tp_peaks_p50`, `tp_peaks_p90`, `tp_peaks_max`
- **Conditionnels** : `tp_conditional_hs` (bandes `0-1`…`5-6`, 8 champs chacune),
  `tp_conditional_peaks` (`>= 1 m`…`>= 4 m`, 7 champs)
- **Composition Hs/Tp** : `tp_power_law` `{a, b, r, p, n}` — **c'est la clé de tout**
- **De retour** : `tp_at_return_level` (mêmes 9 clés) — ⚠️ voir **D-01**
- **Divers** : `rho_hs_tp`, `dir_pct`, `dir_pct_peaks`, `hs_by_dir`, `top_events[20]`,
  `sensitivity[20]`

**Unités (déduites, jamais écrites dans le JSON)** : `hs_*` en m, `tp_*` en s,
`dir_*`/`dm_mean` en degrés (provenance), `threshold` en m, `sigma` en m, `rho` sans
dimension, `dir_pct*` en % de temps.

**Période couverte** : 1985-01-01 → 2026-09-30, horaire, **41,73 ans** — le fichier
**n'est pas** une série de hauteurs : il ne contient **aucun échantillon temporel**,
seulement des statistiques agrégées. On ne peut donc **rien** y recalculer.

Valeurs clés (

| Site | `dist_km` | `hs_mean` | `hs_max` | `return_levels.100` | `ci95.100` |
| --- | --- | --- | --- | --- | --- |
| bouismail | 5,0654 | 0,6878 | 6,4310 | **6,2691** | [5,5039 ; 6,9106] |
| alger | 2,0768 | 0,6774 | 6,4860 | 6,4658 | [5,6140 ; 7,3916] |
| arzew | 5,6905 | 0,5951 | 6,1110 | 6,1705 | [5,0586 ; 7,6090] |
| djendjen | 4,1884 | 0,9452 | 8,9060 | 8,1802 | [7,1649 ; 8,9611] |

### 1.2 `data/houle/bouismail_2024_01.nc` — 141 656 octets

| Élément | Valeur exacte |
| --- | --- |
| Producteur | CMEMS `MEDSEA_MULTIYEAR_WAV_006_012`, `MEDWAM3i`, `bulletin_type: interim` |
| Dimensions | `time = 721`, `latitude = 5`, `longitude = 5` |
| `time` | `2024-01-01T00:00` → `2024-01-31T00:00` (UTC), pas de 3600 s |
| Durée réelle | **30 jours pleins + le seul instant 31/01 00:00** — soit **720 intervalles horaires**, pas 744 |
| `latitude` | 36,5625 → 36,72916 (pas 1/24°) |
| `longitude` | 2,62500 → 2,79167 (pas 1/24°) |
| `VHM0` | Hm0, m, `scale_factor` 0,001, `_FillValue` −32767 |
| `VTPK` | Tp, s, même encodage |
| `VMDR` | direction de provenance, degrés, `scale_factor` 0,01, `add_offset` 180 |

⚠️ **La grille 5 × 5 n'est pas pleine** : sur 25 points, **15 sont entièrement
`_FillValue` (−32767)** et **4 lignes/colonnes partiellement**. Seuls **10 points**
portent de la donnée. Les statistiques dépendent donc du point choisi :

| Point | `hs_mean` | `hs_median` | `hs_p90` | `hs_max` | `tp_mean` | `tp_max` |
| --- | --- | --- | --- | --- | --- | --- |
| **36,6458 / 2,6250** | **0,8942** | **0,6090** | **2,2200** | **3,1770** | **6,7138** | **12,2840** |
| **36,6458 / 2,6667** *(= point du JSON)* | **0,8466** | **0,5280** | **2,1880** | **3,1850** | **6,6185** | **11,1670** |

**C'est le cœur du constat D-06 ci-dessous.**

### 1.3 `data/clash/clash_clean.csv` — 2 149 213 octets

| Élément | Valeur exacte |
| --- | --- |
| Lignes | **8 865** (= 1 en-tête + **8 864** essais) ✅ |
| Colonnes | **33**, sans aucune colonne de stabilité (`Sd`, `Dn50`, `N`) |
| `Name` | identifiant `NNN-MMM` |
| `Reference` | entier (158 valeurs distinctes) |
| Unités | **modèle réduit** : `Hm0` médian ≈ 0,128 m, `h` ≈ 0,64 m, `Tp` ≈ 1,7 s |
| `q` | débit de dépassement, **m³/s/m** (valeurs 2×10⁻⁹ → 1,65×10⁻¹) |
| Filtrage | `clash_clean_report.json` : `total_read` 10 532, `kept` 8 864, `dropped` 1 668 |

Le fichier est **propre et traçable** : `clash_clean_report.json` documente les quatre
raisons d'écartement et leurs comptes, qui **somment exactement** (1 070 + 473 + 105 + 20 = 1 668).

---

## 2. Constats

### D-01 — `Tp` de période de retour : une régression présentée comme une mesure
**Fichier :** `crates/domain/examples/cas_digue.rs:9` (et `:51`), `crates/domain/src/donnees.rs:22`, `crates/app/src/vues.rs:745-758`
**Sévérité : BLOQUANT**
**Valeur incriminée :** `tp_at_return_level.100 = 11,0864 s`, publié comme
« `[C]` `tp_at_return_level.100` — période de pic **au niveau de retour** », puis
converti en `Tm-1,0 = 10,01 s` qui pilote `ξ`, `q` **et** Van der Meer.

**Ce que la source donne :** le champ existe bien, mais il est **entièrement
recalculable** depuis `tp_power_law`. Vérification faite sur les **quatre** sites et
les **neuf** périodes de retour :

```text
bouismail   a=6,7816 b=0,2678 r=0,4337  r²=0,188  max|tp_at_RL − a·Hs^b| = 0,00e+00
alger       a=7,7913 b=0,2938 r=0,4627  r²=0,214  max|...| = 0,00e+00
arzew       a=6,5795 b=0,3385 r=0,4929  r²=0,243  max|...| = 0,00e+00
djendjen    a=7,2977 b=0,2946 r=0,4830  r²=0,233  max|...| = 0,00e+00
```

`11,0864 = 6,7816 × 6,2691^0,2678` **à l'unité flottante près**. `tp_at_return_level`
n'est **pas une statistique conditionnelle mesurée** : c'est l'évaluation d'un
ajustement de puissance dont le coefficient de détermination est **0,19**. Autrement
dit : **81 % de la variance de `Tp` n'est pas expliquée par `Hs`**.

**Pourquoi c'est un défaut :** `cas_digue` est le seul résultat d'ingénierie du
produit. Son `Tm-1,0 = 10,01 s` sort de `11,0864 / 1,1071`, donc **entièrement** d'une
régression, pas d'une observation. Le document de recherche `L_houle_algerie_1985_2026.md:365`
le dit correctement — *« Le Tp ci-dessus est DÉDUIT de Hs par la loi de puissance. Il ne
vient pas d'une mesure conditionnelle […] son extrapolation au Hs100 est **une
hypothèse, pas un résultat**. **[LIMITE]** »* — et `:268` chiffre même l'incertitude :
**±1,5 à 2 s**. **Cette réserve a été perdue** en passant dans `cas_digue.rs:9`, où le
`[C]` a remplacé le `[LIMITE]`. L'écart de ±1,5 s sur `Tp` déplace `Tm-1,0` de 10,01 à
entre 8,66 et 11,37 s, et `q` d'un facteur supérieur à 2.

**Correction proposée :**
1. Renommer le champ `tp_at_return_level` en **`tp_power_law_at_return_level`** dans
   `extremes_results.json` (ou, à défaut, l'exposer sous ce nom dans `donnees.rs`), pour
   que le nom porte la méthode.
2. Marquer la valeur `[NV]` dans `cas_digue.rs:9` et dans `vues.rs`, avec la formule
   `Tp = a·Hs^b` et `r²` affichés à côté du chiffre.
3. Afficher les bornes de l'incertitude `±1,5–2 s` (documentées) et propager les **deux
   bords** dans `q` — comme cela a été fait pour `hm0_ic95`.
4. Ajouter un test d'identité : `tp_at_return_level[T] == a*hs[T]^b` doit réussir, avec
   un message qui dit *« cette valeur est une régression, pas une mesure »*.

---

### D-02 — `Hs100 = 7,03 m` n'existe dans aucun fichier du dépôt
**Fichier :** `docs/REFERENCE.md:486-493`, `docs/PLAN_VV.md:120` (exigence F-08), `docs/PROJET.md:227`, `docs/PLAN_TEST_BASSIN.md:111-119`, `docs/AUDIT_ARCHITECTURE.md:124`, `docs/SPEC_DOMAINE.md:27`, `crates/domain/src/lib.rs:14`
**Sévérité : BLOQUANT**
**Valeur incriminée :** `Hs₁ = 4,74 · Hs₁₀ = 6,06 · Hs₃₀ = 6,56 · Hs₁₀₀ = **7,03** m`, publiés comme `[V]` — « **Bou-Ismail, POT sur 29 ans** ».

**Ce que la source donne :** recherche exhaustive dans les **deux** fichiers de données :

| Fichier / champ | T=1 | T=10 | T=30 | T=100 |
| --- | --- | --- | --- | --- |
| `extremes_results.json` → `bouismail.return_levels` | 4,0792 | 5,3334 | 5,8141 | **6,2691** |
| `bouismail_profiles.json` → `cote_36.646_2.667.rl` | 4,0792 | 5,3334 | 5,8141 | 6,2691 |
| `bouismail_profiles.json` → `large_36.729_2.667.rl` | 4,6749 | 6,0445 | 6,5665 | **7,0588** |
| `bouismail_profiles.json` → `large_36.729_2.625.rl` | 4,6976 | 6,0748 | 6,6019 | **7,1003** |
| **Valeur publiée** | **4,74** | **6,06** | **6,56** | **7,03** |

**Aucun champ ne vaut 7,03.** Les valeurs les plus proches sont 7,0588 et 7,1003 — un
écart de 0,4 % et 1,0 %. Le `7,03` est donc une valeur **bibliographique externe**
(`C_formules_et_validation.md:995`, POT 29 ans, 1992-2020, source non citée
nominativement), que `REFERENCE.md` présente comme `[V]` **sans URL**, alors que sa
propre convention (`REFERENCE.md:10`) exige une URL pour `[V]`.

**Pourquoi c'est un défaut :**
1. **F-08 devient infalsifiable.** L'exigence `PLAN_VV.md:120` est *« comparer à
   `Hs100 = 7,03 m` documenté `[V]` — écart `< 10 %` »*. Le code produit `6,2691`, soit
   **−10,8 %** d'écart — **il échoue à son propre critère**. L'exigence est satisfaite
   seulement si l'on ne vérifie pas, ce qui est exactement le mode d'échec que cet
   audit combat.
2. **`ETAT.md:594` fabrique une explication.** Il affirme *« La bibliographie
   (`Hs100 = 7,03 m`) mesure le point au LARGE (11,1 km) »* et *« `6,269` et `7,03`
   sont toutes deux justes — elles ne parlent pas du même point »*. Or le calcul
   **réel** au large donne **7,0588**, pas 7,03. L'explication est plausible mais la
   valeur qu'elle explique est **arrondie sans le dire** (7,0588 → 7,03 : −0,4 %) et
   attribuée à une analyse de 29 ans qui n'est pas la nôtre.
3. `REFERENCE.md:486` écrit **« POT sur 29 ans »** alors que nos fichiers couvrent
   **41,73 ans**. Deux jeux de données différents sont cités sous le même titre
   « Bou-Ismail ».

**Correction proposée :**
1. Dans `REFERENCE.md §9`, scinder la section en deux : *(a)* « **Référence
   bibliographique** — POT 29 ans, 1992-2020 » avec sa citation complète et son URL,
   statut `[V]` **tenu** ; *(b)* « **Notre calcul** — `data/houle/extremes_results.json`,
   POT 41,73 ans », avec `4,08 / 5,33 / 5,81 / 6,27` **à la côte** et
   `4,67 / 6,04 / 6,57 / 7,06` **au large** (`bouismail_profiles.json`), statut `[C]`.
2. **Réécrire F-08** (`PLAN_VV.md:120`) pour comparer à **7,0588** (le champ réel) et non
   à 7,03 ; ou mieux, à `return_levels.100 = 6,2691` du point côtier, avec un critère
   qui porte sur la valeur du **même point**.
3. Corriger `ETAT.md:594-597` : remplacer `7,03` par `7,06` et nommer le fichier
   (`bouismail_profiles.json`, clé `large_36.729_2.667`).

---

### D-03 — `Tp = 8,51 s` attribué à « une mesure » de `bouismail_2024_01.nc` : c'est Arzew
**Fichier :** `docs/ETAT.md:3086` (récit de F-10), cité aussi dans `docs/recherche/L_houle_algerie_1985_2026.md:331`
**Sévérité : MAJEUR**
**Valeur incriminée :** `| Tp | 8,5 s | [C] mesure bouismail_2024_01.nc : Hs ≥ 2 m → Tp moyen 8,51 s |`

**Ce que la source donne :** cette valeur a **deux** défauts cumulés.
1. **Mauvais site.** `arzew.tp_peaks_mean = 8,5068` — c'est la seule valeur du JSON qui
   arrondit à 8,51. La valeur appartient à **Arzew**, pas à Bou-Ismail.
2. **Mauvais fichier.** Même pour Arzew, `tp_peaks_mean` vient de
   `extremes_results.json` (moyenne sur les **575 pointes POT**), **pas** du `.nc` de
   janvier 2024. Le `.nc` ne contient **aucun** `8,51`, à **aucun** de ses 10 points
   valides. Moyenne de `Tp` pour `Hs ≥ 2 m` dans le `.nc` :

   | Point `.nc` | n(Hs ≥ 2 m) | `tp_mean` sur Hs ≥ 2 m |
   | --- | --- | --- |
   | 36,6458 / 2,6250 | 91 | **8,4434** |
   | 36,6458 / 2,6667 | 87 | **8,3826** |

   Aucun n'est 8,51. **La mention « mesure bouismail_2024_01.nc » est fausse sur les
   deux tableaux.**

**Pourquoi c'est un défaut :** ce commentaire est le **récit officiel** de la faute
nº3 du projet. Il est juste sur la conclusion (« la valeur venait d'Arzew ») mais
**faux sur l'attribution du fichier**, ce qui rend la leçon trompeuse : un futur
lecteur qui veut reproduire le contrôle ouvrira le `.nc` et ne trouvera rien.

**Correction proposée :** réécrire `ETAT.md:3086` :

```text
| Tp | 8,51 s | [C] arzew.tp_peaks_mean = 8,5068 — MAUVAIS SITE **et** mauvais champ.
|    |        | Rien à voir avec bouismail_2024_01.nc : au point côtier, Tp(Hs≥2m) = 8,4434 s. |
```

Et ajouter un test qui refuse que `cas_digue` ou `vues.rs` lise `tp_peaks_mean` d'un
autre site que celui demandé.

---

### D-04 — `Tm-1,0 = 7,68 s` : toujours cité comme `[C]` dans `ETAT.md` et dans deux tests
**Fichier :** `docs/ETAT.md:462` et `:568` ; `crates/physics/src/stabilite.rs:911` ; `crates/domain/src/calcul.rs:1172` ; `crates/physics/tests/verification_croisee.rs:42,46,180-181,210` ; `crates/app/src/apercu.rs:338,392`
**Sévérité : MAJEUR**
*(Ne pas confondre avec le cas déjà corrigé de `cas_digue.rs` — ce constat porte sur les
**autres** occurrences, qui n'ont pas été nettoyées.)*

**Valeur incriminée :** `Tm-1,0 = 7,68 s [C] Tp = 8,5 s mesuré en 2024`.

**Ce que la source donne :** aucune. `7,68` n'est dans **aucun** champ de
`extremes_results.json`, de `bouismail_profiles.json` ni du `.nc`. Le budget arithmétique
de la fabrication est exactement reconstituable :

```text
8,5068 (arzew.tp_peaks_mean) / 1,1071 (rapport JONSWAP) = 7,6838  →  arrondi 7,68
```

Le `cas_digue.rs` a retiré sa valeur (round 76), mais :
- `ETAT.md:462` l'écrit encore avec le marqueur **`[C]`** dans le récit §18.2 ;
- `ETAT.md:568` la publie dans le **bloc « résultat final »** du cas de démonstration ;
- `calcul.rs:1172` et `stabilite.rs:911` la réutilisent dans des tests ;
- `verification_croisee.rs` la passe comme entrée de référence à cinq reprises.

**Pourquoi c'est un défaut :** un lecteur de `ETAT.md §23` lit `Tm-1,0 = 7,68 s [C]`
comme une valeur vérifiée pour Bou-Ismail. C'était vrai au round 44 et faux depuis le
round 76. Le document qui sert de point d'entrée (`ETAT.md:3`, « **Lis ce document en
premier** ») porte toujours la valeur que l'audit a condamnée. Et les tests continuent de
**valider** des valeurs absolues (`stabilite.rs:911` `tm: 7.68`) sur une période
qui n'appartient à aucune station.

**Correction proposée :**
1. `ETAT.md:462` et `:568` : remplacer `7,68` par `10,01`, avec la mention
   « *(corrigé au round 76 — la valeur 7,68 venait d'Arzew)* ».
2. Tests : remplacer `7.68` par `10.01` (ou par une valeur explicitement `[NV]` nommée
   `VALEUR_DE_TEST`), pour que la suite ne verrouille plus une donnée fabriquée.
3. Ajouter un test de bout en bout : `cas_digue` doit lire `tp_at_return_level` du site
   **demandé**, vérifié par un parseur qui échoue si l'ID de site diffère.

---

### D-05 — `Tm/Tm-1,0 = 0,86` : hypothèse `[NV]` fausse de 7,4 %, propagée dans Van der Meer
**Fichier :** `crates/domain/examples/cas_digue.rs:78-80` (et la même conversion dans `calcul.rs`)
**Sévérité : MAJEUR**
**Valeur incriminée :** `tm: Some(tm_minus_1_0 * 0.86)` — commenté
*« Pour JONSWAP γ=3,3 : `Tm/Tm-1,0 ≈ 0,86`. ⚠️ Conversion de commodité, PAS une donnée mesurée. »*

**Ce que la source donne :** le rapport est **mesurable** avec le code du dépôt, et il
vaut **0,9237** — pas 0,86. Intégration numérique du spectre JONSWAP normalisé :

| γ | `Tm/Tm-1,0` |
| --- | --- |
| 1,0 (PM pur) | **0,9004** |
| 2,0 | 0,9127 |
| **3,3 (défaut du projet)** | **0,9237** |
| 7,0 | 0,9423 |

Le module `spectre` sait déjà calculer ce rapport (il expose
`rapport_tp_tm_minus_1_0()`, `ETAT.md:332` vante le fait qu'il « **mesure** au lieu de
supposer »). La conversion `* 0.86` **contredit** cette décision et **contourne** la
fonction qui existe.

**Pourquoi c'est un défaut :** `Tm` entre directement dans `ξ_m` de Van der Meer, donc
dans `Ns`, donc dans `Hs` admissible. Impact mesuré sur le cas de démonstration :

| `Tm/Tm-1,0` | `Tm` (s) | `ξm` | `Ns` | **`Hs` admissible** | marge |
| --- | --- | --- | --- | --- | --- |
| **0,86 (code actuel)** | 8,612 | 1,4324 | 2,26585 | **5,6080 m** | **−0,661 m** |
| **0,9237 (JONSWAP γ=3,3)** | 9,250 | 1,5385 | 2,18632 | **5,4111 m** | **−0,858 m** |

Le verdict ne bascule pas — mais **l'ouvrage est déclaré tenir 0,20 m de plus qu'il ne
tient réellement** (3,5 % de `Hs` admissible), et la marge est **sous-estimée de 30 %**.
C'est une erreur dans le sens **non conservatif**.

**Correction proposée :** remplacer `* 0.86` par un appel à
`Spectre::jonswap(hs, 1.0/tp, 3.3)?.rapport_tp_tm_minus_1_0()` inversé, ou exposer
`spectre::tm_depuis_tm_minus_1_0(hs, tm_m10, gamma)`. Marquer `[C]` **uniquement**
parce que le rapport est alors calculé par le code. Ajouter un test d'identité :
`tm_depuis_tm_minus_1_0(...)` recomposé par le spectre doit redonner `Tm-1,0` à 1e-9.

---

### D-06 — `ETAT.md §3.1` publie les statistiques d'un **autre point** que celui du fichier de référence
**Fichier :** `docs/ETAT.md:56-66`
**Sévérité : MAJEUR**
**Valeur incriminée :**
```text
Hs moyen 0,89 m   Hs médian 0,61 m   Hs 90e pct 2,22 m   Hs max 3,18 m
Tp moyen 6,71 s   Tp max 12,28 s
Pire heure 2024-01-06 08:00 UTC : Hs=3,18 m, Tp=8,39 s, Dir=304°
```

**Ce que la source donne :** ces chiffres ne sont **pas** ceux du point de référence du
projet. Ils correspondent **exactement** au point **36,6458 / 2,6250**, alors que
`extremes_results.json` et `L_houle_algerie_1985_2026.md:63` retiennent
**36,6458 / 2,6667** :

| Statistique | `ETAT.md §3.1` | `.nc` @ 2,6250 | `.nc` @ 2,6667 *(= point du JSON)* |
| --- | --- | --- | --- |
| Hs moyen | 0,89 | **0,8942** ✅ | 0,8466 ✗ |
| Hs médian | 0,61 | **0,6090** ✅ | 0,5280 ✗ |
| Hs p90 | 2,22 | **2,2200** ✅ | 2,1880 ✗ |
| Hs max | 3,18 | **3,1770** ✅ | 3,1850 |
| Tp moyen | 6,71 | **6,7138** ✅ | 6,6185 ✗ |
| **Tp max** | **12,28** | **12,2840** ✅ | **11,1670** ✗ |

**Pourquoi c'est un défaut :** deux documents du dépôt décrivent le **même fichier** avec
**deux points différents**, sans jamais le dire.
`L_houle_algerie_1985_2026.md:77` affirme
*« c'est bit à bit le même dataset, au même point »* et donne
`Hs moyen 0,847 m, Hs max 3,185 m` — c'est-à-dire le point **2,6667**. `ETAT.md §3.1`
donne `0,89 / 3,18 / Tp max 12,28` — le point **2,6250**. Les deux textes sont justes,
**aucun ne nomme sa coordonnée**, et un lecteur qui les compare croit à une erreur de
calcul. Le `Dir = 304°` de `ETAT.md` est également le point 2,6250 (303,5°) ; au point
2,6667 c'est 303,2°.

C'est le même mécanisme que la faute nº3 : **une valeur juste, attribuée au mauvais
objet.**

**Correction proposée :** dans `ETAT.md §3.1`, nommer la coordonnée et choisir **un**
point unique pour tout le dépôt (le point `extremes_results.json`, 36,6458 / 2,6667, est
le bon candidat). Publier alors `0,847 / 0,528 / 2,188 / 3,185 / 6,619 / 11,167`. Un
test peut verrouiller ce choix : tout document qui cite une statistique du `.nc` doit
citer la coordonnée.

---

### D-07 — `Dn50 = 0,697409 m` : publié, testé, mais faux de `g`
**Fichier :** `docs/REFERENCE.md:397`, `crates/physics/tests/verification_documentaire.rs:267-268`, `crates/physics/examples/recalcul_reference.rs:24-25`
**Sévérité : MAJEUR**
**Valeur incriminée :** `Dn50 = 0,697409 m`

**Ce que la source donne :** le module vaut **0,697418 m**. L'écart vient de `g` :
`recalcul_reference.rs:24` et `verification_documentaire.rs:267` font tous deux
`w50 / 9.807`, alors que la constante du projet est
**`lem_physics::G = 9.80665`** (`crates/physics/src/lib.rs:33`, vérifié à l'exécution
par `cargo run -p lem-physics --example controle_dispersion`, qui imprime
`lem_physics::G = 9.80665`).

```text
M50 via G      = 898,927621 kg  →  Dn50 = (M50/2650)^⅓ = 0,697418 m   ← le module
M50 via 9,807  = 898,895539 kg  →  Dn50 =               0,697409 m   ← le document
```

Le nombre **publié** (`0,697409`) est produit par le **9,807 des tests**, pas par le
`G` du module. Le module `stabilite::hudson_masse50_kg` (l.180) fait bien `w50 / G`.

**Pourquoi c'est un défaut :** le test D-06 est censé garantir « *le document ne peut
plus publier une valeur que le code ne produit pas* » (`REFERENCE.md:402-403`). Il
publie `0,697409` et **valide** `0,697409` — mais en recalculant avec une constante
différente de celle du module. **Le test mesure le document contre lui-même**, pas
contre le code. C'est exactement le défaut originel de C-03 (« un test qui répète
l'erreur ne vérifie rien », `ETAT.md:642`), reproduit à l'échelle d'un `g`.

L'écart est numériquement négligeable (1,3×10⁻⁵ relatif) **mais son existence prouve
que le filet documentaire ne file rien**. `W50 = 8815,47` est, lui, cohérent avec
`G = 9.80665` (8815,4686) : le document mélange donc **deux** `g` sur trois chiffres de
la même ligne.

**Correction proposée :**
1. `verification_documentaire.rs:267` et `recalcul_reference.rs:24` : remplacer
   `w50 / 9.807` par `w50 / lem_physics::G` (ou `hudson_masse50_kg`).
2. Republier `Dn50 = 0,697418 m` dans `REFERENCE.md:397`.
3. En `stabilite.rs`, faire de `G` la **seule** constante et refuser les littéraux
   `9.8*` par une `#![deny(clippy::approx_constant)]`-like ; au minimum, un test qui
   cherche `9.807`/`9.80665` hors de `lib.rs` et échoue s'il en trouve un.

---

### D-08 — Le `g` des exemples et tests : trois valeurs, aucune auto-déclarée
**Fichier :** `crates/physics/src/lib.rs:33` (`9.80665`), `crates/physics/examples/precision_k.rs:10` (`const G: f64 = 9.807`), `crates/physics/examples/comparer_tolerance.rs:8` (`const G: f64 = 9.807`), `crates/physics/tests/verification_documentaire.rs:267,307,310`, `crates/physics/examples/recalcul_reference.rs:24,56`
**Sévérité : MINEUR** *(à juger comme mineur isolément — mais c'est la cause racine de D-07)*

**Valeur incriminée :** `const G: f64 = 9.807;` dans deux exemples, et `9.807` en dur
dans deux fichiers de test/outil.

**Ce que la source donne :** `pub const G: f64 = 9.80665;` (`lib.rs:33`) — **une seule**
constante dans les cinq modules de physique. Les modules (`houle`, `cinematique`,
`spectre`, `eurotop`, `morison`, `stabilite`) importent tous `use crate::G;` — la
production est **cohérente**.

**Pourquoi c'est un défaut :** l'incohérence est confinée aux outils et aux tests, mais
c'est précisément là qu'elle est **silencieuse** : un exemple qui recalcule avec `9.807`
et affiche un écart de 1,3×10⁻⁵ ne fait rien remarquer, et `ETAT.md:621` cite même le
rapport `9.8066` comme **diagnostic** de bug alors que les tests utilisent `9.807`.

**Correction proposée :** supprimer les `const G` locaux, importer `lem_physics::G`
partout (`examples/` compris), et ajouter un test d'unicité : aucune occurrence de
`9.8` en littéral hors de `lib.rs:33`.

---

### D-09 — `ETAT.md §23` publie encore les chiffres d'avant le round 76
**Fichier :** `docs/ETAT.md:565-577` (et `:735`, `:877`)
**Sévérité : MAJEUR**
**Valeur incriminée :**
```text
Tm-1,0 = 7,68 s [C] Tp = 8,5 s mesuré en 2024
DÉPASSEMENT   906,5 l/s/m  [906,5 ; 1128,7]
STABILITÉ     Hs admissible 5,938 m  [5,159 ; 5,939]
houle subie 6,269 m → marge −0,331 m
```

**Ce que la source donne :** le code produit aujourd'hui, vérifié par exécution
(`cargo run -p lem-domain --example cas_digue`) :

```text
Tp = 11.09 s [C] (taux de retour) · Tm-1,0 = 10.01 s [C]
DÉPASSEMENT   306.163 l/s/m [306.16 ; 433.53] à 68 %
STABILITÉ     Hs admissible 5.608 m [5.0146 ; 5.6080] à 68 %
houle subie   6.269 m       marge -0.661 m
```

**Écarts :** `q` **×2,96**, `Hs` admissible **−0,330 m**, marge **+0,330 m**. Le verdict
(`NE TIENT PAS` / `NE TIENT PAS`) est inchangé — c'est le seul point qui sauve le
document.

**Pourquoi c'est un défaut :** `ETAT.md:3` se présente comme « le point d'entrée, à lire
en premier ». Le §23 s'intitule « **Le cas de démonstration — résultat final** » : rien
n'indique qu'il est périmé. Le §120 (round 76) donne bien les nouveaux chiffres
(`306,2 / 5,608 / −0,661`), mais **le §23 n'a jamais été retiré ni daté comme
obsolète** — le lecteur qui s'arrête au §23 repart avec un `q` trois fois trop grand.
Les §735 et §877 répètent `906,5` et `−0,331` dans des tableaux d'état.

**Correction proposée :** marquer le §23 `⚠️ PÉRIMÉ — conservé pour mémoire (voir §120)`,
ou le mettre à jour. Faire de même pour les §735/§877. À terme : un test qui exécute
`cas_digue` et compare au bloc de `ETAT.md`, comme D-06 le fait pour `REFERENCE.md`.

---

### D-10 — `Hm0 = 6,269 m` présenté comme `[C]` alors que le POT n'est pas dans le dépôt
**Fichier :** `crates/domain/src/donnees.rs:22`, `:31-33`, `crates/domain/examples/cas_digue.rs:7`
**Sévérité : MINEUR** *(déjà signalé comme MAJEUR dans `AUDIT_FINAL_12_NOV.md` F-10 — je le maintiens en MINEUR car le motif `[C]` est documenté, mais l'étiquette reste fausse)*

**Valeur incriminée :** `Hm0 = 6,269 m` marqué `[C]` (« calculé et testé »).

**Ce que la source donne :** `bouismail.return_levels.100 = 6,2690984548775335` — la
valeur est **exactement** dans le fichier ✅. Mais le **calcul** qui l'a produite
(ajustement GPD, bootstrap 2000) **n'est pas dans le dépôt** : `donnees.rs:31-33` écrit
lui-même *« Il ne calcule rien. Il lit un fichier produit par un autre outil »*. Le test
`hs100_bouismail_est_celle_de_la_demo` (`:800-817`) ne fait que **relire le JSON**.

**Pourquoi c'est un défaut :** `REFERENCE.md:12` définit `[C]` comme « reproduit par du
code du dépôt, **avec le test qui le prouve** ». Aucun test ne reproduit le chiffre. En
revanche la **traçabilité** est bonne : le fichier contient la valeur, le site, les
années, les pics, le seuil, l'IC. Le défaut est d'étiquette, pas de valeur.

**Correction proposée :** introduire une cinquième marque **`[F]` — lu dans un fichier de
données versionné**, qui est plus honnête que `[C]` et plus fort que `[NV]`. La réserver
aux champs de `data/`. Y ranger `return_levels`, `ci95`, `n_peaks`, `threshold`,
`dist_km`. Garder `[C]` pour ce que le dépôt recalcule.

---

### D-11 — `dist_km = 5,07 km` : exposé avec une précision que rien ne justifie
**Fichier :** `crates/domain/src/donnees.rs:113-125` (`provenance()`), `docs/ETAT.md:594`
**Sévérité : MINEUR**

**Valeur incriminée :** `point de grille à 5,07 km de la côte` — affiché avec 2 décimales.

**Ce que la source donne :** `bouismail.point.dist_km = 5,065356747018722`. La valeur
est bien dans le fichier ✅, mais sa **méthode de calcul est inconnue** : aucun code du
dépôt ne la produit, aucun champ ne dit de quelle côte (Digital Earth ? tracé manuel ?)
ni de quel niveau de référence il s'agit. La précision du mètre (5,0654 km) dépasse
largement celle de la grille CMEMS (1/24° ≈ 4,2 km).

**Pourquoi c'est un défaut :** un texte de provenance à 2 décimales **affirme** une
précision que la donnée n'a pas. C'est un mensonge par formatage — moins grave que les
précédents, mais du même genre.

**Correction proposée :** afficher `≈ 5,1 km` et documenter la méthode, ou marquer le
champ `[NV]` jusqu'à ce que le calcul soit dans le dépôt.

---

### D-12 — `ETAT.md:3014` : `Tm = 6,60 s` déduit de la valeur fabriquée `7,68`
**Fichier :** `docs/ETAT.md:3014`
**Sévérité : MINEUR**

**Valeur incriminée :** *« `cas_digue` utilise `Tm = 6,60 s`, déduit de `Tm-1,0 = 7,68 s` par le rapport… »*

**Ce que la source donne :** `7,68 × 0,86 = 6,6048` — l'arithmétique est juste, mais la
**base est fabriquée** (D-04). Le code actuel utilise `Tm = 8,612 s` (D-05).

**Pourquoi c'est un défaut :** la phrase décrit le code actuel en citant une valeur
qu'il n'utilise plus, et une valeur d'entrée qui n'existe nulle part.

**Correction proposée :** après D-04 et D-05, réécrire avec `Tm-1,0 = 10,01 s` et `Tm`
calculé par le spectre.

---

### D-13 — La `Tp` du tableau `_report.txt` s'appelle `Tp_puissance` mais n'est pas signalée comme telle dans le dépôt
**Fichier :** `data/houle/_report.txt` (8ᵉ colonne des tables de retour), `docs/ETAT.md:599-601`
**Sévérité : MINEUR**

**Valeur incriminée :** colonne `Tp_puissance` = `9,88 / 10,62 / 10,86 / 11,09 s`.

**Ce que la source donne :** le rapport généré est **honnête** : la colonne s'appelle
`Tp_puissance` et la ligne suivante dit `Relation Tp-Hs sur pointes (puissance) :
Tp = 6.7816 * Hs^0.2678 r=0.434`. La **provenance de la méthode est donc dans le
fichier** ✅.

**Pourquoi c'est un défaut :** le nom de la colonne est le seul porteur de
l'information, et il a été perdu au passage dans `cas_digue.rs`, qui lit le champ JSON
`tp_at_return_level` — dont le nom, lui, **ne dit pas** qu'il est une puissance (D-01).
`ETAT.md:599` écrit même *« Le `Tp` associé est maintenant disponible (§5.4 du
rapport) »*, présentant comme « disponible » ce qui est « extrapolé ».

**Correction proposée :** même correction que D-01 — le nom du champ JSON et le nom de
la clé Rust doivent porter `puissance`/`power_law`.

---

### D-14 — `L_houle:77` et `ETAT §3.1` citent deux points différents pour le même fichier
**Fichier :** `docs/recherche/L_houle_algerie_1985_2026.md:77` vs `docs/ETAT.md:56-66`
**Sévérité :** *(fusionné avec D-06 pour la description ; voir D-06)*

### D-15 — `REFERENCE.md` publie une `Tp` de retour sans le dire
**Fichier :** `docs/REFERENCE.md:497-499`
**Sévérité : MINEUR**

**Valeur incriminée :** *« ⚠️ Le `Tp` associé à ces `Hs` de retour n'a **PAS** été trouvé. C'est le trou le plus gênant […] **À combler par la réanalyse Copernicus** »*

**Ce que la source donne :** le trou **est comblé** depuis le round qui a produit
`extremes_results.json` : `tp_at_return_level` existe pour les 4 sites × 9 périodes,
et `tp_peaks_mean`, `tp_conditional_hs`, `tp_conditional_peaks` aussi. `ETAT.md:599` reconnaît même que
*« Le `Tp` associé est maintenant disponible »*.

**Pourquoi c'est un défaut :** `REFERENCE.md` est déclaré « **source de vérité du
projet** » dans ses lignes 3-4. Il affirme qu'une donnée manque alors qu'elle est
présente — et, en la déclarant manquante, il **décourage la vérification** qui aurait
révélé D-01. Un futur lecteur cherchera à combler un trou qui n'existe pas.

**Correction proposée :** réécrire §9 en pointant `tp_at_return_level` **et** sa nature
(puissance, r² = 0,19, ±1,5–2 s), en renvoyant à `L_houle` §5.1/§5.4 et à la réserve
`[LIMITE]`.

---

### D-16 — `docs/PLAN_TEST_BASSIN.md` fixe un protocole d'essai sur des valeurs périmées
**Fichier :** `docs/PLAN_TEST_BASSIN.md:111-119`
**Sévérité : MINEUR**

**Valeur incriminée :** `Hs₁ = 4,74 · Hs₁₀ = 6,06 · Hs₃₀ = 6,56 · Hs₁₀₀ = 7,03 m`, attribuées à `REFERENCE.md §9 [LU]`.

**Ce que la source donne :** mêmes valeurs que D-02 — introuvables dans les fichiers. Le
plan de bassin, qui est **la seule préparation de validation physique** du projet,
dimensionne ses états de mer sur des hauteurs qu'aucun fichier ne contient.

**Pourquoi c'est un défaut :** un essai de bassin coûte cher et ne se rejoue pas. Fixer
ses hauteurs sur `7,03` au lieu de `6,27` (le point réellement instrumenté) donne un état
de mer **12 % trop fort**.

**Correction proposée :** réécrire le tableau avec `4,08 / 5,33 / 5,81 / 6,27 m`
(point côtier) **ou** `4,67 / 6,04 / 6,57 / 7,06 m` (point large), en **nommant le
point**, et citer `data/houle/extremes_results.json`.

---

### D-17 — `verification_croisee.rs` valide avec `7.03` en entrée
**Fichier :** `crates/physics/tests/verification_croisee.rs:46`
**Sévérité : MINEUR**

**Valeur incriminée :** `(7.03, 11.09, 2.5)` dans la liste des triplets de test.

**Ce que la source donne :** `7,03` n'existe dans aucun fichier (D-02). Le test est
formellement valide — il compare deux chemins de calcul — mais il **institutionnalise**
une valeur non traçable dans la suite de tests, et il associe `11,09` (la `Tp` de
Bou-Ismail) à `7,03` (une `Hs` qui n'est pas celle de Bou-Ismail). C'est **l'erreur nº3
encodée dans le filet de sécurité**.

**Correction proposée :** remplacer par `(6.269, 11.0864, 3.0)` et nommer la constante
`TPS_BOUISMAIL_100` lue depuis le JSON, de sorte que le test casse si le fichier change.

---

### D-18 — `cas_digue` : `Hm0·g/Tp² = 0,50` qualifie une cambrure, pas le critère de Miche
**Fichier :** `crates/domain/examples/cas_digue.rs:67` et `docs/ETAT.md:3118`
**Sévérité : MINEUR**

**Valeur incriminée :** *« la cambrure `Hm0·g/Tp² = 0,50` est **élevée** : un état de mer réel serait probablement déferlé »*

**Ce que la source donne :** le calcul est exact (`6,269 × 9,80665 / 11,0864² = 0,5002`)
✅, mais `Hm0·g/Tp²` est la **cambrure non normalisée** `H/L0 × 2π`. Le critère de
déferlement de Miche, cité par le projet lui-même (`REFERENCE.md:178`), est
`H/λ ≤ 0,142·tanh(2πh/λ)` ou `k·H ≤ 0,88·tanh(k·h)`. Écrit sans le `2π`, le nombre
`0,50` n'est comparable à aucun seuil publié.

**Pourquoi c'est un défaut :** le lecteur ne peut pas vérifier l'affirmation « serait
probablement déferlé » avec le nombre donné. La conclusion est vraisemblable mais
**non démontrée par le chiffre cité**. C'est un chiffre tracé, employé hors de sa
définition.

**Correction proposée :** citer les deux nombres : `Hm0/L0 = 0,0327` (cambrure adim.)
et `Hm0/(L0)²`… puis appliquer explicitement Miche à une profondeur connue, ou remplacer
par `k·Hm0` avec `k` résolu par `houle::resoudre_k`.

---

### D-19 — Le `.nc` de 721 heures est un fichier **de démonstration**, pas de calcul
**Fichier :** `docs/ETAT.md:54`, `:59-66`
**Sévérité : MINEUR**

**Valeur incriminée :** la section « **3.1 Données réelles** — *Houle réelle téléchargée* :
`data/houle/bouismail_2024_01.nc`, **721 h valides** », suivie des statistiques du mois.

**Ce que la source donne :** le fichier contient bien 721 pas horaires, sur
**30 jours et 1 instant** (2024-01-01 00:00 → 2024-01-31 00:00). Sur ses 25 points de
grille, **10 seulement** portent de la donnée. Son `Hs` maximum (3,18 m) est **deux fois
inférieur** au `Hs100` (6,27 m) cité partout ailleurs, et sa `Tp` maximale (12,28 s) est
un **pic isolé** sur une bande WAM. Le fichier ne permet donc **aucune** statistique
d'extrême : il faudrait 41,73 ans, et c'est précisément pour cela que
`extremes_results.json` existe.

**Pourquoi c'est un défaut :** la coexistence des deux fichiers dans la même section de
« données réelles » laisse croire qu'ils sont interchangeables. Le mandat le demande
explicitement : **aucune valeur du dépôt ne prétend venir du `.nc` pour une période de
retour**. C'est exact — et c'est la seule bonne nouvelle de cet axe. Mais
`ETAT.md:54` range le `.nc` sous « **Acquis** » sans dire qu'il sert uniquement à
V2-05 (`une heure réelle : Hs 3,18 / Tp 8,39`) et au test F-07.

**Correction proposée :** renommer §3.1 en « **Fichier de démonstration (un mois)** » et
écrire noir sur blanc : *« Ce fichier ne contient qu'un mois. Il ne peut produire aucune
période de retour. Les extrêmes viennent de `extremes_results.json` (41,73 ans). »*

---

## 3. Tableau récapitulatif

| ID | Titre court | Fichier principal | Sévérité | Nature |
| --- | --- | --- | --- | --- |
| **D-01** | `Tp` de retour = régression, pas mesure | `cas_digue.rs:9` | **BLOQUANT** | composée présentée comme mesurée |
| **D-02** | `Hs100 = 7,03` dans aucun fichier | `REFERENCE.md:493`, `PLAN_VV.md:120` | **BLOQUANT** | valeur inexistante |
| **D-03** | `Tp = 8,51` = Arzew, jamais le `.nc` | `ETAT.md:3086` | MAJEUR | mauvais site **et** mauvais fichier |
| **D-04** | `Tm-1,0 = 7,68 [C]` non nettoyé | `ETAT.md:462,568` | MAJEUR | valeur inexistante |
| **D-05** | `Tm/Tm-1,0 = 0,86` faux (0,9237) | `cas_digue.rs:80` | MAJEUR | hypothèse fausse propagée |
| **D-06** | Statistiques du `.nc` sur un autre point | `ETAT.md:56-66` | MAJEUR | mauvais point |
| **D-07** | `Dn50 = 0,697409` vs `0,697418` | `REFERENCE.md:397` | MAJEUR | `g` incohérent dans le test |
| **D-08** | Trois valeurs de `g` | `examples/*`, tests | MINEUR | constante incohérente |
| **D-09** | `ETAT §23` publie `906,5 / 5,938` | `ETAT.md:565-577` | MAJEUR | valeurs périmées non datées |
| **D-10** | `[C]` sur une donnée lue, non recalculée | `donnees.rs:22` | MINEUR | étiquette fausse |
| **D-11** | `5,07 km` affiché à 2 décimales | `donnees.rs:120` | MINEUR | précision non justifiée |
| **D-12** | `Tm = 6,60 s` déduit de `7,68` | `ETAT.md:3014` | MINEUR | décrit un code inexistant |
| **D-13** | `tp_at_return_level` : nom muet | `_report.txt` | MINEUR | perte de provenance |
| **D-14** | *(fusionné avec D-06)* | — | — | — |
| **D-15** | « `Tp` de retour non trouvé » : faux | `REFERENCE.md:497` | MINEUR | doc périmée |
| **D-16** | Plan de bassin fixé sur `7,03` | `PLAN_TEST_BASSIN.md:116-119` | MINEUR | valeur inexistante |
| **D-17** | Test croisé validé avec `7,03` | `verification_croisee.rs:46` | MINEUR | erreur nº3 encodée |
| **D-18** | `Hm0·g/Tp² = 0,50` hors définition | `cas_digue.rs:67` | MINEUR | chiffre tracé, mal employé |
| **D-19** | `.nc` de 30 jours rangé sous « acquis » | `ETAT.md:54` | MINEUR | portée surestimée |

**Total : 19 constats** (D-14 fusionné avec D-06 — 18 constats distincts).

### Décompte par sévérité

| Sévérité | Nombre | IDs |
| --- | --- | --- |
| **BLOQUANT** | **2** | D-01, D-02 |
| **MAJEUR** | **6** | D-03, D-04, D-05, D-06, D-07, D-09 |
| **MINEUR** | **10** | D-08, D-10, D-11, D-12, D-13, D-15, D-16, D-17, D-18, D-19 |
| *(fusionné)* | *1* | D-14 → D-06 |
| **TOTAL** | **18 distincts** | |

### Décompte par nature du défaut

| Nature | Nombre | IDs |
| --- | --- | --- |
| Valeur **inexistante** dans toute source | 4 | D-02, D-04, D-16, D-17 |
| Valeur existante mais **d'un autre site** | 1 | D-03 |
| Valeur existante mais **d'un autre champ** | 2 | D-01, D-13 |
| Valeur existante mais **d'un autre point de grille** | 1 | D-06 |
| Valeur **composée** présentée comme mesurée | 2 | D-01, D-05 |
| **Arrondie / convertie** sans le dire | 2 | D-02, D-11 |
| **Constante incohérente** (`g`) | 2 | D-07, D-08 |
| **Document périmé** non daté comme tel | 4 | D-09, D-12, D-15, D-19 |
| **Étiquette de statut** fausse | 2 | D-10, D-18 |

---

## 4. Ce que cet audit **confirme** comme traçable

Il serait malhonnête de ne livrer que des défauts. Les valeurs suivantes sont
**exactes, reproduites au chiffre près** :

| Valeur | Fichier:ligne | Vérification |
| --- | --- | --- |
| `Hs100 = 6,2691 m` (bouismail) | `cas_digue.rs:75` | `return_levels.100 = 6,2690984548775335` ✅ |
| `IC95 [5,50 ; 6,91]` | `cas_digue.rs:97` | `ci95.100 = [5,5038536683681105, 6,9106342405987125]` ✅ |
| `POT 41,73 ans · 542 pics · seuil 2,17 m` | `donnees.rs:120` | `n_years=41,7336`, `n_peaks=542`, `threshold=2,174` ✅ |
| `1 463 348 enregistrements` | `ETAT.md:1634` | 4 × 365 837 ✅ |
| 4 sites : `alger`, `arzew`, `djendjen` (`Hs100`, IC95, `dist_km`) | `ETAT.md:587-592` | ✅ aux 3 décimales |
| `W50 = 8815,47 N` | `REFERENCE.md:396` | `G=9.80665` → 8815,4686 ✅ |
| `M50 = 898,90 kg` | `REFERENCE.md:397` | ✅ (arrondi) |
| `ξm = 2,885159` | `REFERENCE.md:399` | recalcul indépendant avec `G=9.80665` ✅ |
| `Ns = 1,596509`, `Hs adm. = 2,634240 m` | `REFERENCE.md:399-400` | recalcul indépendant ✅ |
| `ξcr = 3,768` → branche **déferlante** | `REFERENCE.md:399` | `(6,2/1,0)·0,4^0,31·√0,5` ^(1/0,9) = 3,7681 ✅ |
| CLASH : `6 057` lignes, biais `−0,0205`, dispersion `1,2324`, `67,8 %` | `ETAT.md:1724-1727` | `cargo run -p lem-domain --example validation_clash` reproduit ✅ |
| CLASH : `8 864` essais, `158` références | `ETAT.md:495` | `clash_clean_report.json` ✅ |
| `Hs = 3,18 / Tp = 8,39 / Dir = 304°` (janvier 2024) | `ETAT.md:62` | point 36,6458/2,6250 → 3,177/8,39/303,5 ✅ *(voir D-06 pour le point)* |
| `Tp = 11,0864 s` **existe** dans `tp_at_return_level.100` | `cas_digue.rs:51` | ✅ — le défaut est sa **nature**, pas son existence |

---

## 5. Les `.nc` de 721 heures contre les périodes de retour sur 41,73 ans

La question posée au §3 du mandat reçoit ici une réponse nette.

**1. Quelle(s) valeur(s) prétendent venir du `.nc` ?**

Une seule, et elle est **fausse** : `ETAT.md:3086` —
`| Tp | 8,5 s | [C] mesure bouismail_2024_01.nc : Hs ≥ 2 m → Tp moyen 8,51 s |` (D-03).
Toutes les autres mentions du `.nc` sont **exactes** :
- `ETAT.md:62` — le pire instant (`3,18 m / 8,39 s / 304°`) ✅ ;
- `ETAT.md:207`, test V2-05 — `Hs 3,18 m, Tp 8,39 s` ✅ ;
- `L_houle:70-77` — comparaison au même point de la série longue ✅.

**2. Est-ce cohérent avec 721 heures ?**

Le fichier contient **30 jours et 1 instant**. Sa `Hs` maximale (3,18 m) est
**inférieure de moitié** au `Hs100` cité partout (6,27 m). Il ne peut donc produire
**aucune** période de retour : un ajustement GPD sur 30 jours donne un seuil p97.5 à
~2,4 m et **quelques dizaines** de pointes — l'IC95 serait démesuré. `ETAT.md:54` range
pourtant ce fichier sous « **Acquis — Données réelles** » à côté de la phrase
« **Houlette réelle téléchargée** », ce qui laisse croire qu'il porte les extrêmes.
**La cohérence est assurée** : aucune période de retour ne prétend venir du `.nc`.
C'est la bonne nouvelle ; il faut la rendre **explicite** (D-19).

**3. D'où viennent `Hs1 = 4,74 · Hs10 = 6,06 · Hs30 = 6,56 · Hs100 = 7,03` offshore ?**

**D'aucun fichier du dépôt** (D-02). La chaîne de provenance complète :

1. **Origine** : `C_formules_et_validation.md:995` — *« Table 1 de la source — niveaux de
   retour H_s pour le jeu de données complet (POT, 29 ans, 1992-2020, baie de Bou-Ismail,
   45 km à l'ouest d'Alger) »*. Une **publication externe**, pas une mesure du dépôt. La
   source n'est pas nommée, l'URL n'est pas donnée, et le statut `[LU]` n'est pas dans la
   légende de `REFERENCE.md`.
2. **Promotion** : `REFERENCE.md:486` les reprend et les marque **`[V]`** —
   *« lu dans une source en ligne, **URL citée** »* — **sans URL**. La convention du
   document est violée sur la ligne elle-même.
3. **Réconciliation** : `L_houle:393` calcule le **point large** et trouve
   `4,6749 / 6,0445 / 6,5665 / 7,0588` (`bouismail_profiles.json`,
   clé `large_36.729_2.667`), et conclut *« OUI, je les retrouve depuis le point au
   large, à moins de 1,5 % »*.
4. **Simplification** : `ETAT.md:594` écrit *« La bibliographie (`Hs100 = 7,03 m`) mesure
   le point au LARGE (11,1 km) »*. C'est **presque** juste : notre calcul au large donne
   **7,06**, pas 7,03, et la publication est **indépendante** (29 ans, 1992-2020) de
   notre réanalyse (41,73 ans, 1985-2026).
5. **Institutionnalisation** : `PLAN_VV.md:120`, `PROJET.md:227`, `PLAN_TEST_BASSIN.md:119`
   et `verification_croisee.rs:46` traitent `7,03` comme une vérité du dépôt.

**Conclusion :** `7,03` est une valeur **externe, non citée, arrondie**, promue `[V]`
sans URL, puis réutilisée comme **critère d'acceptation** d'une exigence (F-08) que le
code **échoue** (−10,8 % contre un seuil de 10 %). C'est le cas le plus instructif de cet
audit : **la valeur est plausible, l'explication est plausible, et le tout est
intraçable.**

---

## 6. Les valeurs de `REFERENCE.md` (module 5) — recalcul indépendant

Recalcul fait en Python pur, sans appeler le code du dépôt, à partir des formules
publiées dans `REFERENCE.md:346` (Hudson) et `:364-370` (Van der Meer).

### Hudson — `Hs=2`, `KD=3,5`, `Δ=1,65`, `cotα=1,5`, `ρr=2650`

```text
W50 = ρr·g·H³ / (KD·Δ³·cotα) = 2650 × 9,80665 × 8 / (3,5 × 4,492125 × 1,5)
    = 8815,4686 N          → publié 8815,47   ✅
M50 = W50 / g = 898,927621 kg → publié 898,90     ✅ (arrondi)
Dn50 = (M50/2650)^⅓ = 0,697418 m → publié 0,697409  ✗  (D-07)
```

### Van der Meer — `Hs=3`, `Tm=8`, `N=3000`, `Sd=2`, `P=0,4`, `cotα=2`, `Δ=1,65`

```text
L0 = g·Tm²/2π = 9,80665 × 64 / 2π = 99,8933 m
ξm = tanα / √(Hs/L0) = 0,5 / √(3/99,8933) = 2,885159      → publié ✅
ξcr = [(cpl/cs)·P^0,31·√tanα]^(1/(P+0,5)) = [6,2·0,7518·0,7071]^(1/0,9) = 3,7681
     ξm = 2,885 < ξcr → branche DÉFERLANTE                                ✅
Ns = cpl·P^0,18·(Sd/√N)^0,2·ξm^−0,5 = 6,2 × 0,8123 × 0,1730 × 0,5888
   = 1,596509                                                            → publié ✅
Hs adm. = Ns·Δ·Dn50 = 1,596509 × 1,65 × 1,00 = 2,634240 m                → publié ✅
```

**Verdict module 5 : 5 valeurs sur 6 exactes.** Seul `Dn50` est faux, et son écart
prouve que le test D-06 se compare à lui-même (D-07).

---

## 7. Les constantes physiques

| Constante | Où | Valeur |
| --- | --- | --- |
| **`lem_physics::G`** | `crates/physics/src/lib.rs:33` | **`9.80665`** |
| `G` local | `examples/precision_k.rs:10` | `9.807` |
| `G` local | `examples/comparer_tolerance.rs:8` | `9.807` |
| `9.807` en dur | `tests/verification_documentaire.rs:267, 307, 310` | `9.807` |
| `9.807` en dur | `examples/recalcul_reference.rs:24, 56` | `9.807` |

**Les six modules de production sont cohérents** : `houle`, `cinematique`, `spectre`,
`eurotop`, `morison`, `stabilite` font tous `use crate::G;`. **Aucun module physique
n'a de `g` propre.** C'est une bonne décision d'architecture, et elle doit être
préservée.

**L'incohérence est dans les outils et les tests**, et elle est **silencieuse** :
l'écart relatif est 3,6×10⁻⁵, trop petit pour qu'un œil le voie dans un `println!` à
2 décimales, assez grand pour que `Dn50` change à la 6ᵉ décimale (D-07) et pour que
`ETAT.md:621` cite le rapport `9.8066` comme diagnostic alors que les tests emploient
`9.807`.

**Recommandation :** `9.80665` est la valeur normale (CGPM) et doit rester la seule.
Supprimer les trois `const G` locaux, importer `lem_physics::G` partout, et ajouter un
test qui balaie `crates/` et **échoue** s'il trouve un littéral `9.8` hors de `lib.rs`.

---

## 8. Pourquoi les 260 tests n'ont rien vu — et ce qui les rendrait capables de voir

Les trois fautes historiques et les deux bloquants de cet audit partagent une
propriété : **la valeur est valide dans son type, cohérente avec ses voisines, et
d'origine inconnue.**

Les tests existants vérifient :

| Type de test | Ce qu'il garantit | Ce qu'il ne peut pas voir |
| --- | --- | --- |
| `les_periodes_de_retour_croissent` | `Hs(T)` monotone | que `Hs(100)` vienne de Bou-Ismail |
| `l_ic95_encadre_la_valeur` | l'IC contient la valeur | que la valeur soit la bonne |
| `hs100_bouismail_est_celle_de_la_demo` | relecture du JSON | **rien** : il compare le fichier à lui-même |
| D-06 | le document contient la chaîne `"2,885159"` | que `2,885159` soit la sortie du **module** |
| `verification_croisee` | deux chemins donnent le même nombre | que l'**entrée** appartienne au bon site |

**Le test qui manque est un test d'identité de provenance.** Il s'écrit en une ligne :

```rust
// Pour chaque valeur affichée comme issue des données, retrouver le champ exact.
for site in ["bouismail", "alger", "arzew", "djendjen"] {
    for t in [1, 10, 30, 100] {
        assert_eq!(extremes.site(site).hs[&t], LUE_DANS_LE_JSON[site][t],
                   "Hs{t} de {site} ne vient pas du bon champ");
    }
}
```

et, plus fort, un test d'**exclusivité** : une valeur affichée pour Bou-Ismail ne doit
apparaître dans **aucun** autre site.

```rust
assert!(!autres_sites.iter().any(|s| s.valeurs.contains(&valeur)),
        "la valeur affichée pour Bou-Ismail existe aussi dans {autre} — vérifier l'origine");
```

Ce test unique aurait attrapé **les trois fautes historiques** et **D-01, D-03, D-04,
D-06, D-17** — c'est-à-dire huit constats sur dix-huit. Il ne coûte rien : il lit un
fichier déjà versionné.

---

## 9. VERDICT

> ### **Chaque valeur affichée est-elle traçable à sa source ? — NON.**

**Non, et de façon structurée.** Ce n'est pas une collection d'accidents : c'est un
défaut de méthode.

**Ce qui marche.** Les fichiers de données sont de bonne qualité et bien documentés :
`extremes_results.json` contient 50 champs par site, explicites, cohérents entre eux ;
`clash_clean_report.json` documente son filtrage jusqu'à l'addition ; `_report.txt`
nomme honnêtement sa colonne `Tp_puissance`. Le pont `donnees.rs` lit le fichier et en
expose la provenance. Les valeurs **agrégées** (`Hs100`, IC95, `n_peaks`, `threshold`,
`dist_km`) sont exactes au chiffre près, et **quatre des cinq valeurs de référence du
module 5 sont justes**.

**Ce qui ne marche pas.** Le dépôt confond **trois choses différentes** :

1. **une valeur présente dans un fichier** — `tp_at_return_level.100 = 11,0864` ;
2. **une valeur mesurée** — ce que la mer a fait, une heure donnée ;
3. **une valeur calculée par le dépôt** — ce que le code reproduit.

`tp_at_return_level` est une **régression à r² = 0,19** ; le dépôt l'appelle « période
de pic au niveau de retour » et la marque `[C]` (D-01). `7,03` est une **publication
externe non citée**, arrondie, promue `[V]` sans URL, puis promue **critère
d'acceptation** d'une exigence que le code échoue (D-02). `8,51` est une valeur
d'**Arzew** attribuée à « une mesure de `bouismail_2024_01.nc` » (D-03). `7,68` est la
composition de cette valeur avec un rapport — et **subsiste** dans `ETAT.md` et dans
cinq tests (D-04).

**Le point le plus grave n'est pas qu'une valeur soit fausse. C'est que le mécanisme de
preuve soit circulaire.** D-06 vérifie `REFERENCE.md` contre lui-même ; D-07 prouve que
le test recalcule avec `9.807` alors que le module calcule avec `9.80665` ; `ETAT.md:568`
publie `Tm-1,0 = 7,68 [C]` dans le bloc intitulé « **résultat final** ». Un document qui
se cite lui-même et un test qui se donne raison sont **pires** qu'un document vide,
parce qu'ils produisent la confiance qui manque à la preuve.

**Ce que le prochain round doit faire**, dans cet ordre :

1. **D-01** — renommer `tp_at_return_level` → `tp_power_law_at_return_level`, marquer
   `[NV]`, publier `r²` et ±1,5 s. *Le produit repose sur ce chiffre.*
2. **D-02** — réécrire `REFERENCE.md §9` en deux blocs séparés, `[V]` sourcé et `[C]`
   calculé ; corriger F-08.
3. **Le test d'exclusivité** du §8. Il coûte une heure et ferme huit constats.
4. **D-03 / D-04 / D-09 / D-12** — nettoyer `ETAT.md` et les tests. Une valeur retirée
   d'`un` fichier et laissée dans `dix` autres est **toujours** la même erreur.
5. **D-05 / D-07 / D-08** — une seule constante `G`, un seul rapport `Tm/Tm-1,0`,
   calculé par `spectre`.

Le projet a la bonne règle au §22 de `REFERENCE.md` : *« **Aucun chiffre fabriqué.** »*
Cet audit mesure l'écart entre la règle et l'état du dépôt. Il est réel, il est chiffré,
et il est réparable.

---

*Audit de provenance — 12 novembre 2026. Aucun fichier du dépôt n'a été modifié.
Sources ouvertes : `data/houle/extremes_results.json`, `data/houle/bouismail_2024_01.nc`,
`data/houle/bouismail_profiles.json`, `data/clash/clash_clean.csv`,
`data/clash/clash_clean_report.json`. Outils exécutés : `cas_digue`, `recalcul_reference`,
`validation_clash`, `controle_dispersion`, `cargo test -p lem-physics --test verification_documentaire`.*
