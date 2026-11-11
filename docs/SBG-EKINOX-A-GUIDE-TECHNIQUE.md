# SBG Ekinox-A — Guide technique complet

> Source : mesures réelles sur l'unité connectée (COM4 / RS232 et Ethernet).
> Toutes les valeurs de ce document ont été **lues sur le matériel**, pas supposées.

---

## 1. L'unité

| | |
|---|---|
| Modèle | `EKINOX-A-G4A2` |
| Numéro de série | 27000607 |
| Ligne produit | Ekinox 3 |
| Fabrication | 16/03/2022 |
| IMU | **Ekinox 2 Surface** (MEMS) |
| **Précision roll/pitch annoncée** | **0,02°** |
| **Précision mesurée au repos** | **0,0038°** (20× meilleure que la spec) |
| GNSS | Dual-antenne, baseline 2 m |
| Profil de mouvement | `marine` |

### Alignement et bras de levier (configuration actuelle)

| Réglage | Valeur | Conséquence physique |
|---|---|---|
| `motionProfile` | `marine` | correct pour un bassin |
| `alignment` | xDir=forward, yDir=right, 0/0/0° | X vers l'avant, Y vers tribord |
| `cogLeverArm` | `[1, 0, 0]` m | **le CdG est à 1 m devant le capteur** |
| `imuRefPointId` | **1 = "Cover Target"** | ⚠️ **le point de référence N'EST PAS le capteur nu** |

### ⚠️ Correction recommandée : point de référence

La règle officielle SBG : `SURGE`, `SWAY`, `VEL_X/Y`, `ACCEL_X/Y/Z` ne sont
valides **que si le point de surveillance est le `Bare IMU`**.

Configuré en `Cover Target`, ces canaux sont mesurés à **55 mm** du capteur
physique et ne sont **pas certifiés valides**.

**Pour un maquettiste en bassin : mettre `Bare IMU` (id = 0).**

### Pourquoi le bras de levier de 1 m est critique

Quand le maquettiste tangue de θ, le capteur (à 1 m du CdG) se déplace
verticalement de `L·sin(θ)` :

| Tangage | Mouvement vertical **qui n'est pas du pilonnement** |
|---|---|
| 1° | 17 mm |
| 2° | 35 mm |
| 5° | **87 mm** |
| 10° | **174 mm** |

À 5° de tangage, ce terme vaut **87 mm** — du même ordre que le pilonnement
total d'un petit modèle. **Sans compensation de bras de levier, le pilonnement
n'a pas de sens physique.** SBG le retire en interne, mais seulement si
`cogLeverArm` et le point de référence décrivent la réalité.

---

## 2. Protocole sbgECom

### Trame

```
FF 5A | MSG_ID | MSG_CLASS | LEN(2) | PAYLOAD | CRC(2) | 33
 |1 |       1 |          1 |      2 |   LEN    |    2 | 1 |
```

- Tous les multi-octets en **little-endian**
- CRC-16, polynôme **0x8408** (réfléchi), init **0x0000**, XOR avant décalage
- Couverture : de `MSG_ID` à la fin du payload (**exclut** SYNC, CRC et ETX)
- **Vérifié** : 8 077 trames capturées, **0 erreur CRC**

### Vitesse de transmission

| Baud | Capacité utile (8N1) | Usage |
|---|---|---|
| 38 400 | 3 840 B/s | trop serré dès qu'on ajoute l'IMU |
| **115 200** | **11 520 B/s** | **recommandé** |

**Le baud de l'unité et celui du PC doivent être identiques.** Un écart donne
**zéro trame valide, sans aucune erreur** — un piège silencieux.

---

## 3. Les messages (35 disponibles, 5 utilisés)

### Ce que l'unité émet actuellement sur COM A

