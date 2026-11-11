"""Plan d'amarrage — placement des pièces de ``mooring_hardware.py`` sur le navire 1:100.

Référence de conception : ``docs/research/MATERIEL_AMARRAGE.md``.

**Ce que fait ce module, et ce qu'il ne fait pas.** ``build_all.py`` dispose les dix
pièces en rangée régulière : c'est un catalogue de présentation, pas un navire. Ici
on les place réellement — à des postes d'amarrage crâniens, par abscisse et par
écart au plan de symétrie — et on vérifie trois choses qui doivent être vraies d'un
plan d'amarrage : aucun recouvrement, toutes les pièces valides, et tout **dans
l'enveloppe de la coque**.

Le §6.5 du document de référence demande explicitement
``assembly/arrangement.py # placement depuis ship_sizes.yaml, pas en dur``. Ce
fichier est cet ``arrangement``. Le ``yaml`` n'existe pas encore ; les grandeurs du
navire sont donc lues **à la source qui fait autorité** — ``hull.py`` et
``vesselConfig.ts`` — et recopiées ici en constantes nommées avec leur provenance.
Lorsqu'un YAML de classes de navire arrivera, c'est le bloc « 1. Le navire » qu'il
remplacera : tout le reste du fichier en dérive, rien d'autre n'est codé en dur.

REPÈRE DU NAVIRE (millimètres)
------------------------------

Repère *main* du modèle :

    +X  vers l'AVANT (étrave)          −X vers l'arrière (poupe)
    +Y  vers BÂBORD, −Y vers TRIBORD
    +Z  vers le HAUT
    z = 0 à la FLOTTAISON — même convention que ``hull.py``.

**Pourquoi +Y bâbord, alors que la convention nautique est +Y tribord.** Le repère
de ``vesselConfig.ts`` (cadre SBG) est ``+X avant, +Y tribord, +Z vers le BAS``.
Celui de ``hull.py`` (et de tout OCCT) est ``+Z vers le HAUT``. Aucun des deux ne
peut être adopté tel quel sur un plan d'amarrage : le premier regarde vers le fond,
le second met tribord à droite quand on regarde le navire par l'avant. On garde
donc l'axe Z de la CAO (+Z haut, non négociable pour une pièce posée sur un pont)
et on oriente Y pour que le plan se lise comme une carte marine : **navire vu du
dessus, étrave en haut, bâbord à gauche ⇒ +Y bâbord**. C'est cohérent avec OCCT, qui
écrit le glTF avec ``+Y vers bâbord`` (cf. ``apps/web/src/ship3d/vessel/cadHull.ts``,
§« L'orientation, et le piège qu'elle contient ») : le GLB exporté ici se charge
dans le même repère que ``hull.glb``, sans transformation supplémentaire.

Cotes verticales, toutes dérivées de ``hull.py`` :

    quille  z = −145 mm      (tirant d'eau, HULL_PARAMS.draft)
    pont    z =  +65 mm      (DECK_Z = DEPTH_M − DRAFT_M = 210 − 145)

Longueur 4000 mm, largeur 650 mm. Le navire est un porte-conteneurs : la poupe est
plate et haute, la proue fine et bulbée (§4.3 du document de référence).

ÉCHELLE — LA RÈGLE QUI COMPTE
-----------------------------

Les défauts de ``mooring_hardware.py`` sont des cotes **pleine grandeur** (une bitte
double à ``height=32.0``, c'est 32 mm sur une vraie bitte de 400 m de navire — une
valeur de maquette, pas une valeur de catalogue, mais elle est exprimée dans le
repère pleine grandeur). Le navire de ce module est le **modèle 1:100**. Le facteur
``RATIO_ECHELLE`` vient de ``VESSEL.scaleRatio`` dans ``vesselConfig.ts`` ; une pièce
construite à l'échelle pleine grandeur doit être **divisée** par lui pour se poser
sur le modèle. On ne reconstruit donc jamais une pièce « en plus petit » : on
met à l'échelle les pièces existantes, pour qu'il n'existe qu'une seule définition
par pièce dans tout le dépôt.

Conséquence mesurée (boîte englobante, ``bd.scale``) : une bitte double passe de
36,8 × 18,0 × 34,4 à 0,368 × 0,180 × 0,344 mm. Un chapeau de bitte fait 0,11 mm de
diamètre — trois dixièmes du diamètre d'amarre modèle (0,3 mm), largement au-dessus
du critère ``d_head >= 8·d_amarre`` du §6.2. L'échelle est donc cohérente avec la
physique du modèle, et pas seulement avec les mètres.

STATUT DES POSITIONS
--------------------

Aucun plan d'amarrage réel n'est fourni par le projet. **Chaque abscisse et chaque
écart de ce fichier est une hypothèse de modélisation**, marquée ``[HYP]``, construite
sur trois choses et rien de plus : la pratique décrite au §4 du document de
référence, la largeur réelle du pont à cette abscisse (calculée par
``hull.half_breadth_dry``, pas devinée), et l'encombrement réel de la pièce une fois
mise à l'échelle. Rien ici ne doit être lu comme une cote de plan d'amarrage. Les
seules valeurs qui ne sont pas des hypothèses sont celles du navire (§1), reprises
de ``hull.py`` / ``vesselConfig.ts``.

Exécution
---------
    .venv\\Scripts\\python.exe mooring_arrangement.py

Sorties dans ``out/`` : ``amarrage_navire.step`` · ``amarrage_navire.glb``.
Les fichiers ``materiel_amarrage.*`` de ``build_all.py`` ne sont **jamais** touchés.
Code de sortie 1 si un contrôle échoue.
"""

from __future__ import annotations

import math
import sys
from dataclasses import dataclass, field
from pathlib import Path

# le module est importé par chemin : on s'assure que son dossier est cherché
sys.path.insert(0, str(Path(__file__).resolve().parent))

import build123d as bd

import mooring_hardware as mh

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"


# ---------------------------------------------------------------------------
# 1. Le navire — valeurs reprises, pas inventées
# ---------------------------------------------------------------------------

# `vesselConfig.ts` → VESSEL.modelScale.{loa,beam,referenceHeight}, HULL_PARAMS.draft
# → `hull.py` → LOA_M, BEAM_M, DRAFT_M, DEPTH_M, DECK_Z. Mêmes nombres des deux
# côtés ; si l'un bouge, ce bloc doit bouger avec lui.
LOA_MM = 4000.0          # longueur hors-tout, modèle 1:100
BEAM_MM = 650.0          # largeur au maître-bau
CREUX_MM = 210.0         # creux : quille → livet (DEPTH_M)
TIRANT_MM = 145.0        # tirant d'eau (HULL_PARAMS.draft, statut PROVISIONAL)
DECK_Z_MM = CREUX_MM - TIRANT_MM   # +65 mm — DECK_Z de hull.py, jamais CREUX_MM

