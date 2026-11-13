# AUDIT DE L'ARCHITECTURE EXISTANTE

> **Décision prise (§PROJET 5.2) :** outil **INTERNE**, périmètre **élargi**.
>
> Périmètre confirmé par le LEM : **ports, sablettes (chenaux/dragage), barrages,
> stations de dessalement, tenue de navire**. Pas seulement l'amarrage.
>
> Conséquence : l'architecture actuelle est dimensionnée pour **un** cas d'usage. Elle
> doit être refaite pour **cinq**, plus un sixième à venir.
>
> **Ce document est un constat, pas une proposition.** Il mesure ce qui existe, dit ce
> qui est réutilisable, ce qui doit tomber, et pourquoi. Aucune ligne de code n'est
> écrite avant validation.

---

# PARTIE 1 — INVENTAIRE MESURÉ

## 1.1 Le code réel

| Élément | Fichiers TS | Poids | Rôle actuel |
| --- | --- | --- | --- |
| `apps/agent` | 30 | 47 Mo | Serveur Node : acquisition série SBG, WebSocket, enregistrement |
| `apps/web` | 142 | 15 Mo | React 19 + Vite 6 + Three.js, l'interface |
| `packages/types` | 5 | 99 ko | Types partagés |
| `packages/protocols` | 14 | 136 ko | Décodeurs SBG (sbgECom, NMEA) |
| **Total code** | **191** | **62 Mo** | |

**191 fichiers TypeScript.** C'est une base existante réelle, pas une maquette.

## 1.2 Les dossiers hors code

| Dossier | Poids | Contenu réel | Verdict |
| --- | --- | --- | --- |
| `.codex-run` | **259 Mo** | Profils Chrome headless (5 dossiers de profils) | 🗑️ **débris de mes agents** |
| `.refs` | **246 Mo** | PDF de référence + scripts de vérification | ⚠️ contenu précieux, mal rangé |
| `ex` | **26 Mo** | Sources `sbgECom` extraites, 5 versions | ⚠️ doc protocole, voir §1.3 |
| `arch` | 5 Mo | Les mêmes, en `.tgz` | ⚠️ doublon de `ex` |
| `.snapshots` | 1,1 Mo | Captures PNG | 🗑️ débris |
| `.pylibs` | 3,8 Mo | Bibliothèques Python | ⚠️ doublon du `.venv` |
| `_sbg_primary_src`, `sbgcrc` | 609 ko | Sources `sbgECom` éclatées à plat | ⚠️ 3ᵉ doublon |
| `sandbox_ui_mockups` | 151 ko | **4 prototypes UI + tokens CSS** | ✅ **précieux, voir §1.4** |
| `data/houle` | 138 ko | Données Copernicus téléchargées | ✅ **à garder** |
| `logs`, `test-replay-*` | 5 ko | Journaux, dossiers de test vides | 🗑️ |

**Total des dossiers hors code : ~542 Mo, dont environ 262 Mo de débris purs.**

## 1.3 Le cas `sbgECom` — trois copies du même chose

Les sources du protocole SBG Systems existent en **trois exemplaires** :

```
ex/ecom_5_1_708-stable/...        sources extraites, 5 versions
arch/ecom_5_1_708-stable.tgz      les mêmes, archivées
_sbg_primary_src/...              extrait à plat
sbgcrc/...                        extrait à plat, préfixé par version
```

**C'est de la dépendance externe**, pas du code du LEM. Elle doit vivre dans **un seul
endroit**, versionné, avec sa licence.

## 1.4 Les prototypes UI — le seul actif de design

`sandbox_ui_mockups/` contient :

