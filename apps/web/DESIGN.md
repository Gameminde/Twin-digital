# DESIGN.md — SBG Ops · Vessel Motion Lab

> Le monde visuel de l'instrument. Ce fichier décrit **à quoi le produit
> ressemble et pourquoi**, jamais ce qu'il fait — c'est `PRODUCT.md`.
>
> Il manquait. C'est la raison pour laquelle `impeccable context` répondait
> `designPath: null` et pourquoi aucun audit ne pouvait se rattacher à une
> direction : sans ce fichier, chaque correction était locale et rien
> n'empêchait d'en défaire une autre.

---

## 1. Le monde : un instrument dans une salle sombre

L'opérateur travaille dans un local technique, souvent en lumière basse, face à
un écran unique. Deux choses en découlent, et elles gouvernent tout le reste.

**L'écran est la seule source lumineuse.** Un fond blanc dans une pièce sombre
éblouit ; l'œil se ferme, et l'instrument devient plus difficile à lire que dans
une pièce éclairée. Le thème sombre est donc le mode de travail, pas une
préférence.

**Il y a quelqu'un d'autre dans la pièce, parfois.** La direction, un client, un
ministère passe voir ce que le bassin démontre. Le visiteur veut comprendre en
dix secondes. L'ingénieur veut la valeur, son incertitude, sa provenance. Un
seul écran, deux publics, et l'obligation de ne mentir à aucun.

**La pièce est un bassin.** Il y a de l'eau, du béton, des câbles, des
enregistreurs qui ronronnent. L'interface n'a aucune raison d'être bruyante : le
monde autour l'est déjà.

Ce que ce monde interdit : les dégradés décoratifs, le verre dépoli, les
animations d'accueil, les illustrations, les emojis, les ombres portées
spectaculaires, tout ce qui dit « site web » plutôt que « appareil de mesure ».

## 2. Palette

Deux thèmes, une seule liste de jetons. Le thème sombre est canonique ; le clair
existe pour l'impression d'écran et le local éclairé.

| Rôle | Sombre | Clair |
|---|---|---|
| Toile | `#ded7cd` (clay-stone) | `#f9f9f7` |
| Carte | `rgba(32,35,41,.92)` | `#ffffff` |
| Creux | `rgba(22,24,28,.85)` | `#f4f4f1` |
| Encre primaire | `#ffffff` | `#0b0b0b` |
| Encre secondaire | `#c2c6cf` | `#52514e` |
| Encre effacée | `#adb3c0` | `#6b6a65` |
| Accent | `#ff9e3b` (ambre) | `#2a78d6` (bleu) |

**Pourquoi la toile est claire en thème sombre.** Le clay-stone `#ded7cd` est un
papier, pas un fond. Les cartes sont des voiles sombres posés dessus : le
contraste de la composition est de **9,12:1**, et les interstices entre cartes
laissent voir la toile. Un fond uniformément noir aurait rendu toutes les
surfaces équivalentes et supprimé la profondeur sans rien apporter.

**La couleur ne décore pas.** Un jeton coloré signifie un état. Si une teinte ne
correspond à aucun état, elle n'a rien à faire dans la feuille.

### Les états, et la hiérarchie qui les ordonne

| Jeton | Sombre | Clair | Sens |
|---|---|---|---|
| `--status-nominal` | `#c2c6cf` | `#52514e` | rien à signaler |
| `--state-live` | `#6ee7b7` | `#0f6b46` | la voie parle, maintenant |
| `--status-warning` | `#f0a80f` | `#8a5a06` | attention, dégradé mais utilisable |
| `--status-critical` | `#ffb3b8` | `#b31b26` | alarme, dépassement |
| `--status-critical-strong` | `#ff4d5a` | `#8f141d` | **aplat seulement** |

**L'alarme doit dominer l'avertissement.** En thème sombre, l'ambre `#fab219`
sortait à 7,09:1 quand le rouge `#ff8f97` sortait à 5,97:1 : l'avertissement
attirait l'œil plus fort que l'alarme. Dans un instrument, un regard détourné au
mauvais moment est un incident. Le critique a donc été éclairci et l'ambre
assombri jusqu'à ce que l'ordre tienne — **7,68:1 contre 6,39:1**.

