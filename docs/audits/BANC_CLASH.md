# Banc de validation CLASH — première mesure de terrain du projet

**Date :** 12 novembre 2026, round 51
**Auteur :** Lead
**Outil :** `cargo run -p lem-domain --example validation_clash`

---

## 1. Le contexte, et ce que le goal disait

Le goal affirmait :

> *« CLASH est une base de DÉPASSEMENT. Prédire `Sd` depuis CLASH est IMPOSSIBLE. »*
> *« NE PAS réentraîner sur CLASH. Deltares expose déjà XGB-Overtopping… le LEM ne doit pas le réinventer — il doit l'appeler. »*

Le premier point est **vrai** : il n'y a ni `Sd` ni `Dn50`.

Mais la conclusion en tirait que CLASH était inutilisable. **Mesure faite : c'est faux.**

---

## 2. Ce que contient réellement `clash_clean.csv`

**8 864 lignes, 30 colonnes.** Vérifié le 12/11/2026 :

| Colonne | n | min | max | médiane |
| --- | --- | --- | --- | --- |
| `Hm0_deep` | 8 446 | 0,026 m | 1,80 m | 0,128 m |
| `Hm0_toe` | 8 864 | 0,017 m | 1,80 m | 0,115 m |
| `Tmm10_toe` | 8 864 | — | — | — |
| `h_deep` | 8 864 | 0,113 m | 6,67 m | 0,640 m |
| `Tp_deep` | 8 495 | 0,727 s | 15 s | 1,71 s |
| `cotad` | 7 125 non nuls | 0 | 7,07 | **2,00** |
| `Rc` | 8 779 non nuls | 0 | 2,50 m | 0,140 m |
| `gf` | 8 854 | 0,33 | 1,00 | — |
| `q` | 8 864 | 2,0e-9 | 0,165 m³/s/m | 4,0e-5 |

**Les 8 864 lignes ont TOUT ce qu'EurOtop 5.10 demande** : `Hm0_toe`,
`Tmm10_toe`, `cotad`, `Rc`, `gf`, `q`.

### ⚠️ C'est du MODÈLE RÉDUIT

`Hm0` médian de **12,8 cm**, profondeur médiane de **64 cm**, `Tp` médian de
**1,7 s** : échelle typique 1:100 à 1:20.

**Ce n'est pas un obstacle** : EurOtop est **invariant d'échelle** (similarité de
Froude). `q/√(g·Hm0³)` ne dépend que de rapports. La comparaison directe est
légitime.

---

## 3. Le résultat, et il n'est pas bon

```text
lignes utilisées : 6 057
lignes ignorées  : 2 807

biais      log10(q_pred/q_mesure) = −0,0205   (×0,95)
dispersion                        =  1,2324 décades  (facteur ×17,1)
dans un facteur 10                = 67,8 %
```

### Ce qui est bon

**Le biais global est nul : `×0,95`.** Le code **n'est pas décalé**. EurOtop 5.10
tel qu'implémenté ne surestime ni ne sous-estime systématiquement.

### Ce qui est mauvais

**La dispersion est `1,23` décade. La littérature annonce `0,52`** (Pullen et al.
2018, Table 1). **L'écart est 2,4× plus grand que publié.**

Et seulement **67,8 %** des essais tombent dans un facteur 10 — la note de
recherche `J_ml_stabilite_2026.md` annonçait 90 %.

### Les biais par installation

| Référence | n | Biais moyen (décades) |
| --- | --- | --- |
| 705 | 734 | **+1,036** |
| 030 | 463 | +0,363 |
| 331 | 224 | −0,418 |
| 035 | 220 | −0,292 |
| 042 | 219 | −0,127 |
| 222 | 211 | +0,682 |
| 702 | 198 | **−1,071** |
| 045 | 180 | **−2,533** |

**Les biais vont de −2,53 à +1,04** : selon l'installation, le prédicteur se
trompe d'un **facteur 340 dans un sens ou d'un facteur 11 dans l'autre**.

C'est la signature d'une **formule hors de son domaine**, pas d'un bug.

---

## 4. Ce qui a été écarté comme cause

**Hypothèse testée : `γf` arrondi.**

`Talus` ne porte qu'un `Revetement` tabulé, alors que CLASH fournit `gf` avec trois
décimales. Une première version arrondissait au revêtement le plus proche.

**Mesure :** 7 296 lignes sur 8 854 ont un `gf` **exactement** tabulé. En ne
gardant que celles-là :

```text
avant : dispersion 1,2006  (6 057 lignes, arrondi au plus proche)
après : dispersion 1,2324  (6 057 lignes, gf exact seulement)
```

**La dispersion ne bouge pas.** L'arrondi de `γf` **n'est pas la cause.**

---

## 5. Ce que ce banc n'est PAS

**Ce n'est pas une validation.** Le VVUQ niveau 5 (validation) reste **OUVERT**.

Ce banc **mesure**. Il dit : « avec ces 6 057 essais et les entrées d'EurOtop 5.10,
l'écart-type du log-rapport vaut 1,23 décade ».

### Pourquoi ce n'est pas une validation

Pour valider, il faudrait :
1. un **domaine de validité explicite** pour chaque essai (certaines installations
   de CLASH sont hors EurOtop : murs verticaux, bermes, couronnements complexes) ;
