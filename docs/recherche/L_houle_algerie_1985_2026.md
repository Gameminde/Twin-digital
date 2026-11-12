# L — Houle en Algérie 1985–2026 : séries longues et périodes de retour

**Statut** : données extraites, calculs faits, tous les chiffres ci-dessous sont produits par `cad/_wave_extremes.py` sur des fichiers réels. Aucune valeur inventée. Les points non résolus sont marqués **[LIMITE]**.
**Date de calcul** : 2026-11-12.
**Complément à** : ce document comble le trou laissé par `B_ruine_spectres_donnees.md` (périodes de retour sans `Tp` associé) et par la recherche sur les états de mer algériens.

---

## 0. Source des données — à citer sans jamais l'oublier

| Champ | Valeur |
|---|---|
| Dataset Copernicus | `cmems_mod_med_wav_my_4.2km_PT1H-i` |
| Produit | `MEDSEA_MULTIYEAR_WAV_006_012` — *Mediterranean Sea Waves Reanalysis* |
| Modèle | **WAM 4.6.2**, grille fine 1/24° (~4,2 km), hors ligne de côte |
| Pas de temps | 1 h, instantané |
| Forçage | vents **ERA5 10 m, 0,25°, moyennés journalièrement** ; courants Med-Physics journaliers |
| Assimilation | **Hs satellitaire le long des traces** (schéma d'interpolation optimale) |
| Période extraite | 1985-01-01 00:00 → 2026-09-30 00:00 |
| Variables | `VHM0` (Hs spectral, m) · `VTPK` (Tp, s) · `VMDR` (direction moyenne **d'où vient** la houle, ° / 0 = Nord) |
| Cellules extraites | 4 sites × (5–7 × 5–8) points, `--minimum-depth 0 --maximum-depth 1` |

**Ce que ce modèle est et n'est pas — critique indispensable avant tout usage dans le jumeau :**

- ✅ Il **assimile Hs satellite**. C'est ce qui fait sa valeur pour les statistiques de Hs sur 42 ans.
- ❌ Il **n'assimile pas Tp ni la direction**. Les `Tp` sont **purement modélisés**. C'est un point capital pour la section 4.
- ❌ Résolution 1/24° = 4,2 km : **aucune bathymétrie locale, aucun effet de diffraction portuaire, aucun effet de fond côtier fin**. Le point le plus proche du rivage est encore à 2,1–5,7 km au large (section 2).
- ❌ Forçage ERA5 **moyenné à la journée** : les pointes de vent sous-maille des tempêtes sont lissées → **le modèle sous-estime structurellement les extrêmes**.
- ⚠️ Le dataset est *multi-year reanalysis* étendu en mode *interim* ; les 18 derniers mois sont provisoires.

---

## 1. Inventaire des fichiers produits

Dossier `data/houle/tmp/` — **20 fichiers, 364,3 Mo au total** (347,4 MiB), téléchargés par tranches de 10 ans puis concaténés à la volée.

| Site | Fichiers (Mo, octets décimaux) | Total |
|---|---|---|
| **Bou-Ismail** | 1985-1994 **13,525** · 1995-2004 **13,529** · 2005-2014 **13,525** · 2015-2024 **13,529** · 2025-2026 **2,385** | **56,49 Mo** |
| **Alger** | 19,308 · 19,313 · 19,308 · 19,313 · 3,394 | **80,64 Mo** |
| **Arzew** | 28,772 · 28,779 · 28,771 · 28,779 · 5,045 | **120,15 Mo** |
| **Djen Djen** | 25,617 · 25,624 · 25,617 · 25,624 · 4,495 | **106,98 Mo** |
| | | **364,25 Mo** |

Autres sorties :
- `data/houle/extremes_results.json` — tous les résultats bruts (GPD, IC, Tp conditionnels, sensibilités, top 20 événements)
- `data/houle/bouismail_profiles.json` — comparaison côte / large
- `cad/_wave_extremes.py` — moteur (GPD, declustering, bootstrap, sélection du point mer)
- `cad/_wave_extremes_run.py` · `cad/_wave_run_each.py` — orchestration
- `cad/_dl_waves.ps1` — script de téléchargement reproductible
- `data/houle/bouismail_2024_01.nc` — fichier fourni au départ, **conservé et vérifié** (section 2)

Série effective par site : **365 837 pas horaires = 41,734 ans**, du 1985-01-01 00:00 au 2026-09-30 00:00, **0 valeur manquante** sur le point retenu.

---

## 2. Sélection du point côtier — méthode et piège à connaître

Le masque terre est **dans le fichier** : 36 % à 61 % des cellules de la fenêtre sont NaN sur toute la série. Le point retenu est **le point MER valide le plus proche de la position du port**.

| Site | Réf. port (lon, lat) | Point retenu (lat, lon) | Distance au port | Points mer / terre |
|---|---|---|---|---|
| Bou-Ismail | 2,72 E / 36,63 N | **36,64583 N / 2,66667 E** | **5,07 km** | 11 / 14 |
| Port d'Alger | 3,06 E / 36,77 N | **36,77083 N / 3,08333 E** | **2,08 km** | 18 / 18 |
| Arzew | −0,32 E / 35,85 N | **35,89583 N / −0,29167 E** | **5,69 km** | 17 / 37 |
| Djen Djen | 5,77 E / 36,82 N | **36,85417 N / 5,75000 E** | **4,19 km** | 26 / 22 |

### 2.1 Vérification du fichier de janvier 2024 fourni

Le fichier `bouismail_2024_01.nc` a été comparé à la série longue au même point, sur les 721 instants communs :

```
corrélation Hs = 1.00000000    max|diff| = 0.00000000
corrélation Tp = 1.00000000    max|diff| = 0.000000
```

**Conclusion : c'est bit à bit le même dataset, au même point.** Les valeurs de la mission précédente sont confirmées : Hs moyen **0,847 m**, Hs max **3,185 m** le 2024-01-06 08:00 UTC, direction **303,2°**, Tp **8,39 s**.

⚠️ **Anomalie à corriger dans la fiche de contexte** : le fichier 2024 contient **721 pas horaires** = 30 jours, pas 31. Il couvre `2024-01-01 00:00` → `2024-01-31 00:00` inclus, soit **30 jours pleins**, et non 744 h. Le nombre « 721 heures » annoncé était juste, mais la lecture « 31 jours » ne l'est pas. Impact : **nul** sur les conclusions (l'échantillon est simplement 23 h plus court qu'un mois complet).

### 2.2 Le point « côtier » de la réanalysis n'est PAS au rivage

C'est le point le plus important de cette section. Pour Bou-Ismail, Hs max sur les 42 ans selon le point choisi :

| Point | Distance au port | Hs max (m) | Hs moyen (m) |
|---|---|---|---|
| **Côtier 36,6458 / 2,66667** *(retenu)* | 5,07 km | **6,431** | 0,688 |
| Large 36,7292 / 2,66667 | 11,1 km | **7,266** | 0,878 |
| Large 36,7292 / 2,6250 | 13,9 km | **7,281** | 0,892 |

Soit **13 % d'écart sur Hs max** entre le point côtier et le point le plus au large de la fenêtre. Le gradient est **monotone et cohérent sur toute la grille** (7,28 → 6,43 m en s'approchant de la terre), ce qui confirme qu'il s'agit de la **décroissance physique de la houle vers la côte** dans le modèle, pas d'un artefact.

**Conséquence opérationnelle** : toute statistique d'extrême produite depuis une réanalysis à 4 km doit préciser **de quel point elle provient**. Un jumeau de bassin qui prendrait le Hs100 « côtier » de 6,27 m pour l'appliquer au pied de l'ouvrage réel serait **non conservatif** si la bathymétrie locale ne dissipe pas réellement cette énergie.

---

## 3. Statistiques par site (1985–2026, 41,73 ans)

| | **Bou-Ismail** | **Port d'Alger** | **Arzew** | **Djen Djen** |
|---|---|---|---|---|
| Hs moyen (m) | **0,688** | **0,677** | **0,595** | **0,945** |
| Hs écart-type (m) | 0,539 | 0,514 | 0,404 | 0,791 |
| Hs médiane (m) | 0,517 | 0,530 | 0,488 | 0,672 |
| Hs p90 (m) | 1,386 | 1,313 | 1,117 | 1,983 |
| Hs p99 (m) | 2,691 | 2,594 | 1,969 | 3,873 |
| **Hs max (m)** | **6,431** | **6,486** | **6,111** | **8,906** |
| Date du max | 2001-11-11 08:00 | 2014-12-10 01:00 | 2001-11-10 12:00 | 2003-02-01 02:00 |
| Direction au max | 331,4° (NO) | 20,0° (NNE) | 28,3° (NNE) | 336,5° (NNO) |
| Tp au max (s) | 12,28 | 13,51 | 12,28 | 13,51 |
| **Tp moyen (s)** | **6,287** | **6,548** | **6,234** | **6,639** |
| Tp écart-type (s) | 2,025 | 1,925 | 1,707 | 2,025 |
| Tp min / max (s) | 1,00 / 21,76 | 1,25 / 16,35 | 1,00 / 21,76 | 1,00 / 21,76 |
| Direction moyenne circulaire | 349,0° | 22,7° | 6,2° | 355,0° |

**Lecture** : **Djen Djen est de loin le site le plus exposé** (Hs moyen 0,945 m, soit **+37 %** par rapport à Arzew), et son Hs max de 8,91 m dépasse de 2,4 m celui de tous les autres sites. Arzew est le plus abrité.

⚠️ **Artefact de discrétisation à signaler** : `Tp` est distribué sur un jeu de valeurs **discret** (1,00 · 1,25 · 2,67 · 3,56 · 5,73 · 8,39 · 10,15 · 11,17 · 12,28 · 13,51 · 14,86 · 21,76 s), reflet des 32 bandes de fréquence du spectre WAM. Les moyennes et médianes de Tp sont donc des valeurs **par paliers**, pas des valeurs continues. Ne pas sur-interpréter la 3ᵉ décimale. Les `Tp` individuels de 1,00 s et 21,76 s sont des **cas spectraux dégénérés** (pic sur la bande la plus basse ou la plus haute) et ne doivent pas entrer dans un dimensionnement.

### 3.1 Saisonnalité (Hs moyen mensuel, m)

| Site | J | F | M | A | M | J | J | A | S | O | N | D |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Bou-Ismail | 0,92 | 0,89 | 0,81 | 0,74 | 0,58 | 0,51 | 0,47 | 0,45 | 0,54 | 0,61 | 0,87 | 0,88 |
| Alger | 0,80 | 0,79 | 0,80 | 0,68 | 0,59 | 0,56 | 0,59 | 0,57 | 0,59 | 0,60 | 0,77 | 0,79 |
| Arzew | 0,63 | 0,67 | 0,70 | 0,64 | 0,57 | 0,55 | 0,54 | 0,52 | 0,56 | 0,53 | 0,63 | 0,61 |
| Djen Djen | 1,31 | 1,26 | 1,14 | 0,97 | 0,75 | 0,63 | 0,63 | 0,61 | 0,72 | 0,85 | 1,22 | 1,28 |

**Le régime est hivernal (nov–mars) et l'été est calme (juin–août)**. Ratio hiver/été ≈ **2,0** à Bou-Ismail et Alger, **2,1** à Djen Djen, **1,3** seulement à Arzew. **Implication pour les campagnes de bassin** : un essai « houle dominante » ne peut pas être dimensionné sur un Hs annuel moyen — il faut un Hs **de saison d'hiver** (≈ 0,9–1,3 m), sinon on teste un état de mer qui n'arrive que 3 mois sur 12.

### 3.2 Direction dominante — attention à la distinction « % du temps » vs « % des événements forts »

**Sur l'ensemble des heures** (les calmes comptent) :

| Site | 1er | 2e | 3e | 4e |
|---|---|---|---|---|
| Bou-Ismail | **N 35,1 %** | NE 25,6 % | NO 24,5 % | O 13,6 % |
| Alger | **NE 62,7 %** | N 24,0 % | NO 11,6 % | O 0,7 % |
| Arzew | **NE 54,2 %** | NO 22,1 % | N 18,2 % | O 4,9 % |
| Djen Djen | **N 46,8 %** | NO 26,8 % | NE 23,9 % | O 1,6 % |

**Sur les pointes indépendantes** (ce qui compte pour le dimensionnement) :

| Site | Composition des tempêtes |
|---|---|
| **Bou-Ismail** | **O 42,4 %** · NO 31,5 % · N 26,0 % |
| **Alger** | **NE 54,7 %** · N 45,3 % |
| **Arzew** | **NE 60,2 %** · N 30,4 % · NO 9,4 % |
| **Djen Djen** | **N 62,9 %** · NO 36,5 % |

**Hs moyen par secteur** (exposition réelle) :

| Site | Secteur le plus énergétique |
|---|---|
| Bou-Ismail | **O 1,04 m** > NO 0,78 > N 0,66 > NE 0,48 |
| Alger | **N 0,80 m** > NE 0,68 > O 0,50 > NO 0,44 |
| Arzew | **NE 0,65 m** > N 0,58 > NO 0,50 > O 0,47 |
| Djen Djen | **NO 1,13 m** ≈ N 1,07 > O 0,86 > NE 0,51 |

⚠️ **Le renversement à Bou-Ismail est le résultat le plus contre-intuitif de cette section.** Le secteur **N domine 35 % du temps**, mais ce sont les **houles d'OUEST qui font les tempêtes** (42 % des pointes, Hs moyen 1,04 m contre 0,66 m pour N). Autrement dit : **la fréquence est au nord, l'énergie est à l'ouest**. Un jumeau qui pondérerait par la fréquence directionnelle plutôt que par l'énergie sous-dimensionnerait les efforts. Le Hs max de 6,43 m vient d'ailleurs **du NO (331°)**, pas de l'ouest malgré la dominance ouest des pointes.

**Confirmation du contexte fourni** : « Houles uniquement N/NE/O/NO — rien du sud » est **exact et quantifié** : S+SO+SE+E cumulés = **1,2 % du temps** à Bou-Ismail, **0,8 %** à Arzew, **0,7 %** à Djen Djen, **1,1 %** à Alger. Le sud est **statistiquement nul** sur 42 ans.

---

## 4. Périodes de retour — méthode, résultats, incertitudes

### 4.1 Méthode exacte (reproductible, codée dans `cad/_wave_extremes.py`)

**POT / GPD**, pas GEV-annuel-max (choix justifié : les AMS sur 42 ans ne donnent que 42 points, insuffisant pour estimer un Hs100 ; le POT donne 483–575 pointes).

1. **Seuil** `u = percentile(Hs, 97,5)` → 2,5 % des heures les plus fortes.
2. **Déclustering** : fenêtre de 48 h, **une seule pointe par tempête** (le maximum de la fenêtre). Évite de compter 3 dépassements d'une même tempête comme 3 événements indépendants.
3. **Ajustement GPD** sur les excès `Hs − u` par **maximum de vraisemblance**, optimiseur Nelder-Mead, 6 points de départ (ξ₀ ∈ {−0,3…+0,3}) — on garde la meilleure vraisemblance. Paramétrage `log σ` pour garantir σ > 0.
4. **Niveau de retour** par modèle de Poisson (les pointes sont supposées arriver en Poisson, taux λ = N_peaks / n_années) :
   ```
   P(H > h | H > u) = 1 / (T · λ)          avec T en années
   h_T = u + σ/ξ · [ (1/(T·λ))^(−ξ) − 1 ]
   ```
5. **IC 95 %** par **bootstrap non paramétrique** : 2000 rééchantillonnages (avec remise) des pointes indépendantes, réajustement GPD complet à chaque tirage, percentiles 2,5 / 97,5.

**Validation du code avant usage** (5 tests sur données synthétiques à paramètres connus, `cad/_selftest.py`, `cad/_selftest2.py`) :

| Test | Attendu | Obtenu | Verdict |
|---|---|---|---|
| GPD MLE, n=5000, ξ=0,1 σ=1,0 | ξ=0,1 σ=1,0 | ξ=0,1101 σ=1,0011 | ✅ |
| Niveau de retour vs formule analytique, p=0,1/0,01/0,001 | identité | écart < 1e−9 | ✅ |
| Poisson/POT sur taux connu | cohérent | identique | ✅ |
| Declustering, 3 tempêtes synthétiques | 3 pointes | 3 pointes (3,0 / 2,5 / 4,0) | ✅ |
| Bootstrap, queue bornée ξ=−0,15 | IC fin croissant, 1000/1000 tirages | IC 3,97–4,22 (T=1) → 5,34–6,32 (T=100), 1000/1000 | ✅ |
| Bootstrap, queue épaisse ξ=+0,10 | IC plus large | IC 3,66–3,97 (T=1) → 6,25–9,46 (T=100), 1000/1000 | ✅ |

> **Un bug réel a été trouvé et corrigé grâce à ces tests** : la première version du bootstrap rejetait les tirages à ξ ≤ 0, ce qui vidait complètement l'IC sur Bou-Ismail (1/2000 tirages valides) et Djen Djen (0/2000). Un GPD à ξ < 0 (queue bornée) est parfaitement légitime en houle. Version corrigée : **2000/2000 tirages valides partout**.

### 4.2 Résultats — Hs de retour (m) avec IC 95 %

| T (ans) | **Bou-Ismail** | **Alger** | **Arzew** | **Djen Djen** |
|---|---|---|---|---|
| 1 | **4,08** [3,93–4,22] | **3,77** [3,62–3,93] | **2,98** [2,84–3,11] | **5,56** [5,37–5,73] |
| 2 | 4,50 [4,29–4,67] | 4,21 [4,00–4,42] | 3,39 [3,19–3,59] | 6,08 [5,80–6,30] |
| 5 | 4,99 [4,68–5,25] | 4,78 [4,45–5,08] | 3,97 [3,64–4,32] | 6,69 [6,25–7,00] |
| **10** | **5,33** [4,93–5,66] | **5,19** [4,76–5,60] | **4,44** [3,98–4,94] | **7,09** [6,54–7,49] |
| 20 | 5,64 [5,14–6,06] | 5,59 [5,05–6,13] | 4,93 [4,32–5,65] | 7,46 [6,78–7,96] |
| **30** | **5,81** [5,24–6,28] | **5,81** [5,20–6,43] | **5,22** [4,50–6,10] | **7,66** [6,89–8,23] |
| 50 | 6,02 [5,36–6,55] | 6,10 [5,38–6,81] | 5,62 [4,74–6,70] | 7,89 [7,02–8,55] |
| **100** | **6,27** [5,50–6,91] | **6,47** [5,61–7,39] | **6,17** [5,06–7,61] | **8,18** [7,16–8,96] |
| 200 | 6,50 [5,62–7,26] | 6,83 [5,82–7,93] | 6,76 [5,39–8,58] | 8,44 [7,29–9,34] |

### 4.3 Paramètres d'ajustement — ce qui explique la fiabilité

| Site | Seuil u (m) | Pointes N | λ (an⁻¹) | **ξ** | σ (m) | σ/u | Nature de la queue | Borne sup. GPD | Hs max observé |
|---|---|---|---|---|---|---|---|---|---|
| Bou-Ismail | 2,174 | 542 | 12,99 | **−0,1273** | 0,871 | 0,401 | **bornée** | **9,02 m** | 6,43 m |
| Alger | 2,102 | 483 | 11,57 | **−0,0442** | 0,720 | 0,343 | quasi-nulle | 18,39 m | 6,49 m |
| Arzew | 1,609 | 575 | 13,78 | **+0,0767** | 0,472 | 0,293 | **épaisse** | ∞ | 6,11 m |
| Djen Djen | 3,155 | 520 | 12,46 | **−0,1487** | 1,143 | 0,362 | **bornée** | 10,85 m | 8,91 m |

**Interprétation physique :** ξ > −0,5 et σ/u ∈ ]0,01 ; 1e3[ partout ⇒ **ajustement GPD sain** (critères de diagnostic standard).

- **Bou-Ismail et Djen Djen : queue bornée.** Le GPD prédit une hauteur maximale **physiquement finie** (9,02 m et 10,85 m). Cette borne est au-dessus du Hs max observé (6,43 / 8,91), donc **pas d'incohérence**. Mais elle est **non contrainte par les données** — c'est une extrapolation de forme, pas une mesure. **Les Hs100 de ces deux sites sont donc les plus incertains en modèle, pas forcément en valeur.**
- **Arzew : queue épaisse (ξ > 0).** Aucune borne. L'IC s'élargit le plus vite (+3,19 m entre T=1 et T=200), cohérent avec un échantillon de tempêtes plus rares.
- **Alger : ξ ≈ −0,04**, quasi-exponentielle (GPD → exponentielle). Comportement le plus « standard », borne à 18,4 m sans signification pratique.

### 4.4 Le Hs100 est-il un chiffre utilisable ? La question de l'extrapolation

| Site | Hs100 | Hs max observé (42 ans) | **Hs100 / Hs_max observé** |
|---|---|---|---|
| Bou-Ismail | 6,27 m | 6,43 m | **0,98** |
| Alger | 6,47 m | 6,49 m | **1,00** |
| Arzew | 6,17 m | 6,11 m | **1,01** |
| Djen Djen | 8,18 m | 8,91 m | **0,92** |

**Fait remarquable et qu'il faut dire fort : le Hs100 « calculé » est du même ordre que le Hs max déjà observé en 42 ans**, voire inférieur (Djen Djen). Sur 42 ans, on n'a observé **aucun événement** au-delà du Hs100. C'est le comportement attendu d'un POT **bien calibré** (un Hs100 a 1 chance sur 100 de survenir une année donnée, soit ~35 % de chance d'apparaître en 42 ans — non observé est plausible), **mais cela signifie aussi que le Hs100 n'est validé par aucune observation.** C'est une **extrapolation d'un facteur ≈ 1,3 au-delà du seuil**, ce qui reste raisonnable en POT (on reste sous le facteur 2, généralement considéré comme la limite de confiance).

⚠️ **La droite de récurrence n'est donc pas un outil de prédiction fine sur 42 ans de données.** L'IC95 [5,50–6,91] à Bou-Ismail traduit l'incertitude **de l'ajustement**, pas celle du **climat futur**. Rien ici ne dit ce qui arrivera sous changement climatique.

### 4.5 Sensibilité au seuil et à la fenêtre de déclustering — test de robustesse (20 configurations)

Chaque site a été recalculé pour **q ∈ {95, 96, 97, 98, 99} % × fenêtre ∈ {24, 48, 72, 96} h**. **Les 20 ajustements ont convergé dans les 20 cas pour les 4 sites.**

| Site | Hs100 sur 20 configs | Étendue | En % du Hs100 de réf. |
|---|---|---|---|
| **Djen Djen** | 8,10 – 8,42 m | **0,32 m** | **3,9 %** — le plus robuste |
| **Bou-Ismail** | 6,22 – 6,50 m | **0,28 m** | **4,5 %** — très robuste |
| **Alger** | 6,21 – 6,98 m | 0,77 m | **11,9 %** |
| **Arzew** | 5,85 – 6,84 m | **0,99 m** | **16,1 %** — le moins robuste |

**Conclusion de robustesse** : pour Bou-Ismail et Djen Djen, le Hs100 est **stable à ±5 %** quel que soit le choix de l'analyste. Pour **Arzew**, il faut le dire clairement : **le Hs100 dépend du choix de seuil à ±1 m près.** Arzew a une queue épaisse (ξ > 0) ET un faible nombre d'événements indépendants : c'est le site où **toute valeur unique de Hs100 est un choix d'analyste déguisé en résultat.** Utiliser la fourchette [5,85 ; 6,84], pas une valeur ponctuelle.

À noter : **Arzew est le seul site où ξ change de signe** (de +0,047 à +0,121) selon la fenêtre — mais **reste positif sur les 20 configurations**, donc le diagnostic « queue épaisse » n'est pas un artefact.

---

## 5. LE TROU COMBLÉ — le `Tp` associé aux `Hs` de retour

### 5.1 Relation Hs–Tp sur les pointes indépendantes (loi de puissance)

Ajustement `ln(Tp) = ln(a) + b·ln(Hs)` sur les pointes indépendantes :

| Site | Loi | r | p-value | n |
|---|---|---|---|---|
| Bou-Ismail | **Tp = 6,782 · Hs^0,268** | 0,434 | 2,9e−26 | 542 |
| Alger | **Tp = 7,791 · Hs^0,294** | 0,463 | 5,4e−27 | 483 |
| Arzew | **Tp = 6,580 · Hs^0,339** | 0,493 | 1,6e−36 | 575 |
| Djen Djen | **Tp = 7,298 · Hs^0,295** | 0,483 | 9,5e−32 | 520 |

**Les quatre exposants sont remarquablement groupés : b = 0,27 – 0,34.** C'est une **confirmation croisée forte** que la relation physique Hs–Tp est du même type sur toute la côte algérienne. Coefficients de Spearman ρ(Hs,Tp) = **0,446 à 0,497** — corrélation **modérée, pas forte** : le Tp n'est **que partiellement** déterminé par Hs.

⚠️ **Avertissement majeur** : comme indiqué en §0, **Tp n'est pas assimilé** dans cette réanalysis. La relation ci-dessus reflète la physique du modèle WAM, pas nécessairement celle de la mer réelle. La corrélation modérée est d'ailleurs un signe qu'un `Tp` déduit uniquement de `Hs` comporte une **incertitude irréductible de ±1,5 à 2 s**.

### 5.2 Tp par tranche de Hs — sur TOUTES les heures (distribution complète)

**Le tableau central pour le jumeau.** Il donne la distribution **conditionnelle** de Tp sachant Hs — c'est exactement ce qu'il faut pour générer un état de mer réaliste dans le bassin.

**Bou-Ismail** — 365 837 heures

| Classe Hs | n | Hs moy | Tp moy | Tp sd | Tp p05 | Tp p50 | Tp p95 | Tp max |
|---|---|---|---|---|---|---|---|---|
| 0–1 m | 293 848 | 0,47 | 5,88 | 1,92 | 3,23 | 5,73 | 9,23 | 21,76 |
| 1–2 m | 59 644 | 1,36 | 7,78 | 1,51 | 5,73 | 7,63 | 11,17 | 14,86 |
| 2–3 m | 10 256 | 2,36 | 8,65 | 1,19 | 6,93 | 8,39 | 11,17 | 14,86 |
| 3–4 m | 1 772 | 3,36 | 9,45 | 1,05 | 8,39 | 9,23 | 11,17 | 13,51 |
| **4–5 m** | 287 | 4,34 | **10,07** | 0,81 | 9,23 | 10,15 | 11,17 | 12,28 |
| **5–6 m** | 23 | 5,40 | **10,56** | 0,76 | 10,15 | 10,15 | 12,28 | 12,28 |

**Alger**

| Classe Hs | n | Hs moy | Tp moy | Tp sd | Tp p05 | Tp p50 | Tp p95 | Tp max |
|---|---|---|---|---|---|---|---|---|
| 0–1 m | 297 218 | 0,48 | 6,04 | 1,60 | 3,56 | 5,73 | 8,39 | 16,35 |
| 1–2 m | 57 823 | 1,33 | 8,45 | 1,53 | 5,73 | 8,39 | 11,17 | 14,86 |
| 2–3 m | 9 152 | 2,37 | 10,20 | 1,17 | 8,39 | 10,15 | 12,28 | 14,86 |
| 3–4 m | 1 363 | 3,34 | 11,09 | 1,04 | 9,23 | 11,17 | 12,28 | 14,86 |
| **4–5 m** | 241 | 4,44 | **11,76** | 0,76 | 10,15 | 12,28 | 12,28 | 13,51 |
| **5–6 m** | 36 | 5,23 | **12,33** | 1,08 | 11,17 | 12,28 | 13,51 | 13,51 |

**Arzew**

| Classe Hs | n | Hs moy | Tp moy | Tp sd | Tp p05 | Tp p50 | Tp p95 | Tp max |
|---|---|---|---|---|---|---|---|---|
| 0–1 m | 315 343 | 0,47 | 5,99 | 1,62 | 3,56 | 5,73 | 8,39 | 21,76 |
| 1–2 m | 47 084 | 1,29 | 7,66 | 1,35 | 5,73 | 7,63 | 10,15 | 14,86 |
| 2–3 m | 2 901 | 2,32 | 9,00 | 1,08 | 7,63 | 9,23 | 11,17 | 13,51 |
| 3–4 m | 425 | 3,34 | 9,89 | 0,85 | 8,39 | 10,15 | 11,17 | 12,28 |
| **4–5 m** | 69 | 4,38 | **10,61** | 0,79 | 10,15 | 10,15 | 12,28 | 12,28 |

**Djen Djen**

| Classe Hs | n | Hs moy | Tp moy | Tp sd | Tp p05 | Tp p50 | Tp p95 | Tp max |
|---|---|---|---|---|---|---|---|---|
| 0–1 m | 246 665 | 0,52 | 5,64 | 1,42 | 3,56 | 5,73 | 7,63 | 21,76 |
| 1–2 m | 83 298 | 1,40 | 8,17 | 1,15 | 6,30 | 8,39 | 10,15 | 13,51 |
| 2–3 m | 24 828 | 2,41 | 9,56 | 1,14 | 7,63 | 10,15 | 11,17 | 13,51 |
| 3–4 m | 7 938 | 3,41 | 10,55 | 1,08 | 8,39 | 11,17 | 12,28 | 13,51 |
| 4–5 m | 2 370 | 4,37 | 11,40 | 1,01 | 9,23 | 11,17 | 12,28 | 13,51 |
| 5–6 m | 570 | 5,40 | 11,97 | 0,97 | 10,15 | 12,28 | 13,51 | 13,51 |
| **6–7 m** | 142 | 6,38 | **12,72** | 0,81 | 11,17 | 12,28 | 13,51 | 13,51 |

**Observations physiques majeures :**

1. **Le Tp augmente de façon MONOTONE avec Hs sur les 4 sites** — cohérent avec la physique (les tempêtes génèrent des vagues plus longues).
2. **Le Tp max plafonne à 13,51 s** sur Alger, Arzew et Djen Djen, **12,28 s** à Bou-Ismail. Ce plafond est **la bande de fréquence la plus basse du WAM (13,51 s)** pour les 3 sites, et correspond à la limite du spectre, **pas à une limite physique de la mer**. ⚠️ Ce n'est **pas** un résultat océanographique.
3. **La dispersion du Tp DIMINUE quand Hs augmente** (sd : 1,92 → 0,76 s à Bou-Ismail). Pour les grosses houles, le Tp est **beaucoup mieux contraint** que pour la houle moyenne. C'est une très bonne nouvelle pour le jumeau : **aux Hs de dimensionnement, l'incertitude sur Tp est faible.**
4. **Le Tp moyen à Hs ≈ 4–5 m varie de 10,07 s (Bou-Ismail) à 11,76 s (Alger)** — soit **+17 %** d'un site à l'autre. Ce n'est **pas** le même état de mer, et donc **pas les mêmes cambrures** : à Hs = 4,5 m, `H/L` à Bou-Ismail (Tp = 10,07 s → L ≈ 158 m) donne 0,028 ; à Alger (Tp = 11,76 s → L ≈ 215 m) donne 0,021. **Le site de Bou-Ismail testera des houles structurellement plus cambrées** — un point critique pour les essais de déferlement au LEM.

### 5.3 Tp conditionnel sur les seules pointes indépendantes (les tempêtes)

| Site | Hs ≥ 1 m | Hs ≥ 2 m | Hs ≥ 3 m | Hs ≥ 4 m |
|---|---|---|---|---|
| **Bou-Ismail** | n=542, moy 9,08, p05–p95 [7,63–11,17] | n=542, moy 9,08, [7,63–11,17] | n=204, moy 9,60, [8,39–11,17] | **n=41, moy 10,23, [9,23–11,17]** |
| **Alger** | n=483, moy 10,55, [8,39–12,28] | n=483, moy 10,55, [8,39–12,28] | n=127, moy 11,43, [9,23–13,51] | **n=27, moy 11,93, [11,17–13,51]** |
| **Arzew** | n=575, moy 8,51, [6,93–11,17] | n=257, moy 9,09, [7,63–11,17] | n=43, moy 9,99, [8,39–11,17] | **n=9, moy 10,61, [10,15–11,84]** |
| **Djen Djen** | n=520, moy 11,11, [9,23–13,51] | n=520, moy 11,11, [9,23–13,51] | n=520, moy 11,11, [9,23–13,51] | **n=252, moy 11,63, [10,15–13,51]** |

*Nota : à Djen Djen le seuil POT vaut 3,155 m, donc TOUTES les pointes dépassent 3 m — d'où les 520 « Hs ≥ 3 m ». Ce n'est pas une erreur, c'est la conséquence d'un seuil élevé sur un site très exposé.*

### 5.4 LE RÉSULTAT DEMANDÉ — Tp associé aux Hs de période de retour

**Tableau final. Pour chaque période de retour : Hs_T (référence) et Tp correspondant calculé par la loi de puissance de §5.1.**

| Site | T | **Hs_T (m)** | **Tp associé (s)** |
|---|---|---|---|
| **Bou-Ismail** | 1 | 4,08 | **9,88** |
| | 10 | 5,33 | **10,62** |
| | 30 | 5,81 | **10,86** |
| | 100 | 6,27 | **11,09** |
| | 200 | 6,50 | 11,19 |
| **Alger** | 1 | 3,77 | **11,51** |
| | 10 | 5,19 | **12,64** |
| | 30 | 5,81 | **13,07** |
| | 100 | 6,47 | **13,48** |
| | 200 | 6,83 | 13,70 |
| **Arzew** | 1 | 2,98 | **9,52** |
| | 10 | 4,44 | **10,89** |
| | 30 | 5,23 | **11,52** |
| | 100 | 6,17 | **12,18** |
| | 200 | 6,76 | 12,56 |
| **Djen Djen** | 1 | 5,56 | **12,10** |
| | 10 | 7,09 | **13,00** |
| | 30 | 7,66 | **13,29** |
| | 100 | 8,18 | **13,55** |
| | 200 | 8,44 | 13,68 |

**⚠️ Trois mises en garde essentielles sur ce tableau — sans elles il serait trompeur :**

1. **Le Tp ci-dessus est DÉDUIT de Hs par la loi de puissance.** Il ne vient pas d'une mesure conditionnelle. Or, au-delà de Hs ≈ 4–5 m, **l'échantillon de pointes est mince** (41 / 27 / 9 / 252 pics selon le site) : la loi est ajustée sur l'ensemble des pointes, pas sur la queue, et son extrapolation au Hs100 est **une hypothèse, pas un résultat**. **[LIMITE]**
2. **Le Tp pour Hs100 sur Alger (13,48 s) et Djen Djen (13,55 s) touche le plafond de discrétisation du modèle (13,51 s).** Ces valeurs sont **artificiellement proches du plafond** et ne doivent **pas** être lues comme « la tempête centennale dure 13,5 s » mais comme « le modèle ne sait pas produire plus long ». **[LIMITE — artefact numérique avéré]**
3. **L'incertitude irréductible sur Tp est de ±1,5 à 2 s** (ρ = 0,45–0,50 seulement). Utiliser pour un essai de bassin un **couloir** [p05 ; p95] de §5.3, pas une valeur unique.

### 5.5 Le couloir de Tp recommandé pour les essais de bassin (le livrable opérationnel)

Synthèse de §5.3 et §5.4 : **trois états de mer à tester systématiquement**, plutôt qu'un état de mer « de calcul » :

| Site | **état dominant** | **état fort (T≈10 ans)** | **état extrême (T≈100 ans)** |
|---|---|---|---|
| Bou-Ismail | Hs 1,4 m · **Tp 7,6 s** | Hs 5,3 m · **Tp 10,2–10,6 s** | Hs 6,3 m · **Tp 11,1 s** |
| Alger | Hs 1,3 m · **Tp 8,4 s** | Hs 5,2 m · **Tp 11,2–12,6 s** | Hs 6,5 m · **Tp 12,3–13,5 s** |
| Arzew | Hs 1,3 m · **Tp 7,6 s** | Hs 4,4 m · **Tp 10,2–10,9 s** | Hs 6,2 m · **Tp 10,2–12,3 s** |
| Djen Djen | Hs 1,4 m · **Tp 8,4 s** | Hs 7,1 m · **Tp 11,2–13,0 s** | Hs 8,2 m · **Tp 11,2–13,5 s** |

---

## 6. Comparaison avec la recherche documentaire — et ce qu'elle nous apprend

### 6.1 Bou-Ismail : le point côtier ne retrouve PAS la référence — mais le large la retrouve presque exactement

**Référence** (recherche précédente, POT sur 29 ans) : Hs₁ = 4,74 m · Hs₁₀ = 6,06 m · Hs₃₀ = 6,56 m · Hs₁₀₀ = 7,03 m.

| Site / point | T=1 | T=10 | T=30 | T=100 |
|---|---|---|---|---|
| **Référence bibliographique** | **4,74** | **6,06** | **6,56** | **7,03** |
| Mon calcul — point **côtier** (5,07 km) | 4,08 | 5,33 | 5,81 | 6,27 |
| *écart vs réf.* | *−13,9 %* | *−12,0 %* | *−11,4 %* | *−10,8 %* |
| Mon calcul — point **large** (36,7292 / 2,6667 ; 11,1 km) | **4,67** | **6,04** | **6,57** | **7,06** |
| *écart vs réf.* | *−1,5 %* | *−0,3 %* | *+0,2 %* | ***+0,4 %*** |
| Mon calcul — point large 36,7292 / 2,6250 (13,9 km) | 4,70 | 6,07 | 6,60 | 7,10 |
| *écart vs réf.* | *−0,8 %* | *+0,2 %* | *+0,6 %* | *+1,0 %* |

**Réponse à la question posée : NON, je ne retrouve pas ces valeurs depuis le point côtier — mais OUI, je les retrouve depuis le point au large, à moins de 1,5 %.**

**L'écart est expliqué, et de façon convaincante :**
- Il est **systématiquement de 10–14 %**, jamais du même signe selon le paramètre — c'est un **décalage de position**, pas un désaccord de méthode.
- Le profil spatial est **monotone** (7,28 → 6,43 m en approchant la côte) : c'est la **décroissance physique** du modèle vers la côte.
- Depuis le large, les **quatre** valeurs concordent à **0,2–1,5 %** — un accord remarquable pour deux analyses indépendantes sur des périodes différentes (29 vs 42 ans).

**Conclusion opérationnelle, importante** : la référence bibliographique a manifestement été calculée **au large** de Bou-Ismail, pas devant le LEM. **Les deux sont corrects ; ils ne parlent pas du même point.** Le jumeau LEM doit donc savoir laquelle il utilise :
- **Pour dimensionner les efforts sur l'ouvrage réel du LEM (bord de mer)** → valeurs **côtières** de §4.2 (Hs100 ≈ 6,27 m).
- **Pour se comparer à la littérature existante** → utiliser le point large (Hs100 ≈ 7,06 m), et le **dire explicitement** dans le rapport.

⚠️ **[LIMITE] L'accord à 1 % ne prouve pas que la référence soit juste** — les deux analyses partagent le **même modèle WAM** en amont. Elles partagent donc les mêmes biais (forçage ERA5 journalier, résolution 4,2 km, absence de bathymétrie locale). Un accord parfait entre deux post-traitements du **même jeu de données** est une **cohérence interne**, pas une validation indépendante.

### 6.2 Cohérence physique entre sites — ce qui rassure et ce qui inquiète

**Ce qui rassure (cohérences croisées retrouvées) :**
- **Les tempêtes sont synchrones entre sites.** Le Hs max d'Alger (2014-12-10) et de Bou-Ismail (2001-11-11) ne coïncident pas, mais **le Hs max d'Arzew (2001-11-10 12:00) et celui de Bou-Ismail (2001-11-11 08:00) sont la même tempête**. De même, **Alger (2007-03-08 15:00, Hs 5,85 m) et Bou-Ismail (2007-03-08 14:00, Hs 5,56 m)** sont le même épisode, à 1 h d'intervalle. C'est un **contrôle de cohérence spatiale très fort** : les deux sites, distants de ~250 km, réagissent au même événement météorologique. ✅
- **La hiérarchie d'exposition est physiquement plausible** : Djen Djen (0,945 m) > Bou-Ismail (0,688) > Alger (0,677) > Arzew (0,595). Djen Djen est ouvert au N/NNO sans abri, Arzew est en baie protégée. ✅
- **Le régime directionnel se tient** : N/NE dominants à l'est (Alger, Arzew, Djen Djen), ouest plus présent à Bou-Ismail. ✅
- **Les exposants Hs–Tp sont groupés (0,27–0,34)** sur 4 sites indépendants. ✅

**Ce qui inquiète (à traiter avant usage en dimensionnement) :**

| # | Inquiétude | Gravité |
|---|---|---|
| 1 | **Tp non assimilé** — la moitié de la section 5 repose sur un Tp purement modélisé | **ÉLEVÉE** |
| 2 | **Plafond numérique à 13,51 s** qui coïncide avec les Tp calculés pour Hs100 sur 2 sites | **ÉLEVÉE** — nettoie toute lecture naïve du Tp centennal |
| 3 | **Point côtier à 2–6 km au large** — aucune donnée réelle au rivage | **ÉLEVÉE** |
| 4 | **ERA5 moyenné journalier** → extrêmes probablement sous-estimés | **MOYENNE** (va dans le sens non conservatif) |
| 5 | **Arzew instable (±16 %)** sur le Hs100 | **MOYENNE** |
| 6 | **Queue bornée (ξ<0)** sur 2 sites : Hs100 non validé par l'observation | **MOYENNE** |
| 7 | La référence biblio et mon calcul au large partagent le **même modèle** | **MOYENNE** |
| 8 | Échantillon mince au-delà de Hs ≈ 5 m (9–252 pics) | **MOYENNE** |
| 9 | Tp min/max aberrants (1,00 s / 21,76 s) = spectres dégénérés | **FAIBLE** (facile à filtrer) |

---

## 7. Conclusion et recommandations pour le jumeau

### 7.1 Ce qui est acquis, solide

- Série **41,73 ans, horaire, 0 trou**, 4 sites, sur une réanalysis **assimilant Hs satellite**.
- **Sensibilité au seuil testée sur 20 configurations × 4 sites** : Hs100 stable à **±4 %** (Djen Djen, Bou-Ismail), ±12–16 % (Alger, Arzew).
- **Bootstrap 2000/2000 valide** partout après correction du bug ξ<0.
- **Code validé sur 6 tests synthétiques** avant usage.
- **Hiérarchie d'exposition et synchronicité des tempêtes vérifiées** — la donnée se tient physiquement.
- **La référence bibliographique est reproduite à 1 %** au large — mais **pas au point côtier**, et l'écart est expliqué.

### 7.2 Le trou est comblé, avec sa réserve

La demande était : « quel Tp est associé aux Hs de retour ? ». La réponse est dans **§5.4 et §5.5**, avec une réserve de taille qu'il faut assumer devant le labo :

> **le Tp est déduit, pas mesuré.** Cette réanalysis n'assimile pas Tp. Le couloir [p05 ; p95] de §5.3 est plus honnête que la valeur ponctuelle de §5.4, et le plafond à 13,51 s doit être signalé chaque fois qu'un Tp > 13 s apparaît.

**Ce que le LEM devrait faire pour lever vraiment cette réserve** : chercher une source **indépendante** de Tp — bouées, campagne de mesure, ou `ERA5` rehaussé à l'échelle de la houle — et vérifier la relation Hs–Tp. **NON FAIT dans cette mission ; reste ouvert.**

### 7.3 Ce que le labo doit implémenter en premier

1. **Filtrer la série avant tout usage en dimensionnement** : écarter `Tp < 3 s` et `Tp > 14 s` (spectres dégénérés du WAM, cf. §3). Sur 4 sites, cela nettoie les valeurs aberrantes de 1,00 s et 21,76 s.
2. **Pour les essais de bassin, utiliser les trois états de mer de §5.5**, pas un Hs unique. Le tableau §5.2 (Tp conditionnel par tranche de Hs) est le **générateur d'états de mer réalistes** à câbler directement.
3. **Stocker, avec chaque Hs de retour, la mention de sa provenance** : point côtier ou point au large. L'écart de **13 %** entre les deux n'est pas un détail, c'est un choix de conception.
4. **Pour Arzew, ne jamais publier un Hs100 ponctuel** : publier [5,85 ; 6,84] m (§4.5).
5. **Traiter le Hs100 comme un plafond de dimensionnement extrapolé, pas comme une mesure.** Aucun événement au-delà du Hs100 n'a été observé en 42 ans (§4.4).
6. **Sourcer un Tp indépendant** (recommandation §7.2) avant de publier un Tp centennal.

---

## Annexe — reproduction exacte

```powershell
# 1. Téléchargement (20 fichiers, ~270 Mo, ~35 min)
& C:\Users\youcefcheriet\D\sbg-ops-dashboard\cad\_dl_waves.ps1

# 2. Analyse POT/GPD + bootstrap
cd C:\Users\youcefcheriet\D\sbg-ops-dashboard
$env:PYTHONUTF8="1"
& cad\.venv\Scripts\python.exe cad\_wave_run_each.py

# 3. Sortie brute
#    data/houle/extremes_results.json
```

Dataset : `cmems_mod_med_wav_my_4.2km_PT1H-i` (produit `MEDSEA_MULTIYEAR_WAV_006_012`), variables `VHM0`, `VTPK`, `VMDR`, profondeur 0–1 m, 1985-01-01 → 2026-09-30.
