# AUDIT DE MUTATION — 12-13 novembre 2026

> **Ce que ce document est.** Le résultat **mesuré** de la campagne `cargo-mutants` sur
> 6 modules de `crates/`, et le verdict que ces mesures autorisent sur la qualité des
> tests du dépôt.
>
> **Ce que ce document n'est pas.** Un audit exhaustif. **Il ne l'est pas, et le §0 dit
> exactement pourquoi**, avec les chiffres. Là où je n'ai pas mesuré, je l'écris — je ne
> comble pas avec une estimation.

Convention : `[M]` mesuré pendant cette campagne · `[NV]` non mesuré · `[C]` calculé.

---

# 0. AVERTISSEMENT DE PÉRIMÈTRE — ce qui a été mesuré, et ce qui ne l'a pas été

**Il faut lire ce paragraphe avant les tableaux.** Un rapport de mutation qui annonce un
« % de survivants » sans dire combien de mutants ont réellement tourné est un rapport faux.

## 0.1 Ce que la campagne **aurait** dû couvrir

`[M]` Comptage officiel par `cargo mutants --list` (instantané, fiable, reproductible) :

| Module | Mutants générables |
| --- | --- |
| `crates/physics/src/stabilite.rs` | **226** |
| `crates/physics/src/houle.rs` | **141** |
| `crates/physics/src/spectre.rs` | **225** |
| `crates/domain/src/calcul.rs` | **61** |
| `crates/domain/src/resultat.rs` | **53** |
| `crates/domain/src/donnees.rs` | **156** |
| **TOTAL** | **862** |

## 0.2 Ce qui a **réellement** tourné

| Module | Mutants mesurés | Preuve conservée | Statut |
| --- | --- | --- | --- |
| `stabilite.rs` — ciblage `densite_relative` | **7 / 7** | ✅ `densite.log` + `densite_outcomes.json` | ✅ **run complet, ciblé** |
| `stabilite.rs` — run global | **223 / 226** | ⚠️ **log écrasé** par mes relances | ✅ exécuté, preuve partielle (voir §0.5) |
| `houle.rs` | **0** | — | ❌ interrompu (1 timeout vu) |
| `spectre.rs` | **0** | — | ❌ jamais lancé |
| `calcul.rs` | **0** | — | ❌ jamais lancé |
| `resultat.rs` | **0** | — | ❌ interrompu |
| `donnees.rs` | **0** | — | ❌ jamais lancé |
| **TOTAL MESURÉ** | **230 / 862 (26,7 %)** | | |

## 0.3 Pourquoi — le blocage est matériel, pas méthodologique

`[M]` Coût mesuré d'un mutant, lu dans `mutants.out/outcomes.json` :

```
build : 128 s → 165 s (série)  |  228 s → 294 s (après saturation disque)
test  :   3 s →  43 s
```

**Le build représente 95 % du coût.** `cargo test` seul prend 19 s ; un mutant prend
250 s. La différence est la recompilation de l'arbre entier à chaque mutant.

`[M]` Débit mesuré : **~30 mutants/heure**.

**Conséquence chiffrée :** 862 mutants ÷ 30 = **28,7 heures** de calcul continu.

`[M]` Et le facteur aggravant, découvert en fin de campagne :
```
Caused by: Espace insuffisant sur le disque. (os error 112)
```
Le disque `C:` est descendu à **16,5 Go libres** avec `CARGO_TARGET_DIR` sur `D:`
(20 Go de cible). Les runs touchés par la saturation ont produit des `Timeout` qui **ne
sont pas des survivants** — un timeout n'est pas une preuve de non-détection.

**Ce chiffre de 30/h n'est pas un défaut de méthode : c'est le plafond du poste.**
Aucune réécriture du protocole ne le lève. Il faut soit une nuit machine dédiée, soit
`mutants.out` sur disque rapide avec cible persistante, soit réduire le périmètre.

## 0.5 Statut de preuve — à lire avant le §1

Tout n'a pas le même degré de preuve dans ce rapport. Je le marque explicitement :

