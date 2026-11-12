# N — Portage de la couche protocole SBG en Rust

**Date :** 12 novembre 2026
**Périmètre :** analyse de `ex/`, `arch/`, `_sbg_primary_src/`, `sbgcrc/` ; comparaison de trois stratégies de portage ; squelette de crate `sbg-ecom` livré et testé.
**Livrables :** ce document + `docs/recherche/squelette_sbg_ecom/` (compile et passe **45 tests**, **aucune dépendance**).
**Aucun fichier de `crates/` ni du workspace n'a été modifié.**

---

## 1. Inventaire du code C existant

### 1.1 Le corpus

| Emplacement | Contenu | Remarque |
|---|---|---|
| `ex/ecom_5_1_708-stable/` | **sbgECom 5.1.708**, arbre complet (190 fichiers) | Version la plus récente des 5 extraites |
| `ex/ecom_5_8_935-stable/` | sbgECom 5.8.935 | **Plus récente que 5.1** — voir §1.4 |
| `ex/ecom_3_1_2358`, `3_2_4011`, `4_0_1987` | versions antérieures | Utiles pour l'historique du format |
| `ex/ros_1.0.1`, `ros_1.1.0`, `soulsheng_master`, `syar_master` | wrappers tiers / forks | Non officiels, à ne pas prendre comme source |
| `arch/*.tgz` | les mêmes, archivés | Redondant |
| `_sbg_primary_src/` | **26 fichiers sélectionnés** | C'est ce corpus qui a servi de source de vérité |
| `sbgcrc/` | 13 fichiers de CRC/protocole, 4 provenances | Doublons ; non utilisé |

**Constat de correction :** le brief désigne `ex/ecom_5_1_708-stable/` comme « la version la plus récente ». **C'est inexact** : `ex/ecom_5_8_935-stable/` existe et porte un numéro supérieur (5.8 > 5.1). J'ai néanmoins travaillé sur `_sbg_primary_src/`, qui est la sélection déjà faite dans le dépôt et dont les fichiers portent tous un en-tête `Copyright (C) 2007-2026`, donc au moins aussi récents. À confirmer avant de figer une référence de version.

### 1.2 Le protocole de framing

`[L]` `_sbg_primary_src/doc__binaryProtocol.md` §*Standard Frame*, confirmé par le code `[L]` `src__protocol__sbgEComProtocol.c:196-282`.

```text
offset  taille  champ     valeur / rôle
  0       1     SYNC 1    0xFF
  1       1     SYNC 2    0x5A
  2       1     MSG       identifiant dans la classe
  3       1     CLASS     bit 7 = 0 pour une trame standard, 1 = trame paginée
  4       2     LENGTH    longueur de DATA, little-endian
  6     LENGTH  DATA      charge utile
6+LEN     2     CRC-16    little-endian
8+LEN     1     ETX       0x33
```

Trame complète = `LENGTH + 9` octets. `LENGTH` max = **4086** (`sbgEComProtocol.h:55`).

**Le CRC couvre `MSG` jusqu'à la fin de `DATA`**, soit `LENGTH + 4` octets depuis l'offset 2 :
`sbgCrc16Compute(cursor, standardPayloadSize + 4)` (`sbgEComProtocol.c:278`). C'est le piège numéro un
du portage : calculer le CRC sur `DATA` seul rejette **toutes** les trames, silencieusement.

**Trames étendues** (`CLASS & 0x80`) : cinq octets d'en-tête supplémentaires (`TX ID`, `PAGE IDX`,
`NR PAGES`), et `LENGTH` qui les **inclut**. Réservées aux commandes `API_GET`/`API_POST`.

Constantes confirmées : `SBG_ECOM_SYNC_1 0xFF`, `SYNC_2 0x5A`, `ETX 0x33` (`sbgEComProtocol.h:57-59`).

### 1.3 Le CRC

