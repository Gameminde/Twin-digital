# Direction visuelle — SBG Ops · Vessel Motion Lab

> Ce document est la réponse au problème de conception posé par `apps/web/PRODUCT.md`.
> Il ne décrit pas un goût. Il décrit **des règles de décision**, pour qu'une refonte future
> puisse être jugée juste ou fausse sans débattre d'esthétique.
>
> Écrit après `docs/AUDIT_UI_2026-11-11.md` (29 anti-patrons relevés sur l'application en
> fonctionnement) et `docs/audit-ui-2026-11-11-apres.json` (18 restants après correction).
> Les chiffres cités ici viennent de ces deux fichiers, pas d'une impression.

---

## 1. La phrase qui commande tout le reste

> **L'écran doit se comporter comme un appareil, pas comme un site.**

C'est la phrase de `PRODUCT.md`, et elle tranche à elle seule la moitié des décisions de ce
document. Un appareil de mesure a trois propriétés qu'un site n'a pas :

- **Il ne bouge pas.** Les commandes restent où elles étaient hier. Un bouton qui se déplace coûte
  une seconde d'attention à chaque essai, et un essai dure des heures.
- **Il ne persuade pas.** Il ne cherche pas à être aimé. Pas d'illustration décorative, pas de
  dégradé « moderne », pas de carte qui flotte pour faire du volume.
- **Il dit ce qu'il ne sait pas.** Un multimètre qui affiche `0.00` quand la sonde est débranchée
  est un instrument dangereux. C'est exactement le risque que `PRODUCT.md` interdit.

Un site se juge à sa première impression. Un appareil se juge au centième essai, quand
l'opérateur est fatigué, qu'il fait sombre, et qu'une voie est muette sans qu'il sache pourquoi.

**Conséquence directe : tout choix qui gagne en beauté au détriment de la lisibilité au centième
essai est un mauvais choix, même s'il est superbe au premier coup d'œil.**

---

## 2. Le contexte physique, et pourquoi il décide de la palette

`PRODUCT.md` dit : « un opérateur de bassin, dans un local technique, souvent en lumière basse,
face à un écran unique ».

Ce n'est pas une ambiance, c'est une contrainte de mesure. Un bassin à houle est un local
sombre, humide, avec des surfaces mouillées qui réfléchissent. L'opérateur regarde un écran
éclairé dans une pièce qui ne l'est pas. Trois conséquences :

1. **Le fond doit être sombre.** Un fond clair dans une pièce sombre projette, éblouit, et
   détruit l'adaptation oculaire de quelqu'un qui doit aussi regarder le bassin. Le thème sombre
   n'est pas une préférence esthétique : c'est la seule option correcte ici.
2. **Le contraste doit être franc, pas subtil.** Sur un écran mal réglé ou vu de biais, un gris
   `#828894` sur `#2f3136` — 3,7:1 — disparaît. C'est ce qui s'est produit : 43 instances.
3. **La luminance globale doit rester basse.** Un grand aplat clair fatigue en trente minutes.
   L'information doit être portée par des traits et des chiffres, pas par des surfaces pleines.

---

## 3. Le problème central : deux publics, un écran

`PRODUCT.md` le nomme : l'ingénieur veut la valeur, l'incertitude, la provenance ; le visiteur
veut comprendre en dix secondes. Les servir tous les deux sans mentir à aucun.

La solution n'est **pas** un mode « expert » et un mode « visiteur ». Un mode expert qui cache
les chiffres au visiteur fait perdre le sens ; un mode visiteur qui simplifie fait perdre la
mesure. Et un basculeur de mode coûte un clic à chaque présentation.

La règle retenue est **la profondeur par couches, dans l'ordre de la confiance** :

| Couche | Ce qu'elle montre | Visible par défaut |
|---|---|---|
| 1. Le geste | la scène 3D et l'attitude du navire | toujours |
| 2. Le chiffre | la valeur et son unité | toujours |
| 3. Le doute | l'âge, l'état, la provenance | au survol, et **toujours si dégradé** |
| 4. La preuve | la voie brute, l'horodatage, l'étalonnage | à la demande |

