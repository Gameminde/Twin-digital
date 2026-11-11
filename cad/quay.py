"""Le quai d'essai — structure portuaire paramétrique pour la scène 3D.

POURQUOI CE FICHIER EXISTE
--------------------------
La scène 3D du laboratoire ne contenait jusqu'ici que deux objets : la coque du
navire (`hull.glb`) et le matériel d'amarrage (`amarrage_navire.glb`). Le navire
flottait donc dans le vide. Un opérateur qui regarde un essai d'amarrage a besoin
de voir **contre quoi** le navire est amarré : sans quai, une aussière tendue ne
raconte rien.

CE QUE CE MODULE MODÉLISE, ET CE QU'IL NE MODÉLISE PAS
------------------------------------------------------
Modélisé :
  * le masque du quai (front vertical contre lequel le navire s'appuie) ;
  * le terre-plein, dont la hauteur au-dessus de l'eau est une donnée d'essai ;
  * le couronnement (arête supérieure, chanfreinée — le heurt d'une aussière s'y
    marque) ;
  * les défenses d'accostage, en deux familles : cylindriques et coniques, posées
    verticalement contre le masque ;
  * la ligne d'eau (un plan fin, pour que le quai ne lise pas comme un mur sans
    référence).

Non modélisé, volontairement :
  * le bollard de quai : il existe déjà dans `mooring_hardware.py`
    (`bollard_quay`), et le dupliquer ici créerait deux définitions concurrentes
    du même objet — la faute à éviter dans un catalogue. `quay.scene()` prend les
    bollards en paramètre au lieu de les reconstruire.
  * le fond, les ducs-d'albe, les échelles, le rail : hors sujet pour un essai
    d'amarrage molaire, et chaque objet non modélisé est un objet de moins à
    justifier.

ÉCHELLE — LA RÈGLE QUI GOUVERNE TOUT LE FICHIER
-----------------------------------------------
La maquette est au **1:100** (navire LOA 4,00 m pour 400 m réels). Le quai est un
**vrai quai de port miniature**, pas une maquette de quai : il est donc construit
directement aux dimensions modèle, et non divisées deux fois. C'est le piège qui a
déjà produit un stoppeur de 19 m dans ce projet : une cote réelle convertie en
catalogue puis reconvertie en modèle. Ici chaque cote déclare son échelle.

Les valeurs par défaut sont marquées ``ILLUSTRATIF`` là où aucune source n'a été
consultée : elles servent à faire tourner la scène, jamais à dimensionner un
ouvrage. C'est la règle du laboratoire — un chiffre non sourcé porte sa réserve.
"""

from __future__ import annotations

import math

import build123d as bd
from build123d import (
    Align,
    Box,
    Cylinder,
    Plane,
    Pos,
    Rot,
    chamfer,
    fillet,
)

# ---------------------------------------------------------------------------
# ÉCHELLE
# ---------------------------------------------------------------------------

#: Un mètre de maquette représente cent mètres réels.
ECHELLE_MODELE = 100

#: Longueur hors-tout du navire, en mm au modèle (4,00 m). Doit rester aligné sur
#: `hull.LOA_M` ; `check_provenance.py` le vérifie par lecture croisée plutôt que
#: par recopie, pour qu'une divergence échoue au lieu de passer inaperçue.
LOA_MODELE_MM = 4000.0


def reel_vers_modele_mm(cote_reelle_mm: float) -> float:
    """Convertit une cote réelle en cote modèle 1:100.

    Existe pour rendre impossible l'erreur de double division : on appelle cette
    fonction une fois, explicitement, au lieu d'écrire ``/ 100`` au milieu d'une
    expression où personne ne sait plus quelle échelle est déjà appliquée.
    """
    if not math.isfinite(cote_reelle_mm) or cote_reelle_mm < 0.0:
        raise ValueError(f"cote réelle invalide : {cote_reelle_mm!r}")
    return cote_reelle_mm / ECHELLE_MODELE


# ---------------------------------------------------------------------------
# COTES DU QUAI
# ---------------------------------------------------------------------------
#
# Toutes en millimètres au MODÈLE. La colonne « réel » donne l'équivalent à
# l'échelle 1:1 pour qu'un ingénieur puisse juger si l'ordre de grandeur tient.

#: Longueur du quai le long du navire. ILLUSTRATIF — un poste à quai réel pour un
#: porte-conteneurs de 400 m fait 400 m à 450 m ; on prend ici de quoi déborder du
#: navire des deux côtés, puisque c'est ce que fait un poste réel.
QUAI_LONGUEUR_MM = reel_vers_modele_mm(420_000.0)  # 4200 mm modèle = 420 m réels