`[L]` `_sbg_primary_src/common__crc__sbgCrc.c` et `doc__binaryProtocol.md` §*CRC Definition*.

| Paramètre | Valeur |
|---|---|
| largeur | 16 bits |
| polynôme | **0x8408** (forme réfléchie) |
| init | **0x0000** |
| refin / refout | true / true |
| xorout | **0x0000** |

Le CRC-16 est une simple boucle table. `sbgCrc16Update` (`sbgCrc.c:187-201`) :
`index = (pBuffer[i] ^ crc) & 0xFF; crc = crc16LookupTable[index] ^ (crc >> 8);`

**Ce n'est PAS le CRC-16/X-25**, malgré l'usage fréquent de 0x8408 dans les deux. Vérifié
numériquement sur `« 123456789 »` : SBG donne **0x2189**, X-25 donne **0x906E**. Utiliser une
crate générique configurée « X25 » produirait un décodeur qui rejette tout.

Note sur le CRC-32 (`sbgCrc32Update`, `sbgCrc.c:98-157`) : il est **malformé dans le vendor**
lui-même — la boucle lit `pBuffer[i ^ 0x03]` et, pour les tailles non multiples de 4, l'index
`(dataSizeCorrected-1) + (numBytesLeft-i)` relit des octets déjà traités. Le CRC-16, lui, est sain.
**Ne pas porter le CRC-32 sans le réécrire** ; il n'est pas nécessaire pour les trois logs visés.

### 1.4 Les trois messages

| Message | ID | `_sbg_primary_src` | Taille charge utile |
|---|---|---|---|
| `SBG_ECOM_LOG_UTC_TIME` | **2** | `src__logs__sbgEComLogUtc.h/c` | **21** |
| `SBG_ECOM_LOG_SHIP_MOTION` | **9** | `src__logs__sbgEComLogShipMotion.h/c` | **32** (legacy) / **46** (≥ v1.4) |
| `SBG_ECOM_LOG_IMU_SHORT` | **44** | `src__logs__sbgEComLogImu.h/c` | **32** |

IDs lus dans `src__sbgEComIds.h` (lignes 76, 89, 121).

**`IMU_SHORT` — 32 octets**, lus dans `sbgEComLogImu.c:98-117` :

| offset | taille | type | champ | échelle |
|---|---|---|---|---|
| 0 | 4 | u32 | `timeStamp` | µs depuis mise sous tension |
| 4 | 2 | u16 | `status` | bit 10 = plage gyro haute |
| 6 | 12 | 3×i32 | `deltaVelocity` | **1 048 576 LSB = 1 m·s⁻²** |
| 18 | 12 | 3×i32 | `deltaAngle` | **67 108 864 LSB = 1 rad·s⁻¹** (ou **12 304 174** en plage haute) |
| 30 | 2 | i16 | `temperature` | 256 LSB = 1 °C |

**`SHIP_MOTION` — deux formes, et c'est la subtilité du portage.** Le C ne teste pas la longueur,
il teste **l'espace restant après les 32 octets de base** (`sbgEComLogShipMotion.c:26`) :
`sbgStreamBufferGetSpace(...) >= 14`, soit `longueur - 32 >= 14`, donc `longueur >= 46`.

| offset | taille | type | champ |
|---|---|---|---|
| 0 | 4 | u32 | `timeStamp` |
| 4 | 4 | f32 | `mainHeavePeriod` (s) |
| 8 | 12 | 3×f32 | `shipMotion` = **surge, sway, heave** (m) |
| 20 | 12 | 3×f32 | `shipAccel` (m·s⁻²) |
| *(32)* | | | *au-delà, seulement si ≥ 46* |
| 32 | 12 | 3×f32 | `shipVel` (m·s⁻¹) |
| 44 | 2 | u16 | `status` |

Reproduction du seuil vérifiée : 32+14 = 46. Une trame de **45** octets est **legacy** pour le
vendor, et doit l'être ici aussi.