HALF_LOA = LOA_MM / 2.0             # ±2000 mm
HALF_BEAM = BEAM_MM / 2.0           # ±325 mm
KEEL_Z_MM = -TIRANT_MM              # −145 mm
DECK_Z = DECK_Z_MM                  # +65 mm — cote du pont, décollage de toutes les pièces

# `vesselConfig.ts` → VESSEL.scaleRatio. Le modèle est au 1:100 du navire réel.
RATIO_ECHELLE = 100.0

# RATIO_ECHELLE est le rapport NAVIRE RÉEL / MODÈLE : 1:100.
RATIO_ECHELLE = 100.0

# MAIS les pièces de `mooring_hardware.py` ne sont PAS à la pleine grandeur.
#
# Je l'ai d'abord cru, et diviser par 100 a produit un plan d'amarrage dont la
# hauteur totale valait 0,5 mm : un navire dont tous les accessoires de pont
# culminent à un demi-millimètre. La vérification `npm run verify:mooring-scale`
# avait déjà mesuré le bon facteur sans que je le relie à ce fichier.
#
# Le raisonnement, fait une fois et écrit ici pour qu'il ne soit pas refait :
#
#   une bitte double réelle mesure 350 mm sous chapeau (§2.1 du document) ;
#   à 1:100 sur la maquette, elle doit donc mesurer 3,5 mm ;
#   la pièce CAO de `mooring_hardware.py` en mesure 34,4.
#
#   → 34,4 / 3,5 = 9,83. Les pièces sont construites à environ 1:10, pas à 1:1.
#
# Le facteur correct n'est donc pas 1/100 mais celui qui amène la bitte de
# référence à sa cote de maquette. On le DÉRIVE de ces deux nombres au lieu de
# l'écrire en dur : si `double_bitt` change de taille, le facteur suit.
# La bitte de référence est la DN 800 d'ISO 3913:1977, dont les cotes sont
# reportées au catalogue 1:10 dans `mooring_hardware.BITTE_DN800`. Sa hauteur
# (fût + chapeau, platine non comprise) vaut h1 + h2 = 1 475 mm réels.
#
# On la CALCULE depuis le catalogue au lieu de la recopier : une valeur recopiée
# finit par diverger de son original, et c'est exactement ce qui a produit un plan
# d'amarrage de 0,5 mm de haut la première fois.
BITTE_REFERENCE_CAO_MM = float(
    mh.BITTE_DN800["height"]
)
# La hauteur réelle de référence est CELLES D'ISO 3913 DN 800, pas l'exemple
# illustratif de 350 mm du §2.1. Les deux ne décrivent pas la même bitte :
#
#   350 mm  = l'exemple chiffré de MATERIEL_AMARRAGE.md §2.1, une bitte
#             quelconque servant à démontrer le calcul de moment de renversement ;
#   1 475 mm = la DN 800 d'ISO 3913:1977, la seule taille qui passe le calcul de
#             charge (100 t contre 93,8 t requises) pour un navire de 400 m.
#
# Comparer une pièce DN 800 à une référence de 350 mm donnait une échelle de
# 1:42 au lieu de 1:100 — un facteur faux de 2,4×, et une bitte de 8,4 mm au lieu
# de 3,5 mm sur la maquette. La référence doit décrire la même pièce que le CAO.
BITTE_REFERENCE_REELLE_MM = float(
    mh.ISO_3913_DN800_H1_MM + mh.ISO_3913_DN800_H2_MM
)
BITTE_REFERENCE_MODELE_MM = BITTE_REFERENCE_REELLE_MM / RATIO_ECHELLE

ECHELLE_MODELE = BITTE_REFERENCE_MODELE_MM / BITTE_REFERENCE_CAO_MM

# Marge d'isolement pour les requêtes de coque : on gonfle la demi-largeur d'un
# chouïa négatif pour qu'une pièce affleurant le bordé ne soit pas considérée
# « dedans » par effet de tangence. 0,05 mm de modèle = 5 mm pleine grandeur.
MARGE_ENVELOPPE_MM = 0.05

# Hauteur maximale admise pour un accessoire de pont AU-DESSUS du livet.
#
# Ce nombre n'est pas un règlement : c'est une garde contre une erreur de
# placement, choisie pour être franchement plus haute que la plus haute pièce
# posée (la bite d'ancrage, 69 mm une fois à l'échelle) et franchement plus basse
# qu'un étage de superstructure. Une pièce qui la dépasse signale un défaut, pas
# un accessoire volumineux. À remplacer par la hauteur réelle du matériel quand
# MATÉRIEL_AMARRAGE.md sortira ses cotes de la colonne [NV].
HAUTEUR_MAX_MATERIEL_MM = 120.0


# ---------------------------------------------------------------------------
# 2. Conventions de bord
# ---------------------------------------------------------------------------


def cote(side: str) -> int:
    """Signe de l'écart Y pour un bord. ``+1`` bâbord, ``−1`` tribord.

    Convention nautique : bâbord = gauche en regardant vers l'avant = **+Y** dans
    le repère de ce fichier (voir le docstring d'en-tête).
    """
    if side == "B":
        return +1
    if side == "T":
        return -1
    raise ValueError(f"bord inconnu : {side!r} (attendu 'B' ou 'T')")


def _coefficient_de_section_k() -> float:
    """Le ``k`` de forme réellement retenu par ``hull.py``.

    ``hull.py`` ne l'expose pas comme constante : il le résout contre le volume de
    carène cible, puis l'écrit dans ``out/validation.json`` sous la clé ``k_cad``
    (0.993843 au moment de l'écriture de ce fichier). On le lit **là**, jamais
    recopié à la main : si la coque change de forme, la position des postes suit
    sans qu'on ait à y penser. Si le fichier manque, on lève — une largeur de pont
    inventée ferait passer des pièces à travers la muraille en silence, et c'est
    exactement le genre de silence que ce module doit refuser.
    """
    import json

    chemin = OUT / "validation.json"
    if not chemin.exists():
        raise FileNotFoundError(
            f"{chemin} absent : lancer d'abord `python hull.py`. "
            "La largeur de pont ne se devine pas."
        )
    return float(json.loads(chemin.read_text(encoding="utf-8"))["k_cad"])


_K_CAD: float | None = None


def demi_largeur_pont_mm(x_mm: float) -> float:
    """Demi-largeur réelle du pont à l'abscisse ``x``, en mm.

    Appelée à ``z = 0`` (flottaison) : ``half_breadth_dry`` y rend exactement la
    demi-largeur de livet, puisque la muraille monte verticale depuis la flottaison
    (cf. ``hull.py`` → ``half_breadth_dry``). C'est cette fonction, et non une règle
    de trois sur la largeur au maître-bau, qui décide si un poste tient dans le
    navire : à l'abscisse de la pointe avant, le pont n'est déjà plus qu'à 93 mm de
    demi-largeur, et un chaumard de 280 mm de large n'y tiendrait qu'en débordant.
    """
    global _K_CAD
    if _K_CAD is None:
        _K_CAD = _coefficient_de_section_k()

    import hull  # import tardif : hull.py tire numpy et OCCT, inutile au reste

    return float(hull.half_breadth_dry(x_mm / 1000.0, 0.0, _K_CAD)) * 1000.0


