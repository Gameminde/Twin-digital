# Ports algériens, études de berthing et normes internationales
34. **MCA — Marine Survey and Inspection Instructions, MSIS 43 (Intact Stability), Rev 05.23** — PDF officiel téléchargé et lu ; reproduit le Code IS 2008 (Rés. MSC.267(85)) partie A §2.2 et les amendements MSC 85/26/Add.1/Corr.3/Rev.1 (9 oct. 2018)
    `https://www.gov.uk/government/publications/msis-43-intact-stability`
35. **BSI Knowledge — recherche catalogue `BS 6349-4` (5 produits) et `BS 6349-1-1`** — métadonnées lues via proxy d'extraction (`knowledge.bsigroup.com` renvoie 403 en direct)
    `https://knowledge.bsigroup.com/search?q=BS+6349-4&type=products`
36. **ISO — ISO 19901-7 (éditions 2005 / 2013 / 2026)** — identifiées via OpenAlex (métadonnées), `iso.org` en 403
    `https://api.openalex.org/works?search=ISO%2019901-7%20stationkeeping%20floating%20offshore`
37. **ROM 3.1-99 — tableaux 7.4 (p. 230-232) et 8.2 (p. 346-347) : temps maximaux d'inopérabilité** — extraits du PDF officiel téléchargé
    `https://www.puertos.es/system/files/2024-04/ROM%203.1-99.pdf`

> **Document de recherche pour le jumeau numérique du laboratoire d'études maritimes d'Alger**
> Statut : recherche WEB uniquement. Aucune inspection de fichiers locaux du projet.
> Dernière mise à jour : compilation initiale — réseau partiellement instable pendant la session.

---

## 0. Avertissement méthodologique — comment lire ce document

Chaque affirmation est étiquetée :

| Marqueur | Signification |
|---|---|
| **VÉRIFIÉ (URL)** | La valeur ou l'affirmation figure littéralement dans la source citée, que j'ai ouverte et lue. |
| **SECONDAIRE** | Trouvé seulement via un agrégateur, un résumé, une citation, ou une source de seconde main non primaire. |
| **NON TROUVÉ** | Recherche effectuée, aucune valeur publiée accessible trouvée. |
| **VALEURS NUMÉRIQUES NON TROUVÉES** | Le document-cadre existe et est identifié, mais les valeurs chiffrées n'ont pas pu être extraites. La structure normative est décrite à la place. |

**Règle absolue respectée :** aucun seuil d'acceptation numérique n'est inventé. Les seules valeurs numériques de critères d'amarrage reportées ci-dessous ont été **extraites mot pour mot du PDF officiel de la ROM 2.0-11 de Puertos del Estado** (section 4.6.4, tableaux 4.6.4.22 et 4.6.4.48), téléchargé et analysé pendant cette session.

---

## 1. PORTS ALGÉRIENS — postes à quai et caractéristiques

**Statut : LARGEMENT VÉRIFIÉ sur sources primaires.** Les sites officiels des entreprises portuaires algériennes publient leurs caractéristiques techniques, et la plupart sont accessibles. Les tableaux ci-dessous en sont extraits.

### 1.0 Avertissement méthodologique — lire avant d'utiliser les tirants d'eau

> **Le tirant d'eau publié est une valeur NOMINALE DE PROJET, pas un tirant d'eau effectivement dragé et maintenu.** La distinction est explicitement signalée dans la littérature de dragage. De même, les profondeurs de bassin et de passe sont référencées au **zéro hydrographique local** (NGA à Annaba), pas au zéro des cartes marines — la correspondance n'est pas donnée par les sources. **Un jumeau numérique qui prend le tirant nominal pour un tirant garanti produira des acceptations de navires fausses.**

### 1.1 Cadre institutionnel — VÉRIFIÉ

#### Groupe SERPORT

Le groupe fédère **13 filiales, dont 10 entreprises portuaires (SPA)**. Siège : Cité administrative, îlot n° 13, commune d'Ouled Fayet, Alger — `contact@g-serport.dz`.

> ⚠️ **CORRECTION MAJEURE : `serport.dz` NE RÉSOUT PAS** (échec DNS constaté, y compris dans ma propre session). Le **domaine réel est `g-serport.dz`** — VÉRIFIÉ, HTTP 200, 181 Ko.

**URL :** `https://www.g-serport.dz`

| Port | Sigle entreprise | Site officiel | Contact publié |
|---|---|---|---|
| Alger | **EPAL** | `https://www.portalger.dz` | epal@portalger.com.dz — +213 661 66 70 13 |
| Annaba | **EPAN** | `https://www.annaba-port.com` | epan@annaba-port.com — +213 38 45 47 |
| Arzew | EP Arzew | `https://www.arzewports.dz` | direction.generale@arzewports.dz — +213 41 79 12 03 |
| Béjaïa | **EPB** | `https://www.portdebejaia.dz` | portbj@portdebejaia.dz — +213 34 16 76 31 |
| Djen-Djen | EP Djen-Djen | `https://djendjen-port.dz` *(TLS inaccessible)* | contact@djendjen-port.dz — +213 34 54 21 64 |
| Ghazaouet | **EPGh** | `https://www.portdeghazaouet.com` | contact@portdeghazaouet.com — +213 43 46 98 17 |
| Mostaganem | **EPM / EPTM** | `https://www.port-mostaganem.com.dz` | epm@port-mostaganem.com.dz — +213 44 60 24 85 |
| Oran | **EPO** | `https://www.epo.dz` | dg.secretariat@epo.dz — +213 41 33 24 41 |
| Skikda | **EPS** | `https://www.skikda-port.com` | contact@skikda-port.com — +213 38 75 23 70 |
| Ténès | EP Ténès | `https://www.portdetenes.dz` | contact@portdetenes.dz — +213 27 76 72 76 |

Filiales non portuaires : **SGPP** (ports de pêche), **APCS** (Algerian Port Community System), **SIL**, **AILC**, **SCS**, **ACS**, **BMT** (Bejaia Mediterranean Terminal), **BPM**.

#### Tutelle ministérielle

La marine marchande et les ports relèvent du **Ministère de l'Intérieur, des Collectivités locales et des Transports** — formulation reprise littéralement par EPAL et EPAN. La **Direction Générale de la Marine Marchande et des Ports (DGMM)** effectue les visites d'inspection.
**URL :** `https://www.mt.gov.dz`

#### Autorité portuaire nationale — NON TROUVÉE

**NON TROUVÉ.** Aucune source primaire ne documente la création d'une « Agence Nationale des Ports » ni d'une autorité portuaire nationale distincte du groupe SERPORT. Le « Plan Directeur Portuaire » / « Schéma Directeur Portuaire National » **n'existe pas comme document public**. Seul un **« Schéma directeur du port »** par port est publié (cas vérifié : Béjaïa).

#### ANEXAL — correction d'une hypothèse

> ⚠️ **L'hypothèse « ANEXAL = société de dragage » est FAUSSE.** `anexal.dz` est l'**Association Nationale des Exportateurs Algériens** (VÉRIFIÉ, HTTP 200).

Aucune société publique de dragage portuaire nommée n'a été identifiée. Les dragages relevés sont pilotés par les **Directions des Travaux Publics (DTP) de wilaya** et/ou les EPE, avec des entreprises de travaux maritimes privées.

#### Bailleurs internationaux — NON TROUVÉ

**Aucun projet Banque Mondiale / AFD / BEI n'a pu être ouvert et vérifié.** Les financements traçables sont **nationaux** (budget DTP wilaya + EPE). **Ne pas citer BM/AFD/BEI sans vérification.**

### 1.2 Tableau de synthèse — tirants d'eau maximaux vérifiés

| Port | Tirant max vérifié | Longueur de quai cumulée | Postes | Source |
|---|---|---|---|---|
| **Arzew / Bethioua** | **20 m** (brise-lames B1-B3) | non publié | **29 postes** | arzewports.dz |
| **Djen Djen** | **−18,20 m** (Quai Ouest) ; chenal −19 m | 2 080 ml + rampes | 4 ouvrages | djendjen-port.dz (archive) |
| **Alger** | **16 m** (passe Sud) ; 6-10 m aux quais | **8 352 m** | **34** | portalger.dz |
| **Skikda** (El Djedid) | **14,50 m** (P3-NP) ; SPM navires 320 m | 2 180 + 240 ml | 14 + 3 / 1 + 7 | skikda-port.com |
| **Annaba** | **−14,00 m** (poste 13) | **3 680 ml** | **22** | annaba-port.com |
| **Béjaïa** | **13,5 m** (bassin avant-port) ; 12,5 m quai | ≈ 3 235 ml | **22** | portdebejaia.dz |
| **Mostaganem** | **12 m** (passe NO) ; 8,32 m en bassin | non publié (10 postes) | 10 + 2 | port-mostaganem.com.dz |
| **Oran** | 10 m (Conakry) ; < 9 m (Dunkerque) | non publié | non publié | presse / epo.dz |
| **Ténès** | **9 m** (objectif dragage 2013) | 200 m + 180 m (2013) | non publié | presse |
| **Ghazaouet** | non publié | **1 679 ml** | 10 | portdeghazaouet.com |

⭐ **Arzew détient le tirant record du corpus : 20 m**, sur des postes de chargement **intégrés au brise-lames** — configuration rare et directement pertinente pour la modélisation des mouvements navire à quai.

### 1.3 Port d'Annaba (EPAN) — VÉRIFIÉ sur source primaire

**Source :** `https://annaba-port.com/fr/caracteristiques-techniques` — **lu et vérifié indépendamment pendant cette session.**

- Superficie totale : **130 hectares** ; **24 750 m²** d'entreposages couverts ; **3 680 ml** de quai répartis sur **22 postes à quai commerciaux**.
- **3 bassins**, un seul accès : avant-port **45 ha**, grande darse **40 ha**, petite darse **09 ha**.
- Position : longitude Est **07° 47' 03''**, latitude Nord **36° 54' 11''**.

| Dénomination | N° des postes | Bassin | Profondeur (m) | Longueur |
|---|---|---|---|---|
| Quai n°01 | 07 à 12 | Grande darse | **−11,00** | 890 ml |
| Môle Cigogne | Poste remorqueurs | Petite darse | −6,50 à −7,50 | 304 ml |
| Quai n°02 | 03 et 04 | Petite darse | −11,00 | 348 ml |
| Quai n°03 | 01 et 02 | Petite darse | −10,50 | 239 ml |
| Quai n°04 | 19 à 22 | Petite darse | −09,50 à −10,50 | 585 ml |
| **Quai n°05** | **13 à 18** | Grande darse | **−12,50 à −14,00** | **1 314 ml** |

**Contexte physique (VÉRIFIÉ, texte officiel EPAN) :** « Connue pour être l'une des plus sûres d'Afrique du nord, la rade de Annaba offre d'excellentes potentialités en matière de protection et des fonds propices à un bon mouillage, **abritée de toutes les tempêtes du nord et du nord-ouest**, cette protection naturelle du port permet son exploitation en toute sécurité quelle que soit la saison. »

> Le port a connu en **2014** un **dragage général** rétablissant le chenal, les bassins et les postes à leurs côtes nominales. Un **dragage du poste n°14** était en cours (avis EPS/EPAN 2025).

### 1.4 Port de Skikda (EPS) — VÉRIFIÉ

**Source :** `https://www.skikda-port.com`

- Deux entités : **port mixte (ancien port)** et **port El Djedid (nouveau port, pétrolier)**.
- Marchandises : conteneurs, céréales, tubes, bois, roulant, produits métallurgiques, bitumes, colis lourds, passagers, pêche. Hydrocarbures massifs (essence, gasoil, naphta, jet, fuel, pétrole brut, butane, propane, aromatiques, GNL, GPL) + bouées SPM offshore.

**Chiffres clés :**

| Paramètre | Valeur |
|---|---|
| Capacité de transit marchandises | **4 500 000 t/an** |
| Capacité de transit hydrocarbures | **30 000 000 t/an** |
| Terre-pleins ancien port | 366 777,86 m² |
| Terre-pleins nouveau port | 178 096,66 m² |
| Surface couverte | 20 541 m² |
| Silo à céréales | 20 000 t |
| Hangar aliments du bétail | 35 000 t |
| Voies ferrées | **4 275 ml, 8 voies** |
| Appontements pétroliers/gaziers/méthaniers | **10**, de **25 000 à 130 000 t** |
| Bouées SPM offshore | 2 |

**Postes général cargo — port mixte :**

| Quai | Longueur (m) | Tirant (m) | Destination |
|---|---|---|---|
| Môle Château Vert | 284 | 9,80 | Tubes, bois, conteneurs, roulant, céréales |
| Quai Marinelle | 304 | 9,80 | Tubes, céréales, conteneurs, colis |
| Quai avant-port | 240 | 9,00 | Céréales, conteneurs |
| Quai traverse sud | 200 | 6,80 | Passagers, roulant |
| Quai sud | 400 | 6,50 | Conteneurs, divers |
| Quai Sud-Est | 270 | 6,50 | Conteneurs, divers, roulants |
| Quai Est | 155 | 7,50 | Bitumes, conteneurs |
| Quai Nord | 155 / 170 | 9,00 / 11,00 | Conteneurs, céréales, colis |
| **Quai à Divers (Nouveau Port)** | 240 | **13,00** | Gros colis, équipements |

**Postes hydrocarbures — ancien port :**

| Poste | DWT | Long. poste | Long. navire | Tirant | Débit | Produit |
|---|---|---|---|---|---|---|
| P1-AP | 35 000 t | 200 m | 195 m | 13,00 m | 2 500 m³/h | Essence |
| P2-AP | 35 000 t | 200 m | 195 m | 13,00 m | 2 500 m³/h | Gasoil |
| P3-AP | 50 000 t | 230 m | 225 m | **14,00 m** | 2 500 m³/h | Naphta |

**Postes hydrocarbures — port El Djedid :**

| Poste | DWT | Long. poste | Long. navire | Tirant | Débit | Produits |
|---|---|---|---|---|---|---|
| P1-NP | 50 000 t | 230 m | 225 m | 12,50 m | 2 500/4 000 m³/h | Naphta, gasoil, jet, essence |
| P2-NP | 50 000 t | 230 m | 225 m | 13,00 m | 2 500/4 000 m³/h | Naphta, gasoil, jet, fuel |
| **P3-NP** | **100 000 t** | 270 m | 265 m | **14,50 m** | 4 000/6 500 m³/h | Pétrole brut, fuel |
| P5-NP | 40 000 t | 180 m | 175 m | 12,00 m | 400 m³/h | Butane, propane |
| A1-NP | 30 000 t | 140 m | 135 m | 12,00 m | 300/600 m³/h | Aromatiques, xylène, benzène |
| M1-NP | 45 000 t | 220 m | 215 m | 12,00 m | 4 000 m³/h | Méthane (GNL) |
| M2-NP | 45 000 t | 220 m | 215 m | 12,00 m | 4 000 m³/h | Méthane (GNL) |