**Les jetons `-strong` sont des aplats.** Ils portent la teinte saturée pour les
points, les barres et les arcs. Le seuil WCAG de contraste de texte ne
s'applique pas à une forme pleine : les assombrir pour « corriger » un contraste
de texte aurait affadi les pastilles sans raison. Ils sont vérifiés contre le
seuil de composant (3:1), pas celui du texte (4,5:1).

**Le thème clair ne peut pas hériter des états.** C'est le défaut qui a survécu
le plus longtemps : les couleurs d'état n'existaient que dans le thème sombre,
donc en clair `--status-warning` s'affichait à **1,83:1** sur blanc et
`--status-critical` à **2,18:1**. Une alarme invisible. `designTokens.ts` et
`tokens.test.ts` (26 tests) verrouillent les deux thèmes séparément.

## 3. Typographie

Trois niveaux, pas cinq. Une échelle courte est ce qui distingue un appareil
d'un site.

| Niveau | Taille | Usage |
|---|---|---|
| Valeur | 16–26 px, mono tabulaire | le chiffre qu'on est venu lire |
| Libellé | 12–13 px, sans | ce que le chiffre mesure |
| Note | 12 px, sans, encre effacée | provenance, âge, statut |

**Plancher de 12 px.** `--text-2xs` existe encore à 11 px et reste employé
**69 fois** : c'est un écart connu, pas un oubli. Il doit disparaître, et le
remplacer aveuglément par 12 px ferait déborder les libellés denses du rail.
C'est un chantier, pas une substitution.

**Les valeurs sont en mono tabulaire.** Une colonne de chiffres qui bougent doit
garder ses chiffres alignés, sinon l'œil ne peut pas comparer deux lignes — et
comparer deux lignes est tout ce qu'on fait dans un instrument.

Deux familles : `Inter` pour le texte, `JetBrains Mono` pour les valeurs. Pas de
troisième.

## 4. Absent n'est pas zéro

C'est la règle qui prime sur toutes les autres, et elle est **visuelle** autant
que logique.

Une valeur absente s'affiche comme une absence : pas de chiffre, une marque, et
un mot qui dit pourquoi. Elle ne prend **jamais** la couleur, le poids ou la
place d'une valeur mesurée. Une valeur périmée porte son âge. Une valeur
incertaine est marquée incertaine.

**Toute refonte qui rend une valeur absente plus belle qu'une valeur mesurée est
un échec, quel que soit son esthétique.** Cette phrase vient de `PRODUCT.md` et
elle est le critère d'acceptation numéro un.

## 5. Composition

**Un seul niveau de surface.** Une carte peut contenir un creux, pas une carte
dans une carte dans une carte. L'imbrication est le défaut le plus facile à
introduire en ajoutant un panneau, et le plus difficile à voir quand on est
l'auteur du panneau.

**La scène 3D porte le sens, les chiffres restent honnêtes.** Le navire occupe
l'espace pendant que le rail de six voies tient la lecture permanente. Aucun des
deux ne recouvre la fonction de l'autre.

**Pas de bordure décorative sur un texte.** Une bordure latérale colorée sur un
paragraphe est l'anti-patron le plus reconnaissable d'une interface générée.
J'en ai introduit une — `side-tab` sur `.provenance-shared-note` — en corrigeant
un problème de contraste. L'audit l'a repérée. Retirée.

## 6. Mouvement

Le mouvement dit qu'une valeur a changé. Rien d'autre.

Interdits : le compteur qui défile à l'arrivée d'un chiffre (il ment sur l'heure
à laquelle la mesure est arrivée), l'inclinomètre qui oscille au repos (il ment
sur le fait que le navire bouge), toute animation d'entrée qui retarde une
lecture.

Une transition ne dépasse pas 150 ms. Au-delà, l'opérateur attend une
information qu'il avait déjà.

## 7. Les critères d'acceptation

1. **Aucune valeur absente ne ressemble à une valeur mesurée.** Éliminatoire.
2. **Aucun état n'est illisible dans l'un des deux thèmes.** Éliminatoire.
3. La hiérarchie visuelle place l'alarme au-dessus de l'avertissement.
4. Un seul niveau de surface, aucune carte dans une carte.
5. Les valeurs sont en mono tabulaire.
6. Aucune bordure décorative portée par du texte.

## 8. Ce que ce document ne décide pas

La disposition exacte du rail, le nombre de voies visibles simultanément, la
forme des jauges, l'ordre des onglets, la présence d'un mode plein écran. Ce sont
des décisions d'écran, à prendre contre ce document et non d'après lui.