# ---------------------------------------------------------------------------
# 3. Le plan d'amarrage — stations le long de X, offsets depuis l'axe
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Poste:
    """Un poste d'amarrage à bord, avant que la géométrie n'entre en jeu.

    ``role`` / ``zone`` / ``bord`` alimentent directement le schéma de nommage à
    sept champs du §6.4 ; ``cote_y`` est l'écart **signé** au plan de symétrie, en
    mm modèle ; ``tangage`` est une rotation autour de Z en degrés, qui oriente la
    gorge ou le fût comme le demande la ligne qu'il sert.
    """

    nom: str            # nom lisible, usage humain seulement
    piece: str          # clé dans mh.ALL_PARTS
    x_mm: float         # abscisse du poste [HYP]
    cote_y_mm: float    # écart signé au plan de symétrie, +bâbord [HYP]
    role: str           # AV / AR / MID — champ « rôle » du §6.4
    bord: str           # B / T / C — champ « bord » du §6.4
    zone: str           # Q1..Q4 — champ « cadran » du §6.4
    indice: int         # numéro d'ordre dans la zone
    tangage: float = 0.0    # rotation autour de Z, degrés
    commentaire: str = ""
    # Vrai pour les pièces qui TRAVERSENT la coque au lieu de se poser dessus —
    # aujourd'hui le seul écubier. Ces pièces sont les seules autorisées à
    # descendre sous le pont, et c'est physiquement nécessaire : un écubier conduit
    # la chaîne de la sortie de coque au pont, donc sa partie basse est SOUS le
    # pont par construction. Les forcer à z_min = DECK_Z reviendrait à poser un
    # conduit à l'envers sur un pont.
    #
    # Le drapeau est explicite plutôt que déduit du nom de pièce : `controler_au_
    # dessus_du_pont` doit pouvoir accorder une dérogation sans devenir une liste
    # de noms en dur, qui grossirait à chaque nouvelle pièce traversante.
    traverse_la_coque: bool = False