| Fichier | Poids | Ce qu'il apporte |
| --- | --- | --- |
| `tokens.css` | 6,9 ko | **Le système de tokens** |
| `components.css` | 8,2 ko | Composants |
| `layout.css` | 7,5 ko | Grille |
| `proto_1_aerospace_hud.html` | 18,2 ko | Monde aérospatial |
| `proto_2_swiss_precision.html` | 16,3 ko | Monde suisse |
| `proto_3_cyber_glass.html` | 17,1 ko | Monde cyber |
| `proto_4_kongsberg_bridge.html` | 15,9 ko | **Monde passerelle maritime** |
| `twinViewport3D.js` | 21 ko | Viewport 3D |
| `telemetryEngine.js` | 15,5 ko | Moteur de télémétrie simulé |
| `simulator.js` | 5,4 ko | Simulateur |
| `app.js` | 11 ko | Application |
| `themeManager.js` | 3,5 ko | Thèmes |

**C'est un vrai travail de design**, avec quatre directions visuelles explorées.

⚠️ **Mais ils chargent three.js depuis un CDN** (`cdnjs.cloudflare.com`) — interdit par
`PRODUCT.md` : *« Fonctionne hors ligne sur le réseau du laboratoire. Aucune dépendance
CDN. »* À reprendre, pas à copier tel quel.

---

# PARTIE 2 — CE QUE L'ARCHITECTURE ACTUELLE NE PEUT PAS FAIRE

Le périmètre élargi casse l'architecture actuelle sur cinq points. Ce ne sont pas des
défauts de qualité — ce sont des incompatibilités de **conception**.

## 2.1 Le domaine est codé en dur : « navire »

**Constat** : le code est bâti autour d'un objet unique — la coque 1:100.
`HULL_PARAMS`, `VESSEL`, `createTestVessel`, `ship3d/`, `vessel/`, `ShipMotionViewport`.

**Ce que le périmètre demande** : cinq objets d'étude différents.

| Objet | Grandeur physique dominante | Ce qui le caractérise |
| --- | --- | --- |
| **Port** | agitation, tenue des navires à quai | bassin abrité, diffraction |
| **Sablette** | transport sédimentaire, tirant d'eau | affouillement, chenal |
| **Barrage** | charge hydraulique, stabilité | niveau amont/aval, crue |
| **Dessalement** | prise d'eau, rejet de saumure | densité, dilution, courant |
| **Tenue de navire** | mouvements 6 DOF | RAO, amarrage |
| **Ouvrage de protection** | stabilité des blocs | Hudson, Van der Meer |

**Sept physiques, un seul code.** L'architecture actuelle ne les distingue pas.

## 2.2 Il n'existe aucune notion de « cas d'étude »

**Constat** : l'application gère des **sessions** d'acquisition. Une session, c'est un
enregistrement de télémétrie.

**Ce que le périmètre demande** : un **cas d'étude** est autre chose.

```
Un cas = une structure + un site + un état de mer + une question + une réponse
```

Exemples :
- *« La digue de Bou-Ismail tient-elle sous Hs100 = 7,03 m ? »*
- *« Le chenal de la sablette X s'ensable-t-il à quelle vitesse ? »*
- *« Le porte-conteneurs au poste 12 d'Arzew casse-t-il ses amarres par Hs = 1,5 m ? »*

**Rien dans le code actuel ne représente un cas d'étude.** C'est le manque le plus grave.

## 2.3 Aucune notion de modèle physique versionné

**Constat** : la physique est éparpillée — dans `MooringPanel.tsx`, dans `catenary.ts`,
dans `fea_bitte.py`, dans `seakeeping`.

**Ce que la V&V exige** (ASME V&V 10) : chaque modèle physique a une **identité** —
nom, version, source de ses coefficients, domaine de validité, niveau de preuve.

**Aujourd'hui, une formule de caténaire n'a pas de fiche d'identité.**

## 2.4 Le temps réel est présupposé

**Constat** : la boucle de rendu, le WebSocket, l'horloge d'acquisition — tout suppose un
flux continu.

**Ce que le périmètre demande** : les cinq cas d'études sont surtout **calculatoires**.
Un ingénieur veut une réponse en 2 secondes, sans capteur branché.

**Le temps réel devient un mode parmi d'autres**, pas le mode principal.

## 2.5 La traçabilité est locale, pas systémique