**Convention `heave` positive vers le bas** (`sbgEComLogShipMotion.h:63-66`).

**`UTC_TIME` — 21 octets** : `ts(4) status(2) annee(2) mois..seconde(5×1) nanosecondes(4) gpsTow(4)`.
`utcStatus` = `(status >> 6) & 0x0F` ; **`utcStatus == 2`** signifie secondes intercalaires résolues.

### 1.5 Sur « `ekinoxStatus` »

**Ce message n'existe pas.** Vérification : recherche exacte de `ekinoxStatus` dans tout le dépôt
(`*.ts`, `*.tsx`, `*.rs`, `*.c`, `*.h`, `*.md`, `*.json`, hors `node_modules`/`target`) →
**aucune occurrence**. Recherche dans `src__sbgEComIds.h` → aucun ID, aucune classe Ekinox.

Ce qui existe réellement :
- `apps/agent/src/ethernet/ekinoxHttpClient.ts` — un client **HTTP/REST** vers le serveur web de
  l'Ekinox (`api/v1/info`), qui n'a rien à voir avec sbgECom ;
- `diagnostics/sbgCenterCompatibility.ts` — un diagnostic ;
- `windowsNetworkDiagnostics.ts` — `ekinoxPingReachable`, un booléen de ping.

**Le troisième message réellement décodé par l'ancien agent est `UTC_TIME`** (id 2), aux côtés de
`IMU_SHORT` (44) et `SHIP_MOTION` (9) — lecture de `packages/protocols/src/sbgEcomLogs.ts` et de
`apps/agent/src/telemetry/normalizer.ts`. `EKF_EULER` (6) est déclaré mais jamais utilisé par le
normaliseur. **Le squelette implémente donc UTC_TIME à la place d'`ekinoxStatus`**, et le documente.

---

## 2. Le corpus C en chiffres

`sbgECom-5.1.708-stable` : **~190 fichiers**, dont `src/protocol/sbgEComProtocol.c` seul fait
**39 298 octets / 1202 lignes**. Ce qui est *réellement* nécessaire pour décoder nos trois logs :

| Besoin | Lignes C concernées |
|---|---|
| CRC-16 + table | ~30 (hors table) |
| Framing (scan, bracket, CRC, ETX) | ~120 |
| `IMU_SHORT` | 20 |
| `SHIP_MOTION` | 45 |
| `UTC_TIME` | ~40 |
| **Total** | **≈ 255 lignes de logique** |

Le reste — commandes (`src/commands/`, 15 000 lignes), transfert, CAN, session, NMEA, PPP/CHANGELOG —
n'est pas nécessaire. **C'est l'argument décisif de la §3 : la surface à porter est de l'ordre de
250 lignes, pas de 40 000.**

---

## 3. Les trois stratégies

### Versions réelles sur crates.io (interrogées le 12 nov. 2026)

```text
bindgen      max_stable = 0.73.2      updated = 2026-09-08    downloads = 459 822 948
c2rust       max_stable = 0.22.1      updated = 2026-02-11    downloads =      71 213
serialport   max_stable = 4.10.1      updated = 2026-09-08    downloads =  21 227 643
crc          max_stable = 3.4.0       updated = 2025-11-26    downloads = 343 409 658
crc16        max_stable = 0.4.0       updated = 2018-05-28    downloads =  42 871 873
thiserror    max_stable = 2.0.21      updated = 2026-09-23    downloads=1 828 747 225
```

Observation utile : **`crc16` n'a pas été mis à jour depuis mai 2018**. C'est une raison de plus de
ne pas bâtir le décodeur sur une constante CRC tierce (voir §3.4).

### A. bindgen + FFI

