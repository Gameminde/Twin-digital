"""Bibliothèque CAO paramétrique — matériel d'amarrage (navire 1:100 + poste à quai).

Référence de conception : ``docs/research/MATERIEL_AMARRAGE.md``.

Règle absolue reprise du document de référence : **aucune table dimensionnelle
normative n'est inventée ici**. Chaque cote est un paramètre nommé avec une valeur
par défaut explicitement étiquetée ``ILLUSTRATIF`` : ces défauts servent à faire
tourner le modèle, jamais à dimensionner une pièce réelle. Les valeurs réelles
viendront d'ISO 3913 / ISO 20438 / ISO 1704 / OCIMF MEG4 et des fiches fabricant.

ÉCHELLE
-------
Le navire est un modèle au 1:100 : LOA 4,00 m, beam 0,65 m. 1 m modèle = 100 m réel.
Les pièces de bord sont donc modélisées **à l'échelle du modèle** (une bitte de
quelques centimètres de haut), les pièces de quai à une échelle de modèle de quai
(un peu plus grosses, puisque le quai est un vrai quai de port miniature).

CONVENTIONS
-----------
- Unité interne : **le millimètre** (convention build123d/OCCT). Les paramètres
  d'interface sont en mm sauf mention ``_m`` explicite.
- Repère de pièce : l'axe **Z est la verticale**, et chaque pièce est construite
  dans un repère où son origine est son point fonctionnel de référence.
  Pour les pièces **montées sur un appui plat** (bittes, chaumards, bitte de
  quai, défense conique, treuil), la face d'appui est exactement en ``Z = 0`` :
  la pièce se pose sur un pont ou un quai sans translation.
  Trois pièces échappent volontairement à cette règle, parce que leur repère
  naturel n'est pas leur face d'appui :
    * ``fender_cylindrical`` : couchée sur le flanc, axe de révolution selon **X**,
      donc ``Z`` va de ``-diametre/2`` à ``+diametre/2`` ;
    * ``chain_link`` : centrée sur sa propre origine (un maillon s'assemble, il ne
      se pose pas) ;
    * ``anchor_stockless`` : les pattes descendent **sous** la couronne, comme sur
      le fond — l'origine est à la couronne, pas à la pointe des pattes.
  ``build_all.py`` normalise de toute façon chaque pièce en ``Z = 0`` au moment de
  l'agencement, à partir de sa boîte englobante réelle.
- Chaque fonction retourne un ``bd.Solid`` **unique et valide**, étiqueté selon le
  schéma de nommage à sept champs du §6.4 du document de référence :
  ``<classe>_<rôle>_<bord>_<cadran>_<indice>_<taille>_<révision>``.
"""

from __future__ import annotations

import math

import build123d as bd
from build123d import (
    Align,
    Axis,
    Box,
    Circle,
    Cylinder,
    Cone,
    Plane,
    Polygon,
    Pos,
    Rot,
    extrude,
    fillet,
    revolve,
)

__all__ = [
    "PIECE_SCHEME",
    "part_label",
    "double_bitt",
    "single_bitt",
    "panama_chock",
    "roller_fairlead",
    "bollard_quay",
    "fender_cylindrical",
    "fender_cone",
    "chain_link",
    "anchor_stockless",
    "mooring_winch",
    "ALL_PARTS",
]


# ---------------------------------------------------------------------------
# Nommage (§6.4) : <classe>_<rôle>_<bord>_<cadran>_<indice>_<taille>_<révision>
# ---------------------------------------------------------------------------

PIECE_SCHEME = "<classe>_<role>_<bord>_<cadran>_<indice>_<taille>_<rev>"


def part_label(
    klass: str,
    role: str = "AV",
    side: str = "C",
    zone: str = "Q1",
    index: int = 1,
    size: str | int = "000",
    rev: str = "R01",
) -> str:
    """Construit un identifiant de pièce lisible, unique et triable.

    ``klass``  : ``BIT`` bitte, ``CHK`` chaumard, ``DEF`` défense, ``WIN`` treuil,
                 ``ROL`` rouleau, ``STP`` stopper, ``QUE`` équipement de quai,
                 ``LIN`` ligne, ``ANC`` ancre.
    ``role``   : ``AV``, ``AR``, ``PO``, ``MID``, ``GARDE``, ``SPRING``, ``BREAST``.
    ``side``   : ``B`` bâbord, ``T`` tribord, ``C`` central.
    ``zone``   : cadran fonctionnel libre (``Q1``..``Q4``).
    ``index``  : numéro d'ordre dans la zone, 2 chiffres.
    ``size``   : dimension principale (mm, kN ou kN·m selon la classe).
    ``rev``    : révision de définition.

    Le nom CAO **est** l'identifiant dans le solveur (§6.4) : pas de table de
    correspondance séparée, pas de mapping manuel.
    """
    return f"{klass}_{role}_{side}_{zone}_{int(index):02d}_{size}_{rev}"


def _finish(shape, label: str):
    """Étiquette une pièce et vérifie qu'elle est un solide valide unique.

    Le nommage est posé ici, à la création, et pas corrigé en post-traitement :
    sinon il est perdu à la première opération booléenne (§6.5).
    """
    solids = shape.solids()
    if len(solids) != 1:
        raise ValueError(f"{label}: {len(solids)} solides au lieu de 1")
    solid = solids[0]
    if not solid.is_valid:
        raise ValueError(f"{label}: solide invalide")
    solid.label = label
    return solid


# ---------------------------------------------------------------------------
# 1 & 2 — bittes (bollards) à bord
# ---------------------------------------------------------------------------


def _bitt_post(
    height: float,
    base_diameter: float,
    head_diameter: float,
    head_height: float,
    head_bulge: float,
    under_head_fillet: float,
    tip_draft: float,
) -> bd.Part:
    """Un fût de bitte, de Z=0 jusqu'au sommet du chapeau.

    Le profil est révolu : fût légèrement conique (plus large en pied, comme une
    pièce de fonderie), congé sous le chapeau — *le détail qui vend le réalisme*
    (§6.3) — puis chapeau « champignon » bombé et chanfreiné en tête.

    ``head_bulge`` est le débord du chapeau au-delà du rayon de tête maximal ;
    il donne le galbe caractéristique de la silhouette.

    Le profil est construit dans le plan **XZ** (u = rayon, v = hauteur) puis
    révolu autour de Z : c'est la seule façon d'obtenir un corps de révolution
    qui se recouse proprement (§6.5), un empilement de cylindres laissant des
    coutures visibles au GLB.
    """
    r_base = base_diameter / 2.0
    r_head = head_diameter / 2.0
    h_neck = max(height - head_height, 1e-3)
    # rayon au droit du col (juste sous le chapeau) : léger fût conique
    r_neck = r_base - tip_draft * r_base

    pts: list[tuple[float, float]] = [(0.0, 0.0), (r_base, 0.0), (r_neck, h_neck)]
    # congé concave sous le chapeau, échantillonné en arc de cercle qui REMONTE
    n_arc = 6
    rf = min(under_head_fillet, h_neck * 0.5, abs(r_head - r_neck))
    if rf > 1e-6 and r_head > r_neck:
        # le congé raccorde le col (vertical) au débord du chapeau (horizontal)
        cx, cz = r_neck + rf, h_neck
        for i in range(1, n_arc + 1):
            a = math.radians(180.0 - (i / n_arc) * 90.0)  # de 180° à 90° : on monte
            pts.append((cx + rf * math.cos(a), cz + rf * math.sin(a)))
        z_under = h_neck + rf
    else:
        pts.append((r_head, h_neck))
        z_under = h_neck
    # flanc du chapeau, bombé vers l'extérieur
    z_top = height
    z_shoulder = min(z_under + max(head_height * 0.45, 0.5), z_top - 1e-3)
    pts.append((r_head + head_bulge, z_shoulder))
    # dôme de tête : quart d'ellipse vers l'axe
    n_dome = 8
    for i in range(1, n_dome + 1):
        t = i / n_dome
        ang = t * (math.pi / 2.0)
        rr = (r_head + head_bulge) * math.cos(ang)
        zz = z_top - (z_top - z_shoulder) * 0.45 * (1.0 - math.sin(ang))
        if rr > 1e-6:
            pts.append((rr, min(zz, z_top)))
    pts.append((0.0, z_top))

    profile = Plane.XZ * Polygon(*pts, align=None)
    return revolve(profile, Axis.Z)