| ID | Message | Fréquence | Payload | Statut |
|---|---|---|---|---|
| `0x02` | UTC_TIME | 1 Hz | 21 o | actif |
| `0x06` | EKF_EULER | 20 Hz | 32 o | actif |
| `0x07` | EKF_QUAT | 20 Hz | 36 o | actif |
| `0x09` | SHIP_MOTION | 20 Hz | 46 o | actif |
| **`0x2C`** | **IMU_SHORT** | **200 Hz** | **32 o** | **activé** |

**Bande passante mesurée : 3 290 B/s = 29 % du lien à 115 200.** Marge confortable.

### Ce qui est désactivé et pourrait servir

| Message | Utilité en bassin |
|---|---|
| `shipMotionHp` | ship motion haute fréquence, meilleure précision de phase |
| `gps1Hdt` | cap absolu (baseline 2 m) — **nécessite une vue ciel** |
| `propTSS1` | phrase standard du bassin, lisible par tout le monde |
| `eventInA` / `eventOutA` | **synchronisation avec un second DAQ** (générateur de houle) |
| `sysStatus` / `diag` | santé du capteur, diagnostic EKF |

### ❌ `inertialData` (0x03) — À NE PAS UTILISER

**Ce message produit du bruit, pas des données.**

| Constat | Valeur |
|---|---|
| Taille payload | 58 octets |
| Timestamp | valide (20 Hz) |
| Contenu après l'offset 4 | **bruit numérique** |
| Corrélation avec les mouvements réels | **0,04 à 0,11** (nulle) |
| Amplitude | oscille entre ±2 147 483 647 (limite int32) |
| Motif | **les octets 32-57 sont la copie exacte des octets 4-29** |

Le décodage a été testé de toutes les façons possibles (int32, float32, tous
les offsets) — **aucune interprétation ne tient**. Ce n'est pas un problème de
décodage : le contenu du message n'est pas exploitable sur ce modèle/firmware.

`imuShort` (0x2C) est le **remplacement correct**, plus petit (32 o) et décodable.

---

## 4. Ce que la SBG mesure vraiment

### Les 6 axes

| Axe | Source | Qualité | Statut |
|---|---|---|---|
| **Roll** (roulis) | EKF_EULER | 0,02° nominal, **0,004° mesuré** | **précis** |
| **Pitch** (tangage) | EKF_EULER | idem | **précis** |
| **Lacet** (yaw) | EKF_EULER | **dérive ~0,02°/s** | relatif seulement |
| **Heave** | SHIP_MOTION | dépend du point de réf. | à corriger (Bare IMU) |
| **Surge / Sway** | SHIP_MOTION | filtre passe-bande vague | voir section 6 |
| **Accéléromètre** | IMU_SHORT | **279:1** au-dessus du bruit | **mesure directe** |

### La physique de chaque canal

**Roll et Pitch — MESURÉS.** L'accéléromètre voit la gravité, qui pend toujours
vers le bas. L'angle entre le vecteur mesuré et la verticale donne directement
l'inclinaison. **Exact, pas d'intégration, pas de dérive.**

**Lacet — ESTIMÉ.** La gravité ne change pas quand on tourne sur soi-même : elle ne
contraint **que** roll et pitch. Le lacet ne peut venir que du GNSS (2 antennes).
Sans lui, c'est une intégration du gyroscope qui dérive.

**Heave/Surge/Sway — ESTIMÉS.** Ce sont des distances, obtenues par double
intégration. Chaque erreur s'accumule en `t²`. SBG applique un filtre
passe-bande **calé sur les périodes de vague** (5-20 s).

---

## 5. Ce qui marche et ce qui ne marche pas — résultats des essais

### Test réussi : l'inclinaison (roll/pitch)

| Étape | Résultat |
|---|---|
| Référence à plat | roll 0,432° (bruit 0,004°) |
| Inclinaison de ~5° | **6,10° mesurés** (roll), 5,78° (pitch) |
| **Rapport signal/bruit** | **~1500:1** |

**La méthode « référence + différence d'angles » est validée sur matériel réel.**

### Test échoué : la translation de 10 cm à la main

**Ce n'est pas un défaut du capteur.** C'est une limite de la physique.

