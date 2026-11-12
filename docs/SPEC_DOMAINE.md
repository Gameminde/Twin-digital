# SPÉCIFICATION DU DOMAINE — `packages/domain`

> **Décision :** ce document définit le cœur métier du logiciel. Il est écrit **avant**
> tout code, conformément à la phase 2 d'`ISO/IEC/IEEE 15288` (Architecture Definition)
> et au plan de `docs/PROJET.md`.
>
> **Autorisation de décision (goal §AUTORISATION) :** les choix ci-dessous sont tranchés
> par l'agent, avec leur justification. Ils sont révocables par LO.
>
> Convention de preuve : `[V]` vérifié · `[L]` lu dans un ouvrage · `[C]` calculé ·
> `[NV]` non vérifié.

---

# PARTIE 1 — LE PROBLÈME QUE LE DOMAINE RÉSOUT

## 1.1 Ce que le code actuel ne sait pas représenter

L'audit (`docs/AUDIT_ARCHITECTURE.md` §2.2) a établi le manque le plus grave :

> **Il n'existe aucune notion de « cas d'étude » dans le code.**

Le logiciel actuel gère des **sessions d'acquisition** — des enregistrements de
télémétrie. Or un ingénieur du LEM ne demande pas « montre-moi la session 47 ». Il
demande :

- *« La digue de Bou-Ismail tient-elle sous Hs100 = 7,03 m ? »*
- *« Le poste 12 d'Arzew est-il exploitable par Hs = 1,5 m ? »*
- *« Ce duc-d'albe casse-t-il à Hs = 3 m ? »*

**Chaque question est un cas d'étude.** C'est l'objet central à modéliser.

## 1.2 La formule du domaine

```
Un cas d'étude = une STRUCTURE + un SITE + un ÉTAT DE MER + une QUESTION + une RÉPONSE
```

| Élément | Ce qu'il porte | Statut |
| --- | --- | --- |
| **Structure** | géométrie, matériaux, type | à créer |
| **Site** | coordonnées, bathymétrie, données de houle | à créer |
| **État de mer** | spectre, niveau d'eau, courant, vent | partiel (`wavespectra`) |
| **Question** | ce qu'on demande au modèle | à créer |
| **Réponse** | le chiffre + sa plage + sa provenance + ses biais | à créer |

---

# PARTIE 2 — LES TYPES DU DOMAINE

## 2.1 `StructureType` — les six domaines décidés par le LEM

```typescript
type StructureType =
  | "PORT"           // P-01 : agitation, tenue à quai
  | "PROTECTION"     // P-06 : digue, brise-lames, duc-d'albe
  | "VESSEL"         // P-05 : tenue de navire, mouvements 6 DOF
  | "BEACH"          // P-02 : sablette, chenal — REPORTÉ vague 7
  | "DAM"            // P-03 : barrage — REPORTÉ vague 7
  | "DESALINATION";  // P-04 : prise et rejet — REPORTÉ vague 7
```

**Décision :** les trois derniers existent dans le type mais **aucun module physique
ne les implémente en v1**. Le type les nomme pour que l'interface puisse dire
« non disponible » au lieu de ne rien proposer — une absence nommée vaut mieux qu'une
absence muette.

⚠️ `PROTECTION` (et non `BREAKWATER`) : le LEM construit des digues, des brise-lames,
des ducs-d'albe et des murs. Un type trop précis obligerait à en créer trois.

## 2.2 `Site` — où l'étude se fait

```typescript
interface Site {
  readonly id: string;
  readonly nom: string;
  readonly latitude: number;
  readonly longitude: number;
  /** Profondeur au droit du site (m). */
  readonly profondeurM: number | null;
  /** Référence du zéro hydrographique. */
  readonly zeroHydrographique: string | null;
  /** Source des états de mer. */
  readonly sourceHoule: "COPERNICUS_MED" | "MESURE_BASSIN" | "SAISIE_MANUALE";
}
```

**Décision :** `profondeurM` est **nullable**, jamais `0`. Une profondeur absente est
absente — c'est la règle non négociable (`PROJET.md` §8). Un site sans bathymétrie
connue **empêche** les calculs qui en dépendent, et l'interface le dit.

## 2.3 `SeaState` — l'état de mer