# --- Bitte double DN 800, cotes ISO 3913:1977 Table 1 ----------------------
#
# Les valeurs par défaut de `double_bitt` étaient en RATIOS FAUX. Elles donnaient
# une bitte de 32 mm de haut pour 7 mm de diamètre, soit h/D = 4,57 : une bitte
# trois fois plus élancée qu'une bitte réelle, silhouette de petit bateau.
#
# La Table 1 d'ISO 3913:1977 a été lue et vérifiée. La plus grosse taille du
# catalogue, DN 800, est celle qu'impose le calcul pour un navire de 400 m :
#
#   D  = 813 mm    diamètre extérieur du fût
#   h1 = 1 200 mm  hauteur SOUS CHAPEAU — le bras de levier du renversement
#   h2 = 275 mm    hauteur du chapeau
#   l2 = 2 000 mm  entraxe des deux fûts
#   charge d'une amarre unique : 100 t
#
# Vérification du besoin : MSC/Circ.1175 donne EN ≈ 8 500 pour ce navire, donc
# MBL = 736 kN et charge de calcul = 1,25 × 736 = 920 kN ≈ 93,8 t. DN 800 passe
# à 100 t, DN 710 (82 t) ne passe pas. La taille n'est pas un choix.
#
# Ces ratios sont appliqués à l'échelle du CATALOGUE, qui est 1:10 du réel (voir
# `BITTE_REFERENCE_CAO_MM` dans mooring_arrangement.py). D'où `UNITE_CATALOGUE`.
UNITE_CATALOGUE = 0.1   # 1:10 — les pièces de ce fichier sont au dixième du réel

ISO_3913_DN800_D_MM = 813.0
ISO_3913_DN800_H1_MM = 1200.0
ISO_3913_DN800_H2_MM = 275.0
ISO_3913_DN800_L2_MM = 2000.0
ISO_3913_DN800_CHARGE_T = 100.0

# Cotes du catalogue, en mm de CAO.
BITTE_DN800 = {
    "base_diameter": ISO_3913_DN800_D_MM * UNITE_CATALOGUE,          # 81,3
    "height": (ISO_3913_DN800_H1_MM + ISO_3913_DN800_H2_MM) * UNITE_CATALOGUE,  # 147,5
    "head_height": ISO_3913_DN800_H2_MM * UNITE_CATALOGUE,           # 27,5
    "spacing": ISO_3913_DN800_L2_MM * UNITE_CATALOGUE,               # 200,0
}