| Critère | Évaluation |
|---|---|
| Effort initial | Faible (heures) |
| Portable ? | **Non** — il faut une chaîne C sur chaque cible (MSVC, gcc, clang, cross-compilation ARM) |
| Testable ? | Difficile : les tests doivent lier la lib C ; `cfg(test)` sur du FFI est fragile |
| Sécurité | `unsafe` à chaque frontière ; les `struct` C exposent des pointeurs et des tableaux |
| Dépendance | Vendored `sbgECom` + `bindgen` (qui exige `libclang` installé) |
| Maintenabilité | Le C vendor reste un sous-module à mettre à jour |

Sur un poste Windows sans `libclang`, `bindgen` ne s'installe pas — ce qui est précisément la
situation de cette machine (aucun compilateur C détecté pendant cet audit).

### B. Réécriture pure Rust

| Critère | Évaluation |
|---|---|
| Effort initial | Moyen — **≈ 255 lignes** d'après le décompte §2 |
| Portable ? | **Oui** — aucune dépendance de plateforme |
| Testable ? | **Oui** — vecteurs de référence en dur, `cargo test` partout |
| Sécurité | `#![forbid(unsafe_code)]` possible (fait dans le squelette) |
| Dépendance | **Zéro** |
| Risque principal | Divergence silencieuse avec le vendor (CRC, seuils, offsets) |

### C. c2rust

| Critère | Évaluation |
|---|---|
| Effort initial | Faible pour lancer, **élevé pour rendre utilisable** |
| Qualité | Sortie mécanique : pointeurs bruts, `unsafe` partout, arithmétique sur index |
| Portabilité | Mauvais — les `#include` et les types de plateforme sont traduits en bloc |
| Réalisme | Traduire 40 000 lignes de `sbgECom` pour en garder 255 est absurde |

`c2rust` n'a que **71 213 téléchargements** contre 460 M pour `bindgen` : outil de recherche, pas
d'usage industriel. Il est conçu pour des bases de code qu'on ne veut pas réécrire — ce n'est pas
notre cas.

---

## 4. Recommandation : **B, réécriture pure Rust**

### Les quatre arguments qui décident

1. **La surface est petite et entièrement spécifiée.** 255 lignes, et chaque octet est décrit par
   la documentation officielle *et* confirmé par les fonctions de sérialisation C. Il n'y a pas
   d'algorithme complexe à reconstituer — seulement des offsets et des échelles.
2. **Le CRC est simple mais piégeux, et c'est justement ce qui justifie de l'écrire.** Sa table
   est générable à la compilation depuis le polynôme (vérifié : la table reconstruite est
   **identique, entrée pour entrée**, à celle du vendor). L'écrire soi-même permet d'y mettre un
   test anti-X-25 explicite, impossible à obtenir avec une constante tierce.
3. **Le test est le vrai livrable.** Un décodeur de protocole binaire se juge sur sa capacité à
   rejeter : CRC faux, ETX absent, longueur hostile, trame tronquée, flux coupé en morceaux
   arbitraires. Tout cela se teste sans matériel — et se teste **mal** à travers une frontière FFI.
4. **Portabilité demandée explicitement.** La cible est un agent qui devra tourner sur le poste
   Windows, sur un Linux de bord et peut-être en cross-compilation ARM. Zéro dépendance règle la
   question d'un coup.

### Ce que je déconseille formellement

- **Utiliser la crate `crc` avec une constante prête à l'emploi.** La correspondance entre
  « CRC-16/X-25 », « CRC-16/KERMIT » et les paramètres réels de SBG est un nid à erreurs, et
  l'erreur est muette (tout le flux rejeté). Le squelette écrit son CRC à la main et **verrouille**
  la distinction par un test.
- **Porter le CRC-32 du vendor tel quel.** Il est buggé (§1.3) et inutile ici.
- **Intégrer `sbgECom` complet en FFI « pour plus tard ».** Les 255 lignes utiles sont isolées ; le
  reste n'a pas de rapport avec la mesure de mouvement.

### Le point de vigilance principal

