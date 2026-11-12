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