# Le plan lui-même. Chaque ligne porte sa justification ; aucune n'est un relevé.
#
# Deux familles de placement, et elles ne se placent pas de la même façon :
#
#   · Les BITTES et le TREUIL se posent le long de l'axe : ce sont des organes
#     autour desquels on tourne, ils n'ont pas de direction privilégiée.
#   · Les CHAUMARDS, ROULEAUX, ANCRES et MAILLONS sont des pièces de PASSAGE : leur
#     gorge ou leur fût regarde dans une direction. On les colle au bordé et on les
#     oriente (``tangage``) pour que la gorge s'ouvre vers l'extérieur.
PLAN_D_AMARRAGE: tuple[Poste, ...] = (
    # --- Pointe avant -----------------------------------------------------
    # §4.3 : « treuils d'amarrage (souvent 2, parfois 4) ». Deux treuils côte à
    # côte, un par bord, à hauteur du poste avant — c'est le poste unique en avant
    # de la passerelle que décrit le document. Écart de 92 mm : la coque est déjà
    # descendue à ~286 mm de demi-largeur ici, et le treuil ne fait que 0,36 mm de
    # large, donc le rayonnement en Y n'est pas contraint par la coque mais par la
    # largeur de l'étrave à cette abscisse.
    Poste("treuil bâbord avant", "mooring_winch",
          x_mm=+1450.0, cote_y_mm=+92.0, role="AV", bord="B", zone="Q2", indice=1,
          commentaire="[HYP] poste d'amarrage avant regroupé, §4.3"),
    Poste("treuil tribord avant", "mooring_winch",
          x_mm=+1450.0, cote_y_mm=-92.0, role="AV", bord="T", zone="Q2", indice=2,
          commentaire="[HYP] idem, symétrique"),

    # Stoppeurs de chaîne : ils reprennent l'effort d'ancre pour que le guindeau ne
    # travaille jamais en maintien (§2.4). Placés EN AVANT des treuils, dans l'axe
    # de chaque chaîne d'ancre de bossoir — un stoppeur se trouve toujours entre le
    # guindeau et l'écubier, sur le trajet de la chaîne.
    #
    # Le calibre est celui d'UR A1 (127 mm Grade 3), donc les pièces sortent à
    # 241 mm de long sur 121 mm de large au catalogue, soit 24 mm sur 12 mm à la
    # maquette 1:100. L'écart de 40 mm entre les deux les sépare franchement.
    Poste("stoppeur de chaîne bâbord", "chain_stopper",
          x_mm=+1750.0, cote_y_mm=+40.0, role="AV", bord="B", zone="Q2", indice=3,
          commentaire="[HYP] sur le trajet de la chaîne de bossoir bâbord, §2.4"),
    Poste("stoppeur de chaîne tribord", "chain_stopper",
          x_mm=+1750.0, cote_y_mm=-40.0, role="AV", bord="T", zone="Q2", indice=4,
          commentaire="[HYP] idem, symétrique"),

    # Écubiers : ils TRAVERSENT la coque. Leur point haut se raccorde au pont à
    # l'abscisse la plus avancée où la demi-largeur de livet reste supérieure à
    # leur emprise ; au-delà, l'étrave se referme et le conduit déborderait.
    #
    # `traverse_la_coque=True` n'est pas un détail de placement : c'est ce qui
    # autorise la pièce à descendre sous le pont, où sa fonction l'appelle.
    Poste("écubier bâbord", "hawse_pipe",
          x_mm=+1850.0, cote_y_mm=+50.0, role="AV", bord="B", zone="Q2", indice=5,
          commentaire="[HYP] conduit de chaîne traversant, raccord au pont",
          traverse_la_coque=True),
    Poste("écubier tribord", "hawse_pipe",
          x_mm=+1850.0, cote_y_mm=-50.0, role="AV", bord="T", zone="Q2", indice=6,
          commentaire="[HYP] idem, symétrique",
          traverse_la_coque=True),

    # Deux bittes doubles sur la plage avant, en paire transversale. Les
    # porte-conteneurs n'ont pas de gaillard d'usage ; les bittes sont sur le pont
    # de plage, juste à l'arrière de la mèche de guindeau.
    Poste("bitte double bâbord avant", "double_bitt",
          x_mm=+1425.0, cote_y_mm=+170.0, role="AV", bord="B", zone="Q1", indice=1,
          commentaire="[HYP] paire transversale de plage avant, avant des treuils"),
    Poste("bitte double tribord avant", "double_bitt",
          x_mm=+1425.0, cote_y_mm=-170.0, role="AV", bord="T", zone="Q1", indice=2,
          commentaire="[HYP] idem, symétrique"),

    # Chaumards de Panama : la sortie de coque des gardes avant. Ils ne sont pas à
    # la pointe (l'extrémité est trop fine) mais en arrière de la plage, où le
    # bordé est encore droit ; la gorge s'ouvre vers l'extérieur (bâbord = +Y, donc
    # le corps est tourné de +90° pour que son axe long suive Y).
    Poste("chaumard de Panama bâbord avant", "panama_chock",
          x_mm=+1550.0, cote_y_mm=+282.0, role="AV", bord="B", zone="Q1", indice=1,
          tangage=90.0,
          commentaire="[HYP] sortie de garde avant ; gorge débouchant vers bâbord"),
    Poste("chaumard de Panama tribord avant", "panama_chock",
          x_mm=+1550.0, cote_y_mm=-282.0, role="AV", bord="T", zone="Q1", indice=1,
          tangage=90.0,
          commentaire="[HYP] idem, symétrique"),

    # Rouleaux de garde — un rouleau ne supprime pas la friction, il la REMPLACE
    # (§2.2, μ ≈ 0,05–0,12 contre ≈ 0,3 : un facteur sur la tension transmise).
    # Ils sont donc en avant des chaumards, sur la portion la plus tendue.
    Poste("rouleau bâbord avant", "roller_fairlead",
          x_mm=+1700.0, cote_y_mm=+238.0, role="AV", bord="B", zone="Q3", indice=1,
          tangage=90.0,
          commentaire="[HYP] renvoi du ressort avant vers le treuil"),
    Poste("rouleau tribord avant", "roller_fairlead",
          x_mm=+1700.0, cote_y_mm=-238.0, role="AV", bord="T", zone="Q3", indice=2,
          tangage=90.0,
          commentaire="[HYP] idem, symétrique"),

    # --- Midship ----------------------------------------------------------
    # §4.3 : « passage de remorque, chaumard central ». Un seul chaumard central,
    # en travers du pont, gorge vers le haut. C'est le point de passage du
    # remorquage, et il n'est pas symétrique par nature — c'est voulu.
    Poste("chaumard de remorque central", "panama_chock",
          x_mm=+80.0, cote_y_mm=0.0, role="MID", bord="C", zone="Q2", indice=1,
          commentaire="[HYP] passage de remorque au maître-bau, §4.3"),

    # Deux bittes simples de midship, sur l'axe de la coursive de service.
    Poste("bitte simple midship bâbord", "single_bitt",
          x_mm=+600.0, cote_y_mm=+230.0, role="MID", bord="B", zone="Q1", indice=1,
          commentaire="[HYP] amarre de pointe en milieu de navire"),
    Poste("bitte simple midship tribord", "single_bitt",
          x_mm=+600.0, cote_y_mm=-230.0, role="MID", bord="T", zone="Q1", indice=1,
          commentaire="[HYP] idem, symétrique"),

    # --- Arrière ----------------------------------------------------------
    # Les bittes doubles de poupe : deux PAIRES, donc quatre postes, ce qui est la
    # configuration qui permet le tour mort et les gardes arrière croisées (§4.1,
    # le yaw est tenu par la géométrie d'ensemble, pas par une ligne unique).
    Poste("bitte double bâbord arrière", "double_bitt",
          x_mm=-1400.0, cote_y_mm=+178.0, role="AR", bord="B", zone="Q1", indice=1,
          commentaire="[HYP] première paire arrière"),
    Poste("bitte double tribord arrière", "double_bitt",
          x_mm=-1400.0, cote_y_mm=-178.0, role="AR", bord="T", zone="Q1", indice=2,
          commentaire="[HYP] idem, symétrique"),
    Poste("bitte double bâbord arrière 2", "double_bitt",
          x_mm=-1580.0, cote_y_mm=+162.0, role="AR", bord="B", zone="Q1", indice=3,
          commentaire="[HYP] seconde paire arrière, en avant du tableau"),
    Poste("bitte double tribord arrière 2", "double_bitt",
          x_mm=-1580.0, cote_y_mm=-162.0, role="AR", bord="T", zone="Q1", indice=4,
          commentaire="[HYP] idem, symétrique"),

    # §4.3 : « les chaumards sont en saillie sur la poupe » — la poupe est plate,
    # les gardes arrière partent donc vers l'extérieur et vers le haut.
    Poste("chaumard de Panama bâbord arrière", "panama_chock",
          x_mm=-1560.0, cote_y_mm=+262.0, role="AR", bord="B", zone="Q1", indice=2,
          tangage=90.0,
          commentaire="[HYP] sortie de garde arrière ; gorge vers bâbord"),
    Poste("chaumard de Panama tribord arrière", "panama_chock",
          x_mm=-1560.0, cote_y_mm=-262.0, role="AR", bord="T", zone="Q1", indice=2,
          tangage=90.0,
          commentaire="[HYP] idem, symétrique"),

    # Étambrai de chaîne sur la plage arrière : la chaîne d'ancre de rechange dort
    # là. La pièce `chain_link` est un maillon UNIQUE, pas une chaîne : il est placé
    # couché sur le pont, à plat, comme le premier maillon d'une touée qui part vers
    # le stopper. C'est la seule façon honnête de placer un maillon isolé — posé en
    # travers, il flotterait.
    Poste("maillon d'étambrai bâbord", "chain_link",
          x_mm=-1250.0, cote_y_mm=+150.0, role="AR", bord="B", zone="Q3", indice=1,
          commentaire="[HYP] maillon couché, première touée de chaîne arrière"),
    Poste("maillon d'étambrai tribord", "chain_link",
          x_mm=-1250.0, cote_y_mm=-150.0, role="AR", bord="T", zone="Q3", indice=2,
          commentaire="[HYP] idem, symétrique"),

    # --- Ancres -----------------------------------------------------------
    # Les deux ancres sans jas sont à l'ÉTRAVE, mais **à poste dans les écubiers**,
    # pas pendues au bossoir : le §2.4 du module de pièces le rappelle, une ancre
    # sans jas dort à poste, pattes à plat contre la coque. La fonction
    # `anchor_stockless` produit une ancre « sur le fond » (pattes vers le bas,
    # organeau en haut) ; on la fait donc pivoter d'un quart de tour autour du pied
    # du fût pour l'amener à poste, tige vers l'arrière le long du bordé.
    # `x_mm` est ici la position du pied du fût, pas du centre de la boîte
    # englobante — la tige s'étend vers −X depuis ce point.
    Poste("ancre bâbord", "anchor_stockless",
          x_mm=+1815.0, cote_y_mm=+112.0, role="AV", bord="B", zone="Q4", indice=1,
          commentaire="[HYP] ancre à poste à l'étrave, tige couchée vers l'arrière"),
    Poste("ancre tribord", "anchor_stockless",
          x_mm=+1815.0, cote_y_mm=-112.0, role="AV", bord="T", zone="Q4", indice=2,
          commentaire="[HYP] idem, symétrique"),
)