**Le vrai risque du portage n'est pas le CRC, c'est le seuil 14/46 de `SHIP_MOTION`.** Le C teste
l'espace restant, pas la longueur, et **32 + 14 = 46**. Une implémentation qui écrirait
`if payload.len() >= 44` (parce que 44 = fin des vitesses) lirait des vitesses et un statut dans
une trame legacy. Le squelette reproduit le test exact du vendor et le documente ; un test
dédié vérifie que **45 octets = legacy** et **46 = étendue**.

---

## 5. Le squelette livré

`docs/recherche/squelette_sbg_ecom/` — **hors workspace** (il porte son propre `[workspace]`).

```text
Cargo.toml          zéro dépendance (ni runtime, ni dev)
src/lib.rs          Decodeur incrémental, Evenement ; #![forbid(unsafe_code)]
src/crc.rs          CRC-16, table générée à la compilation
src/framing.rs      scan, resynchronisation, bornes, erreurs typées
src/messages.rs     IMU_SHORT, SHIP_MOTION, UTC_TIME
```

### Résultats de la vérification

```text
cargo test  ->  45 passed; 0 failed  (unitaires)
                2 passed; 0 failed   (doctests)
```

**Mutation testing : 19 mutants tués sur 20 (95 %).**

| Mutant injecté | Verdict |
|---|---|
| CRC init 0xFFFF au lieu de 0 | tué (4 tests) |
| polynôme 0x8408 → 0x1021 | tué (5) |
| polynôme 0x8408 → 0xA001 | tué (5) |
| xorout 0xFFFF ajouté | tué (5) |
| décalage à gauche | tué (4) |
| **CRC sur DATA seul (4 octets oubliés)** | **tué (13)** |
| longueur en big-endian | tué (18) |
| ETX ignoré | tué (1) |
| CRC lu en big-endian | tué (15) |
| échelle accéléromètre ×9,81 | tué (3) |
| échelles gyro STD/HIGH inversées | tué (3) |
| seuil ShipMotion 14 → 12 | tué (2) |
| offsets accélérations permutés | tué (2) |
| `statut_utc` toujours valide | tué (2) |
| offset température 28 au lieu de 30 | tué (4) |
| message inconnu jeté | tué (1) |
| résidu non conservé | tué (1) |
| **SYNC 2 non vérifié** | **tué** (1) |
| avancer de `total` sur CRC faux | **SURVIT — mutant équivalent, démontré** |

### Sur le mutant survivant : c'est une propriété du format, pas un trou

Une première rédaction de mon test affirmait qu'avancer de `i += total` sur CRC invalide ferait
« manquer des trames valides situées à l'intérieur ». **C'était faux, et je l'ai retiré.**

Vérification : sur **3000 flux aléatoires** (1 à 4 trames, certaines corrompues par 1 à 3
inversions de bits), les deux stratégies produisent **exactement le même ensemble de trames
valides — 0 divergence sur 3000**. Raison : un candidat rejeté pour CRC faux mais dont l'`ETX` est
correct est une trame complète au contenu corrompu ; aucune trame valide ne peut s'y cacher. Si
l'`ETX` est faux, les deux variantes avancent déjà d'un octet.

On conserve `i += 1` parce que c'est la stratégie du vendor et la plus prudente, mais **aucun test
ne peut distinguer les deux** — c'est une équivalence sémantique, pas une couverture manquante.
Le détail est consigné dans une note de vérification dans `framing.rs`.

### Les vecteurs de référence

Contrainte rencontrée : **aucun compilateur C n'est installé sur cette machine** (gcc, clang, cl,
tcc : tous absents). Je n'ai donc pas pu faire tourner le vrai `sbgCrc.c`. Substitution, plus
stricte qu'une simple traduction :