#: Hauteur du terre-plein au-dessus du niveau d'eau (= tirant d'air du masque).
#: ILLUSTRATIF. Un quai à conteneurs porte-conteneurs se situe typiquement entre
#: 15 m et 20 m au-dessus du zéro hydrographique. On retient 18 m.
QUAI_HAUTEUR_MM = reel_vers_modele_mm(18_000.0)  # 180 mm modèle = 18 m réels

#: Épaisseur du masque — de combien le quai s'enfonce vers la terre. Ne sert qu'à
#: donner un volume lisible ; aucune cote normative.
QUAI_EPAISSEUR_MM = reel_vers_modele_mm(20_000.0)  # 200 mm modèle = 20 m réels

#: Profondeur d'immersion du masque sous le zéro. Un quai descend jusqu'au fond ;
#: on arrête ici à une profondeur d'essai, pour que le bas du quai reste visible
#: dans la scène au lieu de disparaître sous le plan d'eau.
QUAI_IMMERSION_MM = reel_vers_modele_mm(12_000.0)  # 120 mm modèle = 12 m réels

#: Chanfrein du couronnement (arête supérieure côté eau). ILLUSTRATIF : un
#: couronnement réel est chanfreiné ou équipé d'une cornière de protection, parce
#: qu'une arête vive s'ébrèche au premier heurt d'aussière.
QUAI_CHANFREIN_MM = reel_vers_modele_mm(300.0)  # 3 mm modèle = 300 mm réels

#: Retrait du masque par rapport à la verticale du navire. Le navire ne touche pas
#: le quai de toute sa longueur : ses flancs sont verticaux au maître-couple et
#: s'évasent aux extrémités, d'où un jeu en bout. Vaut zéro ici — le placement
#: exact du quai par rapport à la coque appartient à la scène, pas à la pièce.
QUAI_RETRAIT_MM = 0.0

# ---------------------------------------------------------------------------
# DÉFENSES D'ACCOSTAGE
# ---------------------------------------------------------------------------

#: Défenses cylindriques verticales (type boudin). ILLUSTRATIF : un boudin de
#: défense de quai à conteneurs mesure couramment 1,0 m à 1,5 m de diamètre pour
#: 2 m à 4 m de long. On retient 1,2 m × 3,0 m.
DEFENSE_DIAMETRE_MM = reel_vers_modele_mm(1_200.0)  # 12 mm modèle
DEFENSE_HAUTEUR_MM = reel_vers_modele_mm(3_000.0)  # 30 mm modèle

#: Entraxe des défenses. ILLUSTRATIF — la pratique courante sur un poste à
#: conteneurs est de 15 m à 25 m, resserrée aux extrémités. Aucune règle de
#: classe ne fixe cet entraxe : c'est une décision d'exploitation.
DEFENSE_ENTRAXE_MM = reel_vers_modele_mm(20_000.0)  # 200 mm modèle

#: Nombre de défenses placées. Calculé pour couvrir le navire, pas pour remplir le
#: quai : c'est le navire qui décide combien de défenses il rencontre.
NOMBRE_DEFENSES = max(3, int(LOA_MODELE_MM / DEFENSE_ENTRAXE_MM) + 1)

#: Famille de défense. Deux formes coexistent sur un poste réel ; on expose le
#: choix plutôt que d'en figer une.
FORMES_DEFENSE = ("cylindrique", "conique")


# ---------------------------------------------------------------------------
# CONTRÔLES DE PROVENANCE
# ---------------------------------------------------------------------------

#: Cotes dont la valeur n'a été vérifiée contre aucune source. Le laboratoire
#: interdit de présenter une de ces valeurs comme dimensionnante.
COTES_ILLUSTRATIVES = {
    "QUAI_LONGUEUR_MM": "longueur de poste, pratique portuaire",
    "QUAI_HAUTEUR_MM": "tirant d'air, pratique portuaire",
    "QUAI_EPAISSEUR_MM": "épaisseur de masque, aucun référentiel",
    "QUAI_IMMERSION_MM": "profondeur d'arrêt, choix de scène",
    "QUAI_CHANFREIN_MM": "protection de couronnement, pratique",
    "DEFENSE_DIAMETRE_MM": "boudin 1,2 m, pratique",
    "DEFENSE_HAUTEUR_MM": "boudin 3,0 m, pratique",
    "DEFENSE_ENTRAXE_MM": "entraxe 20 m, pratique",
}