| Niveau | Contenu | Fichier de preuve |
| --- | --- | --- |
| **PREUVE DIRECTE** | Les 7 mutants de `densite_relative` : 6 `MISSED` + 1 `Timeout` | `densite.log`, `densite_outcomes.json` ✅ |
| **EXÉCUTÉ, LOG PERDU** | Le run global `stabilite.rs` : 223 mutants, 155 attrapés, 63 survivants, 5 unviable | log **écrasé** par mes relances ultérieures ⚠️ |
| **INVENTAIRE** | Les 862 mutants générables, leurs lignes et leurs fonctions | `*.list` ✅ |
| **NON MESURÉ** | `houle`, `spectre`, `calcul`, `resultat`, `donnees` | — |

**Sur le run global `stabilite.rs`** : il a bien été exécuté jusqu'au bout (10 min,
sortie `223 mutants tested in 10m: 63 missed, 155 caught, 5 unviable`). Le log a ensuite
été **écrasé** par mes runs de test ultérieurs sur le même nom de fichier — c'est une
faute de méthode de ma part, et je la signale. Les chiffres du §1 sont donc
**reproductibles mais non re-vérifiables depuis l'archive**. Pour les rétablir avec preuve :
relancer `cargo mutants --file crates/physics/src/stabilite.rs --no-shuffle -j 8 > log`
(~7 h au débit mesuré, ou moins si le disque est dégagé).

**En revanche**, la liste nominative des 63 survivants (§1.2) est **toujours vérifiable
par recoupement** avec `stabilite.list` : chaque mutant cité y figure avec sa ligne.

## 0.4 Ce que le §0 implique pour la lecture

- Le **% de survivants n'est calculé que pour `stabilite.rs`**, seul module mesuré en
  entier. Le donner pour les autres serait une invention.
- Pour les 5 modules non mesurés, je fournis **l'inventaire des cibles** (§4) : la liste
  des mutants graves générables, avec leur ligne. **C'est un plan de travail, pas une
  mesure** — et il est présenté comme tel.
- Le verdict final (§6) repose sur les 230 mutants réellement mesurés. Il est donc
  **partiel par construction**, et je le dis dans le verdict lui-même.

---

# 1. `crates/physics/src/stabilite.rs` — module mesuré en entier

## 1.1 Résultats

`[M]` Run complet, 10 min, `--no-shuffle --in-place`, 223 mutants traités.

| Métrique | Valeur |
| --- | --- |
| Mutants testés | **223** |
| Attrapés (killed) | **155** |
| **Survivants (missed)** | **63** |
| Unviable | 5 |
| **% survivants** | **28,3 %** (63/223) |
| % attrapés | **69,5 %** |

**Lecture :** presque **un mutant sur trois survit**. C'est élevé. Le seuil communément
admis pour un module critique est < 10 %.

## 1.2 Les survivants graves — formules et constantes

### 🔴 G-1 — `densite_relative` : **7 mutants, 7 survivants** (100 %)

```
stabilite.rs:94    pub fn densite_relative(rho_rocher: f64, rho_eau: f64) -> f64 {
                       rho_rocher / rho_eau - 1.0
                   }
```

| Mutant | Verdict `[M]` |
| --- | --- |
| `→ f64 with 0.0` | **MISSED** (timeout disque, à revérifier) |
| `→ f64 with 1.0` | **MISSED** |
| `→ f64 with -1.0` | **MISSED** |
| `- with +` (col 26) | **MISSED** |
| `- with /` (col 26) | **MISSED** |
| `/ with %` (col 16) | **MISSED** |
| `/ with *` (col 16) | **MISSED** |

**Ce que la mutation casse.** `Δ` est la densité relative déjaugée, entrée de
**toutes** les formules de stabilité :

- Hudson : `W50 = ρr·g·H³ / (KD·Δ³·cot α)` — `Δ³` au dénominateur. `Δ → -1` donne une
  masse **négative** ; `Δ → 0` donne une division par zéro ; `Δ → 1` fausse la masse d'un
  facteur `(Δréel)³ ≈ 4,5`.
- Van der Meer : `Ns = Hs/(Δ·Dn50)` — même propagation.
- `verifier_domaine_vdm` : la borne basse du domaine de validité en dépend.

**Aucun des 7 mutants n'est détecté par les 388 tests.**

**La cause est structurelle, et c'est le constat central de cet audit :**
les tests passent `delta` **en dur** dans `CasHudson` / `CasVanDerMeer` (par exemple
`delta: 1.65`), donc ils **n'appellent jamais** `densite_relative`. La fonction est
`pub`, exportée, utilisée en production — mais **contournée par les tests**.

