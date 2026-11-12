# PLAN DE TEST EN BASSIN — Protocole de validation du jumeau numérique

> **Ce que ce document est.** Le protocole d'essai physique expérimental qui permettra de
> faire passer le projet du **niveau 1** au **niveau 5** de la hiérarchie ASME V&V 10.
> Il répond à une seule question : *comment prouve-t-on que nos formules prédisent le
> réel, et pas seulement qu'elles sont cohérentes avec elles-mêmes ?*
>
> **Ce que ce document refuse d'être.** Un protocole de laboratoire général. Il est écrit
> pour **un** logiciel et **une** base d'essais, et chaque grandeur y est reliée à un
> module de `crates/physics` ou à une ligne de `docs/PLAN_VV.md`.
>
> **Convention de preuve** — identique au reste du dépôt :
>
> | Marque | Sens |
> | --- | --- |
> | **[V]** | vérifié — lu dans une source, URL citée |
> | **[L]** | livre — se trouve dans un ouvrage du dépôt, cité avec sa page |
> | **[C]** | calculé — reproduit par le dépôt, avec le test qui le prouve |
> | **[NV]** | non vérifié — hypothèse, pratique courante, mémoire. **Jamais présenté comme un résultat.** |
>
> **Statut de ce document.** Vague 6, préparation. Il est écrit **avant** que le LEM ait
> répondu à B1 et B2, parce qu'un protocole mal préparé coûte des mois de bassin. Tout ce
> qui dépend d'informations que nous n'avons pas porte `[NV]` et est rassemblé §7.

---

# 0. LE VERROU À LEVER, ET L'ORDRE DE GRANDEUR

Avant tout, un chiffre qui commande l'ensemble du protocole.

`docs/REFERENCE.md` §4.1 [V] et `A_similitude_et_structures.md` §1.4 [V] établissent que le
bassin est **optimiste** sur la rupture structurelle du béton : le modèle ne casse pas là
où le prototype casserait, parce que le module d'Young ne se met pas à l'échelle de Froude
(`E` doit varier en `1/λ` sur la contrainte adimensionnelle). `BS 6349-7` cité dans
`REFERENCE.md` : *« breakage does not occur under similar wave conditions in the model »*
[V].

**Conséquence directe, et c'est la décision de conception de ce plan :**

> **Aucun essai de ce protocole ne mesure la résistance structurelle. Tous mesurent la
> réponse hydraulique d'un ouvrage qui ne casse pas.**

Ce n'est pas une limite qu'on subit, c'est un choix qui rend la validation **possible**.
Une validation au sens ASME V&V 10 exige une prédiction falsifiable. « La barre casse ou
ne casse pas » n'est pas falsifiable en bassin à 1:30, parce que le bassin ment sur la
rupture. « Le nombre de blocs déplacés vaut `Sd = 2,4` » **l'est**, parce que `Sd` est une
grandeur géométrique, mesurable, insensible au module du béton.

Le protocole valide donc : **déplacement, dépassement, run-up, charge sur paroi,
transmission, affouillement.** Il **ne valide pas** : contrainte dans le béton,
flambement, rupture d'élément artificiel, liquéfaction du sol [V].

---

# 1. QUEL ESSAI EN PREMIER — et pourquoi ce n'est pas celui qu'on croit

## 1.1 Le mauvais premier essai

Le réflexe est de commencer par la digue à talus sous houle extrême : c'est le cœur de
métier, c'est vendeur, c'est spectaculaire. **C'est une erreur de séquence**, pour trois
raisons chiffrées :

1. **La houle elle-même n'est pas encore validée.** EurOtop §4.9.3 [L] établit que les
   paramètres de houle ont une dispersion `σ' ≈ 3 %`, et que le nombre de vagues change
   `q` de jusqu'à **20 %**. Si la houle générée dérive de 3 % et que la stabilité varie
   comme `Hs⁵` (Van der Meer, cf. `REFERENCE.md` §6 module 5 : *« This formula yields that
   the damage S is proportionnal to Hs⁵ »* [V]), alors **3 % d'erreur de houle produisent
   ~16 % d'erreur de dommage** — avant même d'avoir testé le modèle.