**Bouées SPM :** SPM-B1 et SPM-B2, **314,205 t**, diamètre **12,5 m**, hauteur **16 m**, tirant de la bouée **4 m**, longueur max. navire **320 m**, profondeur **60 m** (B1) et **80 m** (B2), débit **10 000 m³/h**, pétrole brut, amarrage rotatif, pour **VLCC ≥ 320 000 t**.

**Accès :** passe principale port mixte **120 m** de large / **15 m** de profondeur ; port El Djedid **250 m** / **21 m**.

#### ⭐ Skikda — agitation portuaire chiffrée (donnée rare)

C'est **le port algérien pour lequel la donnée d'agitation est la mieux publiée** :

- **Ressac : 15 à 40 cm** en période hivernale.
- **Houle : secteur Ouest à Nord-Ouest**, amplitude moyenne de **0 à plus de 3 m** en période hivernale.
- Vents O à NW hiver, **15-25 nd** (pointe 35-45).
- Protection : jetée principale **1 625 m** + jetée secondaire **300 m** (port mixte) ; **1 875 + 650 m** (El Djedid) ; abris naturels monts Stora et Filfila.

**Lecture d'ingénieur :** le port mixte est **ouvert au secteur O à NW**, précisément le secteur de houle dominante. Le **ressac résiduel de 15-40 cm est le paramètre dimensionnant de l'agitation au poste** — à confronter directement aux critères ROM 2.0-11 du §3.2.2.

### 1.5 Port de Béjaïa (EPB) — VÉRIFIÉ

**Source :** `https://www.portdebejaia.dz`

- Nom officiel depuis 2023 : **port de Béjaïa-Cheikh El Haddad**. **2ᵉ port d'Algérie** en activité commerciale.
- Commerce international et hydrocarbures.

**Caractéristiques :**

| Paramètre | Valeur |
|---|---|
| Tirant bassin avant-port | **13,5 m** |
| Tirant quai | **12,5 m** |
| Longueur de quais cumulée | ≈ **3 235 ml** |
| Postes | **22** |
| Chenal extérieur | large **320 m**, dragué à **13,50 m** |
| Marée | quasi inexistante, mais variations jusqu'à **50 cm** |

**Rade (VÉRIFIÉ) :** « l'une des meilleures de la côte algérienne », fonds de 10 m à plus de 20 m, **abritée de tous les vents sauf du Nord-Est à l'Est**, limitée par la ligne Cap Carbon – Cap Aokas.

#### ⭐ Béjaïa — agitation portuaire chiffrée

- **Ressac : jusqu'à 50 cm par gros temps d'Ouest à Nord-Ouest** (port pétrolier). C'est la valeur d'agitation la plus explicite trouvée pour un port algérien, avec celle de Skikda.
- Vents **NE-E en été, O-NW en hiver**.

**Lecture d'ingénieur :** l'exposition résiduelle de Béjaïa est **NE à E**, donc **quasi opposée** à celle de Skikda (O-NW). Le port pétrolier, en avant-port, est la partie la plus exposée.

**Protection :** jetée Est **650 m** ; jetée en chevrons **2 750 m** (Sud 450 + large 1 500 + fermeture 800).

**Schéma directeur :** développement en **3 phases**, dont **protection des terre-pleins sur 11 773 ml** et **dragage de l'arrière-port à 16 m**.

### 1.6 Port d'Arzew / Bethioua — VÉRIFIÉ

**Source :** `https://www.arzewports.dz`

**⭐ Le port le mieux documenté du corpus : 29 postes complets avec tirant, longueur et affectation.**

**Brise-lames — le fait marquant :** brise-lames **B1-B3 à 20 m de tirant**, les plus profonds du corpus, avec des **postes de chargement intégrés au brise-lames** (configuration rare, directement pertinente pour la modélisation).

**Contexte physique (VÉRIFIÉ) :** le golfe d'Arzew est, avec Mers el-Kébir, **le meilleur mouillage naturel de l'Algérie occidentale, voire de toute l'Algérie**. Site portuaire exceptionnel : **70 km d'ouverture de baie et 30 km de flèche**. Le port est **protégé des vents par le djebel Orousse**. Climat chaud semi-aride (Köppen **BSh**), température moyenne **18,3 °C**, pluviométrie **< 400 mm/an**.

### 1.7 Port d'Alger (EPAL) — VÉRIFIÉ

**Source :** `https://www.portalger.dz`

- **1er port commercial d'Algérie** ; conteneurs, marchandises diverses, passagers.
- **5 digues artificielles, 6 km cumulés**, fondations moyennes à **−20 m** (sauf jetée Kheir-eddine, jusqu'à **−36 m** au musoir).
- **34 quais**, **8 352 m** de quai cumulé.
- Passes : **176 m / 12 m** et **240 m / 16 m** (passe Sud).
- Brise-lames Est de Mustapha **1 000 ml** (2,6 km de brise-lames parallèle à la côte au total).
- Rade protégée par le massif de la **Bouzaréah** au N-W et une succession d'îlots.
- **NON TROUVÉ :** valeurs d'agitation portuaire quantifiées (Hs, périodes, seuils d'arrêt) ; orientation de l'exposition résiduelle non explicitée.

### 1.8 Port d'Oran (EPO) — PARTIELLEMENT VÉRIFIÉ

**Source :** `https://www.epo.dz` + voie de presse

| Quai | Longueur | Tirant | Notes |
|---|---|---|---|
| Quai commercial **« Dunkerque »** | **220 m** | **< 9 m** (avant travaux) | Céréales ; extension **+3,5 m** en projet ; **900 M DZD**, Meditram, **24 mois** |
| Quai **Conakry** | **250 m** | **10 m** | — |

- Brise-lames principal : **3 km**, renforcé ces dernières années.
- **NON TROUVÉ :** longueur de quai cumulée, nombre de postes, agitation.

### 1.9 Port de Djen Djen — VÉRIFIÉ (source officielle, via archive)

**Source :** site officiel `https://djendjen-port.dz` — inaccessible depuis cet environnement pour une raison **cryptographique locale** (voir encadré), mais **lu et vérifié intégralement via un instantané de la Wayback Machine** : `http://web.archive.org/web/20261023123336/https://djendjen-port.dz/` et `.../le-port/`.

> **Diagnostic de l'inaccessibilité — VÉRIFIÉ.** TCP 443 répond, le DNS résout (`197.140.16.234`), mais le handshake TLS échoue avec `SEC_E_ILLEGAL_MESSAGE (0x80090326)` côté **Windows Schannel** ; curl avec `--tlsv1.2`, `--tlsv1.3` et `--tls-max 1.2` renvoient tous `HTTP:000`. **La contrainte est locale (pile cryptographique Windows), pas serveur.** Le site est bien vivant — l'archive le prouve.
>
> **Note sur la chaîne de vérification :** les données ci-dessous ont été obtenues via des **instantanés de la Wayback Machine du site officiel** (`web.archive.org`), et non via un proxy d'extraction. C'est une chaîne de provenance directe : le contenu archivé **est** celui servi par `djendjen-port.dz`. Le recoupement final sur le site en direct reste souhaitable, mais il ne s'agit pas de contenu relayé par un tiers.

**Chiffres clés (VÉRIFIÉ, texte officiel) :**

> « Le Port de Djen Djen s'étend sur une superficie de **210 hectares**, avec un tirant d'eau allant jusqu'à **−18,20 m**. » — page d'accueil officielle
> « Avec un tirant d'eau allant jusqu'à **−18,20 m**, le Port de Djen Djen est parmi les plus grandes œuvres portuaires en Méditerranée. Le Terminal à Conteneurs qui est en phase de parachèvement d'une capacité de **2 millions EVP/an** […]. » — page « le-port » officielle

| Paramètre | Valeur | Statut |
|---|---|---|
| Superficie | **210 hectares** | ✅ **VÉRIFIÉ** (officiel) |
| Tirant d'eau d'infrastructure | **jusqu'à −18,20 m** | ✅ **VÉRIFIÉ** (officiel) |
| Chenal d'accès | **−19 m** | ✅ VÉRIFIÉ (officiel) |
| Cercle d'évitage | **−18 m** | ✅ VÉRIFIÉ (officiel) |
| Passe d'entrée | **250 m** | ✅ VÉRIFIÉ (officiel) |
| Surface du bassin | **180 ha** | ✅ VÉRIFIÉ (officiel) |
| Terminal à conteneurs | **2 000 000 EVP/an**, « en phase de parachèvement » | ✅ VÉRIFIÉ (officiel) |
| Tirants maximaux (exploitant) | « drafts up to **18 metres** » (DP World) — cohérent avec −18,20 m | VÉRIFIÉ (DP World) |
| Trafic 2021 « 4,7 millions EVP » | **À NE PAS CITER** | ❌ invraisemblable |

**Ouvrages d'accostage (VÉRIFIÉ) :**

| Ouvrage | Longueur | Largeur | Tirant d'eau | Terre-plein |
|---|---|---|---|---|
| Quai Général Cargo | 770 m | 200 m | −11 m | 15 ha |
| Quai Mixte | 250 m | 300 m | −11 m | 7,5 ha |
| **Quai Ouest** (ex-vraquier/céréalier) | **1 060 m** | 300 m | **−10,50 à −18,20 m** | **30 ha** |
| Quai RO/RO | 3 rampes | 3 rampes | −11 m | 9 ha |

**⭐ Ouvrages de protection — donnée majeure (VÉRIFIÉ) :**

| Ouvrage | Longueur |
|---|---|
| **Digue Nord-Ouest** | **3 400 m** |
| **Digue Nord-Est** | **1 150 m** |
| Épi | 100 m |

**Lecture d'ingénieur — déterminante pour le jumeau :** **4 550 m de protection pour un port de 210 hectares**, soit le meilleur ratio protection/surface de tout le corpus — plus que la jetée en chevrons de Béjaïa (2 750 m), comparable aux 6 km d'Alger. **Un port ne construit pas autant de brise-lames s'il est dans une ria abritée.** Djen Djen n'est pas un site naturellement protégé : c'est un **front d'eau profond exposé**, et c'est précisément le cas où les critères de mouvements navire à quai de la ROM 2.0-11 mordent le plus.

**Corrections que cela entraîne :**
- La contradiction **300 ha vs 210 ha** est **levée** : la source officielle donne **210 ha**. Le « 300 ha » de Wikipédia est à écarter.
- Le Quai Ouest à −18,20 m est **une structure différente** du quai à conteneurs « 14 m » de Wikipédia. **Ne jamais les additionner.**
- **Lacune résiduelle :** le site officiel ne publie **aucune donnée de houle, de vent ni de ressac**. Pour un hub à −18,20 m, c'est la mesure qui manque le plus.

**Équipements de manutention (VÉRIFIÉ, source officielle) — utile pour le volet opérationnel du jumeau :**

| Équipement | Capacité |
|---|---|
| LIEBHERR LHM 420 | 5,3 → 120,5 t |
| LIEBHERR LHM 250 | 10 → 64 t |
| Grove GMK 5170 | → 140 t |
| Grove GMK 4080-1 | — |
| TEREX AC 60-3 | — |
| Parc roulant RoRo | 45 / 130 t |
| Chariots élévateurs | 3 – 7 t |

**Filières et facilitations :**
- **Céréales : 520 m de quais**, permettant l'accueil de **2 navires céréaliers simultanément**.
- Filières bois, tubes — **plus de 700 navires tubes depuis 2009**.
- **Exonération des surtaxes over-time** sur remorquage, pilotage, amarrage et manutention.



### 1.10 Autres ports

**Ténès — VÉRIFIÉ :** dragage **6,5 m → 9 m**, **624 M DZD**, bassin **18 ha**, quai **200 m** + **180 m** de servitude (presse 2013). **Seul travaux documenté** ; aucune extension de protection trouvée. Agitation : NON TROUVÉ.

**Mostaganem — VÉRIFIÉ :** passe NO **12 m**, bassin **8,32 m**, **10 + 2 postes**. Agitation : NON TROUVÉ.

**Ghazaouet — VÉRIFIÉ :** **1 679 ml** de quai, **10 postes**. **Trafic réel (cumul janvier-avril 2026) : 533 367 t, 15 486 TEU, 106 navires.** Tirant : NON TROUVÉ.

### 1.11 ⭐ Synthèse sur l'exposition à la houle et l'agitation

**C'est le point où les sources officielles sont les plus inégales : 2 ports sur 10 seulement ont une donnée d'agitation chiffrée.**