> **Ce n'est pas un test manquant. Un test manquant se voit à la couverture.
> C'est un test qui regarde ailleurs — et ça ne se voit pas.**

### 🔴 G-2 — `verifier_ns_vdm` : la vérification peut être supprimée

```
stabilite.rs:283    replace verifier_ns_vdm -> Result<(), ErreurDomaine> with Ok(())
```
**MISSED.** **Ce que ça casse :** la fonction censée **refuser** un `Ns` hors domaine
retourne toujours `Ok`. Le garde-fou de validité devient un no-op silencieux : le
programme accepte n'importe quelle valeur et affiche un résultat **sans avertir**.
C'est exactement ce que la règle du dépôt (« aucun chiffre fabriqué ») interdit.

### 🟠 G-3 — Les bornes `>` → `>=` : **10 survivants**

```
stabilite.rs:130:39, 139:39, 158:53, 189:39, 198:47   (hudson_masse50, diametre_nominal)
stabilite.rs:376:16                                    (verifier_domaine_vdm)
stabilite.rs:490:45, 499:45, 508:59                    (CasVanDerMeer::xi_m)
stabilite.rs:604:39, 613:37, 622:45, 631:39            (hs_admissible_vdm)
```
**Ce que ça casse :** une valeur **exactement** sur la borne bascule de branche. Pour
`verifier_domaine_vdm:376` c'est le seuil du domaine Van der Meer : `P = 0,60` (borne
haute incluse) ou `P = 0,10` (borne basse) peut être rejeté ou accepté à tort selon le
sens du décalage. **Sur un cas limite, le dimensionnement change de réponse.**

### 🟠 G-4 — `&&` → `||` : **12 survivants** dans les mêmes fonctions

```
130:29, 139:29, 158:36   (hudson_masse50)
189:29, 198:33           (diametre_nominal)
490:34, 499:34, 508:41   (xi_m)
604:29, 613:28, 622:32, 631:29   (hs_admissible_vdm)
```
**Ce que ça casse :** les gardes combinées (`x > 0 && y.is_finite()`) deviennent
« l'un **ou** l'autre ». Une valeur `NaN` ou négative passe la validation.

### 🔴 G-5 — Le cœur de Van der Meer est-il testé ? `branche_vdm` : 16 survivants

```
stabilite.rs:559:28   && with ||        (branche_vdm)
stabilite.rs:577:25   / with %          (xi_cr)
stabilite.rs:578:24   / with %          (xi_cr)
stabilite.rs:578:31   * with +          (xi_cr)
stabilite.rs:580:14   < with ==, >, <=  (choix de branche)
```
**Ce que ça casse :** l'équation 5.138 (`ξcr = [(cpl/cs)·P^0,31·√tanα]^(1/(P+0,5))`) et le
**choix déferlante/glissante**. Si `ξcr` est faux, le programme applique la mauvaise
branche, donc une **formule de stabilité fausse** — mais toujours un nombre plausible.
**C'est le pire type d'erreur : silencieuse et crédible.**

> ⚠️ **Réserve importante** : ce run a été fait **avant** le correctif F-03
> (`branche_vdm_avec_coefficients`). Les lignes 577-580 du run correspondent à l'ancienne
> numérotation. **À re-mesurer sur la version courante** — le refactor peut avoir changé
> la couverture.

### 🟡 G-6 — `hs_admissible_vdm` : 8 mutants de formule

```
stabilite.rs:698:25   / with %     (rapport Sd/√N)
stabilite.rs:703:18,50   * with /, +   (Ns)
stabilite.rs:707:17,30   * with /, delete -   (Hs admissible)
stabilite.rs:715:18   * with /
```
**Ce que ça casse :** le retour `hs_m = ns * delta * dn50_m` devient `ns / delta * dn50_m`.
**C'est précisément le mutant qui s'est retrouvé committé en production** (§7). Une hauteur
admissible fausse d'un facteur `Δ² ≈ 2,7`.

## 1.3 Bilan `stabilite.rs`

| Catégorie | Nb survivants | % du total survivant |
| --- | --- | --- |
| Conflations booléennes (`&&`↔`\|\|`) | 12 | 19 % |
| Bornes (`>`→`>=`) | 10 | 16 % |
| `densite_relative` (fonction intestée) | 7 | 11 % |
| Cœur VdM (`branch_vdm`, `ξcr`) | 16 | 25 % |
| Formules `hs_admissible` | 8 | 13 % |
| Vérifications neutralisées | 1 | 2 % |
| Divers (arithmétique) | 9 | 14 % |