**Constat** : `ProvenanceStack.tsx` trace les **voies de mesure**. C'est bien fait.

**Ce que la V&V exige** : tracer aussi **chaque coefficient physique** jusqu'à son
ouvrage, sa page, son statut. Un `Kd = 2,0` doit être cliquable jusqu'à
« CIRIA C683 ch.5 tableau 5.5, p.84 ».

**Aucun mécanisme pour ça aujourd'hui.**

---

# PARTIE 3 — CE QUI EST RÉUTILISABLE

Tout n'est pas à jeter. Voici ce qui a de la valeur.

## 3.1 Réutilisable tel quel ou presque

| Élément | Pourquoi |
| --- | --- |
| **`packages/protocols`** (136 ko) | Décodeurs SBG, NMEA. Indépendant du domaine. **À garder.** |
| **`packages/types`** (99 ko) | Types partagés. À étendre, pas à refaire. |
| **`apps/agent`** (47 Mo) | Serveur série + WebSocket. Fonctionne. **À garder en l'isolant.** |
| **`cad/`** (build123d, 12 pièces) | Paramétrique vérifié. **À garder comme générateur de structures.** |
| **`data/houle/`** | Données Copernicus. **À garder.** |
| **`scripts/verify*.mjs`** | Vérificateurs. Principe excellent, à généraliser. |
| **`docs/recherche/`** (1,1 Mo) | La base de connaissance. **Le vrai capital.** |
| **`docs/REFERENCE.md`**, **`docs/PROJET.md`** | Les références. |

## 3.2 Réutilisable en le repensant

| Élément | Ce qu'il faut garder | Ce qu'il faut changer |
| --- | --- | --- |
| **`sandbox_ui_mockups`** | Les tokens, la direction « passerelle maritime » | Retirer le CDN, généraliser au-delà du navire |
| **`ProvenanceStack`** | Le principe de traçabilité par ligne | L'étendre aux coefficients physiques |
| **`catenary.ts`** | Le solveur deux zones, corrigé et testé | Le sortir de l'UI vers `packages/physics` |
| **`cad/mooring_*.py`** | La méthode paramétrique | Séparer « outil de génération » de « scène 3D » |

## 3.3 À jeter

| Élément | Pourquoi |
| --- | --- |
| **`VesselMotionViewport`** (843 lignes) | Codé en dur pour un navire ; quatre corrections de caméra successives n'ont pas suffi |
| **`ship3d/vessel/quay.ts`** | Conçu sur une mauvaise compréhension du sujet (quai au milieu du bassin) |
| **Toute la scène 3D actuelle** | Ne représente pas le bon objet d'étude |
| **Les 25 instances d'amarrage** | Utiles comme **données**, pas comme scène |
| **`ship3d/scene/PremiumBasin.ts`** | Un bassin fermé à murs n'est pas le sujet |

---

# PARTIE 4 — L'ARCHITECTURE CIBLE

Proposition. **À valider avant toute réalisation.**

## 4.1 Le principe : le domaine au centre, pas l'interface

```
                    ┌──────────────────────────┐
                    │   packages/domain        │  ← LE CŒUR
                    │   cas d'étude, structures│
                    │   sites, états de mer    │
                    └────────────┬─────────────┘
                                 │
        ┌────────────────────────┼────────────────────────┐
        │                        │                        │
┌───────▼────────┐      ┌────────▼───────┐      ┌────────▼────────┐
│ packages/      │      │ packages/      │      │ packages/       │
│ physics        │      │ models         │      │ knowledge       │
│ formules       │      │ ONNX, ANN      │      │ traçabilité     │
│ sourcées       │      │ substitution   │      │ des coefficients│
└───────┬────────┘      └────────┬───────┘      └────────┬────────┘
        │                        │                        │
        └────────────────────────┼────────────────────────┘
                                 │
        ┌────────────────────────┼────────────────────────┐
        │                        │                        │
┌───────▼────────┐      ┌────────▼───────┐      ┌────────▼────────┐
│ apps/agent     │      │ apps/web       │      │ packages/       │
│ acquisition    │      │ interface      │      │ geometry        │
│ SBG, capteurs  │      │ (ne calcule    │      │ CAD paramétrique│
│                │      │  RIEN)         │      │ → GLB           │
└────────────────┘      └────────────────┘      └─────────────────┘
```

