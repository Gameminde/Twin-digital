# F — Audit scientifique indépendant du crate `lem-physics`

**Date :** 12 novembre 2026
**Auditeur :** relecteur indépendant (aucun des modules audités n'a été écrit ici)
**Périmètre :** `crates/physics/src/houle.rs`, `cinematique.rs`, `erreur.rs`, `tests/verification_codage.rs`
**Commit au début de l'audit :** `63509f6` — **commit à la fin :** `9207a7e` (un tiers a commité `spectre.rs` pendant l'audit ; sans effet sur les fichiers audités, vérifié par empreinte SHA-256)

## Résumé exécutif

Le code est **physiquement juste**. Les formules sont conformes au CEM au niveau de l'arrondi machine (écart relatif mesuré **4,2·10⁻¹⁶** sur `u` et `w`, **4,5·10⁻¹⁶** sur les accélérations), la relation de dispersion est correctement inversée, et le solveur est **beaucoup plus robuste que la documentation ne le prétend** : zéro échec sur 858 cas extrêmes testés.

Le problème n'est pas dans le code. **Il est dans les tests, et il est sérieux : plusieurs des onze tests de vérification passent indifféremment que le code soit juste ou faux.**

Le score de mutation mesuré est de **22/24 = 91,7 %**, ce qui est bon. Mais deux mutants survivent, et l'un d'eux — `nombre_ursell` linéaire au lieu de quadratique — **survit à 100 % de la suite**, y compris au test V2-05 qui est censé le vérifier. J'ai vérifié qu'un test de trois lignes le tue.

Point méthodologique sur mon propre travail : deux de mes scripts d'audit contenaient des erreurs (une intégrale fausse sur V2-06, une regex de parsing qui ne lisait pas `stderr`). Je les ai corrigées et je reporte les valeurs corrigées. Le mutant « tous survivent » que j'avais obtenu au premier passage était un **artefact de mon harnais**, pas un résultat. Un audit qui ne s'audite pas lui-même ne vaut rien.

---

## 1. Relation de dispersion — résolution

### Ce qui est bon

`resoudre_k` (houle.rs:81-180) est **correct et robuste**. J'ai reproduit la régula falsi verbatim en Python indépendant et comparé à `scipy.optimize.brentq` avec `rtol=1e-15`.

**Échecs du solveur : 0 sur 858 cas**, sur une grille `T ∈ [10⁻², 10³] s × d ∈ [10⁻³, 10⁵] m`.