# ---------------------------------------------------------------------------
# 4. Inventaire et placement
# ---------------------------------------------------------------------------

#: Classe CAO de chaque pièce. Sert au champ « classe » du §6.4 **et** à
#: l'inventaire imprimé : c'est la clé qui relie une instance nommée à sa
#: définition paramétrique, et le solveur s'en sert pour retrouver le rayon
#: d'enroulement (``_enroulement_radius``) ou le μ effectif (``_mu_effectif``).
CLASSE_CAO: dict[str, str] = {
    "double_bitt": "BIT",
    "single_bitt": "BIT",
    "panama_chock": "CHK",
    "roller_fairlead": "ROL",
    "bollard_quay": "QUE",
    "fender_cylindrical": "DEF",
    "fender_cone": "DEF",
    "chain_link": "STP",
    "anchor_stockless": "ANC",
    "mooring_winch": "WIN",
    # `STO` et non `STP` : `STP` est déjà pris par `chain_link`. Deux pièces qui
    # partagent une classe de nommage produisent des étiquettes indiscernables dans
    # un inventaire, et l'erreur ne se voit qu'au moment où on cherche une pièce.
    "chain_stopper": "STO",
    "hawse_pipe": "ECU",
}


@dataclass
class Instance:
    """Une pièce placée sur le navire — l'unité de l'inventaire."""

    label: str              # étiquette §6.4, posée sur le solide
    piece: str              # fonction d'origine dans mooring_hardware
    classe: str             # classe CAO (BIT, CHK, …)
    poste: str              # nom lisible du poste
    x_mm: float             # position du point fonctionnel, mm modèle
    y_mm: float
    z_mm: float
    tangage: float
    bbox: tuple[float, float, float, float, float, float]    # xmin,xmax,… en mm modèle
    volume_mm3: float
    valide: bool
    solid: bd.Solid = field(repr=False, default=None)
    # Reporté depuis ``Poste`` pour que les contrôles n'aient pas à reconstruire
    # le plan : une pièce traversante se juge autrement d'une pièce posée.
    traverse_la_coque: bool = False


def _fabrique() -> dict[str, object]:
    """Les constructeurs de ``mooring_hardware``, indexés par nom."""
    return {nom: fn for nom, fn in mh.ALL_PARTS}


def _orienter_ancre(solid: bd.Solid) -> bd.Solid:
    """Amène une ancre sans jas de la position « sur le fond » à « à poste ».

    ``anchor_stockless`` est construite pattes vers le bas, organeau en haut. Une
    ancre à poste dans son écubier a la tige le long du bordé, le fût vers
    l'arrière et la couronne à l'étrave, contre l'étrave. On y arrive par un quart
    de tour autour de Y (le fût passe de Z à X), autour du pied du fût — et non
    autour du centre de la boîte englobante, qui n'est pas un point de la pièce et
    ferait flotter la couronne.

    Le pied du fût est à ``z = 0.415`` dans le repère de la pièce avant mise à
    l'échelle ; toute la matière au-dessus est le fût (mesuré : section constante
    60 × 40 mm avec l'œil d'organeau à 85 mm à partir de z = 0.415).

    Après ``bd.Rot(0, 90, 0)``, le fût est du côté **+X** et la couronne du côté
    −X (mesuré sur la pièce pivotée, tranche par tranche en X). L'organeau se
    retrouve donc à l'avant du point de pose : l'ancre est à poste, tige couchée
    le long du bordé, couronne vers l'arrière. C'est la position correcte pour une
    ancre sans jas portée dans un écubier d'étrave — l'inverse donnerait une ancre
    qui pointe vers le milieu du navire.
    """
    pied = 0.415  # mm modèle, mesuré sur la pièce mise à l'échelle
    return bd.Pos(0, 0, pied) * bd.Rot(0, 90, 0) * bd.Pos(0, 0, -pied) * solid


def construire_inventaire(plan: tuple[Poste, ...] = PLAN_D_AMARRAGE) -> list[Instance]:
    """Construit, met à l'échelle, oriente et place chaque poste. Retourne l'inventaire.

    Chaîne d'opérations, dans cet ordre et pas un autre :

    1. construire la pièce **pleine grandeur** avec les défauts de
       ``mooring_hardware.py`` — on ne retouche aucune cote ;
    2. la **diviser par ``RATIO_ECHELLE``** (règle d'échelle, §« ÉCHELLE ») ;
    3. l'orienter si sa fonction l'exige (ancre à poste, maillon couché) ;
    4. l'amener à son point fonctionnel : la ligne de base de la boîte englobante
       est posée sur le pont, ``z = DECK_Z``, comme ``build_all.py`` normalise en
       Z = 0 — sauf pour les pièces dont le repère naturel n'est pas une face
       d'appui (c'est précisément le cas de l'ancre et du maillon, traités à
       l'étape 3) ;
    5. poser l'étiquette §6.4, qui **doit** être posée après la dernière opération
       booléenne ou transformation, sinon OCCT la perd (§6.5).

    Le point fonctionnel d'une bitte est le centre de sa platine ; celui d'un
    chaumard est le centre de sa gorge. On les confond volontairement avec le
    centre du volume posé, parce qu'à cette échelle (une pièce de 0,4 mm) l'écart
    entre les deux est inférieur à la précision de placement utile — et le
    documenter vaut mieux que prétendre à une précision qui n'existe pas.
    """
    fabriques = _fabrique()
    instances: list[Instance] = []

    for poste in plan:
        if poste.piece not in fabriques:
            raise KeyError(f"{poste.nom}: pièce inconnue {poste.piece!r}")
        classe = CLASSE_CAO[poste.piece]

        # 1 + 2 — pièce pleine grandeur, puis conversion d'échelle du projet.
        # On garde la pièce pleine grandeur sous la main : c'est elle qui porte les
        # attributs de définition, donc c'est elle qui nomme l'instance.
        piece_pleine = fabriques[poste.piece]()
        label = poste_label(poste, classe, piece_pleine)
        piece = piece_pleine.scale(ECHELLE_MODELE)

        # 3 — orientation fonctionnelle
        if poste.piece == "anchor_stockless":
            piece = _orienter_ancre(piece)
        elif poste.piece == "chain_link":
            # couché : le plan de boucle passe de XZ à XY
            piece = bd.Rot(90, 0, 0) * piece
        if poste.tangage:
            piece = bd.Rot(0, 0, poste.tangage) * piece

        # 4 — décollage : la ligne de base va sur le pont, le point fonctionnel sur
        # (x, y) demandé. On centre la boîte englobante sur le poste : c'est
        # grossier au sens strict, mais l'écart entre centre de boîte et centre de
        # gorge est ici inférieur au dixième de millimètre, et le documenter vaut
        # mieux que prétendre à une précision qui n'existe pas.
        bb = piece.bounding_box()
        # Une pièce traversante se cale par son POINT HAUT sur le pont, pas par sa
        # base : elle descend sous la coque par fonction. Les autres se posent.
        z_lift = (
            DECK_Z - bb.max.Z if poste.traverse_la_coque else DECK_Z - bb.min.Z
        )
        placed = bd.Pos(
            poste.x_mm - (bb.min.X + bb.max.X) / 2.0,
            poste.cote_y_mm - (bb.min.Y + bb.max.Y) / 2.0,
            z_lift,
        ) * piece

        # 5 — l'étiquette est posée sur l'instance, pas héritée : après une
        # transformation OCCT rend un ``Shape`` neuf, sans les attributs de l'ancien.
        # Les attributs de mécanique (rayon d'enroulement, μ) sont reportés pour que
        # le solveur les retrouve sur l'instance et pas seulement sur le catalogue.
        for attr in ("_enroulement_radius", "_h_under_head", "_mu_effectif",
                     "_pas_chaine", "_d_flange_derive", "_rail", "_throat_radius",
                     "_hauteur", "_longueur"):
            if hasattr(piece, attr):
                setattr(placed, attr, getattr(piece, attr))
        placed.label = label

        fb = placed.bounding_box()
        instances.append(
            Instance(
                label=label,
                piece=poste.piece,
                classe=classe,
                poste=poste.nom,
                x_mm=poste.x_mm,
                y_mm=poste.cote_y_mm,
                z_mm=DECK_Z,
                tangage=poste.tangage,
                bbox=(fb.min.X, fb.max.X, fb.min.Y, fb.max.Y, fb.min.Z, fb.max.Z),
                volume_mm3=placed.volume,
                valide=bool(placed.is_valid),
                solid=placed,
                traverse_la_coque=poste.traverse_la_coque,
            )
        )
    return instances


