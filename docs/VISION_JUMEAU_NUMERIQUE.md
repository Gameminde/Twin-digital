# Vision — le jumeau numérique d'un laboratoire d'études maritimes

Ce document fixe **pourquoi** on construit ce logiciel, avant d'écrire une ligne de physique.
Il se relit avant chaque décision majeure.

---

## 1. Le contexte réel

Un **laboratoire d'études maritimes** (Hydra, Alger) qui dispose :

- d'un **modèle réduit de navire à l'échelle 1:100** (L 4.0 m, B 0.65 m, ≈ 298.9 kg) ;
- d'un **bassin à houle** (vagues artificielles, batteur, sondes de houle) ;
- d'une **centrale inertielle SBG Ekinox-A** embarquée sur la maquette ;
- d'une **chaîne d'acquisition** (cartes IOtech Daqboard/2005) mesurant 24 voies :
  dix `C*`, dix `D*`, les efforts `TX/TY/TZ`, les moments `RX/RY`, plus une voie `TYL`
  présente en calibration ;
- d'études **sur chantier** (études portuaires, de site, d'amarrage) menées pour des tiers.

Le laboratoire ne fait pas que mesurer : il **étudie**. Il rend des conclusions sur un
navire qui n'existe pas encore, sur un quai qui n'est pas construit, sur un amarrage qui
n'a pas rompu. La mesure n'est pas le produit — **la prédiction est le produit**.

## 2. Ce que l'outil actuel fait bien, et ce qu'il ne fait pas

Le dépôt V3.4 est un **excellent instrument d'acquisition**. Il ne fabrique aucun chiffre,
il trace l'horloge, il préserve les preuves brutes, il refuse d'inventer un horodatage.

Mais il s'arrête où commence le métier. Le papier fondateur du domaine le dit en une
phrase — Fonseca, Gaspar, de Mello, Sasaki, *Computer-Aided Design* 2022 :

> la capacité à **refléter** et **contrôler** la position du modèle en temps réel,
> **et à prédire les réponses en mouvement** sous différentes conditions de houle.

Trois verbes. Le dépôt fait le premier. **Il ne fait ni le deuxième ni le troisième.**

Et il le dit lui-même, à sept endroits différents, avec une insistance qui finit par être
un cahier des charges :

| Affirmation du dépôt | Fichier |
| --- | --- |
| « The procedural Three.js hull is visualization only and must not be used as hydrostatic evidence. » | `CORRECTION_PLAN.md:130` |
| « ne doit pas servir à dériver déplacement, KB/BM/KM/GM, RAOs ou un modèle 6-DOF prédictif » | `SCIENTIFIC_CHANGELOG_V3_2.md:48` |
| « remains a visualization geometry, not a validated hydrostatic lines plan » | `README.md:112` |

Ce n'est pas une critique de ce qui a été fait : c'est l'aveu honnête qu'aucune prédiction
n'est possible en l'état. **La nouvelle ère consiste à rendre cette prédiction vraie.**

## 3. Ce que le jumeau numérique doit être

Un jumeau numérique n'est pas une belle 3D à côté de chiffres. C'est une chaîne dont chaque
maillon peut être confronté à la mesure.

```
   GÉOMÉTRIE          FORÇAGE            PHYSIQUE           RÉPONSE
   coque CAD    →   houle, vent,   →   masse, ajoutée,  →  6-DOF prédit
   paramétrique     courant           amortissement,       ↓
   (∇, Awp, LCB,    (spectres,       raideur, amarrage   COMPARAISON
    KB, BM, GM)      séries)                              ↓
                                                   mesure SBG + 24 voies
```

**Le critère de réussite est unique et sévère :** pour une condition de houle donnée, le
modèle doit prédire les mouvements de la maquette et les tensions d'amarrage, et l'écart
avec la mesure doit être **explicable**. Pas « proche ». Explicable.

Tant que ce n'est pas le cas, on n'a pas un jumeau numérique — on a une visualisation
augmentée.

## 4. Les quatre chantiers, dans l'ordre