2. la **certitude** que `Hm0_toe` et `Tmm10_toe` sont bien mesurés et pas dérivés ;
3. une **stratification** par type d'ouvrage.

Aucun des trois n'est fait ici.

---

## 6. Ce que ça change pour le projet

### Bonne nouvelle

**Le code n'est pas biaisé.** Un ingénieur qui passe `Hm0 = 6,269 m` à
`surverse_moyenne` obtient un chiffre non décalé. La garantie « aucun chiffre
fabriqué » tient : le chiffre sort d'une formule sourcée, et sa plage vient de
l'écart-type publié de ses coefficients.

### Mauvaise nouvelle, et elle est importante

**La plage affichée sous chaque résultat est probablement trop étroite.**

`surverse_moyenne` affiche `[q_moyenne ; q_design]`, calculé sur l'écart-type
**des coefficients EurOtop** (`σ_C_qm = 0,003`, `σ_C_qe = 0,20`). Mais la
**dispersion observée** sur 6 057 essais est `1,23` décade.

**Un intervalle qui ne contient que l'incertitude des coefficients donne une
fausse impression de précision.** C'est un défaut à traiter — mais avec prudence :
élargir la plage sans source serait fabriquer un chiffre.

### La piste pour le prochain round

**Ajouter un `BiaisConnu`** qui dit : *« l'écart-type observé sur 6 057 essais
CLASH est de 1,23 décade, contre 0,52 publié — la plage affichée ne couvre que
l'incertitude des coefficients, pas la variabilité inter-installations »*.

Ce n'est pas élargir la plage. C'est **dire** que la plage est partielle.

---

## 7. Honnêteté sur le chemin parcouru

Ce banc a été écrit pour répondre à « y a-t-il des données d'ouvrage qui
dorment ? ». La réponse est **oui**, et elles ne servent pas à entraîner un modèle
— elles servent à **contredire une confiance**.

Le goal affirmait que CLASH ne servait plus à rien. **Mesure : CLASH est le seul
jeu de validation disponible dans ce projet**, et il dit que le prédicteur est
2,4× plus dispersé que la littérature.

Ce n'est pas un échec du code. C'est **la première fois que ce projet est
confronté à autre chose que lui-même**.

---

## 8. Stratification (round 55) — la découverte utile

### Par type d'ouvrage (`RF`, `CF` de Van Gent) : AUCUN EFFET

| RF | CF | n | biais | disp |
| --- | --- | --- | --- | --- |
| 1 | 1 | 1 900 | +0,170 | **0,865** |
| 1 | 2 | 84 | −1,409 | 2,129 |
| 3 | 1 | 756 | +0,041 | 1,285 |
| 4 | 1 | 338 | −0,015 | **2,516** |
| | | **6 057** | **−0,067** | **1,326** |

**Même la catégorie la plus simple (`RF=1, CF=1`) donne `0,865`** — soit 1,7× la littérature. **Le problème n'est pas le mélange des types d'ouvrage.**

### Par `Rc/Hm0` : UNE DÉRIVE SYSTÉMATIQUE

| `Rc/Hm0` | n | biais | disp | facteur 10 |
| --- | --- | --- | --- | --- |
| **0** (`Rc=0`) | 47 | +0,105 | **0,168** | **100 %** |
| 0 – 0,5 | 133 | +0,664 | 0,959 | 75,9 % |
| 0,5 – 1 | 1 407 | +0,549 | 0,955 | 69,6 % |
| 1 – 2 | 3 534 | −0,131 | 1,125 | 67,7 % |
| 2 – 5 | 914 | **−0,817** | 1,944 | 59,2 % |
| **> 5** | 22 | **−2,762** | 0,999 | **4,5 %** |

**Le signe du biais S'INVERSE** : `+0,66` aux faibles revanches, `−2,76` aux fortes.

**Ce n'est pas du bruit — c'est une dépendance que la formule ne capte pas.**

### ⚠️ Ce que le cas `Rc = 0` n'est PAS

47 lignes avec dispersion `0,168` et 100 % dans un facteur 10, **trois fois mieux que la littérature**. Il serait tentant de crier à la découverte.

**Vérifié :** ces lignes ont `gf = 1,0`, `RF ∈ {2,3,4}`, `Hm0` médian de 9 cm. Ce sont des essais de **seuil noyé / déversoir**, pas de digue.

À `Rc = 0`, l'exponentielle d'EurOtop vaut `exp(0) = 1` et la formule se réduit à `q ∝ ξ · tan α^-0,5`.

> **La formule marche très bien quand son terme le plus complexe s'annule.**
> Ce n'est pas une découverte, c'est une vérification.

### Ce que ça change pour le projet

1. **La plage affichée reste partielle** — le 4ᵉ biais le dit (round 52).
2. **On ne peut pas resserrer la plage avec cette stratification** : aucun sous-ensemble ne descend à `0,52`.
3. **Mais on sait OÙ la formule dérive** : aux grandes revanches (`Rc/Hm0 > 2`), elle sous-estime. C'est une information pour l'utilisateur, pas un correctif.
4. **Piste pour une validation future** : chercher des essais à `Rc/Hm0 > 2` avec des mesures indépendantes. C'est là que le modèle est le plus faible.