# PLAN DE GESTION DE PROJET — SBG Ops / LEM

> **Ce que ce document est.** La réponse à une question simple : *avant d'écrire une
> ligne de code, qu'est-ce qu'un bureau d'études produit ?*
>
> **Ce que ce document n'est pas.** Un plan de projet inventé par un modèle de langage.
> Chaque section s'appuie sur un cadre publié, cité.
>
> | Cadre | Ce qu'il apporte | Référence |
> | --- | --- | --- |
> | **ISO/IEC/IEEE 15288:2023** | Les processus du cycle de vie d'un système | `iso.org/standard/81702.html` |
> | **ASME V&V 10-2006** (rév. 2019) | La hiérarchie vérification / validation / UQ | `asme.org/.../vvuq-intro-module-combined-v3.pdf` |
> | **ISO 23247-2:2021** | Le cadre du jumeau numérique | `iso.org/standard/78743.html` |
>
> **Convention de preuve** (identique à `REFERENCE.md`) :
> `[V]` vérifié en ligne · `[L]` lu dans un ouvrage · `[C]` calculé · `[NV]` non vérifié.

---

# PARTIE 0 — Pourquoi ce document existe

Le projet a déjà produit 800 ko de recherche, 12 pièces CAD, 789 tests verts, et une
scène 3D qui ne ressemble à rien.

**C'est le symptôme d'un projet sans cadrage.** On a construit avant de définir ce qu'on
construisait. Un bureau d'études ne fait pas ça.

Le guide ASME V&V 10 ouvre par cet avertissement [V] :

> « A proper hierarchy of VVUQ activities must be followed to **avoid a build up of
> uncertainties** »

Et ISO 15288 [V] :

> « The first few phases bring to light **whether the project is even worth undertaking** »

**C'est exactement ce qu'on n'a pas fait.** Ce document rattrape ça.

---

# PARTIE 1 — LA SÉQUENCE NORMALE D'UN PROJET

## 1.1 Les phases, telles qu'un bureau d'études les vit

Ce n'est pas ma structure. C'est ce que produisent les deux cadres croisés.

```
PHASE 0  CADRAGE          → « le projet vaut-il la peine ? »
PHASE 1  EXIGENCES        → « qu'est-ce qu'on doit livrer, précisément ? »
PHASE 2  ARCHITECTURE     → « comment le découpe-t-on ? »
PHASE 3  PLAN V&V         → « comment saura-t-on qu'on a réussi ? »
PHASE 4  RÉALISATION      → code, par module, avec ses tests
PHASE 5  VÉRIFICATION     → « le code fait-il ce que la spec dit ? »
PHASE 6  VALIDATION       → « le modèle reproduit-il la réalité ? »
PHASE 7  MISE EN SERVICE  → transfert au client, formation, maintenance
```

**Le code ne commence qu'à la phase 4.** On est actuellement coincé entre 1 et 2.

## 1.2 La correspondance avec les processus ISO 15288

| Notre phase | Processus 15288 | Ce qu'il impose |
| --- | --- | --- |
| 0. Cadrage | *Business or Mission Analysis* | définir le problème et la solution de référence |
| 1. Exigences | *Stakeholder Needs → System Requirements Definition* | transformer le besoin en exigences **vérifiables** |
| 2. Architecture | *Architecture Definition → Design Definition* | découper en éléments avec des **interfaces** |
| 3. Plan V&V | *Verification Planning* (implicite, couplé à chaque exigence) | chaque exigence a **sa** méthode de preuve |
| 4. Réalisation | *Implementation* | construire |
| 5. Vérification | *Verification* | prouver que le code fait ce que la spec dit |
| 6. Validation | *Validation* | prouver que le modèle prédit la réalité |
| 7. Mise en service | *Transition, Operation, Maintenance* | transférer et maintenir |

**Point critique** [V, 15288] : la **vérification** et la **validation** sont **deux
processus distincts**, pas un seul.

> **Vérification** : « avons-nous construit le système correctement ? » → contre la spec
> **Validation** : « avons-nous construit le bon système ? » → contre le besoin réel

