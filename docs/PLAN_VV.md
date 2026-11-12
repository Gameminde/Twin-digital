# PLAN DE VÉRIFICATION ET VALIDATION

> **Ce que ce document est.** Pour **chaque** exigence de `docs/PROJET.md`, la méthode
> exacte qui prouvera qu'elle est tenue. C'est ce que demande `ISO/IEC/IEEE 15288`
> (processus *Verification*) et `ASME V&V 10`.
>
> **Ce que ce document refuse d'être.** Une liste d'intentions. Chaque ligne dit **quel
> outil**, **quel critère chiffré**, et **où le résultat est stocké**.
>
> Convention : `[V]` vérifié · `[L]` lu · `[C]` calculé · `[NV]` non vérifié.

---

# PARTIE 1 — LA DISTINCTION QUI GOUVERNE TOUT

## 1.1 Vérification ≠ Validation

`ISO/IEC/IEEE 15288` sépare deux processus `[V]` :

| | **Vérification** | **Validation** |
| --- | --- | --- |
| Question | *Avons-nous construit le système **correctement** ?* | *Avons-nous construit le **bon** système ?* |
| Référence | la spécification | la réalité physique |
| Preuve | les tests passent | le modèle reproduit les mesures de bassin |
| Qui juge | l'ingénieur | la nature |

**Un modèle peut être parfaitement vérifié et complètement faux.** Ce plan contient les
deux, mais les sépare.

## 1.2 La hiérarchie ASME V&V 10

| Niveau | Nom | Ce qu'il réduit | Notre état au 11/11/2026 |
| --- | --- | --- | --- |
| **1** | SQA | bugs logiciels | ✅ 789 tests, 0 erreur typecheck |
| **2** | Vérification de code | erreurs numériques | ❌ **rien** |
| **3** | Vérification de solution | incertitude de discrétisation | ⚠️ ponctuel (FEA bittes) |
| **4** | Calibration | incertitude des paramètres | ❌ **rien** |
| **5** | Validation | forme du modèle | ❌ **rien** |
| **6** | UQ totale | combinaison | ❌ **rien** |

**On est au niveau 1 sur 6.** Ce plan décrit les niveaux 2 à 6.

⚠️ ASME prévient `[V]` : *« A proper hierarchy of VVUQ activities must be followed to
**avoid a build up of uncertainties** »*. Sauter le niveau 2 pour aller au 5 est
précisément l'erreur à ne pas commettre.

---

# PARTIE 2 — NIVEAU 2 : VÉRIFICATION DE CODE

## 2.1 Le principe : la solution manufacturée

La méthode de référence `[V]` consiste à :

1. choisir une solution analytique **exacte**
2. l'injecter dans les équations
3. vérifier que le code la retrouve à la précision machine
4. **raffiner** et vérifier que l'erreur décroît à l'ordre théorique

## 2.2 Le cas de référence pour la houle

La **houle d'Airy** a une solution exacte connue `[V]` (Stewart, Lamb §228) :

```
ω² = g·k·tanh(k·d)
c  = ω/k
u  = (H/2)·ω·cosh[k(z+d)]/sinh(kd)·cos(θ)
w  = (H/2)·ω·sinh[k(z+d)]/sinh(kd)·sin(θ)
p  = ρ·g·(H/2)·cosh[k(z+d)]/cosh(kd)·cos(θ)
```

### Les cinq tests obligatoires

| # | Test | Critère | Pourquoi |
| --- | --- | --- | --- |
| **V2-01** | Résolution de `ω² = gk·tanh(kd)` par Newton | **résidu `< 1e-10`** sur 10 000 couples `(d, T)` couvrant `d/L` de 0,001 à 1000 | c'est la racine de tout le reste |
| **V2-02** | Asymptotes : `kd → ∞` donne `c = g/ω` ; `kd → 0` donne `c = √(gd)` | écart `< 0,1 %` à `kd = 5`, `< 2 %` à `kd = 0,3` | les sources annoncent ces bornes `[V]` |
| **V2-03** | Conservation du débit sous la crête : `∫u·dz` de `-d` à `η` | `< 1e-8` | erreur classique de signe |
| **V2-04** | Relation de pression : `p` à `z = -d` égale la pression hydrostatique | `< 1e-8` | vérifie l'expression de `p` |
| **V2-05** | Ordinary convergence : erreur de `u` en `O(N^-p)` avec `p` théorique | ordre mesuré ≥ ordre théorique − 0,2 | sans ça, un raffinement ne prouve rien |

