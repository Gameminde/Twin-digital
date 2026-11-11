# ÉTAT DU PROJET — point d'entrée

> **Lis ce document en premier, à chaque session.** Il dit où on en est, ce qui bloque,
> et quelle est la prochaine action. Il est mis à jour à la fin de chaque session.
>
> | | |
> | --- | --- |
> | Dernière mise à jour | **11 novembre 2026, 23:52** |
> | Vague en cours | **Vague 0 — fondations documentaires** |
> | Avancement | **Vague 0 CLOSE** — 6 documents, zéro code |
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