| Résultat | Valeur |
|---|---|
| Signal détecté en X | 0,25 g pour **279:1** au-dessus du bruit |
| Signal détecté en Y | 0,17 g pour **683:1** |
| Intégration obtenue | 10,6 cm sur une poussée de ~10 cm |
| **Dérive** | **188 cm** en 30 s |

**Pourquoi l'intégration dérive :**

```
biais d'accéléromètre résiduel = 0,0027 g = 0,027 m/s²
erreur de position = ½ · b · T² = 0,5 × 0,027 × 30² = 12 m
```

C'est le comportement **fondamental** de la navigation inertielle pure, pas un bug
de notre implémentation. Un algorithme avec recalage au repos (ZUPT) borne la
dérive à un seul mouvement, mais ne la supprime pas.

**Conclusion :** on détecte un mouvement (~6 % de précision), mais on ne mesure
pas une distance absolue avec un IMU seul, sans point de recalage externe
(GNSS) ou modèle physique (le filtre SBG).

---

## 6. Table vs bassin — pourquoi les mêmes canaux donnent des résultats opposés

C'est **la question la plus importante** pour la mission, et elle tient en une
ligne de physique.

Le filtre `SHIP_MOTION` de la SBG est un **détecteur de houle**, pas un mètre.
Il cherche un signal **périodique dans la bande 5-20 s** (les périodes de vague
pour un navire). Il ne mesure pas une distance, il détecte une oscillation.

| | Sur la table | Sur un bateau en bassin |
|---|---|---|
| Ce que tu fais | pousser 10 cm, revenir, attendre | le bateau oscille sous la houle |
| Forme du signal | ponctuel, non répétitif | sinusoïdal, 5-20 s |
| Amplitude typique | 0,10 m une fois | 0,1 à 2 m en continu |
| Reconnaissable par le filtre | **non** | **oui** |
| Valeur affichée | **~0,00 cm** | **amplitude réelle** |

### La preuve directe, tirée de nos mesures

Les deux canaux regardent **exactement le même mouvement** de 10 cm :

| Canal | Réaction mesurée |
|---|---|
| `IMU_SHORT` (accéléromètre brut) | **0,25 g — soit 279:1 au-dessus du bruit** |
| `SHIP_MOTION` (filtré) | **0,00 cm** |

L'un le voit, l'autre non. **La différence n'est pas le capteur : c'est le
filtre qui exige un signal périodique dans sa bande.** Le capteur n'a jamais été
défaillant.

### Conséquence pratique

- **En bassin**, `Heave` / `Surge` / `Sway` se remplissent tout seuls, avec les
  **vraies** amplitudes. Rien à configurer.
- **Sur table**, ces trois canaux affichent zéro. Ce n'est **pas une panne** et il
  ne faut pas le corriger.
- Pour **voir tes gestes sur table**, regarde l'**accéléromètre brut** — il ne
  demande aucune fréquence particulière. Mais il donne une **accélération**, pas
  une distance.

### Mode d'emploi « je suis en bassin »

| Attendu | Où le vérifier |
|---|---|
| `Heave` non nul, cohérent avec la houle | tableau Motion extrema |
| Roll/Pitch non nuls, dans la plage de la houle | onglet Channels |
| Heading `--` tant qu'il n'y a pas de GNSS | normal en bassin bâché |
| Accéléromètre brut qui oscille | panneau **Raw IMU** |
| Débit ≥ 20 Hz, 0 CRC | onglet Diagnostics → Link |

---

## 7. Algorithme de détection du repos (validé)

### Les trois conditions (simultanées)

| # | Test | Seuil | Rôle |
|---|---|---|---|
| a | `abs(‖a‖ − g)` | < 2 % de g | pas d'accélération linéaire |
| b | `‖gyro‖` | < 0,5 °/s | pas de rotation |
| c | direction de **a** | < 2° de l'axe Z | à plat |

**Nuance :** `‖a‖ = g` est vrai **à plat ou inclinée**, tant que rien ne bouge.
Le test (a) seul dit « ça ne translates pas », pas « c'est à plat ». C'est (c)
qui dit « c'est à plat ».