**Règle d'or : `apps/web` ne calcule aucune physique.** Elle affiche ce que
`packages/physics` a produit.

## 4.2 Les sept packages

| Package | Responsabilité | Contenu |
| --- | --- | --- |
| **`domain`** | Les objets métier | `Case`, `Structure`, `Site`, `SeaState`, `Result` |
| **`physics`** | Les formules | Houle, EurOtop, Morison, Hudson/Van der Meer, Goda, affouillement |
| **`models`** | Les modèles appris | EurOtop-ANN (ONNX), modèles de substitution |
| **`knowledge`** | La traçabilité | Registre des coefficients avec source et statut |
| **`geometry`** | Le CAD | Structures paramétriques → GLB |
| **`protocols`** | SBG, NMEA | *(existe déjà)* |
| **`types`** | Types partagés | *(existe déjà)* |

## 4.3 Le cas d'étude — l'objet central

```typescript
interface Case {
  id: string;
  type: StructureType;        // PORT | BEACH | DAM | DESALINATION | VESSEL
  site: Site;                 // coordonnées, bathymétrie, données Copernicus
  structure: Structure;       // géométrie + matériaux
  seaStates: SeaState[];      // spectres, niveaux d'eau, courants
  question: Question;         // ce qu'on demande au modèle
  result?: Result;            // la réponse + plage + provenance
}
```

**Tout le logiciel tourne autour de ça.** L'interface crée des cas, `physics` les
résout, `knowledge` trace les coefficients, `geometry` les visualise.

## 4.4 Les cinq types de structure et leur physique

| Type | Physique principale | Formules | Module |
| --- | --- | --- | --- |
| **PORT** | agitation, tenue à quai | diffraction, RAO, amarrage | 1, 3 |
| **BEACH** (sablette) | transport sédimentaire | affouillement, tirant d'eau | 7 |
| **DAM** (barrage) | charge hydraulique | stabilité, franchissement | 2, 5 |
| **DESALINATION** | prise et rejet | densité, dilution, courant | 1, 7 |
| **VESSEL** (tenue) | mouvements 6 DOF | RAO, caténaire | 1, 3 |

**Chaque type a sa fiche de modèle** dans `REFERENCE.md`, avec ses formules et leur
statut de preuve.

---

# PARTIE 5 — CE QUI DÉBLOQUE LE PÉRIMÈTRE ÉLARGI

## 5.1 Trois nouvelles formules à acquérir

Le périmètre ajoute trois physiques qu'on n'avait pas :

| Physique | Formulaire | Statut |
| --- | --- | --- |
| **Transport sédimentaire / affouillement** | Sumer & Fredsøe (2002) | ❌ **livre absent** |
| **Barrage / charge hydraulique** | ? | ❌ **non couvert** |
| **Densité / saumure (dessalement)** | ? | ❌ **non couvert** |

Les deux premiers manques sont **dans le périmètre que tu viens de définir.** Il faut
décider : on les couvre maintenant, ou dans une vague ultérieure ?

## 5.2 Ce qu'il faut demander au LEM

Le périmètre élargi impose des questions qui n'existaient pas :

| # | Question | Pourquoi |
| --- | --- | --- |
| 1 | **Quels bassins pour quels essais ?** | un bassin de 26 m ne teste pas une sablette |
| 2 | **Quelle instrumentation ?** sondes de houle, courantomètres, sédiment ? | conditionne les données disponibles |
| 3 | **Le LEM a-t-il déjà fait des essais de barrage / dessalement ?** | sinon, pas de données de calibration |
| 4 | **Quelle est la réalité des données des deux classeurs (138 240 lignes) ?** | risque R9 |
| 5 | **Quel délai attendu ? Le client interne pousse-t-il à une date ?** | planning |

