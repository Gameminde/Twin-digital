# Audit RS232 SBG Ekinox-A - 2026-08-24

## Objet

Verifier si l'absence de lacet, translations, vitesses et position vient de
l'application SBG Ops Dashboard ou de la configuration actuelle de la centrale
SBG Ekinox-A connectee en RS232.

## Materiel declare

- Centrale: SBG Ekinox-A-G4A2
- Hardware revision declaree: 3.1
- Connexion utilisee pendant l'essai: RS232 uniquement
- Port Windows detecte: COM4
- Configuration serie observee: 38400 bauds, 8N1

Interpretation du code produit, d'apres les documentations Ekinox:

- `A` = modele AHRS / MRU.
- `G4` = gyroscopes 300 deg/s.
- `A2` = accelerometres 8 g.

## Preuves de capture locale

Capture directe du port `COM4` pendant 6 secondes, sans passer par l'interface:

```text
BYTES=7776
LINES=288
TSS1_LINES=288
NMEA_LINES=0
PASHR_LINES=0
HDT_LINES=0
PRDID_LINES=0
PSBGB_LINES=0
PHLIN_LINES=0
SBGECOM_SYNC_FF5A=0
```

Exemple de trame recue:

```text
:00FFEE  0000U-0011  0014
```

La meme trame, passee dans le parseur de l'application, donne:

```json
{
  "source": "rs232-tss1",
  "rollDeg": -0.11,
  "pitchDeg": 0.14,
  "heaveM": 0,
  "accelYMps2": 0,
  "accelZMps2": -0.01125,
  "status": "U",
  "quality": "good"
}
```

Conclusion de capture: le flux RS232 actuellement branche envoie du TSS1
uniquement. L'application extrait correctement ce que TSS1 contient.

## Test de commande lecture seule

Une interrogation sbgECom `CMD_INFO` a ete envoyee sur `COM4` en lecture seule
pour verifier si le port accepte aussi des commandes de configuration/lecture.

Resultat:

```text
BYTES_RX=3037
BINARY_FRAMES=0
CRC_REJECTED=1
```

Interpretation: le port/cablage actuellement utilise se comporte comme une
sortie TSS1 continue. Il ne repond pas clairement aux commandes sbgECom sur ce
branchement. Cela peut venir d'un port qui n'est pas le port de commande, d'un
cablage RX/TX incomplet, ou d'une configuration qui reserve ce port a la sortie
tiers TSS.

## Ce que le mouvement peut changer

Bouger la SBG change les valeurs mesurees:

- roulis,
- tangage,
- pilonnement,
- accelerations TSS1.

Bouger la SBG ne change pas le protocole de sortie. Si le port est configure en
TSS1, il restera TSS1. Le mouvement ne fera pas apparaitre PASHR, EKF_EULER,
SHIP_MOTION ou EKF_NAV.

## Capacites SBG Ekinox-A d'apres documentation

L'Ekinox-A est bien capable de sortir plus que TSS1. Les documentations SBG
indiquent notamment:

- protocoles de sortie: NMEA, Binary sbgECom, TSS, Simrad, Dolog;
- sortie jusqu'a 200 Hz;
- roll/pitch, heading, heave;
- heave temps reel et heave retarde;
- interfaces serie RS232/RS422;
- configuration via sbgCenter / interface embarquee / API selon modele et port.

Les logs sbgECom utiles pour notre application sont:

- `EKF_EULER`: roll, pitch, yaw;
- `SHIP_MOTION`: heave, surge, sway, accelerations et vitesses marine;
- `UTC_TIME`: reference de temps UTC pour alignement multi-capteurs;
- `EKF_NAV`: position et vitesses NED;
- `EKF_VEL_BODY`: vitesses dans le repere body/navire;
- `EKF_ROT_ACCEL_BODY`: vitesses angulaires et accelerations corrigees.

## Diagnostic final

L'absence de NMEA/lacet/translations dans la derniere capture ne prouve pas que
la SBG est limitee. Elle prouve que le port RS232 actuel est configure pour
sortir seulement TSS1.

La cause la plus probable est donc:

```text
Configuration de sortie SBG / choix du port RS232
```

et non:

```text
Bug de parsing TSS1 dans l'application
```

## Mise a jour Ethernet

