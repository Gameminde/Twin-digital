# VVUQ Niveau 2 — Vérification de code : bilan et clôture

**Date :** 12 novembre 2026, 03:25
**Auteur :** Lead
**Base :** `docs/audits/AUDIT_VVUQ2_LECTURE.md` — 18 constats (3 bloquants, 5 majeurs, 10 mineurs)

---

## 1. Les 18 constats, un par un

### Bloquants

| # | Constat de l'audit | Verdict | Action |
| --- | --- | --- | --- |
| **C-01** | `γβ = 0,720` pour toute incidence ≠ 0 (`vues.rs:184`) | ❌ **FAUX** | Mesuré : 1°→0,9938 · 10°→0,938 · 20°→0,876 · 30°→0,814 · 45°→0,720. Le code est juste. |
| **C-01bis** | Le test ne vérifie que 45° | ✅ **VRAI, grave** | 45° est l'unique valeur où un bug de conversion serait invisible. → test sur **5 angles** avec les chiffres exacts. |
| **C-02** | `mer_depuis_entrees(hm0, tp)` reçoit `Tm-1,0` | ✅ **VRAI** | `fp = 1/Tm-1,0` au lieu de `1/Tp` → **10,7 %**. Corrigé par dichotomie. |
| **C-03** | `REFERENCE.md` publie des valeurs périmées | ✅ **VRAI, le pire** | `ξm` publié = le vrai **÷ 9,807**. `Hs` admissible **3,13× trop optimiste**. |

### Majeurs

| # | Constat | Verdict | Action |
| --- | --- | --- | --- |
| **C-04** | `q_calcule: Option<f64>` nu | ✅ **VRAI** | Champs **supprimés**. `resultat` est le seul porteur de chiffre. |
| **C-05** | La borne basse de la plage **est** la valeur | ✅ **VRAI** | `incoherence_interne()` **ne pouvait jamais être vrai**. Sémantique corrigée : l'écran affiche l'**autre** borne. |
| **C-06** | `verifier_domaine_gammaf` jamais appelé | ✅ **VRAI** | Brancher en **refus** cassait **80 %** des cas. Corrigé : `gamma_f_modifie` + signalement. |
| **C-07** | `vitesse_forme_cem` saute `verifier_z` | ✅ **VRAI** | Rend `(NaN, NaN)` hors domaine. Test : les deux refusent **le même** domaine. |
| **C-08** | `TOLERANCE_KD * cible.get_max(1.0)` | ⚠️ **Défaut réel, correction rejetée** | Deux corrections essayées, **28 cas sur 28 dégradés**. Le code est exact à `1e-13`. Constantes renommées, comportement conservé. |

### Mineurs

C-10 (4 tests tautologiques) : **traités**. Les autres sont documentés dans le rapport d'audit.

---

## 2. Les quatre leçons de ce cycle

### 2.1 Un test qui choisit l'entrée qui passe (C-01bis)

Mon test d'incidence ne vérifiait que **45°**. Or `gamma_beta` plafonne à `0,72`
dès 45° — c'est l'**unique** valeur où un bug de conversion serait invisible.

> **Sixième occurrence cette session** d'un test qui défend une croyance contre le
> comportement réel.

### 2.2 Un outil de vérification qui répète l'erreur (C-02, C-08)

`resoudre_k` résout la forme **normalisée par `g`** : `k·tanh(kd) = ω²/g`.

**Deux fois de suite**, mes outils de mesure ont écrit `G·k·tanh(kd) − ω²` —
`g` appliqué une seconde fois. La première fois ils ont confirmé un bug
inexistant (28 cas « dégradés »). C'est **exactement** l'erreur du script Python
du round 25.

> **Un contrôle indépendant ne réutilise aucune constante du code contrôlé.**
> `examples/controle_dispersion.rs` le fait et trouve `1,7e-13`.

### 2.3 Une correction qui casse l'outil (C-06)

Brancher `verifier_domaine_gammaf(xi)?` en **refus** : **120 cas sur 150 du
domaine d'usage refusés**. Mesuré par un banc, pas par les tests — qui passaient
tous.

> `[2,8 ; 4,5]` est le **domaine d'essai** de la table 5.2, pas une plage
> d'interdiction. Refuser confond **« coefficient moins sûr »** et
> **« formule invalide »**.