Le visiteur lit la couche 1 et comprend. L'ingénieur descend en 3 et 4 quand il doute. **Personne
ne voit un chiffre sans sa couche 2, et aucun chiffre dégradé ne peut cacher sa couche 3.**

C'est la règle qui rend le compromis acceptable : la profondeur est offerte, jamais imposée, et
jamais au prix de l'honnêteté.

---

## 4. La règle non négociable, traduite en contraintes visuelles

`PRODUCT.md` l'énonce : **aucun chiffre fabriqué**. Une valeur absente est absente, jamais `0`.

Ce n'est pas une consigne de code, c'est une contrainte de composition. Voici comment elle se
traduit en pixels, et les cas où on peut la violer par accident :

### 4.1 Une absence doit être VISIBLEMENT une absence

Trois tentations, toutes fausses :

- **Le tiret discret.** Un `—` gris pâle dans une case qui a la même taille et le même poids
  qu'un chiffre se lit comme une donnée. Il faut un traitement typographique distinct : italique,
  encre plus basse, et le mot **« absent »** plutôt qu'un symbole vide quand la place le permet.
- **La case vide.** Une case sans rien se lit comme un bug de rendu. L'opérateur ne sait pas si
  la valeur est absente ou si l'interface est cassée.
- **Le gris « désactivé ».** Griser une valeur absente la fait ressembler à une valeur mesurée
  mais grisée, donc périmée, donc antérieure. C'est encore un mensonge.

**Règle :** une valeur absente porte le mot qui le dit. Une valeur périmée porte son âge. Une
valeur incertaine porte sa marque. Les trois ne partagent jamais le même traitement visuel.

### 4.2 Une valeur dégradée ne doit jamais être plus belle qu'une valeur saine

C'est la phrase la plus dure de `PRODUCT.md`, et elle interdit une pratique courante : l'état
« attention » traité avec une couleur plus saturée, une animation, un halo. Si l'alerte est
visuellement plus attirante que la normale, l'opérateur regarde l'alerte. Il doit regarder le
navire.

**Règle :** le signal d'état utilise la **position et la forme**, pas la seule couleur. Un état
dégradé ajoute un trait, un pictogramme, une barre ; il n'ajoute ni saturation, ni lueur, ni
mouvement.

---

## 5. Typographie

### 5.1 Le problème mesuré

`overused-font` : Inter porte 55 % du texte. C'est le symptôme visible d'un problème plus
profond : **une seule police pour tout**. Un instrument de mesure sépare trois registres qui
n'ont pas la même nature :

| Registre | Nature | Traitement |
|---|---|---|
| **Valeur** | la mesure, le chiffre | chasse fixe, chiffres tabulaires, le plus gros corps de l'écran |
| **Libellé** | le nom de la voie, l'unité | sans-serif neutre, petit, capitales espacées |
| **Prose** | l'explication, le diagnostic | sans-serif, corps normal, interligne large |

Le chiffre doit être en **chasse fixe avec `font-variant-numeric: tabular-nums`**. Ce n'est pas du
style : un chiffre qui change de largeur en cours d'acquisition fait vibrer la ligne, et
l'opérateur ne peut pas lire une valeur qui bouge alors qu'elle ne bouge pas.

### 5.2 Les tailles, et pourquoi 11 px est un échec

`tiny-text` représente 8 des 18 constats restants. Le seuil de l'outil est 12 px. Ce n'est pas
arbitraire : en dessous de 12 px, un caractère accentué (é, à, ù) perd son accent sur un écran
mal réglé, et le français en est plein.

**Règle : 12 px est un plancher absolu, pas une cible.** Aucun texte porteur d'information
(une valeur, une unité, un état) ne descend en dessous. Les seuls textes autorisés plus petits
sont des marques non informatives — et il n'y en a pas besoin.

### 5.3 La hiérarchie, et pourquoi elle s'aplatit

`flat-type-hierarchy` est un constat d'écart insuffisant entre les niveaux. Un instrument a
**trois** niveaux, pas cinq :