Cette distinction est la clé de tout. Un modèle peut être parfaitement **vérifié**
(tous ses tests passent) et complètement faux en **validation** (il prédit mal).

---

# PARTIE 2 — LA HIÉRARCHIE VVUQ

## 2.1 Les six niveaux (ASME V&V 10)

Le guide ASME impose une **hiérarchie** : chaque niveau réduit une incertitude précise.
Sauter un niveau, c'est laisser une incertitude s'accumuler sans la mesurer [V].

```
┌─────────────────────────────────────────────────────────────────┐
│  1. SQA — Software Quality Assurance                            │
│     Réduit : les bugs logiciels                                 │
│     Comment : revue de code, tests unitaires, CI verte          │
│     Notre état : ✅ 789 tests, typecheck vert                   │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  2. VÉRIFICATION DE CODE                                        │
│     Réduit : les erreurs de discrétisation / solution numérique │
│     Comment : solution manufacturée, ordre de convergence       │
│     Notre état : ❌ RIEN                                        │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  3. VÉRIFICATION DE SOLUTION                                    │
│     Estime : l'incertitude numérique (maillage, pas de temps)   │
│     Comment : étude de convergence mesh/temps                    │
│     Notre état : ⚠️ fait pour la FEA bittes, pas pour la houle  │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  4. CALIBRATION                                                 │
│     Estime : l'incertitude des PARAMÈTRES                       │
│     Comment : ajuster les coefficients sur des données          │
│     Notre état : ❌ RIEN                                        │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  5. VALIDATION                                                  │
│     Estime : l'incertitude de FORME DU MODÈLE                   │
│     Comment : confronter aux mesures de bassin                  │
│     Notre état : ❌ RIEN — c'est le cœur du projet              │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│  6. QUANTIFICATION TOTALE                                       │
│     Combine toutes les incertitudes                             │
│     Désigne la plus grosse → où améliorer en priorité            │
│     Notre état : ❌ RIEN                                        │
└─────────────────────────────────────────────────────────────────┘
```

## 2.2 Conséquence immédiate

**Le projet n'est pas à 20 % ou 80 %. Il est au niveau 1 sur 6.**

Les 789 tests prouvent que le code fait ce qu'il dit. **Ils ne prouvent rien sur la
physique.** C'est le niveau 1, le plus bas.

C'est un constat dur, mais c'est le seul honnête.

## 2.3 Le principe qui découle du niveau 2

La **vérification de code** exige une **solution manufacturée** : on injecte une
solution analytique connue dans les équations, et on vérifie que le code la retrouve
à l'ordre annoncé.

Pour un code de houle, ça veut dire :
- prendre une houle d'Airy de solution exacte connue
- la faire passer dans le code
- vérifier que `u`, `w`, `p` sont retrouvés à `1e-10` près
- vérifier l'**ordre de convergence** quand on raffine

**Sans ça, aucune formule ajoutée plus tard n'est fiable.**

---

# PARTIE 3 — LES DOCUMENTS À PRODUIRE

Un bureau d'études produit ces documents **avant** le code. Voilà la liste, avec ce qui
existe déjà et ce qui manque.

## 3.1 Phase 0 — Cadrage

| Document | Contenu | État |
| --- | --- | --- |
| **Note de cadrage** | le problème, les clients, la valeur, le périmètre | ⚠️ partiel dans `REFERENCE.md` §1-2 |
| **Analyse des parties prenantes** | qui utilise, qui paie, qui valide | ❌ **à écrire** |
| **Registre des risques** | ce qui peut faire échouer le projet | ❌ **à écrire** |
| **Étude d'opportunité** | pourquoi le faire, pourquoi maintenant | ❌ **à écrire** |

## 3.2 Phase 1 — Exigences

| Document | Contenu | État |
| --- | --- | --- |
| **Spécification des exigences** | exigences numérotées, chacune **vérifiable** | ❌ **à écrire** |
| **Cas d'utilisation** | qui fait quoi, dans quel ordre | ❌ **à écrire** |
| **Matrice de traçabilité** | exigence → code → test | ❌ **à écrire** |
| **Critères d'acceptation** | ce qui doit être vrai pour dire « livré » | ⚠️ partiel dans `REFERENCE.md` §13 |