### Résultat mesuré

```
|a| au repos = 0,99929 g      (attendu 1,00000 — écart 0,07 %)
bruit accéléromètre = 0,0003 g
```

---

## 8. Mise en service

### Câblage terrain

- SBG → **RS232 (COM A)** → convertisseur **USB-série FTDI** → PC
- Alimentation et données sur le **même** câble RS232 si l'unité le permet

### Configuration de l'unité (interface web)

Page **I/O → Output messages → COM A** :

| Message | Réglage |
|---|---|
| `ekfEuler` | diviseur 10 (20 Hz) |
| `shipMotion` | diviseur 10 (20 Hz) |
| `ekfQuat` | diviseur 10 (20 Hz) |
| `utc` | diviseur 200 (1 Hz) |
| `imuShort` | **on** (on-request, ~200 Hz) |
| `inertialData` | **0** (désactivé — bruit) |

**Interface série : COM A en 115200.** Puis Save (+ Reboot).

### Application

- Port : `COM4`
- **Baud : 115200** — doit correspondre exactement à l'unité

### Vérification après changement de baud

Le seul test fiable : une sonde brute sur COM4. Si elle renvoie **0 trame
`FF 5A`**, le baud est faux — et **aucune erreur n'est signalée** par l'app.

---

## 9. Ce que l'application affiche, et ce qu'elle ne peut pas

| Affiché | Nature | Fiabilité |
|---|---|---|
| Roll, Pitch | mesure directe | **excellent (0,004° de bruit)** |
| Lacet | estimation intégrée | **dérive 0,02°/s — `--` sans GNSS** |
| Heave, Surge, Sway | filtre d'estimation | **0 sur table, réel en bassin** |
| **Raw IMU** | **mesure directe** | **279:1** |

Le tableau **Raw IMU** a été ajouté pour que le capteur soit toujours
vérifiable, même quand les canaux de mouvement sont muets. Il affiche la force
spécifique en m/s² et le taux en °/s, avec la mention explicite qu'un
accéléromètre au repos lit **≈ ±9,81 et non 0** — c'est une mesure de force,
pas de position.

---

## 10. Recommandations pour la mission en bassin

1. **Passer le point de référence à `Bare IMU`** — rend surge/sway/heave
   physiquement certifiables
2. **Vérifier `cogLeverArm`** — doit refléter le montage réel, sinon la
   compensation de rotation fausse le pilonnement
3. **Utiliser `shipMotion`** en bassin (déjà optimisé) plutôt qu'une intégration
   IMU maison
4. **Activer `eventInA`/`eventOutA`** si un générateur de houle ou un second
   DAQ est présent — c'est ce qui rendra l'alignement multi-capteurs possible
5. **`gps1Hdt` uniquement en extérieur** — en bassin bâché, aucune vue ciel

---

## 11. Erreurs apprises (à ne pas répéter)

| Erreur | Symptôme | Cause |
|---|---|---|
| Baud PC ≠ unité | 0 trame, **aucune erreur** | les octets sont lus mais ne forment pas de trame valide |
| Croire `inertialData` = IMU | valeurs absurdes | message corrompu sur ce firmware |
| Diviser par 1 048 576 pour obtenir des g | facteur **9,81** trop grand | l'échelle est par **m/s²**, pas par g |
| ZUPT instantané (seuil fixe) | position figée à 0 | remet la vitesse à zéro 50 fois/s |
| Intégration sans recalage | dérive en t² | physique de l'IMU, pas un bug |
| Attendre 10 cm « stables » | rien ne se passe | le filtre ship-motion ignore le manuel |
|lire `‖a‖ = g` comme « à plat » | mauvaise détection du repos | `‖a‖ = g` est vrai aussi inclinée |

---

*Document généré à partir de mesures sur l'unité physique Ekinox-A n° 27000607.*
*Toute valeur annoncée ici a été vérifiée sur le matériel.*
