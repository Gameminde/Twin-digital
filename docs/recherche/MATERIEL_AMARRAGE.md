# Matériel d'amarrage — référence d'implémentation pour la CAO et la physique

**Objet.** Ce document décrit le *hardware physique* de l'amarrage — les pièces qu'il faut
modéliser en 3D et en physique pour un navire et un poste à quai. Il est écrit pour être
*lisible par un code* : chaque pièce a des paramètres nommés, chaque grandeur a une unité,
chaque formule a ses symboles et un exemple numérique exécutable.

**Public.** Ingénieur d'outillage / développeur du jumeau numérique. La CAO est supposée
faite en `build123d` (OpenCASCADE), exportée en STEP et GLB ; la physique est supposée
être un solveur de caténaires + contacts rigides.

---

## 0. Statut de vérification — à lire AVANT tout le reste

Ce document mélange trois niveaux de confiance, et **les marque** systématiquement :

| Marque | Signification |
| --- | --- |
| **[S]** | Sourcé dans une norme ou un règlement nommé. Valeur issue du texte normatif tel que je le connais ; **vérifier le numéro d'édition avant usage contractuel**. |
| **[F]** | Formule d'ingénierie classique (mécanique, résistance des matériaux, frottement). Exacte par construction, indépendante d'un catalogue. |
| **[O]** | **Ordre de grandeur, non vérifié.** Chiffre plausible, cohérent avec la pratique du métier, mais je ne peux pas le rattacher à une table normative. À ne jamais utiliser comme valeur de dimensionnement. |
| **[NV]** | **Non vérifié — réseau/source indisponible.** Une table existait, je n'ai pas pu la citer. Emplacement réservé. |

**Règle absolue de ce document : aucune table dimensionnelle normative n'est inventée.**
Là où je connais la *forme* d'une table et l'ordre de grandeur de son contenu, je donne
l'ordre de grandeur et je le marque `[O]`. Là où je ne peux rien garantir, j'écris
`[NV]` et je décris ce qu'il faudrait aller chercher, dans quelle norme, et comment
le vérifier. Un chiffre inventé présenté comme normatif est un défaut de conception
qui se paie plus tard, en cale sèche ou au tribunal.

### 0.1 Les normes à sourcer en priorité

Liste des documents qui doivent être achetés/consultés pour transformer les `[NV]`
de ce document en `[S]`. C'est la feuille de route documentaire du projet.

| Réf. | Titre (mémoire) | Ce qu'elle fournit |
| --- | --- | --- |
| **OCIMF MEG4** | *Mooring Equipment Guidelines*, 4ᵉ éd., 2018, Oil Companies International Marine Forum | La référence de fait pour le dimensionnement des amarres : ligne directrice de conception (MBL, LDBF), coefficients de sécurité, géométrie du plan d'amarrage, équipements de pont. C'est **le** document à acheter en premier. |
| **ISO 3730** | *Shipbuilding — Mooring winches* | Treuils d'amarrage : capacités, freins, essais. |
| **ISO 3913** | *Shipbuilding — Welded steel bollards* | Chaumards soudés de bord : dimensions, charges. |
| **ISO 13795** | *Ships and marine technology — Anchor chains* | Chaînes d'ancre, accessoires. |
| **ISO 3828** | *Shipbuilding — Sea anchor winches* | Treuils d'ancre (contexte). |
| **ISO 1704** | *Ships and marine technology — Stud-link anchor chains* | Chaîne à étais : dimensions, masse, charges de rupture. |
| **EN 10204** | *Metallic products — Types of inspection documents* | Traçabilité des certificats matière (2.1/2.2/3.1). Utile pour le lien CAO ↔ certificat. |
| **OCIMF/ECMA** | *Fender guidelines* — PIANC « Guidelines for the Design of Fender Systems » (2002, et travaux ultérieurs) | Le pendant côté quai : courbes effort-déformation, facteurs d'efficacité, espacement. |
| **PIANC WG 33 / MarCom** | Rapports PIANC sur les systèmes d'amarrage et les défenses | Recommandations d'espacement, angles, vitesses d'accostage. |
| **IACS UR / CSR** | Règles de société de classification (BV, DNV, LR, ABS) | Exigences sur les équipements d'amarrage, essais de charge, coefficients. |
| **ISO 2408** | *Steel wire ropes — Requirements* | Câbles acier : constructions 6×19, 6×36, 6×37, IWRC, effort de rupture. |
| **ISO 10547 / 10556** | Cordages polyamide/polyester/polypropylène | Caractéristiques des cordages synthétiques. |
| **ISO 2307** | *Fibre ropes — Determination of certain physical and mechanical properties* | Méthodes d'essai des cordages (masse linéique, rupture, allongement). |
| **ISO 18692** | *Fibre ropes for offshore stationkeeping — Polyester* | Cordages polyester haut module pour l'amarrage offshore. |
| **OCIMF SPM** | *Single Point Mooring Hawser Guidelines* | Haussières de point d'amarrage unique. |
| **ISO 20438** | *Ships and marine technology — Ship's mooring and towing fittings* | Gamme de référence des accessoires d'amarrage de bord. |

---

## 1. Les amarres à bord — câbles, cordages, chaînes

### 1.1 Le vocabulaire qui compte pour la physique

Quatre grandeurs suffisent à piloter le code de caténaire, et il faut les nommer
proprement dès le départ, parce que les traductions françaises sont instables.

| Symbole | Nom français | Nom anglais | Unité | Rôle dans le code |
| --- | --- | --- | --- | --- |
| `d` | diamètre nominal | nominal diameter | m (ou mm) | dimension de la section, entrée CAO |
| `w` | masse linéique | linear mass / weight per unit length | kg/m | poids propre de la caténaire |
| `MBL` | charge de rupture minimale | Minimum Breaking Load | N (ou kN) | limite d'élastique du modèle |
| `LDBF` | *Line Design Break Force* | idem | N | **valeur de conception** dérivée du MBL, voir §1.5 |
| `EA` | raideur axiale | axial stiffness | N | pente de la courbe effort-déformation |
| `ε_b` | allongement à la rupture | elongation at break | % | borne haute du modèle élastique |
| `θ` | angle d'enroulement | wrap angle | rad | **crucial** : voir §5.2, capstan |
| `μ` | coefficient de frottement amarre/chaumard | friction coefficient | — | idem |

Le piège de vocabulaire : en français, « élongation » peut désigner l'allongement
absolu (en mètres) comme le relatif (en %). **Le code ne doit manipuler que le relatif
adimensionnel**, et le nommer `elongation_rel`. Toute valeur tabulée dans ce document
est relative.

### 1.2 Les quatre familles techniques

**Câble acier (wire rope).** Constructions courantes : **6×19** (6 torons de 19 fils,
souple, pour point fixe et élingues), **6×36** (6 torons de 36 fils, plus flexible,
standard de l'amarrage), **6×37**. La variante **IWRC** (*Independent Wire Rope Core*,
âme en câble d'acier indépendant) est plus résistante à la rupture que la variante **FC**
(*Fibre Core*, âme textile) à diamètre égal, mais plus raide et moins tolérante à la
fatigue par flexion. Pour un treuil d'amarrage motorisé, c'est **IWRC** ou une
construction compactée qui domine.

- Avantage : MBL par millimètre de diamètre le plus élevé des quatre familles, très
  faible allongement, insensible aux UV.
- Défaut : raideur élevée (mauvaise absorption des pointes de surtension), corrosion,
  rupture fragile avec effet de fouet, destruction des mains (câble nu).
- Dans le code : `E` effectif d'un câble est très inférieur au module de l'acier brut
  (`~206 GPa`) à cause de la construction hélicoïdale des fils. C'est pour cela qu'on
  ne tabule pas `E`, mais **`EA` directement**, mesuré expérimentalement.

**Cordage synthétique.** Trois comportements très différents, et c'est le cœur du
choix d'exploitation :

| Matériau | Allongement à rupture `ε_b` | Comportement | Usage |
| --- | --- | --- | --- |
| **Polypropylène (PP)** | très élevé | flotte (densité < 1), peu coûteux, glissant, sensible aux UV | amarres légères, embarcations |
| **Polyester (PET)** | modéré | ne flotte pas, très bonne tenue à la fatigue, faible fluage | **l'amarre de commerce par excellence**, haussières offshore |
| **Nylon (PA)** | le plus élevé des trois | absorbe énormément d'énergie, élastique, perd de la résistance mouillé | aussières, remorquage, pointes de houle |
| **HMPE (Dyneema / Spectra)** | le plus faible | MBL/masse imbattable, quasi-inextensible, **fluage** sous charge constante, point de fusion bas | amarrage haut module, remplacement du câble acier |

Les allongements à la rupture `[O]` — **ordre de grandeur, non vérifié
individuellement par norme** : c'est la hiérarchie qui est fiable, pas la décimale.

| Famille | `ε_b` typique | Ordre de grandeur `E` (GPa) |
| --- | --- | --- |
| Câble acier 6×36 IWRC | 2–4 % | 60–110 (effectif, pas 206) |
| HMPE | 3–5 % | 90–120 |
| Polyester | 12–18 % | 5–10 |
| Nylon | 20–30 % | 2–5 |
| Polypropylène | 15–25 % | 2–6 |

Ces quatre lignes sont **[O]**. Elles servent à *initialiser* le solveur, pas à
certifier une amarre.

**Chaîne.** Étriers soudés (stud-link), acier, catégorie de qualité normalisée.
Avantage décisif : elle **s'affale** sur le fond, ce qui crée une courbe caténaire qui
absorbe les pointes sans transmettre la pleine tension au chaumard — un ressort
gratuit. Défaut : masse énorme à bord, usure par abrasion, impossible à raidir sous
charge modérée. Rapport MBL/masse médiocre.

### 1.3 Charges de rupture — ce que je peux affirmer et ce que je refuse d'inventer

**Table des MBL par diamètre : [NV].**

La demande portait sur des valeurs tabulées pour 24, 28, 32, 40, 44, 48, 52, 56, 64 mm
sur la base d'OCIMF MEG / ISO / EN. Sans accès à la table source, je ne produis pas
cette table. Motif technique, pas timidité : la MBL dépend de **quatre** paramètres
simultanés et une table à une seule entrée est structurellement fausse :

1. la **construction** (6×19 vs 6×36 vs 6×37),
2. l'**âme** (IWRC vs FC — écart de l'ordre de 10 à 15 % sur 6×36),
3. la **classe de résistance du fil** (1770 / 1960 / 2160 N/mm² pour un câble acier ;
   l'écart entre 1770 et 1960 vaut environ 11 %),
4. l'**état de finition** (galvanisé vs nu — le galvanisé à chaud perd typiquement
   quelques pour cent).

Une table « MBL du 32 mm » sans ces quatre colonnes est un piège. Ce que je fournis
donc : la **relation de proportionnalité** et le **facteur de remplissage**, qui
permettent de recalculer proprement dès que les vraies tables sont en main.

**Formule [F] — MBL d'un câble acier à partir du facteur de remplissage :**

```
MBL = k · (π/4) · d² · Rm
```