### 4.1 La coque devient une vraie coque

La géométrie procédurale actuelle (96 stations × 65 girth, courbes analytiques) devient un
**modèle CAD paramétrique** construit avec `build123d`/OpenCASCADE — la voie ouverte par
`text-to-cad`. Elle doit produire :

- un **plan de lignes** (carènes, couples, lignes d'eau) exploitable ;
- les **hydrostatiques exactes** par intégration de sections (∇, Awp, LCB, LCF, KB, BM₁, BM_t) ;
- la **courbe de stabilité GZ** par intégration des couples à assiette variable.

C'est la condition sans laquelle rien d'autre n'a de sens : GM, RAO et amarrage en dépendent
tous.

### 4.2 Le bateau-mère et les amarrages

Ce que le laboratoire étudie réellement : un navire au quai, ou au mouillage, ou amarré à un
autre navire. Il faut donc modéliser, avec une précision d'ingénieur :

- la **coque du navire mère** et sa superstructure (prise au vent) ;
- les **aussières** et **chaînes** : cathénaire exacte, raideur, prétension ;
- les **bollards**, **bites**, **chaumards**, **bossoirs** ;
- les **défenses** (pneumatiques, caoutchouc, force–déflexion).

Les deux cas sont à couvrir, **quai d'abord, mouillage ensuite**.

### 4.3 La physique

Ce que la littérature et les normes exigent, traduit en code vérifiable :

- **hydrostatique** et stabilité (critères IMO IS Code) ;
- **masse ajoutée** et **amortissement**, dont la méthode d'Ikeda pour le roulis ;
- **RAO** par équation du mouvement `(M+A)ξ̈ + Bξ̇ + Cξ = F_exc` ;
- **spectres** (JONSWAP, Pierson-Moskowitz, ITTC) et leur transformation en fréquence de
  rencontre `ω_e = ω − kU cos β` ;
- **cinématique de houle** linéaire et ses limites ;
- **forces du second ordre** (dérive lente) — c'est la physique qui fait osciller un navire
  amarré, et l'ignorer rate le sujet ;
- **vent** : coefficients OCIMF, profil de couche limite, rafales (spectres de Davenport,
  Kaimal), génération d'une série corrélée ;
- **courant** et composition des trois forçages — les forces s'additionnent, les mouvements
  non.

### 4.4 L'interface

Un instrument. Pas un tableau de bord décoré. La 3D mène, l'UI s'efface, mais chaque nombre
affiché doit porter son horloge, sa qualité et son incertitude — c'est ce que le dépôt fait
déjà bien et qu'il ne faut pas perdre en chemin.

## 5. Ce que le laboratoire doit voir à l'écran

Le test d'acceptation utilisateur, en une scène :

> L'opérateur choisit une condition de houle et un amarrage. Le jumeau calcule, en quelques
> secondes, la réponse prévue : les six mouvements, les tensions dans chaque aussière, la
> charge sur chaque défense, le point de plus forte tension. Il superpose la mesure quand
> elle existe. Il nomme l'écart, il ne le cache pas. Il dit si le bassin a produit la mer
> demandée, et avec quelle confiance il répond.

## 6. La règle qui ne se négocie pas

Le laboratoire vend des études. Une étude fausse engage sa responsabilité, sa réputation et
la sécurité d'un navire réel.

**Donc : aucun chiffre inventé, aucune valeur par défaut qui se déguise en mesure, aucune
extrapolation présentée comme un calcul.** Le dépôt actuel applique cette règle avec une
rigueur rare — c'est sa plus grande qualité et la raison pour laquelle il peut devenir un
jumeau numérique crédible plutôt qu'une démo.

Chaque grandeur physique livrée doit répondre à trois questions :

1. **D'où vient-elle ?** (formule, référence, ou mesure)
2. **Quelle est son incertitude ?**
3. **Quand n'est-elle plus valable ?** (limite de linéarité, d'angle, de profondeur, d'échelle)

Une grandeur qui ne répond pas aux trois n'a pas sa place dans l'interface.