- **N1 — la mesure.** Une seule par zone, grande, en chasse fixe.
- **N2 — le contexte.** Le libellé, l'unité, l'âge. Petit, calme.
- **N3 — la prose.** Le diagnostic, l'explication. Corps normal.

Trois niveaux suffisent parce qu'un opérateur ne hiérarchise pas sept tailles. S'il y a plus de
trois niveaux dans un écran, c'est que du contenu a été ajouté sans décider de sa place.

---

## 6. Couleur

### 6.1 Le rôle de la couleur, et son interdiction

La couleur a **un seul rôle** autorisé dans cet instrument : **porter l'état**.

- `--status-ok` : la voie est saine
- `--status-warning` : la voie est dégradée
- `--status-critical` : la voie est en défaut
- `--status-absent` : la voie n'a pas de valeur

Tout le reste de l'interface est **achromatique** : gris de texte, gris de trait, gris de fond.
Un instrument qui colore ses panneaux, ses cartes et ses titres utilise la couleur pour décorer,
et l'état se perd dans le décor.

**Conséquence pratique :** la scène 3D est la seule zone où une couleur libre est légitime, et
elle sert à distinguer des objets physiques, pas à rendre joli.

### 6.2 Les jetons, avec leurs ratios mesurés

Les valeurs ci-dessous sont celles du fichier après correction, et chaque ratio a été mesuré sur
le fond réellement composé, pas sur le fond nominal.

| Jeton | Valeur | Rôle | Ratio minimal mesuré |
|---|---|---|---|
| `--text-primary` | clair | la mesure, le libellé actif | ≥ 7:1 |
| `--text-secondary` | `#c2c6cf` | le contexte | ≥ 4,5:1 |
| `--text-muted` | `#adb3c0` | le contexte secondaire | **4,56:1** sur `#4d4432` |
| `--status-critical` | `#ff8f97` | défaut | 5,08:1 |
| `--status-critical-strong` | `#ff4d5a` | défaut, sur fond propre | réservé au trait, jamais au texte |

`--text-muted` a été remonté de `#828894` à `#adb3c0`. C'est **le seul changement qui a supprimé
43 échecs de contraste d'un coup** : ce n'était pas 43 problèmes, c'était un jeton mal choisi.

### 6.3 Ce que la couleur ne doit jamais faire

- **Glow.** `dark-glow` est un anti-patron nommé par l'outil : une lueur colorée autour d'un
  élément. Elle ne porte aucune information et elle est la signature d'une interface générée.
  Un état se signale par un trait, pas par une aura.
- **Dégradé.** Un dégradé sur un panneau n'ajoute rien et ajoute du bruit.
- **Couleur sur un chiffre seul.** Un chiffre rouge sans forme ni mot est illisible pour une
  partie des opérateurs, et il disparaît sur un projecteur en présentation.

---

## 7. Composition

### 7.1 La grille, et pourquoi elle ne doit pas être une grille de cartes

`nested-cards` est à 4 occurrences. Une carte dans une carte dans une carte, c'est une structure
qui n'a pas été décidée : chaque niveau a été ajouté parce qu'il fallait « séparer » visuellement,
et l'écran finit par être une pile de boîtes où plus rien n'est plus important que le reste.

**Règle : un seul niveau de surface.** La hiérarchie se fait par **espacement et typographie**,
pas par empilement de cadres. Si un contenu a besoin d'un cadre dans un cadre, c'est qu'il
appartient à une autre zone de l'écran.

Une exception documentée : le chiffre lui-même. Une mesure peut être posée sur une surface
légèrement plus claire pour la détacher du fond. **Une seule** surface par zone.

### 7.2 `side-tab` — et c'est un défaut que j'ai introduit

L'outil signale `p.provenance-shared-note` : bordure gauche colorée sur une carte.

**Ce constat est de moi.** En corrigeant les 43 échecs de contraste, j'ai ajouté une note de
provenance avec une bordure gauche ambre de 2 px. C'est l'anti-patron le plus reconnaissable
d'une interface générée — une barre de couleur sur le bord d'un bloc pour dire « attention,
ceci est important ».