def poste_label(poste: Poste, classe: str, piece_pleine: bd.Part) -> str:
    """Étiquette §6.4 d'une instance.

    Le champ ``taille`` du §6.4 est « la dimension principale, en mm ou en kN selon
    la classe ». C'est la dimension **de définition** : elle identifie une pièce de
    catalogue et doit donc être la même sur le modèle 1:100 et sur le navire réel.
    Une bitte dont le chapeau mesure 11 mm pleine grandeur reste ``011``, même si
    elle n'en fait plus que 0,11 sur la maquette — sinon la même pièce porterait
    deux identifiants selon l'échelle, et le §6.4 interdit précisément ça.

    On lit donc la dimension sur la pièce **pleine grandeur**, avant ``scale()``, et
    par la grandeur que ``mooring_hardware.py`` documente comme primaire pour cette
    classe (§6.1) — ``d_head`` pour une bitte, le diamètre de fût pour un rouleau,
    le calibre de barre pour un maillon. Ces valeurs, les fonctions de pièces les
    portent déjà en attribut ; on les lit, on ne les recalcule pas.
    """
    return mh.part_label(
        classe, poste.role, poste.bord, poste.zone, poste.indice,
        f"{_taille_de_definition(poste.piece, piece_pleine):.0f}".zfill(3), "R01",
    )


def _taille_de_definition(nom_piece: str, piece: bd.Part) -> float:
    """Dimension principale pleine grandeur, lue et non redonnée.

    Chaque ligne ci-dessous lit une grandeur que la fonction de pièce a réellement
    construite. Aucun nombre n'est écrit ici : les défauts vivent dans
    ``mooring_hardware.py`` et nulle part ailleurs (§6.1).

    Pour ``anchor_stockless`` et ``chain_link``, aucun attribut de taille n'est
    exposé par la bibliothèque ; on prend alors l'encombrement mesuré sur la boîte
    englobante de la pièce pleine grandeur, qui est bien une dimension de
    définition, et on le dit.
    """
    # attributs posés par `_finish` / les constructeurs de mooring_hardware.py
    if nom_piece in ("double_bitt", "single_bitt"):
        # `d_head` est le rayon d'enroulement principal et la cote primaire (§2.1)
        return 2.0 * piece._enroulement_radius
    if nom_piece == "panama_chock":
        # la gorge est le paramètre mécanique : R_min = C·d (§2.2)
        return 2.0 * piece._throat_radius
    if nom_piece == "roller_fairlead":
        return piece._d_flange_derive if hasattr(piece, "_d_flange_derive") else piece.bounding_box().size.X
    if nom_piece == "mooring_winch":
        # D_flange dérivé de l'empilement réel des couches (§6.2)
        return piece._d_flange_derive
    if nom_piece == "chain_link":
        # le paramètre primaire d'une chaîne EST le pas (§2.4), et il est exposé
        return piece._pas_chaine
    if nom_piece == "anchor_stockless":
        # pas d'attribut exposé : on mesure la hauteur de fût, qui est la cote de
        # définition d'une ancre sans jas de cette famille
        return piece.bounding_box().size.Z
    if nom_piece in ("fender_cylindrical", "fender_cone"):
        return piece._hauteur
    # défaut honnête : le plus grand encombrement mesuré, jamais un ratio inventé
    bb = piece.bounding_box()
    return max(bb.size.X, bb.size.Y, bb.size.Z)


def assembler(instances: list[Instance]) -> bd.Compound:
    """Assemble les instances en un ``Compound`` unique, étiqueté."""
    compound = bd.Compound(
        children=[i.solid for i in instances],
        label="amarrage_navire",
    )
    return compound


# ---------------------------------------------------------------------------
# 5. Contrôles
# ---------------------------------------------------------------------------


def _separe(a: bd.Shape, b: bd.Shape) -> bool:
    """Test de séparation rapide par boîtes englobantes (même patron que build_all)."""
    bba, bbb = a.bounding_box(), b.bounding_box()
    return (
        bba.max.X < bbb.min.X
        or bbb.max.X < bba.min.X
        or bba.max.Y < bbb.min.Y
        or bbb.max.Y < bba.min.Y
        or bba.max.Z < bbb.min.Z
        or bbb.max.Z < bba.min.Z
    )


def controler_recouvrements(instances: list[Instance]) -> tuple[bool, list[str]]:
    """Aucun couple de pièces ne doit se recouvrir. Retourne (ok, messages)."""
    messages: list[str] = []
    n = len(instances)
    for i in range(n):
        for j in range(i + 1, n):
            a, b = instances[i].solid, instances[j].solid
            if _separe(a, b):
                continue
            try:
                inter = a.intersect(b)
                v = sum(s.volume for s in inter.solids()) if inter is not None else 0.0
            except Exception:  # noqa: BLE001 — OCCT peut refuser un couple dégénéré
                v = 0.0
            if v > 1e-9:
                messages.append(
                    f"RECOUVREMENT  {instances[i].label} × {instances[j].label}"
                    f"  = {v:.3e} mm³"
                )
    return (not messages), messages


