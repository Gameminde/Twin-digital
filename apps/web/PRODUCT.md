# PRODUCT.md — SBG Ops · Vessel Motion Lab

> Vérité produit pour toute refonte visuelle. Ce fichier décrit **ce que le produit est et fait**,
> jamais à quoi il ressemble. Écrit à partir du dépôt lui-même (`README.md`,
> `docs/VISION_JUMEAU_NUMERIQUE.md`, `docs/AUDIT_JUMEAU_NUMERIQUE.md`,
> `docs/DONNEES_EXPERIMENTALES.md`, `docs/HYDROSTATIQUE_NAVIRE.md`), pas d'une interview.

---

## Le produit en une phrase

Une station d'acquisition et d'analyse pour un **laboratoire d'études maritimes** qui mesure le
comportement d'une **maquette de navire au 1:100** dans un bassin à houle, et qui doit relier ces
mesures aux lois physiques qui les expliquent.

---

## Qui l'utilise

Un opérateur de bassin, dans un local technique, souvent en lumière basse, face à un écran unique.
Il fait trois choses :

1. **Conduire un essai** — vérifier que l'unité inertielle parle, que les voies d'effort sont
   étalonnées, que l'acquisition est propre avant de dépenser des heures de bassin.
2. **Observer en direct** — regarder le navire bouger et les tensions d'amarrage vivre, sans
   quitter l'essai des yeux.
3. **Rejouer et instruire** — reprendre une session enregistrée, confronter ce qui s'est passé à
   ce qui aurait dû se passer.

Ce n'est pas un tableau de bord de supervision industrielle. C'est un **instrument de mesure**.
L'écran doit se comporter comme un appareil, pas comme un site.

---

## Ce que le système mesure réellement

| Source | Ce qui en sort | Cadence / volume |
|---|---|---|
| Centrale inertielle **SBG Ekinox-A** | roulis, tangage, lacet, pilonnement, embardée, dérive ; accélérations et vitesses angulaires | haute cadence, via WebSocket |
| **24 voies** d'efforts et moments | tensions d'amarrage, efforts sur ancrages, voies de calibration | acquisition IOtech `Daqboard/2005` |
| Historique | deux classeurs de résultats, **138 240 lignes × 24 voies** chacun | une campagne annuelle |

Le navire : **maquette 1:100 d'un porte-conteneurs de 400 m × 65 m**, tirant 14,5 m.
Masse de la maquette **298,885 kg**. Déplacement pleine échelle **298 885 t**.
Le laboratoire dispose de bassins à houle 2D et 3D, dont un de **34 m × 19 m × 1 m**.

---

## Les trois verbes du jumeau numérique

Le dépôt suit la grille de Fonseca et al. (2022, *Computer-Aided Design*) :

| Verbe | Signification | État |
|---|---|---|
| **Refléter** | montrer l'état réel du navire tel qu'il est mesuré | **fait** |
| **Contrôler** | comparer l'état à une consigne ou à une limite d'acceptation | **partiel** |
| **Prédire** | calculer ce que la physique dit qui devrait arriver, et confronter | **en construction** |

L'interface doit rendre ces trois verbes lisibles. Aujourd'hui elle n'en montre qu'un.

---

## La règle non négociable

> **Aucun chiffre fabriqué.**

Ce produit a une intégrité qui n'est pas négociable et qui doit survivre à n'importe quelle
refonte :

- une valeur absente est **absente**, jamais `0`
- une valeur périmée porte son âge et son état
- une valeur incertaine est **marquée** incertaine
- une grandeur dérivée nomme ses entrées et leur statut
- une géométrie de visualisation ne devient jamais une preuve hydrostatique

Des exemples réels dans le code :

- `vesselConfig.ts` porte `draftStatus: "PROVISIONAL"` parce que le tirant n'a jamais été mesuré.
- `DEFAULT_CG` vaut `{x:0,y:0,z:0}` avec le statut `PROVISIONAL` — c'est un emplacement réservé,
  pas une mesure, et l'interface ne doit pas le présenter comme un centre de gravité connu.
- `stabilityAtKg` retourne `null` plutôt qu'un nombre quand GM ≤ 0, parce qu'un navire retourné n'a
  pas de période de roulis et qu'afficher `Infinity` serait un mensonge.
- Chaque voie de mesure affiche son horloge, son âge et son état de qualité.

**Toute refonte qui rend une valeur absente plus belle qu'une valeur mesurée est un échec**,
quel que soit son esthétique.

---

## Les surfaces existantes (à préserver dans leur fonction)

| Surface | Rôle | Ne peut pas disparaître |
|---|---|---|
| Scène 3D du navire | situer la mesure dans l'espace | oui |
| Rail opérateur, 6 voies | lecture permanente des grandeurs critiques | oui |
| Inclinomètre de roulis | lecture gestuelle de l'attitude | oui |
| Onglets Live / Diagnostics / Sessions | les trois modes de travail | oui |
| Panneau de connexion | l'état du lien avec l'agent | oui |
| Diagnostics | pourquoi une voie est muette | oui |
| Sessions | rejouer et instruire | oui |

L'apparence de chacune est ouverte. **Leur existence et leur fonction ne le sont pas.**

---

## Contraintes techniques réelles

- **React 19 + Vite 6 + Three.js 0.174**, monorepo pnpm/npm.
- Tableau de bord servi par un agent Node local ; WebSocket pour le temps réel.
- Fonctionne **hors ligne** sur le réseau du laboratoire. Aucune dépendance CDN.
- Pas de jsdom dans la suite de tests : les composants sont testés par `renderToStaticMarkup`.
- L'application est en **français**. Les identifiants de code restent en anglais.
- Performance cible : 60 fps sur graphique intégré, avec un budget de dégradation explicite.

---

## Deux publics, un seul écran

- **L'ingénieur** veut la valeur, son incertitude, sa provenance, et la possibilité de remonter à la
  mesure brute.
- **Le visiteur** (direction, client, ministère) veut comprendre en dix secondes ce que le bassin
  démontre.

L'interface doit servir les deux sans mentir à aucun. C'est le problème de conception central, et
la raison pour laquelle la scène 3D doit porter le sens pendant que les chiffres restent
accessibles et honnêtes.

---

## Ce que le produit n'est pas

- Pas un jeu. Pas une démonstration de WebGL.
- Pas une maquette commerciale de navire : c'est un **instrument**.
- Pas une source de vérité qui remplacerait une mesure. Il la présente, il la confronte, il
  l'explique — il ne la remplace pas.