def double_bitt(
    height: float | None = None,
    base_diameter: float | None = None,
    head_diameter: float | None = None,
    spacing: float | None = None,
    head_height: float | None = None,
    head_bulge: float = 0.9,
    under_head_fillet: float = 6.0,
    tip_draft: float = 0.06,
    plate_length: float | None = None,
    plate_width: float | None = None,
    plate_thickness: float = 12.0,
    plate_fillet: float = 4.0,
    n_bolts: int = 8,
    bolt_diameter: float = 10.0,
    bolt_circle_margin: float = 16.0,
    *,
    label: str | None = None,
) -> bd.Part:
    """Bitte double — deux fûts sur une platine commune.

    Anatomie (§2.1) : ``base_diameter`` = ``d_shaft``, ``head_diameter`` = ``d_head``
    (**rayon d'enroulement principal**), ``height`` = hauteur totale dont
    ``head_height`` de chapeau — la hauteur sous chapeau, bras de levier du moment
    de renversement, vaut ``height - head_height``. ``spacing`` = ``s_bitts``,
    la distance entre fûts qui permet le tour mort.

    Contraintes de cohérence (§6.2, ``[O]``) : ``head_diameter >= 8*d_amarre``,
    ``(height-head_height) >= 2*d_amarre``, ``spacing >= 2*head_diameter``.
    Elles ne sont pas vérifiées ici (il faudrait ``d_amarre``) mais l'ordre de
    grandeur des défauts les respecte pour une amarre de modèle ~0,3 mm.

    Les valeurs par défaut sont celles de la bitte **DN 800 d'ISO 3913:1977**,
    reportées à l'échelle du catalogue (1:10). Voir le bloc ``BITTE_DN800``
    ci-dessus pour les cotes d'origine et la justification du choix de taille.

    ``head_diameter`` n'est pas donnée par la norme (elle cote le diamètre
    extérieur du fût et le chapeau par sa hauteur). On la dérive du fût par le
    rapport de la silhouette « champignon » : un chapeau déborde d'environ 25 %
    du diamètre du fût. C'est un choix de forme, explicite, pas une cote ISO.
    """
    if base_diameter is None:
        base_diameter = BITTE_DN800["base_diameter"]
    if height is None:
        height = BITTE_DN800["height"]
    if head_height is None:
        head_height = BITTE_DN800["head_height"]
    if spacing is None:
        spacing = BITTE_DN800["spacing"]
    if head_diameter is None:
        head_diameter = base_diameter * 1.25
    if plate_width is None:
        plate_width = base_diameter * 2.2

    h_under = height - head_height
    post = _bitt_post(
        height=height,
        base_diameter=base_diameter,
        head_diameter=head_diameter,
        head_height=head_height,
        head_bulge=head_bulge,
        under_head_fillet=under_head_fillet,
        tip_draft=tip_draft,
    )
    if plate_length is None:
        plate_length = spacing + base_diameter + 2.0 * plate_fillet

    plate = Box(
        plate_length,
        plate_width,
        plate_thickness,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    try:
        plate = fillet(plate.edges().filter_by(Axis.Z), plate_fillet)
    except Exception:  # congé trop grand pour l'arête : on garde la platine brute
        pass

    half = spacing / 2.0
    body = plate + Pos(-half, 0, plate_thickness) * post
    body = body + Pos(+half, 0, plate_thickness) * post

    # couronne de boulons : arrachement + cisaillement (§2.1)
    if n_bolts >= 2 and bolt_diameter > 0:
        holes = []
        bx = plate_length / 2.0 - bolt_circle_margin
        by = plate_width / 2.0 - bolt_circle_margin
        by = max(by, 1e-3)
        # répartition : moitié avant, moitié arrière, réparties en X
        per_row = max(n_bolts // 2, 1)
        for row_y in (-by, by):
            for i in range(per_row):
                t = 0.0 if per_row == 1 else (i / (per_row - 1)) * 2.0 - 1.0
                holes.append(
                    Pos(t * bx, row_y, plate_thickness + 1.0)
                    * Cylinder(bolt_diameter / 2.0, plate_thickness + 4.0)
                )
        if holes:
            body = body - holes

    lab = label or part_label(
        "BIT", "AV", "C", "Q1", 1, f"{head_diameter:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._enroulement_radius = head_diameter / 2.0  # θ du capstan (§5.2)
    result._h_under_head = h_under
    return result


def single_bitt(
    height: float = 30.0,
    base_diameter: float = 7.5,
    head_diameter: float = 12.0,
    head_height: float = 5.0,
    head_bulge: float = 1.0,
    under_head_fillet: float = 1.8,
    tip_draft: float = 0.18,
    base_plate_diameter: float = 16.0,
    base_plate_thickness: float = 2.4,
    weld_fillet: float = 1.2,
    n_bolts: int = 4,
    bolt_diameter: float = 2.0,
    *,
    label: str | None = None,
) -> bd.Part:
    """Bitte simple — un seul fût sur une platine circulaire.

    Même anatomie que la bitte double, sans le ``s_bitts`` : pas de tour mort
    possible entre deux fûts, c'est un point d'amarrage unique.

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    post = _bitt_post(
        height=height,
        base_diameter=base_diameter,
        head_diameter=head_diameter,
        head_height=head_height,
        head_bulge=head_bulge,
        under_head_fillet=under_head_fillet,
        tip_draft=tip_draft,
    )
    plate = Cylinder(
        base_plate_diameter / 2.0,
        base_plate_thickness,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    body = plate + Pos(0, 0, base_plate_thickness) * post

    # cordon de soudure : congé sur l'arête fût/platine
    try:
        ring = body.edges().filter_by(
            lambda e: abs(e.center().Z - base_plate_thickness) < 1e-6
            and e.bounding_box().size.X < base_plate_diameter * 0.7
        )
        if ring:
            body = fillet(ring, weld_fillet)
    except Exception:
        pass

    if n_bolts >= 2 and bolt_diameter > 0:
        r_bolt = base_plate_diameter / 2.0 - bolt_diameter * 1.1
        holes = []
        for i in range(n_bolts):
            a = 2.0 * math.pi * i / n_bolts
            holes.append(
                Pos(r_bolt * math.cos(a), r_bolt * math.sin(a), base_plate_thickness + 1.0)
                * Cylinder(bolt_diameter / 2.0, base_plate_thickness + 4.0)
            )
        body = body - holes

    lab = label or part_label(
        "BIT", "AV", "C", "Q1", 2, f"{head_diameter:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._enroulement_radius = head_diameter / 2.0
    result._h_under_head = height - head_height
    return result


# ---------------------------------------------------------------------------
# 3 & 4 — chaumards (chocks / fairleads)
# ---------------------------------------------------------------------------


def panama_chock(
    throat_radius: float = 6.0,
    opening_width: float = 10.0,
    body_length: float = 26.0,
    body_width: float = 20.0,
    body_height: float = 20.0,
    throat_offset: float = 0.0,
    horn_thickness: float = 3.5,
    base_thickness: float = 2.5,
    base_margin: float = 4.0,
    side_fillet: float = 1.8,
    *,
    label: str | None = None,
) -> bd.Part:
    """Chaumard à rouleaux / conduit de Panama — passage d'amarre dans un pavois.

    Fonction (§2.2) : **changer la direction de l'amarre sans la cisailler**. Le
    rayon de gorge ``throat_radius`` est le paramètre qui compte mécaniquement :
    ``R_min = C · d`` avec ``C ≈ 6 à 15`` ``[O]``. Un conduit dont l'angle
    d'attaque a un rayon trop petit abîme le câble même s'il ne le rompt pas.

    Géométrie : un corps massif quasi-fermé, évidé d'une ouverture arrondie
    (la gorge) qui débouche vers le haut et vers l'extérieur — la forme réelle
    d'un conduit de Panama : passage bordé, sans accès libre.

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs. ``body_height`` doit
    rester supérieur à ``throat_radius + 2*horn_thickness`` pour que la corne
    au-dessus de la gorge garde de la matière.
    """
    # --- corps : le profil de flanc (vue de côté, plan XZ) est extrudé en Y.
    # C'est la construction qui donne la forme réelle d'un conduit de Panama :
    # un passage bordé et refermé, avec une corne au-dessus de la gorge.
    outer = Plane.XZ * Polygon(
        (-body_length / 2.0, 0.0),
        (body_length / 2.0, 0.0),
        (body_length / 2.0, body_height),
        (-body_length / 2.0, body_height),
        align=None,
    )
    body = extrude(outer, body_width / 2.0, both=True)

    # gorge : cercle posé à z_throat, plus un fente verticale qui remonte jusqu'à
    # la sous-face de la corne. La corne garde ``horn_thickness`` de matière.
    z_throat = horn_thickness + throat_radius
    half_slot = min(opening_width / 2.0, throat_radius * 0.85)
    z_slot_top = body_height - horn_thickness
    throat_2d = Plane.XZ * (Pos(0, z_throat) * Circle(throat_radius))
    slot_2d = Plane.XZ * Polygon(
        (-half_slot, z_throat),
        (half_slot, z_throat),
        (half_slot, z_slot_top),
        (-half_slot, z_slot_top),
        align=None,
    )
    cut = extrude(throat_2d + slot_2d, body_width / 2.0 + 1.0, both=True)

    chock = body - cut
    # arrondi des arêtes verticales du bloc, si la géométrie le permet
    try:
        chock = fillet(
            chock.edges().filter_by(Axis.Z),
            min(side_fillet, body_width * 0.3),
        )
    except Exception:
        pass
    # platine d'embase
    pl = Box(
        body_length + 2.0 * base_margin,
        body_width + 2.0 * base_margin,
        base_thickness,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    try:
        pl = fillet(
            pl.edges().filter_by(Axis.Z),
            min(side_fillet, base_margin * 0.8, base_thickness * 3.0),
        )
    except Exception:
        pass
    chock = pl + Pos(0, 0, base_thickness) * chock

    # trous de fixation dans la platine, de part et d'autre du corps
    holes = []
    hx = (body_length + base_margin) / 2.0
    hy = (body_width + base_margin) / 2.0 * 0.62
    for sx in (-1, 1):
        for sy in (-1, 1):
            holes.append(
                Pos(sx * hx, sy * hy, base_thickness + 1.0)
                * Cylinder(1.1, base_thickness + 4.0)
            )
    if holes:
        chock = chock - holes

    lab = label or part_label(
        "CHK", "AV", "B", "Q1", 1, f"{opening_width * 3.2:.0f}".zfill(3), "R01"
    )
    result = _finish(chock, lab)
    result._throat_radius = throat_radius
    return result


def roller_fairlead(
    roller_diameter: float = 9.0,
    roller_length: float = 14.0,
    axle_diameter: float = 2.0,
    cheek_thickness: float = 3.0,
    cheek_height: float = 22.0,
    cheek_width: float = 13.0,
    cheek_spacing: float = 16.0,
    base_thickness: float = 2.5,
    base_length: float = 34.0,
    base_width: float = 24.0,
    roller_gap: float = 0.6,
    *,
    label: str | None = None,
) -> bd.Part:
    """Chaumard à rouleau — un rouleau cylindrique sur un axe, entre deux joues.

    Un rouleau ne supprime pas le frottement, il le **remplace** : frottement de
    roulement plus frottement d'axe. Dans l'équation du capstan (§5.2) cela se
    traduit par un ``μ`` effectif de 0,05–0,12 au lieu de ~0,3 pour un chaumard
    fixe — un facteur ~32 sur la tension transmissible. Ce n'est donc pas une
    décoration de modèle, c'est un paramètre de physique.

    Le rouleau tourne librement : le jeu ``roller_gap`` entre rouleau et joues
    est volontairement non nul.

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    inner = cheek_spacing / 2.0
    axle_y_len = cheek_spacing + 2.0 * cheek_thickness + 2.0

    base = Box(
        base_length,
        base_width,
        base_thickness,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    try:
        base = fillet(base.edges().filter_by(Axis.Z), min(1.5, base_width * 0.2))
    except Exception:
        pass

    # joues : deux plaques verticales parallèles au plan XZ, écartées en Y
    cheeks = []
    for sign in (-1, 1):
        c = Box(
            cheek_width,
            cheek_thickness,
            cheek_height,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        try:
            c = fillet(c.edges().filter_by(Axis.Y), min(2.0, cheek_width * 0.3))
        except Exception:
            pass
        cheeks.append(
            Pos(0, sign * (inner + cheek_thickness / 2.0), base_thickness) * c
        )

    # bossages d'axe sur les joues
    z_axle = base_thickness + cheek_height * 0.68
    bosses = []
    for sign in (-1, 1):
        bosses.append(
            Pos(0, sign * (inner + cheek_thickness / 2.0), z_axle)
            * Rot(90, 0, 0)
            * Cylinder(axle_diameter * 2.1, cheek_thickness + 1.6)
        )

    body = base
    for c in cheeks:
        body = body + c
    for b in bosses:
        body = body + b

    # rouleau : axe horizontal selon Y, entre les joues
    roller = (
        Pos(0, 0, z_axle)
        * Rot(90, 0, 0)
        * Cylinder(roller_diameter / 2.0, roller_length, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    )
    body = body + roller

    # l'axe : traverse joues + rouleau, dépasse côté extérieur
    axle = Pos(0, 0, z_axle) * Rot(90, 0, 0) * Cylinder(axle_diameter / 2.0, axle_y_len)
    body = body + axle

    # alésages d'axe dans les joues seulement : le rouleau reste solidaire de
    # l'axe (c'est physiquement vrai — il est captif), et la pièce reste UN
    # solide valide, ce qu'exige l'export.
    for sign in (-1, 1):
        body = body - (
            Pos(0, sign * (inner + cheek_thickness / 2.0), z_axle)
            * Rot(90, 0, 0)
            * Cylinder(
                axle_diameter / 2.0 + roller_gap / 4.0, cheek_thickness + 0.2
            )
        )

    lab = label or part_label(
        "ROL", "AV", "T", "Q1", 1, f"{roller_diameter * 10:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._mu_effectif = 0.08  # [O] §5.2
    return result


# ---------------------------------------------------------------------------
# 5 — bitte de quai
# ---------------------------------------------------------------------------


def bollard_quay(
    height: float = 42.0,
    shaft_diameter: float = 14.0,
    head_diameter: float = 22.0,
    head_thickness: float = 5.0,
    head_taper: float = 0.72,
    base_diameter: float = 24.0,
    base_thickness: float = 6.0,
    neck_fillet: float = 3.0,
    n_ribs: int = 4,
    rib_thickness: float = 2.4,
    rib_height_ratio: float = 0.42,
    n_bolts: int = 6,
    bolt_diameter: float = 3.2,
    *,
    label: str | None = None,
) -> bd.Part:
    """Bitte de quai — forme de fonderie massive, tête en champignon / té.

    Plus massive que la bitte de bord (§3.5), souvent inclinée pour éviter
    l'usure de l'amarre en pied ; on garde ici le fût droit, mais avec des
    **nervures de fonderie** qui sont la signature visuelle d'une pièce de quai.

    La tête large (``head_diameter``) est le **rayon d'enroulement** effectif :
    c'est elle qui fixe ``θ`` dans l'équation du capstan, et donc la tension que
    la bitte voit réellement côté quai (``T2``, pas la tension du treuil).

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    r_shaft = shaft_diameter / 2.0
    r_head = head_diameter / 2.0
    r_base = base_diameter / 2.0
    h_shaft = height - head_thickness

    # platine (souvent boulonnée sur le béton du quai)
    plate = Cylinder(
        r_base, base_thickness, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )
    try:
        top_ring = plate.edges().filter_by(
            lambda e: abs(e.center().Z - base_thickness) < 1e-6
        )
        plate = fillet(top_ring, min(1.2, base_thickness * 0.35))
    except Exception:
        pass

    # fût légèrement conique + congé de raccordement sous la tête
    r_foot = r_shaft * 1.10
    r_neck = r_shaft * 1.02
    pts: list[tuple[float, float]] = [
        (0.0, 0.0),
        (r_foot, 0.0),
        (r_neck, h_shaft),
    ]
    n_arc = 6
    cx, cz = r_neck + neck_fillet, h_shaft
    for i in range(1, n_arc + 1):
        a = math.radians(180.0 - (i / n_arc) * 90.0)  # 180° -> 90°, on monte
        pts.append((cx + neck_fillet * math.cos(a), cz + neck_fillet * math.sin(a)))
    z_under = h_shaft + neck_fillet
    # tête : té / champignon, flancs chanfreinés
    z_shoulder = min(z_under + head_thickness * 0.25, height - 1e-3)
    pts += [
        (r_head, z_shoulder),
        (r_head, height - head_thickness * 0.35),
        (r_head * head_taper, height),
        (0.0, height),
    ]
    shaft = revolve(Plane.XZ * Polygon(*pts, align=None), Axis.Z)

    body = plate + shaft

    # nervures de fonderie : ailettes verticales de la platine au fût, rognées
    # au rayon de la platine pour ne pas déborder
    rib_h = (height - head_thickness) * rib_height_ratio
    rib_bottom = base_thickness * 0.5
    clipper = Cylinder(
        r_base * 0.995, rib_h + 1.0, align=(Align.CENTER, Align.CENTER, Align.MIN)
    ).moved(Pos(0, 0, rib_bottom))
    for i in range(n_ribs):
        a = 360.0 * i / n_ribs
        rib = (
            Pos(0, 0, rib_bottom)
            * Rot(0, 0, a)
            * Pos(r_foot * 0.7, 0, 0)
            * Box(
                r_base * 1.1,
                rib_thickness,
                rib_h,
                align=(Align.MIN, Align.CENTER, Align.MIN),
            )
        )
        clipped = rib & clipper
        if clipped.volume > 1e-9:
            body = body + clipped

    if n_bolts >= 3 and bolt_diameter > 0:
        r_bolt = r_base - bolt_diameter * 1.2
        holes = []
        for i in range(n_bolts):
            a = 2.0 * math.pi * i / n_bolts + math.pi / n_bolts
            holes.append(
                Pos(r_bolt * math.cos(a), r_bolt * math.sin(a), base_thickness + 1.0)
                * Cylinder(bolt_diameter / 2.0, base_thickness + 4.0)
            )
        body = body - holes

    lab = label or part_label(
        "QUE", "MID", "C", "Q2", 1, f"{height * 12:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._enroulement_radius = r_head
    result._h_under_head = height - head_thickness
    return result


# ---------------------------------------------------------------------------
# 6 & 7 — défenses (fenders)
# ---------------------------------------------------------------------------


def fender_cylindrical(
    length: float = 60.0,
    diameter: float = 24.0,
    flange_diameter: float = 28.0,
    flange_thickness: float = 3.0,
    end_hole_diameter: float = 6.0,
    groove_depth: float = 0.9,
    n_grooves: int = 4,
    *,
    label: str | None = None,
) -> bd.Part:
    """Défense cylindrique caoutchouc avec brides d'extrémité.

    Courbe effort-déformation **quasi-linéaire** (§3.3) : ``R(δ) = R_100·δ/δ_max``,
    ``E(δ) = ½·R(δ)·δ``. Robuste, économique, faible énergie par mètre de quai.

    Détail CAO (§6.3) : les **annelures** (stries) sont le caractère visuel de la
    pièce ; on les suggère par texture en L1 mais ici on les creuse à faible
    profondeur — elles changent le réalisme sans exploser le compte de facettes.

    L'axe de la défense est X (couchée), face de contact vers le haut.
    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    r = diameter / 2.0
    core = (
        Rot(0, 90, 0)
        * Cylinder(r, length, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    )
    body = core

    # brides aux deux extrémités
    for sx in (-1, 1):
        fl = (
            Pos(sx * (length / 2.0 - flange_thickness / 2.0), 0, 0)
            * Rot(0, 90, 0)
            * Cylinder(flange_diameter / 2.0, flange_thickness)
        )
        body = body + fl

    # annelures : gorges circulaires creusées dans le fût, entre les brides
    if n_grooves > 0 and groove_depth > 0:
        span = length - 2.0 * flange_thickness - 2.0 * groove_depth
        for i in range(n_grooves):
            t = (i + 0.5) / n_grooves
            x = -span / 2.0 + t * span
            # anneau extérieur (Ø fût + marge) moins le noyau intérieur laissé
            # en place : la gorge est un creux, pas une coupe traversante
            ring = (
                Pos(x, 0, 0)
                * Rot(0, 90, 0)
                * Cylinder(r + 0.6, groove_depth)
            )
            keep = Pos(x, 0, 0) * Rot(0, 90, 0) * Cylinder(r - groove_depth, groove_depth + 2.0)
            body = body - (ring - keep)

    # alésages axiaux de fixation dans les brides
    if end_hole_diameter > 0:
        for sx in (-1, 1):
            bore = (
                Pos(sx * (length / 2.0 - flange_thickness / 2.0), 0, 0)
                * Rot(0, 90, 0)
                * Cylinder(end_hole_diameter / 2.0, flange_thickness + 2.0)
            )
            body = body - bore

    lab = label or part_label(
        "DEF", "QUE", "C", "Q2", 1, f"{diameter:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._hauteur = diameter
    result._longueur = length
    return result


def fender_cone(
    base_diameter: float = 34.0,
    tip_diameter: float = 15.0,
    height: float = 30.0,
    wall_bulge: float = 0.45,
    mount_plate_diameter: float = 46.0,
    mount_plate_thickness: float = 4.0,
    mount_bolt_circle: float = 38.0,
    n_bolts: int = 8,
    bolt_diameter: float = 3.0,
    top_hole_diameter: float = 8.0,
    *,
    label: str | None = None,
) -> bd.Part:
    """Défense conique sur sa platine de fixation.

    Même famille mécanique que la cellulaire (§3.3) : courbe presque droite
    jusqu'à une déflexion élevée, puis raidissement net quand la géométrie
    s'effondre. ``η`` élevé, raideur prévisible.

    Le profil est un **corps de révolution non trivial** — les flancs s'évasent
    avec une cambrure ``wall_bulge`` — construit par une spline révolue et non
    par un empilement de cylindres, sinon les faces ne se recousent pas et
    l'export GLB montre des coutures (§6.5).

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    r_base = base_diameter / 2.0
    r_tip = tip_diameter / 2.0
    rm = mount_plate_diameter / 2.0
    z0 = mount_plate_thickness

    # profil extérieur : pied large, flanc concave cambré, sommet arrondi
    n = 14
    pts: list[tuple[float, float]] = [(0.0, z0), (rm * 0.999, z0)]
    pts.append((rm * 0.999, z0))
    pts.append((r_base, z0 + 0.6))
    for i in range(1, n + 1):
        t = i / n
        # interpolation contrôlée : rayon décroît de r_base à r_tip avec cambrure
        rr = r_base + (r_tip - r_base) * (t ** (1.0 / (1.0 + wall_bulge)))
        zz = z0 + 0.6 + t * (height - z0 - 0.6)
        pts.append((rr, zz))
    # sommet : arrondi en calotte
    n_cap = 6
    for i in range(1, n_cap + 1):
        a = (i / n_cap) * (math.pi / 2.0)
        pts.append((r_tip * math.cos(a), height + r_tip * 0.30 * math.sin(a)))
    profile = Plane.XZ * Polygon(*pts, align=None)
    cone = revolve(profile, Axis.Z)

    # platine de fixation
    plate = Cylinder(
        rm, mount_plate_thickness, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )
    try:
        plate = fillet(
            plate.edges().filter_by(lambda e: abs(e.center().Z - mount_plate_thickness) < 1e-6),
            min(1.0, mount_plate_thickness * 0.3),
        )
    except Exception:
        pass

    body = plate + cone

    # couronne de boulons sur la platine
    if n_bolts >= 3 and bolt_diameter > 0:
        holes = []
        rb = mount_bolt_circle / 2.0
        for i in range(n_bolts):
            a = 2.0 * math.pi * i / n_bolts
            holes.append(
                Pos(rb * math.cos(a), rb * math.sin(a), mount_plate_thickness + 1.0)
                * Cylinder(bolt_diameter / 2.0, mount_plate_thickness + 4.0)
            )
        body = body - holes

    # alésage central de fixation au sommet (le point d'ancrage de la chaîne)
    if top_hole_diameter > 0:
        body = body - (
            Pos(0, 0, height - top_hole_diameter)
            * Cylinder(top_hole_diameter / 2.0, top_hole_diameter + r_tip)
        )

    lab = label or part_label(
        "DEF", "QUE", "C", "Q2", 2, f"{base_diameter:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._hauteur = height
    return result


# ---------------------------------------------------------------------------
# 8 — maillon de chaîne
# ---------------------------------------------------------------------------


def chain_link(
    bar_diameter: float = 3.0,
    inner_length: float = 24.0,
    inner_width: float = 12.0,
    *,
    label: str | None = None,
) -> bd.Part:
    """Un maillon de chaîne — tore étiré en forme de stade (``stadium``).

    Le paramètre qui compte réellement en CAO de chaîne **est le pas** (§2.4) :
    un maillon paramétré par le **calibre** ``bar_diameter`` s'insère dans une
    empreinte de barbotin ou un stopper ; un maillon paramétré par sa longueur
    ne s'insère jamais. Ici les deux sont exposés, le calibre en premier.

    Construction : deux tores coaxiaux (les deux demi-boucles d'extrémité) unis à
    deux cylindres droits (les deux brins longitudinaux) — topologiquement
    identique à un tore balayé sur un stade, mais OCCT le fuse proprement là où
    un ``sweep`` le long des mêmes arcs rend un solide invalide.

    Les cylindres **chevauchent** très légèrement les tores (``_OVERLAP``) : une
    tangence exacte à l'extrémité de l'arc est le cas de non-tangence qui fait
    échouer le booléen ou rend un solide invalide (§6.5, « near tangency »).

    ``inner_length >= inner_width`` est requis pour la forme de stade ; on
    tolère ``inner_length == inner_width`` (maillon circulaire).

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    if inner_length < inner_width:
        raise ValueError("inner_length doit être >= inner_width (forme de stade)")
    r_bar = bar_diameter / 2.0
    r_path = inner_width / 2.0 + r_bar  # rayon de la ligne de centre des boucles
    cl = (inner_length - inner_width) / 2.0  # demi-écartement des axes des boucles
    overlap = r_bar * 0.25  # recouvrement anti-tangence, voir docstring

    # les boucles : tores d'axe Y, écartés de +-cl selon Z
    loops = [
        Pos(0, 0, s * cl) * Rot(90, 0, 0) * bd.Torus(r_path, r_bar) for s in (-1, 1)
    ]
    # les deux brins droits : cylindres d'axe Z aux flancs
    strands = [
        Pos(s * r_path, 0, 0) * Cylinder(r_bar, 2.0 * cl + 2.0 * overlap)
        for s in (-1, 1)
    ]

    body = loops[0]
    for piece in (*loops[1:], *strands):
        body = body + piece

    lab = label or part_label(
        "STP", "AV", "C", "Q1", 1, f"{bar_diameter * 10:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._pas_chaine = inner_length + bar_diameter
    return result


# ---------------------------------------------------------------------------
# 9 — ancre sans jas
# ---------------------------------------------------------------------------


def anchor_stockless(
    shank_length: float = 52.0,
    shank_width: float = 6.0,
    shank_thickness: float = 4.0,
    crown_width: float = 16.0,
    crown_height: float = 12.0,
    fluke_length: float = 24.0,
    fluke_width: float = 15.0,
    fluke_thickness: float = 3.2,
    fluke_angle: float = 34.0,
    fluke_spread: float = 26.0,
    shank_head_bulge: float = 2.2,
    shackle_hole: float = 4.0,
    *,
    label: str | None = None,
) -> bd.Part:
    """Ancre sans jas (stockless anchor) — shank, crown, deux flukes.

    Simplifiée mais fonctionnelle : le shank est le bras, la crown est la
    couronne articulée-pivotante, les two flukes sont les pattes. Construite
    **à partir de primitives** (boîtes, cylindres, révolutions, miroir), pas
    d'un maillage décoratif : elle doit rester un B-rep valide et exportable.

    Repère : le shank est vertical selon Z, la couronne en bas, les pattes en
    bas et de part et d'autre, l'œil de l'organeau en haut.

    `weight_scaled_lengths=False`` n'est pas exposé : la mise à l'échelle se fait
    par ``shank_length`` (paramètre primaire) — les autres cotes en découlent par
    des ratios internes si on les laisse à ``None``.

    Notes de conception navale, pour ce que ça vaut : une ancre sans jas dort à
    poste dans l'écubier, pattes à plat contre la coque ; c'est ce qui la rend
    manœuvrable sans bossoir. Le modèle est posé pattes vers le bas, en position
    « sur le fond », pas en position « à poste ».

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    z_crown = crown_height * 0.55

    # --- shank : bras vertical, section rectangulaire, avec l'œil d'organeau en tête
    shank = Box(
        shank_width,
        shank_thickness,
        shank_length,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    try:
        # les arêtes verticales du shank sont adoucies (pièce forgée)
        shank = fillet(shank.edges().filter_by(Axis.Z), min(1.2, shank_width * 0.3))
    except Exception:
        pass
    shank = Pos(0, 0, z_crown) * shank

    z_top = z_crown + shank_length
    # tête renflée (logement du pivot / organeau) : bossage cylindrique en Y
    head = (
        Pos(0, 0, z_top - shank_head_bulge * 0.6)
        * Rot(90, 0, 0)
        * Cylinder(shank_width * 0.60, shank_thickness * 1.6)
    )
    body = shank + head
    if shackle_hole > 0:
        body = body - (
            Pos(0, 0, z_top - shank_head_bulge * 0.6)
            * Rot(90, 0, 0)
            * Cylinder(shackle_hole / 2.0, shank_thickness * 3.0)
        )

    # --- crown : traverse massive sous le shank, en forme de coin
    crown = (
        Pos(0, 0, crown_height * 0.5)
        * Rot(90, 0, 0)
        * Cylinder(
            crown_height * 0.45,
            crown_width,
            align=(Align.CENTER, Align.CENTER, Align.CENTER),
        )
    )
    crown = crown + Box(
        crown_width,
        crown_height * 1.15,
        crown_height * 0.75,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    body = body + crown

    # --- flukes : deux pattes plates inclinées vers le bas et l'extérieur.
    # Chaque patte est un triangle du plan XZ (largeur en X, chute en Z) extrudé
    # en épaisseur selon Y, puis basculé vers l'extérieur. C'est la géométrie
    # réelle : une ancre sans jas a des pattes triangulaires qui pivotent sur la
    # couronne et mordent le fond — pas des ailes verticales.
    def make_fluke() -> bd.Part:
        """Une patte : triangle dans le plan XZ, pointu vers le bas et le dehors."""
        angle = math.radians(fluke_angle)
        # profil vu de face : racine à l'origine, pointe basse vers +X
        poly = Polygon(
            (0.0, 0.0),
            (fluke_length * math.cos(angle), -fluke_length * math.sin(angle)),
            (fluke_length * 0.30, -fluke_length * 0.10),
            align=None,
        )
        blade = extrude(Plane.XZ * poly, fluke_thickness / 2.0, both=True)
        # nervure de renfort sur la face extérieure de la patte
        rib = Polygon(
            (0.0, 0.0),
            (fluke_length * 0.52, -fluke_length * 0.16),
            (fluke_length * 0.16, fluke_length * 0.06),
            align=None,
        )
        rib_solid = extrude(
            Plane.XZ * rib, fluke_thickness * 0.85, both=True
        )
        return blade + rib_solid

    fluke = make_fluke()
    for sign in (-1, 1):
        # symétrie en X par rotation autour de Z, patte posée sur la couronne
        placed = (
            Pos(sign * crown_width * 0.30, 0.0, crown_height * 0.42)
            * Rot(0, 0, 0 if sign > 0 else 180)
            * fluke
        )
        body = body + placed

    lab = label or part_label(
        "ANC", "AV", "C", "Q1", 1, f"{shank_length * 10:.0f}".zfill(3), "R01"
    )
    return _finish(body, lab)


# ---------------------------------------------------------------------------
# 10 — treuil d'amarrage
# ---------------------------------------------------------------------------


def mooring_winch(
    drum_diameter: float = 26.0,
    drum_length: float = 34.0,
    flange_diameter: float = 36.0,
    flange_thickness: float = 3.0,
    bed_length: float = 58.0,
    bed_width: float = 30.0,
    bed_height: float = 8.0,
    n_layers: int = 3,
    wire_diameter: float = 2.0,
    rib_thickness: float = 6.0,
    gear_diameter: float = 30.0,
    gear_thickness: float = 4.0,
    bearing_width: float = 8.0,
    n_bolts: int = 4,
    bolt_diameter: float = 2.6,
    *,
    label: str | None = None,
) -> bd.Part:
    """Treuil d'amarrage simplifié — tambour sur berceau, frein et réducteur suggérés.

    Grandeurs du §2.3 : ``drum_diameter`` = ``D_drum`` (rayon d'enroulement donc
    ``θ`` total), ``drum_length`` = ``L_drum`` (nombre de couches),
    ``flange_diameter`` = ``D_flange``. ``D_flange`` est ici **dérivé** de
    l'empilement réel des couches (§6.2) :

        D_flange = D_drum + 2 · n_couches · d_cable · k_spire,  k ≈ 0,9

    ``flange_diameter=None`` active ce calcul. Le tambour est garni de spires
    réelles (anneaux) sur ``n_layers`` couches — un cylindre nu mentirait sur
    le rayon d'enroulement, et c'est le rayon qui porte tout l'effort.

    Ordre de grandeur à ne jamais laisser dériver (§6.2) : ``D_drum >= 20 à 30 ·
    d_cable``, sinon le câble est sur-contraint en flexion. Non vérifié ici.

    `[ILLUSTRATIF]` Défauts de maquette, non normatifs.
    """
    k_spire = 0.9  # [F] empilement
    if flange_diameter is None:
        flange_diameter = drum_diameter + 2.0 * n_layers * wire_diameter * k_spire

    r_drum = drum_diameter / 2.0
    r_flange = flange_diameter / 2.0
    axle_diameter_eff = drum_diameter * 0.16
    z_axis = bed_height + max(r_flange * 0.92, drum_diameter * 0.9)

    # --- berceau (bed) : caisson sur le pont
    bed = Box(bed_length, bed_width, bed_height, align=(Align.CENTER, Align.CENTER, Align.MIN))
    try:
        bed = fillet(bed.edges().filter_by(Axis.Z), min(1.5, bed_width * 0.12))
    except Exception:
        pass

    body = bed

    # --- deux paliers supportant l'axe du tambour : ils englobent l'axe sous le
    # tambour et sont solidaires de la plaque de fond du berceau
    bearing_x = drum_length * 0.5 - bearing_width / 2.0 - flange_thickness
    for sx in (-1, 1):
        brg = Box(
            bearing_width,
            drum_diameter * 0.62,
            z_axis - bed_height + axle_diameter_eff,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        try:
            brg = fillet(brg.edges().filter_by(Axis.X), min(2.0, bearing_width * 0.35))
        except Exception:
            pass
        body = body + Pos(sx * bearing_x, 0, bed_height) * brg

    # --- tambour : axe X
    drum = (
        Pos(0, 0, z_axis)
        * Rot(0, 90, 0)
        * Cylinder(r_drum, drum_length, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    )
    body = body + drum

    # --- joues (flanges) aux deux extrémités du tambour
    for sx in (-1, 1):
        fl = (
            Pos(sx * (drum_length / 2.0 - flange_thickness / 2.0), 0, z_axis)
            * Rot(0, 90, 0)
            * Cylinder(r_flange, flange_thickness)
        )
        body = body + fl

    # --- spires réelles : n_layers couches de câble enroulées sur le tambour.
    # Le rayon de ligne de centre est pris *à l'intérieur* du rayon de fût
    # (r_wind = r_drum + wire/2 sur la première couche) pour que la spire morde
    # réellement le tambour : à rayon exactement tangent, l'union booléenne ne
    # trouve aucune intersection et la spire devient un solide séparé.
    if n_layers > 0 and wire_diameter > 0:
        for layer in range(n_layers):
            r_wind = r_drum + wire_diameter * (layer + 0.5) * 0.75
            coil = (
                Pos(0, 0, z_axis)
                * Rot(0, 90, 0)
                * bd.Torus(
                    r_wind,
                    wire_diameter / 2.0,
                    align=(Align.CENTER, Align.CENTER, Align.CENTER),
                )
            )
            body = body + coil

    # --- axe traversant
    axle = (
        Pos(0, 0, z_axis)
        * Rot(0, 90, 0)
        * Cylinder(axle_diameter_eff / 2.0, bed_length * 0.92)
    )
    body = body + axle

    # --- réducteur / volant de frein, à une extrémité
    gear = (
        Pos(-(bed_length / 2.0 - gear_thickness / 2.0 - 1.0), 0, z_axis)
        * Rot(0, 90, 0)
        * Cylinder(gear_diameter / 2.0, gear_thickness)
    )
    body = body + gear
    # les dents, suggérées par des encoches périphériques
    n_teeth = 16
    for i in range(n_teeth):
        a = 360.0 * i / n_teeth
        notch = (
            Pos(-(bed_length / 2.0 - gear_thickness / 2.0 - 1.0), 0, z_axis)
            * Rot(0, 90, 0)
            * Rot(0, 0, a)
            * Pos(gear_diameter / 2.0, 0, 0)
            * Box(
                gear_thickness * 0.7,
                gear_diameter * 0.075,
                gear_diameter * 0.075,
                align=(Align.CENTER, Align.CENTER, Align.CENTER),
            )
        )
        body = body - notch

    # --- boulonnerie du berceau
    if n_bolts >= 2 and bolt_diameter > 0:
        holes = []
        bx = bed_length / 2.0 - bed_width * 0.14
        by = bed_width / 2.0 - bed_width * 0.14
        for sx in (-1, 1):
            for sy in (-1, 1):
                holes.append(
                    Pos(sx * bx, sy * by, bed_height + 1.0)
                    * Cylinder(bolt_diameter / 2.0, bed_height + 4.0)
                )
        if holes:
            body = body - holes

    lab = label or part_label(
        "WIN", "AV", "C", "Q2", 1, f"{drum_diameter * 10:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._d_flange_derive = flange_diameter
    result._rail = r_flange
    return result



# ---------------------------------------------------------------------------
# 11 — stoppeur de chaîne
# ---------------------------------------------------------------------------


# --- Le calibre de chaîne : une ENTRÉE, pas une constante -------------------
#
# Tout le stoppeur se déduit du calibre de chaîne `d_c`. Exposer `d_c` et dériver
# le reste est la doctrine du §2.4 et du §6.1 : une pièce paramétrée par sa
# longueur ne s'insère jamais dans une empreinte ; une pièce paramétrée par son
# calibre, si.
#
# ORIGINE DU CALIBRE — TABLE DE CLASSE LUE, PUIS CORRIGÉE
# ------------------------------------------------------
# Le calibre n'est plus un ordre de grandeur. Il vient de **IACS UR A1 Rev.8
# (juin 2023), Table 1 « Anchoring equipment », page 7 sur 18**, ligne
# **EN 8400–8900**, qui encadre l'EN de ce navire (≈ 8 500) sans interpolation :
#
#   nombre d'ancres        2
#   masse par ancre        26 000 kg
#   longueur totale        770 m   (soit ~385 m par chaîne, A1.2.2)
#   calibre Grade 2        142 mm
#   calibre Grade 3        127 mm
#
# On retient **127 mm Grade 3** : c'est la chaîne la plus légère à tenue égale et
# celle que prennent effectivement les grands porte-conteneurs.
#
# CE QUI A CHANGÉ, ET POURQUOI C'EST IMPORTANT
# -------------------------------------------
# Les deux recherches précédentes annonçaient « ~100 mm, qualité U2 ou U3 »
# comme ordre de grandeur. Les deux se trompaient, et sur le nombre et sur la
# notation :
#
#  - le calibre réel est 127 mm, pas 100 (27 % d'écart, et le diamètre entre au
#    carré dans le pas et dans les sections de passage) ;
#  - **« U2 / U3 » n'existe pas dans UR A1** : les chaînes `U2`, `U3`, `R2`, `R3`
#    apparaissent ZÉRO fois dans le document. UR A1 nomme Grade 1 / 2 / 3
#    (Table 3, page 14). La notation U2/U3 appartient à une autre famille
#    normative. Écrire « U3 » dans un rapport aurait été une référence fausse.
#
# La leçon de méthode vaut d'être écrite : deux agents indépendants avaient
# convergé sur le même chiffre faux, avec la même réserve honnête — et la
# convergence ne valait rien, parce qu'aucun des deux n'avait ouvert de document.
# Un seul agent avec le PDF a tranché. L'honnêteté sur une valeur non vérifiée ne
# dispense pas d'aller la vérifier.
#
# Le col. 5 (Mild steel Grade 1) est VIDE à partir de la ligne EN 6100–6500, sans
# note explicative dans le document : le tableau n'offre plus que Grade 2 et 3.
CALIBRE_CHAINE_NOMINAL_MM = 127.0
CALIBRE_CHAINE_STATUT = (
    "[A] IACS UR A1 Rev.8 (2023) Table 1 p.7, ligne EN 8400–8900, Grade 3"
)
# Le calibre Grade 2 pour le même EN, conservé parce que le choix de qualité est
# une décision de projet, pas une donnée : 142 mm Grade 2 tient autant que
# 127 mm Grade 3 et pèse plus lourd.
CALIBRE_CHAINE_GRADE2_MM = 142.0
MASSE_ANCRE_PAR_ANCRE_KG = 26000.0
LONGUEUR_CHAINE_TOTALE_M = 770.0
NOMBRE_ANCRES = 2

# --- Charge de rupture de la chaîne, et capacité du stoppeur -----------------
#
# UR A1 Rev.8, **Table 4, page 15**, donne la formule analytique :
#
#     BL₁ = 9,80665·10⁻³ · [d²·(44 − 0,08·d)]   kN        (d en mm)
#
# et les dérivées BL₂ = 1,4·BL₁, BL₃ = 2·BL₁, PL₁ = 0,7·BL₁.
#
# La capacité du stoppeur, elle, ne vient pas d'UR A1 mais des règles de société.
# **Bureau Veritas NR626 « Anchor Windlasses and Chain Stoppers », éd. avril 2025,
# §[2.7.1], page 5** :
#
#     « Where a chain stopper is fitted, it is to be able to withstand a pull of
#       80% of the breaking load of the chain, without any permanent deformation
#       of the stressed parts. »
#
# C'est donc 80 % de la charge de RUPTURE, pas de l'épreuve — et c'est un critère
# de NON-DÉFORMATION PERMANENTE, donc un dimensionnement à la limite d'élasticité,
# pas à la rupture. Le facteur 0,8 ne doit jamais être lu comme une marge.
#
# BV NR467 Pt B Ch 12 Sec 4 §[2.6.1] p.553 confirme l'implantation : le stoppeur
# se place **entre le guindeau et l'écubier** — c'est là que le plan d'amarrage le
# met effectivement.
#
# Les autres sociétés (DNV, ABS, LR, ClassNK, RINA) n'ont pas pu être ouvertes :
# rien n'établit que leur coefficient soit aussi 80 %. `[NV]` pour elles.
BL1_COEFFICIENT = 9.80665e-3
STOPPEUR_FRACTION_BL = 0.80
STOPPEUR_FRACTION_SOURCE = (
    "[A] BV NR626 éd. avril 2025 §[2.7.1] p.5 (80 % de la charge de rupture)"
)


def chain_breaking_load_kN(chain_calibre_mm: float) -> float:
    """Charge de rupture BL₁ d'une chaîne à étai — UR A1 Rev.8 Table 4, p.15.

    ``BL₁ = 9,80665·10⁻³ · [d²·(44 − 0,08·d)]`` kN, ``d`` en mm.

    Le domaine de validité de la formule tient dans le facteur ``(44 − 0,08·d)``,
    qui s'annule à ``d = 550 mm`` : au-delà, la formule ne veut plus rien dire et
    on refuse plutôt que de rendre un nombre négatif.
    """
    if chain_calibre_mm <= 0:
        raise ValueError("chain_calibre_mm doit être strictement positif")
    if chain_calibre_mm >= 550.0:
        raise ValueError(
            "formule UR A1 hors domaine : le facteur (44 − 0,08·d) est négatif "
            "pour d >= 550 mm"
        )
    d = chain_calibre_mm
    return BL1_COEFFICIENT * (d * d * (44.0 - 0.08 * d))


def chain_stopper_capacity_kN(chain_calibre_mm: float) -> float:
    """Charge que le stoppeur doit reprendre sans déformation permanente.

    ``0,80 · BL₁`` — BV NR626 §[2.7.1]. Pour 127 mm Grade 3 : **4 282 kN**.
    """
    return STOPPEUR_FRACTION_BL * chain_breaking_load_kN(chain_calibre_mm)

# Ratios de fabrication, sans dimension, appliqués au calibre. Enveloppe d'un
# stoppeur à rouleau soudé sur le pont avant, d'après l'ordre de grandeur relevé
# (1,6–2,2 m de long, 0,8–1,1 m de large, 0,6–0,9 m de haut pour d_c ≈ 100 mm) :
STOPPEUR_LONGUEUR_RATIO = 19.0   # 1 900 mm pour d_c = 100
STOPPEUR_LARGEUR_RATIO = 9.5     #   950 mm
STOPPEUR_HAUTEUR_RATIO = 7.5     #   750 mm


def chain_stopper(
    chain_calibre: float = CALIBRE_CHAINE_NOMINAL_MM,
    *,
    label: str | None = None,
) -> bd.Part:
    """Stoppeur de chaîne — reprend l'effort d'ancre pour que le guindeau ne
    travaille jamais en maintien (§2.4).

    Anatomie : un corps à deux joues parallèles, un passage de chaîne entre elles
    (largeur dérivée du calibre), un rouleau en travers du passage sur lequel le
    maillon s'appuie, et un socle boulonné au pont. Le cliquet à proprement parler
    n'est pas modélisé : il faudrait l'articulation, et une pièce articulée n'est
    pas un solide unique — elle sortirait du contrat `Compound` du catalogue.

    Toutes les dimensions dérivent du calibre. Aucune n'est une cote de
    catalogue : ce sont des RATIOS de fabrication appliqués à `chain_calibre`,
    choisis pour retrouver l'enveloppe observée à d_c ≈ 100 mm. La forme est
    plausible ; les valeurs ne sont pas normatives.

    **Le calibre est sourcé** : UR A1 Rev.8 Table 1, page 7 (voir
    ``CALIBRE_CHAINE_STATUT``). **La capacité de retenue est calculée** :
    ``0,80 · BL₁``, avec ``BL₁`` d'UR A1 Table 4 et le coefficient de
    BV NR626 §[2.7.1]. La pièce expose ``_capacite_retenue_kN`` et
    ``_capacite_source``.

    Ce qui n'est PAS modélisé : la vérification mécanique de la pièce
    elle-même. Les ratios de fabrication donnent une FORME plausible ; ils ne
    démontrent pas que cette forme tient 4 282 kN. C'est un calcul de structure,
    pas de géométrie, et il n'a pas été fait.
    """
    if chain_calibre <= 0:
        raise ValueError("chain_calibre doit être strictement positif")

    # `chain_calibre` est exprimé en millimètres RÉELS : c'est ainsi qu'on parle
    # d'une chaîne de 100 mm. Les autres pièces de ce fichier sont au 1:10 du
    # réel, donc on convertit ici, une fois, explicitement.
    #
    # Sans cette conversion, un calibre de 100 mm produisait une pièce de 1 900 mm
    # de long au catalogue — soit 19 m au réel, la taille d'un immeuble. Le défaut
    # a été vu à la mesure, pas au raisonnement.
    dc = chain_calibre * UNITE_CATALOGUE
    length = dc * STOPPEUR_LONGUEUR_RATIO
    width = dc * STOPPEUR_LARGEUR_RATIO
    height = dc * STOPPEUR_HAUTEUR_RATIO

    # Socle : tôle épaisse boulonnée au pont.
    socle_t = dc * 0.55
    socle = Box(length, width, socle_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
    try:
        socle = fillet(socle.edges().filter_by(Axis.Z), dc * 0.25)
    except Exception:  # congé trop grand pour l'arête : on garde la tôle brute
        pass

    # Les deux joues, écartées d'un passage légèrement supérieur au calibre pour
    # que le maillon pivote sans coincer.
    passage = dc * 1.35
    joue_t = dc * 0.42
    joue_h = height - socle_t
    joue_y = passage / 2.0 + joue_t / 2.0
    joues = [
        Pos(0, s * joue_y, socle_t + joue_h / 2.0)
        * Box(length, joue_t, joue_h, align=(Align.CENTER, Align.CENTER, Align.CENTER))
        for s in (-1, 1)
    ]

    # Rouleau en travers du passage : le maillon s'y appuie. Son axe est Y, donc
    # il tourne dans le plan du passage — c'est lui qui reprend l'effort.
    r_rouleau = dc * 0.95
    rouleau = (
        Pos(0, 0, socle_t + r_rouleau * 0.9)
        * Rot(90, 0, 0)
        * Cylinder(r_rouleau, passage * 1.02)
    )

    body = socle + joues[0] + joues[1] + rouleau

    # Goussets d'âme : deux raidisseurs qui reportent l'effort du rouleau vers le
    # socle. Sans eux, les joues sont des consoles libres et la pièce n'a pas de
    # chemin de charge crédible.
    gousset_t = dc * 0.30
    gousset = (
        Pos(-length * 0.30, 0, socle_t + joue_h * 0.45)
        * Box(gousset_t, passage * 0.92, joue_h * 0.9, align=(Align.CENTER, Align.CENTER, Align.CENTER))
    )
    body = body + gousset

    # `STO` : `STP` appartient déjà à `chain_link`. Voir CLASSE_CAO dans
    # mooring_arrangement.py, où la même distinction est appliquée.
    lab = label or part_label(
        "STO", "AV", "C", "Q1", 1, f"{chain_calibre:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    # Propriétés exportées : l'aval doit pouvoir lire le calibre ET son statut.
    # On réexporte le calibre en mm RÉELS, pas en mm de catalogue : c'est la
    # valeur que l'aval peut comparer à une table de classe.
    result._calibre_mm = chain_calibre
    result._calibre_statut = CALIBRE_CHAINE_STATUT
    result._pas_chaine = chain_calibre * 4.0  # pas ≈ 4 × calibre, chaîne à étai
    # La capacité de retenue n'est plus une lacune : elle est CALCULÉE, à partir
    # d'une formule d'UR A1 et d'un coefficient de société de classe, tous deux lus.
    result._BL1_kN = chain_breaking_load_kN(chain_calibre)
    result._capacite_retenue_kN = chain_stopper_capacity_kN(chain_calibre)
    result._capacite_source = STOPPEUR_FRACTION_SOURCE
    return result


# ---------------------------------------------------------------------------
# 12 — écubier (hawse pipe)
# ---------------------------------------------------------------------------


# --- Géométrie de l'écubier, et ce qui est vérifié ---------------------------
#
# L'écubier conduit la chaîne d'ancre de la sortie de coque jusqu'au pont, en
# traversant l'étrave. Trois grandeurs le caractérisent, et elles n'ont PAS le
# même statut de preuve :
#
#  1. **Alésage ≈ 6 à 10 fois le calibre**, et à la coque il est franchement plus
#     large que la chaîne pour que le maillon puisse pivoter et qu'un revêtement
#     (liner) en fonte ou en acier moulé trouve sa place. `[B]` pratique établie.
#     Le ratio exact par règle de classe n'a pas été vérifié : `[NV]`.
#  2. **Inclinaison 30° à 45° par rapport à la verticale.** `[B]` pratique.
#  3. **Bouche évasée (bell mouth) à la coque, obturateur sur le pont.** `[B]`
#     pratique. La fermeture étanche en mer se fait par une porte ou un volet.
#
# Aucune de ces trois n'a de source normative ouverte en session. Elles sont donc
# des RATIOS de fabrication, marqués comme tels, et la pièce exporte son statut.
# Ce n'est pas de la fausse précision : c'est la forme correcte avec un degré de
# confiance explicite.
ECUBIER_ALEsage_RATIO_MIN = 6.0    # alésage / calibre, borne basse
ECUBIER_ALEsage_RATIO_MAX = 10.0   # borne haute
ECUBIER_ALEsage_RATIO = 8.0        # valeur retenue, au milieu de la fourchette
ECUBIER_INCLINAISON_DEG = 35.0     # par rapport à la verticale, dans [30, 45]
# Longueur développée : 4 à 7 m au réel pour 100 mm de calibre, donc 40 à 70 fois
# le calibre. J'ai d'abord mis 55 au titre de « longueur / calibre » sans séparer
# les échelles : la pièce sortait à 5 500 mm au catalogue, soit 55 m au réel —
# dix fois un écubier. Le ratio est le bon, appliqué au calibre RÉEL puis
# converti, ce que fait `hawse_pipe` ; garder cette constante à 45 (milieu de
# 40–70, borne basse privilégiée) donne 4,5 m réels, dans la fourchette.
ECUBIER_LONGUEUR_RATIO = 45.0      # longueur développée / calibre (réel)
ECUBIER_STATUT = "[B] pratique établie — ratio exact par règle de classe non vérifié"


def hawse_pipe(
    chain_calibre: float = CALIBRE_CHAINE_NOMINAL_MM,
    inclination_deg: float = ECUBIER_INCLINAISON_DEG,
    *,
    label: str | None = None,
) -> bd.Part:
    """Écubier — conduit de chaîne de la coque au pont, avec bouche évasée.

    Le paramètre est le **calibre de chaîne**, comme pour le stoppeur : la
    conduite doit être dimensionnée par ce qui la traverse, pas par sa propre
    longueur.

    Anatomie modélisée : un tube incliné, une **bouche évasée** à l'extrémité
    basse (côté coque) obtenue par un cône, une bride de fixation au pont à
    l'extrémité haute, et un **renfort de coque** — une plaque inclinée qui
    représente la tôle traversée. Le volet d'obturation n'est pas modélisé : une
    pièce articulée n'est pas un solide unique et sortirait du contrat
    ``Compound`` du catalogue, comme le cliquet du stoppeur.

    ``inclination_deg`` est mesuré par rapport à la VERTICALE. La valeur par
    défaut est au milieu de la fourchette de pratique (30°–45°), pas une cote.

    `[B]` Ratios de fabrication, non normatifs. Voir ``ECUBIER_STATUT``.
    """
    if chain_calibre <= 0:
        raise ValueError("chain_calibre doit être strictement positif")
    if not (0.0 < inclination_deg < 90.0):
        raise ValueError("inclination_deg doit être dans ]0, 90[")

    # Calibre réel -> catalogue : conversion unique et explicite, comme pour le
    # stoppeur. L'oublier produit une pièce de plusieurs mètres au catalogue.
    dc = chain_calibre * UNITE_CATALOGUE

    bore = dc * ECUBIER_ALEsage_RATIO
    wall = dc * 0.55
    # La longueur se déduit du calibre RÉEL, puis se ramène au catalogue. Écrire
    # `dc * RATIO` ici donnerait un dixième de la longueur voulue (voir la note
    # sur ECUBIER_LONGUEUR_RATIO).
    length = chain_calibre * ECUBIER_LONGUEUR_RATIO * UNITE_CATALOGUE

    # Tube : cylindre creux, axe Z avant inclinaison.
    outer = Cylinder(bore / 2.0 + wall, length, align=(Align.CENTER, Align.CENTER, Align.MIN))
    inner = Cylinder(bore / 2.0, length * 1.02, align=(Align.CENTER, Align.CENTER, Align.MIN))
    tube = outer - inner

    # Bouche évasée côté coque : un cône qui épanouit l'alésage. Le congé serait
    # plus fidèle mais un cône se recoud sans risque de tangence (règle du noyau,
    # §6.5 : la tangence est l'ennemi).
    bell_h = dc * 3.0
    bell_r = bore / 2.0 + wall + dc * 2.2
    bell = (
        Pos(0, 0, -bell_h * 0.5)
        * Cone(bell_r, bore / 2.0 + wall, bell_h, align=(Align.CENTER, Align.CENTER, Align.MIN))
    )
    body = tube + bell
    # On évide la bouche pour que l'alésage la traverse aussi.
    body = body - (
        Pos(0, 0, -bell_h * 0.6)
        * Cone(bell_r - wall, bore / 2.0, bell_h * 1.2, align=(Align.CENTER, Align.CENTER, Align.MIN))
    )

    # Bride au pont : une couronne plate, percée de l'alésage.
    flange_t = dc * 0.85
    flange_r = bore / 2.0 + wall + dc * 1.6
    flange = Pos(0, 0, length - flange_t) * Cylinder(
        flange_r, flange_t, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )
    body = body + flange
    body = body - Cylinder(
        bore / 2.0, length + dc, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )

    # Renfort de coque : la tôle traversée, représentée par une plaque inclinée.
    #
    # C'est une PLAQUE, pas un pavé : elle n'a de l'étendue que dans le plan de la
    # coque (X et Z de la plaque), avec une épaisseur faible selon Y. J'avais
    # d'abord fait un cube de côté `bore + ...` — logique pour un renfort local,
    # absurde pour une tôle, et l'inclinaison projetait ce cube sur l'axe Y, d'où
    # un écubier de 3,7 m de large au réel. Une coque n'a pas 3,7 m d'épaisseur.
    shell_t = dc * 0.9
    shell_half = bore / 2.0 + wall + dc * 4.0
    shell = Box(
        2.0 * shell_half,
        shell_t,
        2.0 * shell_half,
        align=(Align.CENTER, Align.CENTER, Align.CENTER),
    )
    shell = Pos(0, 0, dc * 2.0) * shell
    body = body + shell
    body = body - Cylinder(
        bore / 2.0, length + dc * 2, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )

    # Inclinaison finale. On incline autour de X, puis on recale le point bas en
    # Z = 0 pour respecter la convention du catalogue (toutes les pièces posées
    # sur Z = 0, voir mooring_arrangement.py).
    body = Rot(inclination_deg, 0, 0) * body
    bb = body.bounding_box()
    body = Pos(-bb.min.X, -bb.min.Y, -bb.min.Z) * body

    lab = label or part_label(
        "ECU", "AV", "C", "Q1", 1, f"{chain_calibre:.0f}".zfill(3), "R01"
    )
    result = _finish(body, lab)
    result._calibre_mm = chain_calibre
    result._alesage_mm = bore / UNITE_CATALOGUE
    result._inclinaison_deg = inclination_deg
    result._statut = ECUBIER_STATUT
    return result

# ---------------------------------------------------------------------------
# Catalogue : (nom, fonction) pour build_all.py
# ---------------------------------------------------------------------------

ALL_PARTS = (
    ("double_bitt", double_bitt),
    ("single_bitt", single_bitt),
    ("panama_chock", panama_chock),
    ("roller_fairlead", roller_fairlead),
    ("bollard_quay", bollard_quay),
    ("fender_cylindrical", fender_cylindrical),
    ("fender_cone", fender_cone),
    ("chain_link", chain_link),
    ("anchor_stockless", anchor_stockless),
    ("mooring_winch", mooring_winch),
    ("chain_stopper", chain_stopper),
    ("hawse_pipe", hawse_pipe),
)


if __name__ == "__main__":  # smoke test rapide, un par un
    for name, fn in ALL_PARTS:
        try:
            p = fn()
            print(f"{name:22s} OK  valid={p.is_valid}  vol={p.volume:12.3f} mm3")
        except Exception as exc:  # noqa: BLE001
            print(f"{name:22s} FAIL {type(exc).__name__}: {exc}")
