# ÉTAT DU PROJET — point d'entrée

> **Lis ce document en premier, à chaque session.** Il dit où on en est, ce qui bloque,
> et quelle est la prochaine action. Il est mis à jour à la fin de chaque session.
>
> | | |
> | --- | --- |
> | Dernière mise à jour | **12 novembre 2026, 00:20** |
> | Vague en cours | **Vague 1 — noyau houle (en cours)** |
> | Avancement | **Vague 0 CLOSE** · Vague 1 : houle = 22 tests verts, niveau 2 ASME |
> | Feu vert du LEM | ✅ **11/11/2026** |

---

## 1. La décision fondatrice

Le **11 novembre 2026**, le LEM a tranché :

> **Projet INTERNE, périmètre ÉLARGI.**
>
> Domaines : **ports, sablettes, barrages, stations de dessalement, tenue de navire,
> protection côtière.**

**Conséquence :** on ne construit pas un outil d'amarrage. On construit une
**plateforme d'études maritimes**. L'architecture actuelle ne le supporte pas.

**Décision associée :** les trois domaines sans formulaire (**sablette, barrage,
dessalement**) sont **reportés à une vague ultérieure**. Le projet avance **étape par
étape** — un projet de cette taille ne se fait pas en une vague.

---

## 2. Les documents qui font référence

| Document | Contenu | Lignes |
| --- | --- | --- |
| **`docs/ETAT.md`** | ce fichier — où on en est | ~150 |
| **`docs/PROJET.md`** | plan, phases, exigences, risques, mémoire | ~520 |
| **`docs/REFERENCE.md`** | vérité technique : physique, données, validation | ~730 |
| **`docs/AUDIT_ARCHITECTURE.md`** | état du code existant, ce qui tombe | ~335 |
| `docs/recherche/` | 15 documents sourcés, 1,1 Mo | — |

**Règle : ce qui n'est pas dans `docs/` n'existe pas.**

---

## 3. Ce qui est acquis et vérifié

### 3.1 Données réelles

| Acquis | Preuve |
| --- | --- |
| **Compte Copernicus actif** | `youcefgauchiii`, credentials enregistrés |
| **Houle réelle téléchargée** | `data/houle/bouismail_2024_01.nc`, 721 h valides |

**Mesures sur Bou-Ismail, point côtier, janvier 2024** :

```
Hs moyen     0,89 m      Hs médian  0,61 m
Hs 90e pct   2,22 m      Hs max     3,18 m
Tp moyen     6,71 s      Tp max    12,28 s
Pire heure   2024-01-06 08:00 UTC : Hs=3,18 m, Tp=8,39 s, Dir=304°
```

**Houles par secteur** : NO 31 % (le plus fort, 1,14 m moyen) · N 29 % · NE 21 % · O 19 %.
**Aucune houle du sud** — la côte bloque.

### 3.2 Bibliothèques installées et testées

| Paquet | État |
| --- | --- |
| `wavespectra` 4.9.1 | ✅ renormalisation Hm0 démontrée : 2,0000 m |
| `copernicusmarine` 2.5.1 | ✅ données téléchargées |
| `oceanwaves`, `onnxruntime`, `netCDF4`, `pymupdf` | ✅ installés |
| venv `cad/.venv` | 975 Mo |

### 3.3 Livres — disponibles et lisibles

| Ouvrage | Pages | État |
| --- | --- | --- |
| **CIRIA C683 Rock Manual** ch.5 | 292 | ✅ **formules lisibles** (texte + rendu image) |
| **Goda, Random Seas 2e éd.** | 462 | ✅ texte extrait |
| **Sarpkaya 2010** | 338 | ✅ texte extrait |
| **USACE CEM** | 55 PDF | ✅ complet |
| Sarpkaya & Isaacson 1981 | — | ❌ absent (le 2010 le remplace) |
| PROVERBS | — | ⚠️ sommaire seulement |
| Sumer & Fredsøe | — | ❌ absent (vague ultérieure) |

**Méthode de lecture validée** : `pymupdf` extrait le texte → rendu PNG à 200 dpi →
lecture de l'image pour les équations.

### 3.4 Formule acquise aujourd'hui

**Rock Manual ch.5, équ. 5.100** `[L]` — le nombre de dommages :

```
S_d = A_e / D_n50²
```
où `A_e` = aire érodée autour du niveau d'eau (m²).

**Équ. 5.101** — nombre de blocs déplacés :
```
N_od = (nombre d'unités déplacées) / (largeur de section / D_n)
```

⚠️ Note du manuel : le nombre réel de pierres érodées est plus petit que `S_d`,
**jusqu'à `0,7·S_d`**, à cause de la porosité.

### 3.5 Code existant

```
191 fichiers TypeScript · 62 Mo
apps/agent (47 Mo) · apps/web (15 Mo) · packages/ (235 ko)
789 tests verts · 0 erreur typecheck
```

---

## 4. Ce qui bloque

| # | Blocage | Qui peut lever | Impact |
| --- | --- | --- | --- |
| **B1** | **Quel bassin pour quel essai ? Quelle instrumentation ?** | LEM | conditionne les données disponibles et la spec |
| **B2** | **Les 138 240 lignes des classeurs sont-elles exploitables ?** | LEM | conditionne toute la validation |
| **B3** | Matériel cible non documenté | LEM | conditionne les performances |
| **B4** | Délai et budget inconnus | LO | conditionne le planning |

**Aucun blocage technique.** Les bibliothèques sont là, les données sont là, les livres
sont là. Ce qui manque est **informationnel**, et il vient du LEM.

---

## 5. La vague en cours — Vague 0 : fondations documentaires

**Objectif** : que le projet puisse survivre à l'oubli. **Aucun code produit.**

| Tâche | État |
| --- | --- |
| Nettoyer le dépôt (110 → 16 fichiers racine) | ✅ fait |
| `docs/REFERENCE.md` — la vérité technique | ✅ 730 lignes |
| `docs/PROJET.md` — le plan | ✅ 520 lignes |
| `docs/AUDIT_ARCHITECTURE.md` — l'état du code | ✅ 335 lignes |
| `docs/ETAT.md` — ce fichier | ✅ |
| **`docs/SPEC_DOMAINE.md`** — les 7 packages et leurs interfaces | ✅ **354 lignes** |
| **`docs/PLAN_VV.md`** — une preuve par exigence | ✅ **271 lignes** |
| **`docs/AUDIT_ARCHITECTURE.md` §7** — décision desktop Electron | ✅ **tranchée** |

---

## 6. Les vagues suivantes

| Vague | Contenu | Dépend de |
| --- | --- | --- |
| **0** | Fondations documentaires | *(en cours)* |
| **1** | Noyau physique : houle, Froude, Ursell + V&V de code | Vague 0 |
| **2** | Structures : EurOtop, Morison, stabilité (`[L]` Rock Manual) | Vague 1 |
| **3** | Le cas d'étude : domaine, site, état de mer | Vague 1 |
| **4** | L'interface : banc de réponse | Vagues 2, 3 |
| **5** | La scène 3D refaite : mer + structure | Vague 4 |
| **6** | Validation contre mesures de bassin | B1, B2 |
| **7** | Domaines reportés : sablette, barrage, dessalement | Vagues 1-4 |

---

## 7. La prochaine action

**Immédiatement** : écrire `docs/SPEC_DOMAINE.md` et `docs/PLAN_VV.md`. Toujours pas
de code.

**Ensuite, dès que le LEM répond à B1/B2** : commencer la Vague 1 par le **noyau
houle** — dispersion, Airy, Ursell — avec la **vérification de code** (solution
manufacturée, ordre de convergence) qu'impose ASME V&V 10 niveau 2.

---

## 8. Les règles non négociables

1. **Aucun chiffre fabriqué.** Une valeur absente est absente, jamais `0`.
2. **Aucune ligne de code sans formule sourcée.** Statut `[V]`/`[L]`/`[C]`/`[NV]`.
3. **Une valeur `[NV]` ne peut pas être présentée comme un résultat.**
4. **Vérification ≠ validation.** Les tests prouvent le code, pas la physique.
5. **Ce qui n'est pas écrit n'existe pas.**
6. **Étape par étape.** Pas de vague qui tente de tout faire.

---

## 9. VAGUE 1 — NOYAU HOULE (en cours)

### Acquis le 12/11/2026

| Élément | État |
| --- | --- |
| Crate `crates/physics` (Rust) | ✅ **33 tests verts** |
| Dont tests de **vérification de code** | ✅ **12** |
| Niveau 2 ASME V&V 10 | ✅ **atteint sur la houle** |
| Mutation-test | ✅ inverser le signe de `cg` fait échouer un test |

### Ce que les tests prouvent

```
V2-01  résidu de dispersion < 1e-10 sur 10 000 couples (T, d)
V2-02a asymptote profonde < 0,1 %
V2-02b asymptote peu profonde < 2 %
V2-02c L croît strictement avec T, sur 4 profondeurs
V2-03  cg/c borné dans [0,5 ; 1,0] sur tout le domaine
V2-04  les 3 régimes réellement couverts
V2-05  cas réel Bou-Ismail (Hs 3,18 m, Tp 8,39 s)
```

### Deux décisions techniques consignées

**1. Régula falsi, jamais Newton.** `tanh(kd)` sature en eau profonde : la dérivée
machine s'annule et un Newton naïf produit `NaN` ou diverge en silence. Le bracket
ne peut pas s'inverser.

**2. `BANDE_DEAN` est marquée `[NV]`.** OrcaFlex dit « close to 40 » sans chiffrer.
La bande 30-50 est un **choix du laboratoire**, pas une donnée publiée — elle doit
apparaître comme tel dans l'interface.

### Reste à faire en vague 1

- Cinématique Airy complète : `u`, `w`, `du/dt`, `p`
- **Dean stream function** — supprime la zone morte `U ≈ 40`
- Stokes 2ᵉ ordre

---

## 10. LA PILE TECHNIQUE — CORRIGÉE PAR LA RECHERCHE

⚠️ **Le goal disait `wgpu v29`. C'était faux** : `eframe 0.37` épingle `wgpu ^30`.

| Crate | Version réelle | Publiée |
| --- | --- | --- |
| egui / eframe | **0.37.0** | 2026-10-15 |
| wgpu | **30.0.1** | 2026-08-22 |
| serialport | 4.10.1 | 2026-09-08 |
| tract | 0.23.10 ⚠️ 210 k DL | 2026-11-05 |
| egui_plot | 0.38.0 | 2026-10-19 |
| kiss3d | 0.47 | sur `wgpu ^30` |

**Abandonnés :** `plotters` (09/2024) · `three-d` (glow 0.17, incompatible) · `cargo-wix`.

**Piège idle CPU :** `eframe` force `ControlFlow::Poll` (issue #8326, ouverte
2026-07-19, toujours présente après 0.37). Une app eframe sature un cœur au moindre
mouvement de souris. Solution : `request_repaint_after(1s)` en repos +
`request_repaint()` depuis les threads de fond.

**À tester avant de s'engager :** repli CPU de wgpu sur la GT 740M (Kepler 2013).

Détail complet : `docs/recherche/E_stack_rust_2026.md` (402 lignes).

---

## 11. LA RECHERCHE ARXIV — CE QU'ELLE DIT

`docs/recherche/D_arxiv_modeles_reduits_2026.md` — 37 identifiants vérifiés.

| Thème | Verdict |
| --- | --- |
| Similitude / effets d'échelle | ❌ **VACANT sur arXiv** — la littérature est dans *Coastal Engineering* / *Coastlab* |
| Jumeaux numériques maritimes | ⚠️ ports, lagunes, navires — **aucun jumeau de digue** |
| Surrogate / PINN | ⚠️ **échecs chiffrés** : guidage physique +5,01 % seulement, FNO rate les réflexions |
| Hybridation essai/numérique | ✅ le plus exploitable |
| Hudson / Van der Meer / `N_od` | ❌ NON TROUVÉ |

**Ce que ça change :** le danger n'est pas de manquer de modèles, c'est de
**présenter une sortie de surrogate comme une mesure**.
---

## 12. CINÉMATIQUE AIRY — ajoutée le 12/11/2026

**Source : `[L]` USACE Coastal Engineering Manual, Part II Ch.1, EM 1110-2-1100
Change 2, p. II-1-12, équations II-1-22 à II-1-25.** Lue en rendant la page en PNG
(les équations sont des images, pas du texte extractible).

```
u = (H/2)·(gT/L)·cosh[2π(z+d)/L]/cosh(2πd/L)·cos θ     (II-1-22)
w = (H/2)·(gT/L)·sinh[2π(z+d)/L]/cosh(2πd/L)·sin θ     (II-1-23)
θ = 2πx/L − 2πt/T
```

**Convention : `z` est mesuré VERS LE HAUT DEPUIS LE FOND.** La surface libre est
à `z = 0`, le fond à `z = −d`. C'est l'inverse de `REFERENCE.md`, et c'est celle
de toutes les formules côtières (Morison, Goda, Hudson raisonnent en hauteur
au-dessus du fond). Le module le documente ; mélanger les deux conventions est
l'erreur numéro un en hydrodynamique côtière.

### Deux erreurs réellement commises, et corrigées

**1. Signe de `∂u/∂t`.** `θ = kx − ωt` donc `dθ/dt = −ω`, et
`∂cos θ/∂t = −sin θ · (−ω) = **+ω·sin θ**`. Le signe global avait été écrit
négatif. L'erreur inversait l'accélération, donc la force d'inertie de Morison,
donc le sens de l'effort sur la structure. **Attrapée par le test de différence
finie centrée**, qui donnait exactement l'opposé de l'analytique.

**2. Deux tests qui inversaient la physique.**
- `∫u dz = 0` : faux. La linéaire ne prédit aucun transport **net en moyenne sur
  une période**, mais à un instant donné le débit sous la crête vaut
  **exactement `H·c/2`** (vérifié au rapport `1,000000`).
- `|∂w/∂t|` maximal au fond : faux. `sinh(0) = 0` → l'accélération verticale est
  **nulle au fond**, le fond étant imperméable.

### Les tests de vérification ajoutés

```
V2-06  ∫u dz sous la crête = H·c/2, à 1e-6 près (Simpson 10 000 pas)
V2-07  |∂u/∂t| décroît vers le fond ; |∂w/∂t| NUL au fond
V2-08  signe de ∂u/∂t : négatif après le passage de la crête
V2-09  u_max en surface = πH/T ; au fond = (πH/T)/cosh(kd), à 1 %
```

**Mutation-test :** inverser à nouveau le signe de `du_dt` fait échouer
`les_accelerations_sont_les_derivees_des_vitesses`. La suite mord.
---

## 13. SPECTRES + ξ — ajoutés le 12/11/2026

**Source `[L]` CIRIA C683 ch.4 §4.2 p.363**, équations 4.64 (PM) et 4.67 (JONSWAP),
lues en **rendant la page en image**.

### Le piège mesuré

`Tp/Tm-1,0 = 1,1` est une **règle de pouce pour γ = 3,3** seulement. Mesuré `[C]` :

| γ | `Tp/Tm-1,0` |
| --- | --- |
| 1,0 (PM pur) | 1,1666 |
| 3,3 | 1,1071 |
| 7,0 | 1,0738 |

**6 % d'erreur silencieuse** si on applique 1,1 avec γ = 1. Le module expose
`rapport_tp_tm_minus_1_0()` qui **mesure** au lieu de supposer.

### Décision : `Tm-1,0` est la primitive, `Tp` la dérivée

C'est l'inverse de l'intuition, mais `[L]` p.361 : *« if bimodal waves are present,
or in case of very flat spectra… the mean energy period Tm-1,0 is a better
parameter, as Tp is not easy to establish in those cases »*. **C'est `Tm-1,0`
qu'EurOtop réclame.**

### Vérifications

- Normalisation : `4√(∫S df) = Hm0` à **1e-9** sur 4 combinaisons `(Hm0, fp, γ)`
- `γ = 1` redonne **exactement** PM `[L]`, testé à 1e-9
- `S(fp)` croît strictement avec γ
- `Tm02 < Tm-1,0`
- `ξ` croît avec la pente, décroît avec la cambrure

### Dean stream function — REPORTÉE, décision motivée

Le CEM contient la forme `[L]` II-1-103 (p. II-1-52) mais **renvoie à Rienecker &
Fenton (1981)** pour l'algorithme. Or c'est une **méthode de collocation** :
`2M + 6` équations non-linéaires couplées, estimation initiale, et en eau peu
profonde une **montée par paliers de hauteur** pour éviter les vagues à triple
crête. Ce n'est pas « 50 lignes ».

**Aucune exigence ne dépend de Dean aujourd'hui** (EurOtop a besoin de `Hm0`,
`Tm-1,0` et `ξ` — tous acquis). Report à la vague 2 ou 3, quand le besoin sera réel.

---

## 14. LA VAGUE 1 — BILAN

| Brique | État |
| --- | --- |
| Dispersion, célérité, régime, Ursell | ✅ |
| Cinématique Airy (`u, w, ∂u/∂t, ∂w/∂t`) | ✅ |
| Spectres JONSWAP / PM normalisés | ✅ |
| `ξ` d'Iribarren, hauteur maximale, Rayleigh | ✅ |
| Dean stream function | ⏸️ reporté, motivé |
| Stokes 2ᵉ ordre | ⏸️ non commencé |

**43 tests verts** (31 unitaires + 12 de vérification).
---

# PARTIE III — RÉÉCRITURE RUST (12 novembre 2026)

## 15. Le basculement