---

# PARTIE 6 — CE QUI N'EST PAS DÉCIDÉ PAR CE DOCUMENT

Explicitement hors périmètre de cet audit :

- le choix technologique (garder React ? changer de framework ?)
- la structure exacte des dossiers
- le plan de migration
- les dates

**Ces décisions viennent après validation de l'architecture cible.**

---

# SYNTHÈSE EN UNE PAGE

| Question | Réponse |
| --- | --- |
| Combien de code existe ? | 191 fichiers TypeScript, 62 Mo |
| Est-il réutilisable ? | Les protocoles, les types, l'agent, le CAD, la recherche : **oui** |
| Qu'est-ce qui doit tomber ? | **La scène 3D, le viewport navire, le quai** — conçus sur un mauvais sujet |
| Quel est le manque le plus grave ? | **Aucune notion de cas d'étude** |
| Combien de débris ? | **262 Mo** de profils Chrome et doublons `sbgECom` |
| Que faire d'abord ? | Valider l'architecture cible (§4), puis écrire les specs |
| Que couvre le périmètre ? | 5 domaines + 1 à venir, **7 physiques différentes** |

---

# PARTIE 7 — DÉCISION D'ARCHITECTURE : APPLICATION DESKTOP

> **Décision prise le 11/11/2026** (goal §AUTORISATION). Révisée le même jour après
> vérification des chiffres de maintenance des deux écosystèmes de port série.

## 7.1 Le constat

Le logiciel actuel est une **application web** : `apps/agent` (serveur Node) +
`apps/web` (navigateur). Le serveur existe **uniquement** parce qu'un navigateur ne
peut pas ouvrir un port série.

**C'est un contournement, pas un choix.**

## 7.2 Pourquoi le web est disqualifié

| Contrainte | Navigateur | Desktop |
| --- | --- | --- |
| **Port série (SBG, Daqboard)** | ❌ impossible sans agent tiers | ✅ accès direct |
| **Accès fichiers** (sessions, exports) | ❌ sandbox | ✅ |
| **Hors ligne garantie** | ⚠️ dépend d'un serveur | ✅ binaire autonome |
| **Démarrage** | navigateur + serveur + 2 ports | double-clic |

`PRODUCT.md` exige déjà : *« Fonctionne hors ligne sur le réseau du laboratoire »*.
L'architecture web à deux processus est **en tension** avec cette exigence.

## 7.3 Les chiffres vérifiés

### Tailles et ressources `[V]`

| | Tauri 2 | Electron |
| --- | --- | --- |
| Installateur | **6-12 Mo** | 95-187 Mo |
| RAM au repos | **25-38 Mo** | 215-350 Mo |
| Démarrage à froid | **0,3-0,8 s** | 1,8-3,2 s |

### Maintenance des deux bibliothèques série `[V]` — vérifié via l'API GitHub le 11/11/2026

| Bibliothèque | Étoiles | Dernière MAJ | Forks | Issues |
| --- | --- | --- | --- | --- |
| **`serialport-rs`** (Rust) | **759** | **2026-09-08** | 182 | 107 |
| `@serialport/bindings-cpp` (Node) | 31 | 2026-01-02 | — | 31 |

**Le Rust est 24 fois plus adopté et plus récemment maintenu que le Node.**

⚠️ Ce chiffre corrige une première analyse. Le README de `serialport-rs` affiche
*« looking for maintainers »*, ce qui avait fait écarter Tauri — mais l'activité réelle
(759 ★, MAJ septembre 2026) contredit cette impression. **Lire un README ne suffit pas ;
il faut mesurer l'activité.**

## 7.4 Le cas d'usage réel — pourquoi il tranche

Notre application n'est pas « une app avec un peu de matériel ». C'est :