#: Statut global de la pièce, exporté pour que le vérificateur puisse le lire.
STATUT = "[B] pratique établie — aucune règle de classe consultée pour le quai"


def _verifier_cotes() -> None:
    """Refuse une cote nulle ou négative au lieu de produire une forme dégénérée.

    Une boîte d'épaisseur nulle est acceptée par le modeleur et invisible dans la
    scène : le quai existerait dans le fichier et pas à l'écran. C'est le genre de
    défaut qu'on ne retrouve que par hasard, donc on l'interdit à la source.
    """
    for nom in ("QUAI_LONGUEUR_MM", "QUAI_HAUTEUR_MM", "QUAI_EPAISSEUR_MM",
                "QUAI_IMMERSION_MM", "DEFENSE_DIAMETRE_MM", "DEFENSE_HAUTEUR_MM"):
        valeur = globals()[nom]
        if not math.isfinite(valeur) or valeur <= 0.0:
            raise ValueError(f"{nom} doit être strictement positive, vaut {valeur!r}")


# ---------------------------------------------------------------------------
# GÉOMÉTRIE
# ---------------------------------------------------------------------------


def quay_face(
    longueur_mm: float = QUAI_LONGUEUR_MM,
    hauteur_mm: float = QUAI_HAUTEUR_MM,
    epaisseur_mm: float = QUAI_EPAISSEUR_MM,
    immersion_mm: float = QUAI_IMMERSION_MM,
    chanfrein_mm: float = QUAI_CHANFREIN_MM,
    *,
    label: str = "QUA_BAB_C_Q0_01_420_R01",
) -> bd.Solid:
    """Le masque de quai : un bloc dont le couronnement côté eau est chanfreiné.

    Repère de la pièce
    ------------------
    ``X`` le long du quai, ``Y`` vers la terre, **``Z = 0`` au niveau d'eau**.
    Le bloc s'étend de ``Z = -immersion`` (sous l'eau) à ``Z = +hauteur``
    (couronnement), et de ``Y = 0`` (le masque, côté navire) à ``Y = +epaisseur``.

    ``Z = 0`` au niveau d'eau et non à la face d'appui : un quai n'a pas de face
    d'appui unique, il a une ligne d'eau. C'est cette ligne qui doit coïncider
    avec celle de la coque, sans quoi le navire flotte à mi-quai. La règle « la
    face d'appui est en Z = 0 » de `mooring_hardware` ne s'applique donc pas ici,
    et le documenter vaut mieux que de la transgresser en silence.

    Le chanfrein
    ------------
    Seul le bord supérieur **côté eau** est chanfreiné. Chanfreiner les quatre
    bords serait plus simple et faux : côté terre, un couronnement est vif parce
    qu'il reçoit un rail ou une dalle.
    """
    _verifier_cotes()
    if longueur_mm <= 0 or hauteur_mm <= 0 or epaisseur_mm <= 0 or immersion_mm <= 0:
        raise ValueError("les dimensions du quai doivent être strictement positives")
    if chanfrein_mm < 0 or chanfrein_mm >= min(hauteur_mm, epaisseur_mm):
        raise ValueError(
            f"chanfrein {chanfrein_mm} mm incompatible avec un masque de "
            f"{hauteur_mm} x {epaisseur_mm} mm"
        )

    hauteur_totale = hauteur_mm + immersion_mm
    bloc = Box(longueur_mm, epaisseur_mm, hauteur_totale)
    # Box est centrée sur l'origine : on la place pour que le masque (Y = 0) et
    # le niveau d'eau (Z = 0) tombent juste.
    bloc = Pos(0.0, epaisseur_mm / 2.0, (hauteur_mm - immersion_mm) / 2.0) * bloc

    if chanfrein_mm > 0.0:
        # On ne sélectionne QUE l'arête supérieure côté eau. Le filtre porte sur
        # les trois coordonnées : une arête n'est acceptée que si elle est au
        # couronnement, au masque, et parallèle à X. Filtrer sur deux critères
        # ramassait aussi les arêtes du fond, et le chanfrein sortait sous l'eau.
        aretes = [
            e for e in bloc.edges()
            if abs(e.center().Z - hauteur_mm) < 1e-6
            and abs(e.center().Y) < 1e-6
            and abs(e.tangent_at(0.5).X) > 0.99
        ]
        if len(aretes) != 1:
            raise RuntimeError(
                f"attendu exactement une arête de couronnement côté eau, "
                f"trouvé {len(aretes)} — le chanfrein serait appliqué au hasard"
            )
        bloc = chamfer(aretes, chanfrein_mm)

    bloc.label = label
    return bloc