```typescript
interface SeaState {
  readonly id: string;
  readonly hsM: number;              // hauteur significative spectrale Hm0
  readonly tpS: number;              // période de pic
  readonly directionDeg: number;     // provenance (0 = Nord)
  readonly spectre: "JONSWAP" | "PM";
  readonly gamma: number | null;     // 3.3 par défaut JONSWAP
  readonly niveauEauM: number | null;
  readonly courantMs: number | null;
  readonly source: SourcePreuve;     // [V] Copernicus, [L] saisie, etc.
}
```

**Décision :** `gamma` est **nullable** avec 3,3 en défaut *documenté*, pas caché. La
valeur par défaut de JONSWAP est `γ = 3,3` `[V]` (wavespectra, WAFO, SIMA concordent),
mais une étude qui n'a pas vérifié son site doit le savoir.

**Rappel mesuré** : Bou-Ismail, janvier 2024, point côtier — `Hs` moyen **0,89 m**,
`Hs` max **3,18 m** (2024-01-06 08:00 UTC, `Dir` 304°), `Tp` moyen **6,71 s** `[C]`.
Houles uniquement N/NE/O/NO — **rien du sud** `[C]`.

## 2.4 `Case` — le cas d'étude

```typescript
interface Case {
  readonly id: string;
  readonly titre: string;
  readonly type: StructureType;
  readonly site: Site;
  readonly structure: Structure;
  readonly etatsDeMer: readonly SeaState[];
  readonly question: Question;
  readonly resultat?: Result;
  readonly creeLe: string;           // ISO 8601
}
```

**Décision :** `resultat` est **optionnel**. Un cas sans réponse est un cas **en
attente**, pas un cas vide. L'interface les distingue.

## 2.5 `Question` — ce qu'on demande

```typescript
type Question =
  | { readonly nature: "STABILITE";   readonly coutAdmissible: number }   // S_d cible
  | { readonly nature: "DEPASSEMENT"; readonly qAdmissible: number }      // l/s/m
  | { readonly nature: "CHARGE";      readonly effortAdmissible: number } // kN
  | { readonly nature: "TENUE";       readonly seuil: SeuilMouvement };
```

**Décision :** une question est **toujours une comparaison à un seuil**. « Quelle est
la hauteur de houle ? » n'est pas une question d'ingénierie — « cette structure
tient-elle jusqu'à quelle hauteur de houle ? » l'est.

## 2.6 `Result` — la réponse, et ce qu'elle doit porter

```typescript
interface Result {
  readonly valeur: number;
  readonly unite: string;
  /** Incertitude : combinaison modèle + protocole + paramètres. */
  readonly plage: Plage;
  /** D'où vient le chiffre. */
  readonly provenance: SourcePreuve;
  /** Les biais connus, affichés avec le chiffre. */
  readonly biais: readonly BiaisConnu[];
  /** Ce qui manque pour répondre mieux. */
  readonly manques: readonly string[];
}

interface Plage {
  readonly min: number;
  readonly max: number;
  readonly niveau: number;
  /** D'où vient la borne basse. */
  readonly origineMin: OrigineBorne;
  /** D'où vient la borne haute. */
  readonly origineMax: OrigineBorne;
}

/**
 * ⚠️ L'origine d'une borne ne se DÉDUIT PAS de sa position.
 *
 * `Inconnue` est le défaut : un constructeur qui ne reçoit pas l'origine
 * l'avoue. Poser `CasMoyen` « par défaut » est un mensonge dès qu'on ne sait pas.
 */
type OrigineBorne = 'Inconnue' | 'CasMoyen' | 'CasDesign' | 'DonneeBasse' | 'DonneeHaute';
```