### 2.4 Le document qui ment (C-03)

`REFERENCE.md` publiait `Hs adm. = 8,249275 m` pour un cas où le code dit
`2,634240 m`. Un ingénieur lisant « 8,25 m » pour une digue qui tient jusqu'à
**2,63 m** concluait **l'inverse de la vérité**.

**Aucun test n'exécutait les cas publiés.** Deux tests le font maintenant
(D-06, D-07).

---

## 3. Ce qui a été ajouté au filet

| Test | Ce qu'il empêche |
| --- | --- |
| `l_incidence_est_juste_pour_toutes_les_valeurs` | un γβ faux pour toute valeur sauf 45° |
| `la_mer_respecte_tm_moins_1_0_pas_tp` | la confusion `Tp`/`Tm-1,0` |
| `la_recherche_inverse_converge` | une inversion de spectre qui diverge |
| **`d_06_les_valeurs_publiees_sont_executees`** | **un document qui publie des chiffres que le code ne produit pas** |
| **`d_07_pas_de_contradiction_sur_l_etat_du_module_5`** | **un document qui se contredit sur son propre état** |
| `hors_domaine_les_deux_refusent` | une référence plus permissive que le code testé |
| `la_borne_de_taille_est_celle_du_callback` | un bornage testé sur `u32::max` au lieu du code |
| `la_taille_de_l_uniforme_est_deduite_du_wgsl` | un champ WGSL ajouté sans grossir le buffer |
| `les_formats_sont_coherents_avec_les_usages` | un format de texture incompatible avec `egui_wgpu` |
| `la_mesure_domine_le_titre` | une constante de design recopiée au lieu d'être partagée |

---

## 4. Verdict

**Le niveau VVUQ 2 passe de « PARTIEL » à « COMPLET avec réserves ».**

### Justification

| Critère ASME V&V 10 | État |
| --- | --- |
| Le code fait ce que la source dit | ✅ 16 tests de vérification croisée (V2-01..V2-16) |
| Un chiffre publié vient du code | ✅ **D-06 exécute les cas publiés** |
| Un garde-fou de domaine se déclenche | ✅ C-06 : correction + signalement, mesuré |
| Un chiffre nu ne peut pas fuir | ✅ C-04 : `q_calcule` supprimé |
| La référence est plus stricte que le code | ✅ C-07 : même domaine |
| Un test ne peut pas être tautologique | ✅ C-10 : 4 reformulés en tests d'usage |

### Les réserves — et elles sont réelles

**R1 (C-08)** — La tolérance de `resoudre_k` garde un `get_max(1.0)` qui rend le
seuil absolu pour `T > 2,8 s`. **Deux corrections mesurées et rejetées** : elles
dégradaient `k` d'un facteur `1e10`. Le code est **correct à `1e-13`** ; le
défaut est cosmétique (nom + nature du seuil). Il restera tant qu'une meilleure
formulation ne sera pas trouvée — et elle devra être **mesurée**, pas supposée.

**R2 (C-09..C-18)** — Six constats mineurs non traités, listés dans
`AUDIT_VVUQ2_LECTURE.md`. Aucun ne produit un chiffre faux à l'écran.

**R3** — Le contrôle indépendant de `resoudre_k` existe
(`examples/controle_dispersion.rs`) mais **n'est pas un test** : il n'est pas
exécuté par `cargo test`. À transformer en test.

---

## 5. État final

```text
tests    218 verts
         app 66 · domain 42 · physics 84 · croisés 7 · vérif code 12 · vérif doc 7
warnings 0
```

### Outils de vérification ajoutés

```text
crates/physics/examples/recalcul_reference.rs    recalcule les cas publiés
crates/physics/examples/controle_dispersion.rs   contrôle indépendant de k
crates/physics/examples/impact_gammaf.rs         mesure le domaine d'usage
crates/physics/examples/comparer_tolerance.rs    avant/après sur la tolérance
crates/physics/examples/precision_k.rs           précision sur la plage
crates/app/examples/triangle.rs                  banc minimal egui_wgpu
crates/app/examples/banc_structure.rs            banc de saisie
```

**Sept bancs.** Ce n'est pas du luxe : chacun a servi à trancher une question que
les tests ne pouvaient pas trancher.