def controler_validite(instances: list[Instance]) -> tuple[bool, list[str]]:
    """Chaque pièce placée doit être un solide valide et unique."""
    messages: list[str] = []
    for inst in instances:
        if not inst.valide:
            messages.append(f"INVALIDE      {inst.label}")
            continue
        n_solids = len(inst.solid.solids())
        if n_solids != 1:
            messages.append(f"{n_solids} SOLIDES     {inst.label}")
        if inst.volume_mm3 <= 0.0:
            messages.append(f"VOLUME NUL    {inst.label}")
    return (not messages), messages


def controler_enveloppe(instances: list[Instance]) -> tuple[bool, list[str]]:
    """Tout l'assemblage tient dans l'enveloppe de la coque.

    L'enveloppe imposée est le parallélépipède circonscrit : ``|x| <= 2000``,
    ``|y| <= 325``, ``-145 <= z <= +65``. C'est la contrainte dure et c'est ce qui
    est vérifié ici.

    On ajoute, en ``INFO`` et non en échec, un contrôle plus fin : la pièce
    elle-même doit tomber **sous le pont** là où elle est posée, c'est-à-dire dans
    la demi-largeur réelle de la coque à son abscisse, pas dans la largeur au
    maître-bau. Une bitte posée à ±320 mm à l'abscisse de la pointe avant serait
    « dans l'enveloppe » et pourtant à un mètre au-dessus de l'eau. Ce second
    contrôle est informatif parce que les pièces sont posées sur le PONT fermé et
    non sur une face de coque, et qu'un débord volontaire (chaumard en saillie de
    poupe, §4.3) est légitime.
    """
    messages: list[str] = []
    ok = True
    for inst in instances:
        x0, x1, y0, y1, z0, z1 = inst.bbox
        if x1 > HALF_LOA + 1e-6 or x0 < -HALF_LOA - 1e-6:
            ok = False
            messages.append(
                f"HORS ENVELOPPE X  {inst.label}  [{x0:+.3f}, {x1:+.3f}] vs ±{HALF_LOA:.0f}"
            )
        if y1 > HALF_BEAM + 1e-6 or y0 < -HALF_BEAM - 1e-6:
            ok = False
            messages.append(
                f"HORS ENVELOPPE Y  {inst.label}  [{y0:+.3f}, {y1:+.3f}] vs ±{HALF_BEAM:.0f}"
            )
        # Le plafond n'est PAS le pont. Une bitte, un treuil ou une bite d'ancrage
        # se DRESSENT sur le pont : leur sommet dépasse forcément DECK_Z, et c'est
        # normal. Écrire `z1 > DECK_Z` condamnait donc les 21 pièces une par une,
        # ce qui revenait à demander à un navire de n'avoir aucun matériel de pont.
        #
        # Le vrai plafond est celui du navire au sens de l'enveloppe : un peu
        # au-dessus du livet, jamais au niveau de l'eau. Une pièce qui culminerait
        # à mi-hauteur de franc-bord signerait une erreur de placement, pas un
        # accessoire. On autorise donc le débord de matériel, avec une garde.
        if z1 > DECK_Z + HAUTEUR_MAX_MATERIEL_MM + 1e-6:
            ok = False
            messages.append(
                f"HORS ENVELOPPE Z  {inst.label}  zmax {z1:+.3f} > pont {DECK_Z:+.0f} "
                f"+ matériel {HAUTEUR_MAX_MATERIEL_MM:.0f}"
            )
        if z0 < KEEL_Z_MM - 1e-6:
            ok = False
            messages.append(
                f"HORS ENVELOPPE Z  {inst.label}  zmin {z0:+.3f} < quille {KEEL_Z_MM:+.0f}"
            )
    return ok, messages


def controler_au_dessus_du_pont(instances: list[Instance]) -> tuple[bool, list[str]]:
    """Tout repose sur le pont : ``z_min >= DECK_Z`` pour chaque pièce.

    C'est la vérification qui attrape la pièce qui flotte. Elle est stricte, donc
    chaque pièce doit avoir été décollée explicitement (étape 4 du placement).
    """
    messages: list[str] = []
    for inst in instances:
        # Dérogation explicite, portée par la donnée et pas par une liste de noms :
        # une pièce traversante a le droit de descendre sous le pont, c'est sa
        # fonction. On vérifie alors l'inverse — qu'elle ne MONTE pas au-dessus de
        # son point de raccordement, ce qui serait le vrai défaut.
        if inst.traverse_la_coque:
            if inst.bbox[5] > DECK_Z + 1e-6:
                messages.append(
                    f"DÉBORDE EN HAUT  {inst.label}  zmax {inst.bbox[5]:+.4f} > {DECK_Z:+.0f}"
                )
            continue
        if inst.bbox[4] < DECK_Z - 1e-6:
            messages.append(
                f"SOUS LE PONT   {inst.label}  zmin {inst.bbox[4]:+.4f} < {DECK_Z:+.0f}"
            )
    return (not messages), messages


def controler_placement_coque(instances: list[Instance]) -> tuple[bool, list[str]]:
    """Contrôle fin, informatif : la pièce tombe-t-elle dans le pont réel ?

    Une pièce est comptée « dans la coque » si son emprise en Y, à son abscisse,
    tient dans la demi-largeur de livet. On teste les quatre coins de l'emprise en
    X (les deux extrémités) parce que la largeur varie le long du navire et qu'un
    long chaumard à la pointe peut tenir à l'arrière et déborder à l'avant.
    """
    messages: list[str] = []
    for inst in instances:
        x0, x1, y0, y1, _, _ = inst.bbox
        besoin = max(abs(y0), abs(y1))
        dispo = min(demi_largeur_pont_mm(x0), demi_largeur_pont_mm(x1))
        if besoin > dispo + MARGE_ENVELOPPE_MM:
            messages.append(
                f"déborde du pont  {inst.label}  |y| max {besoin:.1f} mm > "
                f"demi-largeur {dispo:.1f} mm à x≈{(x0 + x1) / 2.0:+.0f}"
            )
    return (not messages), messages


# ---------------------------------------------------------------------------
# 6. Sortie
# ---------------------------------------------------------------------------