## 3.3 Phase 2 — Architecture

| Document | Contenu | État |
| --- | --- | --- |
| **Document d'architecture** | les modules, leurs responsabilités, leurs interfaces | ⚠️ esquissé dans `REFERENCE.md` §15 |
| **Spécification d'interface** | le contrat entre modules | ❌ **à écrire** |
| **Choix technologiques** | pourquoi ces bibliothèques, ce langage | ⚠️ partiel |

## 3.4 Phase 3 — Plan V&V

| Document | Contenu | État |
| --- | --- | --- |
| **Plan de Vérification & Validation** | pour **chaque** exigence : comment on la prouve | ❌ **à écrire** |
| **Plan de gestion de la configuration** | versions, releases, traçabilité | ❌ **à écrire** |
| **Plan qualité** | qui relit, qui signe, quels seuils | ❌ **à écrire** |

## 3.5 Phases 4-7

| Document | Contenu | État |
| --- | --- | --- |
| **Dossier de vérification** | preuves que le code fait ce que la spec dit | ❌ |
| **Dossier de validation** | preuves que le modèle prédit la réalité | ❌ |
| **Manuel d'utilisation** | comment s'en sert l'opérateur | ⚠️ `docs/operator-guide.md` existe (ancien) |
| **Plan de maintenance** | comment on fait évoluer | ❌ |

---

# PARTIE 4 — LES SEIZE EXIGENCES FONDATRICES

Avant de rédiger une spec complète, il faut **savoir ce qu'on exige**. Voici les
exigences qui découlent directement de la recherche déjà faite, chacune avec sa
méthode de preuve. Elles sont proposées — **pas encore validées par toi.**

## 4.1 Exigences fonctionnelles (F)

| ID | Exigence | Origine | Preuve |
| --- | --- | --- | --- |
| **F-01** | Le système calcule la cinématique de la houle (u, w, du/dt) à toute profondeur pour un état de mer donné | `REFERENCE.md` §6 module 1 | test analytique vs Airy exact |
| **F-02** | Le système choisit la théorie de houle selon le nombre d'Ursell, et **signale** quand aucune ne s'applique | OrcaFlex [V] | test sur les 4 régimes |
| **F-03** | Le système calcule le dépassement `q` d'une digue ou d'un mur selon EurOtop | `REFERENCE.md` §6 module 2 | reproduction des exemples EurOtop |
| **F-04** | Le système calcule la charge de Morison sur un pieu | `REFERENCE.md` §6 module 3 | test vs cas Sarpkaya |
| **F-05** | Le système calcule le nombre de dommages `S_d` et le compare aux seuils | Rock Manual ch.5 équ. 5.100 [L] | test vs cas de digue documenté |
| **F-06** | Le système détermine si une structure tient ou casse sous un état de mer | synthèse de F-03/F-04/F-05 | test sur cas validé |
| **F-07** | Le système importe des états de mer réels depuis Copernicus | `REFERENCE.md` §8 [V] | test sur Bou-Ismail |
| **F-08** | Le système calcule les périodes de retour d'une série de houle | `REFERENCE.md` §9 [V] | test vs Hs100 = 7,03 m documenté |

## 4.2 Exigences de fiabilité (R)

| ID | Exigence | Origine | Preuve |
| --- | --- | --- | --- |
| **R-01** | Aucun chiffre affiché ne vient d'une valeur absente, d'un défaut ou d'un LLM | `PRODUCT.md` règle non négociable | test qui échoue si une valeur par défaut est affichée |
| **R-02** | Tout chiffre affiché porte son statut de provenance `[V]`/`[L]`/`[C]`/`[NV]` | `REFERENCE.md` convention | revue systématique des composants |
| **R-03** | Les trois biais du bassin sont affichés avec chaque prédiction | `REFERENCE.md` Partie II | test sur le composant de résultat |
| **R-04** | Une valeur `[NV]` ne peut pas être présentée comme un résultat | `REFERENCE.md` §24 | test : le composant refuse |
| **R-05** | Chaque grandeur calculée nomme ses entrées et leur qualité | `PRODUCT.md` | revue |