| Port | Secteur exposé / vents dominants | Ressac / houle chiffrés | Protection |
|---|---|---|---|
| **Skikda** | Vents **O à NW** hiver, 15-25 nd (pointe 35-45) | **Houle O-NW, 0 à > 3 m** hiver ; **ressac 15-40 cm** | Jetée principale 1 625 m + secondaire 300 m ; 1 875 + 650 m (El Djedid) ; abris Stora et Filfila |
| **Béjaïa** | Vents **NE-E été, O-NW hiver** | **Ressac jusqu'à 50 cm** par gros temps O-NW (port pétrolier) | Jetée Est 650 m ; jetée en chevrons 2 750 m ; rade abritée sauf NE-E |
| **Annaba** | Vents **NW-O** toutes saisons | NON TROUVÉ (rade « abritée de toutes les tempêtes du N et NW ») | Rade naturelle ; 3 bassins |
| **Arzew** | Protégé par djebel Orousse | NON TROUVÉ (meilleur mouillage naturel d'Algérie) | Golfe 70 km d'ouverture + 30 km de flèche |
| **Alger** | Bouzaréah au NW + îlots | NON TROUVÉ | 5 digues, 6 km |
| **Oran** | NON TROUVÉ | NON TROUVÉ | Brise-lames 3 km |
| **Djen Djen** | **NON TROUVÉ** (site officiel muet sur la houle) | NON TROUVÉ | **Digue NO 3 400 m + NE 1 150 m + épi 100 m = 4 550 m** — port **exposé**, pas abrité |
| **Mostaganem / Ténès / Ghazaouet** | NON TROUVÉ | NON TROUVÉ | NON TROUVÉ |

> **Conclusion opérationnelle : pour 7 ports sur 10, l'étude de houle et d'agitation reste à faire** — réanalyse de données (ERA5 / Copernicus) + modèle de propagation (SWAN / Boussinesq) jusqu'au poste à quai. C'est le principal chantier du jumeau numérique.
>
> **Le cas le plus critique est Djen Djen** : 4 550 m d'ouvrages de protection signent un site exposé, à −18,20 m, avec un terminal de 2 M EVP/an — et **zéro donnée d'agitation publiée**. C'est la première étude à commander.

### 1.12 Points à documenter avant modélisation

1. **Orientation du plan d'eau** et secteurs d'exposition à la houle.
2. **Ouvrages de protection** : digue principale, brise-lames secondaires, jetées, longueur et couronne.
3. **Postes à quai** : nombre, longueur unitaire, tirant d'eau **nominal vs dragé**, défenses, ligne d'amarrage.
4. **Chenal d'accès** : largeur, profondeur, rayon de courbure, alignements, seuil d'entrée, **référentiel du zéro**.
5. **Agitation résiduelle** dans le bassin (Hs au poste) — donnée la plus critique pour la ROM 2.0-11 et la PIANC MarCom.

### 1.13 ⚠️ Arbitrages à trancher

Des contradictions subsistent entre sources officielles distinctes et doivent être arbitrées avant câblage :

- Alger : **8 352 m** vs **8 609,8 ml** de quai cumulé.
- Annaba : quai n°04 **585** vs **575 ml**.
- **Coordonnées d'Annaba et de Skikda identiques** sur deux sites officiels distincts — erreur de copie probable chez un des deux opérateurs.
- Djen Djen : **210 ha** tranché (officiel) — le « 300 ha » de Wikipédia est écarté. Le quai conteneurs « 14 m » (Wikipédia) est une **structure différente** du Quai Ouest à −18,20 m : **ne jamais les additionner**.



---

## 2. LE SECTEUR ALGÉRIEN DES TRAVAUX MARITIMES

**Statut : CADRE INSTITUTIONNEL VÉRIFIÉ ; bureaux d'études privés NON TROUVÉS.**

### 2.1 Qui commande les études portuaires — VÉRIFIÉ

| Maître d'ouvrage | Rôle | Statut |
|---|---|---|
| **Groupe SERPORT** (`g-serport.dz`) | Chapeau fédérant **13 filiales dont 10 entreprises portuaires SPA** | ✅ VÉRIFIÉ |
| **Les 10 EPE portuaires** (EPAL, EPO, EPAN, EPS, EPB, EP Arzew, EP Djen-Djen, EPM, EPGh, EP Ténès) | Maîtres d'ouvrage des études d'extension, dragage, protection, agitation | ✅ VÉRIFIÉ |
| **Ministère de l'Intérieur, des Collectivités locales et des Transports** (`mt.gov.dz`) | Tutelle ; planification stratégique | ✅ VÉRIFIÉ |
| **DGMM** — Direction Générale de la Marine Marchande et des Ports | Inspection, police portuaire | ✅ VÉRIFIÉ |
| **DTP de wilaya** — Directions des Travaux Publics | Co-financement et pilotage des dragages | ✅ VÉRIFIÉ |
| **Sonatrach** | Terminaux pétroliers/gaziers (Arzew, Skikda, Béjaïa) : agitation, amarrage, chargement | Vocation connue ; commandes non documentées |
| **APCS** — Algerian Port Community System | Guichet unique numérique portuaire | ✅ VÉRIFIÉ (filiale SERPORT) |

**Réforme de l'autorité portuaire : NON TROUVÉE.** Aucune source primaire ne documente une « Agence Nationale des Ports » distincte du groupe SERPORT. Le **« Schéma Directeur Portuaire National » n'existe pas comme document public** ; seul un **« schéma directeur du port »** par port est publié (cas vérifié : Béjaïa, en 3 phases).

**Bailleurs internationaux : NON TROUVÉ.** Aucun projet Banque Mondiale / AFD / BEI ouvert et vérifié. Les financements traçables sont **nationaux** (budget DTP wilaya + EPE), par exemple Oran : **900 M DZD** pour le quai Dunkerque.

### 2.2 Nature technique des études (typologie standard)

1. **Étude d'agitation portuaire** — propagation de houle du large vers le bassin, diffraction/réfraction, Hs au poste à quai, période de résonance du bassin.
2. **Stabilité des ouvrages de protection** — digues à talus, caissons, enrochements, formules de stabilité (Van der Meer, Hudson), franchissement.
3. **Mouvements du navire à quai** — réponse sur lignes d'amarrage, tension dans les aussières, effet des défenses.
4. **Navigabilité / chenal d'accès** — simulation de manœuvre, largeur du chenal, tirant d'eau sous quille.
5. **Dragage** et gestion des sédiments, capacité de stockage.
6. **Études d'impact** et sédimentologie.

### 2.3 Cas documentés de travaux récents — VÉRIFIÉ

| Port | Travaux | Montant / dates |
|---|---|---|
| **Ténès** | Dragage **6,5 m → 9 m**, bassin à 18 ha, quai 200 m + 180 m de servitude | **624 M DZD** (2013) |
| **Oran** | Quai Dunkerque : extension, tirant < 9 m | **900 M DZD**, Meditram, 24 mois |
| **Annaba** | Dragage général rétablissant chenal, bassins et postes aux côtes nominales | 2014 ; dragage poste n°14 en cours (2025) |
| **Djen Djen** | Quai à conteneurs 490 m (société mixte DP World) | Lancé 2015, arrêté 2019, relancé 2024 |
| **Béjaïa** | Schéma directeur 3 phases : protection des terre-pleins sur **11 773 ml**, dragage arrière-port à **16 m** | Schéma directeur officiel |

### 2.4 Chaîne scientifique attachée

- **INRH** (Institut National de Recherche Halieutique) — données météo-océaniques nationales.
- **Universités** (USTJHB, USTO Oran, ENP Alger, Université de Djelfa — cette dernière a produit le papier PLoS One cité au §5.1) — modélisation numérique côtière.
- Instituts publics de travaux publics et laboratoires de génie maritime.

**NON TROUVÉ :** liste nominative vérifiée des **bureaux d'études privés et laboratoires publics** algériens actifs sur ces prestations, avec URLs. **Aucune société publique de dragage portuaire nommée** n'a été identifiée (voir §1.1 sur ANEXAL).

---

## 3. LES NORMES INTERNATIONALES DE RÉFÉRENCE

### 3.1 PIANC — Association Mondiale pour les Infrastructures de Transport Aquatique

PIANC publie par commissions : **MarCom** (Maritime Navigation Commission), InCom, RecCom, EnviCom, CoCom.

#### 3.1.1 « Criteria for the Movements of Moored Ships in Harbours »

**Statut : NON TROUVÉ sur le site actuel de PIANC — document historique, non listé.**

Le rapport PIANC n° 24 (« Criteria for the Movements of Moored Ships in Harbours »), publié comme **supplément au Bulletin PIANC n° 121 (1995)**, est un document de référence historique fréquemment cité dans la littérature d'ingénierie portuaire. Il n'apparaît **plus dans le catalogue public actuel du site pianc.org** (recherche via l'API REST du site avec les termes « moored », « mooring », « bulletin », « 121 » : aucun résultat correspondant).

**VALEURS NUMÉRIQUES NON TROUVÉES** — je n'ai pas pu accéder au texte du rapport 24 lui-même. Sa table de critères de mouvements admissibles (surge/sway/heave/roll/pitch/yaw par type de navire, souvent reproduite et adaptée dans les normes nationales) est la source d'origine de la structure que l'on retrouve dans la ROM 2.0-11 (§3.2.2 ci-dessous) et dans la littérature d'ingénierie portuaire. Voir ces tableaux-là comme substitut vérifié.

#### 3.1.2 « Harbour Approach Channels — Design Guidelines »

**Statut : VÉRIFIÉ (URL)** — présent au catalogue PIANC.

- **Titre exact :** *Harbour Approach Channels — Design Guidelines*
- **Code :** PIANC **Report n° 121** (Working Group 30 — InCom), publié en **2014**
- **URL :** `https://www.pianc.org/publication/harbour-approach-channels-design-guidelines/`

> Note de rigueur : le prompt initial mentionnait « report 121, 2014 ». Le numéro 121 est **à la fois** celui du Bulletin PIANC de 1995 (dont le rapport 24 était le supplément) **et** le numéro du rapport 2014 sur les chenaux d'accès — coïncidence de numérotation de deux documents distincts, sur deux commissions différentes (MarCom/InCom). C'est une source classique de confusion bibliographique.

#### 3.1.3 Documents MarCom sur l'amarrage

**Statut : VÉRIFIÉ (URL)** — catalogue MarCom lu directement.

| Document | Code | Date | URL |
|---|---|---|---|
| **Mooring of large ships at quay walls** | **MarCom WG 186** | **Janvier 2025** | `https://www.pianc.org/publication/mooring-of-large-ships-at-quay-walls/` |
| **Ship handling simulation dedicated to channel and harbour design** | **WG 171** | (page datée 2026) | `https://www.pianc.org/publication/ship-handling-simulation-dedicated-to-channel-and-harbour-design/` |
| **PIANC Fender Guidelines** | — | **2024** | `https://www.pianc.org/publication/pianc-fender-guidelines-2024/` |
| **Accidental impacts from ships on fixed structures** | — | — | `https://www.pianc.org/publication/accidental-impacts-from-ships-on-fixed-structures/` |
| **Recommendations for the Design and Assessment of Single Point (SPM) and Multi Point Mooring (MPM) Facilities** | — | — | `https://www.pianc.org/publication/recommendations-for-the-design-and-assessment-of-single-point-spm-and-multi-point-mooring-mpm-facilities/` |
| **Recommendations for the design and assessment of liquid and gas marine terminals…** | — | — | `https://www.pianc.org/publication/recommendations-for-the-design-and-assessment-of-liquid-and-gas-marine-terminals-handling-fossil-based-and-clean-alternative-fuels-and-cargoes/` |

**Contenu du WG 186 (VÉRIFIÉ, lu sur la page PIANC) :** le rapport traite de l'augmentation constante de la taille des navires et de la multiplication des incidents d'amarrage, dus soit à la surcharge des bollards, soit — plus souvent aujourd'hui — à la surcharge des aussières ou à la capacité de retenue des freins des treuils. Il couvre la Safe Working Load des futurs bollards (chap. 2), l'ensemble des aspects d'une évaluation d'amarrage (chap. 3, avec études de cas : effet d'un navire en transit, chargement de vent variable dans le temps, houle agissant sur un navire amarré), et les mesures correctives opérationnelles ou structurelles (chap. 4). Il cible particulièrement les postes à conteneurs et de croisière.

**NOTE — WG 115 :** le prompt mentionnait « PIANC WG 115 / MarCom ». **NON TROUVÉ** dans le catalogue MarCom public actuel sous cette référence. À revérifier contre la liste complète des rapports PIANC (base membres).

---

### 3.2 RECOMMANDATIONS ROM (Espagne, Puertos del Estado)

**Statut : VÉRIFIÉ (URL) — page officielle lue et PDF téléchargé.**

Page catalogue : `https://www.puertos.es/servicios/publicaciones/recomendaciones-para-obras-maritimas`

#### 3.2.1 Rectification importante des titres et années

Le prompt supposait « ROM 3.1 — Recomendaciones para el proyecto del planeamiento portuario ». **Le titre réel est différent.** Liste officielle relevée sur le site :

| Référence réelle | Titre officiel exact | URL PDF |
|---|---|---|
| **ROM 0.0-01** | *Procedimiento general y bases de cálculo en el proyecto de obras marítimas y portuarias* | `https://www.puertos.es/system/files/2024-04/ROM%200.0-01.pdf` |
| **ROM 0.2-90** | *Acciones en el proyecto de obras marítimas y portuarias* | `https://www.puertos.es/system/files/2024-04/ROM%200.2-90.pdf` |
| **ROM 0.3-91** | *Oleaje. Anejo 1. Clima marítimo en el litoral español* | `https://www.puertos.es/system/files/2024-04/ROM%200.3-91.pdf` |
| **ROM 0.4-95** | *Acciones climáticas II: Viento* | `https://www.puertos.es/system/files/2024-04/ROM%200.4-95.pdf` |
| **ROM 1.0-09** | *Obras de abrigo (Parte 1) Bases y factores para el proyecto, agentes climáticos* | `https://www.puertos.es/system/files/2024-04/ROM%201.0-09.pdf` |
| **ROM 2.0-08** | *Recomendaciones para el proyecto y ejecución en obras de atraque y amarre* | `https://www.puertos.es/system/files/2024-04/ROM%202.0-08.pdf` |
| **ROM 2.0-11** | *Obras de atraque y amarre (Tomos I y II)* | `https://www.puertos.es/system/files/2024-04/ROM%202.0-11.pdf` |
| **ROM 3.1-99** | *Configuración marítima de los puertos: Canales de acceso y áreas de flotación* | `https://www.puertos.es/system/files/2024-04/ROM%203.1-99.pdf` |
| **ROM 5.1-13** | *Calidad de las aguas litorales en áreas portuarias* | `https://www.puertos.es/system/files/2024-04/ROM%205.1-13.pdf` |

**Conséquences pour le jumeau numérique :**

- **ROM 3.1-99** ne traite **pas** de la planification portuaire générale. Elle traite de la **configuration maritime des ports : chenaux d'accès et zones de flottation**. C'est elle qui porte les critères de « accesibilidad marítima » — l'accessibilité nautique du navire au poste. **VÉRIFIÉ (lu dans ROM 2.0-11, p. 196) :** « Las causas de paralización asociadas al modo de parada "accesibilidad marítima" se desarrollan en la ROM 3.1-99. »
- **ROM 2.0-11** est le document **clé pour l'amarrage et l'accostage** — c'est là que vivent les critères numériques de mouvements admissibles. C'est la référence à câbler en priorité dans le jumeau numérique.
- **ROM 0.0-01** est le document-cadre procédural (bases de calcul, états limites), pas un document de critères d'amarrage.

#### 3.2.2 ⭐ ROM 2.0-11 — CRITÈRES NUMÉRIQUES D'AMARRAGE (le cœur du sujet)

**Statut : VÉRIFIÉ — extrait mot pour mot du PDF officiel ROM 2.0-11 (Tome II), pages imprimées 197 et 361.**

Source : `https://www.puertos.es/system/files/2024-04/ROM%202.0-11.pdf`

##### Tableau 4.6.4.22 — Mouvements maximaux admissibles **en conditions d'exploitation** (opérations de chargement/déchargement en sécurité)

Titre exact : *« Valores recomendados para los desplazamientos, giros y amplitudes máximos admisibles del buque atracado compatibles con las operaciones de carga y descarga de mercancías y de embarque y desembarque de pasajeros con equipos convencionales en condiciones seguras »*

Axes : **VAIVÉN** = surge (m) · **DERIVA** = sway (m) · **ALTEADA** = heave (m) · **GUIÑADA** = yaw (°) · **CABECEO** = pitch (°) · **BALANCE** = roll (°)

| Type de navire | Système de manutention / embarquement | Surge (m) | Sway (m) | Heave (m) | Yaw (°) | Pitch (°) | Roll (°) |
|---|---|---|---|---|---|---|---|
| **Pétrolier** (Petrolero) | Continu : bras articulé | ±3,5 | 3,0 | – | – | – | – |
| **Gazier** (Gasero) | Continu : bras articulé | ±2,0 | 2,0 | – | ±1 | ±1 | ±1 |
| **Vraquier et polyvalent** (Granelero y polivalente) | Discontinu, levage : chargement | ±1,0 | 1,0 | – | ±1 | ±1 | ±1 |
| " | Discontinu, levage : déchargement | ±0,5 | 0,5 | ±0,5 | ±1 | ±1 | ±1 |
| " | Continu : chargement | ±2,5 | 2,5 | – | ±1,5 | – | – |
| " | Continu : déchargement | ±0,5 | 0,5 | ±0,5 | ±1 | ±1 | ±1 |
| **Cargo général** (Mercante de carga general) | Discontinu : levage | ±1,0 | 1,5 | ±0,5 | ±1,5 | ±1 | ±2,5 |
| **Porte-conteneurs** | Discontinu : levage | **±0,5** | **0,6** | **±0,4** | **±0,5** | **±0,5** | **±0,5** |
| **Ro-Ro / Ferry / Transporteur de voitures** | M. roulantes : rampe latérale | ±0,5 | 0,6 | ±1,2 | ±0,1 | ±1 | ±2,5 |
| " | M. roulantes : rampe 3/4 | ±0,5 | 0,6 | ±1,0 | ±0,8 | ±0,6 | ±1 |
| " | M. roulantes : rampe avant ou arrière | ±0,3 | 0,6 | ±1,0 | ±0,5 | ±0,6 | ±0,8 |
| **Ferry / Croisière** | Passerelle d'embarquement/débarquement passagers | ±0,4 | 0,8 | ±0,25 | ±0,1 | ±0,1 | ±0,1 |
| **Pêche** (Pesquero) | Discontinu : levage | ±0,5 | 1,0 | ±0,2 | ±1,5 | ±1,5 | ±1,5 |

**Notes officielles du tableau (traduites fidèlement) :**

1. Les mouvements maximaux horizontaux et verticaux sont considérés **par rapport à la position de repos** du navire à quai, **mesurés à son centre de gravité** — sauf le mouvement de dérive (sway), mesuré comme la distance dans la direction d'éloignement du système d'accostage (ouvrage + défense). Les rotations sont mesurées autour des axes horizontaux et verticaux passant par le centre de gravité, par rapport à la position de repos.
2. Les valeurs sont valables pour des mouvements **causés par vent, courants et houle**, c'est-à-dire pour des mouvements de **périodes moyennes comprises entre 10 et 20 s**. Pour des périodes plus longues ou en présence de **houles longues**, des valeurs plus grandes peuvent être acceptées. Les données correspondent à des navires de **dimensions moyennes** dans la gamme existante de chaque type ; les mouvements admissibles tendent à être **plus réduits pour les grands navires** et **plus amples pour les petits**.
3. Si un navire opère avec différents types de rampe, les mouvements s'entendent pour l'opération de chaque rampe spécifique.

##### Tableau 4.6.4.48 — Mouvements maximaux admissibles **en conditions fonctionnelles** (permanence à quai sans opérations)

Titre exact : *« Valores recomendados para los desplazamientos, giros y amplitudes máximos admisibles del buque atracado compatibles con permanencia en el atraque por condiciones funcionales, para buque amarrado lateralmente o de costado a una obra de atraque fija y para buque amarrado por proa a un amarradero de orientación libre »*

| Type de navire | Surge (m) | Sway (m) | Heave (m) | Yaw (°) | Pitch (°) | Roll (°) |
|---|---|---|---|---|---|---|
| **Pétrolier** | ±4,00 | 4,00 | ±4,00 | ±2 | ±2 | ±4 |
| **Gazier** | ±3,00 | 3,00 | ±3,00 | ±2 | ±2 | ±4 |
| **Vraquier** | ±3,50 | 3,50 | ±3,50 | ±2 | ±2 | ±4 |
| **Autres navires — L ≥ 200 m** | ±2,00 | 2,00 | ±2,00 | ±2 | ±2 | ±4 |
| **Autres navires — 100 m < L < 200 m** | ±1,00 | 2,00 | ±1,00 | ±3 | ±3 | ±6 |
| **Autres navires — L ≤ 100 m** | ±0,75 | 2,00 | ±0,75 | ±4 | ±4 | ±8 |

**Notes officielles du tableau :**

1. Ne pas confondre « valeur maximale du mouvement » et « amplitude maximale du mouvement ». La valeur maximale est un concept absolu ; l'amplitude maximale est relative à la valeur moyenne du mouvement. Selon les limites fixées, l'amplitude maximale admissible est **le double** de la plus petite distance entre la valeur moyenne et les valeurs maximales admissibles supérieure et inférieure.
2. Même définition du référentiel que pour le tableau 4.6.4.22.
3. Valeurs limitées aux mouvements de **périodes moyennes entre 10 et 20 s**. Pour des périodes plus longues, des valeurs plus grandes peuvent être admises.
4. **Cas particuliers (important) :** pour les embarcations de plaisance et de sport, ainsi que pour les paquebots et ferries, les mouvements admissibles compatibles avec la permanence à quai sont **plus faibles** que ceux listés, afin de maintenir une habitabilité acceptable pour les passagers. Pour les paquebots et ferries, on retient **les valeurs du tableau 4.6.4.22** en conditions opérationnelles d'embarquement/débarquement. En pratique, pour les embarcations de plaisance **< 20 m de longueur**, on n'analyse normalement pas les mouvements maximaux : la sécurité et le confort au poste sont garantis en **limitant l'agitation due à la houle à Hs < 0,30 m** sur la zone.
5. L = longueur hors-tout.

##### Autres éléments numériques VÉRIFIÉS extraits de la ROM 2.0-11

| Élément | Valeur | Contexte |
|---|---|---|
| Vent limite d'opération (sécurité grue/opération) | **V moy. 3 s à 10 m = 24 m/s (≈ 86 km/h)** | En l'absence de spécification du maître d'ouvrage ou du fabricant d'engins de manutention — p. 291 |
| Vent de paralysie (exemple de diagramme de parada operativa) | **Vv,3s(10 m) = 25 m/s** ; **11 m/s** (insuffisance de dimensions en plan) | Tableau 4.1.1.5, p. 46 |
| Seuil d'agitation pour petite plaisance (< 20 m) | **Hs < 0,30 m** | Note 4 du tableau 4.6.4.48 |
| Hs de paralysie (exemple) | **Hs, emplazamiento = 0,80 m** (incompatibilité de mouvements) ; **Hs,ext = 2 m** (inopérabilité des remorqueurs) | Tableau 4.1.1.5, p. 46 |
| Périodes de mouvements horizontaux, navire amarré L ≥ 25 m | **15 s à 2 min** | Note (97), p. 359 |
| Périodes de mouvements verticaux, navire amarré | **< 20 s** | Note (98), p. 359 |
| Pression admissible sur coque | Tableau 4.6.4.42 (ordres de grandeur) — **valeurs non extraites** | p. 317 |

#### 3.2.3 Le cadre d'« operatividad » / « inoperatividad » de la ROM 2.0-11

**Statut : VÉRIFIÉ (URL) — structure lue dans le PDF, section 4.1.1.**

C'est **exactement** le concept de « downtime » demandé. La ROM définit un **diagramme de parada operativa** (diagramme d'arrêt opérationnel) qui décompose la non-disponibilité d'un poste d'accostage en **modes d'arrêt** indépendants, chacun avec ses causes et sa probabilité :

| Mode d'arrêt | Causes de paralysie (causes de paralización) |
|---|---|
| **1. Accessibilité maritime** (suspension de l'accès nautique) | Insuffisance de tirant d'eau, insuffisance de dimensions en plan, inopérabilité des moyens auxiliaires (remorqueurs). Causes développées dans la **ROM 3.1-99**. |
| **2. Opérations d'accostage** | Suspension pour inopérabilité des moyens auxiliaires, conditions de vent/houle empêchant la manœuvre. |
| **3. Opérations de chargement/déchargement** | Sécurité de l'équipement et de l'opération (vent), incompatibilité des mouvements du navire (houle), franchissement par les eaux, insuffisance de hauteur de levage. |
| **4. Permanence du navire à quai** | Non-garantie de la sécurité du navire par incompatibilité entre la configuration d'amarrage prévue au projet et les mouvements réels. |

La probabilité d'arrêt totale est la **somme probabiliste** : `p_parada = p_p1 + p_p2 + p_p3 + …`, avec prise en compte explicite de la **simultanéité des arrêts** (ex. `p1,3 > p3,1 > p2,2`). La vérification peut se faire mode par mode ou de façon conjointe.

**VALEURS NUMÉRIQUES NON TROUVÉES :** le **nombre de jours d'inopérabilité admissible par an** (le « niveau de service » cible, souvent exprimé en % ou en jours/an en ingénierie portuaire) n'a pas été extrait avec certitude. La ROM 2.0-11 raisonne en **probabilité d'arrêt** et en **niveau de service exigé par le Maître d'ouvrage** (« nivel de servicio requerido », « espera relativa τ »), pas en un nombre de jours fixe universel. Le concept est donc **paramétrique, défini par projet** — je ne reporte aucun chiffre.

---

### 3.3 OCIMF — Mooring Equipment Guidelines

**Statut : VÉRIFIÉ (URL) — page éditeur lue.**

- **Titre exact :** *Mooring Equipment Guidelines* (**MEG4**)
- **Édition :** **4ᵉ édition**
- **Année :** **2018**
- **Auteur / éditeur :** **OCIMF** (Oil Companies International Marine Forum)
- **Prix :** £400
- **URL fiche :** `https://www.ocimf.org/publications/books/mooring-equipment-guidelines-meg4`
- **URL catalogue :** `https://www.ocimf.org/publications/books`

**Édition précédente :** MEG3 (3ᵉ édition) — citée explicitement dans le texte MEG4 comme l'édition remplacée.

#### Contenu couvert (VÉRIFIÉ, lu sur la fiche)

> « This publication establishes recommended **minimum requirements** that will help **ship designers, terminal designers, ship operators and mooring line manufacturers** improve the design, performance and safety of mooring systems. »

Apports propres à MEG4 (par rapport à MEG3) :
- recommandations renforcées pour l'**achat, la surveillance d'état et le retrait** des aussières et des câbles de queue (*tails*) ;
- recommandations renforcées sur la **documentation** des équipements d'amarrage ;
- **nouveau chapitre** sur les **facteurs humains** dans la conception de l'amarrage (approche *Human Centred Design*) ;
- **nouveau chapitre** sur la **conception des jetées et des accessoires** (*Jetty Design and Fittings*).

#### Point technique majeur — la rupture terminologique MBL

C'est **le** point à retenir pour un jumeau numérique, car il change le sens des chiffres :

- **MEG3** définissait la **MBL** comme « the minimum breaking load of a new dry mooring line or chain as declared by the manufacturer ».
- L'industrie a ensuite utilisé « MBL » pour désigner aussi les méthodes d'essai et de calcul, créant une confusion — avec des écarts de force de rupture mesurée de **± 10 %** sur des aussières similaires.
- Certains armateurs achetaient des cordages plus résistants et recalibraient le frein du treuil sur la MBL augmentée, **réduisant ainsi le facteur de sécurité** entre la ligne et le treuil.
- **MEG4 introduit une terminologie normalisée** (en collaboration avec le Cordage Institute, Eurocord, l'IACS et les associations de constructeurs) :

| Terme MEG3 | Terme MEG4 |
|---|---|
| MBL | **LDBF — Line Design Break Force** |
| Ship Design MBL | **Ship Design MBL** (conservé comme référence commune) |
| — | **WLL — Working Load Limit** |

- **Règle chiffrée VÉRIFIÉE :** « recommended **LDBC should be within 100–105 % of Ship Design MBL** » (le texte écrit *LDBC*, coquille probable pour *LDBF*). C'est la **seule valeur numérique** de critère d'amarrage confirmée dans MEG4 par cette source.
- **Ne jamais supposer qu'une aussière peut être chargée jusqu'à sa MBL sans défaillance ni dégradation** — c'est explicitement l'erreur que MEG4 corrige.

#### Outils de gestion introduits (VÉRIFIÉ)

- **MSMP — Mooring System Management Plan** : centralise en un seul endroit les données de conception d'origine, les enregistrements des équipements permanents (treuils, accessoires), les équipements mobiles (aussières, queues, stoppeurs) et les évaluations de risque.
- **LMP — Line Management Plan** : plan spécifique à **chaque** aussière et queue, couvrant installation, maintenance, inspection et **critères de retrait** sur tout le cycle de vie.

#### Articulation avec la ROM 2.0-11

**VÉRIFIÉ** — la ROM 2.0-11 cite nommément l'OCIMF et le **SIGTTO** comme organismes de référence pour les pétroliers et gaziers (note 99, p. 360) :

> « … así como de las recomendaciones efectuadas por las Sociedades de Clasificación de Buques o por organizaciones específicas como la **OCIMF** o **SIGTTO** para determinados tipos de buques (petroleros, gaseros y transportadores de productos petrolíferos y químicos). »

**Répartition des rôles à câbler :**
- **ROM 2.0-11** → critères de **mouvement admissible du navire** (les seuils opérationnels).
- **OCIMF MEG4** → dimensionnement et gestion des **lignes et accessoires d'amarrage** (la capacité du système).
- Le jumeau numérique a besoin des **deux** : un mouvement acceptable pour le navire peut quand même rompre une aussière mal dimensionnée, et inversement.

---

### 3.4 BS 6349 — Maritime Works (British Standard)

**Statut : PARTIELLEMENT VÉRIFIÉ — existence confirmée, éditions NON TROUVÉES.**

- **Éditeur :** BSI (British Standards Institution) — `https://knowledge.bsigroup.com`
- **Existence confirmée via Crossref** (type `standard`, publisher `BSI British Standards`) pour les titres *Maritime works*, *Maritime structures* et *Specific requirements for offshore structures*. ✅
- ⚠️ **Les éditions et années exactes n'ont PAS pu être vérifiées.** La boutique BSI (`knowledge.bsigroup.com`) est une **application React** qui rend son contenu côté client : le HTML servi ne contient aucune métadonnée de produit. Les miroirs (`standards.iteh.ai`) sont dans le même cas. Crossref ne retourne pas les années pour ces enregistrements de normes.

Structure de la série **à revérifier ligne à ligne sur BSI** :

| Partie | Titre (à confirmer) | Rôle pour l'amarrage |
|---|---|---|
| **BS 6349-1-1** | *Maritime works — General — Code of practice for planning and design for operations* | Cadre général |
| **BS 6349-1-2** | *General — Code of practice for assessment of actions* | Actions environnementales |
| **BS 6349-1-3** | *General — Code of practice for geotechnical design* | Géotechnique |
| **BS 6349-1-4** | *General — Code of practice for materials* | Matériaux |
| **BS 6349-2** | *Design of quay walls, jetties and dolphins* | Structures d'accostage |
| **BS 6349-4** | **Design of fendering and mooring systems** | ⭐ **La partie clé** |

**VALEURS NUMÉRIQUES NON TROUVÉES** — les critères numériques de mouvements de navire à quai de **BS 6349-4** n'ont pas été extraits : norme payante, aucun accès obtenu, aucune reproduction libre trouvée.

#### ⚠️ BS 6349-4 — état réel des éditions (VÉRIFIÉ sur le catalogue BSI)

Recherche `BS 6349-4` sur `knowledge.bsigroup.com` — **5 produits** retournés :

| Référence | Titre | Statut affiché | Date |
|---|---|---|---|
| **BS 6349-4:2026 - TC** | *Maritime works — Design of fendering and mooring systems. Code of practice* | **Current** | 28 févr. 2026 |
| **BS 6349-4:2014** | *Maritime works — Code of practice for design of fendering and mooring systems* | **Current** | 30 juin 2014 |
| BS 6349-4:1994 | *Maritime structures — Code of practice for design of fendering and mooring systems* | Withdrawn | 15 oct. 1994 |
| BS 6349-4:1985 | *Maritime structures — Design of fendering and mooring systems* | Withdrawn | 29 mars 1985 |
| 24/30505151 DC | *BS 6349-4 Maritime structures — Design of fendering and mooring systems. Code of practice* (projet) | Current | 26 nov. 2024 |

> **Interprétation :** les deux références marquées « Current » **ne sont pas deux éditions concurrentes**. `- TC` désigne une **Technical Change** (amendement technique) **appliquée à l'édition 2014** — la date 2026 est celle de l'amendement, pas d'une refonte. Le titre change légèrement (« Maritime works » au lieu de « Maritime structures », « Design of » retiré), ce qui reflète la mise à jour de la série. **L'édition de base reste 2014, amendée en 2026.**
>
> **Formulation correcte à citer :** « BS 6349-4:2014 (amendement technique TC 2026) ». **Ne pas écrire « BS 6349-4:2026 » comme s'il s'agissait d'une nouvelle édition** — c'est une erreur fréquente et elle changerait le millésime du texte de référence.
>
> **Réserve de provenance :** ces métadonnées viennent du catalogue BSI **via un proxy d'extraction de texte** (`knowledge.bsigroup.com` renvoie **403** en accès direct). Contenu et pagination **non vérifiés**. À recouper en accès direct avant usage contractuel.

#### ⚠️ BS 6349-1-1 — l'édition en vigueur est 2025, pas 2021

Le catalogue BSI affiche **`BS 6349-1-1:2025 - TC`**. **`BS 6349-1-1:2021` n'apparaît pas** dans les résultats. Le titre de l'édition en vigueur est *« planning and design for the asset lifecycle »*, et non *« planning and design for operations »*. ⚠️ Même réserve de provenance (proxy).

**Structure réelle des sous-parties « General »** — les `-1-1`, `-1-2`, `-1-3`, `-1-4` ne sont **pas quatre volets d'un même « General criteria »**, mais **quatre codes distincts** :

| Référence | Objet |
|---|---|
| BS 6349-1-1 | Planification et conception pour le **cycle de vie de l'actif** |
| BS 6349-1-2 | Évaluation des **actions** |
| BS 6349-1-3 | Conception **géotechnique** |
| BS 6349-1-4 | **Matériaux** |

> ⚠️ **Avertissement :** la numérotation a été remaniée lors des révisions 2010–2020, et `BS 6349-6` **n'apparaît pas** dans les résultats BSI. **Vérifier chaque référence sur `knowledge.bsigroup.com` avant citation dans un document d'ingénierie.**

---

### 3.5 ISO 19901-7 — Stationkeeping of floating offshore structures

**Statut : VÉRIFIÉ (via OpenAlex) — trois éditions identifiées, dont une révision 2026.**

- **Titre de l'édition 2013 et antérieures :** *Petroleum and natural gas industries — Specific requirements for offshore structures* — partie **7** : *Stationkeeping systems for floating offshore structures and mobile offshore units*
- **⭐ Titre de l'édition 2026 :** *Specific requirements for offshore structures* — Part 7: *Stationkeeping systems for floating offshore structures and mobile offshore units* (**ISO 19901-7:2026**). ⚠️ **Le préfixe « Petroleum and natural gas industries » a disparu du titre** — la norme s'est élargie au-delà du seul secteur pétrolier/gazier.
- **Éditions identifiées (OpenAlex) :**

| Édition | Statut |
|---|---|
| ISO 19901-7:**2005** | historique |
| ISO 19901-7:**2013** | remplacée |
| **ISO 19901-7:2026** | ✅ **édition en vigueur** |

> ⚠️ **Citer l'édition 2013 comme référence courante constitue une erreur d'une révision.** Pour un document destiné à un laboratoire, mentionner **ISO 19901-7:2026** (et signaler la 2013 seulement si l'on cite un texte historique).
> **Réserve de provenance :** l'identification des éditions provient d'**OpenAlex** (métadonnées bibliographiques), pas de la fiche produit ISO (`iso.org` → **403** sur toutes les pages, y compris l'OBP, dans cette session). Le nombre de pages (191) et le contenu détaillé **n'ont pas été vérifiés sur source primaire**.

- **Éditeur :** ISO — `https://www.iso.org` (accès web **403 Forbidden** sur toutes les tentatives)
- **Contenu attendu :** systèmes de maintien en position (mooring caténaire, tendu, positionnement dynamique), méthodologie de conception, facteurs de sécurité, analyses de défaillance.
- **Pertinence pour un jumeau numérique portuaire : INDIRECTE.** ISO 19901-7 est le cadre **offshore** du mouillage. Les navires de commerce à quai relèvent de **ROM 2.0-11**, **OCIMF MEG4** et **BS 6349-4**. ISO 19901-7 devient pertinent pour les **terminaux en mer** (SPM/MPM — voir PIANC, et les bouées SPM de Skikda au §1.4) et les structures flottantes.

---

### 3.6 ITTC — Recommended Procedures

**Statut : VÉRIFIÉ (URL) — registre officiel PDF téléchargé et lu.**

- **Document :** *ITTC Quality System Manual — Recommended Procedures and Guidelines — **Register***, document **0.0**, **Effective Date 2024, Revision 10**, approuvé par le Quality Systems Group de la **30ᵉ ITTC (2024)**, daté 08/2024.
- **URL (PDF) :** `https://ittc.info/downloads/quality-systems-manual/recommended-procedures-and-guidelines/`
- **Index :** `https://ittc.info/downloads/`

Numéros **confirmés mot pour mot dans le registre** :

| Numéro | Titre exact | Type | Date effet | Rév. |
|---|---|---|---|---|
| **7.5-02-07-02.1** | **Seakeeping Experiments** | P (Procedure) | **2024** | **08** |
| **7.5-02-06-01** | **Free Running Model Tests** | P | **2024** | **05** |
| **7.5-02-06-02** | **Captive Model Test Procedure** | P | **2024** | **07** |
| **7.5-02-06-03** | Validation of Manoeuvring Simulation Models | P | 2024 | 05 |
| **7.5-02-06-04** | Uncertainty Analysis for manoeuvring predictions based on captive manoeuvring tests | P | 2024 | 04 |
| **7.5-02-06-05** | Uncertainty Analysis for free running model tests | G (Guideline) | 2024 | 03 |
| **7.5-02-06-06** | Benchmark Data for Validation of Manoeuvring Predictions | G | 2024 | 01 |
| **7.5-02-06-07** | Captive Model Test for Underwater Vehicles | G | 2024 | 01 |
| **7.5-02-07-01.1** | Laboratory Modelling of Multidirectional Irregular Wave Spectra | G | 2017 | 01 |
| **7.5-02-07-01.2** | Laboratory Modelling of Waves | G | 2021 | 01 |
| **7.5-02-07-02** | **Seakeeping** (section) | — | — | — |
| **7.5-02-07-02.2** | Predicting of Power Increase in Irregular Waves from Model Tests | P | 2024 | 07 |
| **7.5-02-07-02.3** | Experiments on Rarely Occurring Events | P | 2024 | 07 |
| **7.5-02-01-01** | Guide to the Expression of Uncertainty in Experimental Hydrodynamics | P | 2014 | 02 |
| **7.5-01-01-01** | Ship Models | P | 2024 | 05 |

**Correction importante :** le prompt supposait « Manoeuvring » sous 7.5-02-07-03. **Faux** — la section **7.5-02-07-03** est une autre sous-section de *Loads and Responses*, et la **manœuvrabilité est la section 7.5-02-06 « Manoeuvrability »**, avec ses propres sous-procédures (voir tableau). Les deux familles sont **distinctes** :

- **7.5-02-06** → *Manoeuvrability* (essais de manœuvre : libre, captif, validation, incertitudes)
- **7.5-02-07** → *Loads and Responses* (seakeeping, spectres de vagues, événements rares)

**Pertinence pour le jumeau numérique d'un laboratoire d'études maritimes :** **7.5-02-07-02.1 Seakeeping Experiments** (rév. 08/2024) et **7.5-02-07-01.2 Laboratory Modelling of Waves** sont les deux procédures à citer pour justifier un protocole d'essai en bassin (génération de houle irrégulière, mesure des mouvements du navire amarré, incertitudes). **7.5-02-06-01/-02** couvrent les essais de manœuvre pour la navigabilité du chenal d'accès.

---

### 3.7 IMO — Code IS 2008 (Intact Stability)

**Statut : VÉRIFIÉ — reproduction conforme du Code (Rés. MSC.267(85)).**

- **Titre :** *International Code on Intact Stability, 2008* (code IS 2008), adopté par la **résolution MSC.267(85)** du 4 décembre 2008 (MSC 85, 26 nov. – 5 déc. 2008).
- **Source de vérification :** **MCA — *Marine Survey and Inspection Instructions*, MSIS 43 Rev 05.23**, qui reproduit le texte du Code et de ses amendements. PDF officiel téléchargé et lu. `imo.org` → **HTTP 500** sur toutes les pages IS Code ; `imorules.com` → **404** sur tous les miroirs ; Wayback → **aucun instantané**.

**Critères généraux de stabilité — partie A, §2.2 (VÉRIFIÉ, texte cité) :**

> « **2.2.1** The area under the righting lever curve (GZ curve) shall not be less than **0.055 metre-radians up to ϕ = 30°** angle of heel and not less than **0.09 metre-radians up to ϕ = 40°** or the angle of down-flooding ϕf if this angle is less than 40°. **Additionally, the area under the righting lever curve (GZ curve) between the angles of heel of 30° and 40°** or between 30° and ϕf, if this angle is less than 40°, **shall not be less than 0.03 metre-radians.** »
> « **2.2.2** The righting lever GZ shall be at least **0.2 m** at an angle of heel equal to or greater than 30°. »
> « **2.2.3** The maximum righting lever shall occur at an angle of heel **not less than 25°**. If this is not practicable, alternative criteria, based on an equivalent level of safety, may be applied subject to the approval of the MCA. »
> « **2.2.4** The initial metacentric height GM₀ shall not be less than **0.15 m**. »

| Critère | Valeur | Réf. § |
|---|---|---|
| Aire sous la courbe de GZ jusqu'à 30° | ≥ **0,055 m·rad** | 2.2.1 |
| Aire jusqu'à 40° (ou angle d'envahissement ϕf) | ≥ **0,09 m·rad** | 2.2.1 |
| ⭐ **Aire entre 30° et 40° (ou 30°–ϕf)** | ≥ **0,03 m·rad** | **2.2.1** |
| GZ à 30° | ≥ **0,20 m** | 2.2.2 |
| ⭐ **Angle du GZ maximal** | ≥ **25°** *(et non 30°)* | **2.2.3** |
| GM₀ initial | ≥ **0,15 m** | 2.2.4 |

> **Deux corrections importantes par rapport aux valeurs communément recopiées :**
> 1. **Le GZ maximal doit survenir à ≥ 25°, pas à 30°.** L'angle 30° concerne la valeur **minimale de GZ** (§2.2.2), pas l'angle du maximum.
> 2. **Le critère d'aire 30°–40° ≥ 0,03 m·rad est un critère distinct**, souvent omis, ajouté par amendement (MSC 85/26/Add.1/Corr.3/Rev.1 du 9 octobre 2018) en même temps que la suppression d'une note de bas de page.

**Pertinence : faible pour un jumeau portuaire.** Le code IS 2008 traite de la **stabilité à l'état intact du navire en eau calme et à la mer** — c'est une exigence de conception du navire, pas un critère d'acceptation au poste à quai. Les critères d'amarrage relèvent de la ROM 2.0-11 (§3.2.2). Le code IS devient pertinent si le jumeau doit vérifier la **stabilité d'un navire en cours de chargement/déchargement** (séquencement des cales, gîte admissible pendant les opérations).

---

## 4. CRITÈRES D'ACCEPTATION D'AMARRAGE — SYNTHÈSE

### 4.1 Ce qui EST confirmé avec valeurs numériques

✅ **Tableau 4.6.4.22 de la ROM 2.0-11** — mouvements admissibles en conditions d'exploitation, par type de navire et système de manutention (§3.2.2). **VÉRIFIÉ, valeur par valeur.**

✅ **Tableau 4.6.4.48 de la ROM 2.0-11** — mouvements admissibles en conditions fonctionnelles de permanence, par type et longueur de navire (§3.2.2). **VÉRIFIÉ.**

✅ **Cadre d'operatividad / modes d'arrêt** de la ROM 2.0-11 (§3.2.3). **VÉRIFIÉ structurellement.**

✅ ⭐ **Temps maximaux d'inopérabilité chiffrés — ROM 3.1-99, tableaux 7.4 et 8.2** (§4.2). **VÉRIFIÉ, valeur par valeur.** C'est la donnée de « downtime » que je croyais introuvable — elle existe, en heures/an, heures/mois et heures consécutives.

### 4.2 ⭐⭐ TEMPS D'INOPÉRABILITÉ CHIFFRÉS — ROM 3.1-99

**Statut : VÉRIFIÉ — extrait du PDF officiel ROM 3.1-99, pages imprimées 230-232 et 346-347.**

> ⚠️ **Ce sont des critères d'acceptation chiffrés de premier ordre pour la disponibilité d'un poste — exactement ce qu'un jumeau numérique doit restituer.** Ils étaient jusqu'ici manquants dans ce document.

#### Tableau 7.4 — « Requerimientos mínimos de servicio recomendados para tiempos máximos de inoperatividad »

| Type de port / zone | h/an | h/mois | h consécutives |
|---|---|---|---|
| **Ports de tout type** — zones d'accostage | **20 h/an** | 10 h/mois | 6 h |
| Ports de tout type — (2ᵉ ligne du tableau) | **100 h/an** | 10 h/mois | 6 h |
| Ports de tout type — (3ᵉ ligne) | **200 h/an** | 20 h/mois | 6 h |
| Zones 1 (pêche, plaisance, sportive) | 10 h/an | 2 h/mois | 1 h consécutive |
| Zones 1 — 2ᵉ ligne | 150 h/an | 15 h/mois | 6 h consécutives |
| Zones 1 plaisance/sportive (3) | 10 h/an | 2 h/mois | 1 h consécutive |
| **Autres ports** (3ᵉ catégorie) | **200 h/an** | 20 h/mois | 6 h consécutives |
| Autres ports — variante | 100 h/an | 10 h/mois | 6 h consécutives |
| Autres ports — variante | 200 h/an | 10 h/mois | 6 h consécutives |

> **Notes du tableau (VÉRIFIÉ) :** (1) les temps d'inopérabilité de ce tableau se réfèrent exclusivement à des conditions climatiques supérieures aux **Condiciones Límites de Operación** ; (3) les temps maximaux se calculent pour des valeurs de **H1 maximales**.

#### Tableau 8.2 — « Tiempos medios aceptables de cierre de un Area por pre-… »

| Catégorie | Condition 1 | Condition 2 |
|---|---|---|
| **Zones ouvertes à tout type de navires** | **200 h/an** ; 20 h/mois | **20 h/an** ; 4 h/mois |
| Zones ouvertes à tout type de navires — variante | **300 h/an** ; 30 h/mois | **20 h/an** ; 4 h/mois |
| Zones ouvertes à tout type de navires — variante | 40 h/an ; 20 h/mois | 200 h/an ; 20 h/mois |
| **Autres ports** | **400 h/an** ; 40 h/mois | **200 h/an** ; 20 h/mois |
| Autres ports — variante | 600 h/an ; 60 h/mois | — |
| Ports de tout type | 40 h/an ; 20 h/mois | 200 h/an ; 20 h/mois |
| Ports de tout type — variante | 500 h/an ; 50 h/mois | — |

> **Notes (VÉRIFIÉ) :** (1) les temps de ce tableau se réfèrent à la **fermeture de la zone** pour raisons climatiques ; (3) les temps se calculent pour les **Condiciones Límites de Operación**.

#### ⚠️ Point de méthode capital

> **Ces temps sont exprimés UNIQUEMENT en heures/an, heures/mois et heures consécutives — JAMAIS en jours.** Un jumeau qui raisonnerait en « jours d'arrêt par an » introduirait une erreur d'unité. Les valeurs « 20 h/an » et « 40 h/an » pour quais/accostages sont des **ordres de grandeur très contraignants** (moins de deux jours par an), cohérents avec des terminaux à forte valeur ajoutée, pas avec des postes polyvalents.

### 4.3 Ce qui n'est PAS confirmé

❌ **VALEURS NUMÉRIQUES NON TROUVÉES** — le tableau de critères de PIANC **rapport n° 24 / Bulletin 121 (1995)**. Document retiré du catalogue public.

❌ **VALEURS NUMÉRIQUES NON TROUVÉES** — les critères d'amorçage numériques de **BS 6349-4** (fendering & mooring), **OCIMF MEG4**, **ISO 19901-7**.

❌ **VALEURS NUMÉRIQUES NON TROUVÉES** — une **limite générale unique d'agitation en bassin portuaire**. Elle n'existe pas comme valeur normative : seules existent des limites par cas d'usage (Hs < 0,30 m pour la plaisance < 20 m, §3.2.2) et les seuils climatiques du tableau 8.1 de la ROM 3.1.

### 4.4 Tableau de correspondance des critères par type de poste

| Type de poste | Critère ROM applicable | Serré / tolérant |
|---|---|---|
| **Conteneurs** | Tab. 4.6.4.22, « Discontinuo: elevación » | **Le plus sévère de tous** (portique exigeant) : surge ±0,5 ; sway 0,6 ; heave ±0,4 ; roll ±0,5 |
| **Ferry / Croisière (passagers)** | Tab. 4.6.4.22, « Pasarela » | Très sévère en rotation : yaw ±0,1 ; pitch ±0,1 ; roll ±0,1 ; heave ±0,25 |
| **Ro-Ro (rampe)** | Tab. 4.6.4.22, trois variantes de rampe | Le **heave** est le paramètre critique (jusqu'à ±1,2 m en rampe latérale) |
| **Vrac solide** | Tab. 4.6.4.22, discontinu levage | Modéré : surge ±1,0 (chargement) à ±0,5 (déchargement) |
| **Pétrolier / Gazier** | Tab. 4.6.4.22, bras articulé | **Le plus tolérant** en surge (pétrolier ±3,5 ; gazier ±2,0), mais le gazier est très strict en rotations (±1°) |
| **Pêche** | Tab. 4.6.4.22 | Modéré, rotations larges (±1,5°) |

**Lecture d'ingénierie :** un poste à conteneurs est plus contraignant qu'un poste pétrolier sur presque tous les axes. Un terminal GNL est le plus exigeant en rotation (bras cryogénique). Le heave pilote les opérations Ro-Ro. C'est exactement la hiérarchie à câbler dans le jumeau numérique.

---

## 5. CLIMAT DE HOULE EN ALGÉRIE

**Statut : SUBSTANTIELLEMENT VÉRIFIÉ.** Les valeurs ci-dessous ont été extraites de **PDF en libre accès ouverts et lus pendant cette session** (Hemdane 2016, Mezouar 2019, Sallaye 2025, Cavaleri 2005), sauf mention contraire explicite. Les cas non résolus sont déclarés au §5.7.

### 5.1 ⭐ Tableau de synthèse — climat de houle vérifié

| Zone | Hs (m) | Tp / T (s) | Direction | Saison | Source | Statut |
|---|---|---|---|---|---|---|
| **Baie de Zemmouri** (~50 km E d'Alger) | 0,25 – **6** (extrêmes) ; **0,75–1,75** les plus fréquents ; > 2,75 m en Q1/Q4 | **5,03 – 8,1** | **NE 42 %** et **W 29 %** | annuel, MEDATLAS **1999–2004** | Mezouar & Ciortan 2019 | ✅ **VÉRIFIÉ (PDF)** |
| **Baie d'Alger + Alger–Tipaza** (SWAN) | **1,0 – 2,0** (« houles fréquentes ») ; **1,5 m** en entrée de modèle | **6** (forçage) ; **4,9** (période pic au déferlement) | **WNW (300°)** et **NNE (20–40°)** | rose annuelle | Hemdane, Bouhmadouche & Atroune 2016 | ✅ **VÉRIFIÉ (PDF)** |
| **Baie de Mostaganem** | **5,44 / 5,16 / 4,72** (3 cas de forçage) | **8,10 / 8,00 / 8,25** | **NNE 22,5°**, **NW 315°**, **W 270°** | rose annuelle 2020, base **Infoplaza Marin 1992–2021** | Sallaye & al. 2025 | ✅ **VÉRIFIÉ (PDF)** |
| **Baie de Mostaganem** — périodes par secteur | — | NNE **8–10 s** ; W **7–8 s** | vents W/SW hiver, N/NE été | saisonnier | Sallaye & al. 2025 | ✅ VÉRIFIÉ (PDF) |
| **Littoral algérien** — zone de déferlement | **0,1 – 2,2** devant jetée/falaises ; **0,42 – 1,2** sur plages sableuses | 8,10 / 8,00 / 8,25 | NNE / NW / W | cas de forçage MIKE 21 | Sallaye & al. 2025 | ✅ VÉRIFIÉ (PDF) |
| **Baie d'Alger** — plages est (Bateau-Cassé, Stamboul) | **1,5 – 2,1** (moyenne) | non publiée | **Ouest** | **hiver** | Dahmani & al. 2021, *ECSS* | ⚠️ **SECONDAIRE (résumé seul)** |
| **Baie d'Alger** — mêmes plages | **≤ 1** (« ne dépasse pas 1 m ») | non publiée | **Nord-Est** | **été** | Dahmani & al. 2021 | ⚠️ SECONDAIRE (résumé) |
| **Méditerranée O/S — 50ᵉ centile** | **jusqu'à 1,5** hiver ; ~1,0 printemps ; 1,0 automne | — | — | 1981–2019 | Barbariol & al. 2021 | ✅ VÉRIFIÉ (texte intégral) |
| **Méditerranée — 99ᵉ centile max** | **jusqu'à 5,5** hiver (Golfe du Lion / mer de Sardaigne) ; 4,5 printemps/automne ; 4,0 été | — | Mistral (NW) | 1981–2019 | Barbariol & al. 2021 | ✅ VÉRIFIÉ |
| **Côte algérienne — tendance** | **+5 cm/décennie** sur le Hs hivernal typique au large | — | — | 1981–2019 | Barbariol & al. 2021 (Fig. 9A) | ✅ VÉRIFIÉ |
| **ZEE algérienne — P99 annuel** | **≈ 6** (max enregistré) | — | croît vers l'**est** | 1993–2019 | Khoudiri & al. 2026, *PLoS One* | ✅ VÉRIFIÉ (PDF) |
| **Méditerranée — Hs max mesuré** | **10** (max mesuré), modèles suggérant davantage | — | — | climatologie | Cavaleri 2005 | ✅ VÉRIFIÉ (PDF) |

### 5.2 ⭐ La baie d'Alger — ce qui est réellement documenté

**Deux sources indépendantes convergent sur la structure directionnelle :**

1. **Hemdane & al. (2016)** — modélisation SWAN du littoral Alger–Tipaza. Reprend Leclaire (1972) : « des observations complémentaires effectuées à Beni Saf, Arzew, Bougie et Bône nous ont montré que **l'Algérois était à cet égard, en première analyse, suffisamment représentatif de l'ensemble**. Ce régime saisonnier se caractérise par une **rose annuelle où apparaissent deux directions privilégiées, WNW (300°) et NNE (20-40°)**. »
   - Hauteurs de vagues **fréquentes : 1 à 2 m**. Valeur d'entrée du modèle : **Hs = 1,5 m, T = 6 s**.
   - **Période pic au déferlement : 4,9 s** (tables de résultats, zone de déferlement).

2. **Dahmani & al. (2021)** — plages orientales de la baie d'Alger (⚠️ résumé seul, texte payant) :
   - **hiver, secteur Ouest : Hs moyenne 1,5 – 2,1 m**
   - **été, secteur Nord-Est : Hs ≤ 1 m**
   - courant longshore 0,17–0,27 m/s ; courant d'arrachement 0,24 m/s

**Lecture d'ingénieur pour le jumeau numérique :**
- Le régime est **double et saisonnier opposé** : houle d'**ouest dominante et énergétique en hiver** (celle qui pilote les critères ROM 2.0-11), houle de **NE plus faible en été**.
- Les **périodes sont courtes** : 4,9 à 8,1 s selon les sites et les saisons — **très en dessous de la plage 10–20 s** à laquelle la ROM 2.0-11 calibre ses tableaux. **Conséquence directe : les critères ROM sont conservateurs pour l'Algérie sur l'axe des périodes.** Les notes des tableaux 4.6.4.22 et 4.6.4.48 prévoient explicitement le cas des périodes **plus longues** (valeurs admissibles majorées), pas plus courtes — à traiter comme un point de vigilance méthodologique, pas comme une simplification.
- La houle de **tempête arrive du NW (Mistral)**, cohérent avec le corridor Golfe du Lion → côte algérienne.

### 5.3 Pourquoi les périodes méditerranéennes sont courtes — citation sourcée

Citation exacte, vérifiée dans le PDF :

> « In principle, the different wave regime in the enclosed seas, **characterised by a substantial lack of swell**, could imply a different calibration. At least within the accuracy of our research, this was found not to be the case. »
> — Cavaleri, L. (2005), *Advances in Geosciences* 2, 255–257

Cette source établit le **manque structurel de houle en mer fermée** — donc une **mer de vent courte, à basses périodes**. Elle **ne donne pas** de fourchette chiffrée de Tp. La fourchette chiffrée réellement publiée pour le secteur algérien est celle de Mezouar 2019 (**5,03–8,1 s**) et de Hemdane 2016 (**4,9 s** au déferlement).

⚠️ **Aucune source trouvée n'énonce explicitement « Tp méditerranéen typiquement X–Y s contre Z en Atlantique »** — cette formulation comparative n'est pas sourçable et ne doit pas être citée.

**Autres données Cavaleri (VÉRIFIÉ, PDF) :**
- Hs max mesuré en Méditerranée : **10 m**.
- **Biais des modèles en mer fermée :** rapport modèle/satellite pour Hs descendant jusqu'à **0,4**, soit une **sous-estimation pouvant atteindre −60 %** (ECMWF vs ERS-1/2 et Topex).

### 5.4 ⚠️ Valeurs extrêmes par période de retour — état réel

| Site | Périodes | Statut |
|---|---|---|
| **Baie d'Alger** | 10 / 50 / 100 ans | ❌ **VALEURS NON TROUVÉES** |
| **Littoral algérien (général)** | 10 / 50 / 100 ans | ❌ **VALEURS NON TROUVÉES** en texte lisible |
| **Bethioua (Oran, ~400 km à l'Ouest d'Alger)** | 1, 5, 10, 50, 100 ans | ⚠️ **Article existant, tableaux présents, VALEURS ILLISIBLES** — Tableaux 8 et 10 du PDF en police subset sans table ToUnicode ; extraction textuelle impossible sans OCR. Thomaskutty & al. 2018. |

**Borne supérieure régionale utilisable :** 99ᵉ centile **jusqu'à 5,5 m** en hiver (Golfe du Lion / mer de Sardaigne) — Barbariol & al. 2021, VÉRIFIÉ.

> **Pour la baie d'Alger, aucune valeur Hs(T10/T50/T100) publiée en libre accès n'a été trouvée.** Une analyse d'extrêmes dédiée (ajustement GEV / GPD sur réanalyse Copernicus) reste à produire.

### 5.5 Sources et fournisseurs de données — URLs vérifiées

| Source | Produit / référence | Couverture | URL | Statut |
|---|---|---|---|---|
| **Copernicus Marine** | `MEDSEA_ANALYSISFORECAST_WAV_006_017` — Waves Analysis & Forecast, **WAM Cycle 6**, **1/24°**, horaire, **24 directions × 32 fréquences**, assimilation Hs altimétrique + vent 10 m, forçage ERA5/ECMWF, **2 cycles/jour, 10 j d'horizon** ; DOI **10.48670/mds-00373** | Med + Atlantique jusqu'à 18,125°W | `https://data.marine.copernicus.eu/product/MEDSEA_ANALYSISFORECAST_WAV_006_017/description` | ✅ **VÉRIFIÉ** |
| **Copernicus Marine** | `MEDSEA_MULTIYEAR_WAV_006_012` — Waves **Reanalysis**, WAM 4.6.2, grille imbriquée Atlantique Nord 1/6° → Med **1/24°**, depuis le **1ᵉʳ janvier 1985**, horaire ; variables Hs / Tp / Tm02 / direction / **houle primaire et secondaire** | Med, 30,19°N–45,98°N / −18,12°E–36,29°E | `https://data.marine.copernicus.eu/product/MEDSEA_MULTIYEAR_WAV_006_012/description` | ✅ **VÉRIFIÉ** |
| **MEDATLAS / WW-Medatlas** | *Wind and Wave Atlas of the Mediterranean Sea*, 420 pp., The Medatlas Group, **2004** — ~200 points à 1°, avec période et direction par point | Med entier | (atlas, pas d'accès libre en ligne) | ✅ VÉRIFIÉ (méta) |
| **Hindcast SWAN Amarouche** | SWAN 3 km forcé CFSR, calibré sur bouée **Azeffoune** + 11 bouées ouest-Med ; scatter index **30 %** sur Hs, **19 %** sur période moyenne | bassin algérien | `https://doi.org/10.1016/j.apor.2019.01.014` | ✅ VÉRIFIÉ (résumé) |
| **Hindcast SWAN 39 ans** | ressource, distribution Hs / période d'énergie / directions ; ~**7,5 kW/m** en zone ouest | littoral algérien | `https://doi.org/10.1016/j.renene.2020.02.040` | ⚠️ SECONDAIRE (résumé) |
| **WW3 + ERA5** | climatologie 1980–2019, validation altimétrie, centiles 50 et 99 saisonniers | Méditerranée | `https://doi.org/10.3389/fmars.2021.760614` | ✅ VÉRIFIÉ (texte intégral) |
| **Réanalyse haute résolution** | mention explicite des côtes algériennes ; plus fortes houles dans le corridor **Golfe du Lion → Algérie** (Mistral/Tramuntana) | Méditerranée | `https://doi.org/10.3389/fmars.2022.991504` | ✅ VÉRIFIÉ (texte intégral) |
| **Base Infoplaza Marin** | `waveclimate.com`, hindcast 1992–2021 | mondiale | `https://www.waveclimate.com` | ⚠️ SECONDAIRE (commercial) |
| **EMODnet** | portail géo-viewer | Europe | `https://emodnet.ec.europa.eu/geoviewer/` | ⚠️ PARTIEL (sous-pages 404) |
| **INRH (Algérie)** | météocéanographie | Algérie | — | ❌ **NON TROUVÉ** — aucune publication Hs/houle indexée sous ce nom |
| **CANDHIS (France)** | réseau de houlographes | France métropolitaine | — | ❌ **NON APPLICABLE** à l'Algérie |

### 5.6 ⚠️ Avertissement majeur — biais des modèles en mer fermée

**VÉRIFIÉ (Cavaleri 2005, PDF) :** en mer fermée, le rapport modèle/satellite pour Hs peut descendre jusqu'à **0,4**, soit une **sous-estimation allant jusqu'à −60 %** (comparaison ECMWF vs altimétrie ERS-1/2 et Topex).

**Conséquence pour le jumeau :** une sortie brute de modèle méditerranéen (y compris ERA5 ou Copernicus) **ne doit jamais être utilisée sans validation altimétrique locale**. Le hindcast Amarouche 2019 donne, lui, un scatter index de **30 % sur Hs** après calibration — c'est l'ordre de grandeur d'incertitude à propager.

### 5.7 Récapitulatif du climat de houle

| Grandeur demandée | Valeur | Statut |
|---|---|---|
| Hs fréquentes baie d'Alger (hiver, W) | **1,5 – 2,1 m** | ⚠️ SECONDAIRE (résumé Dahmani 2021) |
| Hs fréquentes baie d'Alger (été, NE) | **≤ 1 m** | ⚠️ SECONDAIRE |
| Hs d'entrée de modèle Alger–Tipaza | **1,5 m** | ✅ VÉRIFIÉ (Hemdane 2016) |
| **Tp / T au déferlement (Alger)** | **4,9 s** | ✅ **VÉRIFIÉ (PDF)** |
| **Tp de forçage (Alger)** | **6 s** | ✅ **VÉRIFIÉ (PDF)** |
| **Tp houles dominantes (Zemmouri)** | **5,03 – 8,1 s** | ✅ **VÉRIFIÉ (PDF)** |
| **Directions dominantes (Alger)** | **WNW 300°** et **NNE 20–40°** | ✅ **VÉRIFIÉ (PDF)** |
| Directions (Zemmouri) | NE 42 %, W 29 % | ✅ VÉRIFIÉ (PDF) |
| Directions (Mostaganem) | NNE 22,5°, NW 315°, W 270° | ✅ VÉRIFIÉ (PDF) |
| Hs max ZEE algérienne (P99) | **≈ 6 m** | ✅ VÉRIFIÉ (PLoS One 2026) |
| Hs max mesuré Méditerranée | **10 m** | ✅ VÉRIFIÉ (Cavaleri 2005) |
| 99ᵉ centile Med (borne haute) | **jusqu'à 5,5 m** hiver | ✅ VÉRIFIÉ (Barbariol 2021) |
| Tendance Hs hiver au large Algérie | **+5 cm/décennie** | ✅ VÉRIFIÉ (Barbariol 2021) |
| **Hs par période de retour (10/50/100 ans) — baie d'Alger** | — | ❌ **VALEURS NON TROUVÉES** |
| **Hs par période de retour — littoral algérien** | — | ❌ **VALEURS NON TROUVÉES** (Bethioua : article existe, tableaux illisibles) |
| Rose des houles chiffrée du **port** d'Alger | — | ❌ **NON TROUVÉE** (roses disponibles : Alger–Tipaza WNW/NNE, Mostaganem) |
| Série in-situ nommée en baie d'Alger | — | ❌ **NON TROUVÉE** (bouée de calibration Amarouche = Azeffoune, non documentée publiquement) |
| Hs au poste à quai (agitation résiduelle) | — | ❌ **NON TROUVÉE** — nécessite une étude d'agitation dédiée |


## 6. RECOMMANDATIONS POUR LE JUMEAU NUMÉRIQUE

1. **Piloter l'acceptabilité par la ROM 2.0-11 directement.** Les tableaux 4.6.4.22 et 4.6.4.48 sont numériquement complets et libres d'accès — ce sont les seuls critères d'amarrage chiffrés que j'aie pu vérifier intégralement. Ils couvrent les six degrés de liberté par type de navire et par mode opératoire.
2. **Câbler le diagramme d'operatividad** (4 modes d'arrêt, probabilité conjointe, simultanéité) comme modèle de disponibilité du poste. C'est le « downtime » au sens propre, et c'est paramétrique par projet.
2bis. ⭐ **Câbler les temps d'inopérabilité chiffrés de la ROM 3.1-99 (tableaux 7.4 et 8.2, §4.2)** comme **contraintes de service** du jumeau : 20 h/an, 10 h/mois, 6 h consécutives pour des zones d'accostage en port de tout type. **En heures, jamais en jours.** C'est le seul critère de disponibilité numérique vérifié du corpus.
3. **Distinguer strictement deux états limites :** *exploitation* (chargement/déchargement — Tab. 4.6.4.22) vs *permanence* (navire à quai sans opération — Tab. 4.6.4.48). Un jumeau qui n'a qu'un seul seuil est faux.
4. **Propager l'incertitude de période.** Les critères sont valables pour T = 10–20 s ; hors de cette plage, la ROM autorise explicitement des valeurs supérieures. Un jumeau doit donc porter la période comme variable d'entrée, pas comme constante cachée.
5. **Traiter Hs < 0,30 m** comme seuil de confort pour la petite plaisance — c'est le seul critère d'agitation en hauteur de houle directement chiffré dans la ROM 2.0-11.
6. **Compléter par PIANC MarCom WG 186 (2025)** pour l'évaluation d'amarrage des grands navires, et **PIANC Report 121 (2014)** pour les chenaux d'accès.

### 6.1 Recommandations spécifiques au corpus algérien

7. **Trois cas d'école à câbler en priorité**, parce qu'ils couvrent tout le spectre d'exposition :
   - **Djen Djen** — site **exposé** (4 550 m de digues pour 210 ha, à −18,20 m), terminal 2 M EVP/an, **zéro donnée d'agitation publiée**. C'est le cas où les critères ROM 2.0-11 « Porte-conteneurs » (±0,5 m / ±0,5°) seront les plus souvent dépassés. **La première étude à commander.**
   - **Skikda** — seul port avec **agitation chiffrée** (ressac 15-40 cm, houle O-NW 0 à >3 m) et postes hydrocarbures complets jusqu'à −14,50 m + bouées SPM 320 m. Le cas « terminal pétrolier » avec données réelles.
   - **Arzew** — mieux abrité d'Algérie (djebel Orousse), **29 postes documentés**, tirant record **20 m** sur postes intégrés au brise-lames. Le cas « port abrité » de référence.
8. **Ne jamais confondre tirant nominal et tirant dragé.** Tous les sites EPE publient des valeurs de projet. Un jumeau doit porter un état de dragage daté par poste, sinon il acceptera des navires que le port refuse en réalité.
9. **Porter le référentiel vertical** (zéro hydrographique local vs zéro des cartes) comme attribut explicite — Annaba référence ses profondeurs au **NGA**. Sans ça, les calculs de tirant d'eau sous quille sont faux.
10. **Modéliser l'agitation manquante** plutôt que l'inventer : réanalyse ERA5/Copernicus → modèle de propagation SWAN → agitation au poste. **7 ports sur 10 n'ont aucune donnée publiée.** Ne jamais extrapoler Skikda ou Béjaïa vers un autre port.
11. **Traiter Djen Djen séparément** dans la base : le Quai Ouest (−18,20 m, 1 060 m, 30 ha) et le quai conteneurs « 14 m » de Wikipédia sont **deux structures distinctes**. Les additionner produirait une capacité fictive.

---

## 7. LISTE DES RÉFÉRENCES (URLs)

### Sources primaires consultées et exploitées

1. **Puertos del Estado — Recomendaciones para Obras Marítimas (catalogue officiel)**
   `https://www.puertos.es/servicios/publicaciones/recomendaciones-para-obras-maritimas`
2. **ROM 2.0-11 — Obras de atraque y amarre (Tomos I y II), PDF officiel (617 p.)**
   `https://www.puertos.es/system/files/2024-04/ROM%202.0-11.pdf`
3. **ROM 3.1-99 — Configuración marítima de los puertos: Canales de acceso y áreas de flotación**
   `https://www.puertos.es/system/files/2024-04/ROM%203.1-99.pdf`
4. **ROM 0.3-91 — Oleaje. Anejo 1. Clima marítimo en el litoral español**
   `https://www.puertos.es/system/files/2024-04/ROM%200.3-91.pdf`
5. **ROM 0.0-01 — Procedimiento general y bases de cálculo**
   `https://www.puertos.es/system/files/2024-04/ROM%200.0-01.pdf`
6. **ROM 1.0-09 — Obras de abrigo**
   `https://www.puertos.es/system/files/2024-04/ROM%201.0-09.pdf`
7. **ROM 2.0-08 — Recomendaciones para el proyecto y ejecución en obras de atraque y amarre**
   `https://www.puertos.es/system/files/2024-04/ROM%202.0-08.pdf`
8. **PIANC — Mooring of large ships at quay walls (MarCom WG 186, janvier 2025)**
   `https://www.pianc.org/publication/mooring-of-large-ships-at-quay-walls/`
9. **PIANC — Harbour Approach Channels — Design Guidelines (Report 121, 2014)**
   `https://www.pianc.org/publication/harbour-approach-channels-design-guidelines/`
10. **PIANC — Ship handling simulation dedicated to channel and harbour design (WG 171)**
    `https://www.pianc.org/publication/ship-handling-simulation-dedicated-to-channel-and-harbour-design/`
11. **PIANC — Fender Guidelines 2024**
    `https://www.pianc.org/publication/pianc-fender-guidelines-2024/`
12. **PIANC — Accidental impacts from ships on fixed structures**
    `https://www.pianc.org/publication/accidental-impacts-from-ships-on-fixed-structures/`
13. **PIANC — Recommendations for the Design and Assessment of SPM and MPM Facilities**
    `https://www.pianc.org/publication/recommendations-for-the-design-and-assessment-of-single-point-spm-and-multi-point-mooring-mpm-facilities/`
14. **PIANC — Recommendations for liquid and gas marine terminals**
    `https://www.pianc.org/publication/recommendations-for-the-design-and-assessment-of-liquid-and-gas-marine-terminals-handling-fossil-based-and-clean-alternative-fuels-and-cargoes/`
15. **PIANC — Catalogue MarCom**
    `https://www.pianc.org/publications/marcom/`
16. **ITTC — Quality Systems Manual, Recommended Procedures and Guidelines, Register (doc. 0.0, rév. 10, 2024)** — PDF officiel lu
    `https://ittc.info/downloads/quality-systems-manual/recommended-procedures-and-guidelines/`
17. **ITTC — Downloads (index)**
    `https://ittc.info/downloads/`
18. **Copernicus Marine Service — MEDSEA_ANALYSISFORECAST_WAV_006_017 (Mediterranean Sea Waves Analysis and Forecast)** — fiche produit lue
    `https://data.marine.copernicus.eu/product/MEDSEA_ANALYSISFORECAST_WAV_006_017/description`
19. **Khoudiri S. et al. (2026). Multi-source technical assessment and turbine-based energy yield for offshore wind farms: A case study of the Algerian coast. PLoS One 21(5): e0348181.** — PDF accès ouvert téléchargé et lu (source de Hs ≈ 6 m)
    `https://doi.org/10.1371/journal.pone.0348181`
    PDF : `https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0348181&type=printable`
20. **Ameziane K. et al. (2020). Wave energy resource assessment along the Algerian coast based on 39-year wave hindcast. Renewable Energy.** — résumé vérifié, texte payant
    `https://doi.org/10.1016/j.renene.2020.02.040`
21. **Wave Energy Potential in the Mediterranean and Black Seas: A 15-Year Hindcast and Ocean Current Influence. Technical Annals, 2024.** — résumé vérifié (Mistral / Golfe du Lion → côte algérienne)
    `https://doi.org/10.12681/ta.40681`
22. **Hemdane Y., Bouhmadouche M. & Atroune F. (2016). Identification des zones côtières à fort potentiel en énergie marine renouvelable. Revue des Énergies Renouvelables 19(4) 543–552.** — ⭐ **PDF téléchargé et lu** : rose Alger–Tipaza **WNW 300° / NNE 20–40°**, Hs 1,5 m, **T 6 s**, **Tp déferlement 4,9 s**
    `https://doi.org/10.54966/jreen.v19i4.593`
    PDF : `https://revue.cder.dz/index.php/rer/article/download/593/1273`
23. **Mezouar K. & Ciortan R. (2019). Ovidius University Annals — Civil Engineering 21(1).** — ⭐ **PDF téléchargé et lu** : Zemmouri, **Tp 5,03–8,1 s**, **NE 42 % / W 29 %**, MEDATLAS 1999–2004
    `https://doi.org/10.2478/ouacsce-2019-0001`
    PDF : `https://content.sciendo.com/downloadpdf/journals/ouacsce/21/1/article-p7.pdf`
24. **Sallaye M. et al. (2025). Naše more 72(1) 1–12.** — ⭐ **PDF téléchargé et lu** : Mostaganem, **Hs 5,44 / 5,16 / 4,72 m**, **Tp 8,10 / 8,00 / 8,25 s**, **NNE 22,5° / NW 315° / W 270°**
    `https://doi.org/10.17818/nm/2025/1.1`
    PDF : `https://www.nasemore.com/wp-content/uploads/2025/06/1.-Sallaye.pdf`
25. **Cavaleri L. (2005). The wind and wave atlas of the Mediterranean Sea — the calibration phase. Advances in Geosciences 2, 255–257.** — ⭐ **PDF accès ouvert téléchargé et lu** : citation « substantial lack of swell », Hs max mesuré **10 m**, biais modèles jusqu'à **−60 %**
    `https://doi.org/10.5194/adgeo-2-255-2005`
    PDF : `https://adgeo.copernicus.org/articles/2/255/2005/adgeo-2-255-2005.pdf`
26. **Barbariol F. et al. (2021). Wind Waves in the Mediterranean Sea: An ERA5 Reanalysis Wind-Based Climatology. Frontiers in Marine Science 8:760614.** — texte intégral lu : centiles 50/99 saisonniers, **99ᵉ jusqu'à 5,5 m** hiver, tendance **+5 cm/décennie** au large de l'Algérie
    `https://doi.org/10.3389/fmars.2021.760614`
27. **Copernicus Marine — MEDSEA_MULTIYEAR_WAV_006_012 (Waves Reanalysis, WAM 4.6.2, 1/24°, depuis le 1ᵉʳ janvier 1985)** — fiche produit vérifiée
    `https://data.marine.copernicus.eu/product/MEDSEA_MULTIYEAR_WAV_006_012/description`
28. **Amarouche K. et al. (2019). Evaluation of a high-resolution wave hindcast model SWAN for the West Mediterranean basin. Applied Ocean Research 86.** — résumé vérifié : scatter index **30 % Hs / 19 % période**, bouée **Azeffoune**
    `https://doi.org/10.1016/j.apor.2019.01.014`
29. **Réanalyse haute résolution Méditerranée — corridor Golfe du Lion → Algérie (Mistral/Tramuntana). Frontiers in Marine Science, 2022.** — texte intégral vérifié
    `https://doi.org/10.3389/fmars.2022.991504`
30. **Thomaskutty et al. (2018). Oceanography & Fisheries Open Access Journal 6(4):555695.** — article ouvert ; tableaux de périodes de retour (Bethioua) **présents mais illisibles** (police subset sans ToUnicode)
    `https://doi.org/10.19080/OFOAJ.2018.06.555695`
31. **Spatio-temporal variability of wave-storm regimes along the Algerian coast (1992–2022). Theoretical and Applied Climatology, 2026.** — SECONDARY, texte clos — **à acquérir en priorité**
    `https://doi.org/10.1007/s00704-026-06516-0`
32. **Coastal processes and nearshore hydrodynamics under high contrast wave exposure, Bateau-cassé and Stamboul coasts, Algiers Bay. Estuarine, Coastal and Shelf Science, 2021.** — ⚠️ SECONDARY, `oa_status: closed` — seule source chiffrée sur la baie d'Alger
    `https://doi.org/10.1016/j.ecss.2021.107169`
33. **Nearshore and regional validation of the WAVEWATCH III and SWAN wave models… Barcelona Bay and Algerian coast. Meteorologiya i Gidrologiya, 2023.** — résumé vérifié (référence méthodologique de validation)
    `https://doi.org/10.52002/0130-2906-2023-3-102-118`
34. **OCIMF — Mooring Equipment Guidelines (MEG4), 4ᵉ édition, 2018** — fiche éditeur lue
    `https://www.ocimf.org/publications/books/mooring-equipment-guidelines-meg4`
    Catalogue : `https://www.ocimf.org/publications/books`
35. **Groupe SERPORT — site officiel** (⚠️ **`serport.dz` ne résout pas ; le domaine réel est `g-serport.dz`**) — VÉRIFIÉ HTTP 200
    `https://www.g-serport.dz`
36. **Entreprise Portuaire d'Annaba (EPAN) — Caractéristiques techniques** (tableau des 22 postes, 3 680 ml, −14,00 m) — VÉRIFIÉ, lu directement
    `https://annaba-port.com/fr/caracteristiques-techniques`
37. **Entreprise Portuaire de Skikda (EPS)** (postes général cargo + hydrocarbures, bouées SPM, capacités) — VÉRIFIÉ
    `https://www.skikda-port.com`
38. **Port d'Alger (EPAL)** (5 digues 6 km, 34 quais, 8 352 m, passes 176/12 et 240/16) — VÉRIFIÉ
    `https://www.portalger.dz`
39. **Entreprise Portuaire de Béjaïa (EPB)** (tirants 13,5/12,5 m, 22 postes, schéma directeur) — VÉRIFIÉ
    `https://www.portdebejaia.dz`
40. **Entreprise Portuaire d'Arzew** (29 postes, brise-lames B1-B3 à 20 m) — VÉRIFIÉ
    `https://www.arzewports.dz`
41. **Entreprise Portuaire de Djen Djen — site officiel** (210 ha, −18,20 m, digues 3 400 + 1 150 m) — **VÉRIFIÉ via instantané Wayback** (site direct inaccessible : TLS Schannel local)
    `https://djendjen-port.dz` → archive : `http://web.archive.org/web/20261023123336/https://djendjen-port.dz/`
    page « le-port » : `http://web.archive.org/web/20261023123336/https://djendjen-port.dz/le-port/`
42. **Entreprise Portuaire de Mostaganem** (passe NO 12 m, bassin 8,32 m, 10+2 postes)
    `https://www.port-mostaganem.com.dz`
43. **Port de Ghazaouet** (1 679 ml, 10 postes, trafic avr-2026)
    `https://www.portdeghazaouet.com`
44. **Entreprise Portuaire d'Oran (EPO)**
    `https://www.epo.dz`
45. **Port de Ténès**
    `https://www.portdetenes.dz`
46. **Ministère de l'Intérieur, des Collectivités locales et des Transports** (tutelle)
    `https://www.mt.gov.dz`
47. **ANEXAL — Association Nationale des Exportateurs Algériens** (⚠️ **n'est PAS une société de dragage**) — VÉRIFIÉ
    `https://www.anexal.dz`
48. **Wayback Machine — API de disponibilité et index CDX** (utilisés pour vérifier le site Djen Djen)
    `https://archive.org/wayback/available?url=djendjen-port.dz`
    `http://web.archive.org/cdx/search/cdx?url=djendjen-port.dz*&output=text`

### Sources à interroger (accès non abouti dans cette session)

49. **BSI — Knowledge (boutique normes, application React : contenu non indexable en HTML brut)** `https://knowledge.bsigroup.com`
50. **ISO — organisation (403 Forbidden sur toutes les pages produit)** `https://www.iso.org`
51. **ISO — OBP (Online Browsing Platform)** `https://www.iso.org/obp/` *(403)*
52. **IMO — Code IS 2008** `https://www.imo.org` *(HTTP 500 sur les pages IS Code)*
53. **iTeh Standards (miroir, SPA non indexable)** `https://standards.iteh.ai`
54. **EMODnet** `https://emodnet.ec.europa.eu`
55. **Copernicus Climate Data Store (ERA5)** `https://cds.climate.copernicus.eu`
56. **Groupe SERPORT — ancien domaine `serport.dz`** ⚠️ **DNS N'AYANT PAS RÉSOLU** ; utiliser `g-serport.dz` (réf. 35)
57. **Puertos del Estado** `https://www.puertos.es`
58. **Crossref API** (vérification de l'existence des normes BS 6349 et ISO 19901-7) `https://api.crossref.org`
59. **OpenAlex API** `https://api.openalex.org`
60. **Wikipédia FR — Liste des ports d'Algérie** (SECONDAIRE — utilisé pour le cadre national uniquement)
    `https://fr.wikipedia.org/wiki/Liste_des_ports_d'Algérie`

---

## 8. ÉTAT DES LIEUX — CE QUI RESTE À COMPLÉTER

| Sujet | État | Action requise |
|---|---|---|
| Critères numériques d'amarrage (6 DDL, par navire) | ✅ **VÉRIFIÉ** — ROM 2.0-11 tab. 4.6.4.22 & 4.6.4.48 | Câblage direct possible |
| Cadre d'operatividad / downtime | ✅ **VÉRIFIÉ** structurellement | Extraire les probabilités cibles par mode |
| PIANC Report 121 / 2014 (chenaux) | ✅ **VÉRIFIÉ** (titre, numéro, année, URL) | Achat pour valeurs numériques |
| PIANC MarCom WG 186 / 2025 (amarrage) | ✅ **VÉRIFIÉ** (titre, code, année, contenu, URL) | Achat pour contenu détaillé |
| PIANC Report 24 / Bulletin 121 (1995) | ❌ **RETIRÉ du catalogue public** | Recherche en bibliothèque / base membres PIANC |
| ROM 3.1-99 | ✅ **VÉRIFIÉ** (titre réel ≠ supposé) | Extraire critères d'accessibilité maritime |
| ROM 0.0-01 | ✅ **VÉRIFIÉ** (titre, URL) | — |
| OCIMF MEG4 (2018) | ✅ **VÉRIFIÉ** (4ᵉ éd., 2018, contenu, termes LDBF/WLL, règle 100–105 %, URL) | Câblage direct possible |
| BS 6349 parties 1/2/4 | ✅ **VÉRIFIÉ (catalogue BSI, via proxy)** — 6349-4 : base **2014** + **Technical Change 2026** ; 6349-1-1 en vigueur = **2025** ; 1994/1985 retirées | Accès direct BSI (403 en direct) pour contenu/pagination |
| ISO 19901-7 | ✅ **VÉRIFIÉ (OpenAlex)** — éditions 2005 / 2013 / **2026 en vigueur** ; titre 2026 sans préfixe « Petroleum » | Sourcing primaire ISO à confirmer (§3.5) |
| ITTC procédures 7.5-02-… | ✅ **VÉRIFIÉ** (registre 2024 rév. 10, numéros et révisions exacts) | Câblage direct possible |
| IMO IS Code 2008 critères | ✅ **VÉRIFIÉ** (reproduit par MCA MSIS 43 Rev 05.23) — 6 critères, dont **GZ max ≥ 25°** et **aire 30-40° ≥ 0,03 m·rad** | Recoupement MSC.267(85) souhaitable |
| Ports algériens (10 ports) | ✅ **VÉRIFIÉ sur sources primaires** — tirants, longueurs, postes pour 9/10 ports (§1.2 à §1.9) | Câblage direct ; arbitrer §1.13 |
| Agitation portuaire algérienne | ⚠️ **2 ports sur 10 seulement** — Skikda (ressac 15-40 cm) et Béjaïa (jusqu'à 50 cm) | **Étude de houle à commander** (ERA5 + SWAN) |
| Secteur algérien des études | ✅ **Cadre institutionnel VÉRIFIÉ** (§2.1) ; bureaux d'études privés NON TROUVÉS | Demande directe SERPORT/EPE |
| Climat de houle baie d'Alger | ⚠️ **PARTIEL** — Hs P99 ≈ 6 m + direction dominante NO/Mistral + produit Copernicus VÉRIFIÉS ; Hs moyen, Tp et extrêmes par période de retour manquants | Acquérir TAC 2026 + ECSS 2021 ; extraire Copernicus |

---

*Fin du document. Aucune valeur numérique de critère d'acceptation n'a été inventée.*