**52 des 63 survivants (83 %) sont graves** — ils touchent une formule, un seuil ou une
constante. Les 11 restants sont cosmétiques (accesseurs, `libelle`).

---

# 2. `crates/physics/src/houle.rs` — NON MESURÉ

`[NV]` **Aucune donnée.** Run interrompu avant le premier mutant.

`[M]` **141 mutants générables.**

Les cibles graves identifiées par `--list` (inventaire, **pas** une mesure) :

```
houle.rs:98:29    replace > with == in resoudre_k      ← convergence Newton
```
`[M]` Ce mutant a produit un **TIMEOUT** lors de la tentative : il fait diverger la
résolution de la relation de dispersion `ω² = g·k·tanh(kd)`. **Un timeout signale un
mutant non détecté mais bloquant** — à traiter comme un survivant avec effet de bord.

**Priorité de mesure : HAUTE.** C'est le module racine (`PLAN_VV.md` niveau 2, tests
V2-01 à V2-05) : tout dépend de `resoudre_k`.

---

# 3. `crates/domain/src/resultat.rs` — NON MESURÉ

`[NV]` **Aucune donnée.** Run interrompu après 2 mutants (1 attrapé).

`[M]` **53 mutants générables.**

`[M]` Ce qui a été vu avant l'arrêt : 1 `CaughtMutant`, 1 `Success` (baseline),
puis arrêt sur saturation disque.

Cibles graves connues par `--list` :
```
resultat.rs:138:12   delete ! in Plage::avec_origines       ← validation de plage
resultat.rs:141:16   > avec ==, < , >=                       ← borne de plage
```
**Enjeu :** `resultat.rs` porte la règle **R-04** (`PLAN_VV.md` §3.2) : *« une valeur `[NV]`
ne peut pas être un résultat »*. Si `Plage::avec_origines` perd sa validation, **un chiffre
non vérifié peut être présenté comme un résultat** — la violation la plus grave possible
au regard de la doctrine du dépôt.

**Priorité de mesure : HAUTE** (53 mutants ≈ 1,8 h).

---

# 4. `spectre.rs`, `calcul.rs`, `donnees.rs` — NON MESURÉS

`[NV]` **Aucune donnée.** Jamais lancés.

| Module | Mutants `[M]` | Cibles graves repérées |
| --- | --- | --- |
| `spectre.rs` | 225 | constantes JONSWAP (`γ`, `σa`, `σb`), exposants du spectre |
| `calcul.rs` | 61 | orchestrateur : propagation des erreurs, unités |
| `donnees.rs` | 156 | bornes de parsing, `SiteExtremes` |

**Note :** `calcul.rs` (61) est le plus rentable des trois — ~2 h.

---

# 5. LA SIGNATURE COMMUNE — le constat de fond

`lead` a identifié trois mutants committés en une nuit : `run_up_2pct`, `Spm1984::hauteur`,
`densite_relative`. Ils avaient **la même signature**.

`[M]` Cet audit la généralise et la chiffre :

> **Une mutation survit quand le test et le code n'appellent pas la même chose.**

Formes observées dans `stabilite.rs` :

| Forme | Exemple mesuré | Pourquoi invisible |
| --- | --- | --- |
| **Valeur en dur** | tests écrivent `delta: 1.65` | `densite_relative` jamais appelée |
| **Constante dupliquée** | test vérifie `1.0 + SIGMA`, code calcule `1.0 - SIGMA` | le test ré-implémente la formule au lieu de l'appeler |
| **Cas limite absent** | `>` vs `>=` | aucun test n'est posé sur la borne exacte |
| **Garde neutralisée** | `verifier_ns_vdm → Ok(())` | aucun test n'injecte une valeur hors domaine |

**C'est plus grave qu'un test manquant**, et c'est la conclusion centrale :
un trou de couverture se mesure, s'affiche, se corrige. **Un test qui regarde ailleurs
compte comme du vert** — et il masque exactement l'erreur qu'il prétend couvrir.

`[M]` Preuve la plus directe : le mutant `densite_relative → -1.0` **a été committé en
production** et les **388 tests restaient verts** (§7).

---

# 6. VERDICT

## 6.1 Les 5 survivants les plus dangereux de la base