## 4.3 Exigences de non-fonctionnel (N)

| ID | Exigence | Origine | Preuve |
| --- | --- | --- | --- |
| **N-01** | Le système fonctionne hors ligne sur le réseau du laboratoire | `PRODUCT.md` contraintes | test sans réseau |
| **N-02** | Une prédiction s'affiche en moins de 2 secondes | exigence opérateur (à confirmer) | mesure |
| **N-03** | L'application est en français | `PRODUCT.md` | audit chaînes |
| **N-04** | Le système fonctionne sur le matériel du labo (à documenter) | — | **à mesurer** |
| **N-05** | Les **cinq domaines d'étude** partagent un même socle (cas, site, état de mer) | périmètre élargi (§5 bis) | les 5 types résolus par le même `Case` |
| **N-06** | Ajouter un **sixième domaine** ne demande aucun changement au noyau | périmètre élargi | test : un nouveau `StructureType` sans toucher `domain` |

## 4.4 Exigences du périmètre élargi (P)

Le LEM a confirmé **le 11/11/2026** que le périmètre couvre : **ports, sablettes
(chenaux/dragage), barrages, stations de dessalement, tenue de navire**. Ces exigences
n'existaient pas avant cette décision.

| ID | Domaine | Exigence | Physique dominante | Module | Statut de la formule |
| --- | --- | --- | --- | --- | --- |
| **P-01** | **Port** | Prédire l'agitation dans un bassin portuaire et la tenue des navires à quai | diffraction, RAO, amarrage | 1, 3 | ⚠️ `[L]` partiel |
| **P-02** | **Sablette** | Prédire l'ensablement d'un chenal et son tirant d'eau utile | transport sédimentaire, affouillement | 7 | ❌ **formulaire absent** |
| **P-03** | **Barrage** | Évaluer la stabilité d'un ouvrage sous charge hydraulique | charge, franchissement | 2, 5 | ❌ **formulaire absent** |
| **P-04** | **Dessalement** | Prédire la dispersion d'un rejet de saumure | densité, flottabilité, courant | 1, 7 | ❌ **formulaire absent** |
| **P-05** | **Tenue de navire** | Prédire les mouvements 6 DOF et les efforts d'amarrage | RAO, caténaire | — | ❌ **aucun module** — voir DC-03 |
| **P-06** | **Protection côtière** | Prédire la stabilité d'une digue sous houle | Hudson, Van der Meer | 5 | ✅ `[L]` **Rock Manual ch.5 lu** |

**Trois de ces six domaines (P-02, P-03, P-04) n'ont pas de formulaire disponible dans
la bibliothèque actuelle.** C'est le principal manque que le périmètre élargi révèle.

## 4.5 Ce que cette liste révèle

**Vérifié le 11/11/2026 sur le code existant :**