Apres branchement du cable Ethernet, la centrale est joignable sur:

```text
PC Ethernet 4: 169.254.29.102
SBG:           169.254.92.68
MAC SBG:       98-5C-93-00-05-7D
HTTP:          http://169.254.92.68/
API live:      http://169.254.92.68/api/v1/info
```

Services verifies:

```text
ICMP ping: OK
TCP 80:    OK
TCP 21:    OK
TCP 443:   ferme
```

L'endpoint `/api/v1/info` retourne deja des donnees beaucoup plus riches que
le flux RS232 TSS1:

```text
accX, accY, accZ
gyrX, gyrY, gyrZ
quatW, quatX, quatY, quatZ
velN, velE, velD
latitude, longitude, altitude
trackCourse, speed
utcLow, utcHigh
heave1, heave2, heave3, heaveMax, heavePeriod
surge, sway
temperature
```

Exemple de lecture:

```text
acc=(-0.0417, -0.0432, -9.7996) m/s2
gyr=(-0.000102, -0.000100, -0.000117) rad/s
velNED=(7.504, 2.165, 40.329) m/s
heave1=0.0058 m
surge=0.0007 m
sway=-0.0001 m
temperature=30.1 C
```

Le quaternion Ethernet permet aussi d'obtenir une attitude:

```text
roll approx = 0.224 deg
pitch approx = -0.242 deg
yaw approx = 101.764 deg
```

Cette conversion doit etre validee avec la convention exacte SBG avant de la
traiter comme valeur scientifique finale, mais elle confirme que l'information
de cap/attitude existe cote Ethernet.

## Configuration observee via `/api/v1/settings`

La lecture des settings repond parfois `busy`; il faut patienter et relancer.
Une lecture complete a donne:

```text
COM A: baudRate=38400, mode=1, parity=0
COM A output actif: propTSS1:5

COM B: baudRate=115200, mode=1, parity=0
COM B output actif: none

COM C/D/E: 115200, mode=0, aucun output actif

ETH0: protocol=3
ETH0 UDP inputPort=5678
ETH0 UDP outputPort=1234
ETH0 UDP broadcast=true
ETH0 outputs actifs:
  sysStatus:200
  utc:200
  inertialData:2
  ekfEuler:4
  shipMotion:4
  shipMotionHp:4
  gps1Vel:10001
  gps1Pos:10001
  gps1Hdt:10001
  diag:10001
```

Interpretation:

- le RS232 COM A est bien configure pour sortir `propTSS1`;
- les sorties riches existent deja sur Ethernet `eth0`;
- `sbgCenter.exe` etait ouvert et occupait UDP `0.0.0.0:1234`, donc il recevait
  probablement le flux broadcast Ethernet;
- l'application actuelle ne consomme pas encore ce flux UDP Ethernet, elle ne
  fait qu'un health-check HTTP.

## Validite des grandeurs Ethernet

Le statut live observe:

```text
gps1NbSat=0
gps1PosStatus=1
gps1VelStatus=1
gps1HdtStatus=1
solutionMode=1
solutionStatus=17
clockStatus=1
```

Donc les valeurs inertielle/attitude/heave/surge/sway sont exploitables avec
prudence, mais les valeurs GNSS absolues doivent etre marquees comme non
confirmees tant que le statut GPS/heading/clock n'est pas valide et tant que
la convention exacte n'est pas documentee dans le rapport.

Les champs `latitude`, `longitude`, `altitude`, `velN`, `velE`, `velD` existent
dans l'API, mais dans l'essai observe ils semblent non fiables pour la
navigation absolue car le statut GPS indique 0 satellite.

## Nouvelle conclusion

La centrale donne bien beaucoup plus que le TSS1, mais pas sur la sortie RS232
COM A actuelle. Les donnees riches sont deja disponibles cote Ethernet.

Pour l'application, deux chemins sont possibles:

1. Garder RS232 TSS1 pour l'ancien fonctionnement et ajouter une ingestion
   Ethernet HTTP/UDP dans le dashboard.
2. Reconfigurer COM A pour sortir `ekfEuler + shipMotion + utc` ou `PASHR`,
   puis garder une architecture pure RS232.

Le chemin le plus propre est probablement:

```text
Ethernet = configuration + flux riche moderne
RS232    = sortie terrain simple / compatibilite TSS1
```

