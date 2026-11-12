# Bassin à houle — Jetée Hamma, Port d'Alger (NEYRPIC, 1971)

**Statut : ACCÈS PERDU — Partie 1 abandonnée comme convenu.**

Le lecteur réseau `Z:` n'est **toujours pas accessible** au 13/11/2026 00:21 :

```
Test-Path "Z:\Islem\Etude sur modele reduit jetée Hamma"  ->  False
Get-SmbMapping : Z: -> \\srv-partage\Partage Pour Tous   Status = Disconnected
ping srv-partage                                          ->  Hôte inconnu
New-SmbMapping (remontage)                                ->  Erreur 53, chemin réseau introuvable
```

**Ce n'est pas un problème de chemin, c'est le serveur de fichiers `\\srv-partage` qui ne résout plus.** Aucune copie locale du PDF n'existe (recherche récursive sur `C:\` et `D:\` sur le motif `*NEYRPIC*.pdf` : **aucun résultat**).

---

## Ce qui est déjà acquis de la session précédente

Conservé ici pour ne rien reperdre quand l'accès reviendra. Tout ce qui suit a été lu et est fiable.

### Le document
- **185 pages**, 39 154 417 octets, PDF 1.3, producteur `PaperStream Capture 1.5`
- **Scan pur** : **0 caractère extractible sur 185 pages** (mesuré)
- Numérisé le **17/12/2020**, mais **contenu de 1971**

### Datation — page 77 (PDF)
Page de calendrier de bureau insérée comme signet : **« Vendredi 5 MARS 1971 »** (grilles mars/avril 1971, mentions arabes *الجمعة ١٩٧١ مارس*).

**Conséquence pour le projet :** JONSWAP est publié en **1973**, deux ans **après**. Ce rapport ne peut pas valider un calcul spectral. Il travaille en **houle régulière**.

### Sujet réel — sommaire, pages 4-5
> **« Étude de l'agitation induite par la houle à l'intérieur du port d'Alger »**

Six parties : (1) pénétration de la houle — ancien port, bassin de Mustapha ; (2) **conditions expérimentales** — l'échelle, le générateur de houles, les fonds et ouvrages, les conditions hydrographiques ; (3) appareillage de mesure et méthode — agitation élémentaire / moyenne / globale maximum, efficacité ; (4) agitation dans l'ancien port ; (5) agitation dans le bassin de Mustapha ; (6) annexes.

**Ce n'est pas une étude de stabilité ni de dépassement.** Pas de q, pas de Sd, pas d'enrochement à dimensionner.

### Les houles d'essai
Deux houles, notation **à l'échelle du modèle** :

| H | T |
|---|---|
| **5 m** | **9 s** |
| **7 m** | **11 s** |

Quatre provenances : **22°30′, 33°, 45°, 60°**, plus le cas frontal (index des tableaux, p.147).

### Les tableaux de résultats
**Tableaux 1 à 32** (index complet lu p.147), pages 148-180, tous vus en vignettes :
- **1-2** : agitation, ancien port, état actuel (5 m/9 s ; 7 m/11 s)
- **3-9** : agitation élémentaire max dans l'ancien port, par provenance
- **10-13** : agitation moyenne et globale max
- **14-32** : aménagements divers (avant-port, superstructure Watier, épi E-O, plage amortisseuse, épis du quai nord, bassin de Mustapha)

**Aucune valeur numérique de ces tableaux n'a été lue** — ils ne sont connus qu'en vignettes.

### Valeurs chiffrées effectivement lues

**Page 72 (PDF)** — tableau « Généralisation des résultats précédents », agitation globale max **Ag**, en mètres :

| Configuration | Ag (5 m/9 s) | Ag (7 m/11 s) | Ag 7/11 ÷ Ag 5/9 |
|---|---|---|---|
| État actuel | 1,04 | 2,10 | 2,02 |
| Pr A, MUSTAPHA PM 1500 | 0,19 | 0,28 | 1,47 |
| Pr B, MUSTAPHA PM 1500 | 0,23 | 0,42 | 1,83 |
| Pr A, MUSTAPHA état actuel | 0,18 | 0,33 | 1,83 |
| Pr B, MUSTAPHA état actuel | 0,22 | 0,42 | 1,90 |
| Pr A sans jetée de l'Est | 0,40 | 0,70 | 1,75 |
| Pr B sans jetée de l'Est | 0,40 | 0,81 | 2,02 |
| État actuel + quai Nord absorbant | 0,60 | 1,33 | 2,20 |
| État actuel + quai Nord avec épis | 0,74 | 1,46 | 1,97 |

Le rapport commente : le rapport Ag(7 m/11 s) / Ag(5 m/9 s) « s'échelonne de 1,75 à 2,2, à l'exception du seul chiffre 1,47 », qu'il qualifie lui-même d'**« aberrant »** et explique par la résolution du modèle (1,25 mm d'oscillation). Pour le bassin de Mustapha, le même rapport vaut : **2,55 – 2,68 – 2,58**.

**C'est la seule mesure d'agitation chiffrée extraite à ce jour.**

### Ce qui reste à lire (dès que Z: revient)
| Question | Où chercher |
|---|---|
| Dimensions du bassin | § II « Le générateur de houles » / § I « L'échelle », **pages ~15-17** |
| Générateur : type, houle max | **page ~17** |
| Échelle 1/150 et distorsion | § I « L'échelle », **page ~15** |
| État de mer complet + nb de runs | **pages 15-20** + index p.147 |
| Conditions hydrographiques | § IV, **pages ~19-20** |
| Résultats d'agitation chiffrés | **Tableaux 1-32, pages 148-180** |

### Commandes prêtes

```powershell
# 1) Remonter Z: puis, depuis le dossier cad/
$env:PYTHONUTF8="1"; $env:PYTHONIOENCODING="utf-8"; $env:DPI="190"
.\.venv\Scripts\python.exe ..\.temp\bassin\render.py 15 16 17 18 19 20
.\.venv\Scripts\python.exe ..\.temp\bassin\render.py 148 149 150 151 152 153
```

Les scripts `render.py` et `contact.py` sont conservés dans `.temp\bassin\`, ainsi que **10 planches-contact** couvrant les 185 pages et 6 pages en pleine résolution. Si le PDF revient, la lecture des pages manquantes est **immédiate**.

⚠️ **Note technique utile pour la prochaine session :** les pages du PDF **ne sont pas retournées** — le brief de cette session le supposait, mais le rendu direct (`get_pixmap`) produit des pages droites, comme en témoignent les planches-contact déjà produites. La rotation n'est pas nécessaire.

---

## Recommandation

**Copier le PDF en local** dès que `\\srv-partage` est de nouveau joignable. Un document de référence de 39 Mo ne devrait pas dépendre d'une connexion SMB pour être lisible — c'est la deuxième session consécutive où son inaccessibilité bloque la lecture.