| Exigence | État réel de vérification |
| --- | --- |
| **R-01** | ⚠️ **partiellement rempli** — le mécanisme existe (`NotMeasured`, statut `PROVISIONAL` dans `ExtremaPanel`, `LinkPanel`), mais il n'est pas garanti partout |
| **N-03** | ⚠️ **PARTIEL** (revérifié 13/11/2026) — 174/176 chaînes en français. Les 2 anglaises **ne sont PAS corrigées** : `vues.rs:1249` affiche toujours `"rho_rocher"` et `vues.rs:1251` `"rho_eau"`, en doublon du libellé français `ρrocher`/`ρeau` de `vues.rs:1248`/`:1250`. ⚠️ Le « 54 chaînes » de `PROJET.md:275` comptait l'**ancienne app TypeScript** |
| **P-05** | ❌ **AUCUN CODE** — voir DC-03 |
| **P-06** | ✅ formules `[L]` désormais accessibles (Rock Manual ch.5, 292 p.) |
| **P-02, P-03, P-04** | ❌ **aucun formulaire** — pas de source, pas de code |
| **F-01 à F-08** | ✅ **sept sur huit implémentées** (13/11/2026) — voir le détail ci-dessous |
| **R-02** | ✅ **rempli** (D-02 + RV-02) — les marques viennent du domaine, l'export porte l'avertissement `[NV]` |
| **R-04** | ✅ **rempli** (D-01) — `Resultat::non_verifie` force `[NV]`, `export` le signale |
| **R-03, R-05** | ⚠️ partiel — les biais sont lus du résultat, mais pas testés sur chaque chemin |
| **N-01, N-02** | ✅ **remplis** (audit 13/11/2026) — 0 crate réseau · **2,14 µs** par prédiction (marge ×936) |
| **N-04** | ⚠️ **démarre sur 3 backends** (mesuré 13/11/2026 : défaut, `dx12`, `gl` — voir `docs/audits/AUDIT_EXIGENCES.md`). La 3D wgpu est **désactivée par décision** (`main.rs:239-268` : `initialiser_gpu` retourne `None`, trois tentatives mesurées sans succès), l'écran affiche le plan CPU **et le dit**. ⚠️ **Défaut ouvert** : `main.rs:128-131` remonte exactement 3 niveaux pour trouver `data/`, donc les données sont introuvables avec `CARGO_TARGET_DIR` ou pour un binaire livré hors dépôt |
| **N-05** | ✅ socle *cas/site/état de mer* commun · ⚠️ socle *géométrique* partiel (3 formes / 6 domaines) |
| **N-06** | ✅ **rempli** — `StructureType::TOUS` (`cas.rs`), ajouter une variante apparaît à l'écran |

**Détail F-01 à F-08** (vérifié module par module, 13/11/2026) :

| ID | Exigence | Module | État |
| --- | --- | --- | --- |
| F-01 | Cinématique de houle (u, w, du/dt) | `physics/cinematique.rs` | ✅ |
| F-02 | Théorie selon Ursell, signale hors domaine | idem | ✅ |
| F-03 | Dépassement `q` EurOtop 5.10/5.11 | `physics/eurotop.rs` | ✅ |
| F-04 | Charge de Morison | `physics/morison.rs` | ✅ |
| F-05 | Nombre de dommages `S_d` | `physics/stabilite.rs` | ✅ |
| F-06 | Tient / ne tient pas | `domain/calcul.rs` | ✅ calculé. ⚠️ **confronté** aux 9 essais Djen Djen : la plateforme **reproduit 4 verdicts sur 9** et est **plus pessimiste** que le bassin — voir `docs/audits/CONFRONTATION_DJEN_DJEN.md` |
| F-07 | Import Copernicus | `domain/donnees.rs` | ✅ |
| F-08 | Périodes de retour | `domain/donnees.rs` | ✅ (cible réécrite : `6,269` et non `7,03` — voir `PLAN_VV.md`) |

> ⚠️ **DC-05 de l'audit doc/code du 13/11/2026 — CE TABLEAU ÉTAIT PÉRIMÉ.**
>
> Il affirmait *« F-01 à F-08 : ❌ aucune »* et *« N-01, N-02, N-04, N-05, N-06 : jamais
> posées »*. C'était vrai de l'**ancienne application TypeScript**, pas de la version
> Rust actuelle : six modules de `crates/physics` et neuf de `crates/domain`
> implémentent ces exigences, avec 358 tests.
>
> **Une documentation qui sous-estime l'état du code est aussi fausse qu'une qui le
> surestime** — et elle décourage de chercher ce qui existe déjà.

---

# PARTIE 5 — LA QUESTION QUI N'A PAS ÉTÉ POSÉE

## 5.1 À qui le LEM livre-t-il ?

On a construit un logiciel. **On n'a jamais défini le client.**

Trois hypothèses, qui donnent trois logiciels différents :

### Hypothèse A — Outil interne de l'ingénieur du LEM
- L'utilisateur est un ingénieur du labo, qui connaît la physique
- Il veut **aller vite** et avoir **la formule exacte**
- L'interface peut être dense, technique
- **Contrainte : 2 secondes, pas 2 heures**