def quay_fender_cylindrical(
    diametre_mm: float = DEFENSE_DIAMETRE_MM,
    hauteur_mm: float = DEFENSE_HAUTEUR_MM,
    *,
    label: str = "QUA_DEF_B_Q0_01_012_R01",
) -> bd.Solid:
    """Défense d'accostage cylindrique (boudin), debout contre le masque.

    Repère : axe de révolution selon **Z**, origine à la base de la défense.
    Contrairement à ``fender_cylindrical`` de `mooring_hardware` — qui est
    **couchée** sur le flanc du navire, axe selon X — celle-ci est **debout**
    contre le quai. Les deux existent et ne doivent pas être confondues : l'une
    protège le navire, l'autre protège l'ouvrage.
    """
    if diametre_mm <= 0 or hauteur_mm <= 0:
        raise ValueError("diamètre et hauteur de défense doivent être positifs")
    corps = Cylinder(diametre_mm / 2.0, hauteur_mm,
                     align=(Align.CENTER, Align.CENTER, Align.MIN))
    # Chanfrein de pied, comme un boudin moulé : sans lui la défense a une arête
    # vive au contact du quai, ce qui n'existe sur aucune pièce réelle.
    aretes = [e for e in corps.edges() if abs(e.center().Z) < 1e-6]
    if aretes:
        corps = chamfer(aretes, min(diametre_mm * 0.06, hauteur_mm * 0.1))
    corps.label = label
    return corps