La correction juste n'est pas de retirer la couleur, c'est de **remettre l'information dans la
typographie** : la note de provenance est un paragraphe avec un mot en tête (« Absent — ») et une
encre plus basse. Elle n'a pas besoin d'une barre pour se distinguer ; elle a besoin d'être
lisible.

**C'est l'illustration parfaite de la règle du §1 :** j'ai gagné au premier coup d'œil ce que
j'ai perdu au centième essai. La barre ambre attire l'œil sur elle-même au lieu du contenu.

### 7.3 `cramped-padding` — l'état vide

`div.empty-state` est trop serré. Un état vide n'est pas un échec, c'est un **mode de
fonctionnement normal** : avant un essai, toutes les voies sont vides. Il doit respirer
autant qu'un écran plein, et il doit dire **quoi faire ensuite**, pas seulement qu'il n'y a rien.

---

## 8. Mouvement

### 8.1 Le mouvement a un seul rôle légitime : dire que quelque chose a changé

Un instrument ne fait pas d'animation d'entrée. Un panneau qui glisse à l'apparition contredit la
règle du §1 : l'appareil ne bouge pas.

Le mouvement est autorisé dans exactement trois cas :

1. **La scène 3D** — le navire bouge parce qu'il bouge réellement. C'est la mesure.
2. **Un changement d'état d'une voie** — un passage sain → dégradé peut s'animer une fois, pour
   attirer l'œil sur une transition qui a eu lieu hors du champ de vision.
3. **Une transition entre onglets** — courte, un seul mouvement, jamais une cascade.

### 8.2 Le mouvement ne doit jamais simuler une valeur

`PRODUCT.md` : « le mouvement ne doit jamais laisser croire qu'une valeur a changé quand elle ne
l'a pas fait ». Deux pièges concrets :

- **Un chiffre qui compte vers le haut** à l'apparition : il simule une acquisition qui n'a pas eu
  lieu. Interdit.
- **Une aiguille d'inclinomètre qui oscille** parce qu'une animation de repos la fait vibrer :
  elle simule du roulis. Interdit — l'inclinomètre au repos est immobile, c'est ce qui le rend
  lisible.

### 8.3 Le budget de performance est une contrainte visuelle

60 fps sur graphique intégré, avec une dégradation **explicite**. Une dégradation explicite veut
dire que l'interface montre qu'elle a simplifié. Une scène qui abandonne soixante navires pour
quinze sans rien dire a l'air d'une scène qui a perdu du contenu.

---

## 9. Le contrôle d'une refonte

Une refonte est acceptée si et seulement si les six points suivants tiennent. Ils sont dans
l'ordre de priorité — le premier gagne contre tous les autres.

1. **Aucune valeur absente ne ressemble à une valeur mesurée.** (section 4.1)
2. **Aucune valeur dégradée n'est visuellement plus attirante qu'une valeur saine.** (4.2)
3. **L'opérateur trouve une voie muette en moins de dix secondes**, depuis n'importe quel onglet.
4. **Rien ne descend sous 12 px** pour un texte porteur d'information. (5.2)
5. **Un seul niveau de surface par zone.** (7.1)
6. **La couleur ne sert qu'à l'état** ; le reste est achromatique. (6.1)

Les points 1 et 2 sont **éliminatoires**. Les points 3 à 6 sont des critères de qualité : on peut
livrer avec un écart, à condition de le nommer.

---

## 10. Ce que ce document ne décide pas

Il ne choisit pas de police précise, ni de valeurs de gris exactes au-delà des jetons existants,
ni de disposition de grille. Ces décisions appartiennent à la refonte, et elles peuvent changer
sans invalider ce document.

**Ce qui ne peut pas changer :** les sections 1, 4, 6.1 et 9. Une refonte qui rend une valeur
absente plus belle qu'une valeur mesurée est un échec, quel que soit son esthétique — c'est la
phrase de `PRODUCT.md`, et c'est la seule de ce document qui soit non négociable.