> ⚠️ **Corrigé le 12/11/2026** (constat V-04 de l'audit de vérification).
>
> Cette interface décrivait `plage` comme un objet anonyme
> `{ min, max, niveau }`. Le code porte maintenant `origine_min` /
> `origine_max` (type `OrigineBorne`), et **aucun** constructeur ne devine.
>
> C'est la correction du défaut bloquant G-04 : le rapport imprimait
> `autre bord : 5,9265 m (cas moyen)` sur une valeur qui n'était ni moyenne ni
> de design, parce que l'origine était déduite de la position dans la plage.
> Depuis l'UQ (enveloppe de quatre évaluations), la position ne dit plus rien.

**Décision — c'est la structure la plus importante du document :**

Une réponse d'ingénierie ne peut pas être un nombre nu. Elle porte **cinq choses** :

| Élément | Pourquoi |
| --- | --- |
| `valeur` | la réponse |
| `plage` | un chiffre sans incertitude n'est pas un résultat, c'est une affirmation |
| `provenance` | `[V]`/`[L]`/`[C]`/`[NV]` — d'où vient la formule ou la donnée |
| `biais` | les biais connus, affichés avec le chiffre (voir ci-dessous) |
| `manques` | ce qui empêcherait de répondre mieux |

> ⚠️ **Corrigé le 12/11/2026 (audit global, constat G-18).** Ce paragraphe disait
> « quatre choses » en listant cinq lignes, et « les **trois** biais connus du
> bassin » alors que le code en déclare **quatre** depuis le round 52.
>
> Les biais ne sont d'ailleurs plus « ceux du bassin » : ils sont séparés par
> **nature** depuis le constat G-05 —
>
> | Méthode | Contenu |
> | --- | --- |
> | `BiaisConnu::du_bassin()` | 3 biais du modèle réduit |
> | `BiaisConnu::de_la_formule_eurotop()` | 1 biais mesuré sur 6 057 essais CLASH |
> | `BiaisConnu::systematiques()` | les 4, registre complet pour l'écran |
>
> Poser le biais EurOtop sur un résultat Van der Meer est faux : c'est
> exactement ce que G-05 a corrigé.

---

# PARTIE 3 — LES SEPT PACKAGES ET LEURS INTERFACES

## 3.1 La carte

```
                        ┌─────────────────────┐
                        │   packages/domain   │  types purs, ZÉRO dépendance
                        └──────────┬──────────┘
              ┌────────────────────┼────────────────────┐
              │                    │                    │
    ┌─────────▼────────┐ ┌─────────▼────────┐ ┌────────▼─────────┐
    │ packages/physics │ │ packages/models  │ │ packages/knowledge│
    │ formules [L][V]  │ │ ONNX, ANN        │ │ traçabilité       │
    └─────────┬────────┘ └─────────┬────────┘ └────────┬─────────┘
              └────────────────────┼────────────────────┘
                        ┌──────────▼──────────┐
                        │  packages/geometry  │  CAD → GLB
                        └──────────┬──────────┘
              ┌────────────────────┼────────────────────┐
    ┌─────────▼─────────┐ ┌────────▼────────┐ ┌────────▼─────────┐
    │    apps/agent     │ │    apps/web     │ │ packages/protocols│
    │ acquisition       │ │ interface       │ │ SBG, NMEA (existe)│
    └───────────────────┘ └─────────────────┘ └───────────────────┘

                        packages/types (existe, à étendre)
```

## 3.2 Le tableau des dépendances

| Package | Dépend de | N'a PAS le droit de dépendre de |
| --- | --- | --- |
| **domain** | *(rien)* | tout le reste |
| **physics** | domain, knowledge | models, web, agent |
| **models** | domain, knowledge | web, agent |
| **knowledge** | domain | physics, models, web |
| **geometry** | domain | physics, models, web |
| **protocols** | types | domain, physics, web |
| **web** | domain, physics, models, geometry, protocols | agent *(direct)* |
| **agent** | domain, protocols | physics, web, geometry |

**Règle d'or : `apps/web` ne calcule aucune physique.** Elle appelle `packages/physics`
et affiche. Toute formule trouvée dans un composant React est un défaut d'architecture.

## 3.3 L'interface `physics` — le contrat

```typescript
// packages/physics/src/index.ts
interface ModelePhysique<TEntree, TSortie> {
  readonly id: string;                    // "houle.dispersion"
  readonly nom: string;                   // "Relation de dispersion"
  readonly source: SourcePreuve;          // [L] CIRIA C683 ch.5 p.84
  readonly domaine: DomaineValidite;
  resoudre(entree: TEntree): TSortie | ErreurDomaine;
}
```

**Décision :** chaque modèle **exporte sa source et son domaine de validité**. Un
modèle qui sort de son domaine retourne une **erreur typée**, jamais une valeur
extrapolée silencieusement.

```typescript
type ErreurDomaine = {
  readonly type: "HORS_DOMAINE";
  readonly modele: string;
  readonly raison: string;
  readonly entree: unknown;
};
```

## 3.4 L'interface `knowledge` — la traçabilité

```typescript
interface FicheCoefficient {
  readonly symbole: string;          // "Kd"
  readonly valeur: number | null;    // null si non vérifié
  readonly statut: SourcePreuve;
  readonly source: string;           // "CIRIA C683 ch.5 tab.5.5 p.84"
  readonly domaine: string;          // "enrochement 2 couches, houle non-déferlante"
  readonly verifieLe: string | null;
}
```

**C'est ce qui répond à la question *« d'où vient ce 2,0 ? »*** — et c'est ce qu'ASME
V&V 10 niveau 2 exige.

## 3.5 L'interface `models` — le perceptron

```typescript
interface ModeleAppris<TEntree, TSortie> {
  readonly id: string;
  readonly version: string;
  /** Poids embarqués (ONNX), taille connue. */
  readonly poidsOctets: number;
  /** Base d'entraînement et sa provenance. */
  readonly entrainement: string;      // "CLASH 20050101, 10 512 essais"
  /** Incertitude propre du modèle, mesurée sur un jeu de test tenu à part. */
  readonly incertitude: number | null;
  predire(entree: TEntree): TSortie;
}
```

---

# PARTIE 4 — CE QUE LE DOMAINE INTERDIT

Ces interdictions viennent de `PRODUCT.md` et de `PROJET.md` §8. Elles sont
**structurelles**, pas des conventions de style.

| Interdit | Pourquoi | Comment le type l'impose |
| --- | --- | --- |
| Une valeur absente vaut `0` | un `0` mesuré et un `0` par défaut sont indiscernables | tout champ peut être `null`, jamais de défaut numérique |
| Un chiffre sans provenance | on ne peut pas le défendre devant un client | `Result.provenance` est **obligatoire** |
| Une extrapolation silencieuse | hors domaine, le modèle est faux et personne ne le sait | `resoudre()` retourne `ErreurDomaine` |
| Un résultat `[NV]` présenté comme acquis | c'est un chiffre fabriqué | `Result.provenance === "NV"` doit être traité par l'interface |
| Une formule dans l'interface | elle échappe à la V&V | la dépendance `apps/web → packages/physics` |

---

# PARTIE 5 — LA MIGRATION DEPUIS LE CODE ACTUEL

## 5.1 Ce qui entre dans le domaine

| Élément actuel | Destination |
| --- | --- |
| `packages/types` | **fusionne** dans `domain` (ou `domain` le réexporte) |
| `mooringArrangement.ts` | `geometry` — les 25 instances deviennent des **données** de structure |
| `catenary.ts` | `physics` — solveur deux zones, déjà testé `[C]` |
| `vesselConfig.ts` | `domain` — la coque 1:100 devient **une** `Structure` parmi d'autres |

## 5.2 Ce qui ne migre pas

| Élément | Raison |
| --- | --- |
| `VesselMotionViewport.tsx` (843 l.) | codé pour un navire unique, refonte complète (vague 4) |
| `ship3d/scene/PremiumBasin.ts` | un bassin fermé à murs n'est pas le sujet |
| `ship3d/vessel/quay.ts` | conçu sur une erreur (quai au milieu du bassin) |

## 5.3 L'ordre de migration

```
1. packages/domain           types + tests unitaires (aucune physique)
2. packages/knowledge        registre de coefficients, vide au départ
3. packages/physics/houle    dispersion, Airy, Ursell — avec V&V de code
4. apps/web                  consomme le domaine ; la physique sort des composants
5. packages/geometry         le CAD existant, réorganisé
```

**Le domaine ne dépend de rien. Il peut être écrit et testé seul, en premier.**

---

# PARTIE 6 — LE CRITÈRE D'ACCEPTATION DE CE PACKAGE

`packages/domain` sera considéré comme livré quand :

| # | Critère | Preuve |
| --- | --- | --- |
| 1 | Les six `StructureType` existent, dont trois marqués non supportés | test unitaire |
| 2 | Un `Case` complet peut être construit et sérialisé | test |
| 3 | Un `Result` **ne peut pas** être construit sans provenance | test qui échoue à la compilation |
| 4 | Un champ absent reste `null`, jamais `0` | test |
| 5 | `packages/domain` n'importe **aucun** autre package | test qui vérifie `package.json` |
| 6 | La migration de `packages/types` ne casse aucun des 789 tests | `npm test` |

**Aucun de ces critères n'est rempli aujourd'hui.**

---

# CE QUI N'EST PAS DÉCIDÉ ICI

- le choix React vs autre chose (décision de la vague 4)
- la structure exacte des fichiers dans chaque package
- les formules elles-mêmes (elles vont dans `REFERENCE.md`, une par une, sourcées)
- le plan de V&V (c'est `docs/PLAN_VV.md`, document suivant)