def quay_fender_conical(
    diametre_mm: float = DEFENSE_DIAMETRE_MM,
    hauteur_mm: float = DEFENSE_HAUTEUR_MM,
    *,
    label: str = "QUA_DEF_B_Q0_02_012_R01",
) -> bd.Solid:
    """Défense d'accostage conique, debout, pointe vers l'eau.

    Une défense conique travaille en compression pure et encaisse mieux le
    cisaillement qu'un boudin ; c'est pourquoi les deux familles coexistent.

    Le tronc de cône n'est pas dégénéré en pointe : une pointe vraie donnerait une
    arête d'épaisseur nulle que le mailleur et l'export refusent. Le diamètre de
    tête est fixé à 45 % du diamètre de pied, valeur de forme.
    """
    if diametre_mm <= 0 or hauteur_mm <= 0:
        raise ValueError("diamètre et hauteur de défense doivent être positifs")
    ratio_tete = 0.45
    corps = bd.Cone(
        diametre_mm / 2.0,
        diametre_mm * ratio_tete / 2.0,
        hauteur_mm,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    aretes = [e for e in corps.edges() if abs(e.center().Z) < 1e-6]
    if aretes:
        corps = chamfer(aretes, min(diametre_mm * 0.05, hauteur_mm * 0.08))
    corps.label = label
    return corps


def quay_with_fenders(
    forme: str = "cylindrique",
    nombre: int = NOMBRE_DEFENSES,
    entraxe_mm: float = DEFENSE_ENTRAXE_MM,
    *,
    label: str = "QUA-ENS",
) -> bd.Compound:
    """Le masque équipé de ses défenses, prêtes à poser dans la scène.

    Les défenses sont posées **contre** le masque, donc du côté navire : leur axe
    est à ``Y = -diametre/2`` pour que la défense touche le quai sans le pénétrer.
    Un contact par simple tangence est justement ce que le noyau refuse de fusionner
    — mais ici on ne fusionne pas : les défenses restent des solides distincts,
    dans un ``Compound``. Un assemblage n'est pas un booléen.
    """
    if forme not in FORMES_DEFENSE:
        raise ValueError(f"forme {forme!r} inconnue ; attendu {FORMES_DEFENSE}")
    if nombre < 1:
        raise ValueError("il faut au moins une défense")

    fabrique = (quay_fender_cylindrical if forme == "cylindrique"
                else quay_fender_conical)

    masque = quay_face()
    enfants: list[bd.Solid] = [masque]

    # Répartition centrée sur l'origine : les défenses encadrent le navire au lieu
    # de partir d'un bout, ce qui laisserait un vide à l'autre.
    demi_etendue = (nombre - 1) * entraxe_mm / 2.0
    for i in range(nombre):
        x = -demi_etendue + i * entraxe_mm
        defense = fabrique(label=f"QUA_DEF_B_Q0_{i + 1:02d}_012_R01")
        # `-Y` : le navire est du côté des Y négatifs, le terre-plein des positifs.
        children_pos = Pos(x, -DEFENSE_DIAMETRE_MM / 2.0, 0.0) * defense
        enfants.append(children_pos)

    assemblage = bd.Compound(children=enfants, label=label)
    return assemblage


def quay_with_bollards(
    forme: str = "cylindrique",
    nombre_defenses: int = NOMBRE_DEFENSES,
    nombre_bollards: int = 6,
    *,
    label: str = "QUA-ENS-POSTE",
) -> bd.Compound:
    """Le poste complet : masque, défenses, et bollards de quai sur le couronnement.

    Les bollards sont IMPORTÉS de `mooring_hardware.bollard_quay`, pas
    reconstruits. Deux définitions du même objet dans un même catalogue finissent
    toujours par diverger, et c'est la divergence qui se retrouve à l'écran sans
    que personne ne sache laquelle est la bonne.

    Placement
    ---------
    Le bollard repose sur le couronnement (``Z = QUAI_HAUTEUR_MM``) et il est
    reculé du masque de la moitié de son empreinte, pour que sa base porte
    entièrement sur le béton au lieu de surplomber l'eau. Un bollard en porte-à-faux
    sur l'arête du quai est un bollard qui s'arrache.
    """
    if nombre_bollards < 1:
        raise ValueError("il faut au moins un bollard")

    import mooring_hardware as mh

    poste = quay_with_fenders(forme, nombre_defenses)
    enfants = list(poste.children)

    bollard = mh.bollard_quay()
    bollard_bb = bollard.bounding_box()
    # Recul : la moitié de l'empreinte en Y, plus une marge de sécurité pour que
    # le bollard ne tangente pas l'arête chanfreinée.
    recul_y = bollard_bb.size.Y / 2.0 + QUAI_CHANFREIN_MM
    z_sommet = QUAI_HAUTEUR_MM - bollard_bb.min.Z

    demi_etendue = (nombre_bollards - 1) * DEFENSE_ENTRAXE_MM / 2.0
    for i in range(nombre_bollards):
        x = -demi_etendue + i * DEFENSE_ENTRAXE_MM
        enfants.append(
            Pos(x, recul_y, z_sommet) * bollard.moved(bd.Location()),
        )

    return bd.Compound(children=enfants, label=label)


def water_plane(
    longueur_mm: float = QUAI_LONGUEUR_MM * 1.6,
    largeur_mm: float = 2_400.0,
    epaisseur_mm: float = 1.0,
    *,
    label: str = "MER_PLAN_Q0_01_001_R01",
) -> bd.Solid:
    """Le plan d'eau, matérialisé par une dalle très fine au niveau ``Z = 0``.

    POURQUOI UNE DALLE ET PAS UN PLAN
    ---------------------------------
    Un ``Plane`` build123d n'a pas de volume : il ne s'exporte pas en GLB et
    n'apparaît pas dans la scène. Il faut un solide, même de 1 mm d'épaisseur —
    assez pour exister dans le fichier, assez fin pour ne pas lire comme une
    épaisseur.

    La dalle est centrée sur ``Z = 0``, donc elle affleure exactement la ligne
    d'eau du quai et la flottaison de la coque. C'est le seul repère commun aux
    trois objets : s'il est faux, le navire flotte à mi-quai et personne ne
    comprend pourquoi.
    """
    if longueur_mm <= 0 or largeur_mm <= 0 or epaisseur_mm <= 0:
        raise ValueError("les dimensions du plan d'eau doivent être positives")
    dalle = Box(longueur_mm, largeur_mm, epaisseur_mm)
    dalle = Pos(0.0, 0.0, -epaisseur_mm / 2.0) * dalle
    dalle.label = label
    return dalle


__all__ = [
    "COTES_ILLUSTRATIVES",
    "DEFENSE_DIAMETRE_MM",
    "DEFENSE_ENTRAXE_MM",
    "DEFENSE_HAUTEUR_MM",
    "ECHELLE_MODELE",
    "FORMES_DEFENSE",
    "LOA_MODELE_MM",
    "NOMBRE_DEFENSES",
    "QUAI_CHANFREIN_MM",
    "QUAI_EPAISSEUR_MM",
    "QUAI_HAUTEUR_MM",
    "QUAI_IMMERSION_MM",
    "QUAI_LONGUEUR_MM",
    "STATUT",
    "quay_face",
    "quay_fender_conical",
    "quay_fender_cylindrical",
    "quay_with_bollards",
    "quay_with_fenders",
    "reel_vers_modele_mm",
    "water_plane",
]