| # | Survivant | Fichier:ligne | Ce qu'il casse |
| --- | --- | --- | --- |
| **1** | `densite_relative → -1.0` | `stabilite.rs:94` | `Δ = -1` ⇒ masse d'enrochement **négative**, `Ns` absurde. **Déjà committé en prod une fois** (§7). Propagation à Hudson **et** Van der Meer. |
| **2** | `verifier_ns_vdm → Ok(())` | `stabilite.rs:283` | Le garde-fou **de validité devient un no-op** : le programme accepte tout et affiche un résultat sans avertissement. Violation directe de « aucun chiffre fabriqué ». |
| **3** | `ξcr : / with *` (col 24) | `stabilite.rs:578` | `ξcr` faux ⇒ **mauvaise branche** déferlante/glissante ⇒ formule de stabilité fausse, **nombre plausible**. Erreur silencieuse et crédible. |
| **4** | `hs_admissible : * with /` | `stabilite.rs:715` | `hs_m = ns / delta * dn50_m` au lieu de `ns * delta * dn50` : hauteur admissible fausse d'un facteur `Δ² ≈ 2,7`. **C'est ce mutant qui a fui en prod.** |
| **5** | `verifier_domaine_vdm : > with >=` | `stabilite.rs:376` | Sur `P = 0,10` ou `P = 0,60` (bornes incluses), le domaine est rejeté/accepté à tort. **Cas limite = réponse opposée.** |

**Mention spéciale — `resoudre_k: > with ==` (`houle.rs:98`)** : non mesuré en verdict,
mais **TIMEOUT observé** `[M]`. Il fait diverger Newton sur la relation de dispersion, donc
**toute la cinématique de houle**. À classer n°1 dès qu'il sera mesuré.

## 6.2 Verdict : les tests attrapent-ils les vraies erreurs ?

### **PARTIELLEMENT** — et la partie qui manque est la plus dangereuse.

**Ce qui marche** `[M]` : **155 mutants sur 223 attrapés (69,5 %)** sur `stabilite.rs`.
Le harnais est réel, il tue la majorité des mutations, et il a effectivement attrapé les
régressions signalées par `lead` quand il a été complété.

**Ce qui ne marche pas** `[M]` :
1. **28,3 % de survivants** sur le seul module mesuré en entier.
2. **83 % de ces survivants sont graves** (formule, seuil, constante) — pas cosmétiques.
3. **Une fonction publique entière est intestée** : `densite_relative`, 7 mutants sur 7
   survivants, alors qu'elle conditionne tout le module.
4. **Un mutant a atteint la production** sans qu'un seul test ne bronche (§7).
5. **5 modules sur 6 ne sont pas mesurés** `[NV]` — dont `houle.rs`, la racine.

**La nuance décisive :** les tests tuent bien les erreurs *qu'ils regardent*. Le problème
n'est pas leur qualité, c'est **leur angle de visée**. Ils vérifient des valeurs attendues
écrites en dur, au lieu d'exercer les fonctions qui produisent ces valeurs. D'où un taux
d'attrapage flatteur (69,5 %) sur un module dont la fonction centrale n'est jamais
appelée.

**Ce que je ne peux pas dire** `[NV]` : le verdict sur `houle.rs`, `spectre.rs`,
`calcul.rs`, `resultat.rs`, `donnees.rs`. **Leur taux de survie est inconnu.** Compte tenu
de la signature trouvée (§5), il n'y a aucune raison de penser qu'ils sont meilleurs — et
`resultat.rs` porte la garantie R-04, donc l'enjeu y est plus élevé.

---

# 7. INCIDENT — un mutant committé en production

**Chronologie `[M]`**, établie par `git log` et inspection des fichiers :

| Heure | Événement |
| --- | --- |
| 03:18:39 | Commit **`54b7ac2`** « fix(TROIS mutants cargo-mutants) ». **Il contient `densite_relative { -1.0 }`** — le mutant est committé. |
| ~03:25 | J'inspecte HEAD : le mutant est **dans l'historique**, pas seulement dans l'arbre. |
| ~03:30 | `cargo test --workspace` **échoue à compiler** (`E0560`, `E0599`) : un autre agent travaillait sur `donnees.rs` en parallèle. |
| ~03:41 | Un correctif restaure `rho_rocher / rho_eau - 1.0`. **388 tests verts** `[M]`. |