**Lieu de stockage :** `packages/physics/test/verification_codage_houle.test.ts`

## 2.3 Ce que le test V2-01 doit couvrir

⚠️ Piège identifié dans `REFERENCE.md` §6 : `tanh` **sature à 1** en profondeur, la
dérivée machine devient nulle, Newton diverge silencieusement. Le test doit inclure :

```
kd ∈ [1e-3, 1e3]  en échelle log, 100 points
T ∈ {2, 4, 6, 8, 10, 12, 16, 20} s
d ∈ {0.5, 1, 2, 5, 10, 20, 50, 100, 200} m
```

soit **7 200 combinaisons**, plus les cas limites `d → 0` et `d → ∞`.

## 2.4 Le critère de sortie du niveau 2

> **Le niveau 2 est atteint quand les cinq tests passent et que l'erreur décroît à
> l'ordre théorique.** Pas quand « ça a l'air juste ».

---

# PARTIE 3 — LE TABLEAU DE VÉRIFICATION PAR EXIGENCE

Chaque exigence de `PROJET.md` §4, avec **sa** preuve. Une exigence sans preuve n'est
pas une exigence, c'est un souhait.

## 3.1 Exigences fonctionnelles (F)

| ID | Exigence | Niveau | Méthode de preuve | Critère | Fichier |
| --- | --- | --- | --- | --- | --- |
| **F-01** | Cinématique de houle à toute profondeur | 2 | solution manufacturée Airy | résidu `< 1e-10` | `verification_codage_houle.test.ts` |
| **F-02** | Choix de théorie selon Ursell + signalement hors domaine | 2 | les 4 régimes testés | chaque régime retourne la bonne théorie ; hors domaine → `ErreurDomaine` | `houle_ursell.test.ts` |
| **F-03** | Dépassement EurOtop | 2+5 | reproduction des exemples EurOtop §5.5 puis CLASH | écart `< 1σ` publié | `eurotop_verif.test.ts` |
| **F-04** | Charge de Morison | 2+5 | cas Sarpkaya 2010 documentés | écart dans la plage `Cd`/`Cm` pub`[L]` | `morison_verif.test.ts` |
| **F-05** | Nombre de dommages `S_d` vs seuils | 5 | cas de digue documenté (Rock Manual) | reproduit le cas | `stabilite_verif.test.ts` |
| **F-06** | Tenir / ne pas tenir sous un état de mer | 5 | synthèse F-03/F-04/F-05 sur cas validé | réponse correcte sur 3 cas connus | `cas_verif.test.ts` |
| **F-07** | Import d'états de mer Copernicus | 2 | Bou-Ismail déjà téléchargé | `Hs` max retrouvé à `0,01 m` | `copernicus_load.test.ts` |
| **F-08** | Périodes de retour d'une série | 5 | reproduire `Hs100 = 6,269 m` `[F]` du point côtier, comparer au profil `cote_36.646_2.667` | écart `< 1 %` | `d16_les_trois_profils_spatiaux_sont_tracables` |

> ✅ **F-08 RÉÉCRITE LE 12/11/2026 (décision D-14, round 86).**
>
> L'ancienne exigence comparait à **`Hs100 = 7,03 m`**, valeur **introuvable dans
> le dépôt** (constat D-02). `REFERENCE.md` la citait `[V]` **sans URL** : elle
> venait d'une publication externe, POT **29 ans (1992-2020)**.
>
> # La décision
>
> **Le point de référence est le point côtier `cote_36.646_2.667`**,
> `Hs100 = 6,269 m` `[F]`. Justifications :
>
> 1. **C'est le seul point dont la distance à la côte est documentée** —
>    `5,065 km`, champ `point.dist_km`. Un ouvrage côtier se dimensionne à la côte.
> 2. **C'est le point que `extremes_results.json` contient déjà** — vérifié :
>    `hs_mean = 0,6878`, `hs_max = 6,4310`, `n_peaks = 542`, `rl.100 = 6,2691`
>    sont **identiques** dans les deux fichiers. `extremes_results` **est** le
>    profil côtier, décrit deux fois.
> 3. Les profils larges ont **545 et 548 pics** — séries différentes, non
>    comparables au POT de 542 pics.
>
> # Ce que devient l'exigence
>
> Elle ne compare plus à une valeur externe : elle vérifie que le code **reproduit**
> le profil versionné, à `1 %` près. C'est une exigence de **traçabilité**, pas de
> validation externe — celle-ci passera par le bassin (F-06, vague 6).
>
> ⚠️ **Ce que cette décision ne prouve pas.** Reproduire `6,269` ne valide pas le
> modèle contre une réalité indépendante : le POT est lui-même estimé, avec
> `IC95 [5,50 ; 6,91]`. **Le VVUQ 5 reste ❌** — la validation physique attend le
> bassin (vague 6) ou des mesures du LEM (B1).