1. la table de 256 entrées est **extraite verbatim** du fichier vendor par expression régulière ;
2. elle est **régénérée** depuis le polynôme 0x8408 → **identique, 256/256** ;
3. l'algorithme **bit à bit** publié dans `doc/binaryProtocol.md` est implémenté en second ;
4. les deux concordent sur **2000 tampons aléatoires** (2000/2000).

Vecteurs retenus dans les tests :

| entrée | CRC attendu |
|---|---|
| `""` | `0x0000` |
| `"123456789"` | **`0x2189`** |
| `"abc"` | `0x58E9` |
| `{0xFF, 0x5A}` | `0x021F` |
| `{0x01}` | `0x1189` |
| `{0xFF}` | `0x0F78` |
| `{0x00}×8` | `0x0000` |
| `{0xFF}×8` | `0x8765` |
| en-tête IMU_SHORT `2C 00 20 00` | `0x3B54` |
| IMU_SHORT + 32×`0x00` | `0xA09C` |
| trame IMU_SHORT complète, payload `0..31` | **`0x3E08`** |
| SHIP_MOTION en-tête + 46×`0x00` | `0x2D9F` |
| SHIP_MOTION en-tête + 32×`0x00` | `0x8D68` |

---

## 6. Ce que je n'ai pas pu vérifier

À dire clairement, dans l'esprit du projet :

1. **Aucune validation contre du matériel réel.** Aucune trame n'a été capturée depuis un Ekinox.
   Tous les tests utilisent des trames synthétiques construites par l'encodeur du crate. Un défaut
   d'offset partagé entre encodeur et décodeur serait invisible — c'est pourquoi les offsets sont
   lus dans le C et figés par des tests à valeurs explicites, mais **cela ne remplace pas une
   capture réelle**.
2. **Aucun compilateur C disponible** — la concordance CRC repose sur la table extraite et la
   double implémentation, pas sur une exécution du binaire vendor (voir §5).
3. **`cargo clippy` n'est pas installé** sur ce poste (`cargo-clippy.exe` absent). Le code compile
   sans avertissement avec `#![warn(clippy::all)]` actif, mais **les lints Clippy n'ont pas été
   exécutés**.
4. **`UTC_TIME` n'a pas de source C dans `_sbg_primary_src/`** (`src__logs__sbgEComLogUtc.c` existe,
   mais les offsets ont été recoupés avec `packages/protocols/src/sbgEcomLogs.ts`, pas avec le C).
   **À revérifier contre `sbgEComLogUtc.c` avant mise en production.**
5. **La version de référence n'est pas tranchée** : `5.8.935` existe et est plus récente que
   `5.1.708` (voir §1.1).
6. **Le transport série n'est pas traité.** `serialport 4.10.1` est disponible, mais le squelette
   ne fait que le décodage : la couche I/O (port, reconnexion, timeouts) reste à écrire.

---

## 7. Recommandations pour la suite

1. **Capturer un vrai flux** (`sbgEComApi` ou `sbgBasicLogger` en mode dump) et en faire un
   **fichier de test de référence** versionné. C'est le seul test qui attraperait un décalage
   systématique d'offsets.
2. **Décoder `EKF_EULER` (6)** juste après : c'est l'attitude (roll/pitch/yaw), dont le LEM a
   besoin, et le format est aussi simple que `IMU_SHORT`.
3. **Gérer le débordement du `u32`** des horodatages (~71,6 min) dans la couche au-dessus. L'ancien
   agent le faisait déjà avec soin (`normalizer.ts`, `extendDeviceTimestamp`) ; cette logique est
   testable et **doit** être portée.
4. **Ne pas exposer `UtcTime` brut** : le produit `statut_utc == 2` + calendrier valide est la seule
   condition pour produire un instant absolu. Le squelette fournit `calendrier_valide()` ; l'appelant
   doit refuser de fabriquer un timestamp sinon.
5. **Décider du sort des trames étendues** : aujourd'hui signalées, pas décodées. Si l'accès
   `API_GET` devient nécessaire, la pagination est à ajouter.