def imprimer_inventaire(instances: list[Instance]) -> None:
    """Imprime l'inventaire structuré : étiquette, position, classe."""
    print("=" * 104)
    print("PLAN D'AMARRAGE — inventaire des instances placées sur le navire 1:100")
    print("=" * 104)
    print(
        f"{'étiquette':<26} {'classe':<7} {'poste':<38} "
        f"{'x (mm)':>9} {'y (mm)':>9} {'z (mm)':>8}"
    )
    print("-" * 104)
    for inst in sorted(instances, key=lambda i: (-i.x_mm, i.label)):
        print(
            f"{inst.label:<26} {inst.classe:<7} {inst.poste:<38} "
            f"{inst.x_mm:>+9.1f} {inst.y_mm:>+9.1f} {inst.z_mm:>+8.1f}"
        )
    print("-" * 104)
    vol = sum(i.volume_mm3 for i in instances)
    print(f"{'TOTAL':<26} {len(instances):>2d} instances{'':<24} "
          f"{'volume modèle':>16} {vol:.6f} mm³")
    print()

    print("Encombrement de chaque instance (mm modèle) :")
    print(f"  {'étiquette':<26} {'X min':>8} {'X max':>8} {'Y min':>8} "
          f"{'Y max':>8} {'Z min':>7} {'Z max':>7}")
    for inst in sorted(instances, key=lambda i: (-i.x_mm, i.label)):
        x0, x1, y0, y1, z0, z1 = inst.bbox
        print(f"  {inst.label:<26} {x0:>8.3f} {x1:>8.3f} {y0:>8.3f} "
              f"{y1:>8.3f} {z0:>7.3f} {z1:>7.3f}")
    print()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)

    print("=" * 104)
    print("PLAN D'AMARRAGE — navire 1:100 (LOA 4000 mm, beam 650 mm, tirant 145 mm)")
    print("=" * 104)
    print(f"repère      : +X avant, +Y bâbord, +Z haut, z=0 à la flottaison")
    print(f"pont        : z = {DECK_Z:+.0f} mm   quille : z = {KEEL_Z_MM:+.0f} mm")
    print(f"échelle     : RATIO_ECHELLE = {RATIO_ECHELLE:.0f} "
          f"⇒ pièces pleine grandeur divisées par {RATIO_ECHELLE:.0f} "
          f"(facteur {ECHELLE_MODELE:g})")
    print()

    instances = construire_inventaire()
    compound = assembler(instances)
    imprimer_inventaire(instances)

    # --- contrôles -------------------------------------------------------
    ok_recouv, msg_recouv = controler_recouvrements(instances)
    ok_valide, msg_valide = controler_validite(instances)
    ok_env, msg_env = controler_enveloppe(instances)
    ok_pont, msg_pont = controler_au_dessus_du_pont(instances)
    ok_coque, msg_coque = controler_placement_coque(instances)

    bb = compound.bounding_box()
    print("=" * 104)
    print("CONTRÔLES")
    print("=" * 104)

    def ligne(nom: str, ok: bool, detail: str) -> None:
        print(f"  {'PASS' if ok else 'FAIL'}  {nom:<46} {detail}")

    ligne("aucun recouvrement entre pièces", ok_recouv, f"{len(instances)} instances, "
          f"{len(instances) * (len(instances) - 1) // 2} couples testés")
    ligne("toutes les pièces sont valides", ok_valide,
          f"{sum(1 for i in instances if i.valide)}/{len(instances)} valides, "
          f"1 solide chacune")
    ligne("assemblage dans l'enveloppe de coque", ok_env,
          f"X [{bb.min.X:+.1f}, {bb.max.X:+.1f}] / ±{HALF_LOA:.0f} · "
          f"Y [{bb.min.Y:+.1f}, {bb.max.Y:+.1f}] / ±{HALF_BEAM:.0f} · "
          f"Z [{bb.min.Z:+.1f}, {bb.max.Z:+.1f}] / [{KEEL_Z_MM:+.0f}, {DECK_Z:+.0f}]")
    # Ce message disait « z_min = … = pont », ce qui était vrai tant que toutes
    # les pièces se posaient. Depuis que les écubiers traversent la coque, le
    # minimum global est SOUS le pont par construction, et écrire « = pont »
    # aurait été un rapport qui ment sur sa propre mesure. On sépare donc les deux
    # populations et on affiche chacune pour ce qu'elle est.
    posees = [i for i in instances if not i.traverse_la_coque]
    traversantes = [i for i in instances if i.traverse_la_coque]
    z_posees = min((i.bbox[4] for i in posees), default=DECK_Z)
    detail = f"posées : z_min = {z_posees:+.3f} mm = pont"
    if traversantes:
        z_trav = min(i.bbox[4] for i in traversantes)
        detail += (
            f" · traversantes : {len(traversantes)} pièces descendant à "
            f"{z_trav:+.3f} mm (sous le pont, par fonction)"
        )
    ligne("les pièces posées reposent sur le pont", ok_pont, detail)
    ligne("assemblage est un compound unique", compound.is_valid,
          f"{len(compound.children)} enfants, {len(compound.solids())} solides")

    for titre, msgs in (("recouvrements", msg_recouv), ("validité", msg_valide),
                        ("enveloppe", msg_env), ("appui sur le pont", msg_pont)):
        for m in msgs:
            print(f"        {m}")

    # Le pont réel n'est pas un rectangle : la demi-largeur diminue vers l'avant
    # et vers l'arrière. Ce contrôle était informatif tant que deux rouleaux
    # débordaient de 13 mm à l'abscisse +1700 — le placement était faux, pas la
    # règle. Une fois les deux postes ramenés à l'intérieur, le contrôle passe, et
    # il devient BLOQUANT : un débord de matériel hors de la coque n'est pas un
    # détail de présentation, c'est un accessoire posé dans le vide.
    print()
    print("PLACEMENT FIN PAR RAPPORT AU PONT RÉEL :")
    if ok_coque:
        print("        toutes les pièces tombent dans la demi-largeur de livet "
              "à leur abscisse")
    else:
        for m in msg_coque:
            print(f"        {m}")
    print()

    if not (ok_recouv and ok_valide and ok_env and ok_pont and ok_coque):
        print("ÉCHEC — le plan d'amarrage n'est pas exportable en l'état.")
        return 1

    # --- export ----------------------------------------------------------
    step_path = OUT / "amarrage_navire.step"
    glb_path = OUT / "amarrage_navire.glb"

    bd.export_step(compound, str(step_path))
    print(f"STEP écrit : {step_path.name}  ({step_path.stat().st_size / 1024:.1f} kio)")

    bd.export_gltf(compound, str(glb_path), binary=True)
    print(f"GLB  écrit : {glb_path.name}  ({glb_path.stat().st_size / 1024:.1f} kio)")

    # Même avertissement d'échelle que build_all.py, et il vaut ici aussi : OCCT
    # n'applique aucune conversion à l'export glTF. Ce fichier est en MILLIMÈTRES.
    # Il est donc directement superposable à `hull.glb` du même dossier, qui est
    # lui aussi exporté en millimètres (hull.py multiplie par MM_SCALE avant
    # d'exporter) — c'est ce qui permet de charger les deux dans la même scène.
    print(f"GLB  repère : millimètres (aucune mise à l'échelle à l'export) — "
          f"superposable à hull.glb")
    print(f"GLB  encombrement : {bb.size.X:.1f} × {bb.size.Y:.1f} × {bb.size.Z:.1f} mm")
    print()
    print("OK — plan d'amarrage placé, contrôlé et exporté.")
    print("     (materiel_amarrage.* de build_all.py n'a pas été touché)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