| Régime testé | kd atteint | Erreur relative max |
|---|---|---|
| Eau peu profonde extrême (T jusqu'à 7200 s) | 6,2·10⁻⁵ | **4,6·10⁻⁸** |
| Eau profonde extrême (d jusqu'à 10⁵ m) | 4,0·10⁷ | **2,8·10⁻¹⁶** |
| Grille du test V2-01 | 3,2·10⁻² … 1,0·10³ | conforme |

Le choix de la régula falsi plutôt que Newton est **justifié et documenté** (houle.rs:22-28). En eau profonde `tanh(kd)` sature exactement à `1.0` dès que l'argument dépasse **≈19,2** (vérifié : `tanh(19)=0.9999999999999999`, `tanh(20)=1.0`), ce qui annule la dérivée et ferait diverger Newton. Le bracket, lui, reste valide. C'est un vrai bon choix d'ingénierie.

### Défaut D-1 (mineur) — la tolérance est absolue, pas relative

`houle.rs:160` :
```rust
if f_k.abs() <= TOLERANCE_KD * cible.get_max(1.0) || (hi - lo).abs() <= TOLERANCE_KD * k.max(1.0)
```

`f_k` a la dimension de `cible = ω²/g`. Quand `cible ≪ 1` (grandes périodes), le terme `get_max(1.0)` **force un plancher absolu de 1e-14** sur une quantité de l'ordre de 10⁻⁶ ou moins, ce qui relâche la précision relative.

Conséquence mesurée — l'erreur relative sur `k` se dégrade systématiquement avec la période :

| T (s) | k∞ = ω²/g | erreur relative sur k |
|---|---|---|
| 10 | 4,03·10⁻² | 0 |
| 200 | 1,01·10⁻⁴ | 4,3·10⁻¹¹ |
| 1000 | 4,03·10⁻⁶ | 4,2·10⁻¹⁰ |
| 3600 | 3,11·10⁻⁷ | **1,5·10⁻⁸** |
| 7200 | — | **4,6·10⁻⁸** |

C'est sans conséquence pour la houle (T < 30 s donne une erreur < 10⁻¹³), mais **1,5·10⁻⁸ sur un tsunami T = 3600 s** reste en dessous du seuil que le test V2-01 prétend garantir (`< 1e-10`) — sauf que V2-01 **ne teste pas ces périodes**. Ce n'est pas un bug de houle, c'est un bug de propagande de la doc.

Correction suggérée : `f_k.abs() <= TOLERANCE_KD * cible` (relatif pur), avec un plancher sur `f64::MIN_POSITIVE` pour éviter le sous-dépassement.

### Défaut D-2 (mineur) — `facteur = 2.0` assigné sans effet

`houle.rs:150` : `facteur = 2.0;` — assignation morte. Le compilateur le signale (`warning: value assigned to facteur is never read`). Cosmétique, mais un `cargo clippy --deny warnings` le refuserait.

### Défaut D-3 (documentaire) — la doc promet un domaine qu'aucun test ne couvre

`houle.rs:54-59` et le brief annoncent un domaine `kd de 1e-6 à 1e6`. **Le test V2-01 ne couvre que `kd ∈ [3,2·10⁻² ; 1,0·10³]`** — deux décades de moins en bas, une de moins en haut. J'ai vérifié que le solveur tient sur le domaine annoncé (voir tableau ci-dessus), mais **aucun test ne le prouve**. La doc décrit une propriété vraie que la suite ne verrouille pas : dans deux ans, une régression sur les grandes périodes passera inaperçue.

---

## 2. Cinématique — comparaison au CEM

### Confrontation à la source

J'ai rendu la page **II-1-12** du PDF à 200 dpi (`pymupdf`) et lu les quatre équations sur l'image. Voici ce que dit le CEM, littéralement :

```
u  = (H/2)(gT/L) · cosh[2π(z+d)/L] / cosh(2πd/L) · cos θ     (II-1-22)
w  = (H/2)(gT/L) · sinh[2π(z+d)/L] / cosh(2πd/L) · sin θ     (II-1-23)
αx = (gπH/L) · cosh[2π(z+d)/L] / cosh(2πd/L) · sin θ         (II-1-24)
αz = −(gπH/L) · sinh[2π(z+d)/L] / cosh(2πd/L) · cos θ        (II-1-25)
```

Voici ce que code `cinematique.rs:183-200` :

```
u     = (H/2)·ω · cosh[k(z+d)] / sinh(kd) · cos θ
w     = (H/2)·ω · sinh[k(z+d)] / sinh(kd) · sin θ
du_dt = +(H/2)·ω² · cosh[k(z+d)] / sinh(kd) · sin θ
dw_dt = −(H/2)·ω² · sinh[k(z+d)] / sinh(kd) · cos θ
```

**Ce ne sont pas les mêmes écritures.** Le code utilise `ω/sinh(kd)` là où le CEM écrit `gT/L / cosh(kd)`, et `ω²/sinh(kd)` là où le CEM écrit `gπH/L / cosh(kd)`. Ce sont des **réécritures algébriquement équivalentes**, et j'ai vérifié les deux :

- `gT/L = (ω/k)·… ` : via `ω² = gk·tanh(kd)` on a `gT/L = 2πg/(k·… )`, et `(gT/L)/cosh(kd) = ω/sinh(kd)`.
- Pour les accélérations : `ω²/sinh(kd) = gk·tanh(kd)/sinh(kd) = gk/cosh(kd) = (2πg/L)/cosh(kd)`, et `gπH/L = (H/2)·(2πg/L)`. Identique.

**Vérification numérique croisée (6 cas × 6 profondeurs × 5 instants) :**

| Grandeur | Écart relatif max CEM ↔ code |
|---|---|
| `u` | **4,24·10⁻¹⁶** |
| `w` | **4,06·10⁻¹⁶** |
| `αx` ↔ `du_dt` | **4,55·10⁻¹⁶** |
| `αz` ↔ `dw_dt` | **4,72·10⁻¹⁶** |

**La cinématique est exacte.** Les signes aussi : à `θ = 0` on a `u > 0, w = 0, du/dt = 0, dw/dt < 0` — cohérent avec la prose du CEM p. II-1-12 (« The maximum positive horizontal velocity occurs when θ = 0 »). La dérivation des signes dans le commentaire (cinematique.rs:190-194) est **correcte** : `θ = kx − ωt ⇒ ∂cos θ/∂t = +ω sin θ`.

### Convention `z` — cohérente localement, ambiguë globalement

`cinematique.rs:146` vérifie `−d ≤ z ≤ 0` et documente `z` **vers le haut depuis le fond**, surface à `z = 0`, fond à `z = −d`. C'est cohérent avec `z + d` du CEM. **Bon.**

`houle.rs` est en revanche **totalement agnostique** en `z` : `resoudre_k`, `celerite_*`, `regime`, `nombre_ursell` n'ont pas besoin de `z`, c'est donc légitime. **Aucune incohérence entre les deux modules.**

### Défaut D-4 (moyen) — la convention `z` n'est pas portée par un type

C'est le vrai risque. `HouleReguliere::champ(x, z, t)` prend trois `f64` nus. Rien n'empêche d'appeler `champ(x, z_descendant, t)` avec la convention « z descend depuis la surface » utilisée ailleurs dans le projet. Le résultat serait **silencieusement faux** (et `verifier_z` accepterait `z = −5` dans les deux conventions).

Recommandation : un newtype `ZDepuisFond(f64)` et `ZDepuisSurface(f64)`, ou à défaut une fonction `z_depuis_fond(d, eta)` qui nomme la conversion. C'est exactement le genre de garde que le projet s'impose déjà avec `ErreurDomaine`.

### Statut de `MODELE_ACC` — inutilisé

`cinematique.rs:44` déclare `MODELE_ACC = "houle.cinematique.acceleration"` mais **n'est jamais référencé** : toutes les erreurs de `champ()` utilisent `MODELE_VIT` (les lignes 168). Une erreur de `z` sur un appel d'accélération est donc attribuée au modèle « vitesse ». Le compilateur le signale (`dead_code`).

---

## 3. Les tests — ce qu'ils prouvent réellement

### Méthode : mutation testing

Plutôt que de raisonner sur ce que les tests « ont l'air » de vérifier, j'ai **injecté 24 défauts** dans une copie isolée du crate (hors dépôt, à `D:\.audit_mut_physics`) et compté combien de tests cassaient pour chacun.

**Résultat : 22 mutants tués sur 24 → score de 91,7 %.**

C'est un bon score. La suite n'est pas décorative. Voici les mutants tués :

| Mutant | Tué par |
|---|---|
| `celerite_groupe → c/2` | `la_celerite_de_groupe_tend_vers_c_en_peu_profond` |
| `celerite_groupe → c` | `..._vers_c_sur_2_en_profond` |
| `celerite_groupe → c/3` | les deux (2 tests) |
| `tanh := 1` (eau profonde pure) | **4 tests** |
| `tanh(kd) := kd` (peu profond pur) | **5 tests** |
| signe `du_dt` inversé | `les_accelerations_sont_les_derivees_des_vitesses` |
| signe `dw_dt` inversé | idem |
| `w`: `sinh → cosh` | **3 tests** dont `la_vitesse_verticale_est_nulle_au_fond` |
| `u`: `cosh → sinh` | 2 tests |
| dénominateur `sinh → cosh` | `les_deux_formes_de_vitesse_coincident` |
| `z` interprété comme `z` au lieu de `z+d` | 2 tests |
| signe de `ωt` inversé | `les_accelerations_sont_les_derivees_des_vitesses` |
| signe de `u` inversé | **3 tests** |
| `ω` au lieu de `ω²` | `les_accelerations...` |
| borne basse de `z` retirée | `un_point_hors_de_l_eau_est_refuse` |
| hauteur négative acceptée | `une_hauteur_negative_est_refusee` |
| `celerite_phase = ω·k` | **3 tests** |
| phase `θ = 0.5·ωt` | 3 tests |
| `u` et `w` échangés | **5 tests** |

C'est solide. En particulier, **aucun défaut physique majeur ne survit**.

### Défaut D-5 (BLOQUANT pour la couverture) — `nombre_ursell` n'est testé par rien

**Mutant survivant M4 :** `h * L * L / (d*d*d)` → `h * L / (d*d*d)`.

**Aucun test ne le détecte.** Explication :

- Le test unitaire `houle.rs::ursell_croit_avec_la_longueur` (ligne 401) vérifie seulement que `U` **croît** avec `L`. Pour `U ∝ L²` comme pour `U ∝ L`, c'est vrai. **Ce test est structurellement incapable de distinguer les deux formes.**
- Le seul autre usage est `v2_05_cas_reel_bou_ismail` : `U = 3,604` (correct) ou `0,038` (mutant). Les deux sont `< 5` ⇒ `Theorie::Lineaire` dans les deux cas. Le mutant tombe **du même côté du seuil**.

**Donc : le nombre d'Ursell — qui pilote le choix de théorie de houle, et donc *toute* la physique en aval — n'est vérifié par aucun test.**

J'ai vérifié qu'un test de trois lignes le corrige (cas `H=1, T=6 s, d=3 m` : `U = 34,9464` correct, `1,1377` mutant — de part et d'autre du seuil 5) :

```rust
#[test]
fn nombre_ursell_valeur_absolue() {
    let k = resoudre_k(6.0, 3.0).unwrap();
    let l = longueur_onde(k);
    let u = nombre_ursell(1.0, l, 3.0);
    assert!((u - 34.9464).abs() < 0.01, "U = {} attendu 34.9464", u);
}
```
Vérifié : **passe sur le code correct, échoue sur le mutant.**

### Défaut D-6 (MINEUR) — `longueur_onde` n'a aucune référence absolue

**Mutant survivant M22 :** `TAU / k` → `PI / k` (soit `L/2`).

Aucun test ne le détecte, parce que `longueur_onde` n'est utilisé que dans des **ratios internes** (`d/L`, `L²/d³`, monotonie `L(T)`) où le facteur ½ se simplifie ou reste cohérent avec lui-même. Il n'existe aucune assertion du type « `L` vaut tant de mètres pour T et d donnés ».

Test correctif : `T = 10 s, d = 100 m ⇒ L = 156,13 m` (à recalculer à la précision voulue), assertion à 1e-3 près.

### Défaut D-7 (MINEUR) — V2-02c passe même avec une formule fausse

`v2_02c_longueur_onde_croit_avec_la_periode` vérifie la monotonie `L(T)`. Or `L = gT²/2π` (eau profonde pure, **fausse** en eau peu profonde) croît aussi strictement avec `T`. **Vérifié : le mutant `tanh := 1` passerait ce test** (même s'il est tué par d'autres). Ce test ne prouve pas que la résolution en profondeur finie fonctionne ; il l'a été dans mon run uniquement parce que d'autres tests ont attrapé le mutant.

### Défaut D-8 (MINEUR) — V2-03 a une bande d'acceptation trop large

`v2_03_celerite_de_groupe_bornee_entre_c_sur_2_et_c` accepte tout `cg/c ∈ [0,5 ; 1,0]`. Or **`cg = c/2` partout** et **`cg = c` partout** passent tous deux ce test — ce sont respectivement les mutants M1 et M2, qui ont été tués… mais par les **tests unitaires** de `houle.rs`, pas par V2-03. Ce test ne fait qu'exclure les erreurs grossières.

### Défaut D-9 (MINEUR) — V2-09 est plus faible qu'annoncé

`v2_09_amplitudes_conformes_a_la_theorie` affirme `u_max(z=0) = πH/T` à 1 %. Or cette égalité n'est **exacte qu'à `kd → ∞`**. Au cas testé (`T=10 s, d=100 m`, `kd = 4,028`), l'écart intrinsèque est de **6,3·10⁻⁴**, et la tolérance de 1 % est atteinte dès `kd ≈ 2,8`. Le test valide donc « à peu près la limite profonde », pas la limite elle-même. C'est acceptable mais **la marge de 1 % masque une erreur de forme de `tanh(kd)`** qui pourrait passer.

### Ce qui est excellent dans les tests

Deux tests méritent d'être signalés comme **remarquablement bien conçus** :

1. **V2-06 « débit sous la crête = H·c/2 »** (verification_codage.rs:279). C'est une **identité analytique exacte**, indépendante de `kd` : `∫_{-d}^{0} u dz = (H/2)·ω/sinh(kd) · sinh(kd)/k = (H/2)·c`. J'ai refait le calcul à la main (mon premier script était faux, je l'ai corrigé), puis vérifié numériquement par Simpson à 10 000 pas sur `d ∈ [0,5 ; 1000]` : **rapport 1,000000000000 partout**. Ce test dépend de la convention de `z`, du facteur `cosh/sinh` **et** de la relation de dispersion réunis. C'est le meilleur test du fichier.
2. **V2-07** corrige explicitement une erreur commise auparavant (le commentaire le dit) et verrouille que `dw/dt` est **nul au fond**. La démarche est honnête et la physique juste.

Le commentaire d'en-tête de `verification_codage.rs` (lignes 3-13), qui distingue **vérification (niveau 2)** et **validation (niveau 5)**, est juste au regard de l'ASME V&V 10. Le projet ne surestime pas ce qu'il a fait.

---

## 4. Vérification physique évidente non faite

### Manque M-1 — la condition cinématique de surface libre n'est jamais testée

La condition `w(z=0) = ∂η/∂t` est le cœur de la théorie linéaire. J'ai vérifié **analytiquement et numériquement** qu'elle est satisfaite par le code (différence `0.00e+00` sur les trois instants testés), parce que `sinh(kd)/sinh(kd) = 1` en surface. **Mais aucun test ne l'affirme.** C'est une vérification gratuite à ajouter — elle ne peut pas être fausse, et elle documente l'invariant.

### Manque M-2 — la divergence nulle n'est jamais vérifiée

Le champ d'Airy est irrotationnel : `∂u/∂x + ∂w/∂z = 0`. Le code ne calcule ni `∂u/∂x` ni `∂w/∂z`, et aucun test ne le vérifie (même par différence finie sur `u` et `w`). C'est **vérifiable depuis l'existant** par différences finies spatiales et verticales. Un champ qui violerait la continuité passerait aujourd'hui inaperçu.

### Manque M-3 — aucune comparaison à une table publiée

**Aucun test ne compare une valeur calculée à une valeur publiée** (CEM, SPM, Coastal Engineering Manual Table, ou données de laboratoire). Toute la vérification est **auto-cohérente** : le code est comparé à lui-même, ou à ses propres asymptotes. La seule exception apparente est le test `vitesse_forme_cem`, mais c'est une **réécriture de la même équation**, pas une donnée externe — le commentaire (cinematique.rs:205-210) l'admet honnêtement.

C'est le manque le plus lourd au regard du niveau 2 visé. Une table de référence de quelques points (`H`, `T`, `d`, `z`, `u`, `w`) tirée du CEM ou d'un manuel tabulé transformerait la vérification en aune.

### Manque M-4 — le passage `Hs` → `H` du nombre d'Ursell n'est pas traité

`v2_05` passe directement `Hs = 3,18 m` (une hauteur **significative**, spectrale) dans `nombre_ursell`, qui est défini pour une hauteur **monochromatique**. Selon la convention d'équivalence amplitude/hauteur retenue, `U` varie d'un facteur 2 :

| Entrée | H (m) | U | Théorie |
|---|---|---|---|
| `Hs` (actuel) | 3,1800 | 3,6042 | Linéaire |
| `Hs/√2` | 2,2486 | 2,5486 | Linéaire |

Ici les deux donnent « Linéaire », donc le test passe — mais **rien dans le code ne documente ni ne contraint ce choix**. Sur un autre cas, il change la théorie recommandée. Il faut soit documenter la convention, soit la vérifier (erreur si un `Hs` spectral est passé sans conversion explicite).

### Manque M-5 — `regime()` accepte un `L` incompatible avec le `d` fourni

`regime(d, longueur)` prend deux `f64` sans lien. Rien n'empêche `regime(10.0, L(à 20 m de profondeur))`. Vérifié : `regime(10, 88,77)` donne `d/L = 0,1127` sans aucune erreur, alors que le `L` a été calculé à 20 m. C'est un couplage d'invariants non typé — même famille de risque que D-4.

---

## 5. Ce qui est solide

Il faut le dire aussi clairement que les défauts :

- **Les formules sont exactes.** `u`, `w`, `∂u/∂t`, `∂w/∂t` correspondent au CEM (II-1-22 à II-1-25) à la précision machine, malgré une écriture réécrite. Écart mesuré : 4·10⁻¹⁶.
- **Le choix de la régula falsi est justifié**, documenté, et le raisonnement sur la saturation de `tanh` est **vrai** (j'ai vérifié le seuil exact : `tanh(20) = 1.0` en f64).
- **Le solveur est robuste** : 0 échec sur 858 cas, dont `kd` de 6·10⁻⁵ à 4·10⁷.
- **La convention `z` est correcte et documentée** dans `cinematique`, et l'absence de `z` dans `houle` est légitime, non pas une omission.
- **Le refus hors domaine est systématique** : `ErreurDomaine` nomme la formule, la grandeur, la valeur et la raison. `Provenance` distingue `[V]`, `[L]`, `[C]`, `[NV]` et interdit de présenter un `[NV]`. C'est une discipline rare et précieuse.
- **Le score de mutation de 91,7 %** est bon pour un module numérique ; les défauts physiques majeurs sont tous couverts.
- **Les commentaires d'honnêteté** (les avertissements sur les tolérances « qui reflètent la physique, pas une approximation du code » ; l'aveu que `BANDE_DEAN` est un `[NV]` ; la correction documentée de deux erreurs passées) sont une vraie qualité. Le fichier ne prétend pas savoir ce qu'il ne sait pas — sauf sur un point, D-3.

---

## Verdict

### DÉFAUTS BLOQUANTS

1. **`nombre_ursell` n'est vérifié par aucun test** (D-5). Mutant `L² → L` survit à 100 % de la suite. Or `nombre_ursell` **pilote le choix de théorie de houle**, donc toute la physique en aval (Morison, Goda, Hudson, Van der Meer). Un défaut invisible ici est exactement celui que `houle.rs:18-20` désigne comme le plus coûteux. **Correctif vérifié : 3 lignes de test.**

### DÉFAUTS MINEURS

2. **`longueur_onde` n'a aucune référence absolue** (D-6) — mutant `2π → π` survit.
3. **La convention `z` n'est pas portée par le type** (D-4) — risque d'inversion silencieuse à l'usage. `MODELE_ACC` inutilisé, toutes les erreurs attribuées à `MODELE_VIT`.
4. **Tolérance de convergence semi-absolue** (D-1) — dégrade la précision à 1,5·10⁻⁸ pour T ≥ 3600 s.
5. **La doc annonce un domaine `kd ∈ [1e-6, 1e6]` qu'aucun test ne couvre** (D-3) — le code tient, mais rien ne le verrouille.
6. **V2-02c, V2-03, V2-09 sont plus faibles qu'annoncé** (D-7, D-8, D-9).
7. **`facteur = 2.0` assigné sans effet** (D-2), signalé par le compilateur.
8. **Le passage `Hs → H` de l'Ursell n'est ni documenté ni contraint** (M-4) ; `regime(d, L)` accepte un `L` incohérent (M-5).

### CE QUI EST SOLIDE

- **Cinématique exacte** : CEM II-1-22 à II-1-25 reproduit à **4·10⁻¹⁶** près sur `u`, `w`, `αx`, `αz`, avec les bons signes et la bonne convention `z`.
- **Solveur de dispersion robuste** : 0 échec sur 858 cas, `kd` de 6·10⁻⁵ à 4·10⁷ ; choix de la régula falsi justifié et documenté.
- **Score de mutation 91,7 %** — tous les défauts physiques majeurs sont couverts par au moins un test.
- **V2-06 est un excellent test** (identité exacte `∫u dz = H·c/2`, vérifiée à `1,000000000000` sur `kd` de 0,18 à 62,9).
- **Architecture d'honnêteté** (`ErreurDomaine` + `Provenance`) appliquée avec discipline, y compris les marqueurs `[NV]` avoués.

### Trois vérifications à ajouter, par ordre de rendement

1. `nombre_ursell` sur un cas absolu discriminant (`H=1, T=6, d=3` → `U = 34,9464`). **Tue D-5.**
2. `longueur_onde` sur un cas absolu (`T=10, d=100` → `L ≈ 156,13 m`). **Tue D-6.**
3. Condition cinématique de surface `w(0) = ∂η/∂t` et divergence nulle par différences finies. **Ferme M-1 et M-2** à coût nul — ce sont des invariants que le code respecte déjà.

---

## Traçabilité

Tous les chiffres de ce rapport proviennent de scripts exécutés, archivés dans `.temp/audit/` :

| Script | Objet |
|---|---|
| `audit1.py` | solveur vs `brentq`, domaine `kd` de la grille V2-01 |
| `audit2.py` | extrêmes `kd → 0` et `kd → ∞`, tolérance absolue |
| `audit3.py` | comparaison terme à terme CEM ↔ code |
| `audit4.py` | analyse de la valeur probante de V2-05, V2-02c, V2-03 |
| `audit5.py` | résolution de l'identité V2-06 (et correction de mon erreur d'intégration) |
| `mutate2.py` | matrix de mutation, 24 mutants |
| `survivors.py` | analyse des mutants survivants |
| `kill_m4.py` | preuve que le test proposé tue M4 et passe sur le code correct |
| `audit6.py` | condition de surface, Ursell/Hs, `regime` |

**Aucun fichier de `crates/` n'a été modifié.** Le crate a été copié hors du dépôt (`D:\.audit_mut_physics`) pour la mutation testing ; les empreintes SHA-256 de `houle.rs` et `cinematique.rs` dans le dépôt sont identiques à celles relevées avant l'audit.

**Correction de mes propres erreurs :** mon premier passage de mutation annonçait 20/20 mutants survivants. C'était un bug de mon harnais (`cargo test --quiet` n'émet pas la ligne `test ... FAILED`, et je ne lisais pas `stderr`). Après correction du parseur, le vrai score est 22/24. De même, mon premier calcul de V2-06 concluait à un rapport de 3,36 ; mon intégrale était fausse (`sinh(2kd) − sinh(kd)` au lieu de `sinh(kd)`). Les deux résultats reportés ici sont les résultats corrigés.