## 3.2 Exigences de fiabilité (R)

| ID | Exigence | Niveau | Méthode | Critère | Fichier |
| --- | --- | --- | --- | --- | --- |
| **R-01** | Aucun chiffre depuis une valeur absente/défaut/LLM | 1 | test qui rend un composant sans données | affiche « absent », **jamais `0`** | `provenance_absente.test.tsx` |
| **R-02** | Tout chiffre porte `[V]/[L]/[C]/[NV]` | 1 | revue + test sur `Result` | `provenance` obligatoire au type | `domain_result.test.ts` |
| **R-03** | Les trois biais du bassin sont affichés | 1 | test du composant résultat | 3 biais présents dans le DOM | `resultat_biais.test.tsx` |
| **R-04** | Une valeur `[NV]` ne peut pas être un résultat | 1 | test qui tente de construire | **refus** | `domain_result.test.ts` |
| **R-05** | Chaque grandeur nomme ses entrées | 1 | revue systématique | — | — |

## 3.3 Exigences non-fonctionnelles (N)

| ID | Exigence | Méthode | Critère |
| --- | --- | --- | --- |
| **N-01** | Fonctionne hors ligne | test sans réseau | aucune requête sortante hors Copernicus explicite |
| **N-02** | Prédiction `< 2 s` | mesure | chrono sur un cas réel |
| **N-03** | Application en français | audit | **0 chaîne anglaise** (aujourd'hui : 54) |
| **N-04** | Fonctionne sur le matériel du labo | **à mesurer** | ⏳ B3 du LEM |
| **N-05** | Les 5 domaines partagent un socle | test | les 5 types résolus par le même `Case` |
| **N-06** | Ajouter un domaine sans toucher le noyau | test | nouveau `StructureType` sans modifier `domain` |

## 3.4 Exigences du périmètre élargi (P)

| ID | Domaine | Méthode | Statut aujourd'hui |
| --- | --- | --- | --- |
| **P-01** | Port | cas portuaire documenté | ⏳ vague 3 |
| **P-02** | Sablette | — | ❌ **reporté vague 7** |
| **P-03** | Barrage | — | ❌ **reporté vague 7** |
| **P-04** | Dessalement | — | ❌ **reporté vague 7** |
| **P-05** | Tenue de navire | caténaire `[C]` déjà testée | ✅ partiel |
| **P-06** | Protection côtière | Rock Manual ch.5 | ⏳ vague 2 |

---

# PARTIE 4 — NIVEAU 5 : LA VALIDATION CONTRE LE BASSIN

## 4.1 Le principe

Le modèle est confronté à des **mesures physiques**. C'est là qu'on saura s'il prédit.

## 4.2 Les métriques — définitions figées

`REFERENCE.md` §12 a établi que la littérature est **incohérente** sur ces définitions
`[V]`. Le dépôt fige les siennes :

```
Biais       b     = (1/N)Σ(Y−X)
RMSE brute   ERMS = √[(1/N)Σ(Y−X)²]
Scatter Index SI  = ERMS/X̄          ← convention retenue (la plus conservatrice)
Corrélation  R    (+ p-value requis)
BSS               = 1 − Σ(Y−X)²/Σ(X_baseline−X)²
RMAE              = |Y−X| / |X−X_ref|
```

⚠️ **Le RMSE dé-biaisé peut valoir 0 pour un modèle faux** `[V]`. Ne jamais le
rapporter seul.

## 4.3 Les critères d'acceptation

**Grille van Rijn et al. (2003)** `[V]` :

| Qualification | RMAE (hauteur de houle) |
| --- | --- |
| Excellent | `< 0,05` |
| Bon | `0,05 – 0,1` |
| Raisonnable | `0,1 – 0,2` |
| Pauvre | `0,2 – 0,3` |
| Mauvais | `> 0,3` |

**Mais le vrai critère est le bruit du protocole** `[L, EurOtop §4.9.3]` :

| Source de variabilité | Écart |
| --- | --- |
| Répétabilité des paramètres de houle | `σ' ≈ 3 %` |
| Dépassement, entre deux canaux | `σ' ≈ 10-13 %` |
| 200 vagues vs 1000 | **jusqu'à 20 %** |
| Position du bac | `σ' ≈ 20 %` |

> **Un RMSE de 8 % n'est pas une performance si le bruit du protocole est de 13 %.**

## 4.4 Le protocole d'étalonnage

**Règle 1 — séparer calibration et validation.** Jamais le même jeu. Découpage
**70/30 par essai**, jamais par instant (fuite via l'autocorrélation) `[V]`.

**Règle 2 — un seul jeu de coefficients pour toutes les conditions.** La tentation du
bassin est de recaler par essai ; cela annule toute prétention prédictive `[V]`.

**Règle 3 — corriger le biais, quantifier la dispersion** `[L, EurOtop §1.5.4]` :
`q_obs = m·q_pred` avec `m ~ N(1, CoV)`, CoV pouvant dépasser 30 %.

## 4.5 La série d'échelles

La **seule méthode publiée** pour *mesurer* les effets d'échelle `[V, Coastal Wiki]` :
même essai à **au moins trois facteurs λ**, et les écarts entre elles sont les effets
d'échelle. **Aucun article de jumeau numérique ne possède cette capacité. Le LEM si.**
C'est l'angle de publication.

---

# PARTIE 5 — LES TESTS QUI EXISTENT DÉJÀ

| Fichier | Tests | Ce qu'il prouve | Niveau |
| --- | --- | --- | --- |
| 65 fichiers | **789** | SQA | **1** |
| `catenary.test.ts` | 10 | solveur deux zones | 1 |
| `mooringArrangement.test.ts` | 10 | placement sur le pont | 1 |
| `quay.test.ts` | 11 | ligne d'eau, longueur | 1 |
| `designAudit.test.ts` | — | hiérarchie typographique | 1 |

**Tous au niveau 1.** Aucun ne prouve une physique. C'est le constat de départ.

---

# PARTIE 6 — LE CRITÈRE DE FIN DE CHAQUE VAGUE

Une vague n'est **close** que si :

| # | Condition |
| --- | --- |
| 1 | Les tests de vérification de la vague passent |
| 2 | `npm run typecheck` : 0 erreur |
| 3 | `npm test` : tout vert, **sans régression** |
| 4 | `npm run verify:provenance` : OK |
| 5 | Chaque nouvelle formule porte `[V]`/`[L]` et sa source |
| 6 | `docs/ETAT.md` est à jour |
| 7 | Le commit git dit quoi et pourquoi |

---

# PARTIE 7 — CE QUI RESTE À ÉCRIRE

| Document | Contenu | Quand |
| --- | --- | --- |
| `docs/PV_VAGUE1.md` | procès-verbal de vérification de la vague 1 | fin vague 1 |
| `docs/PLAN_TEST_BASSIN.md` | le protocole d'essai physique | avant vague 6 |
| `docs/MODELE_DONNEES.md` | le schéma de la base d'essais | **attend B2** |

---

# ANNEXE — Les sources des cadres

- **ISO/IEC/IEEE 15288:2023** `[V]` — processus Verification et Validation distincts
- **ASME V&V 10** `[V]` — hiérarchie en 6 niveaux, solution manufacturée
- **Sandia SAND2019-5205C** `[V]` — algorithme itératif VVUQ
- **Williams et al. 2017** `[V]` DOI `10.1155/2017/5251902` — séparation 70/30
- **van Rijn et al. 2003** `[V]` — grille de qualification RMAE
- **EurOtop 2018 §4.9.3** `[L]` — dispersion du protocole d'essai
- **Coastal Wiki, Scaling Issues** `[V]` — série d'échelles