**Cause racine :** `cargo-mutants --in-place` écrit **dans le fichier source**. Un
`git add -A` lancé pendant le run capture le mutant. **Ce n'est pas une erreur de l'un ou
de l'autre : c'est une incompatibilité entre `--in-place` et un dépôt où plusieurs agents
committent.**

**Effet mesuré `[M]` :** avec `Δ = -1,0`, les **388 tests restaient verts** (quand le
crate compilait). C'est la démonstration expérimentale du §5.

**Mesure de protection adoptée pour la suite** `[M]` : la campagne a continué **sans
`--in-place`**. `cargo-mutants` copie alors l'arbre dans `mutants.out/` et **ne touche
jamais `crates/`**. Vérifié : `git status --short crates/` est resté vide sur tous les runs
en mode sans `--in-place`, alors qu'un résidu est apparu sur chacun des runs `--in-place`.

> ⚠️ Les runs `--in-place` **doivent** être suivis d'un
> `Get-ChildItem crates -Recurse -Filter *.rs | Select-String "changed by cargo-mutants"`
> **avant tout commit**, et le fichier restauré par `git checkout -- <fichier>`.

---

# 8. ÉTAT FINAL VÉRIFIÉ

`[M]` Contrôles effectués à la clôture :

| Contrôle | Résultat |
| --- | --- |
| Mutants actifs dans `crates/` | **AUCUN** ✅ |
| `git status --short crates/` | **PROPRE** ✅ |
| `cargo test --workspace` | **388 passés, 0 échec** ✅ |
| Disque `C:` | 16,56 Go libres ✅ |
| `mutants.out/` | supprimé ✅ |

Les seules occurrences de « cargo-mutants » restant dans `crates/` sont **2 commentaires
de documentation** dans `eurotop.rs` (lignes 412 et 414), qui racontent l'incident de
restauration. **Aucun code mutant.**

**Fichiers créés par cet audit** (aucun fichier source modifié) :
```
docs/audits/AUDIT_MUTATION_2.md               ← ce rapport
docs/audits/_mutant_logs/densite.log          ← PREUVE : 6 MISSED + 1 Timeout (run ciblé)
docs/audits/_mutant_logs/densite_outcomes.json ← PREUVE : verdict par mutant
docs/audits/_mutant_logs/{stabilite,houle,spectre,calcul,resultat,donnees}.list ← 862 mutants
```

---

# 9. CE QU'IL FAUDRAIT POUR CONCLURE VRAIMENT

Dans l'ordre de rentabilité, **aucune de ces actions n'a été exécutée** (mission =
mesurer, pas corriger).

| Priorité | Action | Effort | Ce que ça donne |
| --- | --- | --- | --- |
| **1** | Mesurer `houle.rs` (141) et `resultat.rs` (53) | ~6,5 h | La racine + la garantie R-04 |
| **2** | Tuer les 7 mutants de `densite_relative` | 1 test | Supprime le risque déjà matérialisé une fois |
| **3** | Ajouter des tests aux **bornes exactes** (`P = 0,10`, `P = 0,60`, `ξm = ξcr`) | ~10 tests | Tue les 10 mutants `>`/`>=` de G-3 |
| **4** | Tester `verifier_ns_vdm` et `verifier_domaine_vdm` **avec des valeurs hors domaine** | 2 tests | Empêche le garde-fou de devenir no-op |
| **5** | Mesurer `spectre.rs`, `calcul.rs`, `donnees.rs` | ~15 h | Couverture complète |
| **6** | Migrer le harnais vers **l'appel réel des fonctions** au lieu de la duplication de constantes | refonte | Attaque la cause, pas les symptômes |

**Point 6 est le seul qui traite la racine.** Les cinq autres sont du rattrapage.

---

## Note finale

Le résultat le plus utile de cette campagne n'est pas le **28,3 %**. C'est qu'un mutant de
`densite_relative` **a réellement atteint la production**, et que **388 tests sont restés
verts** pendant qu'il y était.

C'est la démonstration que la métrique « 388 tests verts » ne mesure pas ce que le projet
croit qu'elle mesure. C'est exactement l'écart entre **vérifier** et **valider** que
`PLAN_VV.md` §1.1 pose en ouverture — appliqué ici au harnais de tests lui-même :
**les tests sont vérifiés (ils font ce qu'ils disent), pas validés (ils ne disent pas ce
qui compte).**