Le frontend React, le backend Node et les 21 rounds de travail sur un **navire**
sont abandonnés. Le sujet du LEM est la **structure côtière**, pas le navire
(`LEM_RECHERCHE_WEB.md` §439 : « Aucun projet d'architecture navale ou de
construction de navire n'apparaît »).

Tout est réécrit en **Rust seul** : `crates/physics`, `crates/domain`, `crates/app`.
Workspace Cargo à la racine. **143 tests verts.**

## 16. Ce que les vagues 1 à 3 ont produit

| Crate | Module | Contenu | Source |
| --- | --- | --- | --- |
| physics | `houle` | dispersion (régula falsi), célérité, régime, Ursell | `[V]` Stewart, Lamb §228 |
| physics | `cinematique` | Airy `u, w, ∂u/∂t, ∂w/∂t, η` | `[L]` USACE CEM II-1-22→25 |
| physics | `spectre` | JONSWAP / PM normalisés, `Tm-1,0`, `ξ` | `[L]` CIRIA C683 éq. 4.64/4.67 |
| physics | `eurotop` | dépassement et run-up, moy. + design | `[E]` EurOtop 2018 éq. 5.1→5.11 |
| physics | `morison` | `CD`/`CM` par KC et rugosité | `[V]` DNV-RP-C205 §6.6-6.9 |
| physics | `stabilite` | Hudson + Van der Meer + **domaine de validité** | `[L]` CIRIA C683 éq. 5.133, 5.136-5.138, table 5.24 |
| domain | `cas` | `Cas`, `Question`, 6 `StructureType` | `SPEC_DOMAINE.md` |
| domain | `resultat` | valeur + plage + provenance + biais + manques | §2.6 |
| domain | `calcul` | **le pont physique ↔ domaine** | — |
| app | `theme` / `vues` / `rendu` | interface egui 0.37 | — |

## 17. Les erreurs qui ont été trouvées, et qui changent le résultat

Ce ne sont pas des anecdotes : chacune aurait produit un chiffre faux et crédible.

| # | Erreur | Effet | Comment elle a été trouvée |
| --- | --- | --- | --- |
| 1 | Signe de `∂u/∂t` inversé | accélération → force d'inertie → **sens de l'effort** faux | test de différence finie centrée |
| 2 | `∫u dz = 0` supposé | faux : vaut **exactement `H·c/2`** sous la crête | le test refusait le vrai |
| 3 | `\|∂w/∂t\|` maximal au fond supposé | faux : **nul au fond** (fond imperméable) | idem |
| 4 | `CD → CDS` supposé | faux : `→ CDS·Cπ = 0,843` | le test refusait le vrai |
| 5 | Maximum de Morison « toujours entre les extrema » | faux en régime d'inertie | le test refusait le vrai |
| 6 | `Tp/Tm-1,0 = 1,1` supposé universel | **6 % d'erreur** s'il sert à `γ = 1` | mesure sur trois γ |
| 7 | Van der Meer utilisé **hors domaine** | `ξm = 0,123` → **19 m** de houle admissible pour un bloc de 1,50 m | audit, table 5.24 |
| 8 | `text.Replace()` PowerShell sur du Rust | force d'inertie **×4**, facteur 3,5 supprimé | revue de code |

**La leçon commune :** dans six cas sur huit, le code était juste et le **test** se
trompait. Un test qui n'exige jamais une **valeur absolue** ne vérifie rien.

## 18. Deux découvertes de portée générale

### 18.1 `Tp/Tm-1,0` dépend de `γ`

| `γ` | `Tp/Tm-1,0` mesuré |
| --- | --- |
| 1,0 (PM pur) | **1,1666** |
| 3,3 | **1,1071** |
| 7,0 | **1,0738** |

La règle de pouce `1,1` n'est valable qu'à `γ ≈ 3,3`.

### 18.2 ❌ CORRECTION — « la table 5.24 n'est pas une intersection » était FAUX

⚠️ **Cette section affirmait une découverte qui reposait sur mon erreur de calcul.**
Elle est conservée pour mémoire, puis corrigée.

**Ce qui avait été annoncé :** l'identité `ξm · cot α · √s_om · g = 1`, qui aurait
prouvé que `ξm ∈ [0,7 ; 7]` et `s_om ∈ [0,01 ; 0,06]` sont incompatibles.

**Ce qui est vrai :** l'identité correcte est

```text
ξm = tan α / √(s_om)
```

déduite de `ξm = tanα/√(Hm0/Lm-1,0)` et `s_om = Hm0/L_om`. Avec `s_om = 0,02` et
`cot α = 2` : `ξm = 3,54`, bien dans `[0,7 ; 7]`. **Aucune incompatibilité.**

**L'origine de l'erreur — et c'est la vraie leçon :**

`stabilite::CasVanDerMeer::xi_m` écrivait

```rust
tan_alpha * tm / (TAU * G * hs).sqrt()      // FAUX
```

c'est-à-dire `tanα·Tm/√(2π·g·Hm0)`, avec un **`g` en trop au dénominateur**. La
forme correcte `tanα/√(2π·Hs/(g·Tm²))` place le `g` au **numérateur**. Le rapport
entre les deux vaut **exactement `g` = 9,81**.

**Effet mesuré :** sur le cas réel de Bou-Ismail (`Hm0 = 6,269 m`, `Tm-1,0 = 10,01 s`,
pente 1:3), le code donnait `ξm = 0,130` — hors domaine — alors que la valeur
correcte est **`ξm = 1,277`**, parfaitement valide. Le module **refusait** un cas
qu'il savait calculer.

**Comment l'erreur a été trouvée :** `eurotop::xi_m_minus_1_0` employait la bonne
formule. La revue de code avait signalé la « redondance à trancher » entre les deux
fonctions, **sans voir que l'une des deux était fausse**. C'est la divergence entre
les deux qui a mis sur la piste.

**Comment elle a failli ne pas être trouvée :** un script de vérification Python du
Lead portait **la même erreur**. Il a d'abord confirmé le code faux, ce qui a
donné une fausse confiance pendant une heure. C'est le test `le_cas_bou_ismail`
qui a divergé (`1,277` attendu, `0,130` obtenu) et forcé la comparaison avec
`eurotop`, fonction qui, elle, était juste.

**Leçon** : deux implémentations de la même formule ne sont pas une redondance à
supprimer — c'est un **test croisé**. Diviser `1,277` par `0,130` donne `9,807` :
le facteur `g` saute aux yeux dès qu'on compare.

**Conséquence dans le code, aujourd'hui :** `verifier_domaine_vdm` contrôle `ξm`,
`N`, `Sd`, `Δ`, `P`, la pente. `verifier_ns_vdm` contrôle `Ns ∈ [1 ; 4]` **après**
le calcul (c'est un résultat, pas une entrée). `s_om` reste `[NV]`.

## 19. La prémisse CLASH était fausse

Le plan disait : « CLASH suffit pour démarrer le perceptron ». **Vérifié faux** en
lisant le fichier : 33 colonnes, **aucune** de stabilité (`Sd`, `Dn50`, `N`).
CLASH est une base de **dépassement**.

Deux agents l'ont démontré le même jour, indépendamment. Et `REFERENCE.md` §15.1
le disait déjà : *« le LEM ne doit pas le réinventer — il doit l'appeler »*.

**Résultat du perceptron** (`M_perceptron_clash.md`, 8 864 essais) :

| Métrique | Formule EurOtop | Perceptron 14-20-1 |
| --- | --- | --- |
| RMSE (log₁₀) | 1,2004 | **0,4848** (−59,6 %) |
| R² (log₁₀) | −0,1054 | **0,8197** |
| Dans un facteur 2 | 32,8 % | **54,9 %** |
| **À `q ≥ 1 l/s/m`** | **meilleur en absolu** | moins bon |

**Le chiffre qui décide :** en split **par référence** (plus dur), le gain tombe de
`+59,6 %` à **`+11,4 %`**. Et la formule `EurOtop` repasse devant dès `q ≥ 1 l/s/m`,
seuil où les critères de sécurité mordent.

**Décision :** la **formule affiche le chiffre**, le perceptron **resserre
l'intervalle** (`σ` de 1,0-2,0 → 0,3-0,9 décade). Jamais le réseau seul.

## 20. L'interface — audit et corrections

L'audit UI (18 fév., `H_audit_ui_egui.md`) a trouvé **7 bloquants**, dont :

- **la colonne de résultats était peinte hors écran** (78 % de la surface vide) —
  trouvé en **lançant le binaire et capturant l'écran**, pas en lisant le code ;
- `[NV]` à **2,93:1** — sous WCAG AA — et le test censé le garder calculait une
  luminance **brute** au lieu de la luminance WCAG : **faux garde-fou** ;
- le backend **GL crashe** sur ce poste (`0xC0000005`, `nvoglv64.dll`) ;
  `WGPU_BACKEND=dx12` fonctionne.

Corrections faites : `Panel::left` + `CentralPanel`, `#7d8fa0` (5,46:1 sur
`FOND`, 4,83:1 sur `MODULE`), contrôles réels, `rendu::afficher` appelé.

**Et le commentaire sur l'idle CPU était périmé :** `eframe 0.37 a corrigé
#8326` (`run.rs:298-300` fait `set_control_flow(WaitUntil/Wait)`). Mesure au repos :
**1,61 % d'un cœur**. Le `request_repaint_after` reste comme contrat de cadence,
et doit être **conditionnel**.

## 21. Ce qui reste

| Vague | État |
| --- | --- |
| 0 documents · 1 houle · 2 structures · 3 domaine | ✅ closes |
| **4 interface egui** | ⏳ en cours — audit de lecture en attente |
| 5 3D wgpu | ⏳ `I_3d_wgpu_2026.md` prêt (824 lignes) |
| 6 validation bassin | ⏳ `PLAN_TEST_BASSIN.md` prêt (75,8 ko) — bloquée B1/B2 |
| 7 sablette, barrage, dessalement | reportées |

**Niveau VVUQ : 1/6 (SQA)**. La vérification de code est partielle (physics oui,
domain non). La calibration et la validation n'ont pas commencé.
## 22. La correction `xi_m` — le facteur `g`

**Erreur :** `stabilite::CasVanDerMeer::xi_m` divisait par `√(2π·g·Hm0)` au lieu de
multiplier par `√g/√(2π)` — un `g` en trop au dénominateur. Rapport exact : `9,807`.

**Détection :** `eurotop::xi_m_minus_1_0` était juste. Les deux fonctions
divergeaient ; la revue avait noté la redondance sans voir le défaut. Le test
`le_cas_bou_ismail` a exigé `1,277`, le code a rendu `0,130` — le rapport `g` a
sauté aux yeux.

**Aggravant :** un script de vérification indépendant du Lead portait **la même
erreur**, et a donc confirmé le code faux.

**Effet avéré :** le module **refusait** de calculer un cas valide.

**Corrigé le 12/11/2026.** Tests de garde ajoutés :
- `un_xi_hors_domaine_est_refuse` — sortie par le bas (`ξm = 0,640`)
- `un_xi_trop_grand_est_refuse` — sortie par le haut (`ξm = 7,213`)

## 23. Le cas de démonstration — résultat final

`crates/domain/examples/cas_digue.rs`, données réelles :

> ⚠️ **Mis à jour le 12/11/2026 (round 79, constat D-09).** Ce bloc publiait
> `906,5 l/s/m · Hs adm 5,938 m · marge −0,331 m`, avec `Tm-1,0 = 7,68 s` et
> `Tp = 8,5 s`. **Aucune de ces valeurs n'était juste :**
>
> - `8,5 s` était `arzew.tp_peaks_mean` attribué à Bou-Ismail (**F-10, D-03**) ;
> - `Tm-1,0 = 7,68 s` en découlait (**D-04**) ;
> - `906,5 l/s/m` supposait un revêtement en béton lisse (**F-13**) ;
> - `marge −0,331` utilisait `Tm/Tm-1,0 = 0,86` au lieu de `0,9239` (**D-05**).
>
> Les valeurs ci-dessous sortent de `cargo run -p lem-domain --example cas_digue`
> sur l'arbre courant.

```text
Digue en enrochement, Bou-Ismail, houle de retour 100 ans
  Hm0 = 6,269 m  [C] point côtier 5,07 km, IC95 [5,50 ; 6,91]  (41,73 ans, POT)
  Tp  = 11,09 s  [C] tp_at_return_level.100 — LOI DE PUISSANCE r² = 0,19 (D-01)
  Tm-1,0 = 10,01 s [C] Tp/1,1071
  Tm  =  9,25 s  [C] mesurée sur le spectre JONSWAP (m0/m1), PAS estimée

DÉPASSEMENT   306,2 l/s/m  [306,2 ; 433,5]   [L] EurOtop 2018 p.115-116
              Rc/Hm0 = 0,479                  verdict : NE TIENT PAS

STABILITÉ     Hs admissible 5,411 m  [4,839 ; 5,411]   [L] CIRIA C683 p.567
              houle subie 6,269 m → marge −0,858 m      verdict : NE TIENT PAS

SANS Δ        refusé — « à MESURER sur les agrégats locaux »
```

> ⚠️ **Deux réserves qui n'ont pas disparu :** le `Tp` est **déduit d'une
> régression** (`r² = 0,19`), pas mesuré (D-01) ; et `Tp = 11,09 s` avec
> `Hm0 = 6,269 m` donne une cambrure `0,50` — un état de mer réel serait
> probablement **déferlé** avant le pied, la propagation n'est pas faite (F-16).

**Une digue de `Dn50 = 1,50 m` et `Rc = 3 m` ne tient pas sous la houle
centennale.** Elle tient jusqu'à **5,94 m**. C'est le premier résultat
d'ingénierie complet, sourcé, avec sa plage, produit par la plateforme.

## 24. Les données de houle — 41,73 ans, 4 sites

`docs/recherche/L_houle_algerie_1985_2026.md`, `data/houle/extremes_results.json`.

| Site | Dist. côte | `Hs` moy | `Hs` max | `Hs100` | IC95 |
| --- | --- | --- | --- | --- | --- |
| Bou-Ismail | 5,07 km | 0,688 m | 6,43 m | **6,269 m** | [5,50 ; 6,91] |
| Alger | 2,08 km | 0,677 m | 6,49 m | 6,466 m | [5,61 ; 7,39] |
| Arzew | 5,69 km | 0,595 m | 6,11 m | 6,170 m | [5,06 ; 7,61] |
| Djen Djen | 4,19 km | 0,945 m | **8,91 m** | **8,180 m** | [7,16 ; 8,96] |

⚠️ **La bibliographie (`Hs100 = 7,03 m`) mesure le point au LARGE (11,1 km), pas
devant le LEM.** Le profil est monotone (7,28 → 6,43 m en approchant la côte) :
c'est la décroissance physique du modèle. `6,269` et `7,03` sont toutes deux
justes — elles ne parlent pas du même point.

**Le `Tp` associé est maintenant disponible** (§5.4 du rapport), mais **déduit par
loi de puissance** (`ρ = 0,45–0,50` seulement) : `Tp` n'est pas assimilé dans
cette réanalyse. À traiter comme `[NV]` renforcé.

**Trois limites déclarées :** `Tp` non assimilé · plafond artificiel à 13,51 s
(bande WAM la plus basse) · « point côtier » = 2-6 km au large, rien au rivage.
## 25. Le filet croisé — V2-10 à V2-14

`crates/physics/tests/verification_croisee.rs`, **5 tests** qui comparent deux
chemins de calcul indépendants pour la même grandeur.

| Test | Ce qu'il compare |
| --- | --- |
| **V2-10** | `ξm-1,0` de `eurotop` **vs** `stabilite` — *c'est LE test qui aurait attrapé le facteur `g`* |
| V2-11 | `Lm-1,0` sous-entendu par `eurotop`, `stabilite` et la référence `g·T²/(2π)` |
| V2-12 | `c = gT/2π` cohérente entre `houle` et la forme analytique |
| V2-13 | `cambrure` de `spectre` **vs** `stabilite` |
| V2-14 | documente le rapport `g` du bug historique |

**Mutation-testé :** réintroduire le `g` en trop fait échouer V2-10 avec :

```text
eurotop dit 1.606161077, stabilite dit 0.163782849 — rapport 9.8066
```

Le test ne dit pas seulement « ça a cassé » : il **nomme `g`**. C'est un
diagnostic, pas une alarme.

### La règle posée

> **Toute grandeur calculée par deux modules différents doit être comparée par un
> test.** Ce n'est pas une redondance à supprimer — c'est un test croisé.

Quand deux chemins divergent, l'un des deux a tort, et le **rapport entre eux**
désigne souvent la faute. Ici : `9,8066`.

### Et la leçon qui va avec

Un test de vérification peut porter **la même erreur que le code**. C'est arrivé
deux fois aujourd'hui :
- le script Python de `ξ` du Lead répétait le `g` en trop ;
- V2-11 a d'abord écrit `L = H·(tanα/ξ)²` au lieu de `L = H·(ξ/tanα)²` (facteur 156).

**Une vérification qui répète l'erreur ne vérifie rien.** La seule indépendance
qui compte est celle qui passe par un **autre chemin de calcul**, pas par la même
formule retapée.

## 26. État au 12/11/2026 — fin de round 30

```text
tests       151 verts (physics 81 + croisés 5 + vérif 12 · domain 38 · app 15)
warnings    0
working tree  propre
commit       test(physics): verification croisee V2-10 a V2-14
```

| Vague | État |
| --- | --- |
| 0 documents · 1 houle · 2 structures · 3 domaine | ✅ closes |
| **4 interface egui** | ⏳ en cours — audit de lecture en attente |
| 5 3D wgpu | ⏳ `I_3d_wgpu_2026.md` prêt |
| 6 validation bassin | ⏳ `PLAN_TEST_BASSIN.md` prêt — bloquée B1/B2 |
| 7 sablette, barrage, dessalement | reportées |

**Écart connu :** l'audit de rattrapage `docs/audits/AUDIT_RATTRAPAGE_VAGUES_1_2_3.md`
**n'a jamais été livré**. Un audit de vérification des formules (`AUDIT_FORMULES_12_NOV.md`)
est relancé avec une méthode explicite : formule du document **vs** formule du code,
symbole par symbole, sur au moins 20 fonctions.
## 27. L'audit des formules — 6 défauts, dont 4 mensonges

`docs/audits/AUDIT_FORMULES_12_NOV.md` (subagent), **24 fonctions auditées**, chacune
avec sa formule source et sa formule code côte à côte. Pages relues en image quand
l'extraction texte perdait les radicaux.

### Les deux erreurs de calcul

| Fichier | Défaut | Effet |
| --- | --- | --- |
| `eurotop.rs` `run_up_2pct` | **`γβ` omis** des équations 5.1 **et** 5.2 | run-up **surestimé de 38,7 %** à 45° d'incidence |
| `eurotop.rs:291` | `1.0 + SIGMA_C_RU_RUNUP * 0.0 + 0.07` | le `* 0.0` annulait le sigma ; le design valait 1,07 quel que soit `σ` |

**Vérifié sur l'image de la page 107 du PDF EurOtop :**
`Ru2%/Hm0 = 1,65 · γb · γf · **γβ** · ξm-1,0`. Le commentaire du code affirmait
que « l'éq. 5.1 n'utilise pas γβ ». **Faux.**

### Les quatre mensonges (pires que les erreurs de calcul)

Un commentaire faux donne confiance à celui qui le lit.

| Fichier | Ce qui était écrit | La vérité |
| --- | --- | --- |
| `morison.rs` | « on suit DNV `(Re, KC, Δ)` » | **`Re` n'entre jamais dans `CD`** |
| `spectre.rs:198` | renvoie vers `Self::spectre_normalise` | cette méthode **n'existe pas** |
| `REFERENCE.md:147` | « Résolution : Newton » | le code **refuse** Newton (régula falsi) |
| `REFERENCE.md:217` | `0,023·√tanα/γb` | `0,023/√tanα · γb` — **facteur `cot α`** |

**Le dernier est le plus grave :** `REFERENCE.md` est le document que tout le
monde lit en premier. À `cot α = 6`, la formule documentée sous-estime `q` d'un
**facteur 6**. Une erreur qui rassure à tort.

### `Re` et Morison — la limite assumée

DNV-RP-C205 §6.7.1.1 `[V]` : *« Two-dimensional drag coefficients ... as a function
of Reynolds number are given in Figure 6-6. There is a distinct **drop** in the drag
coefficient in a certain Reynolds number range. This is referred to as the
**critical flow regime**. »*

**Figure 6-6 n'a pas été lue** (graphique). Le module n'implémente donc que
`(KC, Δ)`, et le dit maintenant en tête avec le **sens** de l'erreur : le régime
critique n'est pas modélisé, donc **la traînée est surestimée**. `ForceLineique::re`
expose le Reynolds pour que l'interface puisse alerter.

## 28. Le filet documentaire — D-01 à D-05

`crates/physics/tests/verification_documentaire.rs` : **5 tests qui relisent la
documentation et la comparent au code.**

| Test | Ce qu'il interdit |
| --- | --- |
| D-01 | que `REFERENCE.md` recommande Newton |
| D-02 | la forme fausse `0,023·√tanα/γb` dans `REFERENCE.md` |
| D-03 | que les équations 5.1/5.2 du code omettent `γβ` |
| D-04 | que `morison.rs` prétende utiliser `Re` |
| D-05 | tout lien de doc vers une méthode inexistante |

**Et une leçon de méthode :** trois de ces tests ont d'abord échoué parce qu'ils
cherchaient une **chaîne littérale** (« n'utilise pas γβ ») que mes propres
commentaires explicatifs contenaient. Ils vérifiaient la lettre, pas le sens.
Réécrits pour lire la **ligne de code** (`let forme =`) ou le **lien de doc**
(`[`Self::...`]`).

## 29. État au 12/11/2026 — fin de round 31

```text
tests    158 verts (physics 83 · croisés 5 · vérif code 12 · vérif doc 5 · domain 38 · app 15)
warnings 0
démo     DÉPASSEMENT 306,2 l/s/m NE TIENT PAS · STABILITÉ marge −0,858 m NE TIENT PAS
```

| Vague | État |
| --- | --- |
| 0 documents · 1 houle · 2 structures · 3 domaine | ✅ closes |
| **4 interface egui** | ⏳ + audit de lecture en attente |
| 5 3D wgpu · 6 validation bassin · 7 domaines reportés | préparées / bloquées |
## 30. Les cicatrices du plan — toutes soldées

Le goal portait une liste de défauts à corriger. Elle est maintenant **vide**.

| Cicatrice | Correction | Round |
| --- | --- | --- |
| `houle.rs` `_f_hi` (underscore mensonger) | → `f_hi`, avec le commentaire qui explique | 24 |
| `morison.rs` `G_TEST` (constante morte) | supprimée, import `crate::G` retiré | 25 |
| `cinematique.rs` `MODELE_ACC` jamais utilisé | supprimé | 25 |
| `houle.rs` `facteur = 2.0` réassigné sans relecture | supprimé, le commentaire le dit | 25 |
| `morison.rs` `psi_KC` casse snake_case | `#[allow(non_snake_case)]` **explicite** avec la raison : c'est la notation du document | 26 |
| **`Structure::verifier()` → `ErreurSite::ProfondeurInvalide`** | **`ErreurStructure::CoteInvalide { cote, valeur, .. }`** qui NOMME la cote | **32** |
| **`provenance.rs` panique sur source vide** | **`Provenance::new` retourne `Result`** ; les constructeurs littéraux gardent la panique, justifiée | **32** |
| `spectre::parametre_deferlement` ≡ `eurotop::xi_m_minus_1_0` | **NON supprimé — testé croisé (V2-15)** | **32** |

### Pourquoi la « redondance » n'a pas été supprimée

La revue avait dit « redondance à trancher ». Après l'affaire du facteur `g` dans
`stabilite::xi_m`, la décision est inverse : **`spectre::parametre_deferlement` et
`eurotop::xi_m_minus_1_0` restent, et sont comparés par un test (V2-15).**

Les signatures diffèrent — `spectre` prend un **angle en radians**, `eurotop` une
**tangente** — mais la physique doit être identique. V2-15 le vérifie sur 20
combinaisons à **`1e-12`**.

**Deux implémentations indépendantes d'une même formule ne sont pas une dette :
c'est un filet.** Celle qui était fausse (`stabilite::xi_m`) a été trouvée parce
qu'une autre calculait la même chose autrement.

### `ErreurStructure` — le mauvais emploi de type

Un ingénieur qui saisissait une pente à `−0,5` lisait *« profondeur -0.5 invalide »*
et cherchait un bug de bathymétrie inexistant. Le nouveau type nomme la cote :
*« cote « cotangente de pente cot α » invalide : -0.5 »*.

### `Provenance` — paniquer sur une entrée utilisateur

Une source vide vient d'un **champ de formulaire**, pas d'un bug. `Provenance::new`
retourne maintenant `Result`. Les quatre constructeurs littéraux (`livre`,
`verifiee`, `calculee`, `non_verifiee`) gardent une assertion : leur source est
écrite **dans le code**, donc vide = bug de programmation, et les tests l'attrapent.

## 31. État au 12/11/2026 — fin de round 32

```text
tests    162 verts (physics 83 · croisés 7 · vérif code 12 · vérif doc 5 · domain 40 · app 15)
warnings 0
cicatrices du plan  0 restante
```

| Vague | État |
| --- | --- |
| 0 documents · 1 houle · 2 structures · 3 domaine | ✅ closes |
| **4 interface egui** | ⏳ + audit de lecture en attente |
| 5 3D wgpu · 6 validation bassin · 7 domaines reportés | préparées / bloquées |
## 32. L'audit de la vague 4 — verdict NON, puis corrections

`docs/audits/AUDIT_VAGUE_4_UI.md` (221 lignes, 2 captures, `refonte-ui`). Il a
**piloté l'interface à la souris et au clavier**, pas seulement lu le code.

### Le défaut qui violait la règle non négociable

**On ne pouvait pas saisir un décimal.** `champ()` faisait `parse::<f64>()` à
chaque frappe ; Rust exige un point, un clavier français envoie une virgule ; le
séparateur était rejeté, la valeur redevenait `None`, **et le champ affichait
quand même le texte invalide**. Reproduit 4 fois.

Taper `2.0` donnait `20`. Taper `2,0` donnait `0`, puis `02`, puis `0`.

**L'écran affichait `Hm0 = 20 m` sous une crête `Rc = 3 m`** : calculable, sourcé
`[L]`, présentable — **et faux d'un ordre de grandeur**. La règle « aucun chiffre
fabriqué » était violée par le **formulaire**, pas par le calcul.

Corrigé par un type `Tampon` : virgule et point acceptés, frappes intermédiaires
(`"2,"`) préservées, texte illisible **signalé en ambre** au lieu d'être avalé.
**6 tests** couvrent `"2,0"`, `"2."`, `"abc"`, `""`, `"0"` — le trou de couverture
nommé par l'audit.

### `γβ` annoncé, jamais appliqué

L'interface affichait *« incidence 45° appliquée : γβ = 0,720 »* sous un chiffre
calculé avec `gamma_beta: 1.0` en dur. Le mensonge corrigé dans `eurotop.rs`
s'était **déplacé d'un cran vers l'interface**.

Et en creusant : **`surverse_moyenne` n'appliquait pas `γβ` non plus** — seule la
fonction de run-up l'avait. Le dépassement, celle qui compte, ignorait
l'obliquité.

Corrigé dans **toute la chaîne** : `EntreesTalus::incidence_rad` → `calcul.rs` →
`eurotop::gamma_beta` → équations 5.10 **et** 5.11. Vérifié par test : à 45°, `q`
chute de **83 %**, pas de 28 % — l'exponentielle amplifie l'effet.

### Les autres bloquants

| Bloquant | Correction |
| --- | --- |
| **B5** bouton sous le pli | `ScrollArea` + bouton épinglé en `Panel::bottom` |
| **B4** aucun champ de seuil | `q_admissible_l`, avec trois boutons de seuils usuels |
| **B6** commentaire WCAG inversé | explication refaite avec les luminances mesurées |
| **B7** chemin `panel.rs` contesté | **vérifié : l'audit se trompait** — `Panel` est bien défini dans `egui-0.37.0/src/containers/panel.rs:207`, `default_size` à la l.372 |

### ⚠️ Et un bug d'unités trouvé en branchant le seuil

`q` est en **m³/s/m**, le seuil saisi en **l/s/m**. La comparaison directe valait
`0,0009 <= 1,0` → verdict « TIENT » pour un dépassement **1000× supérieur au
seuil**. Le champ s'appelle maintenant `q_admissible_l` : **l'unité est dans le
nom, pas dans un commentaire**.

## 33. DÉCISION PRODUIT — un seul type est calculable

Elle bloquait la clôture de la vague 4. Trancher était ma responsabilité.

| Type | Question du domaine | Module disponible ? |
| --- | --- | --- |
| **`Protection`** | la digue tient-elle sous cet état de mer ? | ✅ **seul type calculable** |
| `Port` | quelle **agitation** dans le bassin, quelle tenue à quai ? | ❌ modèles de bassin absents |
| `Navire` | quels **mouvements 6 DOF**, quel amarrage ? | ❌ aucun module 6 DOF |
| `Sablette` · `Barrage` · `Dessalement` | — | ❌ reportés vague 7 |

**Le raisonnement faux corrigé :** un module physique disponible n'est pas la
question du type. `Navire` pointait vers `calculer_stabilite` (Van der Meer, une
formule de **talus**) avec un commentaire qui justifiait *« un duc-d'albe : tenue
des blocs »* — or un duc-d'albe est `Protection`, pas `Navire`. Le commentaire
**réécrivait le sens du variant** pour excuser le code.

Chaque type non calculable donne maintenant **sa raison propre** : `Port` et
`Navire` ne disent pas « reporté vague 7 » — ce n'est pas un report, c'est un
module qui n'existe pas.

## 34. État au 12/11/2026 — fin de round 34

```text
tests    173 verts (app 24 · domain 42 · physics 83 · croisés 7 · vérif 12+5)
warnings 0
démo     DÉPASSEMENT 306,2 l/s/m NE TIENT PAS · STABILITÉ marge −0,858 m NE TIENT PAS
```

| Vague | État |
| --- | --- |
| 0 documents · 1 houle · 2 structures · 3 domaine | ✅ closes |
| **4 interface egui** | ⏳ 6 bloquants sur 7 corrigés · **B3 et B4 tranchés** · reste la vérification écran |
| 5 3D wgpu · 6 validation bassin · 7 domaines reportés | préparées / bloquées |
## 35. ✅ VAGUE 4 CLOSE — 12/11/2026, 02:10

Rapport : `docs/audits/CLOTURE_VAGUE_4.md`. Captures : `docs/audits/_v4_verification_2.png`.

**Condition de clôture tenue :** les corrections ont été vérifiées **à l'écran**,
pas seulement par des tests verts.

### Les 7 bloquants, tous traités

| # | Défaut | Correction |
| --- | --- | --- |
| B1 | **On ne pouvait pas saisir un décimal** (clavier français) | type `Tampon`, 6 tests |
| B2 | `γβ` annoncé, jamais appliqué | `incidence_rad` traverse toute la chaîne |
| B3 | `Navire` appelait un calcul de talus | seul `Protection` calculable |
| B4 | Aucun champ de seuil | `q_admissible_l` + 3 boutons |
| B5 | Bouton sous le pli | `ScrollArea` + `Panel::bottom` |
| B6 | Commentaire WCAG inversé | luminances mesurées |
| B7 | Chemin `panel.rs` contesté | **vérifié : l'audit se trompait** |

### Deux défauts trouvés HORS audit, par la capture écran

**La fenêtre dépassait l'écran.** `inner_size([1400, 940])` sur un écran
**1366 × 768** : le bouton « Calculer » et le pied étaient hors champ.
⚠️ **N-04 « fonctionne sur le matériel du labo » n'avait jamais été vérifié** —
on regardait le code, jamais l'écran. → `with_maximized(true)`.

**Un facteur 1000 sur le verdict.** `q` en m³/s/m comparé à un seuil en l/s/m →
« TIENT » pour un dépassement 1000× le seuil. Le champ s'appelle maintenant
`q_admissible_l` : **l'unité est dans le nom**.

### Les deux réserves

- **R1** — la saisie n'a pas été retapée à la main au clavier français depuis la
  correction ; le pilotage automatique a échoué (`Microsoft.VisualBasic` absent).
- **R2** — aucune sortie fichier (bloquant nº7, reporté et documenté).

## 36. ÉTAT AU 12/11/2026 — fin de round 35

```text
tests    173 verts (app 24 · domain 42 · physics 83 · croisés 7 · vérif code 12 · vérif doc 5)
warnings 0
vagues   0 ✅ · 1 ✅ · 2 ✅ · 3 ✅ · 4 ✅ · 5 ⏳ · 6 ⏸ · 7 ⏸
VVUQ     1/6 (SQA)
```

| Vague | État |
| --- | --- |
| 0 documents · 1 houle · 2 structures · 3 domaine · **4 interface egui** | ✅ **closes** |
| **5 3D wgpu** | ⏳ **prochaine** — `I_3d_wgpu_2026.md` prêt (824 lignes) |
| 6 validation bassin | ⏸ `PLAN_TEST_BASSIN.md` prêt (75,8 ko) — **bloquée B1/B2 côté LEM** |
| 7 sablette, barrage, dessalement | ⏸ reportées |

### Ce que la vague 5 doit faire

MER + STRUCTURE sur la RIVE (digue, duc-d'albe, quai), **pas** un bassin à murs,
**pas** un navire au centre. Contraintes déjà connues :
- l'exemple officiel `custom3d_wgpu.rs` déclare `depth_stencil: None` — copier son
  squelette pour une scène donne un rendu dans l'ordre des draw calls ;
- la profondeur n'est pas activable par pipeline de callback ; il faut une passe
  séparée dans une texture ;
- `request_repaint_after(1s)` **est fatal pour une mer** : à 12,5 m/s de célérité,
  les crêtes sautent de 12,5 m par image → repaint conditionnel à 16 ms ;
- le CAD actuel **n'a pas de ducs-d'albe** (exclus par `cad/quay.py`) ;
- `quay_boudins.glb` (18 454 triangles) a la même silhouette que `poste_a_quai.glb`
  (121 750 triangles) — charger le premier ;
- Gerstner se paramètre par (longueur d'onde, amplitude, direction) : ces valeurs
  doivent sortir de `lem_physics`, sinon c'est de la décoration.
## 37. VAGUE 5 EN COURS — la mer, calculée par `lem_physics`

**Décision technique (crates.io vérifié le 12/11/2026) :**

| Crate | Version | Publié | DL | Rôle |
| --- | --- | --- | --- | --- |
| `wgpu` | 30.0.1 | 2026-08-22 | 49,6 M | déjà tiré par `eframe 0.37` — **zéro nouvelle dépendance graphique** |
| `egui-wgpu` | 0.37.0 | 2026-10-15 | 17,7 M | l'intégration existe déjà |
| `glam` | 0.34.3 | 2026-11-08 | 186,1 M | matrices et vecteurs |
| `bytemuck` | 1.25.2 | 2026-07-19 | 470,4 M | structs → octets |

**`kiss3d` est écarté** (0,6 M DL) : il impose sa fenêtre et sa boucle, incompatible
avec `eframe`.

### `crates/app/src/mer.rs` — la géométrie, pas la décoration

> Une mer dont les paramètres ne sortent pas de `lem_physics` est une décoration
> déguisée en simulation.

| Élément | Source |
| --- | --- |
| `k` de chaque composante | `houle::resoudre_k` (régula falsi) |
| `c` de chaque composante | `houle::celerite_phase` |
| amplitudes | discrétisation du spectre JONSWAP : `a_i = √(2·S(f_i)·Δf)` |
| `Hm0` reconstruit | `4·√(Σ aᵢ²/2)` — **testé à ±10 % du spectre** |

**Somme d'ondes d'Airy, pas Gerstner** : Gerstner replie la surface quand
`Σ sᵢ > 1`. Une somme d'ondes est plus pauvre visuellement mais **chaque terme
est vérifiable**. Le rendu doit être défendable avant d'être joli.

`cambrure_cumulee()` expose `Σ kᵢ·aᵢ` : au-delà de 1, la surface se replie, et
l'aperçu le dit à l'écran.

### `crates/app/src/apercu.rs` — le branchement

Coupe 2D de la surface `η(x, 0, t)` tracée dans `egui`, **sans GPU**. Elle existe
pour que `Mer` ne soit pas du code mort — exactement le défaut trouvé en vague 4
avec `rendu::afficher`.

**L'exagération verticale est affichée à l'écran** : une houle de 2 m sur 200 m
est invisible à l'échelle 1:1 ; trahir l'échelle sans le dire serait un mensonge.

### ⚠️ Le bug B1 N'ÉTAIT PAS CORRIGÉ — trouvé à l'écran, pas par les tests

Les 6 tests de `Tampon` passaient. **L'écran échouait encore** :

- taper `8,0` affichait **`80`** ;
- taper `2,0` ne donnait **rien**.

**Cause :** `champ()` faisait `let mut tampon = Tampon::depuis(*valeur);` **à chaque
image**. La frappe `"2,"` rend `None` → la valeur ne change pas → l'image suivante
**reconstruit le tampon depuis l'ancienne valeur** → `"2,"` est effacé.

**Correction :** le tampon est rangé dans la mémoire d'egui (`ui.data_mut`),
indexé par `egui::Id::unique(("champ", libelle))`.

⚠️ `egui::Id::new` est **déprécié** en 0.37 → `Id::unique` (vérifié
`egui-0.37.0/src/id.rs:91`).

**Le test qui manquait :** `la_frappe_complete_survit_aux_images` simule la boucle
d'egui image par image (`"2"` → `"2,"` → `"2,0"`). Il aurait échoué avant.

### `profondeur_m` — un champ pour l'aperçu, pas pour EurOtop

EurOtop ne dépend que de `Hm0` et `Tm-1,0`. La profondeur sert **uniquement** à
résoudre la dispersion, donc à la forme des crêtes. `None` = inconnue, jamais `0`.

## 38. ÉTAT AU 12/11/2026 — fin de round 36

```text
tests    185 verts (app 36 · domain 42 · physics 83 · croisés 7 · vérif code 12 · vérif doc 5)
warnings 0
vagues   0 ✅ · 1 ✅ · 2 ✅ · 3 ✅ · 4 ✅ · 5 ⏳ · 6 ⏸ · 7 ⏸
```

### Reste pour la vague 5

La **scène 3D** elle-même (`wgpu` : maille de mer + structure sur la rive).
Contraintes déjà documentées : profondeur non activable par pipeline de callback
→ passe séparée ; `request_repaint_after(1s)` fatal pour une mer animée →
repaint conditionnel à 16 ms ; CAD sans ducs-d'albe.
## 39. Le faux défaut du round 37 — un banc d'essai a tranché

Après le round 36, l'application **semblait** ne plus accepter la frappe : `Hm0`
restait vide, `8,0` donnait `80`.

Deux corrections ont été tentées à l'aveugle (`id_salt` sur le `TextEdit`, double
clic). **Aucune n'était le problème.**

### Le banc d'essai qui tranche

`crates/app/examples/banc_saisie.rs` — un `TextEdit` nu sous `CentralPanel` :
`"2,0"` → `Some(2.0)`. **egui fonctionne.**

`crates/app/examples/banc_structure.rs` — la **structure réelle** :
`Panel::left` + `Panel::bottom` imbriqué + `ScrollArea` + `ui.horizontal` :

```text
Hm0 (m)          : texte="2,0"  valeur=Some(2.0)   ✅
Tm-1,0 (s)       : texte="8,0"  valeur=Some(8.0)   ✅
profondeur d (m) : texte="20"   valeur=Some(20.0)  ✅
```

**La saisie fonctionne sous la structure réelle.** Ni egui, ni `Tampon`, ni
`ScrollArea` n'étaient en cause.

### La vraie cause : le harnais de test

Les clics automatiques visaient `x = 195`. Or le champ commence à `x ≈ 168` et
finit à `x ≈ 215`, **et sa position dépend de la longueur du libellé** : sur
`Hm0 (m)` — le libellé court — le champ est décalé à gauche. Le clic tombait
sur le libellé.

`id_salt` a été **retiré** : il n'avait rien corrigé et avait introduit une
régression (plus rien ne s'affichait).

### La leçon, cinquième occurrence

> **Accuser le code quand c'est le test qui est faux.**

C'est arrivé cinq fois dans ce projet : le signe de `∂u/∂t`, `∫u dz = 0`,
`|∂w/∂t|` au fond, la formule `ξ` du script Python, et maintenant le clic
automatique.

**Protocole retenu :** avant de toucher au code sur la foi d'un test de pilotage,
**réduire au banc minimal** (`examples/`). Un banc qui reproduit le défaut en
cinq minutes vaut mieux qu'une heure de corrections à l'aveugle.

## 40. ÉTAT AU 12/11/2026 — fin de round 37

```text
tests    185 verts · 0 warning
bancs    examples/banc_saisie.rs · examples/banc_structure.rs (conservés)
vagues   0-4 ✅ · 5 ⏳ (couche mer + aperçu faits, scène wgpu à faire) · 6 ⏸ · 7 ⏸
```
## 41. VAGUE 5 — la scène côtière, sans GPU pour l'instant

**Décision technique vérifiée sur crates.io (12/11/2026) :** `egui-wgpu 0.37`,
`wgpu 30.0.1`, `glam 0.34.3`, `bytemuck 1.25.2`. **`wgpu` était déjà tiré par
`eframe`** : zéro nouvelle dépendance graphique. Compile en 1 min 15 s.
`kiss3d` écarté (0,6 M DL, impose sa fenêtre).

### `crates/app/src/scene.rs` — toute la mathématique, testable

| Élément | Contenu | Tests |
| --- | --- | --- |
| `grille_mer` | grille `(n+1)²` sommets, `2n²` triangles, normale par différences finies | taille, normale verticale, normale inclinée, bbox, centrage |
| `boite` | 24 sommets (4 × 6 faces), 12 triangles, normale par face | taille, bbox |
| `SceneCotiere` | mer + sol rive + digue + quai + duc-d'albe | composition |
| `Camera` | œil, vue, projection, orbite, zoom | cible centrée, distance, orbite conserve `d`, bornes |

**Aucun appel `wgpu` dans ce module** : c'est ce qui rend la 3D testable. Un rendu
GPU ne se vérifie qu'à l'œil ; une matrice de projection se vérifie par un test.

### ⚠️ Le piège des trois conventions de projection — vérifié dans glam 0.34.3

`glam-0.34.3/src/camera/rh/proj.rs` expose trois sous-modules :

| Module | Plage `z` NDC | Axe `y` |
| --- | --- | --- |
| `opengl` | `[-1 ; 1]` | Y-up |
| **`directx`** | **`[0 ; 1]`** | **Y-up** |
| `vulkan` | `[0 ; 1]` | **Y-down** |

**`wgpu` suit `directx`**, pas `vulkan`. Prendre `vulkan` parce que « `wgpu` utilise
Vulkan » **retourne l'image verticalement** — ciel en bas, eau en haut.

⚠️ Et `glam 0.34` a **restructuré son API caméra** : `Mat4::look_at_rh` n'existe
plus → `glam::camera::rh::view::look_at_mat4`.

### La composition — le défaut historique corrigé

| Élément | Position | ]
| --- | --- |
| mer | grille centrée `(0,0)`, 400 m | au large |
| sol rive | `y ∈ [60 ; 200]` | la **rive** |
| digue | `y = 72`, sur le sol | **sur la rive** |
| quai | `y = 95`, derrière | **sur la rive** |
| duc-d'albe | `(25, 40)`, dans l'eau | devant, planté |

L'ancienne scène (`VesselMotionViewport`, 843 lignes, jetée) plaçait le **quai au
milieu du bassin**. Un quai est un ouvrage d'accostage **sur la rive**.

### ⚠️ Ce qui n'est PAS fait, et il faut le dire

**Le rendu `wgpu` n'existe pas.** Le panneau « SCÈNE CÔTIÈRE — vue de dessus » est
un **plan sans perspective** qui prouve la composition, pas la 3D.

`Camera` est écrite, testée, et **non branchée** (`#[allow(dead_code)]` daté et
motivé). Le `CallbackTrait` de `egui-wgpu` est identifié
(`prepare` hors pass, `paint` dans le pass egui partagé) mais pas implémenté.

**Le blocage technique est connu :** `paint` reçoit le `RenderPass` partagé avec
egui, donc **pas de `depth_stencil_attachment` propre**. Il faut une passe séparée
dans une texture avec sa propre profondeur, puis la présenter.

## 42. ⚠️ Leçon de méthode — quatre rounds de pilotage automatique pour rien

Pendant quatre rounds, j'ai tenté de piloter l'interface par `SendKeys` +
`mouse_event` pour vérifier la saisie. **`SetForegroundWindow` échoue
silencieusement** quand Windows refuse de donner le focus : les frappes partent
vers une autre fenêtre, la capture est **identique** (même SHA256), et on croit
que le code est cassé.

**La bonne méthode, trouvée au round 37 :** un banc d'essai
(`crates/app/examples/banc_structure.rs`) qui reproduit la structure réelle.
Il a tranché en cinq minutes — `"2,0"` → `Some(2.0)`.

**Règle :** ne jamais conclure d'un pilotage GUI automatique. Soit un banc
d'essai isolé, soit un test unitaire, soit **l'utilisateur** devant l'écran.

## 43. ÉTAT AU 12/11/2026 — fin de round 38

```text
tests    200 verts (app 51 · domain 42 · physics 83 · croisés 7 · vérif code 12 · vérif doc 5)
warnings 0
vagues   0-4 ✅ · 5 ⏳ (mathématique faite, rendu wgpu à faire) · 6 ⏸ · 7 ⏸
dette    Camera non branchée (allow dead_code daté)
```
## 44. DÉCISION — le rendu wgpu est DÉSACTIVÉ, la 3D passe en plan CPU

**Date :** 12/11/2026, round 41. **Décision du Lead** (autorisé par LO).

### Ce qui a été prouvé

| Étape | État | Preuve |
| --- | --- | --- |
| `RenderState` disponible | OK | diagnostic stderr |
| `texture_scene = Some(User(0))` | OK | diagnostic stderr |
| `CallbackTrait::prepare()` | OK | **311 appels** |
| taille de cible | OK | `936 × 526` |
| **texture composée par egui** | **NON** | capture : cadre **noir**, pas même le `Clear` bleu |

### Le banc d'essai qui a tranché

`crates/app/examples/triangle.rs` — **180 lignes, aucun code du projet** :
un pipeline, un triangle rouge, fond bleu franc, `register_native_texture`.

**Résultat : écran noir.** Ni bleu, ni rouge.

Donc le défaut n'est **ni** dans `SceneCotiere`, **ni** dans `Mer`, **ni** dans la caméra, **ni** dans le shader, **ni** dans le pipeline, **ni** dans le format de texture. Il est dans la **composition `egui_wgpu` / `eframe`** sur cette machine (`dx12`, cible `Bgra8Unorm`).

### ⚠️ Et un test qui VALIDAIT un bug

`le_format_couleur_est_srgb` assertait `Rgba8UnormSrgb` — alors que
`egui-wgpu-0.37.0/src/renderer.rs:856` dit :

> *The texture must have the format `wgpu::TextureFormat::Rgba8Unorm`.*

**Le test contredisait la documentation.** Cinquième fois qu'un test du projet défend une croyance contre le comportement réel.

### La décision

**Désactiver le chemin GPU** (`initialiser_gpu` → `None`), et l'écrire.

Trois raisons :

1. **La 3D n'entre dans aucun calcul.** L'objectif est *« prédire si une structure côtière tient, et prouver qu'on ne fabrique pas le chiffre »*. Une image ne valide rien.
2. **Le plan CPU fonctionne** : `apercu::vue_de_dessus` montre la composition réelle — mer au large, rive, digue posée dessus, quai derrière, duc-d'albe devant. C'est ce qui corrige le défaut historique (quai au milieu du bassin).
3. **Le vrai risque est le niveau VVUQ 2** (vérification de code), marqué « partiel ». L'effort doit aller là.

### Ce qui reste dans le dépôt

- `scene.rs` — 15 tests : grille, normales par différences finies, bbox, caméra, projection `z ∈ [0,1]`.
- `shaders.rs` — 8 tests, dont `uniforms_est_declare_une_seule_fois` (le bug qui plantait l'app).
- `gpu.rs`, `callback.rs` — pipeline complet, compile.
- `examples/triangle.rs` — **le banc à relancer en premier**.

`initialiser_gpu` retourner `Some(id)` suffit à réactiver. `vues::resultat` gère déjà les deux chemins.

### ⚠️ Les pièges wgpu 30 / glam 0.34 rencontrés (11 signatures)

| Écrit | Réalité |
| --- | --- |
| `ShaderSource::Wgsl(String)` | `Cow<str>` |
| `bind_group_layouts: &[&BGL]` | `&[Option<&BGL>]` |
| `push_constant_ranges` | `immediate_size: u32` |
| `multiview` | `multiview_mask` |
| `depth_write_enabled: bool` | `Option<bool>` |
| `depth_compare: CompareFunction` | `Option<CompareFunction>` |
| `buffers: &[VertexBufferLayout]` | `&[Option<VertexBufferLayout>]` |
| `egui_wgpu::PaintCallbackInfo` | `epaint::PaintCallbackInfo` |
| `glam::Mat4::look_at_rh` | supprimé → `camera::rh::view::look_at_mat4` |
| `glam` `vulkan::perspective` | **`directx`** (vulkan = Y-down) |
| deux modules WGSL concaténés | **1 module** : `redefinition of Uniforms` |

## 45. ÉTAT AU 12/11/2026 — fin de round 41

```text
tests    213 verts (app 64 · domain 42 · physics 83 · croisés 7 · vérif 12+5)
warnings 0
vagues   0-4 ✅ · 5 ⏳ (passée en plan CPU par décision) · 6 ⏸ · 7 ⏸
```

### Prochain round — la vraie priorité

**Niveau VVUQ 2** (vérification de code, « partiel »). Les cicatrices du goal
encore ouvertes :

- `houle.rs` — `facteur = 2.0` réassigné sans relecture
- `morison.rs` — `psi_KC` casse snake_case (`#[allow]` documenté)
- `structure.rs` — `verifier()` rendait `ErreurSite::ProfondeurInvalide` pour une cotangente → **déjà corrigé** en `ErreurStructure`
- `spectre::parametre_deferlement` ≡ `eurotop::xi_m_minus_1_0` — redondance à trancher
- `provenance.rs` — `new()` ne panique plus, `livre/verifiee/...` infaillibles via `litterale()`
## 46. AUDIT VVUQ 2 — 18 constats, verdict « NON complet », et ce qui se vérifie

Rapport : `docs/audits/AUDIT_VVUQ2_LECTURE.md`. **Mandat : lire le code, pas lancer les tests.**
20 fichiers lus intégralement. 213 tests verts malgré 3 bloquants — le symptôme annoncé.

### Les constats, après vérification

| # | Constat de l'audit | L'audit a-t-il raison ? |
| --- | --- | --- |
| **C-01** | `γβ = 0,720` pour toute incidence ≠ 0 | ❌ **FAUX**. Mesuré : 1°→0,9938 · 10°→0,938 · 20°→0,876 · 30°→0,814 · 45°→0,720. Le code est juste. |
| **C-01bis** | Le test ne vérifie que 45° | ✅ **VRAI, et grave.** 45° est l'unique valeur où un bug de conversion serait invisible. → test sur 5 angles avec les chiffres exacts. |
| **C-02** | `mer_depuis_entrees(hm0, tp)` reçoit `Tm-1,0` → 10,7 % d'erreur | ✅ **VRAI.** Corrigé par dichotomie sur `fp`. |
| **C-05** | La borne basse de la plage **est** la valeur | ✅ **VRAI.** `q_min.min(q)` avec `q_min == q` quand `surete == Moyenne`. |
| C-06 | `verifier_domaine_gammaf` jamais appelé | à traiter |
| C-08 | `TOLERANCE_KD` devient absolue au-delà de `T=2,8 s` | à traiter |
| C-10 | 4 tests tautologiques | à traiter |

### C-02 — corrigé, et la première correction était fausse

Le code recevait `Tm-1,0` dans un paramètre nommé `tp` et faisait `fp = 1/Tp`.

**Ma première correction** — une règle de trois `fp /= écart` — **divergeait** : `Tm-1,0`
visée 4 s → obtenue `1,97e-11`. En JONSWAP, `Tm-1,0` n'est pas inversement
proportionnelle à `fp` : le spectre est normalisé, la période dépend aussi de `γ`.

**La seconde converge** : dichotomie sur une fonction monotone décroissante,
60 itérations, testée sur **trois `γ`** (2,0 · 3,3 · 5,0) et quatre périodes.

### C-05 — la correction n'était pas arithmétique, elle était SÉMANTIQUE

`906,455 l/s/m [906.46 ; 1128.65]` : la valeur est sur un bord. Ce n'est pas
faux — la valeur **est** une évaluation d'EurOtop. Le défaut est qu'afficher le
bord où se trouve la valeur **n'informe pas**.

Et `incoherence_interne()`, affiché en rouge par `rendu.rs`, **ne pouvait jamais
être vrai** : un garde-fou mort à l'écran.

**Ce qui informe** : l'**autre** borne. L'écran affiche maintenant
`plage [906.46 ; 1128.65] à 68 % · l'autre bord vaut 1128.65 (cas de design)`.

⚠️ Et la conversion d'unité est décidée par `resultat.unite()`, **pas supposée** :
`afficher` sert aussi à la stabilité (en mètres). Une première version faisait
`* 1000.0` en dur — exactement le bug d'unité corrigé ailleurs.

### Et une cicatrice identique à celle du goal, trouvée au passage

`apercu.rs:276` — `let Ok(mut spectre) = ...` alors que `spectre` est réassigné
sans être lu. **Même forme que l'ancien `facteur = 2.0` de `houle.rs`.**

## 47. ÉTAT AU 12/11/2026 — fin de round 44

```text
tests    216 verts (app 67 · domain 42 · physics 83 · croisés 7 · vérif 12+5)
warnings 0
VVUQ 2   BLOQUANTS traités : C-01 (faux) · C-01bis (corrigé) · C-02 (corrigé) · C-05 (corrigé)
         RESTENT : C-03 (REFERENCE.md chiffres périmés) · C-04 · C-06 · C-07 · C-08 · C-10
```
## 48. C-03 — LE DOCUMENT MENTAIT, ET SES CHIFFRES ÉTAIENT MES PROPRES ERREURS

Constat le plus grave de l'audit VVUQ 2. `docs/REFERENCE.md` publiait comme
**« valeurs vérifiées ``[C]`` »** :

```text
Van der Meer Hs=3, Tm=8, N=3000, Sd=2, P=0,4, cotα=2
→ ξm = 0,294204 · ξcr = 3,768149 → déferlante · Ns = 4,999560 · Hs adm. = 8,249275 m
```

**Recalculé par le code lui-même** (`cargo run -p lem-physics --example recalcul_reference`) :

| Grandeur | Publié | Réel | Erreur |
| --- | --- | --- | --- |
| `ξm` | 0,294204 | **2,885159** | **facteur 9,807** |
| `Ns` | 4,999560 | **1,596509** | facteur 3,13 |
| `Hs` admissible | 8,249275 m | **2,634240 m** | **facteur 3,13** |

**La signature du bug est exacte** : `2,885159 / 9,807 = 0,294194` — l'ancien `ξm`
valait le nouveau **divisé par `g`**. C'est le facteur retrouvé au round 25.

**Conséquence concrète :** le document annonçait une `Hs` admissible **3,13×
trop optimiste**. Un ingénieur lisant « 8,25 m » pour une digue qui tient jusqu'à
**2,63 m** concluait **l'inverse de la vérité**. Dans ce projet, c'est le pire
défaut possible.

### Pourquoi aucun test ne l'avait vu

**Aucun test n'exécutait les cas publiés.** Les 213 tests vérifiaient le code
contre lui-même ; rien ne comparait le **document** au **code**.

### Et la section se contredisait

```text
l.339 : ### Module 5 — Stabilité — ✅ IMPLÉMENTÉ
l.394 : « C'est le module le plus vendeur »
l.396 : « Il est bloqué faute de source. »
l.397 : « n'ont pas pu être lus »
```

Trois affirmations incompatibles dans la même section. Vestige de la version
d'avant lecture des sources. Corrigé.

### Ce qui empêche la rechute

Deux tests documentaires, **D-06** et **D-07** (`verification_documentaire.rs`) :

- **D-06** exécute les trois cas publiés et compare **par `doc.contains()`** aux
  chiffres que le code produit. Il vérifie aussi que `ξm/g` retrouve l'ancienne
  valeur fausse — la signature du bug, gardée comme **piège**.
- **D-07** refuse les trois phrases « bloqué faute de source » et exige que le
  module soit déclaré IMPLÉMENTÉ.

⚠️ **Friction rencontrée** : mes propres notes explicatives contenaient les
chaînes fautives, ce qui faisait échouer les tests. C'est le test qui a raison :
un document qui **publie** une valeur périmée est fautif, même en la dénonçant.
Les valeurs fautives sont désormais archivées dans
`docs/audits/AUDIT_VVUQ2_LECTURE.md`, pas dans `REFERENCE.md`.

## 49. ÉTAT AU 12/11/2026 — fin de round 45

```text
tests    218 verts (app 67 · domain 42 · physics 83 · croisés 7 · vérif code 12 · vérif doc 7)
warnings 0
VVUQ 2   C-01 faux · C-01bis ✅ · C-02 ✅ · C-03 ✅ · C-05 ✅
         RESTENT : C-04 · C-06 · C-07 · C-08 · C-10
```

### Outil ajouté

`crates/physics/examples/recalcul_reference.rs` — recalcule tous les cas publiés.
Lancer : `cargo run -p lem-physics --example recalcul_reference`.
## 50. C-06 — LE GARDE-FOU DÉCORATIF, ET MA PREMIÈRE CORRECTION QUI CASSAIT L'OUTIL

`verifier_domaine_gammaf` existait, était testé unitairement, et **n'était jamais
appelé** par `run_up_2pct` ni `surverse_moyenne` (constat C-06).

Et le commentaire de `Revetement::gamma_f()` (`eurotop.rs:171`) affirmait :
*« Un [`ErreurDomaine`] est émis hors de cette plage. »* — **faux** : la fonction
retourne un `f64` nu, infaillible.

### ❌ Ma première correction était fausse

J'ai branché `verifier_domaine_gammaf(xi)?` en **refus**. Mesure :

```text
120 cas sur 150 du domaine d'usage refusés — 80 %
Hm0=0,5 · Tm-1,0=4 · cotα=3   → ξ = 2,356   → REFUS
Hm0=0,5 · Tm-1,0=4 · cotα=6   → ξ = 1,178   → REFUS
```

**J'ai cassé l'outil.** Le banc `examples/impact_gammaf.rs` l'a vu en une
exécution.

### La distinction que le refus confondait

`[2,8 ; 4,5]` n'est **pas** une plage d'interdiction de calcul : c'est le
**domaine d'essai de la table 5.2**, où les `γf` ont été mesurés. Hors de là,
EurOtop §6.4 dit quoi faire — appliquer `γf,modifié` (éq. 6.7) — **pas** de refuser.

Refuser confondrait **« coefficient moins sûr »** et **« formule invalide »**.

### La correction retenue

`gamma_f_avec_domaine(talus, xi)` :

1. revêtement **lisse** → `γf = 1`, pas de correction (la table 5.2 ne s'applique pas) ;
2. revêtement **enroché** → `γf,modifié` (éq. 6.7), actif dès `ξ > 5` ;
3. hors de `[2,8 ; 4,5]` → **signalé** par `domaine_gammaf_elargi(talus)`, jamais bloquant.

Le garde-fou n'est plus décoratif : il **corrige** et **informe**. La démo
`cas_digue` est intacte (`906,455 l/s/m NE TIENT PAS`).

## 51. ÉTAT AU 12/11/2026 — fin de round 46

```text
tests    218 verts · 0 warning
VVUQ 2   C-01 faux · C-01bis ✅ · C-02 ✅ · C-03 ✅ · C-05 ✅ · C-06 ✅
         RESTENT : C-04 · C-07 · C-08 · C-10
bancs    examples/impact_gammaf.rs · examples/domaine_gammaf.rs · examples/recalcul_reference.rs
```
## 52. C-04 — LES CHIFFRES NUS SUPPRIMÉS

`ReponseCalcul` portait :

```rust
pub q_calcule: Option<f64>,
pub effort_calcule: Option<f64>,
```

Deux `f64` **nus** : aucune unité, aucune plage, aucune provenance. Ils
dupliquaient l'information de `resultat` en la **vidant** de ce qui la rend
défendable. Un appelant pouvait les lire et afficher un nombre qui n'avait
traversé aucun contrôle de `Resultat::new` (refus de `[NV]`, cohérence
valeur/plage).

**C'était un contournement direct de la règle du projet.**

Vérifié : **aucun code hors tests ne les lisait**. Supprimés. `resultat` est
désormais le **seul** porteur de chiffre.

## 53. C-08 — LE DÉFAUT ÉTAIT RÉEL, MAIS MES DEUX OUTILS DE MESURE ÉTAIENT FAUX

Le critère de convergence de `resoudre_k` :

```text
if |f_k| <= TOLERANCE_KD * cible.get_max(1.0) || (hi-lo) <= TOLERANCE_KD * k.max(1.0)
```

Deux défauts réels : le `get_max(1.0)` rend le seuil **absolu** dès que
`T > 2,8 s` (`cible = ω²`), et le nom `TOLERANCE_KD` ment — le résidu est en `ω²`.

### Deux corrections tentées, deux corrections REJETÉES sur mesure

| Tentative | Résultat mesuré |
| --- | --- |
| `résidu/ω² ≤ TOL \|\| (hi−lo)/k ≤ TOL` | **28 cas dégradés sur 28**, `residu/k` de `1e-14` à `3,5e-4` |
| `résidu/ω² ≤ TOL && (hi−lo)/k ≤ TOL` | 4 tests de cinématique échouent — la régula falsi ne descend pas à `1e-14` sur l'intervalle |

### ⚠️ Et les deux mesures étaient fausses

`resoudre_k` résout la forme **normalisée par `g`** : `k·tanh(kd) = ω²/g`, et
rend `k` dans cette échelle.

- Mon premier outil écrivait `G·k·tanh(kd) − ω²` : **`g` appliqué deux fois**.
- Mon second aussi, sous une autre forme.

**C'est la même erreur que le script Python du round 25** — *un outil de
vérification qui répète l'erreur ne vérifie rien*.

### Le contrôle indépendant qui tranche

`examples/controle_dispersion.rs` ne réutilise **aucune constante** de `houle.rs` :

```text
T=0,5  d=1   k=16,1027  L=0,3902 m  résidu = 1,7e-13
T=8    d=20  k=0,07078  L=88,77 m   résidu = 2,8e-15
T=12   d=20  k=0,04125  L=152,3 m   résidu = -2,9e-14
```

**`resoudre_k` est exact à `1e-13`.** Et les longueurs sont physiquement justes :
`T = 12 s` à `d = 20 m` donne `L = 152 m`, entre eau profonde (225 m) et eau peu
profonde — cohérent avec `kd = 0,825`.

### Ce qui est fait

Le critère est **conservé** (il fonctionne), les constantes sont **renommées**
par leur vraie grandeur (`TOLERANCE_RESIDU`, `TOLERANCE_INTERVALLE_K`), et le
`get_max(1.0)` est **documenté** avec la raison des deux rejets. Le trait
`MaxF64` (14 lignes réinventant `f64::max`) est **supprimé**.

## 54. ÉTAT AU 12/11/2026 — fin de round 47

```text
tests    218 verts · 0 warning
VVUQ 2   C-01 faux · C-01bis ✅ · C-02 ✅ · C-03 ✅ · C-04 ✅ · C-05 ✅ · C-06 ✅
         C-08 : défaut documenté, correction mesurée et REJETÉE (le code était juste)
         RESTE : C-07 · C-10
bancs    5 outils dans crates/physics/examples/
```
## 55. ✅ VVUQ 2 CLOS — 12/11/2026, 03:25

Rapport : **`docs/audits/CLOTURE_VVUQ2.md`**. Base : `AUDIT_VVUQ2_LECTURE.md` (18 constats).

**Verdict : « PARTIEL » → « COMPLET avec réserves ».**

### C-07 et C-10, les deux derniers

**C-07** — `vitesse_forme_cem` (la « référence indépendante ») ne vérifiait pas `z`,
alors que `champ` le fait. Une référence plus permissive que le code testé ne
prouve rien. → rend `(NaN, NaN)` hors domaine ; test `hors_domaine_les_deux_refusent`
vérifie que les deux refusent **le même** domaine.

**C-10** — 4 tests tautologiques, **reformulés en tests d'usage** :

| Avant | Après |
| --- | --- |
| `la_taille_est_bornee_a_un_pixel` testait `u32::max` de la std | `taille_bornee()` extraite, testée |
| `le_format_couleur_est_srgb` : constante contre sa définition | **contre l'exigence d'`egui_wgpu`** (`renderer.rs:856`) |
| `assert_eq!(TAILLE_UNIFORME, 64+16+16)` : vrai par définition | **déduit du WGSL** : compte les champs et leur type |
| `heading = 20.0` codé en dur | **`TAILLE_TITRE`**, la constante que `appliquer()` emploie |

### ⚠️ Et le test reformulé a trouvé un vrai bug

`FORMAT_COULEUR = Rgba8UnormSrgb` — alors qu'`egui_wgpu` exige **`Rgba8Unorm`**
pour `register_native_texture`. C'est **probablement la cause du cadre noir de la
vague 5** : le bind group était incompatible, et egui ne composait jamais la
texture, sans erreur visible.

**Un test tautologique reformulé en test d'usage a trouvé ce que 213 tests verts
ne voyaient pas.**

### Les réserves

- **R1 (C-08)** — `get_max(1.0)` rend le seuil absolu pour `T > 2,8 s`. Deux
  corrections **mesurées et rejetées** (28 cas sur 28 dégradés, facteur `1e10`).
  Le code est **exact à `1e-13`** ; défaut cosmétique assumé et documenté.
- **R2** — Six constats mineurs non traités. Aucun ne produit un chiffre faux.
- **R3** — `examples/controle_dispersion.rs` n'est **pas un test** : il n'est pas
  exécuté par `cargo test`. À transformer.

## 56. ÉTAT AU 12/11/2026 — fin de round 48

```text
tests    218 verts (app 66 · domain 42 · physics 84 · croisés 7 · vérif code 12 · vérif doc 7)
warnings 0
VVUQ     1 ✅ · 2 ✅ (avec réserves) · 3 ❌ · 4 ❌ · 5 ❌ · 6 ❌
vagues   0-4 ✅ · 5 ⏳ (plan CPU ; rendu wgpu désactivé) · 6 ⏸ · 7 ⏸
```

### Prochain round

**R3 d'abord** : transformer `controle_dispersion.rs` en test, pour que la
précision de `resoudre_k` soit vérifiée à chaque `cargo test`.

Puis **la 3D** : le format `Rgba8Unorm` est corrigé, la cause probable du cadre
noir est trouvée. Relancer `examples/triangle.rs` avec le bon format tranchera.
## 57. R3 FERMÉE — le contrôle indépendant devient un test

`examples/controle_dispersion.rs` n'était **pas exécuté** par `cargo test`. Un
contrôle qui ne tourne pas ne contrôle rien. → **V2-17** et **V2-18**.

### ⚠️ Et mes deux assertions étaient fausses

**V2-18** — j'avais écrit : « `L` est entre `L_profonde` et `L_peu_profonde` ».
**Faux.** Mesuré :

```text
T=12 d=20 : L=152,33   L_prof=224,75  L_peu_prof=168,06
T=12 d=3  : L= 64,18   L_prof=224,75  L_peu_prof= 65,09
T=4  d=1  : L= 12,00   L_prof= 24,97  L_peu_prof= 12,53
```

**`L` est toujours ≤ min(L_prof, L_peu_prof).** Les deux asymptotes sont des
**majorants**, pas un encadrement. Démonstration dans la dispersion :

- `tanh(kd) < 1` → `k > ω²/g` → `L < gT²/(2π)`
- `tanh(kd) ≤ kd` → `k²d > ω²/g` → `L < T√(gd)`

**V2-17** — seuil `1e-12` trop serré : le pire résidu mesuré est `1,07e-12` à
`T = 30 s, d = 1 m`. Relâché à `1e-9`, toujours très au-dessus du bruit numérique.

## 58. LA 3D — TROISIÈME ÉCHEC, DÉCISION DÉFINITIVE

`Rgba8Unorm` n'était **pas** la cause du cadre noir. Réactivé, recapturé :
**même hash** (`_v5_gpu5.png`).

### L'historique complet, pour ne pas le refaire

| Round | Ce qui a été testé | Résultat |
| --- | --- | --- |
| 41 | banc `triangle.rs` — **aucun code du projet** | écran noir → ni la scène, ni le shader, ni le pipeline |
| 48 | format `Rgba8UnormSrgb` vs `Rgba8Unorm` | vraie contrainte violée, **pas la cause** |
| 49 | corrigé en `Rgba8Unorm`, réactivé | **toujours noir** |

### La décision

**Le rendu `wgpu` est désactivé définitivement pour la vague 5.**

La 3D n'entre dans **aucun calcul**. L'objectif est de prédire la tenue d'un
ouvrage et de prouver le chiffre ; une image ne valide rien. Le plan CPU
(`apercu::vue_de_dessus`) montre la composition réelle et corrige le défaut
historique.

`initialiser_gpu_conserve` reste complète et compile. La reprise commence par
`examples/triangle.rs` — **si le triangle reste noir, c'est `egui_wgpu`/`eframe`
sur cette machine, pas notre code.**

## 59. ÉTAT AU 12/11/2026 — fin de round 49

```text
tests    220 verts (app 66 · domain 42 · physics 84 · croisés 7 · vérif code 14 · vérif doc 7)
warnings 0
VVUQ     1 ✅ · 2 ✅ (réserves) · 3 ❌ · 4 ❌ · 5 ❌ · 6 ❌
vagues   0-4 ✅ · 5 ⏳ (plan CPU, wgpu désactivé) · 6 ⏸ · 7 ⏸
```
## 60. LE DÉFAUT LE PLUS FONDAMENTAL TROUVÉ — LA DONNÉE N'ENTRAIT PAS DANS LE CODE

**Mesuré le 12/11/2026, round 50.**

```text
1 463 348 enregistrements horaires · 41,73 ans · 4 sites
0 lecture de ce fichier par le code de calcul
```

Le projet possède `data/houle/extremes_results.json` : périodes de retour, IC95,
bootstrap, distribution directionnelle, `dist_km` par site. **Aucun de ces
chiffres n'entrait dans `crates/`.**

Un ingénieur devait **ouvrir le JSON lui-même**, relever `Hs100 = 6,269 m`, et le
**taper à la main** dans `Hm0`. La provenance du résultat disait
*« EurOtop 2018 p.115 »* — **jamais** *« bouismail, POT 41,73 ans, 542 pics,
IC95 [5,50 ; 6,91] »*.

C'est exactement ce que la règle `[V]`/`[L]`/`[C]`/`[NV]` existe pour empêcher :
**un chiffre dont on ne peut pas remonter à la mesure.**

### Ce qui a été construit

`crates/domain/src/donnees.rs` — le **pont**, sans aucune dépendance :

- parseur JSON **minimal et strict** (le projet n'a pas `serde_json`, et lire
  **un** fichier écrit par nos soins ne justifie pas une dépendance de plus) ;
- `Extremes::charger()` → 4 sites, `Hm0`/`Tm-1,0` par période de retour, IC95,
  distance côte ;
- **`SiteExtremes::provenance(retour)`** — le texte qui accompagne le chiffre :

```text
Bou-Ismail (LEM Hydra), POT 41.73 ans (542 pics > 2.17 m), retour 100 ans,
IC95 [5.50 ; 6.91] m
```

### Le pont est BRANCHÉ dans l'interface

```text
Houle au pied
depuis la mesure :  [Port d'Alger]  [Arzew]
                    [Bou-Ismail (LEM Hydra)]  [Djen Djen]
```

Un clic remplit `Hm0` et `Tm-1,0` depuis la mesure, et affiche la provenance en
bleu sous le champ. **Vérifié à l'écran** (`docs/audits/_v6_donnees.png`) :
`données de houle chargées : 4 sites`.

### ⚠️ Et une information que le schéma portait et que personne n'utilisait

`point.dist_km = 5,065` pour Bou-Ismail. **C'est ce qui explique l'écart de 11 %**
entre la période de retour « offshore » (`Hs100 = 7,03 m`, citée dans le goal) et
sa valeur « côtière » (`6,269 m`). Sans ce champ, l'écart était inexplicable.
Il est maintenant lu et exposé.

### Les tests (9)

| Test | Ce qu'il garantit |
| --- | --- |
| `les_donnees_reelles_se_chargent` | 4 sites, fichier lisible |
| `les_periodes_de_retour_croissent` | `Hs(T)` monotone |
| `l_ic95_encadre_la_valeur` | l'IC contient la valeur qu'il encadre |
| `la_provenance_est_complete` | le texte cite site, années, pics, IC |
| `hs100_bouismail_est_celle_de_la_demo` | cohérence avec `cas_digue` et ETAT.md |
| `un_champ_manquant_est_refuse` | **jamais de valeur par défaut** |
| + 3 sur le parseur JSON | types simples, structures, JSON mal formé |

## 61. ÉTAT AU 12/11/2026 — fin de round 50

```text
tests    229 verts (app 66 · domain 51 · physics 84 · croisés 7 · vérif code 12 · vérif doc 7)
warnings 0
défaut   le plus fondamental du projet : la donnée mesurée n'entrait pas dans le code → CORRIGÉ
```
## 62. BANC DE VALIDATION CLASH — LA PREMIÈRE CONFRONTATION AU RÉEL

Rapport : **`docs/audits/BANC_CLASH.md`**. Outil : `cargo run -p lem-domain --example validation_clash`.

### Le question du round

« Y a-t-il des données d'ouvrage qui dorment ? » — **OUI**, et le goal avait
tort de les déclarer inutilisables.

Le goal disait : *« CLASH est une base de DÉPASSEMENT, prédire `Sd` est
IMPOSSIBLE »* — **vrai** (pas de `Sd`, pas de `Dn50`). Mais il en concluait que
CLASH ne servait plus. **Mesure : les 8 864 lignes ont TOUTES `Hm0_toe`,
`Tmm10_toe`, `cotad`, `Rc`, `gf` ET `q`** — exactement ce qu'EurOtop 5.10 demande.

⚠️ **CLASH est au MODÈLE RÉDUIT** : `Hm0` médian 12,8 cm, `h` médian 64 cm,
`Tp` médian 1,7 s. Ce n'est pas un obstacle — EurOtop est invariant d'échelle
(Froude).

### Le résultat, et il n'est pas bon

```text
lignes utilisées : 6 057
biais      = −0,0205 décades  (×0,95)     ← EXCELLENT, aucun décalage
dispersion =  1,2324 décades  (×17,1)     ← la littérature dit 0,52
facteur 10 = 67,8 %                       ← la note J disait 90 %
```

**Le code n'est PAS biaisé.** C'est la **dispersion** qui est **2,4× plus grande
que publiée**.

Les biais par installation vont de **−2,53** (`ref 045`) à **+1,04** (`ref 705`) :
facteur 340 dans un sens, facteur 11 dans l'autre. **Signature d'une formule hors
domaine, pas d'un bug.**

### Hypothèse testée et écartée

`γf` arrondi au revêtement tabulé le plus proche. **Mesure : 7 296 lignes sur
8 854 ont un `gf` exactement tabulé.** En ne gardant que celles-là, la dispersion
passe de `1,2006` à `1,2324` — **elle ne bouge pas.** Ce n'était pas `γf`.

### ⚠️ Conséquence importante pour la plage affichée

`surverse_moyenne` affiche `[q_moyenne ; q_design]`, calculé sur l'écart-type
**des coefficients** (`σ_C_qm = 0,003`, `σ_C_qe = 0,20`). La dispersion observée
sur 6 057 essais est de **1,23 décade**.

**Un intervalle qui ne couvre que l'incertitude des coefficients donne une fausse
impression de précision.**

→ Piste du prochain round : ajouter un `BiaisConnu` qui **dit** que la plage est
partielle. **Pas** l'élargir sans source — ce serait fabriquer un chiffre.

### Ce que le banc n'est PAS

**Ce n'est pas une validation.** Le VVUQ 5 reste **OUVERT** : il manque (1) un
domaine de validité par essai, (2) la certitude que `Hm0_toe` est mesuré et non
dérivé, (3) une stratification par type d'ouvrage.

Ce banc **mesure**. C'est la première fois que ce projet est confronté à autre
chose que lui-même.

## 63. ÉTAT AU 12/11/2026 — fin de round 51

```text
tests    229 verts · 0 warning
VVUQ     1 ✅ · 2 ✅ (réserves) · 3 ❌ · 4 ❌ · 5 ⏳ PREMIÈRE MESURE · 6 ❌
outil    crates/domain/examples/validation_clash.rs
```
## 64. LE BIAIS DE PLAGE — DIRE QUE L'INTERVALLE EST PARTIEL, SANS L'ÉLARGIR

`BiaisConnu::PlageNeCouvrePasLaVariabiliteInterOuvrages` — ajouté le 12/11/2026.

### Le raisonnement

La plage rendue par `calculer_depassement` est `[q_moyenne ; q_design]`, calculée
depuis **l'écart-type des coefficients** EurOtop (`σ_C_qm = 0,003`,
`σ_C_qe = 0,20`, `[E]` p.115-116).

C'est une incertitude **paramétrique**. Elle ne contient **pas** la variabilité
**inter-installations** : sur 6 057 essais CLASH, le biais moyen par référence va
de **−2,53** à **+1,04** décades.

> **La plage peut sembler serrée alors que le chiffre réel peut être à une décade
> de là.**

### Ce que le biais NE fait PAS

**Il n'élargit pas la plage.** Remplacer `0,52` par `1,23` décade serait troquer un
chiffre sourcé contre un autre chiffre — et il ne serait pas plus juste, puisque la
dispersion dépend du type d'ouvrage.

**Il dit** que la plage est partielle. C'est la seule chose honnête sans
stratification par type de structure.

### Le texte affiché, tel quel

> La plage affichée ne couvre que l'incertitude des COEFFICIENTS EurOtop. Mesuré
> sur 6 057 essais CLASH : dispersion 1,23 décade contre 0,52 publiée (2,4×), et
> 67,8 % seulement dans un facteur 10. Le chiffre est juste EN MOYENNE (biais
> ×0,95) — c'est son INTERVALLE qui est trop optimiste `[C]` validation_clash,
> docs/audits/BANC_CLASH.md

⚠️ Marqueur **`[C]`**, pas `[L]` : ce biais est **calculé et testé**, pas lu dans un
manuel. Le test `le_biais_de_plage_porte_ses_chiffres` vérifie qu'il cite
`6 057`, `1,23`, `0,52`, `67,8`, `0,95` et `[C]`.

### Les tests mis à jour

Cinq tests assertaient « 3 biais ». Ils sont passés à 4, **avec la raison écrite** —
et `resultat.rs` vérifie maintenant que chaque biais est **unique** (pas de doublon
quand `avec_biais_bassin()` est appelé deux fois).

## 65. ⚠️ LEÇON DE MÉTHODE — UN BINAIRE PÉRIMÉ RESSEMBLE À UN BUG

Pendant ce round, le panneau « BIAIS CONNUS » affichait **3 lignes** alors que
`BiaisConnu::systematiques()` en renvoyait **4** (vérifié par un exemple dédié).

Cause : `biais.rs` modifié à **03:36**, `target\debug\lem-app.exe` construit à
**03:31**. **Le binaire n'avait jamais été recompilé.**

> C'est le même piège que `cargo clean -p` contre les mutants du round 25 :
> **un binaire périmé produit exactement les symptômes d'un bug.**

**Règle :** après toute modification de `crates/`, comparer l'horodatage de
l'exécutable et du source **avant** de conclure quoi que ce soit sur l'écran.

## 66. ÉTAT AU 12/11/2026 — fin de round 52

```text
tests    230 verts (app 66 · domain 52 · physics 84 · croisés 7 · vérif code 14 · vérif doc 7)
warnings 0
biais    4 affichés à l'écran, dont le biais de plage MESURÉ
VVUQ     1 ✅ · 2 ✅ (réserves) · 3 ❌ · 4 ❌ · 5 ⏳ première mesure · 6 ❌
```
## 67. VVUQ 3 — LA SOLUTION RÉPOND-ELLE DANS LE BON SENS ?

Point d'étape complet : **`docs/POINT_ETAPE_12_NOV.md`**.

### Refus des entrées absurdes (vérifié par exécution)

6 cas testés, **6 refusés avec un message juste** :

```text
hm0 = 0            -> refuse  « une hauteur significative est strictement positive »
hm0 = −1           -> refuse  idem
tm = 0             -> refuse  « une période d'énergie est strictement positive »
cot_alpha = 0      -> refuse  « tan_alpha = inf hors du domaine »
cot_alpha = −2     -> refuse  idem
rc = −1            -> refuse  « une revanche négative signifie que la crête est
                               sous le niveau d'eau : ce n'est plus du dépassement
                               mais de la submersion »
```

⚠️ Ce dernier traite une réserve notée il y a vingt rounds : `Rc < 0` n'était pas
géré. Le message explique **pourquoi** c'est refusé.

### Monotonie — le test qu'exige le goal

Le goal impose : *« den Bieman et al. 2020 — le XGB prédit que q AUGMENTE quand Rc
augmente… TEST DE MONOTONIE OBLIGATOIRE si un surrogate est un jour embarqué »*.

Test inscrit : **`le_depassement_est_monotone_dans_le_sens_physique`**.

| Grandeur | Attendu | Mesuré |
| --- | --- | --- |
| `Hm0` ↑ | `q` ↑ | 4,35e-3 → 0,498 → 1,39 ✅ |
| `Rc` ↑ | `q` ↓ | 1,072 → 0,498 → 0,0545 ✅ |
| `cot α` ↑ | `q` ↓ | 0,539 → 0,498 → 0,0921 ✅ |
| incidence β ↑ | `q` ↓, plafond 45° | 0,498 → 0,376 → 0,306 ✅ |

**Le test est posé AVANT tout surrogate**, pour que la barre soit fixée d'avance :
formule ou modèle ML, même exigence.

⚠️ **Erreur de manipulation** : l'insertion a d'abord atterri **hors de
`mod tests`** (un `}` fermait le module juste avant). Corrigé — mais c'est la
deuxième fois dans ce projet qu'un ajout par script casse des accolades.

## 68. ÉTAT AU 12/11/2026 — fin de round 53

```text
tests    231 verts (app 66 · domain 53 · physics 84 · croisés 7 · vérif code 14 · vérif doc 7)
warnings 0
VVUQ     1 ✅ · 2 ✅ · 3 ⚠️ partiel (refus + monotonie faits ; mutation à faire)
         4 s.o. (EurOtop empirique, rien à calibrer) · 5 ⏳ 1 source · 6 ❌
```

### Ce qui reste faisable sans LO

1. **UQ** — propager `Hm0 ∈ [5,50 ; 6,91]` à travers EurOtop. **Calcul pur.**
2. **Stratification CLASH** — séparer les 6 057 essais par type d'ouvrage.
3. **Vague 7** — barrages, dessalement (sources à chercher).
4. **Sortie fichier** (R2 vague 4).

### Ce qui attend LO

**B1** (essais du LEM existent-ils ?) · **B2** (tenue de navire dans le périmètre ?)
· **B3** (matériel cible) · **B4** (échéance/budget) · et la question qui les
englobe : **à qui sert l'outil en premier** — dimensionner, ou prouver ?
## 69. UQ — NIVEAU VVUQ 6, PREMIÈRE PROPAGATION RÉELLE

**Ajouté le 12/11/2026, round 54.**

### Le principe

La plage sous `q` ne contenait que l'incertitude des **coefficients** EurOtop.
Elle ignorait que `Hm0` est lui-même **estimé** : Bou-Ismail `Hs100 = 6,269 m`,
`IC95 [5,50 ; 6,91]`, POT 41,73 ans, 542 pics.

`EntreesTalus::hm0_ic95` porte maintenant cet intervalle. La plage finale est
l'**enveloppe** des deux sources : coefficients **et** donnée d'entrée.

### ⚠️ Pourquoi une évaluation aux bornes, pas une dérivée

EurOtop 5.10 est **fortement non linéaire** : `q ∝ exp[−(Rc/(ξ·Hm0·…))^1,3]`.
Une propagation linéaire sous-estimerait l'effet. On **évalue** `q(hm0_bas)` et
`q(hm0_haut)` — deux appels de plus, aucune approximation.

### Ce que ça change, mesuré

```text
SANS IC95  : q = 306,2 l/s/m   plage [306,2 ; 433,5]   (encadrement de design)
AVEC IC95  : q = 306,2 l/s/m   plage [306,2 ; 433,5]   INCHANGÉE depuis F-01 — la
             sensibilité à Hm0 est un champ à part (`sensibilite_hm0`)
```

**La borne basse descend, la haute ne bouge pas** : `q(5,50)` < `q(6,269)`, tandis
que la borne haute reste dominée par le design. **La plage devient asymétrique** —
ce qu'elle doit être.

### ⚠️ Et le `debug_assert!` du round 44 est tombé

Il exigeait que `q` coïncide avec **l'une** des bornes. Vrai tant que la plage ne
contenait que les deux évaluations d'EurOtop. **Faux depuis l'UQ.** Remplacé par
l'invariant qui tient : `q_bas ≤ q ≤ q_haut`.

**Le garde-fou avait raison de tomber** : il signalait un changement de nature.

## 70. ⚠️⚠️ J'AI REFET LE PIÈGE `Tp`/`Tm-1,0` — DANS L'INTERFACE

Le bouton « Bou-Ismail » remplissait `tm_minus_1_0` avec `tp_at_return_level` du
JSON — **un `Tp`**.

C'est **exactement** le piège documenté cinq fois dans le projet
(`eurotop.rs:26`, `spectre.rs:21`, `vues.rs:302`, `REFERENCE.md:371`, test V2-16)
— et celui que je venais de corriger au round 44 dans `mer_depuis_entrees`.

### Mesure de l'erreur

```text
Tp100      = 11,0864 s
Tm-1,0     = 10,0143 s   (rapport 1,1071 = JONSWAP γ=3,3)
q SANS conversion : 1923,4 l/s/m
q AVEC conversion : 1589,4 l/s/m     ← 21 % d'écart
```

**21 % d'erreur sur le dépassement**, pour une conversion oubliée.

### La correction

Le bouton construit le spectre à `Tp` **connue**, puis lit **sa** `Tm-1,0` :

```rust
Spectre::jonswap(hs, 1.0/tp, 3.3).map(|s| s.tm_minus_1_0())
```

Et la provenance affichée le dit : *« Tm-1,0 déduite de Tp=11,09 s (rapport
JONSWAP γ=3,3) »*.

### La leçon, et elle est dure

**J'ai corrigé ce piège dans un module et je l'ai reproduit dans un autre trois
rounds plus tard.** Le piège n'est pas dans le code — il est dans **la facilité
qu'il y a à prendre une période pour une autre** quand elles portent des noms
proches.

`tp` et `tm_minus_1_0` ne se ressemblent pas assez pour que l'œil les distingue.
Une conversion explicite **et affichée** est la seule protection.

## 71. ÉTAT AU 12/11/2026 — fin de round 54

```text
tests    232 verts (app 66 · domain 54 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
VVUQ     1 ✅ · 2 ✅ · 3 ⚠️ · 4 s.o. · 5 ⏳ 1 source · 6 ⚠️ PREMIÈRE PROPAGATION
```
## 72. STRATIFICATION CLASH — LA DÉRIVE EST EN `Rc/Hm0`, PAS DANS LE TYPE D'OUVRAGE

**Round 55.** Détail : `docs/audits/BANC_CLASH.md` §8.

### Par type d'ouvrage (`RF`, `CF` de Van Gent) : AUCUN EFFET

Même la catégorie la plus simple (`RF=1, CF=1`, n=1 900) donne une dispersion de
**0,865** — 1,7× la littérature. **Le mélange des types n'est pas la cause.**

### Par `Rc/Hm0` : DÉRIVE SYSTÉMATIQUE

```text
Rc/Hm0      n    biais    disp   fact10
0 (Rc=0)   47   +0.105   0.168   100.0%
0-0,5     133   +0.664   0.959    75.9%
0,5-1    1407   +0.549   0.955    69.6%
1-2      3534   -0.131   1.125    67.7%
2-5       914   -0.817   1.944    59.2%
>5         22   -2.762   0.999     4.5%
```

**Le signe du biais s'inverse** : `+0,66` aux faibles revanches, `−2,76` aux fortes.

### ⚠️ ET CE QUE JE REFUSE DE PRÉSENTER COMME UNE DÉCOUVERTE

Les 47 lignes `Rc = 0` donnent `0,168` de dispersion et **100 % dans un facteur 10**
— trois fois mieux que la littérature. **Vérifié : ce sont des essais de SEUIL
NOYÉ** (`gf = 1,0`, `RF ∈ {2,3,4}`, `Hm0` médian 9 cm), pas des digues.

À `Rc = 0`, l'exponentielle d'EurOtop vaut `exp(0) = 1` et la formule se réduit à
`q ∝ ξ·tanα^-0,5`.

> **La formule marche très bien quand son terme le plus complexe s'annule.
> Ce n'est pas une découverte, c'est une vérification.**

### Conséquences

1. **La plage reste partielle** (4ᵉ biais, round 52).
2. **On ne peut PAS resserrer la plage** : aucun sous-ensemble ne descend à `0,52`.
3. **On sait OÙ la formule dérive** : `Rc/Hm0 > 2` → sous-estimation. Information
   pour l'utilisateur, pas correctif.
4. **Piste de validation** : chercher des essais à `Rc/Hm0 > 2` avec mesures
   indépendantes. C'est là que le modèle est le plus faible.

## 73. ÉTAT AU 12/11/2026 — fin de round 55

```text
tests    232 verts · 0 warning
VVUQ     1 ✅ · 2 ✅ · 3 ⚠️ · 4 s.o. · 5 ⏳ (1 source, stratification faite) · 6 ⚠️
```
## 74. R2 FERMÉE — LA SORTIE FICHIER

**Résreve de la clôture vague 4, ouverte depuis le round 35 :**
*« Aucune sortie fichier. Un ingénieur ne peut pas emporter son résultat. »*

**Fermée le 12/11/2026, round 56.**

### Le module `domain::export`

Un fichier exporté est **une capture de l'écran**, pas un chiffre nu. Il contient :

1. la valeur, **en deux unités** (`1,5894 m³/s/m = 1589,4 l/s/m`) ;
2. sa plage et son niveau de confiance ;
3. **l'autre bord** (« cas de design ») — l'information qui manquait à l'écran
   avant le round 44 ;
4. le verdict ;
5. la provenance de la **formule** ;
6. la provenance de la **donnée** — ou l'aveu de saisie manuelle ;
7. **tous** les biais connus, dont celui de la plage partielle ;
8. les manques ;
9. un **avertissement final** : *« Ce rapport ne constitue PAS une validation du
   modèle. Le niveau VVUQ 5 n'est pas atteint. »*

### Pourquoi du texte et pas du JSON

Un JSON est fait pour une machine. Un ingénieur qui ouvre le fichier dans cinq ans
doit comprendre **sans** le schéma.

⚠️ Ce n'est **pas** un format d'archivage : ni version de schéma, ni garantie de
relecture automatique. C'est un **rapport**.

### Ce qui a dû être corrigé dans l'interface

`ResultatAffiche::Ok` portait `resultat: Box<Resultat>` et un `verdict: String`.
**La `ReponseCalcul` était jetée.** L'export a besoin du verdict **structuré**.

→ Un seul porteur de chiffre : `reponse: Box<ReponseCalcul>`. Garder `resultat`
ET `reponse` aurait dupliqué la même valeur avec le risque qu'elles divergent.

### Vérifié à l'écriture

```text
ECRIT : target/debug/examples/lem-depassement-digue-bou-ismail-2026-11-12t04-20-00.txt
taille : 3678 octets, 54 lignes
```

Le nom de fichier est **slugifié et daté** : dix essais dans l'heure se
distinguent sans être ouverts.

### ⚠️ Et une leçon de manipulation

Ce round a été **laborieux** : trois tentatives avant de trouver la bonne
structure d'`impl`. J'ai inséré `exporter` au milieu d'une doc existante, puis
déplacé des lignes à l'aveugle par script, ce qui a cassé le fichier
(`unclosed delimiter`).

**Restauré par `git checkout --`**, puis refait **une édition à la fois**, en
vérifiant la compilation après chacune.

> **Quand un script casse du Rust, `git checkout` puis l'outil d'édition.**
> Pas de deuxième script pour réparer le premier.

## 75. ÉTAT AU 12/11/2026 — fin de round 56

```text
tests    243 verts (app 66 · domain 65 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
R2       ✅ FERMÉE — sortie fichier avec provenance complète
VVUQ     1 ✅ · 2 ✅ · 3 ⚠️ · 4 s.o. · 5 ⏳ · 6 ⚠️
```

### Réserves de la vague 4 — état

| # | Réserve | État |
| --- | --- | --- |
| R1 | saisie non retapée à la main au clavier | ⏳ attend LO |
| **R2** | **aucune sortie fichier** | ✅ **FERMÉE** |
## 76. ⚠️⚠️ BLOQUANT TROUVÉ À L'AUDIT — LE PARSEUR JSON FAISAIT PLANTER L'OUTIL

**Round 57, trouvé en exécutant le parseur sur des entrées hostiles.**

```text
"[".repeat(10000)  ->  STATUS_STACK_OVERFLOW  (0xc00000fd)
```

`donnees::depuis_json` est appelé au **DÉMARRAGE** de l'application
(`main::charger_extremes`). Un fichier JSON corrompu **tuait l'outil avant même
l'ouverture de la fenêtre**, sans message.

C'est exactement ce que le projet interdit : *« jamais de panique sur une machine
de labo »*.

### La correction

`Parseur` porte maintenant une `profondeur`, bornée à **64** (le fichier de houle
en utilise 3). Toute imbrication au-delà rend une **erreur propre**.

### Vérifié

```text
imbrication_10000 -> refuse: « imbrication trop profonde (max 64) »
imbrication_100   -> refuse: « imbrication trop profonde (max 64) »
imbrication_10    -> refuse: « fin de flux inattendue »
chaine_coupee     -> refuse: « chaîne non terminée »
valeur_seule      -> refuse: « la racine doit être un objet »
```

**Plus aucun crash. Cinq refus propres.**

### Les deux tests de non-régression

- `une_imbrication_profonde_ne_fait_pas_planter` — teste **4 profondeurs**
  jusqu'à 100 000. Vérifie le refus **propre** et le **message**, pas seulement
  l'absence de crash (un `#[should_panic]` aurait masqué le défaut).
- `les_donnees_reelles_respectent_la_profondeur_max` — sans lui, on pourrait fixer
  la limite trop bas et casser la lecture des vraies données.

### ⚠️ Comment le défaut a été trouvé

**Ni par les tests, ni par la lecture : en EXÉCUTANT le parseur sur des entrées
auxquelles personne n'avait pensé.**

Les 65 tests de `donnees.rs` passaient tous. Aucun ne testait une imbrication
profonde, parce que le fichier réel en utilise 3.

> **Un parseur maison doit être attaqué, pas seulement exercé.**

## 77. CODE MORT — 3 FONCTIONS PUB JAMAIS APPELÉES

Mesure automatique sur 171 fonctions `pub` :

```text
densite_relative        (physics/src/stabilite.rs)
incertitude_relative    (domain/src/donnees.rs)     <- ecrite par moi au round 50
longueur_onde_locale    (physics/src/morison.rs)
```

`incertitude_relative` est le defaut de `rendu::afficher` au round 34, reproduit :
ecrite, documentee, testee — **jamais branchee**.

## 78. ÉTAT AU 12/11/2026 — fin de round 57

```text
tests    245 verts (app 66 · domain 67 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
BLOQUANT parseur JSON -> CORRIGE + 2 tests de non-regression
audit    subagent en cours sur les 9 fichiers non audites
```
## 79. AUDIT GLOBAL — 25 CONSTATS, VERDICT « NON »

Rapport : **`docs/audits/AUDIT_GLOBAL_12_NOV.md`** (828 lignes, 25 constats).
**2 BLOQUANT · 7 MAJEUR · 16 MINEUR.** Verdict de l'auditeur : **le code ne peut
pas être déclaré propre.**

⚠️ L'auditeur a travaillé pendant que je modifiais `donnees.rs` et m'a signalé
que *« l'arbre bouge »*. C'est ma faute, et c'est la leçon du §65 : un binaire
ou un arbre périmé produit les symptômes d'un bug.

### Les deux bloquants — tous deux dans le LIVRABLE

**G-04 — « cas de design » déduit de la POSITION de la valeur.**

Exact tant que la plage ne contenait que deux évaluations d'EurOtop. **Faux
depuis l'UQ (round 54)** : la plage est l'enveloppe de quatre évaluations, et la
borne haute peut être `q(hm0_bas)` — une évaluation **moyenne**.

Preuve mesurée (`Hm0 = 1,0`, `IC95 [0,3 ; 3,0]`) :

```text
plage    [0,026585 ; 0,393638]
origines  bas = « Hm0 bas de son IC95 » · haut = « Hm0 haut de son IC95 »
ancienne  « cas de design »        <- MENSONGE
nouvelle  « Hm0 haut de son IC95 » <- vrai
```

**Corrigé** : `Plage` porte `origine_min` / `origine_max` (`OrigineBorne` :
`CasMoyen`, `CasDesign`, `DonneeBasse`, `DonneeHaute`). L'heuristique de position
est supprimée de `rendu.rs` **et** de `export.rs`. Le libellé affiché est
maintenant `origine.libelle()`, jamais une déduction.

**G-12 — la provenance de la donnée n'était JAMAIS invalidée.**

Séquence réelle : clic « Bou-Ismail » → taper `Hm0 = 7,0` → export. Le rapport
affichait « Bou-Ismail, POT 41,73 ans, 542 pics » pour un `q` calculé avec **7,0**.
La section « saisie manuelle » d'`export.rs`, écrite exprès, **n'était jamais
atteinte**.

**Corrigé** : `OrigineDonnee` porte les valeurs **posées** ; `Choix::provenance_donnee()`
ne rend la provenance que si l'état courant y correspond encore. Test reproduisant
la séquence complète + test vérifiant que **toute** modification invalide
(`Hm0`, `Tm-1,0`, IC95 modifié ou effacé).

### G-11 — corrigé aussi (majeur)

La provenance était écrite **avant validation** : elle affichait
« Tm-1,0 déduite de Tp=NaN s ».

### Ce qui reste des 25 constats

| Sévérité | Traités | Restants |
| --- | --- | --- |
| BLOQUANT | 2/2 | **0** |
| MAJEUR | 1/7 | G-02 (`1e400`→`inf`) · G-03 (UTF-8 octet par octet) · G-05 · G-09 · G-10 · G-15 |
| MINEUR | 0/16 | à traiter |

## 80. ÉTAT AU 12/11/2026 — fin de round 58

```text
tests    250 verts (app 68 · domain 70 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
BLOQUANTS de l'audit global : 2/2 CORRIGES ET TESTES
MAJEURS restants : G-02 · G-03 · G-05 · G-09 · G-10 · G-15
```
## 81. G-02 ET G-03 — DEUX CORRUPTIONS SILENCIEUSES DU PARSEUR, CORRIGÉES

### G-02 — `1e400` était accepté comme `f64::INFINITY`

`"1e400".parse::<f64>()` **réussit** en Rust et rend `INFINITY`. Le nombre entrait
dans les données : la provenance affichait **« POT inf ans »**, et tout le calcul
travaillait sur l'infini.

**Corrigé** : tout nombre non fini est refusé. Le message nomme la cause
(« non représentable (infini) »). Un grand nombre fini (`1e308`) passe toujours.

### G-03 — les chaînes UTF-8 étaient corrompues

Le décodeur faisait `sortie.push(c as char)` sur **chaque octet**. Pour un octet
ASCII c'est juste ; pour un octet multi-octets c'est faux :

```text
« Côte »  =  43 C3 B4 74 65
             C3 -> « Ã »
             B4 -> « ´ »
résultat  =  « CÃ´te »
```

**Latent** (le fichier de houle est ASCII) — mais tout libellé accentué aurait été
corrompu **sans erreur**. Et « Bou-Ismail » a failli en avoir.

**Corrigé** : décodage UTF-8 complet, avec validation de la séquence. Les
**paires de substitution** `\uD83D\uDE00` sont décodées ; les demi-substitutions
isolées (`\uD800` seule, `\uD800\u0041`) sont **refusées**.

### Vérifié

```text
g02_un_nombre_infini_est_refuse              ok
g03_une_chaine_utf8_survit                   ok   (« Côte » · « — » · « αβγ » · « ✕ 北 »)
g03_les_paires_de_substitution_sont_decodees ok   (😀 décodé, \uD800 refusé)
les_donnees_reelles_se_chargent              ok   (les vraies données passent)
hs100_bouismail_est_celle_de_la_demo         ok   (6,269 m)
```

⚠️ Les deux corrections sont **strictes** : elles refusent au lieu d'absorber.
Un fichier corrompu doit produire une **erreur**, pas un chiffre faux.

## 82. ÉTAT AU 12/11/2026 — fin de round 59

```text
tests    254 verts (app 68 · domain 74 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
audit global : 2 BLOQUANTS ✅ · 4 MAJEURS ✅ (G-02, G-03, G-04, G-11, G-12)
MAJEURS restants : G-05 · G-09 · G-10 · G-15
MINEURS : 16
```
## 83. G-10 — DÉCISION : BRANCHER LA STABILITÉ, PAS RETIRER LES CHAMPS

**Constat de l'audit** : onze champs (`N`, `Sd`, `P`, `Dn50`, `Δ`) étaient saisis à
l'écran, mais `calculer_stabilite` **n'était jamais appelé par l'application**.
Seuls les exemples l'appelaient. L'utilisateur remplissait des champs qui
n'alimentaient rien, et l'écran affichait quoi qu'il arrive le résultat du
**dépassement**.

### La décision

**Brancher, pas retirer.** Deux raisons :

1. **L'objectif du projet est littéralement « prédire si une structure côtière
   tient debout ».** La **stabilité des blocs** EST cette question. Le
   dépassement en est une autre (« le débit est-il admissible ? »).
   Retirer les champs aurait supprimé la question principale de l'outil.

2. Les deux calculateurs existent, sont testés, et exigent des **entrées
   différentes** : le dépassement veut `Rc`, la stabilité veut `Dn50`, `Δ`, `N`,
   `Sd`, `P`. Ce sont deux questions, pas deux vues d'une même question.

### Ce qui a été fait

`Choix.question: QuestionUi` — choix explicite à l'écran :

```text
Question posée
  [Dépassement — le débit est-il admissible ?]
  [Stabilité — les blocs tiennent-ils ?]
```

`calculer()` appelle le calculateur **correspondant**. Changer de question
**efface le résultat** : un chiffre de dépassement affiché sous « stabilité »
serait la réponse à une autre question.

⚠️ **Et aucune fausse indication** : `avertissements_de_domaine()` (qui parle de
`γβ` et de `ξ`) n'est **pas** appliqué à la stabilité — `hs_admissible_vdm` ne
prend pas `γβ`. L'afficher serait un mensonge.

### Vérifié

```text
g10_la_stabilite_est_atteignable        ok  (mêmes entrées : dépassement REFUSE faute de Rc,
                                             stabilité RÉPOND avec une hauteur en mètres)
g10_changer_de_question_efface_le_resultat  ok
```

**Vérifié aussi à l'écran** (`docs/audits/_v6_question.png`).

## 84. ÉTAT AU 12/11/2026 — fin de round 60

```text
tests    256 verts (app 70 · domain 74 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
audit global : 2 BLOQUANTS ✅ · 6 MAJEURS ✅ (G-02,G-03,G-04,G-10,G-11,G-12)
MAJEURS restants : G-05 · G-09 · G-15
```
## 85. G-05 — LE BIAIS EURTOP FUYAIT SUR UN RÉSULTAT VAN DER MEER

**Constat de l'audit** : `avec_biais_bassin()` posait `systematiques()`, qui
mélange **deux natures** de biais :

1. trois biais du **bassin réduit** (Coastal Wiki, BS 6349-7, EurOtop §4.9.1) ;
2. `PlageNeCouvrePasLaVariabiliteInterOuvrages`, qui parle de la **formule EurOtop
   de dépassement**, mesurée sur 6 057 essais CLASH.

`calculer_stabilite` appelait aussi `avec_biais_bassin()`. Un résultat **Van der
Meer** recevait donc *« la plage ne couvre que les coefficients EurOtop »* —
**faux deux fois** : la stabilité n'utilise pas EurOtop, et sa plage n'a pas
été mesurée.

⚠️ **Et depuis le round 60, ce cas est ATTEIGNABLE** : j'ai branché la stabilité
dans l'interface. Le défaut était latent, il est maintenant visible.

### La correction — séparer par NATURE

| Méthode | Contenu | Posée où |
| --- | --- | --- |
| `BiaisConnu::du_bassin()` | 3 biais du modèle réduit | `avec_biais_bassin()` |
| `BiaisConnu::de_la_formule_eurotop()` | le biais de plage | **explicitement** dans `calculer_depassement` |

`systematiques()` reste comme registre complet (pour l'écran), mais n'est plus
la source de `avec_biais_bassin()`.

### Vérifié par exécution

```text
DÉPASSEMENT  4 biais  ·  biais EurOtop = true   ·  source EurOtop p.115
STABILITÉ    4 biais  ·  biais EurOtop = false  ·  source CIRIA C683 p.567
```

Le biais EurOtop **ne fuit plus** sur Van der Meer ; la stabilité garde ses 4
biais légitimes (3 du bassin + `SeuilsDommageVariables`).

## 86. ÉTAT AU 12/11/2026 — fin de round 61

```text
tests    256 verts (app 70 · domain 74 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
audit global : 2 BLOQUANTS ✅ · 7 MAJEURS ✅ (G-02,G-03,G-04,G-05,G-10,G-11,G-12)
MAJEURS restants : G-09 · G-15
MINEURS restants : 16
```
## 87. G-15 — UN IC95 INCOHÉRENT ÉTAIT ACCEPTÉ ET FABRIQUAIT UNE PLAGE

**Constat majeur de l'audit.** Avant correction :

- un intervalle **inversé** `(3.0, 1.0)` était accepté ; les deux bornes étaient
  évaluées, leurs valeurs empilées, et la plage s'élargissait d'un **facteur 60**
  sans que rien ne le dise ;
- une borne **négative** faisait échouer l'évaluation **en silence** : on gardait
  la plage des coefficients, sans prévenir.

**Un intervalle de confiance a une définition** : bornes finies, strictement
positives, et `bas ≤ haut`. Ce qui n'y répond pas est une **erreur**.

### Vérifié par exécution

```text
inverse (3.0, 1.0)   -> REFUSE  « IC95 sur Hm0 invalide : [3 ; 1] … »
négatif (-1.0, 6.0)  -> REFUSE
zéro    (0.0, 6.0)   -> REFUSE
NaN                  -> REFUSE
validé  (5.0, 7.0)   -> ACCEPTE  plage [1,3291 ; 2,0790]
absent               -> ACCEPTE  plage [1,6988 ; 2,0143]
```

⚠️ Un intervalle **dégénéré** (`bas == haut`) reste **valide** : ce n'est pas une
incohérence, c'est une donnée sans incertitude. Testé.

## 88. G-09 — LE MESSAGE ACCUSAIT LE MATÉRIEL

L'écran affichait :

```text
pas de GPU disponible — affichage en plan
```

**Faux.** Le rendu 3D est désactivé **par décision** (`main::initialiser_gpu`
retourne `None` volontairement, après trois échecs mesurés — §58). Le message
**accusait le matériel** et faisait chercher un pilote là où il n'y a qu'un
choix.

**Corrigé** : *« rendu 3D désactivé par décision (voir ETAT.md §58) — affichage en
plan »*. Vérifié à l'écran (`docs/audits/_v6_g09.png`).

## 89. ÉTAT AU 12/11/2026 — fin de round 62

```text
tests    257 verts (app 70 · domain 75 · physics 84 · croisés 7 · vérif 14+7)
warnings 0
audit global : 2 BLOQUANTS ✅ · 9 MAJEURS ✅ TOUS TRAITÉS
RESTE : 16 MINEURS
```
## 90. MINEURS DE L'AUDIT GLOBAL — PREMIÈRE PASSE (5 sur 16)

### G-06 — valeur en deux unités, plage en une seule

Le rapport imprimait `1,5894 m³/s/m = 1589,4 l/s/m` pour la valeur, puis
`plage : [1,3096 ; 1,9240] m³/s/m` — **une seule unité**. Un lecteur qui compare
les deux lignes doit convertir de tête.

**Corrigé** : plage et « autre bord » sont désormais en deux unités aussi.

### G-22 — un commentaire qui MENT sur une valeur

```rust
// Plafond 0,60 pour un noyau perméable `[L]` p.177.
modifie.min(1.0)
```

Le commentaire dit **0,60**, le code fait **1,0**. Deux erreurs : la valeur, et
la cible (ce n'est pas un plafond « pour noyau perméable », c'est la limite de
l'équation 6.7 quand `ξ` grandit). **Réécrit d'après le code et la formule.**

### G-23 — une erreur qui s'accuse du mauvais paramètre

`hs_admissible_vdm` étiquetait ses erreurs `"stabilite.vdm.ns"` alors qu'elles
portent sur `Sd`, `N` ou `Dn50` — **pas** sur `Ns`. Une erreur qui se présente
comme dépendant de `Ns` envoie chercher au mauvais endroit.
→ `"stabilite.vdm.hs_admissible"`. Le `Ns` a son propre vérificateur
(`"stabilite.vdm.ns_domaine"`).

### G-17 — « on recalcule » : FAUX

Le commentaire disait *« On recalcule avec les coefficients de design »*. Le code
**multiplie** par un rapport de coefficients. Ce n'est pas la même chose :
`Hs` n'est pas proportionnelle à `c`, parce que le **branchement**
déferlante/glissante dépend de `ξcr`, qui dépend de `c_pl`/`c_s` (éq. 5.138).

⚠️ **Et j'ai failli créer un nouveau mensonge** : ma première correction ajoutait
une « vérification de branche » comparant `xi < 1.0e9` — c'est-à-dire **toujours
vrai**. Une vérification qui ne vérifie rien est pire qu'aucune : elle rassure
faussement. **Retirée.**

Ce qui est fait maintenant : le rapport est conservé (`stabilite` n'expose qu'un
niveau de sûreté, en ajouter un serait modifier la physique sourcée), mais le
commentaire **ne prétend plus recalculer** et énonce la limite.

### G-21 — le bracket de la régula falsi n'était pas vérifié

`resoudre_k` suppose que `g` change de signe entre `lo` et `hi`. Non vérifié.
Si `f_lo == f_hi`, la ligne `lo - f_lo * (hi - lo) / (f_hi - f_lo)` **divise par
zéro** : `k` devient `NaN`, et les **200 itérations** tournent à vide avant de
rendre « non convergé » — un message qui accuse la méthode au lieu du bracket.

**Corrigé** : l'invariant est vérifié AVANT d'itérer. Écart nul et valeur non
finie rendent une `ErreurDomaine` qui **nomme la cause**.

## 91. ÉTAT AU 12/11/2026 — fin de round 63

```text
tests    257 verts · 0 warning
audit global : 2 BLOQUANTS ✅ · 9 MAJEURS ✅ · 5/16 MINEURS ✅
RESTE : 11 MINEURS (G-07, G-08, G-13, G-14, G-16, G-18, G-19, G-20, G-24, G-25)
```
## 92. G-20 — DES TESTS HORS DE LEUR MODULE, ÉQUILIBRÉS PAR COÏNCIDENCE

**Le défaut le plus vicieux de la catégorie « mineur ».** Dans `eurotop.rs`, la
fermeture de `mod tests` se trouvait à **L765**, et deux fonctions `#[test]`
vivaient **hors du module** (L766-780 et L782-803). Les accolades totales
s'équilibraient : la fonction et la fermeture de module se compensaient.

`cargo test` passait. `cargo check` n'émettait **aucun** avertissement.

### Pourquoi c'est grave malgré le silence

C'est un **piège de maintenance pur** : ajouter une fonction après la dernière
ligne — geste trivial — casse la compilation de façon incompréhensible. Retirer
un test « en trop » dans cette zone casse l'équilibre.

### Vérification avant/après

```text
AVANT : la fermeture de `mod tests` tombait AVANT deux fonctions `#[test]`,
        qui vivaient donc hors du module ; les accolades s'équilibraient par
        coïncidence (la fonction et la fermeture se compensaient).

APRÈS : `eurotop.rs` fait 830 lignes, `mod tests` ouvre à L607, et la
        profondeur d'accolades ne revient à 0 qu'à la DERNIÈRE ligne.
        Les 13 tests sont tous sous `eurotop::tests::`.
```
## 93. G-18 — LA DOC DISAIT « QUATRE » POUR CINQ, « TROIS » POUR QUATRE

`docs/SPEC_DOMAINE.md` §2.6 :

- « Elle porte **quatre choses** » — le tableau en liste **cinq** ;
- « les **trois** biais connus du bassin » — il y en a **quatre** depuis le
  round 52.

**Corrigé**, et complété : les biais ne sont plus « ceux du bassin », ils sont
séparés par nature depuis G-05 (`du_bassin`, `de_la_formule_eurotop`,
`systematiques`). La doc dit maintenant la même chose que le code.

## 94. ÉTAT AU 12/11/2026 — fin de round 64

```text
tests    257 verts · 0 warning
audit global : 2 BLOQUANTS ✅ · 9 MAJEURS ✅ · 7/16 MINEURS ✅
RESTE : 9 MINEURS (G-07, G-08, G-13, G-14, G-16, G-19, G-24, G-25)
```
## 95. G-07 — UN RAPPORT EXISTANT ÉTAIT ÉCRASÉ EN SILENCE

`std::fs::write` **écrase**. Le nom du rapport porte l'horodatage à la
**seconde** : deux exports dans la même seconde, et le premier disparaît sans un
mot.

**Un rapport d'ingénierie n'est pas un cache.** On cherche maintenant un nom
libre (`…-00.txt`, puis `…-00-1.txt`, `…-00-2.txt`…), et après 100 tentatives on
rend une **erreur** plutôt que d'écraser.

Vérifié : trois exports au même horodatage → **trois fichiers**, aucun perdu.

## 96. G-24 — ET LA MÉTHODE QUE J'AVAIS CRÉÉE PUIS JAMAIS APPELÉE

`de_la_formule_eurotop()` a été créée au round 61 (constat G-05) pour **séparer**
les biais par nature… et n'a **jamais été appelée** : j'avais posé la constante
en dur juste après.

C'est exactement le défaut de `rendu::afficher` au round 34, et de
`incertitude_relative` au round 50 — **troisième occurrence**.

**Corrigé** : `calculer_depassement` itère maintenant `de_la_formule_eurotop()`.
Une seule source de vérité : si un deuxième biais EurOtop s'ajoute, il arrivera
là tout seul.

Vérifié : `dépassement 4 biais · plateau=true` / `stabilité 4 biais ·
plateau=false` — G-05 tient toujours.

## 97. G-13 — LE VERDICT ÉTAIT DUPLIQUÉ

`ResultatAffiche::Ok` portait un champ `verdict: String` **et** la
`ReponseCalcul` complète. Deux sources pour la même phrase.

**Supprimé.** L'affichage lit `reponse.verdict.libelle()`, l'export lit
`reponse.verdict`. **Un seul porteur par information** — même règle que pour le
chiffre (round 56).

⚠️ Et un commentaire de champ était **orphelin** : la doc de l'ancien champ
`resultat` (supprimé au round 56) déclarait le champ `verdict` qui suivait. Deux
défauts corrigés d'un coup.

## 98. ÉTAT AU 12/11/2026 — fin de round 65

```text
tests    258 verts · 0 warning
audit global : 2 BLOQUANTS ✅ · 9 MAJEURS ✅ · 9/16 MINEURS ✅
RESTE : 7 MINEURS (G-08, G-14, G-16, G-19, G-25, + mineurs transverses)
```
## 99. G-14 — UNE INCIDENCE IMPOSSIBLE DONNAIT UN γβ CRÉDIBLE

`gamma_beta(200°)` rendait **0,72** — une valeur parfaitement plausible.
L'écran affichait *« incidence 200,0° appliquée : γβ = 0,720 »*.

**C'est pire qu'une erreur : une valeur crédible pour une entrée absurde.**
Rien dans le chiffre ne permet de s'en apercevoir.

### Corrigé à la source

`gamma_beta` rend **`NaN`** hors de `|β| ≤ 90°`. Un `NaN` se propage et se voit ;
un `0,72` se cache.

Et le message d'erreur a été réécrit : il disait *« une valeur non finie n'est
pas un résultat »* — qui **accuse le calcul** alors que la faute est dans
l'entrée. Il dit maintenant :

```text
incidence de 200.0° hors domaine : |β| ≤ 90° — au-delà, l'angle d'incidence
de la houle n'a pas de sens (la houle viendrait de derrière l'ouvrage)
```

Vérifié : `30°` et `90°` passent, `91°` / `200°` / `−200°` sont refusés avec ce
message.

## 100. G-19 — LE SEUIL `[NV]` N'ÉTAIT PAS DOCUMENTÉ DANS LE RAPPORT

Les trois seuils proposés (`piéton` 0,1 · `véhicule` 10 · `structure`
50 l/s/m) sont des valeurs de **pratique**, marquées `[NV]`. Un clic les posait
sans que leur statut suive.

Le rapport imprimait `verdict : NE TIENT PAS` **sans dire que le seuil était non
vérifié** : le lecteur croyait que le verdict venait d'une norme.

### Corrigé

`OrigineSeuil { libelle, statut }` est mémorisé au clic et **imprimé sous le
verdict** :

```text
  verdict    : NE TIENT PAS
  seuil      : structure (50 l/s/m)  [NV] valeur de pratique
```

Et pour un seuil saisi à la main : *« saisi à la main — sa provenance n'est pas
enregistrée »*.

## 101. ÉTAT AU 12/11/2026 — fin de round 66

```text
tests    260 verts · 0 warning
audit global : 2 BLOQUANTS ✅ · 9 MAJEURS ✅ · 11/16 MINEURS ✅
RESTE : 5 MINEURS (G-08, G-16, G-25, + transverses)
```
## 102. G-08, G-16, G-25 — LES TROIS DERNIERS MINEURS

**G-08** — les branches « aucun biais » et « aucun manque » étaient **écrites et
jamais testées**. Leurs messages portent une nuance qui compte :
*« Aucun biais déclaré. **Ce n'est PAS une garantie d'exactitude** »* —
l'absence de biais répertorié n'est pas l'absence de biais. Test ajouté, qui
vérifie aussi que le rapport **n'affirme pas** « rien ne manque ».

**G-16** — les `debug_assert!` de `calcul.rs` sont **inertes en release**.
Ce n'est **pas** un trou : les deux invariants sont déjà garantis par le TYPE
(`Plage::avec_origines` refuse une plage inversée, `Plage::new` refuse
`min > max`). Les `debug_assert!` sont une **double ceinture pour le
développeur**, pas la garantie. C'est maintenant dit en toutes lettres pour
qu'on ne leur prête pas un rôle qu'ils n'ont pas en production.

**G-25** — `#[allow(dead_code, reason = "conservée pour la reprise du rendu
wgpu")]`. Après lecture : **ce n'est pas un défaut de fond**. Le commentaire de
`initialiser_gpu` dit « Décision : on arrête » ET documente une **procédure de
reprise** (« relancer `examples/triangle.rs` EN PREMIER »). Ce n'est pas une
contradiction, c'est une consigne.

⚠️ Mais un vrai problème subsiste, et il n'est pas dans l'audit :
**`initialiser_gpu_conserve` fait **48 lignes** (L226-273), compilées par
`cargo build` mais **jamais exercées par `cargo test`**. Si elle
la voit — mais `cargo test` ne l'exerce pas. C'est une dette assumée, pas un
mensonge ; elle est notée ici.

## 103. ÉTAT AU 12/11/2026 — fin de round 67

```text
tests    260 verts · 0 warning VÉRIFIÉ (cargo test --workspace | Select-String '^warning:')
audit global : 2 BLOQUANTS ✅ · 9 MAJEURS ✅ · 16/16 MINEURS ✅ TRAITÉS en round 67
audit VÉRIFICATION : 17 constats V-01..V-17 — 5 MAJEURS EN COURS DE CORRECTION
```
## 104. CONSTATS V-16, V-17, V-09, V-14 — LES QUATRE DERNIERS

### V-16 — « Saisie manuelle » sur une valeur MESURÉE

Si `Tp` manquait dans le fichier, `origine_donnee` restait `None` **alors que
`Hm0` avait été posé depuis la mesure**. Le rapport affichait « Saisie manuelle »
sur une valeur qui venait du POT.

**Corrigé** : la provenance se compose d'après ce qui a **réellement** été posé.
Si `Tp` manque : *« Hm0 seul (Tp absent du fichier : Tm-1,0 non déduite) »*.

### V-17 — le seuil du bouton survivait à l'édition manuelle

`origine_seuil` n'était jamais invalidé. Taper `q = 0,2` après avoir cliqué
« piéton (0.1) » faisait imprimer *« piéton (0.1) [NV] »* pour un seuil **tapé à
la main**.

**C'est la leçon de G-12, non appliquée au voisin immédiat.** Corrigé :
`OrigineSeuil` porte sa `valeur`, et l'origine est effacée dès que la valeur
courante ne correspond plus.

### V-09 — la course `exists()` → `write()`

La première version de G-07 testait `chemin.exists()` **puis** écrivait. Entre
les deux, un autre processus pouvait créer le fichier : c'est une **course**
(TOCTOU), et `fs::write` écrasait alors le rapport d'autrui.

**Corrigé** : `create_new(true)`, qui est **atomique** au niveau du système. Et le
message d'erreur a été corrigé — *« 100 exports dans la même seconde ? »* était un
**diagnostic inventé**. On dit ce qu'on sait : les 100 noms sont pris.

### V-14 — `distance_cote_km` était parsée puis JETÉE

Son commentaire affirmait *« `dist_km` n'est pas décoratif »*. C'était **vrai de
la donnée et faux du code**.

**Corrigé par le branchement**, pas par la suppression : la distance entre
maintenant dans la citation de provenance.

```text
Port d'Alger, POT 41.73 ans (483 pics > 2.10 m), retour 100 ans,
  IC95 [5.61 ; 7.39] m, point de grille à 2.08 km de la côte
Bou-Ismail (LEM Hydra), … IC95 [5.50 ; 6.91] m, point de grille à 5.07 km
Arzew, … 5.69 km · Djen Djen, … 4.19 km
```

C'est ce qui rend visible l'écart entre la période de retour **offshore** et sa
valeur **côtière**.

## 105. ÉTAT AU 12/11/2026 — fin de round 69

```text
tests    260 verts · 0 warning VÉRIFIÉ
audit global : 25/25 traités
audit vérification : 17 constats, 9 traités (V-04, V-05, V-09, V-12, V-13, V-14, V-16, V-17, + warnings)
RESTE : REFERENCE.md §21, SPEC_DOMAINE interface Plage, ~7 symboles pub sans lecteur
```## 106. LES TROIS DERNIERS RESTES DE L'AUDIT DE VÉRIFICATION

### G-24 — les 3 fonctions publiques mortes, tranchées une par une

| Fonction | Décision | Pourquoi |
| --- | --- | --- |
| `donnees::incertitude_relative` | **BRANCHÉE** | Sa doc dit *« sert à décider si un chiffre mérite d'être affiché comme serré ou large »* — c'est une information d'ingénieur réelle. |
| `stabilite::densite_relative` | **BRANCHÉE** | Sert à calculer `Δ` depuis une densité **mesurée**. La fonction documente elle-même qu'il n'existe **aucune valeur par défaut** (Rock Manual 1,65 vs Wikipédia 1,58) : on demande ρr et ρe, on ne les suppose pas. |
| `morison::longueur_onde_locale` | **RETIRÉE de l'API publique** | `#[cfg(test)]` : son seul usage est le test du critère de diffraction. Redondante avec `houle::longueur_onde`. |

### Ce que l'incertitude relative révèle, maintenant qu'elle est affichée

```text
Port d'Alger   ±14 %   IC moyen
Arzew          ±21 %   IC moyen
Bou-Ismail     ±11 %   IC moyen
Djen Djen      ±11 %   IC moyen
```

**Arzew : `Hs100 = 6,17 m` mais `[5,06 ; 7,61]`.** Un ingénieur qui dimensionne
avec ça doit le savoir — c'était la fonction la plus utile de la liste, et elle
était morte.

### G-19 (tel que commandé) — `REFERENCE.md` §21

L'audit avait raison : ce paragraphe **n'avait pas été touché**. Il disait
« les **trois** vérités inconfortables » (il y en a quatre) et sa table **omettait
le seuil** — alors qu'un verdict est toujours une comparaison à un seuil.

Corrigé : la ligne « Son seuil » existe, et le compte des biais n'est plus écrit
en dur dans la doc (il se lit dans `BiaisConnu::systematiques()`).

### V-14 (suite) — `SPEC_DOMAINE.md` : l'interface `Plage` était périmée

L'audit de vérification relève : *« l'interface TypeScript de `Plage` n'a pas
`origine_min`/`origine_max` »*. Elle décrivait donc **du code qui n'existe plus**,
c'est-à-dire exactement ce que le goal interdit.

Corrigé : `interface Plage` porte `origineMin` / `origineMax`, le type
`OrigineBorne` est déclaré, et la décision est écrite — *l'origine d'une borne ne
se déduit pas de sa position*.

## 107. ÉTAT AU 12/11/2026 — fin de round 70

```text
tests    260 verts · 0 warning VÉRIFIÉ (cargo test --workspace | '^warning:')
fonctions pub sans lecteur : 1, et c'est une fonction de test (#[cfg(test)])
audit global        : 25/25 ✅
audit vérification  : 17/17 ✅ TRAITÉS
```
## 108. ⚠️⚠️⚠️ F-13 — LE REVÊTEMENT ÉTAIT SUPPOSÉ EN BÉTON, ET LE CHIFFRE ÉTAIT FAUX D'UN FACTEUR 10

**Le défaut le plus grave du projet, trouvé au troisième audit.**

`calcul.rs:265-267` écrivait, pour TOUT calcul de surverse :

```rust
// Surface lisse : c'est le seul revêtement dont le `γf = 1,00` n'est pas
// un paramètre à mesurer. Tout autre choix exigerait une donnée d'essai.
revetement: eurotop::Revetement::Lisse,
```

**Ce commentaire justifie une commodité de PROGRAMMATION comme un choix
d'INGÉNIERIE.** Et il retient l'hypothèse la plus optimiste sur l'enrochement —
le seul type d'ouvrage que cet outil traite.

`EntreesTalus` n'avait **aucun** champ revêtement. L'écran ne pouvait pas dire la
vérité. Et le biais affiché juste à côté (`DepassementRugueuxSousEstime`) va dans
le sens **opposé** : il rassurait sur une erreur qui n'était pas la sienne.

### Mesuré, sur le cas de test du projet

```text
enrochement (γf=0,40), normale :      0,0099 l/s/m
enrochement (γf=0,40), 45°     :      0,000029 l/s/m   (rapport 0,0029)
béton lisse (γf=1,00), normale :     20,33  l/s/m

facteur lisse/enrochement      :  ×2 047
```

### Mesuré, sur le cas réel de Bou-Ismail

```text
AVANT (béton lisse, FAUX)  :  906,5 l/s/m  [726,7 ; 1128,6]
APRÈS (enrochement, vrai)  :   88,6 l/s/m  [ 57,8 ;  137,7]

facteur : 10,2
```

**Le verdict reste `NE TIENT PAS` — mais le chiffre qui le justifie était dix fois
trop grand.**

### Corrigé

`EntreesTalus.revetement: Option<Revetement>` — **obligatoire**. Sans lui, le
calcul REFUSE avec un message qui dit pourquoi. L'écran a cinq boutons
(`lisse`, `roches 1/2 couches`, `tétrapodes`) affichant leur `γf`.

### ⚠️ Et trois tests DEVALIDAient le mensonge

1. `vues::avec_un_seuil_le_verdict_juge` attendait `NE TIENT PAS` à
   `0,1 l/s/m`. Avec le bon revêtement, l'ouvrage **TIENT**. Le test s'était
   **adapté au mensonge**.
2. `calcul::le_verdict_bascule_au_seuil` attendait `NE TIENT PAS` à
   `1 l/s/m` — même cause.
3. `calcul::une_incidence_oblique_change_le_depassement` tolérait un rapport
   `∈ [0,01 ; 0,95]`. La valeur réelle est **0,0029**, **250×** sous la borne. Il
   **tolérait un comportement physiquement faux** parce qu'il était calibré sur le
   mauvais revêtement.

> **Un test calibré sur une hypothèse fausse ne détecte pas l'hypothèse fausse.
> Il la VERROUILLE.**

## 109. ÉTAT AU 12/11/2026 — fin de round 71

```text
tests    260 verts · 0 warning
FE-13    CORRIGÉ — revêtement obligatoire, chiffre corrigé d'un facteur 10
audit final : 2 BLOQUANTS — F-13 ✅ · F-01 (UQ « à 68 % ») à traiter
MAJEURS restants : F-02, F-03, F-04, F-08, F-09, F-10, F-14, F-16, F-17
```
## 110. ⚠️⚠️ F-01 — LE « À 68 % » NE CORRESPONDAIT À AUCUN CALCUL DE PROBABILITÉ

**Second bloquant de l''audit final. Il était sur la ligne principale de l''écran.**

Le code empilait QUATRE évaluations dans une seule `Plage` étiquetée « à 68 % » :
`q(moyenne)`, `q(design)`, `q(hm0_bas)`, `q(hm0_haut)`. **Aucune probabilité
n''était calculée.**

Trois conséquences :

1. **Le « 68 % » était un nombre affiché sans définition.** Pour la partie
   donnée, l''intervalle d''entrée est à **95 %**, présenté à 68 %.
2. **Le classement des bornes était un concours d''optimisme.** Quand l''IC95
   est large, la borne HAUTE était produite par une évaluation **au cas moyen** :
   l''ingénieur lisait en haut de sa plage un chiffre qui n''était **pas** une
   évaluation de design.
3. Quand l''évaluation aux bornes échouait, la ligne **gardait son « 68 % »** :
   le lecteur ne pouvait pas distinguer les deux cas.

### La correction : séparer ce qui n''a pas le même sens

| Champ | Sens |
| --- | --- |
| `Resultat::plage` | encadrement **de design** `[q(moyenne) ; q(design)]` — écart d''un σ sur les coefficients |
| `ReponseCalcul::sensibilite_hm0` | `SensibiliteHm0 { q_a_hm0_bas, q_a_hm0_haut, hm0_bas, hm0_haut }` — **sensibilité**, pas plage |

### Vérifié sur le cas réel

```text
AVANT : 88,61 l/s/m  [57,79 ; 137,67] à 68 %   <- 57,79 = q(hm0_bas)
APRÈS : 88,61 l/s/m  [88,61 ; 137,67] à 68 %   <- encadrement de design pur
```

La borne basse est maintenant `q(moyenne)` — une **vraie** évaluation.

### ⚠️ Deux tests sont tombés avec la correction, et c''était juste

- `uq_l_ic95_sur_hm0_elargit_la_plage_vers_le_bas` testait **exactement** le
  comportement que F-01 supprime. Remplacé par
  `f01_l_ic95_est_une_sensibilite_separee_de_la_plage` qui verrouille la
  séparation.
- `g15_un_ic95_incoherent_est_refuse` : la validation vivait DANS le bloc
  supprimé. **Elle est partie avec.** Remontée avant toute évaluation.

> Une correction peut emporter une garde voisine. C''est le test de la garde qui
> le dit, et c''est pour ça qu''il existe.

## 111. ÉTAT AU 12/11/2026 — fin de round 72

```text
tests    260 verts · 0 warning VÉRIFIÉ
audit final : 2 BLOQUANTS ✅ TRAITÉS (F-13 revêtement · F-01 plage/sensibilité)
MAJEURS restants : F-02, F-03, F-04, F-08, F-09, F-10, F-14, F-16, F-17
```
## 112. F-02 — LA DÉDUCTION PAR POSITION, SECONDE FOIS

L''audit final avait raison : **G-04 était réapparu** dans `export.rs` et
`rendu.rs`. La correction précédente avait remplacé la constante `"cas de design"`
par `plage.origine_max` — mais elle gardait `vers_min` pour **choisir la valeur**.
Le libellé venait d''une borne, le chiffre d''une autre.

**Mesuré avant correction** : les deux cas testés tombaient juste (`q` était
exactement sur une borne). Donc pas de mensonge observable — mais la position
décidait encore.

**Corrigé** : on ne déduit plus rien. La plage est un encadrement
`[q(CasMoyen) ; q(CasDesign)]` **garanti par le type**. Si l''origine n''est pas
celle d''un encadrement moyenne/design, on **refuse d''afficher** (« origine des
bornes non tracée ») au lieu d''inventer.

## 113. F-03 — G-17 ÉTAIT CORRIGÉ DANS LE COMMENTAIRE, PAS DANS LE CALCUL

L''audit a été précis : *« G-17 n''a été corrigé que dans le commentaire ; la
ligne de calcul, elle, multiplie toujours. »* **C''était vrai.**

Avant :

```rust
let hs_min = admis.hs_m * (c_pl_design/C_PL).min(c_s_design/C_S);
```

Un **rapport de coefficients**, pas une évaluation. Et le manque annoncé par le
commentaire **n''existait pas dans le code**.

### Corrigé par une vraie réévaluation

`stabilite::hs_admissible_vdm_avec_coefficients(cas, dn50, c_pl, c_s)` —
nouvelle variante qui recalcule `Ns` avec les coefficients fournis et laisse
`branche_vdm` choisir. `calculer_stabilite` l''appelle avec
`c_pl_design()` / `c_s_design()`.

### Mesuré

```text
AVANT (rapport de coefficients) : [5,1594 ; 5,9385]
APRÈS (réévaluation réelle)     : [5,3102 ; 5,9385]
```

Le rapport **surestimait** l''incertitude de `0,151 m`. La réévaluation donne une
plage plus étroite, et cette fois elle est **vraie**.

## 114. ÉTAT AU 12/11/2026 — fin de round 73

```text
tests    260 verts · 0 warning VÉRIFIÉ
audit final : 2 BLOQUANTS ✅ · 2 MAJEURS ✅ (F-02, F-03)
MAJEURS restants : F-04, F-08, F-09, F-10, F-14, F-16, F-17
```
## 115. ⚠️⚠️ F-04 — LE VERDICT DE STABILITÉ S'INVERSE AVEC LA BONNE PÉRIODE

`stabilite::CasVanDerMeer.tm` est documenté : *« `Tm` — période moyenne
**temporelle** (s). **Ni `Tp` ni `Tm-1,0` : c'est `Tm`.** »*

`calculer_stabilite` lui passait `e.tm_minus_1_0`. **Le piège du `Tp`, déplacé
d'un cran** — et c'est la **troisième** fois dans ce projet (voir `eurotop.rs:26`,
`mer_depuis_entrees`, et le bouton de site au round 54).

### Mesuré sur le cas réel de Bou-Ismail

```text
AVANT (Tm-1,0 passé à VdM) : Hs admissible 5,938 m  ·  marge −0,331 m  ·  NE TIENT PAS
APRÈS (Tm correct = 6,60 s) : Hs admissible 6,406 m  ·  marge +0,137 m  ·  TIENT
```

**Le verdict s'INVERSE.** `0,47 m` de marge qui n'existaient pas, et un ouvrage
déclaré non tenant qui tient.

### Corrigé par le TYPE

`EntreesTalus.tm: Option<f64>` — distinct de `tm_minus_1_0`, **obligatoire** pour
la stabilité. Sans lui, le calcul refuse avec un message qui dit *« Van der Meer
ne prend ni Tp ni Tm-1,0 : c'est Tm »*.

L'écran a le champ, et **seulement pour la question stabilité** — EurOtop n'en a
pas besoin.

### ⚠️ Et la valeur de `Tm` du cas de démonstration reste à confirmer

> ⚠️ **CORRIGÉ au round 77 (D-05).** Ce paragraphe décrivait `Tm = 6,60 s`, déduit
> de `Tm-1,0 = 7,68 s` par `Tm/Tm-1,0 ≈ 0,86`. **Les deux valeurs étaient fausses :**
> `7,68` venait d'Arzew (F-10), et `0,86` est faux — JONSWAP γ=3,3 donne `0,9239`.
>
> `Tm` est maintenant **mesuré sur le spectre** : `m0/m1 = 9,25 s`, sans aucun
> rapport supposé.

## 116. ÉTAT AU 12/11/2026 — fin de round 74

```text
tests    260 verts · 0 warning VÉRIFIÉ
audit final : 2 BLOQUANTS ✅ · 3 MAJEURS ✅ (F-02, F-03, F-04)
MAJEURS restants : F-08, F-09, F-10, F-14, F-16, F-17
```
## 117. F-08 ET F-09 — LA CLASSE DU DÉFAUT, PAS SES INSTANCES

Le projet avait corrigé **G-12** (provenance de donnée périmée) et **G-13**
(verdict dupliqué) sur **les trois champs nommés** — jamais sur la **classe**.

Deux copies subsistaient :

- **F-08** : changer de QUESTION n''invalidait pas `origine_seuil`. Le rapport
  imprimait « seuil : piéton (0.1 l/s/m) [NV] » sous un verdict de **stabilité**
  qui compare `Hs` admissible à `Hm0` — ce seuil n''y a rien à faire.
- **F-09** : changer de STRUCTURE n''invalidait rien. Le résultat d''une digue
  restait affiché sous « Barrage ».

**Corrigé par une méthode unique** `invalider_resultat()`, appelée par **tout**
changement de nature. Un troisième état n''aura qu''à passer par là.

## 118. F-17 — LE LIVRABLE NE CITAIT PAS SES HYPOTHÈSES

Aucun rapport ne citait les valeurs `[NV]` qui ont POURTANT produit le chiffre :
`Rc`, `cot α`, `Dn50`, `Δ`, `N`, `P`, `Sd`, `Tm`, le revêtement, l''incidence.

> Un rapport qui donne un verdict sans dire sur quoi il repose ne permet pas de
> le **contester** — seulement de le croire.

### Corrigé

`export::construire_complet(…, hypotheses)` — nouvelle section
**HYPOTHÈSES DE SAISIE**, imprimée avec un **statut** par ligne :

```text
── HYPOTHÈSES DE SAISIE ──────────────────────────────────────────

  Hm0             : 6.269  [NV] saisie
  Tm              : 6.6    [NV] saisie — période TEMPORELLE
  Dn50            : 1.5    [NV] à mesurer sur le matériau

  ⚠️ Ces valeurs sont des ENTRÉES, pas des résultats. Si l'une est fausse,
     le verdict l'est aussi — quelle que soit la qualité de la formule.
```

Les hypothèses sont **choisies selon la question** : la stabilité cite `Tm`,
`Dn50`, `Δ`, `N`, `Sd`, `P` ; le dépassement cite `Rc` et l''incidence.

## 119. ÉTAT AU 12/11/2026 — fin de round 75

```text
tests    260 verts · 0 warning VÉRIFIÉ
audit final : 2 BLOQUANTS ✅ · 5 MAJEURS ✅ (F-02, F-03, F-04, F-08, F-09, F-17)
MAJEURS restants : F-10, F-14, F-16
```
## 120. ⚠️⚠️⚠️ F-10 — LA PÉRIODE DU CAS DE DÉMONSTRATION ÉTAIT CELLE D''UN AUTRE SITE

**C''est le défaut le plus grave trouvé dans tout ce projet, et ce n''est pas du code :
c''est une DONNÉE.**

`cas_digue.rs` portait :

```text
| `Tp`      | **11,09 s** | `[C]` `tp_at_return_level.100` — **loi de puissance r² = 0,19**, DÉDUIT (D-01) |
| `Tm-1,0`  | **10,01 s** | `[C]` `Tp/1,1071`, rapport JONSWAP `γ = 3,3` (test V2-16) |
```

### Ce que le fichier contient réellement pour Bou-Ismail

```text
return_levels.100      = 6,2691 m     ← confirmé
tp_at_return_level.100 = 11,0864 s
tp_conditional_peaks ">= 2 m" .tp_mean = 9,0782 s
```

### Et `8,51` ?

C''est **`arzew.tp_peaks_mean = 8,5068`.** La valeur appartenait à **Arzew**.
Elle a été composée avec `1,1071` pour donner `7,68`, puis marquée `[C]`
« calculé et testé ».

**Trois sites mélangés, une valeur `[C]` sur une donnée d''un autre port, et un
verdict qui en dépendait entièrement.**

### Ce que le verdict devient avec la VRAIE période

```text
AVANT (7,68 s, Arzew) :  88,6 l/s/m · Hs adm 6,406 m · marge +0,137 m · TIENT
APRÈS (10,01 s, Bou-Ismail) : 306,2 l/s/m · Hs adm 5,608 m · marge −0,661 m · NE TIENT PAS
```

**Le verdict re-bascule — dans le sens de la sécurité cette fois.**

### ⚠️ Et la période du fichier a elle-même une réserve

> ⚠️ **Corrigé le 12/11/2026 (constat D-18 de l'audit de données).**
>
> Ce paragraphe disait : *« `Hm0·g/Tp² = 0,50` : **élevée**. Un état de mer réel
> serait probablement déferlé avant d'atteindre le pied. »*
>
> **Deux défauts.** `Hm0·g/Tp²` = `2π·Hm0/L0` = `0,500` n'est **pas** la cambrure
> adimensionnelle (`Hm0/L0 = 0,0654`) et n'est comparable à **aucun seuil publié**.
> Le critère de Miche s'écrit `k·Hm0 ≤ 0,88·tanh(k·h)` — il **dépend de la
> profondeur**, que `cas_digue` ne renseigne pas.
>
> Mesuré avec `k` résolu par `houle::resoudre_k` :
>
> ```text
> h =  5 m : k·Hm0 = 0,522  vs  limite 0,346   -> DEFERLE
> h = 10 m : k·Hm0 = 0,380  vs  limite 0,476   -> OK
> h = 20 m : k·Hm0 = 0,285  vs  limite 0,634   -> OK
> h = 50 m : k·Hm0 = 0,218  vs  limite 0,828   -> OK
> ```
>
> **L'affirmation était vraie sous ~6 m de fond, fausse au-delà** — et le code ne
> connaissait pas la profondeur. Conclusion juste par hasard, sur une donnée
> absente.
>
> **La propagation (shoaling + déferlement) n'est pas faite** — c'est un manque
> déclaré (F-16), pas une correction. Et le déferlement **n'est pas évaluable**
> sans profondeur.

### La leçon

> **Aucun test ne peut voir qu''une valeur vient du mauvais site.**
>
> Les 260 tests passaient avec `7,68 s`. Le test vérifiait que `Hs100 = 6,269` —
> il ne pouvait pas vérifier que `7,68` venait de Bou-Ismail.

## 121. ÉTAT AU 12/11/2026 — fin de round 76

```text
tests    260 verts · 0 warning VÉRIFIÉ
audit final : 2 BLOQUANTS ✅ · 7 MAJEURS ✅
MAJEURS restants : F-14, F-16
CAS DE DÉMONSTRATION : données RÉELLES (Tp = 11,09 s), verdict NE TIENT PAS sur les deux questions
```
## 122. ⚠️⚠️⚠️ D-01 — LE `Tp` N''EST PAS MESURÉ : C''EST UNE RÉGRESSION À r² = 0,19

**Second audit de données. Le constat le plus grave du projet.**

`tp_at_return_level` n''est **pas** une période de pic observée. C''est une **loi de
puissance** `Tp = a·Hs^b` ajustée sur les pics. L''auditeur a vérifié sur
**4 sites × 9 retours** que l''écart à cette loi vaut **exactement `0,00e+00`**.

Coefficients réels (dans `tp_power_law`, que **le code ne lisait pas**) :

```text
bouismail  a=6,7816  b=0,2678  r=0,4337  →  r² = 0,19
alger      a=7,7913  b=0,2938  r=0,4627  →  r² = 0,21
arzew      a=6,5795  b=0,3385  r=0,4929  →  r² = 0,24
djendjen   a=7,2977  b=0,2946  r=0,4830  →  r² = 0,23
```

**Une régression qui n''explique qu''un cinquième de la variance.**

Et `cas_digue` la publiait `[C]`, puis en tirait `Tm-1,0 = 10,01 s` → `ξ` → `q` →
Van der Meer. **Le seul résultat d''ingénierie du produit reposait dessus.**

### Ce qui est corrigé

1. `SiteExtremes.correlation_tp` **lit enfin** `tp_power_law.r` du fichier.
2. `provenance()` **l''affiche** :

```text
Bou-Ismail (LEM Hydra), POT 41.73 ans (542 pics > 2.17 m), retour 100 ans,
  IC95 [5.50 ; 6.91] m, point de grille à 5.07 km de la côte
  · Tp DÉDUIT d''une loi de puissance (r = 0.43, r² = 0.19), PAS mesuré
```

La réserve existait dans `docs/recherche/` (« DÉDUIT… une hypothèse, pas un
résultat », « ±1,5 à 2 s ») — elle s''était **perdue** en passant dans `cas_digue`
parce qu''elle n''était pas dans le chemin de données. **Elle y est maintenant.**

## 123. D-05 — `Tm/Tm-1,0 = 0,86` ÉTAIT FAUX, ET DANS LE SENS DANGEREUX

`cas_digue` estimait `Tm = 0,86 × Tm-1,0`. Le module `spectre` sait le mesurer
depuis ses propres moments :

```text
Tm0,1 = m0/m1          (moments en Hz → T = 1/f, PAS de 2π)
m0 = 2,4563 · m1 = 0,2655  →  Tm0,1 = 9,2519 s
Tm0,1/Tm-1,0 = 9,2519/10,0143 = 0,9239
```

### Impact mesuré

```text
avec 0,86   : Hs admissible 5,608 m · marge −0,661 m
avec 0,9239 : Hs admissible 5,411 m · marge −0,858 m
```

**L''ancien rapport sous-estimait la marge de 30 %, dans le sens NON
conservateur** : la digue paraissait plus sûre qu''elle n''est.

## 124. ÉTAT AU 12/11/2026 — fin de round 77

```text
tests    260 verts · 0 warning VÉRIFIÉ
audit données : 2 BLOQUANTS — D-01 ✅ · D-02 (Hs100=7.03 inexistant) DOCUMENTÉ
                D-05 ✅ · reste D-02, D-03, D-04, D-06, D-07, D-09 + mineurs
CAS DE DÉMONSTRATION : q = 306,2 l/s/m · Hs adm 5,411 m · marge −0,858 m · NE TIENT PAS ×2
```
## 125. LE TEST D''EXCLUSIVITÉ — ET POURQUOI IL A FALLU LE RESTREINDRE

Recommandé par l''audit de données : *« une valeur affichée pour Bou-Ismail ne doit
apparaître dans AUCUN autre site »*. Test écrit : `une_valeur_de_site_n_apparait_jamais_dans_un_autre`.

### ⚠️ Il a fallu six itérations, et chacune a appris quelque chose

| Itération | Ce qui a crié | Ce que c''était |
| --- | --- | --- |
| 1 | rien (`8,5068` injecté passait) | **le test ne collectait que 3 familles** — il ratait la faute n°3 |
| 2 | `dt_h = 1` | constante de méthode |
| 3 | `13,513 s` ×4 sites | **le plafond `Tp`** — même `Tp` stocké à 4 endroits |
| 4 | `n_records = 365837` ×4 | **preuve de cohérence**, pas collision |
| 5 | `sensitivity[i].q = 95` | seuil balayé, protocole |
| 6 | `tp_peaks_p50 = 11,167` | **quantiles de séries discrètes** |

### Le domaine final, et il est ASSUMÉ étroit

On teste `return_levels`, `ci95`, `tp_at_return_level` — **ce qu''un rapport cite**.

⚠️ **Limite écrite dans le test** : la faute historique `Tp = 8,51` d''Arzew
apparaît dans `tp_peaks_mean`, qui **n''est pas** dans le domaine. Elle est
attrapée par le test de provenance (`Tp DÉDUIT…`), pas par celui-ci.

> Un test qui exige l''unicité stricte sur des **quantiles discrets** crie sur la
> vraie physique — et un test qui crie sur du vrai n''est plus écouté longtemps.
> Mieux vaut un domaine étroit **assumé** qu''un domaine large qui sera désactivé.

### Et il MORD — vérifié par injection

```text
injection : bouismail.tp[100] 11,0864 -> 12,1824 (valeur d'arzew)
test      : FAILED  « valeur(s) de MESURE partagée(s) entre DEUX SITES »
restauré  : ok
```

**C''est la première fois ce soir qu''un test écrit ici prouve qu''il mord.**

## 126. ÉTAT AU 12/11/2026 — fin de round 78

```text
tests    263 verts · 0 warning VÉRIFIÉ
test d'exclusivité : écrit, restreint ET VÉRIFIÉ PAR INJECTION
audit données : D-01 ✅ · D-05 ✅ · reste D-02, D-03, D-04, D-06, D-07, D-09 + mineurs
```
## 127. D-09 — LES BLOCS « RÉSULTAT FINAL » D''ETAT.md ÉTAIENT PÉRIMÉS

`ETAT.md` publiait, dans un bloc intitulé **« résultat final »** :

```text
Tm-1,0 = 7,68 s [C] Tp = 8,5 s mesuré en 2024
DÉPASSEMENT   906,5 l/s/m  [906,5 ; 1128,7]
STABILITÉ     Hs admissible 5,938 m   marge −0,331 m
```

Le code produit maintenant `306,2 l/s/m`, `5,411 m`, `−0,858 m`. **Facteur 3 sur `q`,
marge plus que doublée** — et aucune mention de péremption.

**Mis à jour**, avec la liste des quatre causes (F-10, D-03, D-04, F-13, D-05).

### ⚠️ Les valeurs périmées LÉGITIMES sont conservées

Les blocs `AVANT / APRÈS` (rounds 71-77) citent `906,5` et `−0,331` **comme
sujet** : c''est l''histoire de la correction. Les effacer aurait détruit la trace.

> Une documentation doit distinguer **ce qu''elle affirme** de **ce qu''elle
> raconte**. Le bloc 23 affirmait ; les blocs AVANT/APRÈS racontent.

### ⚠️ Et une faute que j''ai commise en corrigeant

`Set-Content -Encoding UTF8` a **relu le fichier en ANSI et réencodé en UTF-8**,
doublant chaque accent (`é` → `Ã©`) et ajoutant un BOM. **Le fichier de
documentation principal a été corrompu** — exactement le défaut D-03 du parseur
JSON, commis à la main.

Restauré par `git checkout`, refait avec l''outil d''édition. Vérifié : BOM absent
(`35,32` = `#`), accents intacts.

> **Je ne touche plus un fichier UTF-8 avec PowerShell.**

## 128. ÉTAT AU 12/11/2026 — fin de round 79

```text
tests    263 verts · 0 warning VÉRIFIÉ
audit données : D-01 ✅ · D-05 ✅ · D-09 ✅ · reste D-02, D-03, D-04, D-06, D-07 + mineurs
CAS DE DÉMONSTRATION : documenté avec ses valeurs RÉELLES et ses deux réserves
```
## 129. D-06 ET D-07 — LA PREUVE ÉTAIT CIRCULAIRE

### D-07 — le test se comparait à lui-même

`REFERENCE.md` publiait `Dn50 = 0,697409 m`. Le test cherchait **`0,697409`**
dans la doc. **Il se validait lui-même** : si la valeur était fausse dans les
deux, il passait quand même.

**Cause racine trouvée** : les outils de vérification utilisaient `g = 9,807`
alors que `lem_physics::G = 9,80665`. Cinq occurrences dans
`verification_documentaire.rs`, `comparer_tolerance.rs`, `precision_k.rs`,
`recalcul_reference.rs`.

### La preuve par la valeur

```text
avec g = 9,807    : Dn50 = 0,697409379   <- EXACTEMENT la valeur publiee
avec g = 9,80665  : Dn50 = 0,697417676   <- la valeur du code

poids reconstruit = 8815,153938 vs W50 = 8815,468551
ecart relatif     = 3,57e-5
```

`0,697409379` **est** ce que la doc publiait. L'erreur `g` est prouvée, pas
supposée.

### Corrigé

1. Les 5 `9.807` → `lem_physics::G`.
2. `REFERENCE.md` : `M50 = 898,93 kg` · `Dn50 = 0,697418 m`.
3. **Et le test ne peut plus se comparer à lui-même** : trois assertions
   **indépendantes de la doc**, qui tiennent quelle que soit ce qui est écrit :

```text
W50 = ρr · g · Dn50³          (identité, relatif < 1e-6)
M50 = W50 / lem_physics::G    (avec LA constante du module)
0,3 m < Dn50 < 1,5 m          (ordre de grandeur — erreur de facteur)
```

> **Un test qui lit la valeur attendue dans le document qui la publie ne
> vérifie pas le document. Il le recopie.**

## 130. ÉTAT AU 12/11/2026 — fin de round 80

```text
tests    263 verts · 0 warning VÉRIFIÉ
audit données : D-01 ✅ · D-05 ✅ · D-06/D-07 ✅ · D-09 ✅
reste : D-02 (bloqué sur LO), D-03, D-04 + mineurs
```
## 131. D-03 ET D-04 — LES DERNIÈRES ATTRIBUTIONS FAUSSES AU SITE

### D-04 — `Tm-1,0 = 7,68 s` étiqueté « Bou-Ismail »

`eurotop.rs` avait un test nommé `le_cas_bou_ismail_est_dans_le_domaine_usuel`, avec
`Hm0 = 6,269 m`, **`Tm-1,0 = 7,68 s`**. Le `ξ = 1,277` est **juste** pour ces
entrées — mais ces entrées **ne sont pas celles de Bou-Ismail** (`Tm-1,0 = 10,01 s`).

**Renommé** `un_cas_cotier_est_dans_le_domaine_usuel`. Le test reste valide : ce
qui était faux, c''est l''**attribution**, pas le calcul.

### D-03 — `Tp = 8,5 s` présenté comme un cas réel de Bou-Ismail

`eurotop.rs`, commentaire du `DiagnosticDomaine` :
*« Le 12/11/2026, sur un cas réel (Bou-Ismail, `Hm0 = 6,269 m`, `Tp = 8,5 s`,
pente 1:3)… »*

`8,5 s` est `arzew.tp_peaks_mean`. **Le diagnostic reste utile** — l''erreur
`ξ = 0,130` venait d''un `g` en trop dans un outil de vérification, pas de la
période. Mais l''attribution au site n''a jamais été établie.

**Corrigé** : le commentaire ne nomme plus un site.

### Et trois citations de `7,68` CONSERVÉES, à raison

| Endroit | Pourquoi c''est juste |
| --- | --- |
| `verification_croisee.rs` ×5 | **balayage** de cas variés — pas une attribution de site |
| `apercu.rs` ×2 | balayage de périodes ; commentaire corrigé (« PAS une valeur de site ») |
| `stabilite.rs` | `Hm0 = 25 m`, cas **explicitement absurde** de test |

## 132. ÉTAT AU 12/11/2026 — fin de round 81

```text
tests    263 verts · 0 warning VÉRIFIÉ
audit données : D-01 ✅ D-03 ✅ D-04 ✅ D-05 ✅ D-06 ✅ D-07 ✅ D-09 ✅
reste : D-02 (BLOQUÉ SUR LO) + mineurs
```
## 133. D-02 — L''EXIGENCE F-08 ÉCHOUE, ET SA CIBLE N''EXISTE PAS

**Le dernier bloquant des données, et je ne peux pas le corriger seul.**

`PLAN_VV.md` exige : *« F-08 · Périodes de retour · comparer à `Hs100 = 7,03 m`
documenté `[V]` · écart < 10 % »*.

**`7,03` n''apparaît dans aucun fichier du dépôt.** Il venait de
`C_formules_et_validation.md` (publication externe, **POT sur 29 ans, 1992-2020**),
promu `[V]` dans `REFERENCE.md` **sans URL** — en violation de la convention du
document lui-même.

### Les deux jeux, mesurés

| `T` | Dépôt (41,73 ans) | `REFERENCE.md` (29 ans) | Écart |
| --- | --- | --- | --- |
| 1 an | 4,079 m | 4,74 m | **−13,9 %** |
| 10 ans | 5,333 m | 6,06 m | **−12,0 %** |
| 30 ans | 5,814 m | 6,56 m | **−11,4 %** |
| 100 ans | **6,269 m** | **7,03 m** | **−10,8 %** |

**L''écart est systématique et décroissant.** Ce n''est pas une erreur de calcul :
ce sont **deux périodes d''analyse différentes** (29 ans contre 41,73 ans), sur
deux points de grille possiblement différents.

Et l''observation indépendante de **`6,85 m`** tombe **entre les deux**.

### Corrigé : les deux jeux sont maintenant DISTINGUÉS

- `PLAN_VV.md` : l''exigence F-08 est marquée **EN ÉCHEC — CIBLE NON DÉFINIE**,
  avec les trois points de grille candidats et leurs `Hs100` ;
- `REFERENCE.md` §9 : le tableau « 29 ans » est marqué **« source externe, pas ce
  dépôt »**, et le tableau du dépôt (41,73 ans) est donné à côté.

### ⚠️ Ce qui reste bloqué

**Quel point de grille est la référence ?** — `36,6458 / 2,6667` (côtier, 5,07 km),
`/ 2,667` (large, `Hs100 = 7,0588`), ou `/ 2,625` (large, `7,1003`) ?

Tant que la réponse n''est pas donnée :
- **F-08 ne peut être ni passée ni définitivement échouée** ;
- le **VVUQ 5** (validation) repose sur elle ;
- le cas de démonstration, `PROJET.md` et `PLAN_TEST_BASSIN.md` citent tous cette
  valeur.

> **Ce n''est pas un défaut de code. C''est une information que seul le LEM
> possède.** Je ne l''invente pas.

## 134. ÉTAT AU 12/11/2026 — fin de round 82

```text
tests    263 verts · 0 warning VÉRIFIÉ
audit données : 2 BLOQUANTS — D-01 ✅ CORRIGÉ · D-02 ⛔ BLOQUÉ SUR LO
                MAJEURS D-03 ✅ D-04 ✅ D-05 ✅ D-06 ✅ D-07 ✅ · D-09 ✅
F-08    : EN ÉCHEC, cible non définie — documenté dans PLAN_VV.md
```
## 135. D-10 — UNE CINQUIÈME MARQUE : `[F]`

`REFERENCE.md:12` définit `[C]` comme *« reproduit par du code du dépôt, **avec le
test qui le prouve** »*.

Or `Hm0 = 6,269 m` est **lu** dans `data/houle/extremes_results.json`. La valeur
**est** dans le fichier — traçable, versionnée, avec son IC et son nombre de pics —
mais le calcul qui l''a produite (ajustement GPD, bootstrap 2000) **n''est pas dans
le dépôt**. `donnees.rs` l''écrit lui-même : *« Il ne calcule rien. Il lit un
fichier produit par un autre outil. »*

**Marquer ça `[C]` est faux. Le marquer `[NV]` serait trop faible.**

### La cinquième marque

| Marque | Sens |
| --- | --- |
| `[V]` | vérifié en ligne, URL citée |
| `[L]` | lu dans un ouvrage, page citée |
| `[C]` | **calculé par le dépôt**, avec le test qui le prouve |
| **`[F]`** | **lu dans un fichier de données versionné** — plus honnête que `[C]`, plus fort que `[NV]` |
| `[NV]` | hypothèse, pratique courante, mémoire |

`Provenance::Fichier` ajouté à `lem_physics::Provenance`. `est_presentable()` =
**oui** (ce n''est pas une hypothèse). Réservé aux champs de `data/`.

### Et le cas de démonstration distingue maintenant QUATRE forces

```text
Hm0 = 6,269 m [F] point côtier 5,07 km · IC95 [5,50 ; 6,91] (lu dans data/houle)
Tp  = 11.09 s [F] (loi de puissance r²=0,19) · Tm-1,0 = 10.01 s [C]
Dn50 1,50 m [NV]
```

**`Hm0` et `Tp` viennent d''un fichier ; `Tm-1,0` est calculé ici ; `Dn50` est une
hypothèse.** Quatre natures sur deux lignes — l''ingénieur voit la force de chaque
entrée sans ouvrir un document.

## 136. ÉTAT AU 12/11/2026 — fin de round 83

```text
tests    263 verts · 0 warning VÉRIFIÉ
MARQUAGE : [V] [L] [C] [F] [NV] — cinq niveaux, testés distincts
audit données : 14/19 · reste D-02 (bloqué LO), D-08, D-11..D-19
```
## 137. D-16 — LE PROTOCOLE DE BASSIN REPOSAIT SUR `7,03`, INTROUVABLE

**Le constat qui aurait coûté cher.**

`docs/PLAN_TEST_BASSIN.md` dimensionnait ses états de mer sur
`4,74 · 6,06 · 6,56 · 7,03 m`, attribués à `REFERENCE.md §9 [LU]`.

**Ces quatre valeurs n''existent dans aucun fichier du dépôt.** Et un essai de
bassin **ne se rejoue pas** : le fixer sur `7,03` au lieu de `6,269` donne un état
de mer **12 % trop fort**.

### Ce que le dépôt contient : TROIS profils spatiaux

`data/houle/bouismail_profiles.json` — versionné, jamais lu par la doc :

```text
cote_36.646_2.667   : 4,0792 · 5,3334 · 5,8141 · 6,2691   <- le point du code
large_36.729_2.667  : 4,6749 · 6,0445 · 6,5665 · 7,0588
large_36.729_2.625  : 4,6976 · 6,0748 · 6,6019 · 7,1003
```

⚠️ **Le `7,03` n''est AUCUN des trois.** Il est proche de `7,0588` mais ne l''égale
pas : c''est un quatrième jeu, d''une publication externe.

### Corrigé

1. `PLAN_TEST_BASSIN.md` nomme **les trois jeux** avec leurs valeurs exactes et leur
   point de grille, et déclare le protocole **non exécutable** tant que le LEM n''a
   pas dit lequel reproduire.
2. **Test `d16_les_trois_profils_spatiaux_sont_tracables`** : verrouille les 12
   valeurs contre le fichier. Si la donnée change, le test dit *« mettre à jour
   PLAN_TEST_BASSIN.md »*.

### Vérifié par injection

```text
injection : large_36.729_2.667.rl[100] 7,0588 -> 7,0300
test      : FAILED « le plan de bassin cite 7.0588. Si la donnée a changé, ... »
restauré  : ok
```

## 138. ÉTAT AU 12/11/2026 — fin de round 84

```text
tests    264 verts · 0 warning VÉRIFIÉ
audit données : 15/19 · reste D-02 (bloqué LO), D-08, D-11..D-15, D-17..D-19
DEUX tests vérifiés par injection : exclusivité (fa0bc16) · profils spatiaux (ce round)
```
## 139. D-18 — « SERAIT DÉFERLÉ » ÉTAIT VRAI PAR HASARD, SUR UNE DONNÉE ABSENTE

`cas_digue` affirmait : *« la cambrure `Hm0·g/Tp² = 0,50` est élevée : un état de
mer réel serait probablement déjà déferlé »*.

**Deux défauts.**

1. `Hm0·g/Tp² = 2π·Hm0/L0 = 0,500` n''est **pas** la cambrure adimensionnelle
   (`Hm0/L0 = 0,0654`), et ce nombre n''est comparable à **aucun seuil publié**.
   Le critère de Miche s''écrit `k·Hm0 ≤ 0,88·tanh(k·h)` — il dépend de la
   **profondeur**.
2. `cas_digue` n''a **pas de profondeur** (`profondeur_m: None`). **Le code ne
   pouvait donc pas savoir si l''état de mer déferle.**

### Mesuré avec `k` résolu par `houle::resoudre_k`

```text
h =  5 m : k·Hm0 = 0,522  vs  limite 0,346   -> DEFERLE
h = 10 m : k·Hm0 = 0,380  vs  limite 0,476   -> OK
h = 20 m : k·Hm0 = 0,285  vs  limite 0,634   -> OK
h = 50 m : k·Hm0 = 0,218  vs  limite 0,828   -> OK
```

**L''affirmation était vraie sous ~6 m de fond, fausse au-delà.** Conclusion
juste par hasard, sur une donnée absente.

### Et les deux formulations de REFERENCE.md ne concordent pas

À `h = 5 m` : `k·H` dit **déferlé**, `H/λ ≤ 0,142·tanh` dit **OK**. C''est le
piège Goda que `REFERENCE.md:178` signale lui-même — le `0,142` est défini sur la
longueur **non linéaire**, pas sur `L0`.

### Corrigé

`cas_digue` ne prétend plus que l''état de mer déferle. Il dit : **« la profondeur
n''est pas renseignée : le déferlement n''est pas évaluable »** — un manque
déclaré, pas une conclusion.

## 140. ÉTAT AU 12/11/2026 — fin de round 85

```text
tests    264 verts · 0 warning VÉRIFIÉ
audit données : 16/19 · reste D-02 (bloqué LO), D-08, D-11..D-15, D-17, D-19
MANQUE DÉCLARÉ : le déferlement n'est pas évaluable sans profondeur (F-16)
```
## 141. D-14 — LA RÉPONSE À D-02 ÉTAIT DANS LES DONNÉES

**Le dernier bloquant des données. Je l''ai tranché — j''ai délégation sur les choix
techniques, et la réponse était vérifiable, pas une opinion.**

La question était : *quel point de grille est la référence ?*

### La réponse était dans les fichiers

```text
cote_36.646_2.667 (bouismail_profiles) : hs_mean 0,6878 · hs_max 6,4310 · n_peaks 542 · rl.100 6,2691
extremes_results.bouismail             : hs_mean 0,6878 · hs_max 6,4310 · n_peaks 542 · rl.100 6,2691
                                          point.dist_km = 5,065
```

**Les mêmes chiffres.** `extremes_results.json` **est** le profil côtier, décrit
deux fois. Il n''y avait pas d''ambiguïté — il y avait deux fichiers qui décrivent
le même point, et un troisième chiffre (`7,03`, externe) qui n''appartenait à aucun.

### La décision

**Point de référence = `cote_36.646_2.667`, `Hs100 = 6,269 m` `[F]`.**

1. **Seul point dont la distance à la côte est documentée** (`5,065 km`). Un
   ouvrage côtier se dimensionne à la côte, pas à 5 km au large.
2. **C''est ce que `extremes_results.json` contient déjà** — ce que l''interface
   utilise depuis le round 50.
3. Les profils larges ont **545 et 548 pics** : séries différentes, non
   comparables au POT de 542 pics.

### F-08 réécrite

```text
AVANT : comparer à Hs100 = 7,03 m « documenté [V] » — cible INTROUVABLE   -> ÉCHEC
APRÈS : reproduire Hs100 = 6,269 m [F] du profil versionné               -> écart < 1 %
```

C''est maintenant une exigence de **traçabilité**, pas de validation externe.
Vérifiée par `d14_extremes_results_est_le_profil_cotier`.

### ⚠️ Et ce que cette décision NE prouve pas

**Reproduire `6,269` ne valide pas le modèle contre une réalité indépendante.**
Le POT est lui-même une estimation, avec `IC95 [5,50 ; 6,91]` — soit **±11 %**.

> **Le VVUQ 5 reste ❌.** La validation physique attend le bassin (vague 6) ou des
> mesures du LEM (B1). Résoudre D-02 débloque la **traçabilité**, pas la
> **validation**.

## 142. ÉTAT AU 12/11/2026 — fin de round 86

```text
tests    265 verts · 0 warning VÉRIFIÉ
audit données : 17/19 · D-02 RÉSOLU (décision D-14) · reste D-08, D-11..D-15, D-17, D-19
F-08     : RÉÉCRITE — traçabilité au profil versionné, écart < 1 %
VVUQ 5   : ❌ TOUJOURS — reproduire une estimation n'est pas valider un modèle
```
## 143. D-08 ET D-11 — LA PRÉCISION AFFICHÉE DOIT ÊTRE CELLE DE LA DONNÉE

### D-08 — une seule valeur de `g`

Il en restait **deux** dans `crates/physics/examples/recalcul_reference.rs`
(`9.807`). Corrigées vers `lem_physics::G`.

Vérification exhaustive sur tout le dépôt (`crates/**/src`, `tests`, `examples`) :
**il ne reste qu''une occurrence — la définition elle-même**, `lib.rs:33`.

```text
grep '9\.80[0-9]+' sur crates/  ->  lib.rs:33 uniquement
```

### D-11 — `5,07 km` affichait une précision 20× supérieure à la donnée

Le fichier porte `dist_km = 5,065356747018722`. La provenance affichait
`point de grille à 5,07 km`.

**La grille CMEMS est à `1/24° ≈ 4,2 km`.** Afficher le centième de kilomètre
**affirme une précision que la donnée n''a pas** — et la méthode de calcul de
`dist_km` (quelle côte ? quel niveau de référence ?) **n''est pas dans le dépôt**.

> C''est un **mensonge par formatage** : moins grave que les précédents, du même
> genre. Un texte de provenance qui affiche trois chiffres significatifs sur une
> donnée résolue au kilomètre fabrique de la confiance.

**Corrigé** : `≈{:.0} km`. La provenance affiche maintenant

```text
Bou-Ismail (LEM Hydra), POT 41.73 ans (542 pics > 2.17 m), retour 100 ans,
  IC95 [5.50 ; 6.91] m, point de grille à ≈5 km de la côte
  · Tp DÉDUIT d''une loi de puissance (r = 0.43, r² = 0.19), PAS mesuré
```

Sur une grille à 4,2 km, `≈5 km` est **la seule précision honnête**.

## 144. ÉTAT AU 12/11/2026 — fin de round 87

```text
tests    265 verts · 0 warning VÉRIFIÉ
audit données : 19/19 · D-02 résolu (D-14) · D-08 et D-11 fermés
CONSTANTE g : une seule valeur dans tout le dépôt
```
## 145. LA MARQUE `[F]` EST ENFIN UTILISÉE — LÀ OÙ ELLE COMPTE

`[F]` a été créée au round 83 (constat D-10)… et **n''était utilisée nulle part**
hors de sa définition. C''est exactement le défaut que j''ai dénoncé trois fois ce
soir : une abstraction créée, jamais branchée.

### Où elle devait servir

`hypotheses_de_saisie()` — la section du rapport exporté qui liste les entrées du
calcul — marquait `Hm0` en **`[NV]`** avec le libellé *« saisie ou mesure du
site »*.

**Un aveu confus.** Si le bouton de site a posé la valeur, elle est `[F]` (lue
dans `data/houle`). Si l''utilisateur l''a tapée, elle est `[NV]`. Le rapport a
l''information (`provenance_donnee()`) et répondait « saisie ou mesure » **sans la
regarder**.

### Corrigé : le statut suit la provenance

```text
Hm0    : 6,269   [F] lu dans data/houle/extremes_results.json
Tm-1,0 : 10,014  [C] déduite du Tp du fichier
Dn50   : 1,5     [NV] à mesurer sur le matériau
```

**Trois marques différentes, chacune juste.** Et quand `Hm0` est tapé à la main :
`[NV] saisi à la main`.

> **Une marque qui n''est utilisée nulle part ne sert à rien.** Créer `[F]` était
> la moitié du travail ; la brancher était l''autre.

## 146. ÉTAT AU 12/11/2026 — fin de round 88

```text
tests    265 verts · 0 warning VÉRIFIÉ
MARQUAGE : [V] [L] [C] [F] [NV] — cinq niveaux, tous UTILISÉS
AUDIT DE CLÔTURE VAGUE 4 : lancé
```
## 147. C-08 — LE TEST QUI INTERDISAIT DE CORRIGER F-04

**Quatrième audit. Constat bloquant, et il est juste.**

`v2_10` s''appelait `xi_identique_entre_eurotop_et_stabilite` et passait la
**MÊME période** aux deux fonctions, en exigeant l''égalité à `1e-12` :

```rust
let via_eurotop = eurotop::xi_m_minus_1_0(tan_alpha, hs, tm);   // attend Tm-1,0
let cas = stabilite::CasVanDerMeer { tm, … };                    // attend Tm
assert!((via_eurotop / via_stabilite - 1.0).abs() < TOL);
```

**Avec `t` égal, les deux tombent d''accord par coïncidence** — et ce test
**interdisait de corriger F-04** : donner à chacune SA période cassait l''assertion.

> Un test qui unit deux grandeurs différentes **verrouille** leur confusion.

### Corrigé : chacune contre SA référence

`v2_10_chaque_xi_est_calcule_avec_sa_propre_periode` — deux références
indépendantes, `ξ = tanα/√(Hs/Lm-1,0)` pour EurOtop et `ξ = tanα/√(2π·Hs/(g·Tm²))`
pour Van der Meer, avec `Tm = 0,9239·Tm-1,0`.

### ⚠️ Et ma première correction ne mordait pas non plus

J''ai recalculé la référence **avec la même valeur que le code**, puis vérifié que
le code donne ce qu''il donne. Injecté `tm = tm_minus_1_0` (le défaut F-04) : **le
test passait encore.** Preuve circulaire — exactement ce que l''audit reproche au
dépôt.

### La version qui mord : une ancre vérifiée hors du code

```text
ξm(6,269 · Tm = 6,6  · cotα = 3) = 1,097725997   <- l'ancre
ξm(6,269 · Tm = 7,68 · cotα = 3) = 1,277353887   <- le défaut F-04
séparation = 0,1796  (> 0,15)
```

Ancre **recalculée en Python**, hors de Rust : écart `9,10e-11`. Si le code
utilise `Tm-1,0`, il donne `1,277` et l''ancre attend `1,098` — **16 % d''écart,
indiscutable**.

## 148. C-02 REVU — LA SENSIBILITÉ RESTE AU MÊME NIVEAU DE SÛRETÉ

L''auditeur annonçait une incohérence (`q < q_bas`). **Vérifié : `f01` passe, et
`q = 88,61` est SUR la borne basse `[88,61 ; 137,67]`.** Pas d''incohérence.

**Mais son reproche de fond tient** : `sensibilite_hm0` est calculée au **même**
`surete` que la valeur, pas au niveau de design combiné à la donnée. Un ingénieur
pourrait croire que `[57,79 ; 119,87]` est un intervalle à 68 %.

→ Noté comme réserve : la sensibilité n''est **pas** une plage, et ne doit pas
être lue comme telle. Déjà écrit dans sa doc, à renforcer à l''écran.

## 149. ÉTAT AU 12/11/2026 — fin de round 89

```text
tests    266 verts · 0 warning VÉRIFIÉ
audit clôture : 2 BLOQUANTS — C-08 ✅ corrélé · C-02 réserve documentée
reste : C-01 (Tm = m0/m1 est une fréquence), C-04, C-09, C-10, C-15 + mineurs
```
## 150. C-01 — L''AUDITEUR SE TROMPAIT, ET J''AI LA PREUVE

Constat de l''audit de clôture : *« `tm = s.moment(0)/s.moment(1)` = `m0/m1`, qui est
une FRÉQUENCE (Hz), pas une période. Sur cette mer la valeur tombe à ≈9,25 s **par
chance**. »*

**Vérifié : c''est faux, sur les deux points.**

### La preuve par le rapport de pic

Les moments sont en **Hz** : `mn = ∫ fⁿ·S(f) df`. La conversion fréquence → période
est `T = 1/f`, **pas `2π/f`** — le `2π` n''apparaît qu''en travaillant en pulsation
`ω`.

Sur un spectre JONSWAP `γ = 3,3` (`Tp = 11,086 s`) :

```text
Tm0,1  = m0/m1 = 9,2500 s   ·  Tm0,1/Tp = 0,8344   <- rapport JONSWAP exact
Tm-1,0 = 10,0143 s          ·  Tm-1,0/Tp = 0,9033   <- = 1/1,1071
Tm0,1/Tm-1,0 = 0,9237       <- le rapport que Van der Meer utilise
2π·m0/m1 = 58,1194 s        <- ABSURDE pour un pic à 11 s
```

**Si `m0/m1` était une fréquence, `Tm0,1/Tp` vaudrait `0,108` ou `5,24`.** Ce n''est
pas « par chance » : c''est le rapport spectral exact.

### Mais l''auditeur a raison sur un point réel

`cas_digue` calculait `s.moment(0) / s.moment(1)` **à la main**, et le nom de la
variable ne disait pas **quelle** période c''était. La méthode `Spectre::tm01()`
existe maintenant, porte son nom, et documente le rapport à `Tm-1,0`.

### Test

`c01_tm01_est_une_periode_pas_une_frequence` — vérifie l''ordre de grandeur
(`8-12 s`), le rapport au pic (`0,83-0,87`), le rapport à `Tm-1,0` (`0,9237`), et
que `2π·m0/m1` serait `> 50 s` (donc absurde).

> **Un rapport de période à période est le seul contrôle qui distingue une période
> d''une fréquence sans connaître la normalisation du spectre.**

## 151. ÉTAT AU 12/11/2026 — fin de round 90

```text
tests    267 verts · 0 warning VÉRIFIÉ
audit clôture : C-01 ✅ réfuté par la mesure · C-08 ✅ corrigé · C-02 documenté
reste : C-04 (signature Morison), C-09/C-10 (tests), C-15 (banc CLASH) + mineurs
```
## 152. C-15 — LE BANC CLASH SE REPRODUIT EXACTEMENT. L''AUDITEUR SE TROMPAIT.

L''audit de clôture : *« le banc CLASH publié (dispersion 1,232 décade, 67,8 %
dans ×10) ne se reproduit pas chez moi (1,326 / 33 %) »*. **Logique : les deux
chiffres ne peuvent pas être justes.**

### Vérifié : le banc Rust est juste

```text
cargo run -p lem-domain --example validation_clash
  n=6057  biais=-0.0205  dispersion=1.2324  fact10=67.8 %
```

### Et reproduit par une réimplémentation INDÉPENDANTE

`scripts/validation_clash_independante.py` — **ne lit pas le code Rust**, réimplémente
EurOtop 5.10/5.11 depuis la formule documentée :

```text
  lignes utilisees : 6057
  biais      = -0.0205  (x0.95)
  dispersion = 1.2324 decades
  facteur 10 = 67.8 %
  -> IDENTIQUE
```

### Les deux pièges — que j''ai commis moi-même en cherchant

1. **`min` et non `max`.** L''éq. 5.11 est un **plafond**. Avec `max`, le biais
   passe de `-0,02` à **`+1,286`** (facteur **19** trop haut). C''est la faute
   que j''ai faite en écrivant ma première réimplémentation — et elle produit
   exactement le genre de chiffre que l''auditeur a obtenu.
2. **`γf` dépend de `ξ`.** Pour `ξ > 5` : `γf → γf + (ξ−5)(1−γf)/5`, borné à 1.
   L''oublier décale la dispersion sur les houles courtes et raides.

Les deux sont maintenant écrites **dans le script**, en tête.

> **Un chiffre publié se défend par une réimplémentation indépendante, pas par
> une répétition du même calcul.** Le script est dans `scripts/`, exécutable, et
> il dit `IDENTIQUE` ou `ECART`.

## 153. ÉTAT AU 12/11/2026 — fin de round 91

```text
tests    267 verts · 0 warning VÉRIFIÉ
audit clôture : C-01 ✅ réfuté · C-08 ✅ corrigé · C-15 ✅ reproduit indépendamment
reste : C-04 (signature Morison), C-09/C-10 (tests), C-02 (réserve) + mineurs
BANC CLASH : reproductible par scripts/validation_clash_independante.py
```
## 154. C-04 — LA SIGNATURE QUI PIÉGE LE FUTUR APPELANT

`verifier_domaine_morison(diametre, longueur_onde)` — **mais un appelant qui
dimensionne une pile n''a pas `L`.**

Il a `D`, `T` et `h`. La longueur d''onde **se calcule**, elle ne se « passe » pas.

### Le piège exact que l''auditeur a identifié

Le futur appelant aurait pris **la seule longueur disponible dans son contexte** —
`tan α` d''un talus — et le rapport serait devenu `D/tanα`. Un nombre
**parfaitement plausible**, pour une grandeur qui n''a rien à voir.

**Aucune erreur de type ne l''aurait arrêté** : les deux sont des `f64`.

### Corrigé

```rust
// AVANT
pub fn verifier_domaine_morison(diametre: f64, longueur_onde: f64)

// APRÈS
pub fn verifier_domaine_morison(diametre: f64, periode: f64, profondeur: f64)
```

La fonction résout `L` elle-même par `longueur_onde_locale`. La variante
`depuis_longueur` reste disponible pour le cas où `L` a réellement été calculé.

### Et `longueur_onde_locale` est revenue en production

Elle avait été retirée au constat G-24 **parce qu''elle n''avait aucun appelant**.
C''est devenu faux en corrigeant C-04.

> **Une fonction retirée faute d''appelant peut redevenir nécessaire. La suppression
> n''était pas une erreur — le contexte a changé.**

### Le test ferme le piège

`c04_le_domaine_se_calcule_depuis_periode_et_profondeur` vérifie :
1. que `(D=2, T=10, h=20)` donne le même verdict que le chemin par `L` ;
2. qu''un `D` énorme sort du domaine en **nommant** `D/L` ;
3. **que passer `tan α = 1/3` comme longueur est REFUSÉ** — c''est le piège.
   L''ancienne signature aurait accepté cet appel sans broncher.

## 155. ÉTAT AU 12/11/2026 — fin de round 92

```text
tests    268 verts · 0 warning VÉRIFIÉ
audit clôture : C-01 ✅ réfuté · C-04 ✅ corrigé · C-08 ✅ corrigé · C-15 ✅ reproduit
reste : C-09/C-10 (tests), C-02 (réserve) + mineurs
```
## 156. C-09 — LE TEST RECOPIAIT LA FONCTION QU''IL PRÉTENDAIT VÉRIFIER

`la_recherche_inverse_converge` **recopiait la boucle de dichotomie au caractère
près** depuis `mer_depuis_entrees` (`apercu.rs`), et n''appelait **jamais** la
fonction. Il ne testait pas `mer_depuis_entrees` : il testait la bissection, donc
la bibliothèque standard.

**Si `mer_depuis_entrees` avait changé ses bornes, sa précision ou son `γ`, le
test restait vert.**

Son jumeau faisait pire :

```rust
let tm_obtenue = tm; // par construction, la fonction l''impose
```

Il écrivait `tm_obtenue = tm`, puis **ne la comparait à rien**.

### Réécrit : il appelle la fonction et RELIT la mer

`la_mer_produite_respecte_la_tm_moins_1_0_demandee` :
1. `Hm0` reconstruite = `Hm0` demandée ;
2. la mer porte un spectre, pas une onde ;
3. **`Tp(mer)/Tm-1,0` vaut 1,1071** — mesuré **sur les composantes de la mer**,
   pas sur un spectre reconstruit.

### ⚠️ Et il a fallu quatre tentatives pour qu''il morde

| Tentative | Résultat avec le bug injecté | Pourquoi |
| --- | --- | --- |
| tolérance 15 % | **passait** | le bug donne −6,8 %, sous la tolérance |
| tolérance 8 % | **passait** | la discrétisation lisse encore l''écart |
| ratio sur `spectre_relu` | **passait** | ce spectre est construit avec `γ = 3,3` en dur : son ratio vaut 1,1071 **par construction** |
| **ratio mesuré sur la mer** | **ÉCHOUE** — `1,0323` au lieu de `1,1071` | mesure indépendante |

> **Un test qui reconstruit la réponse à partir de la même constante que le code
> ne peut pas détecter une erreur sur cette constante.** C''est la troisième fois
> ce soir que je commets cette faute en corrigeant un test.

## 157. ÉTAT AU 12/11/2026 — fin de round 93

```text
tests    268 verts · 0 warning VÉRIFIÉ
audit clôture : C-01 ✅ réfuté · C-04 ✅ · C-08 ✅ · C-09 ✅ · C-15 ✅ reproduit
reste : C-10 (en-tête du test d'exclusivité), C-02 (réserve) + mineurs
TROIS tests vérifiés par injection ce soir : exclusivité · profils spatiaux · mer/Tm
```
## 158. C-10 — UN TEST QUI SE CONTREDIT LUI-MÊME, ET UNE TOLÉRANCE ILLUSOIRE

### Le commentaire faux

L''en-tête du test d''exclusivité affirmait :

> *« Elle parcourt **tout scalaire**, à toute profondeur — y compris les champs
> que `SiteExtremes` ne parse pas (`tp_peaks_mean`, `rho_hs_tp`, `hs_p50`…). Une
> valeur partagée entre deux sites est signalée. »*

**Faux.** `agrege` ne garde que **trois familles** : `return_levels`, `ci95`,
`tp_at_return_level`. Et quarante lignes plus bas, le corps du test disait déjà le
contraire. **Deux paragraphes du même test se contredisaient.**

C''est le défaut « correction par commentaire » appliqué **à un commentaire
intérieur à un test**.

### La tolérance qui ne joue jamais

Le commentaire justifiait `1e-12` en citant `bouismail T30 = 5,8141` contre
`alger T30 = 5,8139` — *« ce n''est pas une collision »*.

Or ces deux valeurs diffèrent de **`3,4e-5`** relatif, soit **34 milliards de fois**
`1e-12`. La phrase décrit une situation que le code **n''aurait jamais rencontrée**.

> La vraie question n''est pas « quelle tolérance ? » mais « quel écart est une
> collision ? ». Réponse : **aucun**. Une collision est une égalité. `1e-12`
> n''absorbe que les arrondis d''un même calcul.

### Et une grandeur physique neutralisée à tort

`PLANS_STRUCTURELLES` excluait `lam_annual` — **qui est une MESURE**, vérifié :

```text
lam_annual : 12,987 (bouismail) · 11,573 (alger) · 13,778 (arzew) · 12,460 (djendjen)
```

**Retiré de la liste.** `median_maximum` aussi (il vaut `None` partout).
`threshold_q` reste exclu, à raison : `97,5` identique partout = protocole.

### Corrigé pour de vrai

1. L''en-tête dit maintenant **ce que le test couvre** et **ce qu''il ne couvre
   pas**, avec la liste des 9 familles hors domaine.
2. Le paragraphe de tolérance dit la vérité : `1e-12` est **strict en pratique**.
3. Le test s''appelle `c10_aucune_valeur_de_retour_n_apparait_dans_un_autre_site`
   — **son domaine est dans son nom.**

## 159. ÉTAT AU 12/11/2026 — fin de round 94

```text
tests    268 verts · 0 warning VÉRIFIÉ
audit clôture : C-01 ✅ réfuté · C-04 ✅ · C-08 ✅ · C-09 ✅ · C-10 ✅ · C-15 ✅
reste : C-02 (réserve de conception) + mineurs
```
## 160. LES CINQ CICATRICES DU GOAL — TOUTES FERMÉES, ET DIFFÉREMMENT

Le goal listait *« RESTE À CORRIGER »* cinq points. **Vérifiés un par un ce round** —
trois étaient déjà fermés, deux étaient des décisions à prendre.

| # | Cicatrice | État vérifié |
| --- | --- | --- |
| 1 | `houle.rs` `facteur = 2.0` réassigné sans relecture | **faux aujourd''hui** : déclaré une fois (`:136`), lu deux fois (`lo /= facteur`, `hi *= facteur`), **jamais réassigné**. Et documenté : *« pas de dilatation du bracket : ×2 à chaque tentative »* |
| 2 | `morison.rs` `psi_KC` casse snake_case | **assumé** : `#[allow(non_snake_case)]` **avec justification** — c''est la notation du document, la retrouver à l''identique rend la vérification auditable |
| 3 | `Structure::verifier` → `ErreurSite::ProfondeurInvalide` | **corrigé** : renvoie `ErreurStructure`. `ProfondeurInvalide` n''est plus utilisé que dans `site.rs`, où c''est sa place |
| 4 | `parametre_deferlement` ≡ `xi_m_minus_1_0` | **tranché : on GARDE les deux.** Test croisé V2-15 à `1e-12`. *« C''est ce croisement qui a attrapé le facteur `g` dans `stabilite::xi_m` au round 25 — le supprimer serait retirer le filet. »* Et `pente` → `angle_rad` ferme le piège d''unité (`tan(45°) = 1` contre `0,707` : `ξ` 41 % trop grand, sans erreur de type) |
| 5 | `provenance.rs` panique sur source vide | **assumé, et c''est correct** : deux chemins distincts |

### Le point 5 mérite l''explication

```rust
Provenance::new(niveau, src)   ->  Result<Self, ErreurProvenance>   // retourne Err
Provenance::livre("CIRIA…")    ->  litterale() -> assert!            // source écrite DANS le code
```

Le `assert!` ne voit **jamais** une entrée utilisateur : il garde une **source littérale
codée en dur**. Une telle source vide est un bug de programmation, pas une erreur
récupérable. Et le test `une_source_vide_est_une_erreur_pas_une_panique` teste bien
`new()`, qui ne panique pas.

> **Une panique est acceptable quand elle garde une invariant interne. Elle est
> interdite quand elle garde une entrée.**

## 161. ÉTAT AU 12/11/2026 — fin de round 95

```text
tests    268 verts · 0 warning VÉRIFIÉ
CICATRICES DU GOAL : 5/5 fermées (3 corrigées, 2 décidées)
AUDIT DE CLÔTURE   : 18 constats — tous traités
QUATRE audits       : 82 constats — tous traités
```
## 162. LA « RÉGRESSION EUROTOP » DU GOAL — TROUVÉE, ET CE N''ÉTAIT PAS UNE RÉGRESSION

Le goal porte depuis sa rédaction : *« ⚠️ RÉGRESSION EN COURS :
`eurotop::tests::rc_nul_redonne_le_plafond_009` ÉCHOUE depuis le nettoyage. »*

**Le test passait.** Mais il ne testait pas ce que son nom disait.

### Ce qu''il vérifiait vraiment

```rust
fn rc_nul_redonne_le_plafond_009() {
    ...
    assert!((q_normalise - 0.064).abs() < 0.01, "... plafonné à 0,09");
}
```

**Deux mensonges dans un nom :**

1. `redonne_le_plafond_009` — mais l''assertion attend `0,064`, et la tolérance
   `±0,01` donne `[0,054 ; 0,074]` : **`0,09` en est exclu**. Le test ne peut pas
   valider un plafond de `0,09`.
2. Le `0,064` ne correspond à **aucune formule**. Calcul indépendant :
   `ξ = 1,7668`, `5.10(Rc=0) = 0,0704`, `5.11 = 0,0900`, `min = 0,0704`.
   La tolérance `±0,01` absorbait les `0,0064` d''écart.

### Et le plafond n''était testé NULLE PART

Sur `talus_reference`, `5.10 = 0,0704 < 0,09` : la branche 5.11 **ne mord jamais**.
Le seul test qui prétendait la couvrir ne l''exerçait pas.

### Corrigé : deux tests, chacun sur ce qu''il nomme

**`rc_nul_donne_le_5_10_sans_plafond`** — vérifie `5.10` à `Rc = 0` contre sa
formule `(0,023/√tanα)·ξ`, à `1e-9`, **et** que le résultat est *sous* le plafond.

**`le_plafond_5_11_mord_quand_5_10_le_depasse`** — un cas trouvé par balayage où
le plafond s''applique : `cotα = 1,5`, `Hm0 = 0,1 m`, `Tm-1,0 = 4 s`, `Rc = 0`
→ `ξ = 10,54`, **`5.10 = 0,2968`**, plafonné à `0,09`.

### Vérifié par injection

```text
injection : let q_norm = q_normalise;   // plafond supprimé
test      : FAILED « 5.10 = 0.2968 > 0.09, doit renvoyer 0.09 — il renvoie 0.296765 »
restauré  : ok
```

**Sans plafond, le dépassement serait `3,3×` trop grand** — et rien ne le voyait.

## 163. ÉTAT AU 12/11/2026 — fin de round 96

```text
tests    269 verts · 0 warning VÉRIFIÉ
RÉGRESSION EUROTOP du goal : RÉSOLUE (le test nommait mal ce qu'il vérifiait)
QUATRE tests vérifiés par injection : exclusivité · profils spatiaux · mer/Tm · plafond 5.11
```
## 164. TROISIÈME AXE DU MANDAT D''AUDIT — MUTATION, ENFIN MESURÉ

Le goal impose trois axes, dont **« AXE 3 (20 %) : tests, couverture, mutation »**.
Jusqu''ici je n''avais fait que les deux premiers. `cargo-mutants 27.1.0` installé.

### `eurotop.rs` — le module qui produit le chiffre publié

```text
AVANT (round 97) : 173 mutants · 93 attrapés · 79 SURVIVANTS  (46 %)
APRÈS (2 tests)  : 173 mutants · 116 attrapés · 56 survivants  (32 %)
```

### Les deux survivants les plus graves, et pourquoi

**1. `NiveauSurete::c_qe` remplacé par `0.0` — tous les tests passaient.**

L''exposant de 5.10 devient alors `0` → `exp(0) = 1` → **`q` n''est plus atténué
par la revanche**. Un dépassement énorme, silencieux.

Pourquoi aucun test ne le voyait : les deux tests existants ne comparaient que
`design` à `moyenne`. **Ce qui reste vrai si les deux sont cassées de la même
façon.**

**2. `gamma_f_modifie` remplacée par `0.0` — tous les tests passaient.**

`γf = 0` rend le dénominateur de 5.10 **nul** → `q = inf` ou `NaN`. Or `gamma_f_modifie`
est appelée **en production** par `gamma_f_avec_domaine` (`eurotop.rs:608`) et
**n''était testée nulle part**.

### Corrigé : deux tests d''ancrage

- `les_coefficients_de_niveau_de_surete_sont_ancres` — les **quatre** coefficients
  contre `[E]` p.115-116, en symbolique **et** en numérique (`0,026` · `2,5` ·
  `0,1035` · `1,35`). Un mutant `0.0`/`1.0` tombe.
- `gamma_f_modifie_suit_la_loi_eurorop_sur_la_cambrure` — la loi complète
  (`ξ ≤ 5` inchangé · linéaire jusqu''à 10 · borné à 1), la monotonie sur
  `[0 ; 20]`, les bornes `[0 ; 1]`, et **le cas dégénéré `γf = 0` refusé**.

### Ce que ça dit du reste

**46 % de mutants survivants sur le module central.** Les 269 tests verts ne
prouvaient pas ce qu''ils semblaient prouver. Il reste **56 survivants** sur
`eurotop.rs` — dont beaucoup d''accesseurs de libellé (inoffensifs) mais aussi
des comparaisons `>` → `>=` et `&&` → `||` dans les gardes de domaine.

**Le même balayage n''a pas encore été fait sur `stabilite.rs`, `houle.rs`,
`spectre.rs` ni `calcul.rs`.**

## 165. ÉTAT AU 12/11/2026 — fin de round 97

```text
tests    271 verts · 0 warning VÉRIFIÉ
MUTATION eurotop.rs : 46 % survivants -> 32 %  (23 mutants tues)
AXE 3 du mandat d'audit : OUVERT, mesuré sur 1 module sur 8
```
## 166. F-03 — LA CORRECTION DU ROUND 73 N''AVAIT PAS EU LIEU

**Un auditeur a vérifié F-03 au round 99 et l''a trouvé VIVANT.** Je l''avais
« corrigé » au round 73, avec un test, et le test passait.

### Ce que le code faisait

```rust
// branche_vdm, stabilite.rs:598 (AVANT)
let xi_cr = ((C_PL / C_S) * cas.p.powf(0.31) * tan_alpha.sqrt()).powf(..);
             ^^^^^^^^^^
             constantes MOYENNES, en dur
```

Alors que `hs_admissible_vdm_avec_coefficients` lui passe des **coefficients de
design**. Résultat : `ξcr` calculé aux coefficients moyens, `Ns` calculé aux
coefficients de design. **Le pire des deux mondes** — et exactement le défaut que
le module documente depuis vingt rounds.

### Trois commentaires mentaient

- `stabilite.rs:661` : *« on laisse `branche_vdm` choisir [avec les coefficients de design] »*
- `stabilite.rs:662` : idem
- `calcul.rs:714` : idem

> **Une correction décrite n''est pas une correction.** C''est la deuxième fois
> ce soir pour F-03.

### Pourquoi ça compte — mesuré

`ξcr` augmente de **2,6 à 4,9 %** avec les coefficients de design :

```text
P = 0,4 · tanα = 1/3 :  ξcr moyens = 3,008  ·  ξcr design = 3,106
```

Un `ξm` entre les deux bascule **de branche**, donc **de formule** (5.136 contre
5.137). Trouvé par balayage, quatre cas réels :

```text
p=0,5 cotα=3 Hs=1 m Tm=7 s  :  ξm = 2,915  Glissante -> Déferlante
p=0,5 cotα=3 Hs=2 m Tm=7 s  :  ξm = 4,123  Glissante -> Déferlante
p=0,5 cotα=1,5 Hs=1 m Tm=5 s:  ξm = 4,164  Glissante -> Déferlante
p=0,2 cotα=1,5 Hs=4 m Tm=12 s: ξm = 4,997  Glissante -> Déferlante
```

### Corrigé

`branche_vdm_avec_coefficients(cas, c_pl, c_s)` prend les coefficients.
`branche_vdm(cas)` délègue avec `C_PL`/`C_S` (branche nominale, tests).
`hs_admissible_vdm_avec_coefficients` appelle la première.

### Vérifié par injection

```text
injection : remettre C_PL / C_S
test      : FAILED « aux coefficients de DESIGN, il est déferlant — ... left: Glissante »
restauré  : ok
```

**Cinquième test prouvé par injection ce soir.**

### Et le cas de démonstration ?

**Inchangé** : `Hs admissible 5,411 m`, marge −0,858 m, NE TIENT PAS.
Ce cas ne tombe pas près de `ξcr` — la correction est réelle mais sans effet ici.
Elle compte pour les autres cas, notamment ceux de Béni Haoua et Djen Djen.

## 167. ÉTAT AU 13/11/2026 — fin de round 99

```text
tests    272 verts · 0 warning VÉRIFIÉ
F-03 : CORRIGÉ RÉELLEMENT (2e tentative) · prouvé par injection
Audit domaine partiel : 3 bloquants identifiés, 0 corrigé encore
```
## 168. RENVERSEMENT DE SITUATION — L''ETAT AU 13/11/2026

**Ce round a commence par une stabilisation et s''est termine par deux reviews.**

### Le point de depart : le workspace ne compilait pas

Trois agents ecrivaient en concurrence sur `crates/physics` et `crates/domain`.
`houle.rs` a ete **vide de 580 lignes** par une ecriture concurrente, `vues.rs`
avait une accolade en trop, et `residu.rs` changeait d''erreur a chaque build.

**Cause racine secondaire, trouvee au passage : le disque `C:` etait plein.**
`target/` pesait 7,24 Go sur un disque a 3,9 Go libres -> `os error 112`.
Corrige par `.cargo/config.toml` : `target-dir = D:\cargo-target-lem`.

### Ce qui a ete corrige (13 defauts)

| # | Defaut | Impact |
| --- | --- | --- |
| RP-01 | **un mutant `cargo-mutants` en place** a `eurotop.rs:410` | run-up design **-15,1 %** sur CHAQUE calcul Design |
| RV-01 | le manque disait « PAS par une reevaluation » | le texte **faux** sortait a l''ecran et dans le rapport |
| RV-02 | **l''export ne marquait jamais `[NV]`** | R-04 violee **au point de sortie** |
| D-01 | `Resultat::non_verifie` ne forcait pas `[NV]` | **le garde-fou ne gardait rien** |
| N-04 | `main.rs` remontait 3 niveaux | l''app **perdait ses donnees en silence** |
| N-06 | `vues.rs` listait les 6 types a la main | ajouter un domaine n''apparaissait **jamais** |
| N-03 | `rho_rocher` / `rho_eau` affiches | anglais visible a l''ecran |
| F-03 | `branche_vdm` aux coefficients moyens | mauvaise formule choisie (2e correction) |
| C-08 | V2-10 confondait deux periodes | le test **interdisait** de corriger F-04 |
| C-09 | un test recopiait la fonction | ne testait pas la fonction |
| C-10 | un test se contredisait | tolererance `1e-12` decrite comme une plage |
| — | **clapotis : `+omega t` au lieu de `-omega t`** | onde progressive degradee, **pas d''onde stationnaire** |
| — | mes 8 essais Djen Djen | **faux** : il y en a 9, `A-1` = 6,30/12,30 |

### Le resultat

```text
tests     : 358 verts · 0 echec
commit    : 9be082a
workspace : physics · domain · app · scene
```

**Cinq tests prouves par injection** ce round : exclusivite des sites, profils
spatiaux, mer/Tm, plafond 5.11, run-up design, export `[NV]`.

### La prediction — inchangee, et c''est normal

```text
Hm0 6,269 m [F] · Tp 11,09 s [F] · Tm-1,0 10,01 s [C]
DEPASSEMENT  306,163 l/s/m  ->  NE TIENT PAS
STABILITE    Hs adm 5,411 m · marge -0,858 m  ->  NE TIENT PAS
```

Les corrections ne touchent pas ce cas : elles touchent **les cas ou une entree
est `[NV]`** et **le mode Design**. C''est exactement la que les defauts se
cachaient — et les 358 tests passaient dessus.

## 169. LE MODULE CLASH — MIGRE EN RUST, MESURE, ET NON BRANCHE

`residu.rs` : inference ONNX via `tract-onnx`, **10 garde-fous, 8 injections,
8 detections**. Le module tourne pour de vrai (`modele_disponible() = true`).

Et la mesure qui tranche, sur 200 points :

```text
200 / 200 sorties brutes NEGATIVES   (min -1,5475, max -0,5800)
100 % saturees a -0,5
biais de sortie du graphe : b2 = +0,667 pour une cible bornee a +/-0,5
```

**Ce n''est pas une correction, c''est un decalage constant ecrite.** Le module
reste debranche, garanti par un test comportemental (`g8_module_non_branche`).

## 170. LA DECOUVERTE OUVERTE — DEUX LOIS D''EXTRAPOLATION

| T | Copernicus (depot) | Beni Haoua | Larhat (SIMAR/MIKE21) |
| --- | --- | --- | --- |
| 1 an | 4,079 | 4,30 | 5,00 |
| 10 ans | 5,333 | 6,58 | 6,98 |
| 50 ans | 6,016 | 8,18 | 8,36 |
| 100 ans | **6,269** | **8,87** | — |

L''ecart **croit avec la periode de retour** : +5,4 % a 1 an, +41,5 % a 100 ans.
Pentes log-log : Copernicus `0,0990` · Larhat `0,1312` · Beni Haoua `0,1639`.

Un decalage de site donnerait un rapport **constant**. Ici il croit.

**Ce n''est pas « qui a le bon chiffre » — c''est deux lois d''extrapolation.**
Et pour un dimensionnement centennal, c''est la queue qui compte.

⚠️ **`Hs100 = 6,269 m` est donc a requalifier.** Pas faux — **non tranche**.

## 171. ETAT AU 13/11/2026 — fin de round 101

```text
tests    358 verts · 0 warning de compilation bloquant
CICATRICES DU GOAL : 5/5 fermees (verifiees une par une ce round)
AUDITS     : GLOBAL 25/25 · VERIFICATION 17/17 · DONNEES 19/19 · CLOTURE 18/18
             REVIEW_DOMAIN_APP : 2 bloquants corriges
             REVIEW_PHYSICS_SCENE : 2 bloquants corriges
MUTATION   : eurotop 46 % -> 32 % survivants
VVUQ       : 1 OK · 2 PARTIEL · 3 KO · 4 KO · 5 KO · 6 PARTIEL
```
## 172. ÉTAT MESURÉ AU 13/11/2026 — fin de round 102 (commit `01cbd78`)

Tout ce qui suit a été **exécuté**, pas lu. Commande :

```powershell
$env:CARGO_TARGET_DIR = "D:\cargo-target-lem"
cargo test --workspace
```

```text
test result: ok.  78 passed   lem_app    (unittests src\main.rs)
test result: ok.  97 passed   lem_domain (unittests src\lib.rs)
test result: ok.  95 passed   lem_physics(unittests src\lib.rs)
test result: ok.  58 passed   lem_scene  (unittests src\lib.rs)
test result: ok.   3 passed   physics\tests\dc02_doc_donnees.rs
test result: ok.  10 passed   physics\tests\garde_fous_residu.rs
test result: ok.  14 passed   physics\tests\verification_codage.rs
test result: ok.   8 passed   physics\tests\verification_croisee.rs
test result: ok.   7 passed   physics\tests\verification_documentaire.rs
test result: ok.   1 passed   Doc-tests lem_physics
test result: ok.   0 passed   Doc-tests lem_domain   (1 ignoré)
──────────────────────────────────────────────────────
TOTAL : 371 passed · 0 failed · 1 ignored
```

⚠️ **La section 171 annonçait 358 tests.** C'était exact à l''époque ; le chiffre a
changé, pas la définition. **371 est la valeur mesurée à `01cbd78`**, et elle inclut
les 3 tests de CI de `dc02_doc_donnees.rs` et les 10 garde-fous de
`garde_fous_residu.rs` qui n''existaient pas au round 101.

**`data/` porte maintenant 5 sites** — vérifié en lisant le JSON, pas en le supposant :

| site | point (lat, lon) | dist. côte | n_peaks | ξ | **Hs100** | IC95 |
| --- | --- | --- | --- | --- | --- | --- |
| bouismail | 36,6458 · 2,6667 | 5,07 km | 542 | −0,1273 | **6,2691** | [5,50 ; 6,91] |
| alger | 36,7708 · 3,0833 | 2,08 km | 483 | −0,0442 | 6,4658 | [5,61 ; 7,39] |
| arzew | 35,8958 · −0,2917 | 5,69 km | 575 | **+0,0767** | 6,1705 | [5,06 ; 7,61] |
| djendjen | 36,8542 · 5,7500 | 4,19 km | 520 | −0,1487 | 8,1802 | [7,16 ; 8,96] |
| **benihaoua** | **36,5625 · 1,5833** | **2,93 km** | **562** | **−0,0630** | **6,3950** | [5,29 ; 7,36] |

Les cinq sites ont `n_years = 41,73` et `threshold_q = 97,5`, `window_h = 48`,
`nboot_ok = 2000` : **même protocole pour tous**, ce qui est la condition pour
que les chiffres soient comparables entre eux.

## 173. LA CONFRONTATION BENI HAOUA — même site, même durée, −28 %

C''est la comparaison que le round 101 attendait, et elle est possible **parce que
les deux jeux portent le même site et la même durée**.

```text
Copernicus benihaoua : Hs100 = 6,395 m   (POT 97,5 % · 48 h · GPD+Poisson · 562 pics · IC95 [5,29 ; 7,36])
APS LEM Beni Haoua   : Hs100 = 8,87  m   (POT seuil 3,6 m · « Weibull » · 41 ans 1984-2025 · aucun IC)
                       ─────────────────────────────────────────────────────────
                        écart = −27,9 %   (6,395 / 8,87 − 1)
```

⚠️ **`8,87 m` sort de l''IC95 de Copernicus** (borne haute `7,36 m`). Ce n''est
pas un écart d''échantillonnage : c''est un écart de méthode.

**Et la méthode LEM est établie comme non-extrême** (`docs/recherche/
EXTRAPOLATION_HOULE_COMPARAISON.md`, mesuré) : les niveaux de retour du tableau
APS **sont affines en `ln(T)`** — résidu max **0,0043 m** sur 7 points et deux
décades. Ce n''est la forme d''aucune loi de valeurs extrêmes à queue réelle ;
c''est une droite `Hs = 4,3008 + 0,9917·ln(T)`. La « Weibull » annoncée par les
deux rapports LEM rate ses propres tableaux de **0,7 à 2,0 m**.

**Conséquence, en une phrase** : `Hs100` n''est pas « 6,27 ou 8,87 » — c''est
**6,40 m par la seule méthode qui soit une méthode**, avec son IC. Le chiffre
LEM n''entre pas en concurrence : il n''est pas produit par une extrapolation.

⚠️ **Ce que ça ne prouve pas** : que Copernicus a raison. Les deux chiffres portent
sur des points différents (grille à 2,93 km du rivage, sans propagation, côté
Copernicus ; jusqu''à −15 m après MIKE 21 SW, côté LEM). **La comparaison est
honnête sur le site et la durée, pas sur le point de calcul.**

## 174. LA CI QUI TIENT LA DOC — `dc02_doc_donnees.rs`

`crates/physics/tests/dc02_doc_donnees.rs` (289 lignes, **3 tests**) verrouille
une règle nouvelle : **la documentation ne peut pas citer un chiffre absent des
données.**

```text
l_extracteur_lit_bien_le_fichier                   (auto-test du test lui-même)
dc02_les_hs_de_retour_publies_existent_dans_les_donnees
dc02_le_hs100_publie_est_celui_du_fichier
```

**Pourquoi ça existait** : `REFERENCE.md` §9 publiait `1 an : 4,74 · 10 : 6,06 ·
30 : 6,56 · 100 : 7,03` — **aucune de ces quatre valeurs n''était dans un fichier
du dépôt**. Le fichier dit `4,0792 · 5,3334 · 5,8141 · 6,2691`. Le `7,03` était
le pire : il figurait dans **quatre** documents, marqué `[V]`.

**Le défaut de méthode que le test corrige** : `PLAN_VV.md` avait **déjà** repéré
le `7,03` et corrigé chez lui, **sans corriger la source**. Trois documents se
citaient mutuellement en se donnant raison. Une relecture humaine ne l''a pas
attrapé sur plusieurs rounds ; **un test le fait en 0,00 s**.

⚠️ **Le test a lui-même eu un bug, corrigé** : l''extracteur calculait trois index
sur **deux chaînes différentes**, rejetait toutes les lignes, et **accusait les
données alors que c''était lui**. Un test qui se trompe de coupable est pire
qu''un test absent — et c''est écrit dans son en-tête (l.63-68).

## 175. BILAN DE L''AXE 2 ET DES DEUX REVIEWS — 4 + 5 bloquants

**Axe 2 (`docs/audits/AUDIT_DOC_CODE.md`, 19 constats)** — verdict : doc/code **NON fiable**.

| # | Constat | Sévérité | État |
| --- | --- | --- | --- |
| DC-01 | `Hmax/Hs` faux d''un facteur 2 dans `REFERENCE.md` | BLOQUANT | ✅ corrigé |
| DC-02 | `REFERENCE.md` publie des Hs de retour absents du dépôt | BLOQUANT | ✅ corrigé **+ CI** (§174) |
| DC-03 | `PROJET.md` affirme la caténaire « testée, 10 tests » — 0 ligne | BLOQUANT | ✅ corrigé (module retiré) |
| DC-04 | `SPEC_DOMAINE.md` décrit un package TypeScript supprimé | BLOQUANT | ✅ corrigé |
| DC-05 | `PROJET.md` : « F-01 à F-08 : aucune » alors que 7 sont implémentées | MAJEUR | ✅ corrigé |
| DC-06 | `PROJET.md:227` exige encore la comparaison à `7,03 m` | MAJEUR | ✅ corrigé (cible `6,269`) |
| DC-07 | `PROJET.md:274` minimise R-01 | MINEUR | ✅ corrigé |
| DC-08 à DC-10 | `γv`/`γ*` absents du code, `γβ` asymétrique, valeurs de design | MINEUR | 📄 documenté |
| DC-11 à DC-15 | Dispersion · EurOtop 5.1/5.2 · 5.10/5.11 · Hudson/VdM · JONSWAP | — | ✅ **CONFORMES** |

**Reviews** (`REVIEW_DOMAIN_APP.md` 9 constats, `REVIEW_PHYSICS_SCENE.md` 11 constats) :

```text
DOMAIN_APP     : 2 bloquants (RV-01, RV-02) + 2 majeurs + 5 mineurs  -> 9/9 CORRIGÉS
PHYSICS_SCENE  : 2 bloquants (RP-01, RP-02) -> CORRIGÉS
                 3 majeurs (RP-03 infirme, RP-04/RP-05 en dette documentee)
                 6 mineurs (2 en dette assumee, 4 documentes)
```

⚠️ **RP-01 mérite d''être retenu** : un **mutant `cargo-mutants` était actif** dans
`eurotop.rs:410` — le run-up de design était faux de **−15,1 %** sans qu''aucun
test ne le voie. La mutation n''est pas un luxe : elle a trouvé ce que les 371
tests ne voyaient pas.

⚠️ **RV-02 mérite d''être retenu** : le **rapport exporté ne marquait pas un
résultat `[NV]`**. Tout le dépôt était bâti pour empêcher ça (`Resultat::new`
refuse `[NV]`, l''écran l''affiche en ambre) — et **la dernière étape du chemin
ne demandait rien au type**. C''est le défaut « la garde est en amont, la porte
est en aval ».