### Hypothèse B — Outil de vente pour les appels d'offres
- L'utilisateur est un client, une autorité portuaire
- Il veut **comprendre en dix secondes** que le LEM sait faire
- L'interface doit être spectaculaire et pédagogique
- **Contrainte : le 3D porte le sens**

### Hypothèse C — Produit séparé, vendu par le LEM
- Le LEM devient éditeur de logiciel
- Il faut un support, des mises à jour, un modèle économique
- **Contrainte : périmètre beaucoup plus large**

**Ces trois sont incompatibles sur la priorité.** La A privilégie la précision, la B la
démonstration, la C la robustesse.

**Le projet actuel oscille entre A et B sans jamais trancher.** C'est pour ça que
certains jours on optimise le rendu 3D, et d'autres jours les formules FEA.

## 5.2 DÉCISION PRISE — 11/11/2026

> **Le LEM a tranché : outil INTERNE, avec périmètre élargi.**

### Ce que « interne » implique

| Conséquence | Détail |
| --- | --- |
| **L'utilisateur est un ingénieur du LEM** | connaît la physique, veut la formule exacte et la vitesse |
| **Contrainte de vitesse : 2 secondes** | ⚠️ **interdit le CFD** — confirme le choix « formules + modèles de substitution » |
| **L'interface peut être technique** | pas besoin de pédagogie pour un client ; densité acceptée |
| **Pas de support commercial** | pas de licence, pas de mises à jour publiques, pas de documentation client |
| **Provenance obligatoire mais différée** | l'ingénieur veut savoir d'où vient le coefficient, mais peut déplier |

### Ce que « périmètre élargi » implique

Le périmètre couvre **six domaines d'étude** :

| Domaine | Ce qu'on prédit |
| --- | --- |
| **Port** | agitation, tenue des navires à quai |
| **Sablette** | ensablement du chenal, tirant d'eau utile |
| **Barrage** | stabilité sous charge hydraulique, franchissement |
| **Dessalement** | dispersion du rejet de saumure |
| **Tenue de navire** | mouvements 6 DOF, efforts d'amarrage |
| **Protection côtière** | stabilité des digues sous houle |

**C'est un changement de nature du projet.** On ne construit plus un outil d'amarrage,
on construit une **plateforme d'études maritimes**. L'architecture actuelle (Partie 2 de
`AUDIT_ARCHITECTURE.md`) ne le supporte pas : elle est bâtie autour d'un seul objet,
la coque 1:100.

### La conséquence la plus lourde

> **Trois des six domaines n'ont pas de formulaire disponible.**
>
> | Domaine | Manque |
> | --- | --- |
> | **Sablette** (P-02) | transport sédimentaire, affouillement — **Sumer & Fredsøe absent** |
> | **Barrage** (P-03) | charge hydraulique, stabilité — **aucune source** |
> | **Dessalement** (P-04) | densité, dilution — **aucune source** |
>
> Il faut **décider** : on les couvre dans la v1, ou dans une vague ultérieure ?

## 5.3 Ce qui reste à décider

La décision « interne + élargi » tranche le **pourquoi**. Restent trois questions qui
conditionnent les specs :

| # | Question | Bloque |
| --- | --- | --- |
| 1 | **Les trois domaines sans formulaire (P-02, P-03, P-04) sont-ils dans la v1 ?** | le périmètre de la spec |
| 2 | **Quels bassins, quelle instrumentation ?** (R10) | les données disponibles |
| 3 | **La base d'essais est-elle exploitable ?** (R9) | la validation entière |

---

# PARTIE 6 — LE REGISTRE DES RISQUES

Un projet sans registre de risques n'est pas un projet. Voici les risques identifiés
par la recherche, classés par gravité.