| Fonction | Charge | Langage |
| --- | --- | --- |
| Acquisition série SBG | flux continu, haute cadence | **Rust** — pas de pause GC |
| 24 voies d'effort | flux continu | **Rust** |
| Physique (houle, EurOtop, stabilité) | calculs à < 2 s | **Rust** |
| Perceptron de substitution | inférence | `tract` (ONNX pur Rust) |
| Visualisation 3D | rendu | Three.js dans la WebView |

**Le GC de Node s'arrête pendant les transferts de tampon.** Pour une acquisition
continue, c'est une source de perte de trames. Rust la supprime par construction `[V]`.

## 7.5 La décision

> **Tauri 2 + Rust, interface React 19 + TypeScript.**

| Couche | Technologie | Justification |
| --- | --- | --- |
| Interface | React 19 + TS | **réutilisable tel quel** depuis `apps/web` |
| Backend | **Rust (Tauri 2)** | série sans GC, mémoire maîtrisée |
| Physique | **Rust** (`packages/physics`) | testable, portable, rapide |
| Perceptron | `tract` (ONNX Rust pur) | pas de dépendance C++ |
| Port série | `serialport-rs` 4.10 | 759 ★, maintenu |
| 3D | Three.js | inchangé |
| Fichiers | Rust natif | plus de sandbox |

### Ce qu'on perd

- Le code TypeScript du backend agent (`apps/agent`, 30 fichiers) — **à réécrire en Rust**
- Le modèle de sécurité permissif d'Electron (mais on n'en veut pas)

### Ce qu'on gagne

| Gain | Valeur |
| --- | --- |
| Installateur | **6 Mo** au lieu de 95 |
| RAM | **38 Mo** au lieu de 215 |
| Démarrage | **0,3 s** au lieu de 1,8 |
| Pauses GC | **aucune** |
| Processus | **un seul** — plus de serveur, plus de port, plus de WebSocket |
| Permissions | explicites et auditables |

## 7.6 Pourquoi le backend Node doit être réécrit de toute façon

Le plan (`PROJET.md` §5.2) dit qu'il faut **supprimer le processus séparé** et le
WebSocket. Cela signifie que `apps/agent` **ne survivra pas** à la refonte, quel que
soit le framework retenu.

**Autant réécrire une fois, dans le bon langage.**

## 7.7 Conséquence sur la structure

```
APRÈS
apps/desktop/            Tauri : processus principal = backend Rust
  src-tauri/src/           acquisition, fichiers, commandes
  src/                     interface React (ex apps/web)
packages/
  domain/                  types partagés — Rust + génération TS
  physics/                 formules — Rust
  models/                  perceptron — Rust (tract)
  knowledge/               traçabilité — Rust
  geometry/                CAD → GLB
  protocols/               décodeurs SBG — Rust
```

⚠️ **`protocols` doit être réécrit en Rust** : les décodeurs sbgECom existent en C
(dans `ex/`), et Rust peut les porter directement. En Node ils passent par un binding.

## 7.8 Les conditions de retour à Electron

On reviendrait à Electron si **l'une** de ces conditions est vraie :

| Condition | Pourquoi |
| --- | --- |
| Rust s'avère impossible sur le poste du LEM | ⏳ **attend B3** (matériel cible) |
| Le portage des décodeurs SBG s'avère infaisable | à évaluer en vague 1 |
| L'équipe du LEM ne peut pas maintenir du Rust | ⏳ **à confirmer avec LO** |

**Point d'attention :** le LEM devra maintenir du Rust. C'est une compétence différente
de TypeScript. **À valider avec LO** — c'est une décision qui engage les personnes, pas
la technique.

## 7.9 Quand faire la migration

**Pas maintenant.** Elle appartient à la **vague 4** (frontend) et à la **vague 2**
(physique, qui décidera si la physique est en Rust ou en WASM).

Ce qui est décidé maintenant : **la cible est Tauri + Rust**. Le code écrit à partir
d'aujourd'hui doit pouvoir y aller sans réécriture — donc `packages/` ne doit dépendre
ni de Node, ni du navigateur, ni d'Electron.