## Configuration recommandee

Dans sbgCenter, garder une sortie TSS1 seulement si un ancien logiciel en a
besoin. Pour notre application et le rapport scientifique, configurer une sortie
plus riche:

### Option minimale robuste

- `PASHR` a 10 ou 20 Hz: cap/lacet, roulis, tangage, heave.
- `TSS1` optionnel si besoin de compatibilite ancienne.

### Option recommandee pour l'application

- `UTC_TIME` a 1 Hz ou plus.
- `EKF_EULER` a 20 ou 50 Hz.
- `SHIP_MOTION` a 20 ou 50 Hz.

Cela donne directement:

- roulis,
- tangage,
- lacet/cap,
- pilonnement,
- cavalement,
- embardee,
- accelerations marine,
- vitesses marine,
- temps capteur exploitable.

### Option complete, si la licence/configuration le permet

- `EKF_NAV`: latitude, longitude, altitude, vitesses N/E/D.
- `EKF_VEL_BODY`: vitesses X/Y/Z dans le repere navire.
- `EKF_ROT_ACCEL_BODY`: vitesses angulaires X/Y/Z et accelerations corrigees.

Cette option necessite aussi d'ajouter les decodeurs correspondants dans
l'application, car ils ne sont pas encore exploites par le dashboard.

## Priorite pour la suite

1. Ouvrir sbgCenter.
2. Se connecter a la centrale via COM4 ou le bon port de configuration.
3. Lire la configuration des sorties serie.
4. Identifier quel port physique correspond au cable actuellement branche.
5. Activer au minimum `PASHR` ou `EKF_EULER`.
6. Relancer une capture brute COM4.
7. Si des trames nouvelles apparaissent, adapter l'application/export CSV.

## Configuration appliquee le 2026-08-24

La configuration actuelle a ete sauvegardee avant modification:

```text
Backup officiel SBG:
docs/sbg-config-backups/2026-08-24T11-19-07-943Z-before-comA-sbgecom-settingsExport.bin

Backup JSON lisible:
docs/sbg-config-backups/2026-08-24T11-19-07-943Z-before-comA-sbgecom.json

Payload modifie applique:
docs/sbg-config-backups/2026-08-24T11-19-07-943Z-patched-comA-sbgecom.json
```

Modification appliquee via l'API Ethernet officielle:

```text
POST http://169.254.92.68/api/v1/saveOnly
```

Etat avant:

```text
COM A interface: baudRate=38400, mode=1, parity=0
COM A outputs:   propTSS1:5
```

Etat applique et verifie apres sauvegarde:

```text
COM A interface: baudRate=38400, mode=1, parity=0
COM A outputs:   utc:200, ekfEuler:10, shipMotion:10
```

Frequences correspondantes:

```text
utc:        200 = 1 Hz
ekfEuler:   10 = 20 Hz
shipMotion: 10 = 20 Hz
```

Le baudrate n'a pas ete modifie. Cela evite un reboot et garde la compatibilite
avec le port serie deja utilise par l'application: `38400 8N1`.

## Test a faire apres changement de cable

1. Debrancher Ethernet.
2. Brancher RS232.
3. Verifier que Windows voit de nouveau un port COM.
4. Capturer le flux brut a `38400 8N1`.
5. Resultat attendu: presence de trames binaires sbgECom commencant par:

```text
FF 5A
```

6. Dans l'application, le detecteur devrait alors passer de `TSS1` a
   `SBGECOM`, et les canaux suivants devraient arriver:

```text
roll, pitch, yaw
heave, surge, sway
deviceTimestampUs
UTC si la reference temps est valide
```

Si aucune trame `FF 5A` n'apparait, verifier:

- que le port RS232 branche correspond bien a `COM A`;
- que Windows voit le port COM;
- que l'app/capture utilise `38400`, `8N1`;
- que la sauvegarde SBG n'a pas ete remplacee par une autre session.

## Test RS232 apres rebranchement

Apres debranchement Ethernet et rebranchement RS232, le port Windows detecte
est bien:

```text
COM4 - USB Serial Port - FTDI VID_0403 PID_6001
```

Une capture brute a `38400 8N1` a confirme que COM A ne sort plus TSS1 mais du
binaire sbgECom:

```text
BYTES=26307
TSS1_LINES=0
NMEA_LINES=0
SBGECOM_SYNC_FF5A=542
```

Le premier essai avec l'ancien parseur de l'application rejetait toutes les
trames:

```text
BYTES=15600
FRAMES=0
CRC_REJECTED=328
```

Cause trouvee:

- l'application utilisait un CRC CCITT/XMODEM generique;
- le protocole SBG sbgECom utilise le polynome reflechi `0x8408`, initial `0`;
- l'application attendait la classe de log `0x01`;
- la classe officielle `SBG_ECOM_CLASS_LOG_ECOM_0` vaut `0x00`.

Correction appliquee dans le code:

```text
packages/protocols/src/sbgEcomFrame.ts
packages/protocols/src/sbgEcomLogs.ts
packages/protocols/tests/sbgEcomFrame.test.ts
packages/protocols/tests/sbgEcomLogs.test.ts
```

Validation logicielle:

```text
npm run test -w packages/protocols -- sbgEcomFrame.test.ts sbgEcomLogs.test.ts
Resultat: 2 fichiers, 18 tests passes

npm run build -w packages/protocols
Resultat: passe
```

Validation terrain apres correction, capture RS232 reelle de 8 secondes:

```json
{
  "port": "COM4",
  "baudRate": 38400,
  "bytes": 20496,
  "rejectedCrc": 0,
  "frameCounts": {
    "class=0x00 id=0x06 len=32": 160,
    "class=0x00 id=0x09 len=46": 160,
    "class=0x00 id=0x02 len=21": 8
  },
  "decodedCounts": {
    "EKF_EULER": 160,
    "SHIP_MOTION": 160,
    "UTC_TIME": 8
  }
}
```

Dernieres valeurs decodees:

```text
EKF_EULER:
  roll  = 0.1068 deg
  pitch = 0.3465 deg
  yaw   = absent car HDG:INVALID
  status= EKF_EULER:0x00000111;ATT:VALID;HDG:INVALID

SHIP_MOTION:
  heave = -0.0005 m
  surge = -0.0006 m
  sway  = -0.0003 m
  velX  = -0.0004 m/s
  velY  = 0 m/s
  velZ  = 0.0001 m/s
  status= SHIP_MOTION:0x000d;HEAVE:VALID;SURGE_SWAY:VALID

UTC_TIME:
  deviceTimestampUs = 782955251
  utcStatus         = 0
  utcAccurate       = false
```

Conclusion actuelle:

- la reconfiguration COM A a reussi;
- le RS232 sort maintenant `UTC_TIME`, `EKF_EULER`, `SHIP_MOTION`;
- l'application decode maintenant correctement les trames sbgECom reelles;
- roll, pitch, heave, surge, sway et vitesses marine arrivent;
- le lacet/cap existe dans `EKF_EULER`, mais la centrale le marque actuellement
  `HDG:INVALID`, donc l'application le laisse absent pour ne pas publier un cap
  scientifique non valide;
- l'UTC absolu existe dans le log, mais `utcStatus=0` et `utcAccurate=false`,
  donc l'alignement scientifique multi-capteurs doit encore etre confirme avant
  une acquisition officielle.

Test d'integration agent:

```text
default mode:
  protocol=sbgecom
  crcRejectedFrames=0
  roll/pitch/heave/velZ visibles
  surge/sway/velX/velY supprimes avec le statut
  BARE_IMU_ONLY_CHANNELS:SUPPRESSED(unknown)

bare-imu mode:
  protocol=sbgecom
  crcRejectedFrames=0
  roll/pitch/heave/surge/sway/velX/velY/velZ visibles
```

Cette difference est volontaire: l'application ne publie pas `surge/sway` comme
valeurs de point de monitoring tant que le mode SBG exact n'est pas confirme
dans le setup physique.

## Sources principales

- SBG Systems, page Ekinox-A: specifications, interfaces et protocoles.
- SBG Systems, documentation sbgECom Binary Messages: logs EKF_EULER,
  EKF_NAV, EKF_VEL_BODY, EKF_ROT_ACCEL_BODY, SHIP_MOTION, UTC_TIME.
- SBG Systems, documentation sbgECom Binary Commands: acces GET/POST via
  sbgInsRestApi sur serial/ethernet et limitation des commandes sur certains
  ports.