| # | Risque | Gravité | Probabilité | Mitigation |
| --- | --- | --- | --- | --- |
| **R1** | Le bassin est biaisé sur la résistance du béton (modèle trop raide) [V] | **Élevée** | Certaine | afficher le biais ; ne jamais promettre la résistance absolue |
| **R2** | Le bassin sous-estime le dépassement rugueux (facteur jusqu'à 31) [V] | **Élevée** | Certaine | correction `fq` EurOtop §6.3.6 |
| **R3** | Aucune bouée algérienne en accès libre [V] | Moyenne | Certaine, **résolu** | réanalyse Copernicus (vérifiée) |
| **R4** | Le `Tp` associé aux `Hs` de retour n'est pas documenté [V] | Moyenne | Certaine | extraire de Copernicus |
| **R5** | Les formules sont dans des livres non lus au démarrage | Moyenne | **résolu** | livres récupérés, extraction testée |
| **R6** | Le client n'est pas défini (§5) | **Élevée** | Actuelle | **décision à prendre** |
| **R7** | Le projet confond vérification et validation | Élevée | Actuelle | ce document |
| **R8** | Les seuils de ruine `S` se contredisent de 50 % [V] | Moyenne | Certaine | table configurable avec source |
| **R9** | Le LEM n'a pas de base d'essais exploitable (les 138 240 lignes sont-elles utilisables ?) | **Élevée** | Inconnue | **à vérifier** |
| **R10** | Le matériel de bassin cible n'est pas documenté (quels bassins, quelles sondes) | Moyenne | Actuelle | **à demander au LEM** |

**R6, R9 et R10 sont bloquants.** Ils dépendent de toi ou du LEM, pas de moi.

---

# PARTIE 7 — CE QUE JE PROPOSE COMME SÉQUENCE

## 7.1 Ce qu'on peut faire maintenant, sans décision de ta part

1. **Écrire le plan de V&V** (phase 3) — il ne dépend d'aucune décision de périmètre
2. **Écrire le document d'architecture** (phase 2) — même raison
3. **Lire les livres** et peupler `REFERENCE.md` avec les formules sourcées `[L]`

## 7.2 Ce qui attend ta décision

| Décision | Statut |
| --- | --- |
| ~~Le client est-il interne, commercial, ou produit ?~~ | ✅ **INTERNE** (11/11/2026) |
| ~~Les trois domaines sans formulaire sont-ils en v1 ?~~ | ✅ **NON — vague ultérieure** (11/11/2026) |
| **Quel bassin, quelle instrumentation ?** (R10) | ⏳ en attente |
| **La base d'essais est-elle exploitable ?** (R9) | ⏳ en attente |
| **Le délai et le budget ?** | ⏳ en attente |

## 7.3 Ce que je ne ferai plus

- Coder un module sans que sa formule soit sourcée
- Ajouter une fonctionnalité sans qu'elle corresponde à une exigence numérotée
- Produire de la géométrie 3D sans savoir quel essai elle représente
- Annoncer un chiffre sans son statut de provenance

---

# PARTIE 8 — LA MÉMOIRE DU PROJET

## 8.1 Le problème réel

Un assistant a une **fenêtre de contexte limitée**. Sur un projet de plusieurs mois,
ce qui n'est pas écrit finit par être oublié — et un agent qui « se souvient » mal
invente. C'est la pire panne possible pour un projet dont la règle est *aucun chiffre
fabriqué*.

**La solution n'est pas de mieux se souvenir. C'est que les documents soient la
mémoire.**

## 8.2 La règle

> **Ce qui n'est pas dans `docs/` n'existe pas.**
>
> Une décision non écrite sera reprise. Une formule non écrite sera réinventée. Un
> chiffre non écrit sera fabriqué.

**Conséquence opérationnelle :** toute session de travail commence par lire les
documents, et se termine par les mettre à jour. Pas de mémoire « dans la tête ».

## 8.3 Les documents et leur rôle

| Document | Rôle | Change quand |
| --- | --- | --- |
| **`docs/REFERENCE.md`** | La vérité technique : but, physique, données, validation | une formule est sourcée ou corrigée |
| **`docs/PROJET.md`** | Le plan : phases, exigences, risques, décisions | une décision est prise |
| **`docs/AUDIT_ARCHITECTURE.md`** | L'état du code existant | l'architecture change |
| **`docs/ETAT.md`** | **Où on en est, maintenant** | à chaque session |
| `docs/recherche/` | La base de connaissance sourcée | une recherche est menée |
| `docs/SPEC_*.md` | Les spécifications par module | un module est spécifié |
| `docs/PV_*.md` | Les procès-verbaux de vérification | un test est passé |

## 8.4 Le journal d'état

`docs/ETAT.md` est le document **le plus lu** : c'est le point d'entrée de toute
session. Il contient, en moins de deux pages :

- la vague en cours et son avancement
- ce qui a été fait depuis la dernière session (avec les chiffres)
- ce qui bloque
- la prochaine action

**Il est mis à jour à la fin de chaque session, sans exception.**

## 8.5 La règle de découpage

Un document ne doit pas dépasser ce qu'un agent peut lire d'un coup. Au-delà de
**~1 500 lignes**, on le découpe :

```
REFERENCE.md (physique)  →  SPEC_HOULE.md, SPEC_EUROTOP.md, SPEC_STABILITE.md
```

Chaque module a **sa** spécification, autonome, lisible seule.

## 8.6 Ce qui protège contre l'oubli

| Risque | Protection |
| --- | --- |
| Un agent réinvente une formule | la formule est dans `REFERENCE.md` avec sa source |
| Un agent reprend une décision déjà tranchée | la décision est dans `PROJET.md` §5 avec sa date |
| Un agent re-casse ce qui marchait | les tests verrouillent le comportement |
| Un agent perd le fil du projet | `ETAT.md` est le point d'entrée obligatoire |
| Un agent invente un chiffre | la convention `[V]/[L]/[C]/[NV]` l'interdit |

---

# ANNEXE — Les documents de référence

| Sujet | Document |
| --- | --- |
| La référence technique du projet | `docs/REFERENCE.md` |
| La recherche (15 documents) | `docs/recherche/` |
| Le contrat produit | `apps/web/PRODUCT.md` |
| Le monde visuel | `apps/web/DESIGN.md` |
| Ce plan | `docs/PROJET.md` (ce fichier) |

## Sources des cadres

- **ISO/IEC/IEEE 15288:2023** — Systems and software engineering — System life cycle processes [V] `iso.org/standard/81702.html`
- **ASME V&V 10** — Guide for verification and validation in computational solid mechanics [V]
- **ASME VVUQ** — Verification, Validation and Uncertainty Quantification [V] `asme.org/codes-standards/publications-information/verification-validation-uncertainty`
- **Sandia SAND2019-5205C** — VVUQ Hierarchy [V] `osti.gov/servlets/purl/1640015`
- **ISO 23247-2:2021** — Digital twin framework [V] `iso.org/standard/78743.html`
- **Williams et al. 2017** — Guidance on Setup, Calibration, and Validation of Hydrodynamic, Wave, and Sediment Models [V] DOI `10.1155/2017/5251902`

## Décision — `meta/astryx` (12/11/2026)

**Verdict : NON pour le code, OUI pour un format.** Détail : `docs/audits/DECISION_ASTRYX.md`.

Vérifié sur GitHub API le 12/11/2026 : **25 078 ★, MIT, TypeScript, 1,3 Go, actif
aujourd''hui**, créé le 2026-01-09, **en Beta**, **React 19 + StyleX requis**.

- **Tokens non portables.** `packages/themes/neutral/palette.config.json` est un
  **générateur de palettes de marque** (9 familles × 21 nuances = 189 couleurs,
  curseur `vibrancy: 50`). Le LEM a besoin de **6 couleurs dont chacune passe
  WCAG AA contre DEUX fonds** — déjà fait et **testé** (`theme.rs:179-196`).
  Copier la palette dégraderait le thème.
- **Composants inutilisables** : React 19, notre app est egui/Rust natif.
- **`IME_GUARD_DESIGN.md` n''est PAS une doc** : « Scratch design doc for the
  reviewer. Not shipped. » C''est un brouillon de revue sur une branche perso.
- **Ce qui vaut d''être pris** : `packages/themes/neutral/neutral.spec.md` porte
  **ses preuves de contraste**, sa **carte de vérification** et son **journal de
  décisions `DEC-n`**. Ce projet applique déjà ces principes sans les formaliser ;
  on adopte le **format**.

**Aucune ligne de TypeScript importée. React n''est pas réintroduit.**