# Étude de résistance par éléments finis — ce que ça a appris

`cad/fea_bitte.py` prend une pièce d'amarrage sortie du modeleur, la maille avec
**netgen 6.2**, la résout avec **CalculiX 2.23** (via le paquet `cad` de
[text-to-cad](https://github.com/earthtojake/text-to-cad)), et écrit le champ de
contrainte.

```
.venv\Scripts\python.exe fea_bitte.py
```

Sorties dans `cad/out/fea/` : `result.json` (toutes les grandeurs),
`result.glb` (surface déformée colorée par contrainte), `result.vtu` (volume),
`stress.png` et `displacement.png`.

---

## Le résultat

Bitte simple `BIT_AV_C_Q1_01_011_R01`, acier S235 (E = 210 GPa, Re = 235 MPa),
semelle encastrée, effort sur le fût.

| Charge prototype | Charge modèle | Pic von Mises | Déplacement | Facteur de sécurité |
|---|---|---|---|---|
| 350 kN | 0,35 N | **0,1491 MPa** | 5,4·10⁻⁵ mm | **1576** |
| 3500 kN | 3,5 N | **1,491 MPa** | 5,4·10⁻⁴ mm | **157,6** |

Maillage : 22 527 éléments quadratiques (C3D10), 38 929 nœuds, 116 787 degrés de
liberté, raffiné automatiquement de 1,5 mm à 1,01 mm. CalculiX a résolu en 20 s.

**Le contrôle qui compte :** doubler la charge multiplie le pic par exactement 10
(0,1491 → 1,491) et le déplacement par exactement 10. Une étude statique linéaire
qui se comporte linéairement, c'est le test de sanité qui passe. S'il avait donné
autre chose, il aurait fallu chercher un défaut.

L'équilibre est vérifié par le solveur lui-même : `reaction_force_N` égale
`applied_force_N` à la quatrième décimale, sur les trois composantes.

---

## LE PIÈGE QUE J'AI POSÉ, ET QU'IL A FALLU DÉFAIRE

Premier jet : j'ai appliqué **350 000 N** et **3 500 000 N** directement à la
pièce, en prenant ces valeurs dans la documentation sur les bittes de quai.

CalculiX a rendu **163 292 MPa**, un déplacement de **54 mm** sur une pièce de
34 mm, et un facteur de sécurité de 0. La conclusion s'écrivait d'elle-même : la
bitte est ridiculement sous-dimensionnée, elle cède à 389 N.

Le calcul était juste. La main le confirmait : une tige de 7,5 mm sous 350 kN
avec un bras de 25 mm donne `M·c/I ≈ 2,1·10⁵ MPa`, du même ordre que les
163 292 MPa du solveur. **Le solveur disait vrai.**

Ce qui était faux, c'est **la pièce et la charge ensemble**. Les pièces de
`mooring_hardware.py` sont au **1:100**. Un fût de bitte de 7,5 mm n'est pas une
bitte sous-dimensionnée : c'est une bitte de maquette. Sous similitude de Froude,
les efforts se mettent à l'échelle en **λ³ = 10⁶**. Une bitte de quai qui encaisse
350 kN au réel n'encaisse que **0,35 N** sur la maquette.

J'avais appliqué une charge de navire réel à une pièce de bassin. **Facteur 10⁶.**

C'est le pire type d'erreur que ce laboratoire puisse produire : un chiffre
calculé, tracé, avec un facteur de sécurité à l'appui, et physiquement absurde.
Rien dans la sortie de CalculiX ne signale qu'on a mis la mauvaise charge — le
solveur ne connaît ni l'échelle ni l'unité du monde auquel la pièce appartient.

**La règle à retenir : une charge n'a pas de sens sans l'échelle de la pièce sur
laquelle elle s'applique.** Le script porte maintenant `FULL_SCALE_LOADS_N`,
`SCALE_RATIO` et `FORCE_SCALE = 100³`, et chaque étude affiche les deux valeurs
côte à côte pour que la confusion ne puisse pas repasser inaperçue.

---

## Trois autres obstacles, tous réels

### 1. Le STEP d'ensemble est une planche de présentation

`materiel_amarrage.step` contient dix pièces posées côte à côte à 24 mm les unes
des autres. CalculiX refuse de résoudre une pièce reliée à rien d'encastré —
`not_connected`, neuf erreurs, une par pièce.

**Ce n'est pas un défaut de l'outil.** Une pièce flottante n'a pas d'équilibre.
Une bitte réelle est encastrée dans le béton ; c'est cet encastrement que l'étude
déclare par ses `fixtures`, et il faut donc une pièce seule. Le script l'extrait.

### 2. `export_step` refuse un `Solid` nu

```
RuntimeError: Failed to write STEP file
```

sur une forme parfaitement valide (`is_valid True`, 52 faces, volume correct).
La même forme enveloppée dans `Compound(children=[solid])` s'écrit sans problème.
Le STEP a besoin d'un arbre d'assemblage, même à un seul nœud : un solide seul n'a
pas de niveau où poser un nom.

### 3. Les faces sont nommées d'après l'ENVELOPPE, pas d'après la pièce

`solve()` liste les faces sous `COMPOUND/face N`, alors que `read()` rend le nom
métier sur le solide. Écrire `QUE_MID_C_Q2_01_504_R01/face 3` échoue avec un
message qui propose les noms voisins.

Le script ne code donc **aucun ordinal en dur** : `resolve_faces()` choisit
l'encastrement (la plus grande face plane de normale −Z) et le chargement (la plus
grande face courbe) par la géométrie. Changer un congé dans `mooring_hardware.py`
décalerait les ordinaux en silence, et l'effort atterrirait sur la mauvaise
surface sans que rien ne le signale.

---

## Ce que netgen refuse, et pourquoi ce n'est pas un bug

Sur les dix pièces du jeu, **huit maillent et résolvent** : les deux bittes, le
chaumard, le rouleau, la couronne d'ancre, les deux défenses, le treuil.

Deux échouent avec `NgException: Meshing failed!` quel que soit la taille
d'élément (testé de 1 à 4 mm) :

- `QUE_MID_C_Q2_01_504_R01` — la bitte de quai
- `STP_AV_C_Q1_01_030_R01` — le butoir

Les deux se relisent proprement (`is_valid True`), ont des arêtes courtes mais
aucune face dégénérée (la plus courte arête fait 0,20 mm), et un volume cohérent.

L'hypothèse la plus probable est le **tore tangent au fût** — le piège déjà
documenté dans `README_MATERIEL.md` : une surface tangente à sa voisine donne une
intersection d'aire nulle, que le modeleur accepte et que le mailleur ne sait pas
découper. **La correction appartient à `mooring_hardware.py`, pas à cette étude.**

On étudie donc la bitte simple, qui maille. Étudier une pièce voisine et
présenter le résultat comme celui de la bitte de quai serait exactement la
substitution que le laboratoire s'interdit.

---

## Ce que cette étude ne dit PAS

Statique linéaire, matériau isotrope, élasticité parfaite, fixations rigides,
petites déformations. **Ce n'est pas une certification.**

Ne sont pas couverts, et un facteur de sécurité statique n'est une réponse à
aucun d'eux : fatigue (le chargement d'aussière est cyclique, des milliers de
cycles par campagne), flambement, choc d'accostage, contact glissant entre le
cordage et la bitte, et surtout **la vis sans fin de l'assemblage réel** — la
bitte est boulonnée au quai, et ce sont les boulons qui cèdent en premier sur une
bitte réelle, pas la fonte.

Le modèle suppose aussi que l'effort est réparti uniformément sur la face
chargée, ce qui est plus favorable que la réalité : un cordage appuie sur une
bande étroite, pas sur toute la surface du fût.
