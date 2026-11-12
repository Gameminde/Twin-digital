# MISSION 02 — APS · Analyse de deux rapports d'avant-projet sommaire

**Sources analysées**

| Fichier | Pages | Extraction |
| --- | --- | --- |
| `Mission 02 Rapport APS - FInale .pdf` | **155 p.** | ✅ texte natif (235 520 car., 1 seule page quasi vide) |
| `Mission 02 Note technique complémentaire_rév01.pdf` | **28 p.** | ✅ texte natif (34 519 car., 0 page vide) |

Aucune page n'a eu besoin d'être rendue en image : les deux PDF sont des **textes natifs**, pas des scans. Extraction faite avec `pymupdf` 2.1 depuis `cad/.venv`. Texte intégral conservé dans `.temp/aps/`.

**Projet :** ÉTUDE DE PROTECTION CONTRE L'ENSABLEMENT D'ABRI DE PÊCHE BÉNI HAOUA — Code projet **4024** — Direction des Travaux Publics de la wilaya de **Chlef** — LEM (Laboratoire d'Études Maritimes). APS : mai 2026 (indice 0). Note complémentaire : juin 2026 (rév. 01).

---

## 1. QUEL EST LE PROJET ?

**Ce n'est pas un ouvrage de défense contre la mer. C'est une étude d'ensablement portuaire.** L'enjeu n'est pas de protéger une digue sous la houle, mais de **réduire l'ensablement d'un abri de pêche** en agissant sur le transit littoral et les apports de deux oueds.

**Ceci est décisif pour la plateforme Rust :** les modules `eurotop` (dépassement) et `stabilite` (Hudson/Van der Meer) ne répondent **à aucune question posée par ce projet**. Elles répondraient à « le caisson tient-il sous Hs ? » — question jamais posée ici. La physique demandée est celle du **transport sédimentaire** (LITPACK, DHI) et de la **propagation de houle** (MIKE 21 SW), qui ne sont pas dans `crates/physics`.

| Valeur | Page | Ce que c'est |
| --- | --- | --- |
| Béni Haoua, wilaya de Chlef, Algérie | 11 | Localisation — littoral méditerranéen |
| 36,53607° N · 1,58326° E | 11 | Coordonnées approximatives de l'abri |
| Baie de Béni Haoua, près de la plage principale | 11 | Contexte — abri de pêche communal |
| Abri de pêche (port de pêche) | 11 | **Type d'ouvrage** — géré par SGPP SPA |
| Jetée principale **135 ml** | 11, 12 | Ouvrage existant |
| Jetée secondaire **60 ml** | 11, 12 | Ouvrage existant — greffe des épis |
| Quai Sud-Est **108 ml** / Quai Ouest **82 ml** | 12 | Linéaires de quai |
| Passe d'entrée **50 m** | 12 | Largeur de la passe |
| Plan d'eau **1,2 ha** · plan d'eau utile ~**1 000 m²** | 11, 12 | Emprise maritime |
| Terre-plein **1,5 ha** · plan incliné **420 m²** | 11, 12 | Emprise terrestre |
| **Tirant d'eau 2,5 à 3,5 m** | 12 | Tirant utile |
| 15 sardiniers + 25 petites embarcations | 11 | Capacité d'accueil |
| Dragage récent : **juillet 2025** | 9 | Remise à niveau des fonds |
| Étude initiale du port : **1983** (LEM) | 9 | Antériorité du phénomène |
| Bathymétrie : fonds sableux jusqu'à **−8 m** | 62 | Limite des matériaux meubles |
| **Profondeur de clôture ≈ −6 m** | 84 | Seuil du transport sédimentaire actif |
| Pente du fond : **4,5 %** sur 100 m, puis **2 %** | 43 | Profil bathymétrique |
| Oued Ouattar / Oued Mentrach (à 1,4 km) | 69, 70 | Sources terrigènes |
| DTU23 (marée) · GEBCO · SIMAR · MIKE 21 SW · LITPACK | 52, 41, 45, 41, 81 | Modèles et sources |

**Envergure :** petite échelle. Ouvrages projetés de 50 à 170 ml, coûts de 84 à 637 M DA HT.

---

## 2. LA HOULE DE DIMENSIONNEMENT — le point le plus important

### 2.1 La chaîne complète, telle que le rapport la construit

```
SIMAR (point 2101079, offshore)  →  MIKE 21 SW (propagation, maillage non structuré)
   →  44 points d'extraction sur 6 radiales, jusqu'à −15 m  →  houle au site
```

| Élément | Page | Ce qu'on y lit |
| --- | --- | --- |
| **Source offshore** | 45 | **Réseau SIMAR**, point **2101079** — conditions imposées en limite Nord |
| **Modèle de propagation** | 41 | **MIKE 21 SW (Spectral Waves), DHI** — maillage non structuré, volumes finis |
| Durée de simulation | 45 | **72 h** (03 jours) par scénario |
| Points d'extraction | 44 | **44 points** sur **6 radiales**, jusqu'à **−15 m** |
| Bathymétrie | 41 | **GEBCO** + campagne **février 2026** fusionnées |
| Vent | 45 | **« La contrainte du vent n'a pas été prise en considération »** |
| **Niveau d'eau** | 45 | **+1,00 m en 2100** ajouté au modèle (GIEC/IPCC, Bamber et al. 2019) |
| Pas de temps de forçage | 86 | **1 h** |
| WAM / SWAN / Copernicus | — | ❌ **jamais cités.** Ni WAM, ni SWAN, ni Copernicus, ni ERA5 |
| Marée | 52 | **DTU23** (DTU Space), 1/16° |

⚠️ **Point de méthode à relever.** Le rapport **n'utilise pas Copernicus** — il utilise **SIMAR**, une base espagnole (Puertos del Estado) d'hindcast WAM. C'est une source réelle et documentée, mais elle est **différente de la chaîne Copernicus MEDSEA** que le dépôt Rust considère comme sa référence ([`REFERENCE.md` §8](docs/REFERENCE.md)). Toute comparaison future entre un cas Rust et ce projet devra passer par une conversion explicite.

### 2.2 Houles extrêmes par secteur et période de retour

**Méthode** (p.37) : **Peak Over Threshold (POT)**, seuil **Hs = 3,6 m** toutes directions, puis par secteur. Ajustement **loi de Weibull** (p.39).

**Tableau 1 — Hs par direction et période de retour (p.38)** — `Hs (m)`

| Période de retour | Ouest | Nord | Nord-est | Nord-ouest | **Toutes directions** |
| --- | --- | --- | --- | --- | --- |
| Annuelle | 3,93 | 3,40 | 3,40 | 3,01 | **4,30** |
| Biannuelle (2 ans) | 4,57 | 4,05 | 3,88 | 3,53 | **4,99** |
| Quinquennale (5 ans) | 5,43 | 4,90 | 4,52 | 4,21 | **5,90** |
| Décennale (10 ans) | 6,07 | 5,55 | 5,00 | 4,73 | **6,58** |
| Vingtennale (20 ans) | 6,71 | 6,20 | 5,48 | 5,25 | **7,27** |
| Cinquantennale (50 ans) | 7,56 | 7,05 | 6,11 | 5,94 | **8,18** |
| **Centennale (100 ans)** | **8,21** | **7,70** | **6,59** | **6,46** | **8,87** |

**Tableau 2 — Hs et Tp associées (p.40)** — paires retenues pour le projet

| Période de retour | Nord (Hs/Tp) | Nord-Est | Nord-Ouest | Toutes directions |
| --- | --- | --- | --- | --- |
| Annuelle | 3,40 / 8,77 | 3,40 / 8,77 | 3,01 / 8,48 | 4,30 / 9,34 |
| Biannuelle | 4,05 / 9,19 | 3,88 / 9,09 | 3,53 / 8,85 | 4,99 / 9,72 |
| Quinquennale | 4,90 / 9,68 | 4,52 / 9,47 | 4,21 / 9,29 | 5,90 / 10,17 |
| Décennale | 5,55 / 10,01 | 5,00 / 9,73 | 4,73 / 9,59 | 6,58 / 10,48 |
| Vingtennale | 6,20 / 10,31 | 5,48 / 9,97 | 5,25 / 9,86 | 7,27 / 10,76 |
| Cinquantennale | 7,05 / 10,67 | 6,11 / 10,27 | 5,94 / 10,19 | 8,18 / 11,11 |
| **Centennale** | **7,70 / 10,93** | **6,59 / 10,48** | **6,46 / 10,43** | **8,87 / 11,36** |

**⚠️ Comment ces `Tp` sont-elles obtenues ?** Page 39-40 : *« Les périodes de pic associées aux houles extrêmes ont été estimées à partir de la relation empirique entre la hauteur significative (Hs) et la période de pic (Tp) »*, avec la loi :

> **`Tp = 6,3786 · Hs^0,3208`** (Figure 30, p.40)

**Ce n'est pas une période mesurée pour l'événement de période de retour.** C'est une **régression** sur la nuée Hs–Tp de toute la base. Vérification : à `Hs = 7,70 m` → `6,3786 × 7,70^0,3208 = 12,21 s`, soit **2,1 s de moins** que la valeur du tableau (10,93 s). **La formule affichée ne reproduit pas le tableau qu'elle prétend produire** — il y a donc au moins deux étapes, la seconde n'étant pas documentée. C'est exactement le type d'affirmation à vérifier avant de s'en servir.

**Ce que le rapport retient pour le projet** (p.40) : *« les houles les plus énergétiques proviennent du secteur Nord (N), avec une houle centennale estimée à 7,70 m »*. Les figures de propagation sont données pour **N360°**, **N38°**, **N315°** (p.48-50).

### 2.3 Houle au site — l'effet de la réfraction

**C'est la donnée la plus importante du rapport, et celle qui manque le plus dans nos propres bases.**

| Valeur | Page | Ce que c'est |
| --- | --- | --- |
| Définition `Kr = Hs(réfractée) / Hs(offshore)` | 46 | Coefficient de réfraction |
| **« dissipation de plus de 50 % de l'énergie » entre −1 m et −5 m** | 47 | Conclusion générale |
| Hs centennale **N5 offshore = 7,70 m** | 51 | Entrée du modèle |
| `Kr` à **B1 (−2 m) = 64 %** (centennale N5) | 51 | Réfraction au rivage |
| `Kr` à **B10 (−15 m) = 59 %** (centennale N5) | 51 | Réfraction au large |
| Hs réfractée centennale N5, **B10 (−15 m)** | 51 | ≈ 7,70 × 0,59 ≈ **4,5 m** |
| Hs réfractée centennale N5, **B1 (−2 m)** | 51 | ≈ 7,70 × 0,64 ≈ **4,9 m** (valeurs lues 4,90-5,83 selon radiale) |

⚠️ **Observation critique.** La colonne `Kr` du tableau p.51 mélange des valeurs **%** et des valeurs qui ressemblent à des pourcentages (3,38 / 7,39 / 11,74 / 15,66 …) sans unité explicite. Et la relation « plus Kr est faible, plus l'effet de réfraction est important » (p.46) est **contredite** par les valeurs : réduire de moitié la hauteur n'est pas « beaucoup en régime asymptotique (70-90 % dans les colonnes de gauche de chaque bloc de 10 valeurs, qui sont probablement les rapports Kr en %, et 10-20 % dans celles de droite). Le **tableau n'est pas lisible sans l'en-tête de colonne**, qui n'est pas dans le texte extrait. **Je ne peux donc pas garantir les valeurs réfractées au site avec précision.** C'est une limite de mon extraction, pas nécessairement du rapport — mais c'est une raison de plus de demander le tableau natif à l'équipe avant usage.

### 2.4 Niveaux d'eau — et une incohérence qui saute aux yeux

| Valeur | Page | Ce que c'est |
| --- | --- | --- |
| Modèle de marée **DTU23** | 52 | Référence |
| Régime **microtidal**, composante semi-diurne dominante | 53 | Contexte |
| Oscillation vive-eau : **−0,14 m à +0,08 m** | 53 | Amplitude |
| **Marnage moyen = 13 cm** | 53 | Amplitude moyenne |
| **Marnage maximal ≈ 20 cm** (−0,134 à +0,066) | 53 | Vive-eau exceptionnelle |
| **PHMA = +0,066 m** (Nov 2025) | 53 | Plus hautes mers astronomiques |
| PBMA = −0,134 m (juin 2024) | 53 | Plus basses mers |
| **Surcote / setup de houle** | — | ❌ **jamais quantifié** |
| **Élévation climatique 2100 = +1,00 m** | 45 | Hypothèse ajoutée à la propagation |

🔴 **L'incohérence majeure du projet.** La marée astronomique donne **PHMA = +0,066 m**, soit **6,6 cm au-dessus du zéro**. Les ouvrages sont arasés à **+3,90 m NGA** et le musoir de la variante 04 à **+4,50 m NGA** (p.119, 126). Cela fait **des revanches de près de 3,9 à 4,4 m** — pour un ouvrage dont la houle centennale au site est de l'ordre de 4 à 5 m de hauteur significative. **La revanche est donc du même ordre que la hauteur de houle** : c'est très prudent, peut-être excessif, et le rapport **ne justifie pas le choix de +3,90 m**. Aucune formule de run-up, aucune règle de Rc ≥ 1,25·Hm0, rien. **C'est le trou de dimensionnement le plus visible.**

---

## 3. LES OUVRAGES EN ENROCHEMENT

### 3.1 Contexte : cinq variantes

| Variante | Ouvrage | Page | Aperçu |
| --- | --- | --- | --- |
| **01** | Endiguement de l'oued Ouattar par **2 épis perpendiculaires de 60 ml** + **contre-épi de 50 ml** sur jetée secondaire | 119 | 206 M DA HT |
| **02** | **Contre-épi seul de 50 ml** sur jetée secondaire | 122 | 84,3 M DA HT |
| **03** | **Épi parallèle de 60 ml** + dragage | 124 | 95,3 M DA HT |
| **04** ⭐ | **Épi unique de 170 ml** sur la rive de l'oued Ouattar (à ~160 m de la jetée secondaire) + dragage. Musoir en **blocs artificiels BCR 14 T** | 126 | 317,4 M DA HT |
| **05** | **Endiguement de l'oued par 2 épis de 150 ml** + dragage global | 102 | 636,8 M DA HT |

**Variante recommandée : la 04** (12 points en analyse multicritère, p.137/note p.5) — d'un seul épi de 170 ml à l'embouchure, éloigne les dragages de 7 à 8 ans contre 1 à 2 ans pour les variantes 02/03.

### 3.2 Caractéristiques géométriques retenues

| Valeur | Page | Ce que c'est |
| --- | --- | --- |
| **Carapace 3–6 T**, 2 couches, **épaisseur 2,80 m** | 119, 122, 124 | Carapace principale (filtre, contre-épi, épi parallèle) |
| Cote d'arasement **+3,90 m NGA** | 119, 122, 124, 127 | Crête (sur tous les profils en enrochement) |
| **Filtre 0,5–1 T**, **épaisseur 1,55 m** (2,10 m pour l'enracinement) | 119, 122, 124, 127 | Sous-couche de filtre |
| **Noyau en tout-venant (TVC/TCV) 1–500 kg**, largeur **~8 m** | 119, 122, 124, 127 | Noyau |
| **Talus 3H/2V (pente 1,5:1, cot α = 1,5)** | 119, 126, 127 | Pente des talus |
| **Carapace de butée de pied 3–6 T** | 126, 127 | Butée (variante 04) |
| **Musoir : blocs BCR 14 T**, 2 couches, **3,80 m** d'épaisseur, arasé **+4,50 m NGA**, profondeur au pied **−6 m** | 126 | Variante 04 uniquement |
| **Profil intermédiaire 01 : blocs BCR 6 T**, 2 couches, **2,80 m**, +3,90 m NGA | 127 | Variante 04 |
| **Profil intermédiaire 02 : enrochement 3–6 T**, 2,80 m, +3,90 m NGA | 127 | Variante 04 |
| Enracinement en carapace **1–3 T**, épaisseur **2,10 m** | 119 | Variante 01, au niveau de la plage |
| Chemin de roulement en **béton armé** | 119, 122, 124 | Couronnement |
| Profondeur de dragage / abords | — | ❌ **jamais précisée** (seul le poste « dragage des fonds = 25 M DA ») |

### 3.3 ⚠️ AUCUNE FORMULE DE DIMENSIONNEMENT N'EST CITÉE

Recherche exhaustive sur les **183 pages** des deux documents :

| Terme recherché | Occurrences |
| --- | --- |
| `Hudson` | **0** |
| `Van der Meer` | **0** |
| `EurOtop` | **0** |
| `Overtopping` / `dépassement` (comme grandeur calculée) | **0** |
| `KD` / `K_D` / `coefficient de stabilité` | **0** |
| `Ns` (nombre de stabilité) | **0** |
| `Sd`, `P`, `N` (Van der Meer) | **0** |
| `Burcharth` | **0** |

**Les formules sont absentes. Aucune n'est citée, aucune n'est justifiée, aucune valeur de calcul n'est donnée.**

**Ce que cela signifie, sans détour :**
- `carapace 3–6 T`, `talus 3H/2V`, `+3,90 m NGA` sont des **choix de pratique**, pas des résultats de calcul. Ils sont probablement corrects (la filière « enrochement 3–6 T pour 4–5 m de houle au site » est dans les ordres de grandeur usuels) mais **le rapport ne le démontre pas**.
- **Rien ne permet de retrouver un `Dn50` de calcul.** La fourchette 3–6 T n'est pas convertie en `Dn50` ; avec `ρ = 2 650 kg/m³`, `Dn50 = (W50/ρ)^(1/3)` donne environ **1,04 à 1,31 m** — mais **ce n'est écrit nulle part**.
- Le `Dn50 = 0,205 mm` du modèle LITPACK (p.84, p.86) est celui **du sable du site**, pas de l'enrochement. Ne pas confondre.

**C'est le point où une plateforme de vérification comme la nôtre aurait quelque chose à dire — et c'est une bonne nouvelle pour elle.**

---

## 4. LE DÉPASSEMENT

**Le rapport ne calcule aucun débit de dépassement.** Recherche : `dépassement` au sens hydraulique — **0 occurrence** dans les 183 pages. Aucune valeur de `q`, aucune formule, aucune discussion de franchissement.

**Le critère de dimensionnement retenu est autre :** ce sont la **réduction de l'ensablement** et la **périodicité de dragage**. Le tableau de classement (p.137, p.5 de la note) juge sur : efficacité, facilité de mise en œuvre, pérennité, coûts, qualité paysagère, turbidité.

| Critère multicritère | Page | Ce que c'est |
| --- | --- | --- |
| Efficacité / réduction de l'ensablement | 137 | Noté `+` à `++` |
| Facilité de mise en œuvre, pérennité | 137 | Noté |
| **Coûts de réalisation** | 137 | Critère discriminant |
| Qualité paysagère, turbidité | 137 | Noté `−` à `++` |
| **Périodicité de dragage** | note p.5 | **Critère principal du classement** |

**Conclusion : EurOtop ne s'applique à aucune question de ce projet.** La plateforme Rust, orientée dépassement, est hors sujet sur cet APS.

---

## 5. LES RÉSULTATS CHIFFRÉS

### 5.1 Transport sédimentaire — le vrai résultat du projet

| Valeur | Page | Ce que c'est |
| --- | --- | --- |
| **D50 = 0,205 mm** | 84, 86 | Grain moyen du modèle LITPACK |
| **σg = 1,497** | 86 | Gradient sédimentaire |
| Sables moyens, pélites **< 25 %** | 62 | Granulométrie |
| Transport brut = **42 500 m³/an** | 85 | Somme des deux sens |
| Vers l'Est = **14 170 m³/an** | 85 | Composante est |
| Vers l'Ouest = **−28 330 m³/an** | 85 | Composante ouest |
| **Transport net = −14 160 m³/an** | 85 | **Résultante — dirigée vers l'Ouest** |
| Maximum inter-annuel **−36 000 m³** (2017) | 85 | Variabilité |
| Minimum **3 060 m³** (2019) | 85 | Variabilité |
| Modèle de transport : **LITPACK (DHI)** | 81 | Outil |
| Année représentative testée : **2016** | 84, 86 | Forçage |
| Série de forçage | 86 | **Janv. 2016 → déc. 2016**, pas 1 h |

### 5.2 Crues des oueds — hypothèse majeure

| Oued | T (ans) | Q liquide (m³/s) | Cs (kg/m³) | Qs (kg/s) | Page |
| --- | --- | --- | --- | --- | --- |
| **Ouattar** | 2 | 59,665 | 0,45 | 26,849 | 69 |
| Ouattar | 5 | 82,271 | 0,45 | 37,022 | 69 |
| Ouattar | 10 | 97,095 | 0,45 | 43,693 | 69 |
| Ouattar | 20 | 111,548 | 0,45 | 50,197 | 69 |
| Ouattar | 50 | 130,078 | 0,45 | 58,535 | 69 |
| **Ouattar** | **100** | **143,790** | **0,45** | **64,705** | 69 |
| **Mentrach** | 2 | 72,003 | 0,45 | 32,401 | 72 |
| Mentrach | 10 | 117,172 | 0,45 | 52,727 | 72 |
| **Mentrach** | **100** | **173,522** | **0,45** | **78,085** | 72 |

**⚠️ `Cs = 0,45 kg/m³` est une constante unique pour tous les bassins et toutes les périodes de retour.** Aucune justification. C'est un paramètre qui pilote **directement** les apports solides du modèle hydrosédimentaire — et donc la conclusion « l'ensablement vient de l'oued ».

### 5.3 Coûts et classement

| Variante | Total HT (DA) | Total TTC (DA) | Score | Page |
| --- | --- | --- | --- | --- |
| 01 | 206 045 000 | 245 193 550 | 7 | 133, 137 |
| 02 | 84 337 600 | 100 361 744 | 8 | 133, 137 |
| 03 | 95 336 000 | 113 449 840 | 8 | 134, 137 |
| **04 (recommandée)** | **317 398 400** | **377 704 096** | **12** | 134, 137 |
| 05 | 636 796 800 | 757 788 192 | 11 | 134, 137 |

*Détail constant par variante : installation de chantier 15 M DA, dragage 25 M DA, TVA 19 %.*

| Résultat de la study (note, p.5) | Périodicité de dragage |
| --- | --- |
| **Variante 04** | **7 à 8 ans** |
| Variante 05 | **10 à 12 ans** |
| Variantes 02 et 03 | 1 à 2 ans |
| Variante 01 | dernière (rapport coût-efficacité défavorable) |

### 5.4 ⚠️ Trois incohérences chiffrées relevées dans le rapport

| # | Ce que le rapport dit là | Ce que le rapport dit ici | Où |
| --- | --- | --- | --- |
| **I-1** | Variante 04 : *« un épi perpendiculaire au rivage d'une longueur d'environ **170 ml** »* | Tableau des coûts : *« Epi unique sur **150 ml** »*, à 277,4 M DA | p.126 vs p.134 |
| **I-2** | Variante 05 : *« deux (02) Epis de **150 ml** »* (titre du §9.9.5) | *« Endiguements de l'oued (sur **150 ml** ) »* au pluriel dans le coût — longueur unitaire ou totale ? | p.102 vs p.134 |
| **I-3** | Variante 03 (§9.9.3) : *« Epi parallèle… + dragage »* | §9.12 (p.116) : *« La variante 03, fondée sur un épi parallèle… **combinée à un dragage** »* — cohérent **ici**, mais §10.3 (p.135) parle de *« ces deux (02) variantes »* pour cinq | p.124 vs p.135 |
| **I-4** | `Tp = 6,3786·Hs^0,3208` (Figure 30) | Tableau p.40 : Hs=7,70 → Tp=10,93 s, alors que la formule donne **12,21 s** | p.40 |

Ces écarts ne sont pas cosmétiques : **I-1 et I-2 changent directement le coût de l'ouvrage** (277 M DA), et **I-4 change la période de la houle de projet**, donc le `ξm` et donc le dimensionnement.

---

## 6. CE QUE CET APS APPORTE À LA PLATEFORME RUST

*Note pour LO — la section demandée s'arrête au §5 ; celle-ci découle de la mission « la plateforme n'a jamais été confrontée à un vrai projet ».*

| # | Apport | Usage |
| --- | --- | --- |
| **A-1** | **Un cas réel, chiffré, avec source** : Béni Haoua, Hs centennale **7,70 m** (N) à **Tp 10,93 s**, houle réfractée ≈ **4,5–4,9 m** au site | Banc de test de bout en bout |
| **A-2** | **Mais la réponse tombe hors périmètre** : ni dépassement ni stabilité ne sont calculés dans ce rapport. **Monter un cas `Protection` sur Béni Haoua serait arbitraire** — ce n'est pas la question posée au LEM | Ne pas forcer ce cas |
| **A-3** | **Le vrai manque du dépôt est confirmé** : la physique demandée ici est **transport sédimentaire + propagation**, absente de `crates/physics` | Vague future |
| **A-4** | **Un test de cohérence payant** : `Revetement::RochesDeuxCouchesPerm` avec `Dn50 = 1,04–1,31 m` (dérivé de 3–6 T), `cot α = 1,5`, `Hm0 ≈ 4,5 m` → Van der Meer peut **vérifier** un choix qui, dans ce rapport, ne l'est pas. **C'est la seule vérification croisée possible** entre nos deux mondes — si la plateforme retenue tient sous cette houle. **Mais l'entrée `N`, `P`, `Sd` devraient être assumées en `[NV]`, car le rapport ne les donne pas** | Test « exigence R-04 » |
| **A-5** | **Une leçon à intégrer** : le rapport utilise `Tp` par régression `Tp = f(Hs)` alors que `eurotop` exige `Tm-1,0`. **Le même piège que celui relevé par F-04.** Notre `EntreesTalus.tm` obligatoire est justifié **a posteriori** | Documentation |

---

## 7. CE QUI MANQUE DANS LES DEUX RAPPORTS

| # | Manque | Gravité |
| --- | --- | --- |
| M-1 | **Aucune formule de dimensionnement** (Hudson, Van der Meer, EurOtop) : 0 occurrence en 183 p. Le choix 3–6 T n'est pas démontré | 🔴 **Bloquant** |
| M-2 | **Aucune revanche calculée** : +3,90 m NGA posé sans run-up ni Rc/Hm0 | 🔴 **Bloquant** |
| M-3 | **Pas de surcote** (setup de houle + pression atmosphérique) quantifiée | 🟠 Majeur |
| M-4 | `Cs = 0,45 kg/m³` constant sans justification, pour deux bassins et six périodes de retour | 🟠 Majeur |
| M-5 | **Profondeur de dragage jamais précisée** (seul un poste de 25 M DA) | 🟠 Majeur |
| M-6 | Le **vent n'est pas pris en compte** dans MIKE 21 SW (p.45) — incohérent avec l'usage de SIMAR en forçage | 🟠 Majeur |
| M-7 | `Kr` du tableau p.51 **illisible sans son en-tête de colonne** | 🟡 Moyen |
| M-8 | Écart **170 ml / 150 ml** sur l'épi de la variante recommandée (I-1) | 🟡 Moyen |
| M-9 | `Tp` de régression non reproductible (I-4) | 🟡 Moyen |
| M-10 | Aucun `Dn50` d'enrochement énoncé | 🟡 Moyen |
| M-11 | Aucune vérification de dépassement `q` — non pertinent ici, mais jamais dit | 🟢 Faible |
| M-12 | Pas de scénario de changement climatique chiffré **au-delà** de +1 m en 2100 (surcote future, Hs future) | 🟢 Faible |

---

## 8. SYNTHÈSE EN CINQ LIGNES

1. **Ce n'est pas une étude de digue** mais de **désensablement portuaire** à Béni Haoua (Chlef) — 5 variantes d'épis et d'endiguement, de 84 à 637 M DA HT, **variante 04 retenue** (épi de 170 ml à l'embouchure de l'oued Ouattar, 377,7 M DA TTC, dragages espacés à 7–8 ans).
2. **Houle de dimensionnement :** POT + Weibull, Hs centennale **7,70 m** (secteur N), **Tp 10,93 s**, forçage **SIMAR** propagé par **MIKE 21 SW** ; au site, `Kr` réduit l'énergie de plus de 50 % → **Hs ≈ 4,5–4,9 m**.
3. **Niveaux d'eau :** régime **microtidal** (marnage 13 cm, PHMA +0,066 m) + **+1,00 m d'élévation climatique en 2100**. Les ouvrages arasés à **+3,90 m NGA** ont donc une revanche de ~3,9 m **sans calcul de run-up**.
4. **Ouvrages :** carapace **3–6 T** (blocs BCR 14 T au musoir de la variante 04), talus **3H/2V**, filtre 0,5–1 T, noyau TVC. **Aucune formule de dimensionnement n'est citée** — Hudson, Van der Meer et EurOtop sont absents des 183 pages.
5. **Dépassement : jamais calculé.** Le critère de choix est la **périodicité de dragage** et le coût, pas la tenue hydrodynamique. **La plateforme Rust est hors périmètre sur cet APS** — mais les chiffres de houle et d'ouvrage offrent un premier cas réel pour documenter ses limites.

---

*Analyse produite par extraction native intégrale des deux PDF (`pymupdf` 2.1, `cad/.venv`), recherche exhaustive de 14 termes sur les 183 pages, et vérification arithmétique des relations affichées. Aucun fichier de `crates/` ni `data/` modifié. PNG et textes intermédiaires dans `.temp/aps/`.*