2. **Un essai de dommage coûte des semaines et brûle du matériel.** La reconstruction
   après tempête est une opération en soit (`C_formules_et_validation.md` §B.5 [LU] :
   *« Après la séquence d'orage : reconstruction du modèle »*).
3. **On ne peut pas découper 70/30 en essais si on n'a que six essais.** Une digue
   coûtera au bas mot 20 à 40 essais pour un seul point de validation.

**Un modèle dont l'entrée est fausse ne prouve rien sur sa sortie.**

## 1.2 Le bon premier essai — le banc de houle (Phase A)

> **Phase A : validation du générateur de houle et de la chaîne de mesure, en canal, sans
> aucune structure.**

Ce n'est pas un essai de structure. C'est un **essai de zéro** : on ne mesure que des
grandeurs dont la valeur est *imposée par la consigne*. Il répond à une seule question :

> *Le bassin produit-il la houle qu'on lui demande, et le jumeau retrouve-t-il cette houle
> par calcul quand on lui donne le spectre en entrée ?*

C'est le seul essai où la vérité physique est disponible **par construction** : la consigne
du générateur.

**Pourquoi c'est aussi le moins cher.** Le canal de traction du LEM existe. Aucune
maquette à fabriquer. Aucun enrochement à placer. Quelques jours.

**Pourquoi c'est méthodologiquement le premier**, au sens ASME : c'est le passage du
niveau 1 (le code fait ce qu'il dit) vers le **niveau 5 sur la seule grandeur d'entrée**.
Si `JONSWAP → série temporelle → ` batteuse, puis analyse de la surface libre mesurée, ne
redonne pas `Hm0` et `Tm-1,0` à 3 %, alors **rien** de ce qui suit n'a de sens.

## 1.3 Le programme concret — Phase A

### Structure

**Aucune.** Canal à houle, fond plat horizontal, une sonde supplémentaire, un bac de
récupération à la sortie. C'est l'essai le plus simple qu'un bassin sache faire.

### État de mer

Le point de calcul est **Bou-Ismail**, parce que c'est le seul site algérien dont les
hauteurs de retour sont sourcées numériquement dans le dépôt.

> ⚠️⚠️ **CORRIGÉ LE 12/11/2026 (constat D-16 de l'audit de données).**
>
> Ce tableau publiait `4,74 · 6,06 · 6,56 · 7,03 m` attribués à `REFERENCE.md §9 [LU]`.
> **Aucune de ces valeurs n'est dans un fichier du dépôt.** Elles viennent d'une
> publication externe (POT **29 ans, 1992-2020**), et l'audit a établi que `7,03`
> **n'existe nulle part**.
>
> **Conséquence si le protocole avait été exécuté tel quel : un état de mer 12 % trop
> fort, sur un essai de bassin qui ne se rejoue pas.**
>
> Il y a maintenant **deux jeux**, et il faut **nommer le point** qu'on teste :

**Jeu A — point côtier `cote_36.646_2.667` (5,07 km du rivage)** — `[F]`
`data/houle/extremes_results.json` et `data/houle/bouismail_profiles.json`,
POT **41,73 ans (1985-2026)**, 542 pics > 2,17 m :

| Période de retour | `Hs` [m] | IC95 [m] |
| --- | --- | --- |
| 1 an | 4,079 | — |
| 10 ans | 5,333 | — |
| 30 ans | 5,814 | — |
| 100 ans | **6,269** | `[5,50 ; 6,91]` |

⚠️ C'est le point **auquel le code se compare** (`cas_digue`).

**Jeu B — point large `large_36.729_2.667`** — `[F]` `bouismail_profiles.json` :

| Période de retour | `Hs` [m] |
| --- | --- |
| 1 an | 4,675 |
| 10 ans | 6,045 |
| 30 ans | 6,567 |
| 100 ans | **7,059** |

⚠️ C'est le jeu le plus proche des valeurs « offshore » de `REFERENCE.md` (`7,03`) —
sans les égaler.

**Jeu C — point large `large_36.729_2.625`** — `[F]` `bouismail_profiles.json` :

| Période de retour | `Hs` [m] |
| --- | --- |
| 1 an | 4,698 |
| 10 ans | 6,075 |
| 30 ans | 6,602 |
| 100 ans | **7,100** |

> ⛔ **Décision qui attend le LEM** : quel jeu le bassin doit-il reproduire ? Un essai
> de bassin validé contre `6,269` ne valide **pas** la même chose qu'un essai contre
> `7,059` — c'est **12 % de hauteur de houle** d'écart.
>
> ⚠️ Et le `7,03` de `REFERENCE.md` §9 n'est **aucun des trois** : il vient d'une
> publication externe (POT 29 ans, 1992-2020) et n'existe dans aucun fichier du dépôt.
>
> **Tant que la réponse n'est pas donnée, ce protocole n'est pas exécutable.** Balayer
> les trois jeux triplerait le coût ; en choisir un seul sans base serait fabriquer une
> exigence.

**Mais `Tp` n'est pas disponible** — c'est le trou explicitement documenté
(`REFERENCE.md` §9, `C_formules_et_validation.md` §D.2) : *« le Tp associé à ces Hs de
retour n'a PAS été trouvé »*. Pour la Phase A on prend donc `Tp` comme **paramètre
balayé**, pas comme valeur imposée :

| Paramètre | Valeur pour la Phase A | Statut |
| --- | --- | --- |
| `Hm0` | 3 états : le `Hs,1` du site réduit, le `Hs,10`, le `Hs,100` | Valeurs `[LU]` ; la réduction à l'échelle modèle se calcule `[C]` |
| `Tp` | **3 valeurs balayées** couvrant `1,1·Tm-1,0` bas et haut | **`[NV]` — à extraire de Copernicus MEDSEA_MULTIYEAR_WAV avant l'essai** |
| Spectre | JONSWAP | `[L]` Rock Manual §5.3.2.1 : *« a proper spectral distribution … eg a JONSWAP spectrum »* |
| `γ` | **2,0 et 3,3** (les deux) | `[LU]` : pratique labo 2,0 à 3,3 (`C_formules_et_validation.md` §D.1). Le dépôt doit prouver qu'il gère les deux |
| Niveau d'eau | 1 valeur, profondeur d'eau suffisante pour éviter la limite Weber | voir `[L]` EurOtop Table 4.5 |
| Direction | frontale, canal 2D | — |

**Décision de protocole : `γ` est un paramètre d'essai, pas une constante.** `REFERENCE.md`
§6 module 4 fixe `γ = 3,3` par défaut `[L]` Rock Manual p.363. Mais la même page note que
`γ` va de 1 à 7 avec une moyenne de 3,3, et `A_similitude_et_structures.md` §4.1 signale
que *« a lower value (between 1 and 2) is probably more appropriate for most ocean
regions »* [V — Mazzaretto et al. 2022]. **La Méditerranée n'est pas la mer du Nord.**
Le protocole teste donc les deux bornes de la pratique de laboratoire.

### Mesures

Instrumentation minimale de la Phase A — volontairement pauvre, c'est un essai de chaîne :

| Mesure | Position | Justification |
| --- | --- | --- |
| Élévation de surface `η(t)` | **≥ 4 sondes** le long du canal, dont 2 rapprochées près de la batteuse | Permet la séparation incident/réfléchi (méthode à 2 ou 3 sondes) |
| `η(t)` sur le talus (si Phase A+) | 1 sonde inclinée | Pour le run-up |
| Signal de commande de la batteuse | enregistré brut, horodaté | **Indispensable** : c'est la vérité de référence |
| Température de l'eau | 1 sonde | La viscosité et donc `Re` en dépendent ; à 1 % près sur `ν` on ne sait plus valider |
| Position du bac de récupération | notée | `[L]` EurOtop §4.9.3 : position latérale du bac, `σ' ≈ 20 %` |

**Ce qui doit être vrai de la chaîne d'acquisition** : les sondes et la commande de batteuse
doivent être **sur la même horloge**. Un décalage de phase entre `η` mesuré et commande
détruit la comparaison spectrale. C'est la panne la plus banale et la plus coûteuse.

### Combien de vagues

**≥ 1000 vagues par essai.** Trois sources concordantes :

- `[L]` **Rock Manual C683 §5.3.2.1, p.689** : *« The wave signal has to be long enough to
  ensure that a good spectral estimate of the signal (at least a few hundred wave periods,
  preferably a thousand) can be made. »*
- `[L]` **EurOtop §4.9.3** : la comparaison **200 → 1000 vagues** change le débit moyen de
  dépassement de **jusqu'à 20 %**.
- `[LU]` **Lemos et al. (CoastLab 2018)** : `2400 s` prototype ≈ **1000 vagues** à 1:30.

**Et le protocole de phase aléatoire est celui de Bruce et al. (2019)** — c'est la trouvaille
la plus exploitable de cette recherche :

> **[LU] Bruce, T., et al. (2019)**, *Experimental Analysis of Wave Overtopping: A New Small
> Scale Laboratory Dataset for the Assessment of Uncertainty for Smooth Sloped and Vertical
> Coastal Structures*, **J. Mar. Sci. Eng. 7(7), 217**, DOI `10.3390/jmse7070217`.

Résultats lus dans l'article :

| Constat | Valeur | Conséquence pour nous |
| --- | --- | --- |
| Même série temporelle, répétée | variation de `q` jusqu'à **~10 %** | Le bruit irréductible du bassin |
| Séries temporelles différentes (autre graine) | variation de `q` **20 % à 75 %** de `Q*max` | **La graine est une variable de premier ordre** |
| Répétabilité de deux essais *nominativement identiques* (citant la littérature) | *« may only be within 25 % »* | Le chiffre à mettre dans le budget d'incertitude si on ne mesure pas soi-même |
| Nombre de répétitions nécessaires quand `Pov < 10 %` | **≥ 20** | Le paramètre de dimensionnement du plan |
| quand `Pov > 10 %` | **≥ 10** | |
| quand `Q* < 10⁻³` | **≥ 20** (concorde avec la source citée) | |

**Ce que ça change concrètement :**

> **Le protocole impose `N_repet ≥ 20` répétitions à graine différente pour tout essai où
> l'on veut une valeur moyenne crédible, et `N_repet ≥ 10` pour un palier à fort
> dépassement.** Ce n'est pas un confort statistique, c'est le prix d'entrée pour
> distinguer une erreur de modèle d'une fluctuation de graine.

Et la règle corollaire, tout aussi importante :

> **Aux fins de comparaison modèle ↔ mesure, les `N_repet` séries doivent être la moyenne,
> et l'écart-type `σ_seed` doit être rapporté dans le résultat.** Un jumeau qui compare à
> **un seul** run compare à un tirage, pas à un état de mer.

### Critère d'arrêt de la Phase A

| Condition | Seuil | Source |
| --- | --- | --- |
| `Hm0` mesuré vs commandé | écart **< 3 %** | `[L]` EurOtop §4.9.3 : `σ' ≈ 3 %` sur les paramètres de houle |
| `Tm-1,0` mesuré vs commandé | écart **< 3 %** | idem |
| Écart-type sur les `N_repet` essais, `Hm0` | `σ' < 3 %` | idem |
| Coefficients de réflexion batteuse | **< 5 %** | `[L]` **Rock Manual §5.3.2.1, p.686** : *« reflection at the face of the wavemaker < 5 per cent »* |
| Contrôle `∫S(f)df = Hm0²/16` sur le spectre mesuré | `< 1 %` | `[C]` — c'est le test unitaire déjà exigé par `REFERENCE.md` §6 module 4 |
| Énergie parasite en basse fréquence (ondes longues liées) | à **documenter**, pas à seuiller | `[L]` Rock Manual : *« no unwanted long-waves are generated »* via génération 2ᵉ ordre |

**Si le critère de 3 % n'est pas tenu, on arrête et on répare le bassin.** On ne passe pas
à la Phase B. C'est le sens du verrou ASME : *« avoid a build up of uncertainties »*
(`PLAN_VV.md` §1.2 [V]).

**Point non négociable, `[L]` Rock Manual p.686 :** *« Nowadays, wave flumes without wave
absorption are not considered appropriate to study the hydraulic performance of breakwaters
and revetments. »* Si le canal du LEM n'a pas d'**absorption active (ARC)**, la Phase A
échouera mécaniquement, et il faut le savoir avant de réserver le créneau.

## 1.4 Le deuxième essai — Phase B

Une fois la houle validée, on attaque **un seul module**, et le moins ambigu.

> **Phase B : dépassement par-dessus un talus lisse imperméable, en canal 2D.**

**Pourquoi celui-là et pas la stabilité :**

1. **C'est le module le mieux sourcé du dépôt.** EurOtop 2018 est dans `.books`, les
   coefficients et leurs écarts-types publiés sont dans `REFERENCE.md` §6 module 2
   (`σ(0,023) = 0,003` · `σ(2,7) = 0,20` · `σ(0,09) = 0,0135` · `σ(1,5) = 0,15` [L p.116]).
   **On valide d'abord une formule dont on connaît déjà l'incertitude propre.**
2. **Le dépassement est la grandeur la plus facilement mesurable avec précision.** Un bac
   + une pesée.
3. **Il y a une base de données de référence gratuite** : EurOtop database, `> 13 000`
   essais, et l'ANN `500` réseaux (`REFERENCE.md` §15.1 [V], `[L]` EurOtop §4.10.2).
   **Le LEM pourra situer ses essais dans la base EurOtop** et détecter immédiatement un
   protocole déviant.
4. **`γf = 1,0` pour un talus lisse** `[L]` table 6.2 → **aucun paramètre de matériau à
   devimer.** C'est l'essai le plus reproductible possible.

**Structure Phase B** : talus lisse imperméable, `cot α` fixé (1,5 et 4 au minimum — deux
pentes, pour couvrir `cot α ≥ 4` qui est un cas limite documenté du Rock Manual pour Van
der Meer, et une pente raide usuelle). Crête horizontale, déversement dans un bac.

### Critère d'arrêt Phase B

| Grandeur | Critère | Source |
| --- | --- | --- |
| `q` mesuré vs `q` EurOtop | écart **≤ bruit du protocole**, soit **≤ 13 %** | `[L]` EurOtop §4.9.3 |
| `R2%/Hm0` vs `1,65·γb·γf·γβ·ξm-1,0` | écart **≤ 25 %** | `[L]` EurOtop §5.1 pour la formule ; l'incertitude vient de `A_similitude_et_structures.md` §4.1 citant `REFERENCE.md` §13 : run-up prévision *« not better than `0,25·R` »* |
| Largeur du bac | **≥ 20 unités d'enrochement** | `[L]` **EurOtop §4.9.2, p.98** : *« typically > 20 are advised »* — et *« increasing the test duration above a certain limit will not give more certainty »* |

**Ce dernier point tue une illusion fréquente** : allonger l'essai ne rachète **pas** un bac
trop étroit. `[L]` EurOtop §4.9.2 l'écrit explicitement.

## 1.5 Résumé de la séquence

| Phase | Objet | Ce qu'on prouve | Durée | Prérequis |
| --- | --- | --- | --- | --- |
| **A** | Banc de houle | que l'entrée est juste | ~1 semaine | canal + 4 sondes + ARC |
| **B** | Dépassement talus lisse | que `q` et `Ru2%` prédisent | 2-3 semaines | Phase A validée |
| **C** | Stabilité carapace (essai de dommage) | que `Sd` prédit | 6-10 semaines | Phase A validée **+** `Δ` mesuré |
| **D** | Charge sur paroi verticale | que Morison/Goda prédisent | 4-6 semaines | chaîne dynamique kHz |
| **E** | Série d'échelles | **les effets d'échelle eux-mêmes** | 8-12 semaines | C validé à une échelle |
| **F** | Affouillement | non validable quantitativement (voir §7) | — | — |

**On ne commence pas la Phase C sans le `Δ` mesuré.** `REFERENCE.md` §6 module 5 : *« `Δ`
n'a AUCUNE valeur par défaut »* — Coastal Wiki dit 1,65 pour la roche, Wikipedia 1,58 pour
le granit, et le module refuse `Δ ≤ 0` en exigeant une mesure sur les agrégats locaux [V].
**C'est un essai de laboratoire de matériaux de deux heures qui conditionne trois phases
d'essais.** À faire en premier, avant même la Phase A.

---

# 2. COMMENT ON MESURE `Sd` PHYSIQUEMENT

## 2.1 La définition, et ce qu'elle implique

```
Sd = Ae / Dn50²
```

`[L]` **CIRIA C683 §5.2.1.2**, équation 5.100, p.544 — et le Rock Manual la redonne en
§5.3.2.1, p.688, au moment de parler de la mesure :

> *« Alternatively, the profile of the cross-section can be measured before and after each
> test. The difference determines the amount of damage (Sd = Ae/Dn50², where Ae = eroded
> cross-section area, see Section 5.2.1.2). »*

**[LU]** MDPI *Damage in Rubble Mound Breakwaters. Part II*, J. Mar. Sci. Eng. 2020, 8(5),
306 — DOI `10.3390/jmse8050306` — donne la lecture physique :

> *« It is defined as the eroded volume per unit length, i.e., the cross-sectional eroded
> area (Ae) divided by the square of the nominal stone diameter (Dn50). A physical
> description of S is the number of eroded cubic pieces with a side of Dn50 within a width
> of one Dn50. The actual number of eroded units depends on the porosity, armor grading,
> and shape of the stones but, according to Van der Meer, it is equal to 0.7 to 1 times the
> value of S. »*

**Trois pièges contenus dans cette seule définition, et qu'il faut traiter avant l'essai :**

1. **`Sd` est une mesure *géométrique*, pas un comptage.** `REFERENCE.md` §6 le note : le
   nombre réel de pierres érodées est plus petit que `Sd`, *« up to 0,7 Sd »*. **Compter
   les blocs ne donne pas `Sd`.** Ce sont deux mesures distinctes, et le protocole doit
   faire les deux si on veut valider `N_od` *et* `Sd`.
2. **`Sd` ne voit pas la forme du dommage.** `[LU]` MDPI Part II : *« S is not capable of
   characterizing the spatial shape of damage, because it represents a mean eroded area on
   a whole profile »*, et la figure 3 du papier montre **plusieurs configurations de
   dommage différentes portant la même valeur `S = 3`**. C'est un argument décisif pour la
   §2.4.
3. **Le dénominateur est `Dn50²`, donc `Sd` dépend de la granulométrie mesurée, pas
   nominale.** Une erreur de 3 % sur `Dn50` fait 6 % sur `Sd`. **`Dn50` doit être mesuré au
   pied à coulisse sur un échantillon, pas repris du fournisseur.**

## 2.2 La mesure de `Ae` — procédure

`Ae` est l'**aire de la section transversale érodée**, et elle s'obtient par **différence
entre un relevé avant et un relevé après**.

### Règle 1 — l'état T0 est obligatoire, et ce n'est pas une formalité

`[LU]` MDPI Part II : *« the characterization of the initial state after construction is
mandatory »* — parce que **la construction elle-même induit un « dommage initial »**.
Un enrochement posé à la pelle n'a jamais la section théorique du plan.

`[LU]` Lemos et al. (CoastLab 2018), procédure lue mot pour mot :

> 2. **Prendre une paire de photos photogrammétriques de la section** (avant essai) → relevé
> **T0**.
> …
> 8. Photos photogrammétriques → relevé **T(n)**.

**Donc : le relevé T0 se fait après la mise en place et avant la première vague.** Le
protocole interdit de comparer à la section de projet.

### Règle 2 — la largeur de section

`[LU]` MDPI Part II, citant Van Gent et al. et Almeida et al. :

> *« recommending a minimum width of about 25 stones in wave flumes »*

`[L]` Rock Manual §5.3.2, p.686, va plus loin pour le **dépassement** : *« the width of an
overtopping measurement that is often too small in terms of number of armour units
(typically > 20 are advised) »*.

**Décision de protocole : largeur de section testée ≥ 25·Dn50 pour la stabilité, et le bac
de récupération couvre ≥ 20·Dn50.** En canal, cette largeur est fixée par le canal ; il
faut donc **vérifier `W_canal / Dn50,modèle ≥ 25`** et, si ce n'est pas le cas, **augmenter
l'échelle du modèle** — au prix d'un effet d'échelle plus grand, ce qui est le compromis
central du §6.

Et une limite différente en bassin, `[LU]` MDPI Part II :

> *« the so-called length effect introduced by Van Gent et al. needs to be considered, i.e.,
> damage deviations might be expectable as the width of a real structure is likely to be
> longer than the scaled width tested on a wave flume. »*

**C'est une source d'erreur que le bassin ne peut pas éliminer** : une digue réelle fait des
centaines de mètres en plan, le modèle 2D fait 1 m. **Le dommage mesuré en canal 2D n'est
pas strictement transposable.** À porter au budget d'incertitude, pas à corriger.

### Règle 3 — le relevé, et la méthode d'intégration

`[LU]` MDPI Part II liste les **trois méthodes** et impose de **spécifier le
post-traitement** :

> Post-traitement à spécifier pour la reproductibilité : filtrage des valeurs aberrantes,
> méthode de reconstruction de profil/surface, lissage, **filtrage des tassements**,
> **méthode d'intégration (Simpson)**, méthode de moyenne.

**Le filtrage des tassements est un point physique, pas cosmétique.** `Sd` mesure
l'**érosion**. Un enrochement qui s'affaisse sous son propre poids produit une différence
de profil qui n'est **pas** de l'érosion. Si on ne filtre pas, on attribue à la houle un
dommage qui est du tassement.

**Procédure imposée par ce protocole :**

```
1. Relevé T0 : photogrammétrie stéréo (2 caméras DSLR, objectif fixe) calibrée
   sur une mire, + profilomètre laser ou règle graduée sur rails pour contrôle.
2. Relevé T(fin) : idem, cadrage et position caméra IDENTIQUES (trépied marqué au sol).
3. Reconstruction de MNT (nuage de points → grille régulière).
4. Alignement T0/T(fin) sur les zones NON susceptibles d'érosion :
     - la crête (au-delà du run-up max)
     - le pied sous le niveau d'érosion
   → c'est ce qui filtre le tassement global et les défauts de recalage.
5. Ae = ∫ [ z_T0(x) − z_Tfin(x) ] dx   sur la seule zone où la différence est > 0
   (érosion uniquement ; l'accrétion au pied n'est pas déduite de Ae).
6. Intégration par Simpson, pas de somme grossière.
7. Dn50 mesuré au pied à coulisse sur n ≥ 30 blocs (3 axes, moyenne géométrique).
8. Sd = Ae / Dn50² ; e (profondeur d'érosion) = max de la différence.
```

**Le point 5 est une décision à assumer** : on n'intègre que les différences positives.
Compenser érosion et accrétion reviendrait à mesurer un bilan net de volume, ce qui n'est
pas la définition de `Ae`. `[LU]` MDPI Part II ne tranche pas explicitement ce point ; **le
protocole le tranche ici** et doit le documenter avec le résultat, puisque c'est la
reproductibilité qui est en jeu.

### Règle 4 — mesurer `e` AUSSI

`[LU]` Coastal Wiki, cité par MDPI Part II et par `C_formules_et_validation.md` §B.4 :

> *« The erosion depth (i.e. the reduction in thickness of the armor layer due to displaced
> stones) is therefore a more pertinent stability criterion rather than the eroded area
> (A_e or S_d) or the number of displaced stones (N_od). »*

`REFERENCE.md` §6 module 5 le reprend [V]. **Donc chaque essai produit `Sd` ET `e`**, et
`e` est le critère de sécurité (le filtre est-il exposé ?), `Sd` celui de la loi de
comportement.

## 2.3 La précision attendue

| Grandeur | Précision visée | Comment | Statut |
| --- | --- | --- | --- |
| `Dn50` | **± 1 %** | pied à coulisse, n ≥ 30, 3 axes | `[NV]` — objectif, pas une exigence normative |
| `Ae` | **± 5 %** | photogrammétrie calibrée, recouvrement T0/T | `[NV]` — **à établir par un essai à blanc : deux relevés T0 successifs sans houle donnent l'erreur de mesure pure** |
| `Sd` | **± 6 %** (propagation `Ae` 5 % + `Dn50²` 2 %) | calcul | `[C]` |
| `e` | **± 2 mm** | résolution du relevé | `[NV]` |
| Comptage `N_od` | **± 2 blocs** | observation visuelle + photos, bandes de peinture | `[L]` Rock Manual p.687 : *« spray-painting colour bands … eg a width of two to four times Dn50 »* |

**L'essai à blanc est obligatoire.** `[LU]` MDPI Part II impose de spécifier le
post-traitement « pour la reproductibilité » ; la seule façon de connaître l'erreur du
nôtre est de **relever deux fois la même section sans faire de houle** et de calculer le
`Sd` résiduel. **Si ce résidu n'est pas < 10 % du `Sd` de début de dommage (`Sd = 2`), la
chaîne de mesure n'est pas apte à l'essai.**

> **Conséquence importante : `Sd = 2` est le seuil de début de dommage, et un bruit de
> mesure de 0,2 sur la mesure rend tout ce qui est sous `Sd ≈ 0,5` indiscernable du bruit.**
> C'est une raison de plus de tester des états de mer qui produisent du dommage *mesurable*,
> pas du « juste à la limite ».

## 2.4 Ce que `Sd` seul ne dit pas, et ce que le protocole ajoute

`[LU]` MDPI Part II : *« S is not capable of characterizing the spatial shape of damage »*,
plusieurs dommages différents → `S = 3` (figure 3). **Le Rock Manual p.688 l'explique
concrètement :**

> *« The disadvantage of the first method is that the total amount of units is larger for a
> long slope (to deeper water or a higher crest) than for a short slope. With the same
> number of displaced units the longer slope suggests a relatively small amount of damage
> compared to the shorter slope, when damage around the water level is actually similar. To
> reduce this effect, damage is generally assessed within a specific zone around SWL. »*

**Décision : `Sd` est calculé sur une zone confinée autour du niveau d'eau au repos (SWL)**,
et la hauteur de cette zone est un paramètre du protocole, pas un implicite. Le Rock Manual
donne l'orientation (*« a specific zone around SWL »*), pas la hauteur exacte. **Toute
valeur de hauteur de zone utilisée doit être écrite dans l'essai et dans le résultat** ;
sinon deux laboratoires trouvent deux `Sd` différents sur le même dommage.

Et le protocole enregistre **trois descripteurs complémentaires** `[LU]` MDPI Part II :

```
N_od : nombre d'unités déplacées dans une bande de largeur Dn50 ; « déplacée » = mouvement > 1 Dn50
     avec N_od ≈ G·(1−p)·Sd , G ≈ 1,4 (pierre), p ≈ 0,5 (porosité)     [L] CEM via Coastal Wiki
D%   : pourcentage de pierres déplacées = N_displ / N_total × 100       [L] Rock Manual, éq. 5.102
e    : profondeur d'érosion locale                                      [LU] Coastal Wiki
```

**`N_od ≈ G·(1−p)·Sd` avec `G ≈ 1,4` et `p ≈ 0,5` donne `N_od ≈ 0,7·Sd`.** C'est cohérent
avec la note `[L]` du Rock Manual (*« up to 0,7 Sd »*) et avec `REFERENCE.md` §6. **C'est
donc une relation interne testable** : le code doit reproduire `N_od/Sd = 0,7`, et l'essai
doit le vérifier dans les deux sens.

---

# 3. QUELLES GRANDEURS ON COMPARE — liste exhaustive

Chaque ligne est une colonne de la base d'essais, et doit porter : **unité**, **précision**,
**module `crates/physics` qui la prédit**, et **statut de la source**.

Légende du statut : `L` = prédite par une formule du dépôt · `NV` = mesurée, mais **non
prédictible** aujourd'hui (pas de formule sourcée) · `X` = mesurée hors périmètre de
prédiction (biais d'échelle assumé).

## 3.1 Forçage (entrées) — ce que le bassin applique

| Grandeur | Symbole | Unité | Précision | Prédite ? | Source |
| --- | --- | --- | --- | --- | --- |
| Hauteur significative spectrale au pied | `Hm0` | m | **± 3 %** | `X` (imposée) | `[L]` EurOtop §4.9.3 |
| Période d'énergie | `Tm-1,0` | s | **± 3 %** | `X` (imposée) | `[L]` idem |
| Période de pic | `Tp` | s | ± 3 % | `X` | `[L]` idem |
| Cambrure de pic | `γ` JONSWAP | — | — | `X` (imposée) | `[L]` Rock Manual p.363 |
| Profondeur au pied | `h` | m | **± 1 mm** | `X` | `[NV]` |
| Niveau d'eau au repos | SWL | m | **± 1 mm** | `X` | `[NV]` |
| Verbure / freeboard de crête | `Rc` | m | **± 2 mm** | `X` | `[NV]` |
| Direction d'incidence | `β` | ° | ± 2° | `X` (2D : 0°) | `[L]` Rock Manual §5.3.2 |
| Nombre de vagues | `N` | — | ≥ 1000 | `X` | `[L]` Rock Manual p.689 |
| Étalement directionnel | `σθ` | ° | — | `X` (2D : 0) | `[L]` Rock Manual p.686 (3D seulement) |
| Température de l'eau | `T_eau` | °C | ± 0,2 °C | `X` (conditionne `ν`) | `[NV]` |
| Nombre de répétitions | `N_repet` | — | ≥ 20 si `Pov<10 %`, ≥ 10 sinon | `X` | `[LU]` Bruce 2019 |
| Graine / seed | — | — | enregistrée | `X` | `[LU]` Bruce 2019 |

## 3.2 Géométrie et matériau — ce qui définit l'objet

| Grandeur | Symbole | Unité | Précision | Prédite ? | Source |
| --- | --- | --- | --- | --- | --- |
| Pente de talus | `cot α` | — | ± 0,5 % | `X` | `[NV]` |
| Diamètre nominal médian | `Dn50` | m | **± 1 %** | `X` (mesuré) | `[NV]` |
| Masse médiane | `M50` | kg | ± 3 % | `X` | `[L]` C683 p.564, éq. 5.133 |
| Masse volumique de l'agrégat | `ρr` | kg/m³ | **± 1 %** | `X` (**mesuré**) | `[V]` `REFERENCE.md` §6 module 5 : aucune valeur par défaut |
| Masse volumique de l'eau | `ρw` | kg/m³ | ± 0,1 % | `X` | `[NV]` |
| Densité relative déjaugée | `Δ = ρr/ρw − 1` | — | ± 2 % | `X` (**mesuré**) | `[V]` idem |
| Granulométrie de la carapace (grading) | `Dn85/Dn15` | — | — | `X` | `[L]` C683 §5.1.2 |
| Diamètre moyen du noyau | `D_core` | m | ± 5 % | `X` | `[L]` Coastal Wiki : `Cp = [1+(D_core/D_armor)^0,3]^0,6` |
| Porosité de la carapace | `p` | — | ± 0,03 | `X` (mesuré au volume) | `[L]` CEM via Coastal Wiki : `p ≈ 0,5` |
| Perméabilité notionnelle | `P` | — | — | `X` | `[L]` C683 fig. 5.x — **lu sur graphique, pas calculé** |
| Largeur de section | `W` | m | — | `X` | `[LU]` ≥ 25·Dn50 (MDPI II) ; ≥ 20 unités (EurOtop §4.9.2) |

## 3.3 Réponse hydraulique — ce que le jumeau doit prédire

| Grandeur | Symbole | Unité | Précision de mesure | Prédite ? | Module / Source |
| --- | --- | --- | --- | --- | --- |
| Nombre de dommages | `Sd` | — | **± 6 %** | **`L`** | Van der Meer `[L]` C683 éq. 5.136-5.138 |
| Profondeur d'érosion | `e` | m | ± 2 mm | `NV` | Pas de formule sourcée dans le dépôt |
| Unités déplacées | `N_od` | — | ± 2 | **`L`** | `N_od ≈ 0,7·Sd` `[L]` CEM |
| Pourcentage déplacé | `D%` | % | ± 2 pts | `L` | éq. 5.102 `[L]` |
| Dépassement moyen | `q` | l/s/m | **± 10 %** (pesée) | **`L`** | EurOtop §5.3.1 `[L]` REFERENCE §6 mod.2 |
| Dépassement adimensionnel | `q*` | — | ± 10 % | `L` | `q/√(g·Hm0³)` `[L]` |
| Run-up dépassé par 2 % | `R2%` | m | ± 2 mm | **`L`** | EurOtop éq. 5.1-5.2 `[L]` |
| Élévation de surface | `η(t)` | m | ± 1 mm | `L` | Airy / Dean, module 1 |
| Coefficient de réflexion | `Cr` | — | ± 0,03 | `NV` | Pas dans le dépôt |
| Coefficient de transmission | `Kt` | — | ± 0,03 | `NV` (digue basse) | d'Angremond `[V]` Coastal Wiki — **non implémenté** |
| Force sur élément | `F(t)` | N | ± 3 % | **`L`** | Morison DNV-RP-C205 `[V]` REFERENCE §6 mod.3 |
| Coefficient de traînée | `Cd` | — | ± 0,05 | `L` (DNV donne la loi) | DNV `[V]` — **tables `Cd(Re)` en `[NV]`** |
| Coefficient d'inertie | `Cm` | — | ± 0,05 | `L` | DNV `[V]` : `Cm = 2` si `KC < 3` |
| Pression sur paroi | `p(z,t)` | Pa | ± 2 % | `NV` | Goda non implémenté |
| Niveau moyen derrière l'ouvrage | `setup` | m | ± 2 mm | `NV` | Pas dans le dépôt |
| Affouillement d'équilibre | `S_eq` | m | ± 5 mm | `NV` | Aucune formule sourcée (`C_formules` §C.5 : Xie non lu) |

**Colonnes `NV` — décision explicite :** elles sont **mesurées et stockées**, mais le jumeau
**ne les prédit pas** et l'interface affiche « grandeur mesurée, non prédite ». C'est
l'application stricte de `REFERENCE.md` §22 : *« une valeur absente est absente, jamais 0 »*.
Une colonne `NV` remplie est une donnée ; une colonne `NV` prédite serait un mensonge.

## 3.4 Les trois biais — champs de sortie, pas notes de bas de page

`REFERENCE.md` Partie II et l'exigence **R-03** de `PLAN_VV.md` §3.2 imposent que les trois
biais soient **affichés**. Ce protocole les transforme en **champs mesurés** :

| Biais | Champ | Comment le mesurer | Source |
| --- | --- | --- | --- |
| **Béton trop raide** (§4.1 REFERENCE) | `biais_rupture` | **non mesurable en bassin** — champ forcé à « optimiste », avec citation | `[V]` Coastal Wiki / BS 6349-7 |
| **Dépassement sous-estimé à faible `q`** (§4.2) | `fq` | appliquer le facteur EurOtop §6.3.6 | `[L]` |
| **Aération non mise à l'échelle** (§4.3) | `biais_impact` | comparer pression modèle à pression prototype si disponible ; sinon « surestimé » | `[L]` EurOtop §4.9.1 |

**Et la série d'échelles (§6) fournit la mesure du biais total** — c'est le seul endroit
où le biais cesse d'être une note et devient un nombre.

## 3.5 Métadonnées obligatoires par essai

Pour que la base d'essais soit **citable et rejouable** (`REFERENCE.md` §3 : *« Un
concurrent peut copier l'interface ; il ne peut pas copier 500 essais tracés »`) :

```
essai_id, date, opérateur
phase (A/B/C/D/E), structure_id
λ (facteur d'échelle), et les 3 garde-fous : Hm0_modèle, T_modèle, d_modèle
état de mer : Hm0, Tp, Tm-1,0, γ, N, seed, N_repet
niveaux d'eau testés (au moins 2, cf. note niveau d'eau ci-dessous)
matériau : Dn50, ρr, Δ, grading, p, D_core   ← tous MESURÉS
instrumentation : type, marque, étendue, résolution, fréquence d'échantillonnage, dernière calibration
conditions limites : absorption active oui/non, plage dissipative, largeur de bac
fichiers bruts : chemin, horodatage UTC, CRC
```

> **Note sur le niveau d'eau — un paramètre, pas une constante.** `[LU]` Lemos et al. :
> *« the water level changed from test to test, showing the influence of the water level in
> the armour damage »*. `C_formules_et_validation.md` §B.5 en tire : *« le jumeau doit
> balayer le niveau d'eau comme une variable, pas comme une constante »*. **Chaque essai de
> stabilité est donc fait à ≥ 2 niveaux d'eau, et l'écart entre les deux est un résultat.**

---

# 4. LES MÉTRIQUES — définitions figées de `PLAN_VV.md` §4.2 et procédure

## 4.1 L'état de `PLAN_VV.md` §4.2, et sa correction

`PLAN_VV.md` §4.2 fige les définitions suivantes :

```
Biais       b     = (1/N)Σ(Y−X)
RMSE brute   ERMS = √[(1/N)Σ(Y−X)²]
Scatter Index SI  = ERMS/X̄          ← convention retenue (la plus conservatrice)
Corrélation  R    (+ p-value requis)
BSS               = 1 − Σ(Y−X)²/Σ(X_baseline−X)²
RMAE              = |Y−X| / |X−X_ref|
```

**Ces définitions sont incomplètes sur `BSS` et `RMAE`, et la source primaire le montre.**
L'enquête de cette session a retrouvé le papier d'origine :

> **[LU] van Rijn, L.C., Walstra, D.J.R., Grasmeijer, B., Sutherland, J., Pan, S., Sierra,
> J.P. (2003)**, *The predictability of cross-shore bed evolution of sandy beaches at the
> time scale of storms and seasons using process-based Profile models*, **Coastal
> Engineering 47(3), 295-327**, DOI `10.1016/S0378-3839(02)00120-5`.
> Texte intégral lu, §2.4 « Model performance and statistics », p.300-301,
> Table 2.2, et PDF libre : `https://www.leovanrijn-sediment.com/papers/P6-2003.pdf`

### La formule exacte du `RMAE` — avec le terme de correction d'erreur de mesure

Telle qu'imprimée dans la source (la notation `|·|` est le signe « moins » de l'OCR, et
`⟨·⟩` la moyenne) :

```
RMAE (hauteur de houle)  = ⟨ ( |Hc − Hm| − ΔHm ) ⟩ / ⟨ Hm ⟩
RMAE (vitesse longit.)   = ⟨ ( |Vc − Vm| − ΔVm ) ⟩ / ⟨ |Vm| ⟩
RMAE (vitesse cross-shr) = ⟨ ( |Uc − Um| − ΔUm ) ⟩ / ⟨ |Um| ⟩
```

**Les deux différences avec ce que `PLAN_VV.md` fige aujourd'hui :**

1. **Il y a un `⟨·⟩` — c'est une moyenne sur la série temporelle**, pas un écart
   point-à-point. `RMAE = |Y−X| / |X−X_ref|` tel qu'écrit dans `PLAN_VV.md` n'est pas
   calculable sur une série : il faut préciser sur quoi on moyenne.
2. **Il y a un terme `− ΔHm` : la correction d'erreur de mesure.** La source l'explique :

> *« It is noted that the statistic parameters of wave height, current velocity and bed
> level are corrected for the measurement errors (Van Rijn et al., 2000), being ΔHm = 0.1 m
> for wave height, ΔVm = ΔUm = 0.05 m/s for current velocity and **Δzb,m = 0.1 m for bed
> level in field conditions and 0.02 m for laboratory conditions**. This latter procedure
> means that the difference between the computed value and the error band envelope of the
> measured parameter is considered. The absolute difference of the computed and measured
> values minus the measurement error cannot be smaller than zero (e.g. |Hc−Hm| − ΔHm is
> zero, if < 0). »*

**C'est capital, et c'est spécifiquement prévu pour nous :** la source donne **`Δzb,m =
0,02 m en conditions de laboratoire`**. Autrement dit, **le protocole de van Rijn admet
déjà que la mesure de labo a une erreur de 20 mm, et en tient compte.** Un modèle qui
tombe à moins de 20 mm du profil mesuré n'est pas pénalisé.

> **Conséquence opérationnelle : `RMAE` et `BSS` doivent être calculés avec le plancher de
> 20 mm sur `zb` (laboratoire), et le résultat doit dire lequel on a appliqué. Sans ce
> plancher, on appelle « erreur de modèle » ce qui est en réalité erreur de mesure.**

**Et un choix de dénominateur qui n'est pas neutre :**

> *« The relative errors will be relatively large, if the average value is close to zero
> (such as for a tidal current varying around zero). In this case the RMAE can give very
> high values… Therefore, it is better to non-dimensionalise the errors by the average of
> the absolute measured values. »*

→ **dénominateur = `⟨|X|⟩`, pas `X̄`.** `PLAN_VV.md` §4.2 et `REFERENCE.md` §12 écrivent
`ERMS/X̄` pour le Scatter Index — **c'est à corriger en `ERMS/⟨|X|⟩`.** Pour `Sd` et `q`,
positifs, cela ne change rien ; pour une vitesse ou une hauteur relative signée, cela change
tout. **La convention doit être figée une fois et stockée avec chaque résultat** (ce que
`REFERENCE.md` §12 exige déjà : *« Le dépôt stocke la convention avec chaque résultat »*).

### La formule exacte du `BSS`

```
BSS = 1 − ⟨ ( |zb,c − zb,m| − Δzb,m )² ⟩ / ⟨ ( zb,0 − zb,m )² ⟩
```

avec `zb,c` = niveau calculé, `zb,m` = niveau mesuré, **`zb,0` = niveau INITIAL** (la
prédiction de référence), `Δzb,m` = erreur de mesure.

**La différence avec `PLAN_VV.md` : la référence `X_baseline` n'est pas arbitraire — c'est
l'état initial, invariant.** La source :

> *« The baseline prediction for morphodynamic modelling will usually be that the initial
> bed remains unaltered. In other words, the initial bathymetry is used as the baseline
> prediction for the final bathymetry. »*

**Et pour notre cas, cela donne une lecture immédiate et très utile :**

> *« Perfect agreement gives a Brier score of 1, whereas modelling the baseline condition
> gives a score of 0. If the model prediction is further away from the final measured
> condition than the baseline prediction, the skill score is negative. »*

**Traduction pour la digue :** si le jumeau prédit `Sd = 2,4` et que le bassin mesure
`Sd = 1,8`, alors la « prédiction de référence » (ne rien faire, `Sd = 0`) est plus proche de
la mesure que le modèle. **`BSS` négatif.** C'est un test dur, et c'est exactement ce qu'il
faut.

**Et la limitation à connaître** (la source la donne explicitement) :

> *« A limitation of the BSS is that it cannot account for the migration direction of a bar;
> it just evaluates whether the computed bed level (at time t) is closer to the measured bed
> level (at time t) than the initial bed level. »*
> *« The BSS can be extremely sensitive to small changes when the denominator is low. »*

→ **Pour une digue peu endommagée, le dénominateur `⟨(zb,0 − zb,m)²⟩` est petit, et `BSS`
devient explosif.** Le protocole **n'utilise donc pas `BSS` sous `Sd < 1`** : on rapporte
`Sd` directement, avec son intervalle.

### La grille de qualification — Table 2.2 de la source, intégralement

`[LU]` van Rijn et al. 2003, **Table 2.2, p.301** :

| Qualification | Hauteur de houle ; `RMAE` | Vitesse ; `RMAE` | Morphologie ; `BSS` |
| --- | --- | --- | --- |
| Excellent | **< 0,05** | **< 0,1** | **1,0 – 0,8** |
| Good | **0,05 – 0,1** | **0,1 – 0,3** | **0,8 – 0,6** |
| Reasonable / fair | **0,1 – 0,2** | **0,3 – 0,5** | **0,6 – 0,3** |
| Poor | **0,2 – 0,3** | **0,5 – 0,7** | **0,3 – 0** |
| Bad | **> 0,3** | **> 0,7** | **< 0** |

**Deux colonnes de plus que ce que `PLAN_VV.md` §4.3 transcrit** — celle des vitesses
(`RMAE` 0,1/0,3/0,5/0,7) et la confirmation que la grille `BSS` est bien celle-là.
**Le dépôt doit ajouter la colonne Vitesse** : c'est celle qui servira pour l'affouillement
et les courants.

Et l'avertissement, à citer tel quel dans tout rapport de validation :

> *« The value ranges of Table 2.2 give a tough set of standards for models to achieve. »*

## 4.2 Le protocole de calcul — dans l'ordre

Ce qu'il faut faire, dans cet ordre, pour chaque grandeur validée :

```
ÉTAPE 1 — Constituer les paires (X_i, Y_i)
  X = mesure de bassin, Y = prédiction. Même point, même condition, même instant/état.
  Découpage 70/30 PAR ESSAI (jamais par instant)      [V] PLAN_VV §4.4 / Williams et al. 2017
  → 70 % = calibration (réglage de AU PLUS quelques coefficients)
  → 30 % = validation (on ne touche plus à rien)

ÉTAPE 2 — Biais
  b = (1/N) Σ (Y_i − X_i)          signé, donc dit dans QUEL SENS le modèle se trompe
  → à comparer au critère directionnel de Williams      [V] REFERENCE §13 :
     hauteur ±10 % de la moyenne observée · période ±20 % · direction ±15°

ÉTAPE 3 — Dispersion
  ERMS  = √[(1/N) Σ (Y_i − X_i)²]
  SI    = ERMS / ⟨|X|⟩            ← convention figée : dénominateur en valeur absolue
  RMSE_débiaisé = √[(1/N) Σ ((Y_i−X_i) − b)²]      ← JAMAIS rapporté seul  [V] REFERENCE §12

ÉTAPE 4 — Corrélation
  R de Pearson sur (X, Y), PLUS la p-value. Exiger p < 0,05.   [V] REFERENCE §14.3
  ⚠ N ≥ 10 pour que p ait un sens ; avec N_repet = 20 on l'a.

ÉTAPE 5 — Skill
  BSS = 1 − ⟨(|zb,c−zb,m|−Δzb,m)²⟩ / ⟨(zb,0−zb,m)²⟩          Δzb,m = 0,02 m (laboratoire)
  → utilisable seulement si le dommage est significatif (Sd > 1)

ÉTAPE 6 — Erreur relative normalisée
  RMAE = ⟨(|Y−X|−ΔX)²⟩ … non : RMAE = ⟨ (|Y−X| − ΔX) ⟩ / ⟨|X|⟩
  (moyenne des écarts corrigés, divisée par la moyenne des |mesure|)

ÉTAPE 7 — Qualification
  Lire la ligne de Table 2.2 (van Rijn 2003). Reporter AUSSI le biais signé
  et l'intervalle de confiance à 95 % sur 30 % de validation.

ÉTAPE 8 — Test contre le bruit
  Comparer ERMS au bruit du protocole (§5). C'est CE test qui décide de la validation finale.
```

## 4.3 Deux pièges de calcul à ne pas commettre

**Piège 1 — le ratio `Sd`/`q` n'est pas linéaire.** `Sd ∝ Hs⁵` (Van der Meer, cf. `[V]`
`REFERENCE.md` §6). Calculer un `RMAE` sur `Sd` puis un `RMAE` sur `Hs` et conclure que
« les deux sont bons » est faux : **une erreur de 5 % sur `Hs` donne 28 % sur `Sd`**. Le
protocole exige donc que **le `RMAE` de `Hs` soit rapporté en amont de tout `RMAE` de
`Sd`**, et si le premier dépasse « Good », le second n'est pas interprétable.

**Piège 2 — les valeurs en dessous du bruit.** `[LU]` van Rijn : *« The absolute difference
… minus the measurement error cannot be smaller than zero »*. Donc `RMAE = 0` est possible
et **n'est pas un signe de perfection** : c'est le signe qu'on est entré dans la bande
d'erreur. **Un `RMAE` de 0 exactement sur toutes les grandeurs est un signal d'alarme** —
c'est probablement une normalisation qui a écrasé les écarts.

---

# 5. LES CRITÈRES D'ACCEPTATION

## 5.1 Le principe qui gouverne : le bruit d'abord

`PLAN_VV.md` §4.3 l'énonce, et c'est la phrase la plus importante du plan V&V :

> **Un RMSE de 8 % n'est pas une performance si le bruit du protocole est de 13 %.**

**Ce protocole en tire une règle formelle :**

> **Le jumeau est DÉCLARÉ VALIDÉ pour une grandeur si et seulement si `ERMS(grandeur) ≤
> bruit_protocole(grandeur)`.**
> Il est déclaré **NON VALIDÉ** si `ERMS > bruit`.
> Il est déclaré **NON CONCLUANT** si `ERMS` et le bruit sont dans un rapport de 1 à 2 —
> et dans ce cas, il faut plus de répétitions, pas plus de réglage.

Cette règle a une conséquence déplaisante qu'il faut assumer : **on ne peut pas valider ce
qui est plus précis que son propre protocole.** Si le bruit du dépassement est de 13 %, un
`RMAE` de 0,10 est excellent mais indistinguable du bruit. **Le protocole décide de ce qui
est validable.**

## 5.2 Le bruit du protocole — valeurs vérifiées à la source

**[L] EurOtop 2018 §4.9.3, p.98** — texte lu intégralement dans
`.books/08_Ouvrages_de_reference_complementaires/EurOtop_2018.pdf` (320 pages, §4.9 aux
pages PDF 113-114, pagination imprimée 98-99). Citation directe :

> *« The repeatability of tests showed that the wave parameters (Hm0, Tp, Tm-1,0) have a
> coefficient of variation of σ'~3%, and for wave overtopping the differences between two
> wave flumes were σ'~13% and σ'~10%. Different time windows for wave analysis and different
> types of wave generation methods had hardly influence on the estimated wave parameters
> (σ'~3%). The number of waves in the flume shows influence on wave overtopping, where a
> comparison of 200 to 1000 generated waves show differences in mean overtopping rates up to
> a value of 20%. Another element that generates variability is the seeding of the random
> phases of the generated time series. This variability, as shown in Romano et al. (2015),
> and is more pronounced if the overtopping probability is less than 5% and for Rc/Hm0 > 2,
> while it decreases for high overtopping discharges. The position of the overtopping tray
> at the side of the flume showed also differences in overtopping rates (σ'~20%) from results
> where the tray was located at the centre of the crest. »*

| Source de variabilité | `σ'` | Confrontation à `PLAN_VV.md` §4.3 |
| --- | --- | --- |
| Répétabilité des paramètres de houle (`Hm0`, `Tp`, `Tm-1,0`) | **3 %** | ✅ conforme |
| Fenêtre d'analyse et méthode de génération | **3 %** | **ajout** — absent de PLAN_VV |
| Dépassement, entre deux canaux | **13 %** et **10 %** | ✅ conforme |
| 200 vagues vs 1000 | **jusqu'à 20 %** | ✅ conforme |
| **Graine de phase aléatoire** | variable, pire si `Pov < 5 %` et `Rc/Hm0 > 2` | **ajout** — et c'est le facteur que Bruce 2019 chiffre |
| Position du bac (côté vs centre) | **20 %** | ✅ conforme |

### Les critères d'échelle du même paragraphe — vérifiés

**[L] EurOtop §4.9.3, Table 4.5 « Scale effects and critical limits », p.99** :

| Processus | Limites critiques |
| --- | --- |
| Propagation de houle | `ReW > ReW,crit = 1×10⁴` ; `T > 0,35 s` ; `h > 2,0 cm` |
| Déferlement | idem |
| Run-up | `Req > Req,crit = 10³` ; `We > Wecrit = 10` |
| Dépassement | `Req > Req,crit = 10³` ; `We > Wecrit = 10` |

avec `FrW = c/(g·h)^½` ; `ReW = c·h/ν` ; `Req = (Ru−Rc)²/(ν·T)` ; `We = vA·hA·ρW/σW`.

Et le texte (p.99) : *« water depths in the model should be much larger than h = 2.0 cm,
wave periods larger than T = 0.35 s and wave heights larger than Hs = 5.0 cm … for rubble
mound breakwaters the Reynolds number for the stability of the armour layer should exceed
Re = 3×10⁴ »*.

**Ce sont ces chiffres, exactement, qui sont repris dans `REFERENCE.md` §7.** Ils sont
confirmés par la lecture directe du PDF. ✅

### Le bruit complémentaire — Bruce et al. 2019

| Source | `σ'` ou écart | Usage |
| --- | --- | --- |
| Même série temporelle répétée 20× | jusqu'à **~10 %** sur `q` | plancher de bruit de notre bassin |
| Séries différentes (graine) | **20 % – 75 %** de `Q*max` | **budget principal** |
| Répétabilité de deux essais identiques (littérature) | **25 %** | à citer si non mesuré |

`[LU]` DOI `10.3390/jmse7070217`, §3.2 et conclusions.

## 5.3 Les seuils de dommage — la table configurable

`REFERENCE.md` §5 documente que les seuils de ruine **se contredisent de 50 %** à
`cot α = 1,5` : **Vidal 12**, **Rock Manual 8**. Donc :

> **Le logiciel expose les seuils dans une table avec un champ `source`, jamais en dur.**
> Défaut = Rock Manual (référence normative). Alerte si l'utilisateur change.

**[LU] MDPI Part II, Table 1** — les deux colonnes, telles que lues :

| `cot α` | Vidal : Initiation | Vidal : Iribarren | Vidal : Init. destruction | Vidal : **Destruction** | Rock Manual : début | RM : intermédiaire | RM : **Ruine** |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1,5 | 1,5 | 2,5 | 6,5 | **12** | 2,0 | 3 à 5 | **8** |
| 2 | 2,0 | 3,0 | 8,0 | **14** | 2,0 | 4 à 6 | **8** |
| 3 | 2,5 | 3,5 | 9,5 | **16** | 2,0 | 6 à 9 | **12** |
| 4 | 3,0 | 4,0 | 11,0 | **18** | 3,0 | 8 à 12 | **17** |

**Le consensus sur le début de dommage est `Sd ≈ 2`** (Van der Meer : 2 ; SPM : 0 à 1,6 ;
Medina : 1 ; Rock Manual : 2 à 3) `[LU]`. **C'est le seul seuil sur lequel toutes les
sources s'accordent, donc le seul qui peut servir de critère d'arrêt d'essai.**

## 5.4 La grille de décision finale

Pour chaque grandeur, la validation est prononcée ainsi :

| Condition observée | Verdict | Ce qu'on écrit |
| --- | --- | --- |
| `ERMS ≤ σ'_protocole` **et** `|b| ≤ critère Williams` **et** `R > 0` significatif | **VALIDÉ** | le niveau van Rijn + le biais signé |
| `ERMS ≤ 2·σ'_protocole` | **NON CONCLUANT** | « erreur comparable au bruit ; augmenter `N_repet` » |
| `ERMS > 2·σ'_protocole` | **NON VALIDÉ** | le biais signé, et la cause probable |
| `BSS < 0` | **PIRE QUE NE RIEN FAIRE** | à écrire tel quel |
| Une colonne `NV` demandée en prédiction | **REFUS** | `REFERENCE.md` §22 + `PLAN_VV.md` R-04 |

**Critère de biais directionnel** `[V]` `REFERENCE.md` §13, Williams et al. 2017 §6.2 :
hauteur **±10 %** de la moyenne observée · période **±20 %** · direction **±15°**.

---

# 6. LA SÉRIE D'ÉCHELLES — mesurer les effets d'échelle

## 6.1 Pourquoi c'est là que se trouve la publication

`PLAN_VV.md` §4.5 et `REFERENCE.md` §14.4 l'affirment : c'est **la seule méthode publiée**
pour *mesurer* (pas seulement subir) les effets d'échelle. Citation de Coastal Wiki, texte
revérifié cette session **`[V]` —
`https://coastalwiki.org/wiki/Scaling_Issues_in_Hydraulic_Modelling`** :

> *« Performing tests with at least three λ being the smallest considered as the prototype;
> deviations of the dimensionless results of the smaller compared with largest one are due
> to scale effects; this requires large experimental efforts and does not inform about the
> scale effects of the larger model (scale series). »*

**Deux réserves dans cette phrase, qu'il faut lire jusqu'au bout :**

1. *« does not inform about the scale effects of the larger model »* — **la série mesure
   l'écart entre les modèles, pas l'écart au prototype.** Le plus grand modèle sert de
   pseudo-prototype, et son propre biais reste invisible. **C'est une limite intrinsèque,
   pas un défaut de méthode.**
2. *« requires large experimental efforts »* — la source prévient que c'est cher. **C'est
   pour cela que la série est la Phase E, pas la Phase A.**

Et `REFERENCE.md` §11 : les revues disent à l'unanimité que la validation est le problème
non résolu des jumeaux portuaires `[V]` ; Neugebauer 2024, sur 141 articles, moins d'un
quart proposent un vrai jumeau `[V]`. **Aucun article de jumeau numérique n'a fait de série
d'échelles. Le LEM a 5 bassins. C'est l'angle.**

## 6.2 Les critères numériques — Heller 2011

La source de référence primaire est accessible et a été lue :

> **[LU] Heller, V. (2011)**, *Scale effects in physical hydraulic engineering models*,
> **J. Hydraulic Research 49(3), 293-306**, DOI `10.1080/00221686.2011.578914`.
> Support de cours de l'auteur lu intégralement :
> `https://www.drvalentinheller.com/Dr%20Valentin%20Heller_files/Heller_Model-Prototype%20Similarity.pdf`
> (29 pages, sections « Scale effects », « Reaching model-prototype similarity », « Dealing
> with scale effects »).

### Les quatre constats qui gouvernent toute la série

Lus textuellement (section « Scale effects ») :

> *(i) Physical hydraulic model tests with λ ≠ 1 always involve scale effects. The relevant
> question is whether or not scale effects can be neglected.*
> *(ii) The larger λ, the larger are scale effects. However, λ alone does not indicate
> whether or not scale effects can be neglected.*
> *(iii) Each involved parameter requires its own judgement regarding scale effects. If e.g.
> wave height is not considerably affected by scale effects does not necessarily mean that
> e.g. air entrainment is also not affected.*
> *(iv) Scale effects normally have a « damping » effect. Parameters such as relative wave
> height or relative discharge are normally smaller in model than in its prototype.*

**Le point (iii) est la clé du protocole :** il n'y a **pas** un « effet d'échelle du
bassin ». Il y a **un effet d'échelle par grandeur**, et c'est précisément ce que la série
d'échelles doit produire comme résultat : une **courbe par grandeur**, pas un facteur global.

**Le point (iv) donne la direction attendue** — et c'est testable : si le modèle à petite
échelle est *dampé*, alors `q_modèle` doit être **plus petit** que `q_grand modèle`. Si la
série montre l'inverse, c'est une erreur de protocole, pas une découverte.

### Le critère chiffré — un exemple complet lu dans la source

Section « Example: Scale series », 3 échelles `S4/1: h = 0,400 m`, `S4/2: h = 0,200 m`,
`S4/3: h = 0,100 m` :

> *« Scale effects relative to aM are negligible (<2%) if:*
> *Reynolds number: **R ≥ 300000**, R = g^½·h^{3/2}/ν, characteristic velocity V = (g·h)^½*
> *Weber number: **W ≥ 5000**, W = ρw·g·h²/σw, characteristic length L = h »*

**Ce sont les deux nombres à retenir : `Re ≥ 3×10⁵` et `We ≥ 5×10³` donnent des effets
d'échelle < 2 % pour ce cas.** Et la règle de la même source : *« Scale effects can be
minimised with three methods namely avoidance, compensation and correction »*, avec
l'avertissement final : *« Similarity theory (scale effects) is not an exact science and
requires engineering judgement for each particular problem »*.

⚠ **Attention** : ces seuils `< 2 %` sont ceux **de l'exemple de la source**, pour ce
phénomène-là. Le point (iii) interdit de les transposer tels quels à la stabilité de
carapace. **Le protocole les utilise comme ordre de grandeur de conception du plan
d'échelles, pas comme critère de validation.**

## 6.3 Le plan d'échelles — ce que le LEM doit réserver

### Choix des trois échelles

**Règle de pouce pour ne pas se tromper** : prendre `λ = 1/20`, `1/35`, `1/50` — trois
échelles séparées d'un facteur ~1,7, ce qui donne des écarts d'effets d'échelle
interprétables, tout en restant dans les plages de laboratoire réellement pratiquées.

`[L]` **Rock Manual C683 §5.3.2, p.687** : *« Physical models of coastal structures have
typical scales between 1:2 and 1:60. However, it is not the scale of the model that
determines the extent of scale effects, but rather the actual wave height and stone
diameters in the model. »*

**Trois échelles du tableau proposé sont donc dans la plage normative.** ✅

### Les trois contraintes à satisfaire simultanément

`[L]` **Rock Manual p.687**, texte vérifié cette session :

> *« The stability of armour layers of coastal structures is generally tested with
> significant wave heights larger than Hs = 0.05 m, with design waves preferably larger than
> Hs = 0.10 m. Smaller wave heights will normally lead to unwanted scale effects. »*

`[L]` **Rock Manual, même page** : *« Spatial distortion of the model (different scales for
horizontal and vertical dimensions) is not allowed as the stability of the stones is
directly dependent on the slope of the structure. »*

`[L]` **EurOtop §4.9.3** : `T > 0,35 s`, `h > 2,0 cm`, `Hm0 > 5,0 cm`,
`Re_enrochement > 3×10⁴`.

**Tableau de dimensionnement de la série — à remplir avec les valeurs du site :**

| Contrainte | Expression | Échelle `1/20` | Échelle `1/35` | Échelle `1/50` |
| --- | --- | --- | --- | --- |
| `Hm0,modèle > 0,05 m` (min) | `Hm0,proto/λ` | | | |
| `Hm0,modèle > 0,10 m` (design) | `Hm0,proto/λ` | | | |
| `T_modèle > 0,35 s` | `Tp,proto/√λ` | | | |
| `h_modèle > 0,02 m` | `h/λ` | | | |
| `Re_enroch = √(g·Hm0)·Dn50/ν > 3×10⁴` | calcul | | | |
| `ReW = c·h/ν > 1×10⁴` | calcul | | | |
| Largeur `W/λ` vs `25·Dn50` | — | | | |
| Distorsion = 1 | imposé | ✅ | ✅ | ✅ |

**La colonne qui compte est la plus contrainte.** Si à `1/50` l'une des limites tombe, alors
**`1/50` est hors protocole** et la série doit s'appuyer sur `1/20 – 1/30 – 1/40`, avec le
plus grand `λ` comme pseudo-prototype. **C'est un calcul à faire avec les dimensions réelles
des bassins du LEM — donc bloqué par B1 (§7).**

### Ce que la série produit — et comment le calculer

Pour chaque grandeur `G` (adimensionnalisée, par exemple `q*`, `Sd`, `Ru2%/Hm0`) :

```
1. Pour chaque échelle k ∈ {1/20, 1/35, 1/50} et chaque état de mer :
     N_repet essais à graine différente → moyenne ⟨G⟩_k et σ_k

2. Effet d'échelle de l'échelle k relativement à la plus grande échelle (pseudo-prototype) :
     E_k = [ ⟨G⟩_k − ⟨G⟩_grande ] / ⟨G⟩_grande           (écart relatif, signé)

3. Incertitude de E_k :
     σ(E_k) = √( σ_k²/N_repet + σ_grande²/N_repet ) / ⟨G⟩_grande

4. VERDICT d'échelle pour G :
     si |E_k| ≤ σ(E_k)  →  effet d'échelle INDÉTECTABLE à cette précision
     si |E_k| > 3σ(E_k) →  effet d'échelle DÉMONTRÉ, avec sa valeur et son signe
     entre les deux      →  NON CONCLUANT : il faut plus de répétitions

5. Corrélation avec les nombres adimensionnels :
     tracer E_k contre Re_k, We_k, Re_enroch,k
     → c'est la LOI d'effet d'échelle, et c'est le livrable scientifique
```

**Le point 5 est ce qui fait la publication.** Le résultat n'est pas « à 1/50 on s'est
trompé de 10 % » mais « `q*` varie en fonction de `Re^a` sur trois échelles, avec
`a = … ` et un intervalle ». **C'est une loi, mesurée par le LEM, que personne n'a
publiée pour ce type d'ouvrage sur trois échelles avec un jumeau numérique en face.**

### Le garde-fou qui protège la série

`[LU]` MDPI Part II l'impose :

> *« the so-called length effect introduced by Van Gent et al. needs to be considered, i.e.,
> damage deviations might be expectable as the width of a real structure is likely to be
> longer than the scaled width tested on a wave flume. »*

**Si l'on change d'échelle, la largeur de section change aussi, donc le « length effect »
change entre les trois essais.** C'est une confusion potentielle entre effet d'échelle et
effet de longueur. **Le protocole doit donc, si possible, mesurer la largeur en nombre de
`Dn50` à chaque échelle et vérifier qu'elle reste ≥ 25** — sinon l'écart entre échelles est
en partie un artefact de largeur.

## 6.4 Ce qu'il ne faut PAS promettre

`[V]` `A_similitude_et_structures.md` §1.2 et `REFERENCE.md` Partie II : le model (le
modèle mathématique de comportement) ne se scale pas. Pour le béton : `E` doit varier en
`1/λ`, donc à 1:50 il faudrait un module 50× plus bas. Burcharth, cité dans
`REFERENCE.md` §4.1, calcule `E = 0,11·10⁴ N/mm²` au lieu de `4·10⁴` et conclut lui-même :
*« extremely difficult to produce »* [V].

**Donc la série d'échelles mesure les effets d'échelle HYDRAULIQUES, pas les effets
d'échelle STRUCTURELS.** Le protocole n'essaie pas de mesurer un effet d'échelle sur la
rupture du béton : **il le déclare non mesurable en bassin** et le porte comme biais
directionnel fixe.

---

# 7. CE QUE LE LEM DOIT FOURNIR — les blocages B1 et B2

Cette section est la plus importante du point de vue de la conduite du projet : **aucune
des phases A à E ne peut démarrer sans ces informations.** Elle est mise à jour avec ce que
la lecture des documents du dépôt a réellement établi.

## 7.1 B1 — « Quel bassin pour quel essai ? Quelle instrumentation ? »

`ETAT.md` §4 : B1 conditionne les données disponibles et la spec. **Voici la liste exacte,
au niveau de détail nécessaire pour écrire le protocole exécutoire.**

### B1.1 — Les 6 installations (5 bassins + 1 canal)

Pour **chacune**, ce que le protocole ne peut pas décider sans la réponse :

| # | Information demandée | Pourquoi c'est bloquant | Bloque |
| --- | --- | --- | --- |
| 1 | **Dimensions L × l × H** | détermine `λ` max, et donc si une échelle est seulement possible | A,C,D,E |
| 2 | **Type** : canal 2D (largeur < 2 m) ou bassin 3D | directionnel ou non ; `σθ` | A,B,C,D |
| 3 | **Plage de profondeur d'eau** | `h > 2,0 cm` `[L]` EurOtop ; et `h/λ` pour la réfraction | A,B,C,D |
| 4 | **Hauteur de houle maximale générable** | `Hm0 > 0,10 m` `[L]` Rock Manual p.687 | B,C,D |
| 5 | **Période maximale/minimale générable** | `T > 0,35 s` `[L]` EurOtop ; et `T` max conditionne `λ` max | A,B,C,D |
| 6 | **Vitesse max de la batteuse** (course, vitesse crête) | un `Hm0` extrême demande une course qui peut dépasser la course physique | B,C |
| 7 | **Batteleur : simple ou multi-éléments ?** | 3D directionnel impossible si 1 élément | D |
| 8 | **Absorption active (ARC) : oui / non / partielle ?** | `[L]` Rock Manual p.686 : *« wave flumes without wave absorption are not considered appropriate to study the hydraulic performance of breakwaters »* | **A,B,C,D — bloquant absolu** |
| 9 | **Réfexion au droit de la batteuse mesurée** | `[L]` < 5 % requise | A |
| 10 | **Génération 1er ou 2e ordre ?** | `[L]` Rock Manual p.686 : ondes longues parasites | A |
| 11 | **Fond : fixe / mobile / pavé en dur** (sur quelle longueur ?) | condition de la Phase C et F | C,F |
| 12 | **Système de courant superposable** | si `θ_essai` doit inclure courant | D,F |
| 13 | **Générateur de vent superposé** | `[L]` EurOtop §4.9.3 : *« one of the major contributions to model effects was found to be wind since this is ignored in nearly all hydraulic models »* | A3 |
| 14 | **Largeur utile de bac de récupération** | `[L]` ≥ 20 unités d'enrochement | B |
| 15 | **Plage / plage dissipative en bout de canal** | re-réflexion | A,B,C |
| 16 | **Fréquence d'échantillonnage et résolution de l'acquisition** | `[NV]`, **et voir B2** — ce n'est pas une formalité | **A,B,C,D** |

### B1.2 — L'instrumentation

| # | Information demandée | Pourquoi | Bloque |
| --- | --- | --- | --- |
| 17 | **Nombre et type de sondes de houle** | ≥ 4 pour la séparation incident/réfléchi | A |
| 18 | **Méthode de séparation utilisée** (3 sondes, 2 sondes + décomposition) | à documenter avec le résultat | A |
| 19 | **Sondes de run-up** (inclinaison, résolution) | Phase B | B |
| 20 | **Cellules de charge : étendue, résolution, raideur** | `Fm = λ³·Fp` (cf. `A_similitude` §1.2) ; à 1:50 un effort modèle est **minuscule** | D |
| 21 | **Capteurs de pression : type, étendue, résolution, fréquence max** | `σm = λ·σp` ; à 1:50, 300 kPa → 6 kPa | D,E |
| 22 | **Capteurs de pression interstitielle** | Phase C avancée (noyau) | C |
| 23 | **Chaîne d'acquisition : fréquence max, nombre de voies, horloge commune** | `[L]` : pour les impacts il faut ≥ 1 kHz ; et l'essai à blanc de §2.3 | **A,B,C,D** |
| 24 | **Système de profilage / photogrammétrie** | §2.2, `Ae` ; **sans lui, pas de `Sd`** | **C,E** |
| 25 | **Mires d'étalonnage et procédure** | §2.2 | C |
| 26 | **Thermomètre et conductivité/salinité** | `ν`, `ρw` → `Re`, `Δ` | A,C |
| 27 | **Certificats de calibration à jour** | `[LU]` MDPI : ingestion exige | A,B,C,D |
| 28 | **Post-traitement : logiciel utilisé, scripts** | `[LU]` MDPI : *« post-traitement à spécifier pour la reproducibilité »* | C |

### B1.3 — Le matériaux

| # | Information demandée | Pourquoi | Bloque |
| --- | --- | --- | --- |
| 29 | **Agrégats disponibles : nature, `ρr` MESURÉE, grading, `σ_g`** | `[V]` : `Δ` n'a aucune valeur par défaut | **C,E** |
| 30 | **Plage de `Dn50` disponible / fabricable** | `Hm0` requis / `λ / (Δ·Ns)` → `Dn50` modèle | C |
| 31 | **Éléments artificiels disponibles (moules, béton)** | sinon capacité de rupture | C |
| 32 | **Sable modèle : `d50`, `ρs`, disponible** | Phase F | F |
| 33 | **Atelier** : capacité de reproduction des agrégats à la distribution réelle | `[L]` Rock Manual p.687 : *« the placement of the armourstones or units is similar to that in prototype »* | C |

## 7.2 B2 — « Les 138 240 lignes des classeurs sont-elles exploitables ? »

**La réponse, en l'état, est : non.** Et c'est bien pire que ce que `ETAT.md` §4 laisse
supposer. `DONNEES_EXPERIMENTALES.md` a déjà fait le travail de lecture directe des fichiers
sur le disque. Voici ce que ces fichiers **ne contiennent pas** :

| Ce qui manque | Conséquence | Source |
| --- | --- | --- |
| **Aucune colonne de temps** | *« Sans elle : aucune durée, aucune fréquence, aucun spectre, aucun RAO n'est calculable. C'est le blocage numéro un. »* | `DONNEES_EXPERIMENTALES.md` §2.5 |
| **Aucune unité** | `C1 = −0,15213` peut être un volt, un newton, une déformation relative. Les gains suggèrent des N/V, « c'est une inférence, pas une lecture » | idem |
| **Aucun plan de câblage** | `C3` mesure quoi, et où sur la maquette : inconnu | idem |
| **Aucun index d'essai** | 138 240 lignes = 1 essai ou plusieurs essais concaténés : inconnu | idem |
| **`C4`, `C5` absents des deux côtés** ; `TYL` en calibration mais **pas** dans les 24 colonnes de résultats | incohérence de nomenclature à résoudre avant toute ingestion | idem |
| **`RX`, `RY` ont `a = 5` et `b = 0` exactement** | « signature d'une constante de conversion d'unité, pas d'un étalonnage individué. À traiter avec prudence » | idem |
| **`C6`, `C9` à gain négatif** | « montée en sens inverse ; l'oublier inverse le signe de la mesure » | idem |

**De plus, un problème de périmètre, qu'il faut regarder en face :** ces classeurs sont
**`D:\TENUE DE NAVIRE\`** — ce sont des mesures de **navire amarré sous houle**, pas d'un
ouvrage côtier. `REFERENCE.md` §1 [V] rappelle que *« le portefeuille est massivement dominé
par les ouvrages de protection et de confortement portuaire »* et qu'**aucun projet
d'architecture navale n'apparaît**. Donc :

> **Ces 138 240 lignes valideront au mieux le module de tenue au mouillage. Elles ne
> valideront ni la stabilité, ni le dépassement, ni le run-up, ni la charge sur pieu.**
> **Le protocole de ce document ne peut pas s'appuyer sur elles pour l'axe « structure
> côtière ».**

### La liste de questions B2 — la version exécutable

`DONNEES_EXPERIMENTALES.md` §4 les avait déjà formulées. Le protocole les reprend
telles quelles, en ajoutant les deux dernières :

1. **Fréquence d'échantillonnage** des deux classeurs.
2. **Unités et gains** des 24 voies (`calibration.xlsx`).
3. **Plan de câblage** : quelle voie à quelle position sur la maquette.
4. **Un essai ou plusieurs** dans les 138 240 lignes ; si plusieurs, où sont les ruptures.
5. Le « bateau-mère » : maquette 1:100 existante ou navire réel.
6. ***(nouveau)* Le carnet d'essais** : à quelles conditions de houle et de vent
   correspondent ces séries ? Sans lui, `X_i` est inconnu et la paire `(X_i, Y_i)` de
   §4.2 ÉTAPE 1 ne peut pas être formée.
7. ***(nouveau)* Y a-t-il, oui ou non, des essais sur un ouvrage côtier** (digue, quai,
   duc-d'albe) dans les archives du LEM, même anciens, même partiels ? **C'est la question
   décisive** : une seule campagne sur une digue, même un seul état de mer, donne un point
   de validation — alors que 138 240 lignes de tenue de navire n'en donnent aucun pour
   l'axe côtière.

## 7.3 Ce qu'il faut demander pour débloquer chaque phase

| Phase | B1 requis | B2 requis | Ce qui reste à faire par nous |
| --- | --- | --- | --- |
| Pré-requis | Q29 (agrégats, `ρr`) | — | **mesurer `ρr`, `Dn50`, grading** — 2 h |
| **A** | Q1-Q6, Q8-Q10, Q15-Q18, Q26, Q27 | — | extraire `Tp` de Copernicus |
| **B** | Q1-Q6, Q8, Q14, Q19, Q23 | — | rien |
| **C** | Q11, Q24, Q25, Q29-Q33, + toute B1.3 | Q7 (essais structure côtière) | implémenter `Sd` + `N_od` |
| **D** | Q20-Q23 | — | Goda non implémenté → reporter |
| **E** | Q1-Q6 (les 3 échelles possibles) + Q29 | — | le calcul du plan d'échelles |
| **F** | Q11, Q32 | — | aucune formule sourcée → **reporté** |

## 7.4 Les questions à poser au LEM — texte prêt à envoyer

> **1. Les installations.** Pour chacun de vos 5 bassins et de votre canal, pouvez-vous
> nous donner : dimensions utiles (L × l × profondeur max), plage de hauteur de houle
> générable, plage de période, type de batteuse (1 ou plusieurs éléments), et si
> l'**absorption de réflexion est active** ?
>
> **2. L'instrumentation.** Combien de sondes de houle, de cellules de charge, de capteurs
> de pression et de pression interstitielle disposez-vous ? Quelle est la **fréquence
> d'acquisition maximale** et le nombre de voies simultanées ? Disposez-vous d'un
> **système de profilage ou de photogrammétrie** pour les carapaces ?
>
> **3. Les agrégats.** Quelles roches utilisez-vous, et avez-vous la **masse volumique
> mesurée** et la distribution granulométrique des enrochements modèles ? Nous avons
> besoin de `Δ` mesuré — c'est le seul paramètre qui conditionne tout le calcul de
> stabilité et il n'a pas de valeur par défaut défendable.
>
> **4. Les classeurs (`D:\TENUE DE NAVIRE\`).** Quelle est la fréquence d'échantillonnage ?
> Quelles sont les unités des 24 voies ? Avez-vous le plan de câblage et le carnet d'essais
> (conditions de houle et de vent de chaque série) ? Les 138 240 lignes sont-elles un essai
> ou plusieurs ?
>
> **5. La question décisive.** Avez-vous, dans les archives du laboratoire, des **essais
> sur ouvrages côtiers** — digue à talus, brise-lames, quai, duc-d'albe — même anciens, même
> partiels ? Une seule campagne avec sa houle mesurée et son dommage relevé nous donnerait
> le premier point de validation du modèle. C'est plus précieux pour nous que tout le reste.

---

# 8. SYNTHÈSE — ce que ce protocole engage

## 8.1 Ce qui change par rapport à `PLAN_VV.md` en l'état

| Point | `PLAN_VV.md` actuel | Ce protocole |
| --- | --- | --- |
| Ordre des essais | digue à talus | **banc de houle d'abord** (Phase A) |
| `RMAE` | `|Y−X| / |X−X_ref|` | **moyenne des écarts corrigés / `⟨|X|⟩`**, `Δ` de mesure inclus |
| `BSS` | `Σ(Y−X)²/Σ(X_baseline−X)²` | **`Δzb,m` de mesure inclus, `zb,0` = profil initial** |
| `SI` | `ERMS/X̄` | **`ERMS/⟨|X|⟩`** |
| Grille van Rijn | 2 colonnes | **3 colonnes** (ajout vitesses) |
| Bruit du protocole | 4 lignes | **6 lignes** (graine et fenêtre d'analyse ajoutées) |
| Précision de mesure | absente | **plancher 20 mm en labo** (van Rijn) + essai à blanc obligatoire |
| Effet de `Hs⁵` sur `Sd` | absent | **`RMAE` de `Hs` rapporté avant celui de `Sd`** |

**Ces corrections devront être reportées dans `PLAN_VV.md` §4.2 et §4.3** à la prochaine
vague. Elles ne changent aucune ligne de code : elles changent la façon dont on lira les
résultats.

## 8.2 Les trois choses que ce protocole rend impossibles

1. **Déclarer un module validé en comparant à un seul essai.** `N_repet ≥ 20` (ou ≥ 10 en
   fort dépassement), `[LU]` Bruce 2019.
2. **Déclarer une performance sur `Sd` sans avoir rapporté le `RMAE` de `Hs`.** À cause de
   `Sd ∝ Hs⁵`.
3. **Présenter un `RMSE` inférieur au bruit comme une réussite.** `PLAN_VV.md` §4.3 et §5.1
   de ce document.

## 8.3 Le critère de fin de la Vague 6

| # | Condition |
| --- | --- |
| 1 | Phase A : `σ'` sur `Hm0` et `Tm-1,0` **< 3 %**, réflexion batteuse **< 5 %**, sur **N_repet** essais à graine différente |
| 2 | Phase B : `q` et `R2%` comparés avec `RMAE`, `SI`, `b`, `R` et intervalle à 95 %, **chacun confronté à son bruit** |
| 3 | Au moins **une** grandeur déclarée VALIDÉE au sens §5.1 |
| 4 | Les colonnes `NV` de §3.3 **nont pas** été prédites, et l'interface le dit |
| 5 | La base d'essais contient, pour chaque essai, l'intégralité des métadonnées de §3.5 |
| 6 | Les trois biais sont des **champs** de résultat, pas des notes (§3.4, exigence R-03) |
| 7 | `docs/ETAT.md` et `PLAN_VV.md` §4 corrigés selon §8.1 |

**Et une condition de sortie négative, qu'il faut accepter d'écrire :**

> **Si aucune grandeur n'est valide au bout de la Phase B, le protocole est un succès.**
> Cela signifiera que nous avons mesuré que notre modèle ne prédit pas mieux que le bruit
> du bassin — ce qui est exactement l'information dont un laboratoire a besoin avant de
> promettre une prédiction à une autorité portuaire. **Un protocole qui ne peut pas
> échouer n'est pas un protocole.**

---

# ANNEXE A — Sources vérifiées dans cette session

| # | Source | Ce qui a été vérifié | Comment |
| --- | --- | --- | --- |
| 1 | **CIRIA C683, *The Rock Manual* (2007)**, §5.3 « Modelling of hydraulic interactions and structural response », p.682-690 | échelles 1:2 à 1:60 ; `Hs > 0,05 m` (design `> 0,10 m`) ; distorsion interdite ; absorption < 5 % ; JONSWAP/TMA ; `nT = √nL` ; équation 5.247 ; `Sd = Ae/Dn50²` (éq. 5.100) ; `D%` (éq. 5.102) ; bandes de peinture 2 à 4 `Dn50` ; zone autour de SWL ; > 1000 vagues ; *« calibration and validation »* | PDF lu, `.books/02_CIRIA_C683_The_Rock_Manual/05_Chapter_05.pdf`, pages PDF 201-209 |
| 2 | **EurOtop 2018**, §4.9 « Model and Scale effects », p.98-99 | `σ'~3 %` houle ; `13 %`/`10 %` entre canaux ; `20 %` pour 200 vs 1000 vagues ; graine ; `20 %` position du bac ; **> 20 unités d'enrochement** ; Table 4.5 limites critiques | PDF lu, `.books/08_.../EurOtop_2018.pdf`, pages PDF 113-114 |
| 3 | **van Rijn, Walstra, Grasmeijer, Sutherland, Pan, Sierra (2003)**, *Coastal Engineering* 47(3) 295-327, DOI `10.1016/S0378-3839(02)00120-5` | formules `RMAE` (3 variantes), `BSS` ; `ΔHm = 0,1 m`, `ΔV/D = 0,05 m/s`, **`Δzb = 0,1 m` terrain / `0,02 m` laboratoire** ; dénominateur `⟨|X|⟩` ; **Table 2.2** avec 3 colonnes | PDF libre lu intégralement, §2.4 p.300-301 |
| 4 | **Heller, V. (2011)**, *J. Hydraulic Research* 49(3) 293-306, DOI `10.1080/00221686.2011.578914` ; support de cours de l'auteur | 4 constats sur les effets d'échelle ; **scale series** ; `Re ≥ 3×10⁵`, `We ≥ 5×10³` → < 2 % ; avoidance/compensation/correction | PDF lu, `drvalentinheller.com`, 29 p. |
| 5 | **Bruce, T., et al. (2019)**, *J. Mar. Sci. Eng.* 7(7) 217, DOI `10.3390/jmse7070217` | même série → ~10 % ; séries différentes → **20-75 %** ; *« may only be within 25 % »* ; **`N_repet ≥ 20` si `Pov<10 %`, ≥ 10 sinon** ; 100 graines, 20 répétitions identiques | Résumé et §3.2 lus via Exa |
| 6 | **Coastal Wiki**, *Scaling Issues in Hydraulic Modelling* | **scale series** : *« at least three λ »*, et la réserve *« does not inform about the scale effects of the larger model »* | Page relue intégralement |
| 7 | **MDPI *Damage in Rubble Mound Breakwaters. Part II***, *J. Mar. Sci. Eng.* 2020, 8(5) 306, DOI `10.3390/jmse8050306` | définition de `S` ; *« 0,7 to 1 times »* ; 3 méthodes de mesure ; *« minimum width of about 25 stones »* ; post-traitement à spécifier ; **Table 1** Vidal vs Rock Manual ; `N_od`, `D%`, `e` ; length effect | Via `C_formules_et_validation.md` §B.4 qui l'a lu |
| 8 | **Lemos et al. (CoastLab 2018)** | procédure en 9 étapes ; T0 photogrammétrique obligatoire ; 12 sondes + 2 caméras DSLR ; tableau prototype/1:30 ; 2400 s ≈ 1000 vagues | Via `C_formules_et_validation.md` §B.5 |
| 9 | Dépôt : `PLAN_VV.md`, `REFERENCE.md`, `A_similitude_et_structures.md`, `C_formules_et_validation.md`, `DONNEES_EXPERIMENTALES.md`, `ETAT.md` | toutes les valeurs internes citées | Lus |

## Ce qui n'a PAS pu être vérifié — et ne doit pas être utilisé

| Sujet | Statut | Impact sur ce protocole |
| --- | --- | --- |
| `Tp` associé aux `Hs` de retour algériens | **`[NV]`** | §1.3 : `Tp` est balayé, pas imposé |
| Dimensions et capacités réelles des bassins du LEM | **`[NV]`** | toute la §6.3 est un gabarit à remplir |
| Plage de `Re` atteignable en bassin | **`[NV]`** | §6.2 |
| Précision réelle de la photogrammétrie du LEM | **`[NV]`** | §2.3 : imposer un essai à blanc |
| Valeur de `P` (perméabilité Van der Meer) hors 0,1/0,5/0,6 | **`[NV]`** | §3.2, à lire sur le graphique C683 |
| Formule de Xie (1981) / `f(α)` de Sumer-Fredsøe pour l'affouillement | **`[NV]`** | Phase F **reportée** |
| Goda complet (`α1/α2/α3`) | **`[NV]`** | Phase D **reportée** en prédiction |
| Seuil exact de la « zone autour de SWL » pour `Sd` | **`[NV]`** — le Rock Manual dit « a specific zone » sans hauteur | §2.4 : la hauteur utilisée doit être écrite dans le résultat |
| Critère de blocage (fraction de section occupée) pour structures côtières | **`[NV]`** — Coastal Wiki ne donne pas de seuil | §3 : à établir par sensibilité, pas à imposer |

**Rien de ce qui est marqué `[NV]` ci-dessus n'a été utilisé comme valeur dans une formule
ou un critère de ce document.** Chaque `[NV]` est soit un balayage, soit un gabarit à
remplir, soit une phase reportée.