| Symbole | Sens | Unité |
| --- | --- | --- |
| `k` | facteur de remplissage métallique (fraction de la section du cercle effectivement occupée par l'acier) | — |
| `d` | diamètre nominal du câble | m |
| `Rm` | résistance à la traction du fil | N/m² |
| `MBL` | charge de rupture minimale | N |

Valeurs `k` usuelles `[O]` : 0,60–0,65 pour 6×19, 0,58–0,63 pour 6×36, IWRC un peu
au-dessus, FC un peu en dessous.

**Exemple numérique [F].** Câble 6×36 IWRC, `d = 0,032 m`, `Rm = 1770 MPa`,
`k = 0,615` :

```
A_nom = π/4 · 0,032² = 8,042e-4 m²
MBL  = 0,615 · 8,042e-4 · 1,770e9
     = 0,615 · 1,4235e6
     ≈ 8,75e5 N  ≈ 875 kN
```

C'est un chiffre *calculé*, cohérent avec l'ordre de grandeur de ce que donnent les
tables pour un 32 mm de cette construction, et il est reproductible. La vraie valeur
certifiée doit venir du certificat du câble (EN 10204 3.1) ou de la table ISO 2408.
**Ne pas remplacer le calcul ci-dessus par un chiffre de catalogue non sourcé.**

Pour les cordages synthétiques, la même logique s'applique avec un facteur de
remplissage beaucoup plus faible (textile torsadé, `k` de l'ordre de 0,45–0,55 `[O]`)
et une résistance filamentaire plus élevée ; c'est pourquoi un cordage HMPE de même
diamètre qu'un câble acier finit par le dépasser en MBL, à masse très inférieure.

### 1.4 Masse linéique et raideur `EA` — les deux entrées du solveur

**Masse linéique [F].**

```
w = ρ_eff · (π/4) · d²
```

avec `ρ_eff` la masse volumique effective de la section (donc déjà corrigée du vide
interstitiel). Pour l'acier, `ρ_eff = k · 7850 kg/m³` — le facteur `k` est le même que
celui du §1.3, ce qui est heureux : les deux calculs se cohérentisent.

**Exemple [F]** : même câble, `k = 0,615`, `d = 0,032 m` :

```
w = 0,615 · 7850 · 8,042e-4 ≈ 3,88 kg/m
```

Cohérent : un 32 mm 6×36 IWRC pèse quelques kilos au mètre. `[O]` en valeur absolue,
`[F]` en construction.

**Raideur axiale [F].**

```
EA = E_eff · A_métal     avec A_métal = k · (π/4) · d²
```

Dans le code de caténaire, `EA` est **la** constante qui pilare tout : c'est elle qui
transforme un allongement en tension.

```
ΔT = (EA / L0) · ΔL         (loi de Hooke uniaxiale appliquée à l'amarre)
```

| Symbole | Sens | Unité |
| --- | --- | --- |
| `EA` | raideur axiale de l'amarre | N |
| `L0` | longueur au repos | m |
| `ΔL` | allongement absolu | m |
| `ΔT` | incrément de tension | N |

**Exemple [F].** `E_eff = 90 GPa`, `A_métal = 0,615 · 8,042e-4 = 4,946e-4 m²` :

```
EA  = 9,0e10 · 4,946e-4 ≈ 4,45e7 N  = 44 500 kN
L0  = 40 m, ΔL = 0,40 m (1 %)
ΔT  = 4,45e7 / 40 · 0,40 ≈ 4,45e5 N ≈ 445 kN
```

Un câble acier à 1 % d'allongement développe déjà **la moitié de sa MBL**. C'est la
démonstration numérique de pourquoi l'acier est mauvais en amortissement : la raideur
mange la réserve. Refaire le calcul avec du nylon (`E_eff ≈ 3 GPa`, `A` équivalente)
donne un `EA` vingt à trente fois plus faible : le même mètre d'allongement ne coûte
presque rien en tension. C'est tout le débat acier/nylon, en deux lignes de calcul.

**Point d'implémentation.** `EA` d'un câble réel n'est **pas linéaire** : le câble
se « met en place » (constructional stretch) dans les premiers pour cent de charge,
puis devient plus raide, puis se raidit brutalement près de la rupture. Un modèle
réaliste est donc une polyligne `(ε, T)` et non un scalaire `EA`. Pour un viewer
temps réel, un `EA` sécant calibré sur la plage 0–30 % de MBL suffit ; pour un calcul
de tenue, il faut la polyligne.

### 1.5 Du MBL à la valeur de conception — le LDBF

Le MBL est une propriété du *produit*. La valeur de conception est une propriété du
*système*. Les deux sont reliées par un **coefficient de sécurité**, et c'est là que se
joue la crédibilité du jumeau numérique.

```
LDBF = MBL / SF
```

| Symbole | Sens | Unité |
| --- | --- | --- |
| `MBL` | charge de rupture minimale de l'amarre | N |
| `SF` | coefficient de sécurité de conception | — |
| `LDBF` | *Line Design Break Force*, effort de conception de la ligne | N |

Ordres de grandeur `[O]`, à **re-vérifier dans OCIMF MEG4** avant usage :
`SF ≈ 2,0 à 2,5` sur les amarres principales en configuration statique ; les facteurs
peuvent descendre en configuration dynamique avec amortisseurs, et remonter pour les
lignes critiques. **Je ne certifie pas ces coefficients** : ils sont réglementaires,
pas mécaniques, et varient selon la société de classification et l'édition de la
recommandation.

**Conséquence pour le code** : le modèle ne doit jamais confondre les deux. Une
ammarre rompt à `MBL`, mais le système doit être jugé à `LDBF`. Si le solveur casse
les amarres à `LDBF`, il ment sur la marge ; s'il les juge à `MBL`, il est
optimiste. Deux seuils distincts dans le code : `force_rupture` et `force_admissible`.

### 1.6 Allongement et absorption d'énergie — le vrai critère de choix

L'énergie stockée par une amarre élastique sous tension `T` vaut :

```
E = ½ · T · ΔL = ½ · T² · L0 / EA = ½ · EA · L0 · ε²
```

**Exemple comparatif [F]** — un amarrage qui développe `T = 400 kN` sur `L0 = 40 m` :

| Amarre | `EA` (N) | `ΔL` à 400 kN | Énergie stockée |
| --- | --- | --- | --- |
| Acier | 4,45e7 | 0,36 m | ≈ 72 kJ |
| Nylon | ≈ 1,8e6 | 8,9 m | ≈ 1 780 kJ |

Même tension, **vingt-cinq fois plus d'énergie absorbée** par le nylon — et, surtout,
8,9 m de course disponible au lieu de 36 cm. C'est la raison d'être physique du nylon
en remorquage et de l'acier en point fixe : l'un encaisse la houle, l'autre encaisse
le statique sans allonger.

**Piège d'implémentation** : le nylon se comporte comme un ressort à hystérésis
sérieuse (cycle charge/décharge non superposable). Il chauffe, il se fatigue, il
travaille. Un modèle purement élastique est acceptable en viewer, mais il faut au
minimum amortir la décharge pour ne pas produire des oscillations non physiques.

---

## 2. Les accessoires de pont — géométrie

### 2.1 Les chaumards / bittes (bollards)

**Vocabulaire, et il faut le fixer d'emblée.** En français, « bollard » se traduit
suivant le type :

| Type | Français | Description |
| --- | --- | --- |
| single bitt | **bitte simple** (bitte d'amarrage) | un seul fût vertical |
| double bitt | **bittes doubles** / paire de bittes | deux fûts sur une même embase ou côte à côte |
| bollard with crosspiece | **chaumard** | fût unique avec chapeau, souvent au quai |
| Panama chock | **chaumard à rouleaux,** conduit de Panama | passage de remorque/amarre bordé |
| cleat | **taquet** | petit, pour les bouts de service |

Confusion fréquente et coûteuse dans un plan : « chaumard » désigne chez certains
armateurs la bitte de quai, chez d'autres le conduit de pont. **Le code CAO doit
nommer par fonction, pas par mot** — voir §6.4, schéma de nommage.

**Anatomie d'une bitte double — ce qu'un modèle paramétrique doit porter :**

| Paramètre | Symbole CAO | Rôle mécanique |
| --- | --- | --- |
| diamètre de fût | `d_shaft` | section de flexion, rayon d'enroulement secondaire (zone neutre) |
| diamètre de tête / chapeau | `d_head` | **rayon d'enroulement principal** — c'est lui qui fixe `θ` et le levier |
| hauteur sous chapeau | `h_under_head` | course d'enroulement disponible ; trop bas = amarre qui saute |
| épaisseur du chapeau | `t_cap` | rigidité locale, poids |
| distance entre fûts | `s_bitts` | **permet un tour mort entre les deux fûts**, clé du « securing » |
| rayon de raccordement | `r_fillet` | concentration de contrainte, critère de fatigue de la soudure |
| platine / diamètre d'embase | `d_base`, `t_base` | diffusion de la charge dans le pont |
| entraxe / couronne de boulons | `p_bolt`, `n_bolt`, `d_bolt` | reprise en arrachement et cisaillement |

**Point de physique capital — et c'est une erreur classique.** L'amarre ne s'enroule
pas autour du fût : elle s'enroule autour du **chapeau** (diamètre `d_head`), ou fait
un tour mort entre deux fûts. Le bras de levier du moment de renversement est donc
la *hauteur sous le chapeau* `h_under_head`, pas la hauteur totale. Une bitte dont
le chapeau est bas et large est mécaniquement meilleure qu'une bitte haute et
étroite, à diamètre de fût égal — c'est la raison de la silhouette « champignon »
qu'on voit partout.

**Moment de renversement [F]** — la vérification que fait réellement un bureau
d'études, et que le viewer doit savoir afficher :

```
M = T · h_under_head
σ_fût = M / Z    avec Z = π · d_shaft³ / 32
```

**Exemple [F].** `T = 300 kN`, `h_under_head = 0,35 m`, `d_shaft = 0,30 m` :

```
M = 3,0e5 · 0,35       = 1,05e5 N·m
Z = π · 0,30³ / 32     = π · 0,027 / 32 = 2,6507e-3 m³
σ = 1,05e5 / 2,6507e-3 ≈ 3,96e7 Pa ≈ 39,6 MPa
```

Avec un acier de construction courant (`Re` de l'ordre de 235 MPa `[O]`), le
coefficient de sécurité réel sur la limite élastique est de l'ordre de 6 — ce qui est
cohérent avec la pratique : on ne dimensionne pas une bitte sur la rupture statique
d'un fût, mais sur **la soudure et l'arrachement des boulons**, et sur la fatigue.

**Le vrai critère : la soudure et le pont.** Une bitte à 39 MPa dans le fût casse
presque toujours par sa platine : arrachement du pont, fissuration en pied de cordon
sous charges cycliques, matage du renfort. Un modèle CAO crédible doit donc exposer
l'épaisseur de platine et la présence de goussets — pas seulement le fût.

**Charges normatives par taille de navire — VÉRIFIÉ le 11/11/2026.**

> **Correction.** Cette section portait `[NV] — TABLE NON VÉRIFIÉE` et disait que la
> table ISO 3913 « reste à acquérir ». Elle a été acquise et lue : le texte intégral
> d'ISO 3913:1977 et sa Table 1 (DN 100–800, diamètre extérieur, hauteur,
> entraxe, charges), ISO 13795:2020 (clauses 1–9 et table du type A), et
> MSC/Circ.1175 (texte des clauses et Table 1, MBL d'amarrage contre nombre
> d'équipement). Les ordres de grandeur « non vérifiés » qui suivaient sont
> conservés plus bas pour mémoire, mais le chiffre qui compte est maintenant
> calculé, pas estimé.

**Le calcul, pour un navire de 400 m × 65 m.**

Le nombre d'équipement `EN` selon MSC/Circ.1175 est la seule entrée de la table,
et pour ce navire il vaut **≈ 8 500**. La Table 1 donne alors :

```
MBL de l'amarre de référence = 736 kN
charge de calcul             = 1,25 × MBL = 920 kN ≈ 93,8 t
```

La plus grosse bitte du catalogue ISO 3913 est **DN 800**, et elle est cotée à
**100 t**. Elle passe — mais de 6 % seulement. **DN 710, cotée 82 t, ne passe
pas.** Il n'y a donc pas de marge de choix : la taille de bitte est imposée par
le calcul, pas par le goût. C'est ce qui donne au paramétrage de `double_bitt()`
sa valeur de référence.

**Deux pièges de lecture, tous deux vérifiés.**
- MSC.1/Circ.1362 **n'est pas** un texte d'amarrage : c'est une interprétation de
  SOLAS II-1/5.4–5.5 sur l'information de stabilité. À retirer des sources.
- MSC/Circ.1175 §4.4 nomme explicitement **ISO 3913:1977**, et son §2.1
  **exclut les treuils et les cabestans** du champ « shipboard fittings » — seule
  leur structure de support est visée.

**Ce qui reste non vérifié, et qui ne doit pas être inventé** : le nombre de
chaumards, le nombre de treuils, la plage d'angles de tir, et l'espacement
longitudinal des bittes. Aucune norme ne fixe cet espacement — ISO 3913 et
ISO 13795 sont des normes de *géométrie et de résistance*, pas d'implantation.
Quiconque annonce « une bitte tous les 20 m, selon ISO » invente.

**Ce que la classe dirait, et que je n'ai pas pu lire** : IACS **UR A2 Rev.5**
(sept. 2020), *Shipboard fittings and supporting hull structures associated with
towing and mooring operations*, est la règle de classe réellement pertinente pour
l'implantation et les angles de tir. Les portails IACS, ABS et DNV la servent via
des applications JavaScript ; tous les chemins statiques essayés ont renvoyé 404.
À obtenir via une session authentifiée.

**Les ordres de grandeur d'origine, conservés pour mémoire `[O]` non vérifiés** :

| Taille de navire (indicatif) | Ordre de grandeur de la charge de service par bitte |
| --- | --- |
| Petit navire / barge < 100 m | quelques dizaines de kN |
| Navire de commerce moyen (portique, ~150–200 m) | ordre de la centaine à quelques centaines de kN |
| Grand porte-conteneurs (> 300 m) | ordre de plusieurs centaines de kN à ~1 MN |

**Ces trois lignes sont explicitement des ordres de grandeur non vérifiés.** Le
rapport entre charge de service et charge d'épreuve est lui aussi normatif (facteur
d'essai) et **non vérifié ici**. Ne pas coder ces valeurs en dur : les mettre dans
un fichier de configuration avec un champ `provenance` obligatoire, et refuser de
tourner si `provenance == "non_verifie"` en mode dimensionnement.

**Relation bitte ↔ amarre — la question structurante du projet.**
La bitte ne doit pas être le maillon faible dans le cas normal, mais elle ne doit pas
non plus être surdimensionnée au point de déplacer la ruine ailleurs, dans le pont.
Le raisonnement pratique `[O]` : la **résistance nominale de la bitte est
généralement choisie au moins égale à la MBL de l'amarre la plus forte qui s'y
attache**, de sorte qu'une amarre surchargée rompe *avant* la bitte — parce qu'une
amarre qui rompt est un incident, et une bitte arrachée est un accident avec
projection de masse métallique. Cette hiérarchie (`rupture_amarre < rupture_bitte`)
est le principe de conception anti-fragilité du système d'amarrage complet, et c'est
ce que le solveur de physique doit reproduire dans l'ordre de ses seuils.

### 2.2 Chocks, fairleads, conduits

**Rôle commun** : **changer la direction de l'amarre sans la cisailler**. Toute pièce
de pont qui touche une amarre sous tension doit respecter un **rayon de courbure
minimal** fonction du diamètre — sinon le câble est plié au-delà de sa limite et
les fils cassent par fatigue de contact.

**Règle de rayon minimal `[F]`** — forme classique, ordre de grandeur :

```
R_min = C · d        avec C ≈ 6 à 15 selon l'usage
```

`C` faible (6×) pour un câble souple en service statique, `C` élevé (15× et plus) pour
un usage avec passage répété sous charge. **Ces bornes de `C` sont `[O]`** ;
le ratio recommandé dépend de la construction du câble et figure dans ISO 2408 / les
catalogues de câbliers.

**Exemple [F]** : `d = 32 mm`, `C = 10` → `R_min = 320 mm`. Un conduit dont le bord
d'attaque a un rayon de 150 mm *abîme* ce câble, même s'il ne le rompt pas tout de
suite.

**Les trois familles :**

| Pièce | Français | Fonction | Géométrie caractéristique |
| --- | --- | --- | --- |
| **Panama chock** | conduit de Panama / chaumard à rouleaux | passage de remorque et d'amarre à travers un pavois, sans accès libre | encastré, forte section, ouverture arrondie ; souvent avec rouleaux |
| **Fairlead** | chaumard de passage / presse-étoupe d'amarrage | guide l'amarre depuis le treuil vers le bordé | ouverture en U, parfois fermée |
| **Roller fairlead** | chaumard à rouleaux | réduit le frottement et l'usure en orientant l'amarre | 1 à 3 rouleaux indépendants sur axe, sur cage tournante |
| **Pedestal roller** | rouleau sur sellette | renvoi à axe vertical, en extrémité de pavois | rouleau vertical sur support, axe de rotation |

**Pourquoi les rouleaux comptent dans le code, et pas seulement dans la CAO :** un
rouleau ne supprime pas la friction, il la **remplace** — frottement de roulement
plus frottement d'axe. Cela se traduit dans l'équation de capstan (§5.2) par un `μ`
effectif bien plus faible qu'un chaumard fixe. Ordre de grandeur `[O]` :
`μ_fixe ≈ 0,3` sur acier/cordage sec, `μ_rouleau ≈ 0,05–0,12`. Cette différence est
un facteur multiplicateur sur la tension transmise, pas une nuance. Voir le calcul
chiffré du §5.2, qui rend l'écart visible.

**Détail de CAO souvent oublié** : le *clearance* — l'espace libre entre l'amarre et
le bord de l'ouverture. Un conduit trop juste provoque un cisaillement de l'âme.
Ordre de grandeur `[O]` : dégagement radial de l'ordre de 0,5·`d` à `d` de chaque côté.

### 2.3 Les treuils d'amarrage (mooring winches)

**Ce qu'un treuil apporte que rien d'autre n'apporte** : il maintient la tension
sans intervention humaine. C'est la différence entre un amarrage « figé » et un
amarrage « vivant ».

**Anatomie et grandeurs, avec leur nom technique :**

| Grandeur | Symbole | Ce que ça pilote |
| --- | --- | --- |
| diamètre de tambour | `D_drum` | rayon d'enroulement, donc `θ` total, et la capacité |
| longueur de fût | `L_drum` | nombre de couches de câble |
| diamètre de joue | `D_flange` | capacité maximale, contrainte locale |
| capacité d'amarre | (m, et en couches) | dimensionnement du tambour |
| effort de traction (1ʳᵉ couche) | `F_haul` | sert le plus grand levier : **le plus grand rayon** |
| **capacité de maintien du frein** | `F_brake` | **la grandeur critique de sécurité** |
| vitesse de traction | (m/min) | dynamique de la reprise de mou |
| puissance de tension automatique | (%) | voir plus bas |

**Le frein est plus important que le moteur.** Un treuil d'amarrage en service passe
l'essentiel de sa vie frein serré et moteur arrêté. La grandeur qui décide de la
tenue du navire au quai est la **capacité de maintien du frein**, exprimée en
pratique comme un **pourcentage de la MBL de l'amarre**. Ordres de grandeur `[O]`
d'usage courant : le frein est réglé à **60 % de la MBL** de l'amarre prévue, parfois
au-delà sur les grands navires, avec une exigence normative sous-jacente que je ne
certifie pas ici (`[NV]`, à lire dans ISO 3730 et les règles de classification).

**Exemple de lecture [F]** pour concrétiser le paramétrage. Amarre `MBL = 875 kN`
(le câble 32 mm du §1.3), frein à 60 % :

```
F_brake = 0,60 · 875  ≈ 525 kN
```

Conséquence pour le solveur : une tension d'amarrage supérieure à `525 kN` fait
**patiner le frein**, pas rompre l'amarre. C'est un **troisième seuil** dans le
modèle, entre `force_admissible` et `force_rupture` — et c'est celui qui se produit
le plus souvent en réalité. Un modèle qui ne connaît que « ça tient / ça casse »
rate le comportement le plus fréquent de l'amarrage réel : **la ligne file**.

**Le principe de tension automatique.** Le treuil laisse filer au-delà d'un seuil
haut et reprend le mou en dessous d'un seuil bas. L'intérêt n'est pas le confort mais
la **réduction du pic** : quand le navire s'éloigne du quai sous l'effet de la houle
ou de la marée, une amarre figée voit sa tension monter en flèche (raideur `EA/L`,
§1.4) ; un treuil en tension automatique rend du mou et borne la tension à une valeur
de consigne.

**Modèle physique à implémenter [F]** — c'est le modèle d'un ressort à seuils, parfois
appelé « deadband » ou « hysteresis controller » :

```
si  T > T_high  : la ligne file à vitesse v_slip (le tambour rend)   → T revient vers T_high
si  T < T_low   : le treuil reprend à v_haul                          → T remonte vers T_low
sinon           : T maintenue dans la bande [T_low, T_high], ligne quasi rigide
```

Bande morte typique `[O]` : de l'ordre de 20 à 40 % d'écart entre `T_low` et
`T_high`. La vitesse de filement conditionne la raideur apparente du système et donc
la période propre du navire au quai — c'est un paramètre qui **change la dynamique**,
pas seulement l'amplitude. Un viewer qui ignore la tension automatique montre des
navires qui ne bougent pas ; un viewer qui l'implémente mal montre des navires qui
oscillent à une fréquence fictive.

**Détail CAO à ne pas rater** : le câble change de rayon d'enroulement quand il
passe de la première à la deuxième couche. La vitesse et l'effort changent donc en
cours de levage. Un modèle 3D qui empile réellement les spires (couche par couche)
est plus crédible qu'un cylindre nu, mais c'est un budget de polygones à arbitrer —
voir §6.3.

### 2.4 Butées de chaîne et chaumards de renvoi

**Chain stopper (stopper de chaîne, butée de chaîne).** Sa fonction : **reprendre
l'effort de la chaîne d'ancre** et le transmettre à la coque, pour que le guindeau
(winch d'ancre) ne travaille jamais en maintien. Le guindeau sert à virer, le stopper
tient. C'est la même division du travail que frein/moteur sur le treuil d'amarrage,
et elle est structurante.

Géométrie : un corps avec un passage de chaîne et un cliquet/palette qui vient en
prise sur un maillon. Un modèle paramétrique doit exposer : le **pas de chaîne** (le
calibre, qui est le diamètre du maillon, noté `d_c` en mm), la largeur de passage,
la course du cliquet, l'angle de bascule, et l'écartement entre les deux parois.

**Le paramètre qui compte réellement en CAO de chaîne : le pas.** Une chaîne dont le
module CAO n'est pas paramétré par le **calibre** ne sera jamais insérable dans une
empreinte de barbotin ou un stopper. C'est le paramètre unique à exposer, et tout le
reste en découle — c'est le cas d'école du §6.1.

**Pedestal roller (rouleau sur sellette).** Un ou deux rouleaux verticaux sur un
support, au bordé, qui encaissent le changement de direction de l'amarre quand elle
part vers l'avant ou l'arrière. Sert aussi à guider la haussière de remorquage. Sa
hauteur de sellette est un paramètre libre, et elle détermine la géométrie du plan
d'amarrage (§4.1) : c'est le point de sortie de la coque dans le solveur.

---

## 3. Le côté quai

### 3.1 Bittes de quai : espacement et charges

**Espacement le long du poste [NV] — TABLE NON VÉRIFIÉE.** L'espacement des bittes
de quai est fixé par la recommandation PIANC et par les règlements portuaires
locaux ; il dépend de la longueur du navire et de la géométrie des lignes. Les ordres
de grandeur que l'on rencontre en pratique `[O]` se situent dans une fourchette de
quelques dizaines de mètres, avec des valeurs plus serrées sur les terminaux à
conteneurs récents que sur les postes anciens. **Je ne mets pas de nombre ici : la
fourchette prudentе serait trop large pour être crue, et un chiffre inventé
contaminerait tout le reste du document.** Le paramètre à exposer dans la CAO est
`espacement_bittes_quai` en mètres, piloté par un fichier de configuration par port.

**La relation de conception, en revanche, je peux l'énoncer.** Elle est structurelle
et ne dépend d'aucune table :

```
Résistance_bitte_quai  >  LDBF de la ligne la plus chargée qui s'y attache
```

avec la hiérarchie complète, du plus faible au plus fort, qui est la **chaîne de
sécurité d'un amarrage réussi** :

```
LDBF (conception)  <  F_brake (treuil)  <  MBL (amarre)  ≈  résistance_bitte
```

Cette chaîne exprime une philosophie : **on veut que la ligne file ou casse avant
que le matériel ne casse.** Un maillon qui rompt est remplaçable ; une bitte arrachée
envoie du métal dans les superstructures. Le solveur doit donc ordonner ses seuils
dans cet ordre, et il doit le faire *explicitement*, dans une fonction nommée et
testable — pas dans une cascade de `if` dispersés.

### 3.2 Les défenses (fenders) — la famille complète

C'est la partie du document où les formules sont les plus utiles et les plus
vérifiables, parce qu'elles sont publiques et stables. Je les donne complètes.

**Ce que toute défense doit fournir, et les quatre grandeurs qui la caractérisent :**

| Grandeur | Symbole | Unité | Sens |
| --- | --- | --- | --- |
| force de réaction | `R` | kN | effort que la défense renvoie sur la coque |
| absorption d'énergie | `E` | kN·m (=kJ) | énergie encaissée à une déflexion donnée |
| déflexion | `δ` | m ou % | écrasement sous charge |
| efficacité | `η` | — | fraction de l'énergie *absorbée* par la défense |

**La relation fondamentale, celle qui justifie tout le reste [F] :**

```
E(δ) = ∫₀^δ R(x) dx
```

L'énergie absorbée est l'**intégrale de la courbe effort-déformation**. C'est une
identité, pas une convention de catalogue. Elle a deux conséquences majeures :

1. Deux défenses de même `R_max` peuvent avoir des `E` très différents : ce qui compte
   est **la surface sous la courbe**, c'est-à-dire sa **forme**, pas son maximum.
2. Le catalogue qui donne `R` et `E` à une déflexion sans donner la courbe
   interdit toute interpolation correcte. Un modèle CAO/physique doit stocker la
   **courbe**, échantillonnée, et non deux points.

**Les trois formes de courbe, et à quel type de défense chacune correspond :**

**(a) Forme linéaire sensiblement (`R = k·δ`)** — la plus simple, correspond aux
défenses massives à faible déformation relative. `η` élevée, proche de 1, parce que
l'intégrale d'une droite est exactement la moitié du rectangle : rien ne se perd hors
de la déformation utile.

```
R(δ) = R_100 · (δ / δ_max)
E(δ) = ½ · R(δ) · δ
```

**(b) Forme concave / raidissante (`R ∝ δ^n`, `n > 1`)** — typique des défenses
**pneumatiques** (type Yokohama) et de la plupart des corps creux : le gaz se
comprime, la force monte de plus en plus vite. C'est la courbe qu'on trouve dans les
fiches de défenses pneumatiques.

```
R(δ) = R_60 · (δ / δ_60)^n          avec n ≈ 1,3 à 1,8  [O]
E(δ) = R_60 · δ_60 / (n + 1) · (δ / δ_60)^(n+1)
```

**(c) Forme quasi-linéaire à plateau puis raidissement (cellules, cônes)** — les
défenses cellulaires (« super cone », cell fenders) et les défenses coniques ont une
courbe presque droite jusqu'à une déflexion élevée, puis un raidissement final net
quand la géométrie s'effondre. Cette forme linéaire est **délibérée** : elle donne
un `η` élevé et une raideur prévisible.

**Définitions normatives de la déflexion — et c'est un piège de comparaison.**
Les catalogues ne publient pas tous `R` et `E` à la même déflexion. Les valeurs de
référence usuelles sont **50 %** et **60 %** de déflexion, parfois 55 % ou 72,5 %
pour les pneumatiques. Comparer deux défenses données à des déflexions différentes
est une faute de conception, et c'est une faute fréquente. Le code doit exiger
`deflexion_reference` comme champ obligatoire de chaque fiche technique.

**Le facteur d'efficacité `η` — ce qu'il représente vraiment.**

```
η = E_absorbée / E_incidente     au sens de la norme de calcul de défense
```

`[O]` valeurs d'usage : proche de 1 pour les défenses de haute qualité à faible
déformation, de l'ordre de 0,7–0,85 pour certaines défenses à forte déformation,
nettement plus faible pour un simple bloc caoutchouc. **Le fait que `η < 1` n'est pas
un défaut** : c'est la part de l'énergie de l'accostage qui repart en énergie
cinétique de recul du navire (rebond), au lieu d'être dissipée. Un `η` faible = un
navire qui rebondit = une coque qui retape. Les valeurs précises sont **`[O]`** et
doivent venir de la fiche du fabricant.

**Exemple numérique complet [F] — l'exercice que ferait réellement un ingénieur.**

Données : navire de `m = 40 000 t`, vitesse d'accostage perpendiculaire
`v = 0,15 m/s`, défense pneumatique 3,3 m × 6,5 m, `R_60 = 1 200 kN`,
`E_60 = 500 kN·m`, `η = 0,75`, `δ_60 = 60 %`.

```
1. Énergie cinétique à dissiper
   E_cin = ½ · m · v² · C_m
   avec C_m = coefficient d'excentricité/masse ajoutée, ici pris = 1 [O]
   E_cin = ½ · 4,0e7 · 0,15² = ½ · 4,0e7 · 0,0225
         = 4,50e5 J = 450 kN·m

2. Énergie que la défense doit absorber
   E_req = E_cin / η = 450 / 0,75 = 600 kN·m

3. Comparaison à la capacité à 60 % de déflexion
   E_60 = 500 kN·m  <  E_req = 600 kN·m   →  INSUFFISANT à 60 %

4. Déflexion nécessaire, par la loi de forme (b) avec n = 1,5 :
   E(δ) = R_60 · δ_60 / (n+1) · (δ/δ_60)^(n+1)
   Attention : à δ = δ_60, cette expression doit redonner E_60.
   E_60 = R_60 · δ_60 / (n+1)
        = 1200 · 0,6 · 3,3 / 2,5  →  la géométrie exacte dépend du modèle retenu ;
        on travaille donc en forme réduite :
   E(δ)/E_60 = (δ/δ_60)^(n+1)
   600/500 = 1,20 = (δ/0,60)^2,5
   δ/0,60 = 1,20^(1/2,5) = e^(ln1,20/2,5) = e^(0,1823/2,5) = e^0,0729 = 1,0756
   δ/δ_60 = 1,0756  →  δ = 0,60 · 1,0756 = 0,6454  (une FRACTION, pas des mètres)
   → 64,5 % de déflexion, soit 0,6454 · 3,30 m = 2,13 m de course physique
```

**Attention à l'unité sur cette dernière ligne.** `δ` a été posé dès le départ comme
une fraction (`δ_60 = 0,60`), donc le résultat est une fraction : `0,6454`, soit
64,5 %. L'écrire « 0,645 m » est faux — un vérin de 2,13 m sur une défense de 3,30 m
n'est pas un vérin de 645 mm. La confusion est facile parce que la même lettre sert
aux deux, et elle se propage directement dans le choix de la défense.
(Le calcul est mené avec n = 1,5, la valeur centrale de la plage 1,3–1,8 ; prendre
n = 1,8 donnerait 64,0 %, n = 1,3 donnerait 64,9 %. La conclusion ne change pas.)

**Lecture de l'exemple, et c'est le vrai enseignement** : une défense « donnée pour
500 kN·m » ne suffit pas pour 450 kN·m d'énergie cinétique dès qu'on applique
honnêtement le facteur d'efficacité. **Le piège classique est d'oublier de diviser
par `η`**, ce qui conduit à sous-dimensionner systématiquement. Et l'exemple montre
que la déflexion requise (64,5 %) dépasse la déflexion de référence (60 %) : la
défense travaille au-delà de son point de catalogue, la réaction `R` devient
supérieure à `R_60`, et il faut vérifier `R` contre la pression admissible sur la
coque. C'est exactement le genre de vérification que le viewer devrait pouvoir
déclencher à la volée.

**Le rayon de réaction — vérification complémentaire souvent omise.** La pression
sur une muraille de navire a une limite admissible (fonction de l'épaisseur de
bordé, des varangues, du renfort). Une défense trop « dure » peut poinçonner une
coque fine même à énergie correcte. Le paramètre à exposer en CAO est donc aussi
`surface_de_contact_à_δ` — la surface écrasée, pas la surface nominale de la
défense. Une défense pneumatique à basse pression répartit mieux qu'un cône rigide.

### 3.3 Le catalogue des types de défenses — et leur signature mécanique

| Type | Français | Forme de courbe | Points forts | Points faibles |
| --- | --- | --- | --- | --- |
| **Pneumatic (Yokohama)** | défense pneumatique | concave, `n > 1` | très grande énergie, faible réaction, flottaison | sensible au poinçonnement, pression à surveiller |
| **Cylindrical** | défense cylindrique | quasi-linéaire | robuste, économique, répandue | faible énergie par mètre de quai |
| **Cell / super cone** | défense cellulaire / à cônes | quasi-linéaire puis raidissement | `η` élevé, très bonne tenue, standard des grands terminaux | raideur finale élevée |
| **Cone** | défense conique | proche cellulaire | même famille, géométrie plus compacte | idem |
| **Arch** | défense en arche | non linéaire, raidissante | grande course, bon comportement latéral | encombrement |
| **Foam-filled** | défense remplie de mousse | quasi-linéaire, peu d'hystérésis | insubmersible, sécurité en cas de crevaison | énergie modérée à volume égal |
| **Rubber block** | bloc caoutchouc simple | linéaire, `η` faible | trivial, très bon marché | énergie faible, `η` médiocre, forte réaction |

**Pourquoi cette table est utile au code** : ce n'est pas une liste de courses, c'est
une **correspondance type → forme de courbe**. Le viewer n'a pas besoin de modéliser
chaque produit ; il a besoin de savoir, pour chaque type, quelle loi `R(δ)` appliquer
et quels paramètres sont libres. Sept lois suffisent pour toute la famille.

**Les paramètres communs à tous les types** (c'est la bonne abstraction, et elle
simplifie énormément la CAO) :

```
id_defense, type, longueur, hauteur, largeur_projetee,
R_reference, E_reference, deflexion_reference, n_forme, eta,
pression_admissible_coque, masse, points_de_fixation
```

### 3.4 Espacement des défenses et courbure de coque

**Le problème géométrique réel.** Une coque n'est pas droite en plan : elle a une
**courbure en vue de dessus** au niveau des formes avant et arrière. Si l'on pose des
défenses régulièrement sur une ligne de quai droite, alors au niveau des formes, la
coque ne touche que **quelques défenses**, pas toutes. Les défenses censées travailler
ensemble ne travaillent pas, et deux ou trois encaissent la totalité. C'est un mode de
rupture classique, et il est purement géométrique.

**La quantité qui pilote cela est le rayon de courbure local de la coque `R_hull` au
niveau de la flottaison, en vue de dessus.** La flèche entre deux défenses espacées
de `p` vaut, pour `p ≪ R_hull` [F] :

```
f ≈ p² / (8 · R_hull)
```

| Symbole | Sens | Unité |
| --- | --- | --- |
| `f` | flèche de la coque entre deux défenses | m |
| `p` | espacement des défenses sur le quai | m |
| `R_hull` | rayon de courbure de la coque en vue de dessus | m |

**Exemple [F].** `p = 6 m`, `R_hull = 80 m` (formes avant d'un grand navire) :

```
f = 6² / (8 · 80) = 36 / 640 = 0,056 m  ≈ 56 mm
```

À comparer à la déflexion de service d'une défense cellulaire, qui est de l'ordre de
la centaine de millimètres. Donc 56 mm de flèche est **significatif mais pas
rédhibitoire** : la défense peut encore se déformer et prendre sa part. Refaites le
calcul avec `R_hull = 30 m` (une étrave fine) et `p = 8 m` :

```
f = 64 / 240 = 0,267 m = 267 mm
```

Cette fois la flèche dépasse la course utile de la défense : **les défenses
intermédiaires ne touchent jamais**, et tout passe par les deux défenses de part et
d'autre des formes. C'est le mécanisme exact du « fender factor » que les
recommandations PIANC introduisent pour majorer l'énergie de calcul.

**Conséquence pour la CAO paramétrique** : le rayon de courbure de coque n'est pas une
décoration de modèle, c'est une **entrée du calcul de défense**. Le jumeau numérique
doit donc savoir extraire `R_hull(z_wl)` de la carène — ce qui suppose une coque
définie géométriquement, pas une coque d'affichage. C'est un argument de plus pour
la coque `build123d`/OCCT du projet.

**Le cas des défenses isolées.** Il faut également des défenses isolées pour les
navires courts, les barges, les accostages décalés. Le paramètre d'espacement doit
donc accepter une liste irrégulière, pas seulement un pas constant — un modèle CAO
qui ne sait exposer que `espacement` scalaire sera à refaire.

### 3.5 Bittes de quai, crocs à déclenchement rapide, cabestans

**Bittes de quai** — mêmes principes géométriques que les bittes de bord (§2.1),
mais en version généralement plus massive, soudée ou boulonnée sur le béton du quai,
avec souvent une forme inclinée pour éviter l'usure de l'amarre en pied. Souvent
dotées d'un **revêtement anti-usure** (manchon) qui augmente sensiblement `μ` côté
quai — à noter, car un `μ` élevé est double : moins d'usure, mais plus de tension
piégée du côté du navire.

**Crocs à déclenchement rapide (quick release hooks, QRH)** — pour les remorqueurs.
Le principe : un crochet qui tient la haussière par un linguet verrouillé, et qui se
libère d'un geste, **sous charge ou non**. La valeur opérationnelle est la sécurité :
un remorqueur peut larguer instantanément en cas de choc, sans homme sur le pont
devant une haussière tendue. Paramètres de CAO : capacité nominale, angle de travail
libre, présence d'un capteur de charge, et surtout **l'axe de pivot** — un QRH qui
n'est pas libre en rotation latérale induit un moment parasite énorme.

**Cabestans (capstans)** — un tambour vertical motorisé, à axe fixe, sur lequel
l'amarre est tournée plusieurs fois et **retenue à la main** en sortie. Sa physique
*est* l'équation du capstan (§5.2) : c'est le dispositif qui exploite le frottement
d'enroulement pour qu'un homme retienne une tension de plusieurs dizaines de
tonnes. Modèle à exposer : diamètre de tambour, hauteur, nombre de tours admissibles,
effort de retenue admissible en sortie de tour, vitesse.

---

## 4. L'interface coque — le plan d'amarrage

### 4.1 Les six familles de lignes, et ce que chacune empêche

C'est la partie qui décide si le navire reste au quai. Les noms français sont
utilisés, les noms anglais entre parenthèses pour correspondre aux plans de bord.

| Ligne | Français | Anglais | Ce qu'elle empêche | Direction |
| --- | --- | --- | --- | --- |
| **Traversière avant** | garde avant | forward breast line | l'écartement du navire du quai, à l'avant | perpendiculaire au quai, légèrement vers l'avant |
| **Traversière arrière** | garde arrière | aft breast line | idem, à l'arrière | idem |
| **Garde avant** | pointe avant (garde avant) | head line | l'**avancement** du navire (surge vers l'avant, marée, courant) | très oblique, vers l'avant |
| **Garde arrière** | pointe arrière | stern line | le **recul** du navire (surge vers l'arrière) | très oblique, vers l'arrière |
| **Pointe avant** | ressort avant | forward spring line | le recul — malgré le nom, c'est une **ligne longitudinale** | quasi parallèle au quai, vers l'avant |
| **Pointe arrière** | ressort arrière | aft spring line | l'avancement | quasi parallèle au quai, vers l'arrière |

**Attention à une confusion terminologique majeure, et je préfère la nommer :**
l'usage français est *incohérent* d'un port à l'autre sur « pointe » et « garde ».
« Pointe » désigne chez certains les lignes longitudinales (springs), chez d'autres
les lignes de bout. **Ne jamais coder le comportement à partir du mot.** Le code doit
manipuler une énumération fonctionnelle et une paire d'angles :

```
role ∈ {breast, head, stern, spring_forward, spring_aft}
```

avec, pour chaque ligne, ses angles de sortie mesurés dans le repère navire
(`angle_longitudinal`, `angle_transversal`). Le mot affiché à l'écran est une
traduction ; le comportement physique vient des angles. C'est un choix
d'architecture qui évite une classe entière de bugs.

**Les trois régimes que les lignes doivent contenir, et qu'il faut tous traiter :**

1. **Surge** (translation le long du quai) — contenu par les **springs** (et par la
   friction coque/défense, §5.3).
2. **Sway** (écartement perpendiculaire) — contenu par les **breast lines**, les
   gardes et les défenses en compression.
3. **Yaw** (rotation en plan) — contenu par la **géométrie d'ensemble** : les lignes
   doivent être réparties à l'avant et à l'arrière et inclinées, sinon le navire
   pivote. Un amarrage avec toutes les lignes parallèles ne tient aucun couple.

**Angles de sortie admissibles.** La Recommandation `[O]`, en **ordres de grandeur
non vérifiés** mais qui résument une pratique bien établie :

| Type de ligne | Angle par rapport à la perpendiculaire au quai |
| --- | --- |
| Traversières (breast) | proches de 0° — de l'ordre de 5° à 15° de déviation |
| Gardes avant/arrière (head/stern) | fortement obliques, de l'ordre de 45° et au-delà |
| Springs | quasi parallèles au quai — angle par rapport à l'axe du quai de l'ordre de 5° à 20° |

**La raison physique de ces angles, qui est un théorème du câble, pas une tradition.**
La tension mobilisée dans une direction est `T · cos(angle)`. Une garde à 45° ne
contribue qu'à `cos45° ≈ 0,707` de sa tension dans la direction utile, et gaspille
`sin45° ≈ 0,707` dans une direction qui n'aide pas — ou qui est reprise par les
défenses. Une garde trop oblique (au-delà de 60° de la perpendiculaire) devient
presque un ressort : elle contient le surge mais n'empêche pas le sway. Une
traversière trop peu perpendiculaire fait l'inverse.

**La limite pratique bien connue** : les gardes ne doivent pas être si obliques
qu'elles sortent du secteur de travail utile. Un ordre de grandeur classique `[O]`
est de ne pas dépasser **environ 45° à 60°** d'obliquité mesurée par rapport à la
perpendiculaire au quai pour les gardes, et l'inverse pour les springs par rapport à
l'axe du quai. **Ces bornes angulaires sont `[O]` et à confronter au MEG4** avant
d'être codées comme contraintes dures.

**Le nombre de lignes.** `[O]`, non vérifié : un grand navire de commerce déploie
typiquement de l'ordre de 8 à 16 amarres, réparties à l'avant et à l'arrière. Le
nombre exact dépend de la taille, du type de navire, de la configuration du plan
d'amarrage (crucial : certains navires ont toutes leurs amarres sur l'arrière) et
des exigences du terminal. À sortir dans un fichier de configuration par classe de
navire.

### 4.2 Position des chaumards par rapport au bordé, et les écubiers

**Règle de position des fairleads, exprimable sans table.** Le chaumard doit se
situer de façon à ce que l'amarre **ne frotte jamais sur la muraille** en service
normal. Cela se traduit par trois contraintes géométriques :

1. **Débord suffisant** : le point de sortie doit être au-delà de la muraille, ou
   sur un rouleau en sellette qui dépasse. Un chaumard trop en retrait fait frotter
   l'amarre sur le pavois dès qu'elle prend de l'angle vers l'avant ou l'arrière.
2. **Hauteur** : assez haut pour ne pas être submergé, assez bas pour ne pas créer
   un bras de levier de renversement excessif sur la structure.
3. **Dégagement angulaire** : le débattement nécessaire du chaumard doit couvrir tous
   les angles du plan d'amarrage, avec une marge. Un chaumard qui atteint sa butée
   angulaire transfère l'effort latéral dans le sens non prévu.

**Hawse pipe (écubier).** Conduit traversant l'étrave, par lequel passe la chaîne
d'ancre. Ce n'est pas un organe d'amarrage mais il partage la zone et les conflits
géométriques : un écubier mal placé empêche la chaîne de sortir proprement quand le
navire élonge. Paramètres CAO : diamètre intérieur (fonction du calibre de chaîne),
angle d'inclinaison, épaisseur de paroi, présence d'une plaque d'usure, et le
**rapport de passage** chaîne/conduit — la chaîne doit passer avec un dégagement
qui évite le coincement.

Le point d'implémentation : l'écubier et les chaumards sont les **points de sortie de
coque** dans le solveur (§5.1). Leur positionnement en CAO est donc directement
l'entrée du modèle physique. Un modèle CAO et un modèle physique qui ne partagent
pas la même source de vérité sur ces positions produiront deux simulations qui ne
correspondent pas au même navire — un défaut d'architecture à éviter dès le premier
jour, et la raison d'être du §6.4.

### 4.3 Porte-conteneurs — configuration avant et arrière

**La spécificité du porte-conteneurs, et elle est structurelle :** la poupe est
**plate et haute**, la proue est **fine et bulbée**. Il n'y a pas de gaillard
d'usage, et les zones d'amarrage sont concentrées en deux plates-formes.

**À l'avant**, la tendance lourde de la conception moderne est de **regrouper toutes
les amarres sur un poste unique en avant de la passerelle**, avec des treuils
d'amarrage motorisés et un plan d'amarrage qui renvoie les lignes par des chaumards
latéraux. Motif : la visibilité. L'équipage ne peut pas être sur la plage avant d'un
grand porte-conteneurs par mauvais temps quand la plage est balayée par les paquets
de mer — un amarrage qui oblige à envoyer des hommes à l'avant par gros temps n'est
pas un amarrage. C'est la raison d'être des treuils à tension automatique : ils font
le travail à distance.

**À l'arrière**, la poupe plate implique que les lignes de garde arrière partent vers
l'extérieur et vers le haut, et que les chaumards sont en saillie sur la poupe.

**Les six points à modéliser pour un porte-conteneurs type `[O]`, non vérifiés
individuellement :**

| Zone | Contenu attendu |
| --- | --- |
| Plage avant | treuils d'amarrage (souvent 2, parfois 4), chaumards à rouleaux latéraux, bittes doubles, stopper de chaîne, guindeau |
| Midship | passage de remorque, chaumard central, parfois un treuil |
| Poupe | treuils, bittes, chaumards de poupe, rouleaux de queue |
| Bâbord/tribord avant | chaumards de garde avant et ressort avant |
| Bâbord/tribord arrière | chaumards de garde arrière et ressort arrière |
| Accès | échelles de pilote, portes, coursives — la cohérence du plan d'amarrage avec **la capacité à monter à bord en sécurité** |

**Le point que la CAO doit révéler** : sur un porte-conteneurs, les conteneurs
**cachent** la plage avant depuis la passerelle. L'équipage ne voit pas ce qui se
passe sur les treuils. C'est la raison pour laquelle les treuils à tension
automatique avec alarme et capteur de charge ne sont pas un luxe : ils sont la seule
information disponible. Un jumeau numérique qui calcule la tension d'amarrage produit
littéralement une donnée que l'équipage n'a pas — c'est l'argument de valeur de tout
ce document.

---

## 5. La mécanique pour la couche physique

### 5.1 Représenter une bitte comme contrainte dans une simulation

**Le modèle correct, en quatre niveaux de sophistication croissante.** Chacun a un
coût de calcul et un domaine de validité. Le bon choix dépend de l'usage.

**Niveau 1 — point fixe avec limite (le minimum acceptable).**

```
État de la bitte : { position: vec3, capacité: F_max, utilisée: bool }
Comportement : la bitte est un point de fixation rigide fournissant la réaction
              nécessaire pour satisfaire la contrainte de position de l'amarre.
              Si |T| > F_max  →  RUPTURE.
```

Représentation en solveur de contraintes : une **contrainte bilatérale**
(bilateral) sur la position, doublée d'un **multiplicateur de Lagrange** `λ`
qui *est* la tension de l'amarre. La condition de rupture devient une condition sur
le multiplicateur. C'est propre, sans raideur numérique, et cela se résout en même
temps que le reste.

**Niveau 2 — point fixe avec comportement élasto-plastique.**

La bitte se déforme légèrement avant de rompre ; la raideur du système est la
combinaison de `EA/L` de l'amarre et de la raideur de la bitte et du pont. Un modèle
à ressort en série est plus réaliste pour la dynamique haute fréquence.

```
1/EA_système = 1/EA_amarre + 1/EA_bitte
```

**Exemple [F].** `EA_amarre = 4,45e7 N`, `EA_bitte` estimée à `1e8 N` :

```
1/EA_sys = 1/4,45e7 + 1/1e8 = 2,247e-8 + 1,0e-8 = 3,247e-8
EA_sys ≈ 3,08e7 N
```

L'amarre domine (elle est plus raide que la bitte), donc l'erreur du modèle « bitte
infiniment rigide » est d'environ **30 % sur la raideur**. Acceptable en viewer,
insuffisant pour une analyse de fatigue. Ordre de grandeur `[O]` sur `EA_bitte`.

**Niveau 3 — bitte qui **file** (le cas réel le plus fréquent).**

La bitte est rigide, mais l'amarre **glisse** sur le chapeau au-delà d'une tension
seuil. C'est physiquement ce qui se passe : l'amarre est retenue par frottement
(§5.2) et, au-delà du frottement statique, elle file en grinçant. Ce comportement
dissipe de l'énergie et **borne la tension** — c'est le même rôle que le frein du
treuil. Modèle : `T_max_transmissible = T_retenue · exp(μ·θ)` ; au-delà, glissement.

**Niveau 4 — bitte qui **rompt**, avec conséquence.**

Le maillon le plus faible de la chaîne doit être déterminé dynamiquement, et le
modèle doit décider **ce qui rompt**. Ordre obligatoire, du plus faible au plus fort
(§3.1) :

```
1. la ligne file sur le chaumard   (frottement dépassé)
2. le frein du treuil patine       (F_brake dépassé)
3. l'amarre rompt                  (MBL dépassée)
4. la bitte se déforme / arrache   (résistance dépassée)
```

**Ce que doit faire le simulateur quand le niveau 3 est atteint** — et c'est une
décision de conception, pas un détail. Trois options, et le choix doit être
explicite :

- **Supprimer la contrainte** : la ligne disparaît, le navire part. Simple, mais le
  navire « téléporte » de la dynamique et peut partir en instabilité.
- **Passer la contrainte à zéro progressivement** sur quelques pas de temps : plus
  stable, cohérent avec la physique (une amarre ne disparaît pas, elle se détend).
  C'est ce que je recommande.
- **Garder l'amarre en « état rompu »** avec un ressort quasi libre, pour la
  visualisation : l'amarre pend, le navire bouge. Coût visuel nul, crédibilité
  maximale.

**Point d'implémentation crucial** : un solveur à contraintes rigides qui retire
brutalement une contrainte active rend souvent des vitesses aberrantes. Le
relâchement progressif sur quelques pas est le prix d'un système stable. Et comme
les ruptures arrivent en rafale (une rupture change la charge des voisines), c'est
précisément le moment où le solveur casse.

### 5.2 L'enroulement sur bitte — l'équation du capstan

**C'est le point le plus important de tout ce document pour la crédibilité du
jumeau numérique.** Une amarre qui fait un tour ou deux sur une bitte **ne transmet
pas la pleine tension** de l'autre côté. L'écart n'est pas de quelques pour cents :
il est d'un ou deux ordres de grandeur. Un modèle qui ignore cela surestime
massivement l'efficacité de l'amarrage et sous-estime massivement la tension côté
navire.

**L'équation d'Euler–Eytelwein, dite équation du capstan [F] :**

```
T1 = T2 · exp(μ · θ)
```

| Symbole | Sens | Unité |
| --- | --- | --- |
| `T1` | tension du côté **fort** (côté navire / quai, la ligne tendue) | N |
| `T2` | tension du côté **faible** (côté libre, la main, le tour mort) | N |
| `μ` | coefficient de frottement amarre ↔ bitte | — |
| `θ` | angle total d'enroulement, **en radians** | rad |
| `exp` | exponentielle népérienne | — |

Formes équivalentes utiles :

```
T2 = T1 · exp(-μ·θ)
θ  = ln(T1/T2) / μ
μ  = ln(T1/T2) / θ
```

**Validité et hypothèses — à connaître, parce qu'elles mordent :**
l'amarre est supposée **inextensible** et **sans raideur de flexion**, en équilibre
statique, avec un `μ` constant et une section circulaire. En réalité, sur un cordage
synthétique, `μ` **décroît** quand la tension augmente (le cordage s'aplatit et
durcit), et un câble acier a un `μ` plus faible qu'un cordage textile. L'équation
reste excellente pour l'ordre de grandeur, qui est ce dont on a besoin.

**Valeurs de `μ` `[O]` — ordres de grandeur, non vérifiés, à calibrer par essai :**

| Interface | `μ` |
| --- | --- |
| Cordage textile sur acier, sec | 0,25 – 0,40 |
| Cordage textile sur acier, mouillé | valeur **plus faible** que sec (le film d'eau lubrifie) |
| Câble acier sur acier | 0,10 – 0,15 |
| Cordage sur rouleau / Poulie | 0,05 – 0,12 (roulement + axe) |

**Exemple numérique 1 [F] — le cas fondateur.** Un amarrage de commerce fait
typiquement **2 tours et demi** sur une bitte double (`θ = 2,5 · 2π = 15,71 rad`).
Avec `μ = 0,30` et une tension de retenue `T2 = 500 N` (un homme qui tient le bout) :

```
T1 = 500 · exp(0,30 · 15,71) = 500 · exp(4,712)
exp(4,712) = 111,3
T1 = 500 · 111,3 ≈ 55 650 N ≈ 55,7 kN
```

**Un homme retient 55 kN avec 500 N de tirage.** C'est le principe du cabestan, et
c'est aussi la démonstration de pourquoi l'angle d'enroulement est la variable
d'exploitation la plus importante de tout l'amarrage.

**Exemple numérique 2 [F] — la sensibilité, qui doit guider le paramétrage.**
Même ligne, mais 2 tours au lieu de 2,5 (`θ = 12,57 rad`) :

```
T1 = 500 · exp(0,30 · 12,57) = 500 · exp(3,771) = 500 · 43,42 ≈ 21 700 N ≈ 21,7 kN
```

**Un demi-tour en moins divise la capacité par 2,6.** C'est exactement pourquoi les
capitaines et les pilotes insistent sur les tours supplémentaires « pour la bonne
mesure », et pourquoi un modèle qui traite une bitte comme un simple point de
fixation sans `θ` est non seulement faux mais *dangereusement optimiste*.

**Exemple numérique 3 [F] — rouleau vs chaumard fixe, l'écart quantifié.**
Même géométrie, `θ = 15,71 rad`, `T2 = 500 N` :

```
Chaumard fixe, μ = 0,30   : T1 ≈ 55,7 kN
Chaumard à rouleaux, μ = 0,08 : T1 = 500 · exp(0,08 · 15,71) = 500 · exp(1,257)
                                = 500 · 3,515 ≈ 1 758 N ≈ 1,76 kN
```

**Facteur ~32 sur la tension transmissible.** Le rouleau ne se contente pas de
réduire l'usure : il change complètement la nature du système. C'est la
justification mécanique du §2.2, et c'est un paramètre à exposer séparément — pas une
décoration de modèle.

**Ce que cela implique pour l'implémentation du solveur.** Il faut décider, et
écrire dans le code, **où se trouve le côté fort et où se trouve le côté faible** :

- côté **navire**, l'amarre est tendue par le treuil (`T1` = tension de ligne) ;
- sur le chaumard, elle perd de la tension (`T2 = T1/exp(μθ)`) ;
- côté **quai**, elle arrive avec `T2`, et c'est **`T2` qui charge la bitte de quai**.

Conséquence contre-intuitive et importante : **la bitte de quai ne voit pas la
tension du treuil**, elle voit la tension réduite par l'enroulement. Sur un amarrage
à deux tours serrés, la charge transmise au quai peut être inférieure d'un facteur 5
à 50 à la tension côté navire. Réciproquement, si la ligne est **frappée sur la bitte
de quai** (tour mort, pas glissant), c'est la bitte de quai qui reprend tout, et le
chaumard de bord qui devient le point faible. Le modèle doit donc connaître **le
mode d'attache à chaque extrémité** — c'est un booléen par extrémité de ligne, et il
change tout.

**Le frottement est aussi un amortisseur.** Le glissement progressif sur un chaumard
dissipe de l'énergie. Le modèle `T1 = T2·exp(μθ)` est statique ; en dynamique, quand
`T1` varie, une partie de la variation est absorbée par le micro-glissement. C'est un
amortissement réel, et c'est une des raisons pour lesquelles les amarrages réels sont
plus calmes que les simulations naïves.

### 5.3 Le frottement coque/défense — la résistance au surge

**Le problème.** Quand le navire appuie sur les défenses, la force de contact `R` a
une composante normale au quai — c'est son rôle. Mais elle a aussi une **composante
tangentielle** : le frottement, qui résiste au movement du navire **le long** du quai,
donc au surge. C'est un frein gratuit, et un modèle qui l'ignore fait dériver les
navires.

**La loi de Coulomb, appliquée ici [F] :**

```
F_t,max = μ_hull · R
```

| Symbole | Sens | Unité |
| --- | --- | --- |
| `R` | force normale de contact de la défense (réaction) | N |
| `μ_hull` | coefficient de frottement effectif coque ↔ défense | — |
| `F_t,max` | effort tangentiel maximal repris avant glissement | N |

**Valeurs de `μ_hull` `[O]` — ordres de grandeur, non vérifiés :**

| Interface | `μ_hull` |
| --- | --- |
| Acier de coque ↔ caoutchouc de défense, sec | 0,3 – 0,6 |
| Idem, mouillé (algues, eau) | **sensiblement plus faible**, de l'ordre de 0,1 – 0,3 |
| Coque peinte / antifouling ↔ caoutchouc | dépend fortement du revêtement — **à mesurer, pas à supposer** |

**Le mouillage change le coefficient d'un facteur 2 à 3.** C'est un paramètre
saisonnier et météo-dépendant, pas une constante. Un modèle qui code `μ_hull = 0,4`
en dur se trompera d'un facteur 2 sur la résistance au surge dès qu'il pleut.

**Exemple numérique [F].** Une défense cellulaire dont la réaction est
`R = 1 200 kN` à 60 % de déflexion, contact sec avec `μ_hull = 0,4`, sur 4 défenses
en contact :

```
F_t,max_totale = 4 · 0,4 · 1 200 kN = 1 920 kN
```

Avec 8 défenses en contact (navire parallèle au quai) : `3 840 kN`. **C'est énorme**
— comparable à la somme des tensions de toutes les amarres. Conclusion opérationnelle
et physique : **sur un amarrage bien fait, c'est le frottement coque/défense qui
reprend l'essentiel du surge, pas les springs.** Et pourtant les plans d'amarrage se
dessinent comme si les springs reprenaient tout. C'est une asymétrie que le jumeau
numérique peut révéler, et c'est un résultat qui a de la valeur pour l'exploitation.

**Nuance indispensable, sinon on surestime.** Le frottement n'est **maximal** que
si le navire est effectivement en appui. Un navire qui se décolle du quai perd
instantanément toute la résistance de frottement ; les springs, eux, continuent de
tirer. Donc :

- vent **poussant au quai** → frottement maximal → le système est très rigide en
  surge ;
- vent **soufflant du quai** (offshore) → le navire s'écarte → **frottement nul** →
  les springs seuls reprennent le surge, et ils sont dimensionnés pour ça.

Un modèle physique crédible doit donc traiter le contact comme un **état binaire**
(en appui / décollé) avec transition, et ne pas lisser naïvement `R` vers zéro.
L'état binaire est justement ce qui produit les à-coups caractéristiques d'un navire
mal amarré contre le quai. Un modèle qui lisse ne produit jamais ces à-coups, et le
viewer devient faux par excès de douceur.

### 5.4 Le couplage complet — comment les trois pièces du modèle s'assemblent

Schéma de la chaîne résolue à chaque pas de temps, dans cet ordre :

```
1. Position/vitesse du navire (6 DOF)                       — intégrateur
2. Pour chaque amarre : longueur tendue → ε → T par la loi (ε,T)
                                       ↑ EA/L et longueur caténaire
3. Appliquer le facteur de capstan selon le mode d'attache  T2 = T1·exp(-μθ)
4. Comparer aux seuils, dans l'ordre : file → frein → rupture → bitte
5. Pour chaque défense en contact : δ → R(δ) et E(δ)
6. Frottement tangentiel : F_t = min(μ_hull·R, ce qu'il faut pour ne pas glisser)
7. Sommer les efforts, appliquer au navire, retour en 1
```

**Le point délicat est l'étape 4** : les seuils sont couplés. Quand une amarre rompt,
les autres prennent sa charge ; quand une amarre se met à filer, elle en transfère
moins. Il faut donc soit itérer (coûteux), soit ordonner les seuils du plus faible au
plus fort et appliquer dans l'ordre en une passe (ce qui est correct dans la
quasi-totalité des cas, et c'est ce que je recommande). L'ordre des seuils n'est pas
un choix esthétique : il doit refléter la hiérarchie de §3.1, qui est une hiérarchie
de conception.

---

## 6. Paramétrisation CAO

### 6.1 Le principe : un paramètre primaire, des paramètres dérivés

**La règle qui fait la différence entre un modèle paramétrique et un modèle
« rétro-paramétré »** (celui qui a l'air paramétrique mais qu'on ne peut pas piloter
parce que tout est relié dans tous les sens) :

> Un modèle doit exposer **une seule dimension libre par pièce**, celle par laquelle
> la pièce est réellement choisie en catalogue. Toutes les autres en découlent par
> des rapports fixés par la norme du type.

C'est vrai partout : un chaumard n'est pas choisi par sa hauteur de fût, il est
choisi par sa **charge** ou son **diamètre de câble**. Une chaîne n'est pas choisie
par sa longueur de maillon, elle est choisie par son **calibre**. Une défense n'est
pas choisie par son encombrement, elle est choisie par son **énergie à déflexion de
référence**.

**Exemple de paramètre primaire par pièce — à implémenter littéralement :**

| Pièce | Paramètre primaire | Ce qui en découle |
| --- | --- | --- |
| Bitte / chaumard | `d_head` (diamètre de chapeau) **ou** charge nominale | tout le reste par ratios |
| Chaîne | `d_c` calibre (mm) | pas, largeur, masse, MBL |
| Câble | `d` diamètre + construction | masse par m, MBL, rayon min de courbure |
| Défense | `E_ref`, `R_ref`, `deflexion_ref` | longueur, hauteur, masse |
| Treuil | `F_brake` + `capacité_line` | diamètre de tambour, largeur, encombrement |
| Chock / rouleau | `d_cable_max` | rayon de gorge `R_min = C·d`, ouverture |
| Stopper de chaîne | `d_c` du calibre | largeur de passage, course du cliquet |

**Attention au cas à deux entrées légitimes** : une bitte est dimensionnée par la
charge **et** par le diamètre d'amarre. C'est une vraie contrainte, pas un défaut. La
solution propre est que l'une soit primaire et l'autre vérifiée, ce qui donne une
`assertion` de cohérence plutôt qu'une contrainte bidirectionnelle (qui rend le
solveur de CAO incapable de converger).

### 6.2 Contraintes entre paramètres

Les liens qui doivent être **codés comme fonctions**, pas comme tables :

**Bitte ↔ amarre (rayon d'enroulement) :**

```
d_head  ≥  8 · d_amarre          [O]  — un chapeau trop petit cintre l'amarre
h_under_head  ≥  2 · d_amarre     [O]  — dégagement vertical d'enroulement
s_bitts  ≥  2 · d_head            [O]  — place pour un tour mort entre les fûts
```

**Chaîne ↔ poulie/stopper (le calibre est roi) :**

```
largeur_passage  ≈  3 · d_c      [O]  — au-delà : la chaîne se couche et coince
diamètre_barbotin ≈  6 à 9 · d_c  [O]  — fonction du nombre de dents
rayon_gorge      ≈  0,55 · d_c    [O]  — la chaîne doit s'y loger, pas y flotter
```

**Encombrement d'un treuil :**

```
D_flange  =  D_drum + 2 · n_couches · d_cable · k_spire     (k ≈ 0,9 [F], empilement)
L_drum    ≈  longueur_amarre_enroulée / (π · D_moyen · n_couches) + marge
```

**Exemple [F].** `120 m` d'amarre de 32 mm, `D_drum = 0,60 m`, `n = 5` couches,
diamètre moyen sur les 5 couches = `0,60 + 5·0,032 ≈ 0,76 m` :

```
longueur par tour ≈ π · 0,76 ≈ 2,39 m
tours nécessaires ≈ 120 / 2,39 ≈ 50 tours
L_drum = 50 · 0,032 · 0,9 ≈ 1,44 m  + marge ≈ 1,6 m
D_flange = 0,60 + 2·5·0,032·0,9 = 0,60 + 0,288 ≈ 0,89 m
```

**Ces calculs d'encombrement sont ce qui permet de placer un treuil sur un plan
d'amarrage sans le faire déborder d'un pavois** — et c'est exactement là que les
plans échouent, parce que le treuil paraît petit sur le papier et ne l'est pas en
réalité.

**Rapport `D_drum / d_cable`** — le paramètre à ne jamais laisser dériver. Un
tambour trop petit par rapport au câble sur-contraint le câble par flexion (même
problème que le rayon minimal de courbure, §2.2). Ordre de grandeur `[O]` :
`D_drum ≥ 20 à 30 · d_cable`.

### 6.3 Niveaux de détail — le budget de polygones

**Le problème :** un plan d'amarrage complet, c'est des dizaines de pièces, et si
chaque bitte est un modèle CAO fini de câblier, on explose le budget du viewer. Il
faut une stratification **par distance à la caméra et par importance fonctionnelle**.

**Stratégie de trois niveaux (LOD — level of detail) :**

| Niveau | Usage | Budget par pièce | Contenu |
| --- | --- | --- | --- |
| **L0 — Proxy** | vue d'ensemble, navire à pleine échelle | 50 – 200 triangles | cylindre + chapeau, boîte pour une défense |
| **L1 — Simplifié** | viewer normal, vue de pont | 500 – 3 000 triangles | volumes principaux, arêtes chanfreinées suggérées par le shading |
| **L2 — Haute fidélité** | inspection, export STEP | 20 000 – 200 000 triangles | boulonnerie, cordons, rouleaux, détails d'ouverture |

**Le principe : la physique n'a pas besoin de L2.** Le solveur ne voit que des
positions, des rayons, des angles, des coefficients. Le LOD ne doit donc jamais
influencer la simulation — il n'influence que la CAO exportée. Un modèle L2 dans le
moteur physique est du gaspillage pur.

**Règles concrètes de modélisation par pièce :**

- **Bitte / chaumard** — un cylindre de fût, un chapeau (tore ou cylindre + congé),
  une platine. En L0, deux cylindres. Le congé sous le chapeau est **le détail qui
  vend le réalisme** et coûte une poignée de triangles : le garder dès L1.
- **Défense cylindrique** — L0 : cylindre à 12 segments. L1 : cylindre à 24 segments
  avec brides aux extrémités, et les **annelures** (les stries) qui donnent son
  caractère. Ces annelures sont le seul endroit où le nombre de polygones explose :
  les suggérer par texture/normal map plutôt que par géométrie.
- **Défense cellulaire / cône** — le profil est un **corps de révolution non
  trivial** (les flancs s'évasent). L'approcher par une spline révolue à 24-32
  segments. L'anneau de fixation encastré est important visuellement et inutile
  mécaniquement.
- **Chaîne** — ne modéliser que les maillons visibles (+/- 20). Un maillon est un
  tore déformé ; en L0, un simple « haltère » suffit visuellement à 10 m. Générer
  la chaîne **par instance/répétition**, jamais comme un maillage unique : c'est ce
  qui permet de changer le calibre en un paramètre.
- **Câble** — jamais de maillage continu en L0/L1. Une **polyligne épaissie**
  (tube à 6-8 segments) ou, mieux, un *shader* de ligne épaisse. Le câble doit être
  régénéré à chaque pas de temps pour suivre la caténaire ; un maillage lourd serait
  recalculé 60 fois par seconde, ce qui est intenable.

**Le budget global à viser** pour un porter-conteneurs et son poste à quai,
tout compris : de l'ordre de **1 à 3 millions de triangles** en vue moyenne. Au-delà,
il faut basculer de stratégie (instanciation GPU, ou LOD agressif).

**Le detail qui tue le framerate** : les **stries des défenses** et les **câbles**.
Ce sont les deux postes à surveiller en premier, pas la coque.

### 6.4 Schéma de nommage des pièces dans l'assemblage

**Contrainte réelle** : les noms doivent être **lisibles par un humain dans un
arbre de CAO**, **uniques** (sinon on ne peut pas référencer une pièce dans la
simulation) et **triables** (pour retrouver toutes les bittes bâbord d'un navire).

**Je propose une convention à sept champs, avec séparateur `_` et ordre fixe :**

```
<classe>_<rôle/position>_<bord>_<cadran>_<indice>_<taille>_<révision>
```

| Champ | Domaine | Exemple |
| --- | --- | --- |
| `classe` | `BIT` bitte, `CHK` chock, `DEF` défense, `WIN` treuil, `ROL` rouleau, `STP` stopper, `QUE` équipement de quai, `LIN` ligne | `BIT` |
| `rôle/position` | `AV` avant, `AR` arrière, `PO` poupe, `MID` milieu, `GARDE`, `SPRING`, `BREAST` | `AV` |
| `bord` | `B` bâbord, `T` tribord, `C` central | `B` |
| `cadran` | code fonctionnel libre : `Q1`..`Q4`, ou numéro de zone | `Q2` |
| `indice` | numéro d'ordre dans la zone, 2 chiffres | `03` |
| `taille` | dimension principale, en mm ou en kN selon la classe | `400` |
| `révision` | révision de définition | `R02` |

**Exemples produits :**

```
BIT_AV_B_Q2_03_400_R02      → bitte avant, bâbord, zone Q2, n°3, Ø400 mm, rév. 2
CHK_AV_B_Q1_01_032_R01      → chaumard avant bâbord, pour câble 32 mm
DEF_QUE_Q2_07_CELL_600_ENER → défense cellulaire quai, 600 kN·m d'énergie
WIN_AV_C_Q2_01_050_R03      → treuil d'amarrage avant central, n°1, 50 t
LIN_BREAST_AV_B_Q2_02_032   → traversière avant bâbord n°2, câble 32 mm
QUE_BIT_POSTE7_04_800       → bitte de quai du poste 7, n°4, 800 kN
```

**Pourquoi cet ordre et pas un autre :**
- Le **préfixe de classe** en tête permet de filtrer et regrouper (toutes les `BIT_`).
- Le **bord** au milieu donne un tri alphabétique qui regroupe bâbord/tribord si l'on
  trie sur le champ 3 — utile pour les listes de pièces.
- Le **numéro d'indice** évite les noms générés par le modeleur (`Part001`, `Pad`,
  `Body.012`), qui sont l'ennemi mortel d'un référentiel de simulation.
- La **révision** à la fin permet de tracer un changement de définition sans casser
  l'identifiant de la pièce dans le solveur.

**Règle dure à ajouter** : **l'identifiant de pièce de la CAO est l'identifiant dans
le solveur.** Pas de table de correspondance séparée, pas de mapping manuel. Si le
nom change, la simulation doit casser bruyamment — c'est le comportement désiré,
parce qu'un mapping silencieux qui se désynchronise est un défaut qui se manifeste
des mois plus tard sous la forme d'une simulation qui ne correspond à aucune
géométrie.

**Le niveau ligne (`LIN_`)** mérite un mot : les amarres ne sont pas des pièces
rigides, mais elles doivent exister dans l'assemblage pour que la CAO et la physique
partagent la même source de vérité sur **les points d'attache** (chaumard de bord ↔
bitte de quai). C'est le seul moyen d'éviter l'erreur décrite au §4.2.

### 6.5 Le pipeline build123d → STEP → GLB

**Structure de code recommandée**, et cette structure est le livrable autant que le
document :

```
mooring/
  params/
    ship_sizes.yaml       # classes de navire, dimensions, sorties de coque
    quay.yaml             # espacement bittes, géométrie du quai, défenses
    materials.yaml        # EA, MBL, mu, masses — avec champ provenance OBLIGATOIRE
  parts/
    bitt.py               # build123d : bie/chaumard paramétrique
    chain.py              # maillon + chaîne par répétition
    fairlead.py
    fender.py             # une fonction par type, même signature
    winch.py
    stopper.py
  assembly/
    arrangement.py        # placement depuis ship_sizes.yaml, pas en dur
    export.py             # STEP (métrologie) et GLB (viewer) séparés
  physics/
    line.py               # caténaire, loi (epsilon, T), EA
    capstan.py            # T1 = T2 exp(mu theta)
    contact.py            # défenses, frottement coque
    thresholds.py         # la hiérarchie file → frein → rupture → bitte
```

**Trois règles d'export :**

1. **STEP pour la métrologie, GLB pour l'œil.** Ce ne sont pas les mêmes
   contraintes : le STEP doit être exact et tessellé finement (tolérance de l'ordre
   du dixième de millimètre), le GLB doit être léger. Exporter deux fois, avec deux
   jeux de paramètres de tessellation — et **nommer les fichiers différemment pour
   qu'on ne les confonde pas**.
2. **Les forces et tolérances de maillage sont des paramètres**, pas des constantes
   cachées dans l'exportateur. Un modèle qui a l'air correct au zoom et qui est
   facetté en inspection EST un défaut d'export, pas un défaut de modèle.
3. **Chaque pièce exportée porte ses métadonnées de provenance dans le nom**
   (§6.4), y compris le statut `[O]` / `[S]` de ses dimensions. Une pièce dont les
   dimensions sont `[O]` ne doit jamais être exportée sans marqueur : c'est la seule
   protection contre un modèle visuellement convaincant et mécaniquement faux.

**Ce qui casse en pratique, et qu'il faut anticiper :**
- Les **congés** (`fillet`) sur arêtes soudées font échouer le noyau OCCT sur des
  géométries à rayon trop grand pour l'arête : toujours tester le rayon contre la
  longueur d'arête avant l'appel.
- Les **corps de révolution** doivent être générés par `revolve` sur une esquisse
  fermée, pas par un assemblage de cylindres — sinon les faces ne se recousent pas
  et l'export GLB produit des coutures visibles.
- Le **nommage des solides** doit être posé à la création (`label`), pas corrigé en
  post-traitement — sinon il est perdu à la première opération booléenne.

---

## 7. Synthèse des valeurs et de leur statut

Table récapitulative, à lire comme un tableau de bord de la confiance dans le
modèle. **Toute valeur `[O]` ou `[NV]` ici est un travail restant.**

| Grandeur | Valeur donnée | Statut | Où l'obtenir |
| --- | --- | --- | --- |
| MBL par diamètre (24–64 mm) | — | **[NV]** | ISO 2408 + certificats câblier |
| Facteur de remplissage `k` (acier) | 0,58 – 0,65 | [O] | ISO 2408, catalogues |
| MBL calculée, câble 32 mm 6×36 IWRC | ≈ 875 kN | **[F]** calculé, non certifié | à confronter à ISO 2408 |
| Masse linéique 32 mm | ≈ 3,9 kg/m | [F] via `k` | à confronter au catalogue |
| `EA` câble 32 mm (`E_eff` 90 GPa) | ≈ 4,45e7 N | [O] sur `E_eff` | essai de traction |
| Allongement rupture : acier | 2 – 4 % | [O] | ISO 2408 / 2307 |
| Allongement rupture : HMPE | 3 – 5 % | [O] | fiche fabricant |
| Allongement rupture : polyester | 12 – 18 % | [O] | ISO 2307 |
| Allongement rupture : nylon | 20 – 30 % | [O] | ISO 2307 |
| Allongement rupture : PP | 15 – 25 % | [O] | ISO 2307 |
| Coefficient de sécurité `SF` | 2,0 – 2,5 | [O] | **OCIMF MEG4** |
| Charges nominales des bittes par taille navire | fourchettes très larges | **[NV]** | **ISO 3913** |
| Ratio charge de service / charge d'épreuve bitte | — | **[NV]** | **ISO 3913** |
| Rayon min de courbure `C` = 6 à 15 | — | [O] | ISO 2408 / catalogues |
| `μ` cordage/acier sec | 0,25 – 0,40 | [O] | à mesurer |
| `μ` câble acier/acier | 0,10 – 0,15 | [O] | à mesurer |
| `μ` rouleau | 0,05 – 0,12 | [O] | fiche fabricant |
| `μ_hull` coque/caoutchouc sec | 0,3 – 0,6 | [O] | à mesurer |
| `μ_hull` mouillé | 0,1 – 0,3 | [O] | à mesurer |
| Capacité de frein de treuil | ~60 % MBL | [O] | **ISO 3730** + règles CdC |
| Bande morte de tension automatique | 20 – 40 % | [O] | **ISO 3730** |
| Espacement des bittes de quai | — | **[NV]** | **PIANC** + règlement portuaire |
| Courbe défense : exposant `n` | 1,3 – 1,8 | [O] | fiches défenses |
| Facteur d'efficacité `η` défense | 0,7 – 0,85 | [O] | **fiches fabricant** |
| Énergie/réaction à 50 % et 60 % | — | **[NV]** | **fiches fabricant** (par produit) |
| Borne d'obliquité des gardes | ~45–60° | [O] | **OCIMF MEG4** |
| Nombre d'amarres d'un grand navire | 8 – 16 | [O] | MEG4 + plan de bord |
| Ratios géométriques bitte (`d_head ≥ 8d`, etc.) | — | [O] | ISO 3913 |

---

## 8. Ce qui manque, et comment le combler

Par ordre de priorité décroissante sur la crédibilité du jumeau numérique :

1. **OCIMF MEG4** (Mooring Equipment Guidelines, 4ᵉ éd.) — c'est le seul document qui
   unifie amarres, accessoires, plan d'amarrage et coefficients. Sans lui, tous les
   `[O]` de ce document restent des ordres de grandeur. **Priorité absolue.**
2. **ISO 3913** (bittes soudées) — la table de correspondance taille ↔ charge, qui
   est aujourd'hui `[NV]`.
3. **ISO 2408** + certificats câbliers — les vraies tables de MBL, qui permettront de
   remplacer le calcul du §1.3 par des valeurs certifiées.
4. **Fiches techniques de défenses** (Trelleborg, Yokohama, Shibata, et les autres) —
   les vraies courbes `R(δ)` et `E(δ)`, par produit. C'est **le seul poste où les
   valeurs ne peuvent pas venir d'une norme** : elles sont propriétaires. Il faut
   donc les saisir à la main, produit par produit, dans `materials.yaml`.
5. **PIANC — Guidelines for the Design of Fender Systems** — espacement, facteur
   d'efficacité, coefficient de masse ajoutée `C_m`. J'ai pris `C_m = 1` dans
   l'exemple du §3.2 : c'est une simplification, et `C_m` réel dépend de
   l'excentricité et de la géométrie de l'accostage. **Ce `C_m` est un `[O]` qui
   mérite d'être raffiné avant tout calcul de dimensionnement sérieux.**
6. **Règles de société de classification** (BV, DNV, LR, ABS) — les exigences
   d'essai de charge et les coefficients propres à chaque pavillon.

**Une note sur la méthode.** Ce document a été rédigé dans un contexte où l'accès aux
tables normatives n'était pas disponible. Le choix fait ici est délibéré : plutôt
que de remplir les cases avec des chiffres plausibles — ce qui aurait produit un
document d'apparence parfaite et de fiabilité nulle — les cases vides sont marquées
et la **structure** est complète. Un modèle CAO dont les tables sont `[NV]` mais dont
l'architecture est correcte se corrige en une heure quand les normes arrivent. Un
modèle dont les tables sont inventées et l'architecture improvisée doit être refait.

---

## 7 bis. Le calibre de chaîne — TABLE DE CLASSE LUE, ET CORRECTION D'UNE ERREUR

**IACS UR A1 Rev.8 (juin 2023), Table 1 « Anchoring equipment », page 7 sur 18.**
Document téléchargé et lu, pas cité de mémoire. Ligne **EN 8400–8900**, qui encadre
l'EN de ce navire (≈ 8 500) **sans interpolation** :

| Grandeur | Valeur | Colonne |
| --- | --- | --- |
| Nombre d'ancres | 2 | col. 2 |
| Masse par ancre | **26 000 kg** | col. 3 |
| Longueur totale de chaîne | **770 m** | col. 4 |
| Calibre Grade 2 | **142 mm** | col. 6 |
| Calibre Grade 3 | **127 mm** | col. 7 |

A1.2.2 : les 770 m se répartissent également entre les deux ancres de bossoir, soit
**~385 m par chaîne**. On retient **127 mm Grade 3** : tenue égale, chaîne plus légère,
et c'est ce que prennent effectivement les grands porte-conteneurs.

### Deux erreurs corrigées, et la leçon de méthode

Les recherches précédentes annonçaient « **~100 mm, qualité U2 ou U3** » comme ordre de
grandeur, avec la réserve honnête de n'avoir rien ouvert. Les deux se trompaient :

1. **Le calibre réel est 127 mm, pas 100.** 27 % d'écart, et le diamètre entre au carré
   dans le pas et dans les sections de passage d'un stoppeur ou d'un écubier.
2. **« U2 / U3 » n'existe pas dans UR A1.** Les chaînes `U2`, `U3`, `R2`, `R3` y
   apparaissent **zéro fois**. UR A1 nomme **Grade 1 / 2 / 3** (Table 3, page 14 :
   Mild steel 300–490 N/mm², Special quality 490–690, Extra special quality > 690).
   La notation U2/U3 vient d'une autre famille normative (UR W18 / grades offshore).
   Écrire « U3 » dans un rapport aurait été une référence fausse.

**La leçon, qui vaut plus que le chiffre :** deux agents indépendants avaient convergé
sur le même valeur fausse, avec la même réserve honnête — et **la convergence ne valait
rien**, parce qu'aucun des deux n'avait ouvert de document. Un seul agent avec le PDF a
tranché du premier coup. *L'honnêteté sur une valeur non vérifiée ne dispense pas d'aller
la vérifier* : elle n'est qu'une étape, pas un résultat.

### Le col. 5 (Mild steel Grade 1) est vide au-delà de l'EN 6 100

À partir de la ligne EN 6100–6500, la colonne Grade 1 est une cellule fusionnée vide,
et **le document ne comporte aucune note expliquant pourquoi**. Le tableau n'offre donc
plus que Grade 2 et Grade 3. On rapporte ce que le tableau montre, sans inventer la
justification qui n'y est pas.

### Formule de l'EN — trouvée, ce n'est pas une table (clause A1.2.1, page 3)

```
EN = Δ^(2/3) + 2,0·(h·B + S_fun) + A/10
```

avec Δ = déplacement moulé à la flottaison d'été (t), B = largeur moulée (m),
h = hauteur effective de la flottaison au sommet de la superstructure la plus haute (m),
S_fun = surface frontale projetée effective de la cheminée (m²), A = surface latérale
projetée (m²). Les glyphes de l'équation s'extraient mal (encodage de police), donc la
structure est sûre mais la typographie exacte mériterait une relecture visuelle du PDF.

### Capacité de retenue d'un stoppeur de chaîne — RÈGLE TROUVÉE

**Bureau Veritas NR626, *Anchor Windlasses and Chain Stoppers*, édition avril 2025
(NR626 R05), §[2.7.1], page 5 :**

> « Where a chain stopper is fitted, it is to be able to withstand a pull of
> **80% of the breaking load of the chain**, without any permanent deformation of
> the stressed parts. »

Trois précisions qui changent la lecture du chiffre :

- C'est **80 % de la charge de RUPTURE**, pas de l'épreuve (`PL₁ = 0,7·BL₁`).
- Le critère est **l'absence de déformation permanente** : c'est donc un
  dimensionnement à la **limite d'élasticité**, pas à la rupture. Le facteur 0,8
  n'est pas une marge de sécurité, c'est le niveau de charge de calcul.
- NR626 §[2.7.2] p.5 et §[7.3.7] p.10 précisent la vérification : essai en atelier
  sous la charge de calcul tenue **2 minutes**, puis contrôle visuel d'absence de
  déformation permanente. Un calcul de fabricant est admis si l'essai est
  impraticable.

**Implantation confirmée** — BV NR467, *Rules for the Classification of Steel Ships*,
Pt B, Ch 12, Sec 4, §[2.6.1] p.553 : le stoppeur se place **entre le guindeau et
l'écubier**. C'est exactement là que `PLAN_D_AMARRAGE` le met (x = +1750, en avant
des treuils à x = +1450, en arrière des écubiers à x = +1850).

**Un point de comparaison utile**, même section §[2.5.2] p.553 : le frein du guindeau
tient `0,8·BL` **sans** stoppeur, et `0,45·BL` **avec**. Le stoppeur ne double donc
pas le frein, il le décharge d'un tiers.

### Le calcul, chaîne complète et sourcée

Pour 127 mm Grade 3 (UR A1 Table 1) :

```
BL₁ = 9,80665·10⁻³ · [127² · (44 − 0,08·127)]  =  5 352,5 kN
capacité = 0,80 · BL₁                            =  4 282,0 kN   (436,6 t)
```

Pour 142 mm Grade 2 : `BL₁ = 6 454,3 kN`, capacité `5 163,4 kN`.

Implémenté dans `mooring_hardware.py` (`chain_breaking_load_kN`,
`chain_stopper_capacity_kN`), exporté sur la pièce (`_capacite_retenue_kN`,
`_capacite_source`) et verrouillé par `check_provenance.py`, qui recalcule `BL₁` à
la main indépendamment de la fonction.

### La loi d'échelle pour une contrainte — et l'erreur qu'elle a révélée

Une contrainte est homogène à `F/L²` (`σ = M·c/I`, avec `M ~ F·L` et `I ~ L⁴`).
À longueurs divisées par `s`, garder la même contrainte impose **`F/s²`** — et non
`λ³`, qui est la loi des *efforts en similitude de Froude* (dynamique, mouvements).
Confondre les deux est l'erreur naturelle.

Démontré numériquement sur une poutre encastrée, à 1/10 comme à 1/100 :

| Loi appliquée | Contrainte obtenue / prototype |
| --- | --- |
| `F/s²` | **1,000000** ✔ |
| `F/s³` | 0,1 |
| `F/s⁶` | 0,0001 |

**L'erreur trouvée dans `fea_bitte.py`.** Le script divisait les efforts par `λ³`
avec `λ = 100` — et appliquait ce résultat à des pièces qui sont au **catalogue
1:10**, pas à la maquette 1:100. Deux fautes cumulées :

- loi fausse (`λ³` au lieu de `λ²`) : facteur 100 ;
- rapport d'échelle faux (100 au lieu de 10) : facteur 100 de plus.

Soit **10 000 fois trop peu**. La bitte était chargée à **0,35 N** là où il fallait
**3 500 N**. Tout « résultat favorable » que ce script aurait produit était vide de
sens — et c'est précisément le genre de chiffre fabriqué que le laboratoire
s'interdit : techniquement calculé, physiquement absurde.

Corrigé : `SCALE_RATIO = 10`, `FORCE_SCALE = SCALE_RATIO²`, et surtout un contrôle
à l'exécution (`verifier_echelle_catalogue`) qui **refuse de calculer** si la
géométrie chargée ne correspond pas au 1:10 annoncé.

**Le contrôle a d'abord été tautologique.** Première version : comparer le ratio
mesuré à `1 / UNITE_CATALOGUE`. La pièce étant construite en multipliant par
`UNITE_CATALOGUE`, les deux côtés bougeaient ensemble — mutation à 0,05 : aucun
déclenchement. Un contrôle qui ne peut pas échouer ne prouve rien. Il compare
maintenant à une valeur **indépendante**, écrite comme attendu du projet ; la même
mutation le fait mordre à 1:20,00 contre 1:10.

### L'étude FEA comparait deux pièces différentes

Première exécution de `fea_bitte.py` avec les efforts corrigés : **14 261 MPa**
contre une limite d'élasticité de 235 MPa, facteur de sécurité **0,016**. La bitte
casserait soixante fois.

Le nombre est faux, et pour une raison qui n'a rien de mécanique.

Le script étudie `single_bitt`, qui mesure **32,4 mm** de haut au catalogue — une
pièce à défauts **illustratifs**, sans dimensionnement ISO. L'effort appliqué, lui,
vient du cas **DN 800** (350 kN réels, donc 3 500 N au 1:10). On charge donc une
petite bitte quelconque avec l'effort d'une bitte de 100 tonnes.

L'écart de hauteur est de `147,5 / 32,4 = 4,55`, et une contrainte varie comme
`F/L²` : le facteur attendu est `4,55² ≈ 21`, avant même de compter qu'un fût plein
est plus raide qu'une bitte réelle. Les 60 observés sont cohérents avec ce
malentendu, pas avec une conclusion sur la structure.

**La note justifiant ce choix était périmée.** Le script expliquait éviter
`double_bitt` parce que netgen refusait de le mailler ; l'ancienne géométrie avait
des arêtes de 0,20 mm. Depuis le passage à l'ISO 3913, l'arête la plus courte est
de **1,566 mm** et le maillage passe : `status=ok`, **58 faces**. La justification
d'origine ne valait plus, et personne ne l'avait revérifiée — la pièce étudiée
n'était plus celle que le commentaire décrivait.

**Corrigé :** l'étude cible `BIT_AV_C_Q1_01_102_R01` (la DN 800), encastrée sur sa
semelle (`face 5`, normale −Z, la plus grande) et chargée sur ses deux chapeaux
(`faces 15` et `18`, cônes), avec `350 kN / 100 = 3 500 N`.

### Résultat mécanique de la bitte DN 800 — et pourquoi il a fallu s'y reprendre

**Le calcul de contrôle, fait à la main, indépendamment du solveur.** Une bitte est
un fût encastré en console sous un effort horizontal à hauteur `h` :

```
M = F·h        σ = M·c/I        I = π·d⁴/64
```

| | F | h | d | σ |
| --- | --- | --- | --- | --- |
| Réel | 350 kN | 1 200 mm | 813 mm | **7,96 MPa** |
| Modèle 1:10 | 3 500 N | 120 mm | 81,3 mm | **7,96 MPa** |

Rapport **1,000000**. C'est la démonstration indépendante que `λ²` est la bonne loi
pour une contrainte — et elle ne passe par aucun code du projet. Pour S235 :
**SF ≈ 29,5** sur un fût plein, sans concentration de contrainte.

**Le calcul éléments finis, sur la bonne pièce.** `BIT_AV_C_Q1_01_102_R01`
(DN 800), encastrée sur sa semelle, chargée sur ses deux chapeaux, `3 500 N` :

| Taille de maille | σ von Mises | SF vs 235 MPa | Durée |
| --- | --- | --- | --- |
| 8,0 mm | 2,64 MPa | 88,9 | 35 s |
| 6,0 mm | 3,00 MPa | 78,4 | 129 s |
| 4,0 mm | 3,50 MPa | 67,1 | 1 169 s |

La contrainte **monte** quand la maille s'affine : c'est la convergence vers la
singularité au raccord fût/platine, comportement normal et attendu. Elle reste,
au maillage le plus fin testé, **67 fois sous la limite élastique**.

Comparaison FEA ↔ calcul manuel : 3,50 contre 7,96 MPa, même ordre de grandeur.
L'écart est cohérent — le calcul manuel prend un fût plein circulaire de 813 mm
sur toute sa hauteur, ce qui majore la raideur ; le FEA modélise le chapeau, la
platine et les congés. Les deux concluent dans le même sens.

**Ce qu'on peut affirmer, et ce qu'on ne peut pas.**

- Affirmable : **la bitte DN 800 ne rompt pas sous 350 kN**, avec une marge très
  large. Trois maillages indépendants et un calcul analytique concordent.
- Non affirmable : un facteur de sécurité exact. La contrainte n'est pas convergée
  (2,64 → 3,00 → 3,50 en affinant) parce que le pic est à une singularité
  géométrique, où la valeur dépend du maillage par construction. Annoncer « SF =
  67,1 » comme un chiffre de dimensionnement serait un chiffre fabriqué.

### Étude mécanique du stoppeur sous 4 282 kN — un résultat, et un refus

C'est la pièce qui compte : `STO_AV_C_Q1_01_127_R01`, joues + rouleau, retenant
80 % de la charge de rupture de la chaîne de 127 mm, soit **4 282 kN** (BV NR626
§[2.7.1] : sans déformation permanente).

**Montage de l'étude.** Encastrement sur la semelle (`face 4`, normale −Z, la plus
grande, 29 104 mm²), effort sur le rouleau (`face 20`, cylindre, 1 113 mm²),
dirigé dans l'axe du brin. Effort appliqué : `4 282 018 / 100 = 42 820 N` — la loi
`λ²`, la pièce étant au catalogue 1:10. Elle maille en un seul passage (arête la
plus courte 3,81 mm, 25 faces).

| Taille de maille | σ pic | σ Gauss | SF vs 235 MPa | Durée |
| --- | --- | --- | --- | --- |
| 4,5 mm | 143,7 MPa | 161,9 MPa | 1,64 | 62 s |
| 3,0 mm | 168,7 MPa | 193,3 MPa | 1,39 | 133 s |

**Ce que ces chiffres ne disent pas.** Le pic **se déplace** d'un maillage à
l'autre : à 4,5 mm il est en `y = −8,57, z = 13,7`, à 3,0 mm en `y = +7,14,
z = 23,9`. Une solution convergée a un pic stable. Un pic mobile est la signature
d'une singularité — au droit du percage du rouleau — où la valeur dépend du
maillage par construction. La contrainte monte quand on raffine ; on ne sait pas
où elle s'arrête. **Annoncer « SF = 1,39 » serait un chiffre fabriqué.** Le
maillage à 2 mm, qui aurait tranché, n'a pas abouti.

**Le calcul manuel, lui, ne rassure pas.** Joue traitée en console, effort du
rouleau / 2, bras 23,9 mm, section 40 × 14 mm au catalogue :

```
σ = 392 MPa   →   SF 0,60
```

Un premier jet avait donné **39 220 MPa** : j'avais appliqué l'effort **réel** à une
section **de catalogue**. Troisième occurrence du même piège dans ce projet. Une
fois corrigé par `λ²`, le calcul manuel reste 2,3 fois au-dessus du FEA — la
console nue ignore le gousset et l'encastrement partiel, ce qui majore la
contrainte ; mais il place le résultat du côté du **dépassement**, pas de la marge.

**Conclusion honnête.** Le FEA ne démontre pas que le stoppeur tient 4 282 kN : son
pic n'est pas convergé et le calcul manuel donne SF < 1. Trois lectures possibles,
et aucune n'est établie : le gousset reprend l'effort et le FEA a raison ; la joue
est réellement sous-dimensionnée ; ou la géométrie de la pièce ne correspond pas au
chemin de charge supposé. **Un dimensionnement de stoppeur exige une étude
dédiée** — maillage local au droit du rouleau, ou calcul de règle de classe.

**Ce qui reste vrai :** la pièce maille, l'effort est correctement mis à l'échelle,
et le résultat n'est pas un effondrement (168,7 MPa reste sous 235). Ce qui n'est
pas vrai, c'est de conclure.

**La vérification mécanique est faite pour la BITTE, pas pour le stoppeur.** Voir la
section « Résultat mécanique de la bitte DN 800 » ci-dessous : trois maillages et un
calcul analytique concordent. Pour le **stoppeur**, les ratios de fabrication donnent
une **forme** plausible ; ils ne démontrent pas que cette forme tient 4 282 kN. C'est
un calcul de structure, pas de géométrie — et il reste à faire, sur une pièce dont
les joues et le rouleau portent un effort de 436 tonnes.

**Non vérifié sur les autres sociétés :** DNV, ABS, LR, ClassNK, RINA n'ont pas pu
être ouvertes. Rien n'établit que leur coefficient soit aussi 80 %. `[NV]`.

### Charges de chaîne, pour la suite (Table 4, page 15)

```
BL₁ = 9,80665·10⁻³ · [d²·(44 − 0,08·d)]   kN      BL₂ = 1,4·BL₁      PL₁ = 0,7·BL₁
```

C'est de là que viendra la **capacité de retenue du stoppeur** — la fraction de BL₁
qu'il doit reprendre reste à lire sur les règles de société, pas sur UR A1.

---

## 8 bis. Périmètre — le bossoir n'est PAS de l'amarrage

**Décision de périmètre, et sa justification.**

Le brief initial demandait « tous les moyens d'amarrage (aussières, chaînes, ancres, bollards,
bossoirs) ». Le mot « bossoir » y figure par erreur de sous-système, et cette section consigne
pourquoi il en sort.

**Sur un porte-conteneurs de 20 000 EV, un bossoir est un engin de sauvetage, pas d'amarrage.**
Il relève de **SOLAS Chapitre III** et du **Code LSA**, pas d'ISO 3913 ni de MSC/Circ.1175.
Les deux familles ne partagent ni la base normative, ni la base de charge, ni la logique
géométrique :

| | Amarrage | Sauvetage (LSA) |
| --- | --- | --- |
| Norme | ISO 3913 / MSC/Circ.1175 | SOLAS III, Code LSA |
| Charge de calcul | 1,25 × MBL de l'amarre | barque + occupants + appareil de mise à l'eau |
| Géométrie | accessoire statique de renvoi | bras avec arc de mise à l'eau défini |
| Essai | 1,25 × MBL | 1,1 × et 2,25 × SWL selon le cas |

Les bossoirs d'amarrage — le bras qui renvoyait un filin par-dessus le bord — ont été
**supplantés sur cette taille de navire** par les treuils d'amarrage et les chaumards Panama.
Sur une coque de 400 m, chaque trajet de filin aboutit à un treuil motorisé ; un bossoir serait
de la masse morte et un poste de maintenance supplémentaire.

**Conséquence pour ce document et pour le CAO :** `mooring_hardware.py` ne reçoit PAS de
bossoir. L'ajouter à côté de `double_bitt` et `panama_chock` mélangerait deux bases normatives
dans un même fichier et diluerait la chaîne de preuve qui va de MSC/Circ.1175 à DN 800.

**Ce qui n'a PAS pu être vérifié, et qui reste ouvert :** aucune source consultée en session
n'établit cette exclusion par un texte normatif — c'est une inférence de conception, pas une
règle citée. Deux agents indépendants y ont abouti séparément avec la même réserve. Une
justification documentaire demanderait un plan d'ensemble réel d'un 20 000 EV, ou des règles de
société de classification sur l'équipement d'amarrage.

**Les deux vraies lacunes du CAO d'amarrage sont autres :** le **stoppeur de chaîne** et
l'**écubier**. Les deux manquent à `mooring_hardware.py` et les deux ont une base normative
réelle (ISO 1704 pour la chaîne, règles de classe pour l'appareil de mouillage).

**Note de mise à jour du §8.** Le point 2 ci-dessus (« ISO 3913 — table `[NV]` ») est
**résolu** : la Table 1 a été lue et vérifiée, et la bitte DN 800 est implémentée avec les
cotes exactes (D 813, h1 1200, h2 275, l2 2000, 100 t). Voir `README_MATERIEL.md`.

---

## 9. Références

**Normes et recommandations citées :**

- OCIMF, *Mooring Equipment Guidelines (MEG4)*, 4ᵉ édition, 2018.
- ISO 3730, *Shipbuilding and marine structures — Mooring winches*.
- ISO 3913, *Shipbuilding — Welded steel bollards*.
- ISO 1704, *Ships and marine technology — Stud-link anchor chains*.
- ISO 20438, *Ships and marine technology — Ship's mooring and towing fittings*.
- ISO 2408, *Steel wire ropes — Requirements*.
- ISO 2307, *Fibre ropes — Determination of certain physical and mechanical properties*.
- ISO 18692, *Fibre ropes for offshore stationkeeping — Polyester*.
- ISO 10547 / ISO 10556, cordages polyester / polyamide-polypropylène.
- ISO 13795, *Ships and marine technology — Anchor chains*.
- PIANC, *Guidelines for the Design of Fender Systems*, Rapport du groupe de travail
  MarCom, 2002 et travaux ultérieurs.
- OCIMF, *Single Point Mooring — Hawser Guidelines*.
- EN 10204, *Produits métalliques — Types de documents de contrôle*.
- Règles de société de classification (Bureau Veritas, DNV, Lloyd's Register, ABS)
  pour les exigences d'essai et les coefficients.

**Mécanique et mathématiques — références classiques, indépendantes d'un catalogue :**

- L. Euler, *Remarques sur l'effet du frottement dans le roulement des cordes autour
  des cylindres*, 1762 — l'équation du §5.2 porte son nom avec Eytelwein.
- J. H. Eytelwein, *Handbuch der Statik fester Körper*, 1808 — formulation classique
  du rapport de tension d'un cordage enroulé.
- C. A. Coulomb, *Théorie des machines simples*, 1781 — le frottement du §5.3.
- Tout cours de résistance des matériaux pour `σ = M/Z`, `Z = πd³/32` (§2.1), et la
  loi de Hooke uniaxiale `ΔT = EA·ΔL/L0` (§1.4).

**Note sur les citations.** Les références normatives listées ici sont celles que le
domaine utilise réellement, et les numéros correspondent aux documents que je tiens
pour correctement identifiés. **Aucune n'a pu être ouverte pendant la rédaction.** Il
faut donc, avant tout usage contractuel : vérifier le millésime en vigueur, vérifier
que le numéro correspond bien au titre annoncé, et remplacer les `[O]` par les
valeurs lues. Les références de mécanique classique (Euler, Eytelwein, Coulomb) sont,
elles, sûres dans leur contenu.

---

## 10. Résumé exécutable — ce que le code doit retenir

Dix assertions que le modèle doit satisfaire, et qui constituent l'essentiel de la
valeur de ce document :

1. L'énergie de fender est l'**intégrale** de la courbe effort-déformation. Stocker
   la courbe, pas deux points.
2. L'énergie cinétique se divise par `η`, **jamais l'inverse**. Oublier `η` fait
   sous-dimensionner.
3. `T1 = T2 · exp(μ·θ)` — un tour de plus change tout. `θ` en **radians**.
4. La bitte de quai ne voit pas la tension du treuil : elle voit `T2`. Le mode
   d'attache à chaque extrémité est un paramètre, pas une constante.
5. Le frottement coque/défense reprend l'essentiel du surge, mais **seulement en
   appui**. État binaire, pas lissage.
6. Quatre seuils ordonnés : la ligne file → le frein patine → l'amarre rompt → la
   bitte arrache. Dans cet ordre, toujours.
7. `MBL` et `LDBF` sont deux grandeurs distinctes. `force_rupture` ≠ `force_admissible`.
8. Une seule dimension libre par pièce, celle par laquelle on la choisit en catalogue.
9. Le LOD est une affaire de CAO, jamais de physique. Le solveur ne voit que des
   scalaires.
10. Toute valeur non sourcée porte `[O]` ou `[NV]` dans son nom, dans le YAML, et dans
    le nom de la pièce exportée. Le jour où quelqu'un branche ce modèle sur une
    décision d'exploitation, c'est cette étiquette qui l'empêchera de faire confiance
    à un chiffre inventé.

---

*Document rédigé comme référence d'implémentation. Les formules des sections 1.4,
1.5, 1.6, 2.1, 3.2, 3.4, 5.2, 5.3 et 6.2 sont exactes et directement
implémentables. Les tableaux dimensionnels normatifs ne le sont pas et sont marqués
en conséquence.*
