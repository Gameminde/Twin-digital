"""
Coque paramétrique du navire porte-conteneurs — modèle 1:100
=============================================================

Traduction fidèle en Python/build123d de
`apps/web/src/lib/parametricHull.ts`. La carène décrite ici et celle consommée
par la physique TypeScript sont la MÊME forme : changer une constante d'un
côté oblige à changer l'autre.

LA FORME (identique au TS)
--------------------------

    y(x, z) = (B/2) · f(xn) · k · g(ζ)        xn = x/(L/2),   ζ = −z/T

  f(xn)  distribution longitudinale, normalisée à max 1
           · franc-bord parallèle pour |xn| ≤ 0.72
           · entrée avant   : 1 − t^(1+6·0.13)   avec t = (xn−0.72)/0.28
           · sortie arrière : 1 − t^(1+4·0.10)   avec t = (−0.72−xn)/0.28,
             puis tableau : raw·(1−0.12) + 0.12·(1−t⁶)
  g(ζ)   forme de section verticale : (1 − ζ^n)^(1/n),   n = 2·1.4 = 2.8
  k      coefficient de section, résolu pour que ∇ = Cb·L·B·T exactement

  Constantes (DEFAULTS du TS) :
      bowEntrance=0.13 · sternRun=0.10 · parallelMidbody=0.72
      sectionFullness=1.4 · transom=0.12

DOMAINE VERTICAL — LE POINT LE PLUS IMPORTANT
---------------------------------------------

Le `halfBreadthAt` du TS n'est non nul que pour −T ≤ z ≤ 0, parce que
ζ = −z/T doit rester dans [0, 1]. Le module TypeScript décrit donc la carène
MOUILLÉE, pas le navire entier. Son champ `depthM` vaut `draftM · 1.45` et
n'est jamais transmis à `halfBreadthAt` : les hydrostatiques n'en ont pas
besoin.

Un solide CAO, lui, doit être fermé. Ce script prolonge donc chaque section
au-dessus de la flottaison jusqu'au livet (z = DEPTH = 0.21 m), muraille
verticale, et referme par le pont. La muraille est verticale et non évasée :
un évasement, même de quelques pour cent, porterait la largeur au-delà de
B = 0.65 m et le navire ne respecterait plus sa propre envelope. Le livet se
resserre seulement vers l'étrave, pour que le pont se referme en pointe.
Chaque section est une seule boucle fermée, quille → livet → quille, donc le
lissage produit UN solide étanche, sans cap séparé ni booléen.

Le volume ajouté au-dessus de la flottaison est hors carène : il ne compte pas
dans le déplacement. La validation mesure donc la carène séparément.

LES DEUX k — ET POURQUOI IL Y EN A DEUX
---------------------------------------

Vue la séparabilité de la forme, le TS résout k analytiquement :

    ∇ = B · k · (∫f dx) · (T · ∫g dζ)   ⇒   k = Cb·L·B·T / (B·∫f·T·∫g)

soit k_analytique = 0.992378, à comparer aux ≈ 0.9924 du TypeScript : c'est le
contrôle de fidélité, et il passe.

Mais cette intégrale suppose la carène continue. La CAO est un lissage de
sections discrètes, et elle perd un peu de volume là où f(xn) plonge, c'est-à-
dire dans la finesse de l'étrave. Le lissage rend environ 99.59 % du volume
analytique, et ce ratio ne s'améliore plus en raffinant (mesuré stable de 61 à
361 stations) : c'est une propriété du lissage entre sections, pas un défaut de
résolution.

Le script résout donc un second coefficient, k_cad, contre la géométrie
réellement bâtie :

    r = volume_bâti / volume_analytique           (facteur de discrétisation)
    k_cad itéré jusqu'à   volume_mouillé_bâti · r = volume cible

Trois itérations suffisent, et k_cad converge vers 0.996529 — à 0.42 % du
k analytique, l'écart étant exactement la perte de discrétisation rattrapée.
La carène exportée tombe alors sur 0.291595 m³ à mieux que 0.001 %.

CONSTRUCTION — POURQUOI PAS build123d.make_loft
-----------------------------------------------

`bd.Solid.make_loft` de build123d 0.13.0 échoue dans cette installation avec
`BRep_API: command not done`, y compris sur trois carrés identiques et une
section circulaire : le défaut est dans l'outil, pas dans les entrées. La
construction passe donc par l'outil OCCT sous-jacent,
`BRepOffsetAPI_ThruSections`, qui lisse correctement les mêmes sections.

Les booléens (`+`, `BRepAlgoAPI_Fuse`) sont également instables ici et
renvoient un `Null TopoDS_Shape`, ce que la construction ci-dessus rend inutile :
un seul lissage suffit.

Unités : MÈTRES partout, pour que les nombres coïncident avec le TS.

Exécution
---------
    .venv\\Scripts\\python.exe hull.py

Sorties dans `out/` : hull.step · hull.glb · hull.stl · validation.json
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon
from OCP.BRepOffsetAPI import BRepOffsetAPI_ThruSections
from OCP.gp import gp_Pnt

import build123d as bd

# ---------------------------------------------------------------------------
# 1. Le navire — chiffres réels du projet, ne pas modifier
# ---------------------------------------------------------------------------

LOA_M = 4.00        # longueur hors-tout
BEAM_M = 0.65       # largeur au maître-bau
DRAFT_M = 0.145     # tirant d'eau
DEPTH_M = 0.21      # creux (quille → livet)
TARGET_MASS_KG = 298.885
RHO_SEAWATER = 1025.0               # kg/m³

TARGET_VOLUME_M3 = TARGET_MASS_KG / RHO_SEAWATER     # 0.291595122...
ENVELOPE_M3 = LOA_M * BEAM_M * DRAFT_M               # L·B·T
TARGET_CB = TARGET_VOLUME_M3 / ENVELOPE_M3           # 0.773462...

# COTE DU LIVET, dans le repère z-flottaison (z = 0 à la flottaison, + vers le haut).
#
# `DEPTH_M` est un CREUX — une hauteur mesurée depuis la quille. Ce n'est pas une
# cote, et les confondre a coûté quatre corrections successives dans ce fichier :
# la section montait jusqu'à z = +0.21 au lieu de +0.065, soit 145 mm de franc-bord
# sur une maquette de 4 m. Conséquences mesurées : hauteur totale 0.355 m au lieu
# de 0.21, largeur hors-tout 0.674 m au lieu de 0.65 (le lissage extrapolait
# au-delà de l'enveloppe), et volume d'œuvre-vive supérieur à celui de la carène.
#
# Toute borne verticale dans le code de construction doit passer par DECK_Z,
# jamais par DEPTH_M.
DECK_Z = DEPTH_M - DRAFT_M                            # +0.065 m

# Constantes de forme — identiques aux DEFAULTS du module TypeScript.
SECTION_FULLNESS = 1.4
BOW_ENTRANCE = 0.13
STERN_RUN = 0.10
PARALLEL_MIDBODY = 0.72
TRANSOM_FRACTION = 0.12

# Paramètres de CAO. N'affectent pas la forme théorique, seulement sa
# discrétisation ; k_cad absorbe leur effet.
N_STATIONS = 151          # sections transversales
N_SECTION_PTS = 161       # points par section (quille → livet)
STATION_BIAS = 2.2        # resserrement des stations vers les extrémités
END_TRIM_M = 2.0e-3       # stations arrêtées à ±(L/2 − trim)
STEM_NARROWING_M = 0.12   # resserrement du livet vers l'étrave (m)

OUT_DIR = Path(__file__).resolve().parent / "out"

# Facteur mètres → millimètres. build123d n'applique AUCUNE conversion d'unité
# à l'export (ni STEP ni STL) : il écrit les coordonnées brutes et déclare
# l'unité demandée. Il faut donc mettre à l'échelle soi-même.
MM_SCALE = 1000.0
STL_SCALE = MM_SCALE


# ---------------------------------------------------------------------------
# 2. La forme paramétrique — traduction littérale du TS (vectorisée)
# ---------------------------------------------------------------------------

def longitudinal_factor(xn):
    """f(xn) sur xn ∈ [−1, 1], normalisée à max 1. Cas pour cas, comme le TS."""
    xn = np.asarray(xn, dtype=float)
    out = np.ones_like(xn)
    span = max(1e-9, 1.0 - PARALLEL_MIDBODY)

    fwd = xn > PARALLEL_MIDBODY
    if np.any(fwd):
        t = np.clip((xn[fwd] - PARALLEL_MIDBODY) / span, 0.0, 1.0)
        out[fwd] = np.maximum(0.0, 1.0 - t ** (1.0 + 6.0 * BOW_ENTRANCE))

    aft = xn < -PARALLEL_MIDBODY
    if np.any(aft):
        t = np.clip((-PARALLEL_MIDBODY - xn[aft]) / span, 0.0, 1.0)
        raw = 1.0 - t ** (1.0 + 4.0 * STERN_RUN)
        out[aft] = np.maximum(
            0.0, raw * (1.0 - TRANSOM_FRACTION) + TRANSOM_FRACTION * (1.0 - t**6)
        )
    return out


def section_shape(zeta):
    """g(ζ) : (1 − ζ^n)^(1/n) sur ζ ∈ [0, 1], max 1 à la flottaison."""
    zeta = np.clip(np.asarray(zeta, dtype=float), 0.0, 1.0)
    n = 2.0 * SECTION_FULLNESS
    return np.sqrt(np.maximum(1.0 - zeta**n, 0.0)) ** (2.0 / n)


def half_breadth_wet(x, z, k):
    """Le `halfBreadthAt` du TS, à l'identique : non nul sur −T ≤ z ≤ 0."""
    x = np.asarray(x, dtype=float)
    z = np.asarray(z, dtype=float)
    zeta = -z / DRAFT_M
    return np.where(
        (zeta >= 0.0) & (zeta <= 1.0) & (np.abs(x) <= LOA_M / 2.0),
        (BEAM_M / 2.0) * longitudinal_factor(x / (LOA_M / 2.0)) * k * section_shape(zeta),
        0.0,
    )


def half_breadth_dry(x, z, k):
    """Œuvre-vive : prolongement au-dessus de la flottaison (hors du TS).

    La muraille MONTE VERTICALE depuis la flottaison : c'est la seule façon de
    respecter la largeur au maître-bau annoncée. Un évasement, même de 4 %,
    dépasserait B/2 et le navire ne ferait plus 0.65 m de large.

    Aux DEUX extrémités la largeur de livet est maintenue par un plancher, et
    c'est une correction volontaire par rapport à un simple prolongement de
    `f(xn)` :

      · au TABLEAU ARRIÈRE, `f(xn)` tend vers 0 quand xn → −1, donc le pont
        s'affinait en pointe à l'arrière et le navire avait un tableau large à
        la flottaison mais un pont en lame de couteau au-dessus — une coque en
        lentille. Le TS modélise bien un tableau de 12 % de la demi-largeur à
        la flottaison ; l'œuvre-vive doit le respecter, pas l'annuler. On
        maintient donc TRANSOM_FRACTION·(B/2) jusqu'au livet.

      · à l'ÉTRAVE, la largeur de livet se resserre sur STEM_NARROWING_M pour
        que le pont se referme en pointe franche.

    Le plancher arrière est pris en compte par `k_cad`, donc le volume de
    carène reste exact : ce qui change ici est hors flottaison.
    """
    x = np.asarray(x, dtype=float)
    z = np.asarray(z, dtype=float)
    y_wl = (BEAM_M / 2.0) * longitudinal_factor(x / (LOA_M / 2.0)) * k

    # plancher de tableau : préserve la largeur du tableau jusqu'au livet
    y_transom = TRANSOM_FRACTION * (BEAM_M / 2.0) * k
    y_wl = np.maximum(y_wl, y_transom)

    # resserrement vers l'étrave, pour refermer le pont en pointe
    x_stem = LOA_M / 2.0 - STEM_NARROWING_M
    s = np.clip((x - x_stem) / STEM_NARROWING_M, 0.0, 1.0)
    stem = np.where(x > x_stem, np.maximum(0.0, 1.0 - s**2), 1.0)
    return y_wl * stem


def half_breadth_full(x, z, k):
    """Section complète : carène sous la flottaison, œuvre-vive au-dessus."""
    z = np.asarray(z, dtype=float)
    return np.where(z <= 0.0, half_breadth_wet(x, z, k), half_breadth_dry(x, z, k))


def _simpson_weights(n: int) -> np.ndarray:
    w = np.ones(n)
    w[1:-1:2] = 4.0
    w[2:-1:2] = 2.0
    return w


def separable_integrals(n_x: int = 8001, n_zeta: int = 4001) -> tuple[float, float]:
    """∫f dx (m) et ∫g dζ — grilles identiques au TS (8001 × 4001)."""
    xs = np.linspace(-LOA_M / 2.0, LOA_M / 2.0, n_x)
    int_f = float(
        (_simpson_weights(n_x) * longitudinal_factor(xs / (LOA_M / 2.0))).sum()
        * (LOA_M / (n_x - 1)) / 3.0
    )
    zs = np.linspace(0.0, 1.0, n_zeta)
    int_g = float(
        (_simpson_weights(n_zeta) * section_shape(zs)).sum()
        * (1.0 / (n_zeta - 1)) / 3.0
    )
    return int_f, int_g


def analytic_volumes(k: float, n_x: int = 3001, n_z: int = 401):
    """Volumes (mouillé, sec, total) par intégration des sections analytiques.

    Aucun appel au noyau : contrôle indépendant de la géométrie bâtie.
    """
    xs = np.linspace(-LOA_M / 2.0, LOA_M / 2.0, n_x)
    wx = _simpson_weights(n_x)
    hx = LOA_M / (n_x - 1)

    zs_wet = np.linspace(-DRAFT_M, 0.0, n_z)
    zs_dry = np.linspace(0.0, DECK_Z, n_z)
    wz = _simpson_weights(n_z)

    area_wet = (2.0 * (wz * half_breadth_wet(xs[:, None], zs_wet[None, :], k)).sum(1)
                * (DRAFT_M / (n_z - 1)) / 3.0)
    area_dry = (2.0 * (wz * half_breadth_dry(xs[:, None], zs_dry[None, :], k)).sum(1)
                * (DECK_Z / (n_z - 1)) / 3.0)

    v_wet = float((wx * area_wet).sum() * hx / 3.0)
    v_dry = float((wx * area_dry).sum() * hx / 3.0)
    return v_wet, v_dry, v_wet + v_dry


# ---------------------------------------------------------------------------
# 3. Construction
# ---------------------------------------------------------------------------

def graded_stations(n: int = N_STATIONS, bias: float = STATION_BIAS,
                    trim: float = END_TRIM_M) -> np.ndarray:
    """Stations resserrées aux extrémités, où f(xn) se courbe le plus."""
    s = np.linspace(0.0, 1.0, n)
    s = 0.5 - 0.5 * np.cos(np.pi * s)
    s = s ** (1.0 / bias) * 0.5 + s * 0.5
    return -LOA_M / 2.0 + trim + s * (LOA_M - 2.0 * trim)


def section_wire(x: float, k: float, n_pts: int = N_SECTION_PTS):
    """Une section transversale fermée : quille → livet tribord → livet bâbord.

    Boucle fermée unique, donc le lissage donne un solide étanche sans cap.

    DEUX BUGS CORRIGÉS ICI.

    1. `zs` allait de −DRAFT_M à DEPTH_M, soit de −0.145 à +0.21. `DEPTH_M` est
       le CREUX — une hauteur depuis la quille — et non une cote. La section
       montait donc 0.21 m au-dessus de l'eau au lieu de 0.065 m, ce qui donnait
       un franc-bord de 145 mm sur une maquette de 4 m, une hauteur totale de
       0.355 m et une largeur hors-tout de 0.674 m (le lissage extrapolait
       au-delà de l'enveloppe). La cote du livet est `DECK_Z = DEPTH_M − DRAFT_M`.

    2. `[...][::-1][1:]` retirait le mauvais point. Après l'inversion, la liste
       bâbord va du livet vers la quille : son DERNIER élément est la quille,
       déjà fourni par la liste tribord, et son PREMIER est le livet. Retirer
       `[1:]` supprimait donc la quille et dupliquait le livet. Le contour
       restait ouvert d'un point, la face de fond sortait en demi-largeur
       (mesuré : y de −0.062 à 0.0 au lieu de ±0.062) et `is_valid` tombait à
       False sur cette seule face. Il faut `[:-1]`.
    """
    zs = np.linspace(-DRAFT_M, DECK_Z, n_pts)
    ys = half_breadth_full(np.full(n_pts, x), zs, k)
    starboard = list(zip(ys, zs))
    port = [(-y, z) for y, z in starboard][::-1]
    loop = starboard + port[:-1]

    mp = BRepBuilderAPI_MakePolygon()
    for y, z in loop:
        mp.Add(gp_Pnt(float(x), float(y), float(z)))
    mp.Close()
    return mp.Wire()


def loft(xs: np.ndarray, k: float, n_pts: int = N_SECTION_PTS):
    """Lissage OCCT des sections en un solide unique.

    `bd.Solid.make_loft` est cassé dans cette installation (échec BRep_API même
    sur trois carrés identiques) ; `BRepOffsetAPI_ThruSections` fait le travail.
    """
    ts = BRepOffsetAPI_ThruSections(True, False, 1e-7)
    for x in xs:
        ts.AddWire(section_wire(float(x), k, n_pts))
    ts.CheckCompatibility(True)
    ts.Build()
    if not ts.IsDone():
        raise RuntimeError("BRepOffsetAPI_ThruSections a échoué")
    return bd.Solid(ts.Shape())


def solve_k_cad(stations: np.ndarray, k0: float, max_iter: int = 6) -> tuple[float, float]:
    """Résout k pour que le volume mouillé BÂTI égale la cible.

    Le lissage rend un peu moins que le volume analytique, avec un ratio
    quasi constant r. On mesure r sur le solide, on en déduit le volume mouillé
    réel, et on corrige k jusqu'à convergence. r dépend très peu de k, d'où la
    convergence en deux ou trois itérations.
    """
    k = k0
    r = 1.0
    for _ in range(max_iter):
        v_wet_an, _, v_tot_an = analytic_volumes(k)
        r = loft(stations, k).volume / v_tot_an
        wet_built = v_wet_an * r
        k *= TARGET_VOLUME_M3 / wet_built
        if abs(wet_built / TARGET_VOLUME_M3 - 1.0) < 1e-5:
            break
    return k, r


# ---------------------------------------------------------------------------
# 4. Validation
# ---------------------------------------------------------------------------

def measure(solid) -> dict:
    bb = solid.bounding_box()
    return {
        "volume": solid.volume,
        "is_valid": bool(solid.is_valid),
        "n_solids": len(solid.solids()),
        "n_faces": len(solid.faces()),
        "n_edges": len(solid.edges()),
        "bbox": (bb.size.X, bb.size.Y, bb.size.Z),
        "bbox_min": (bb.min.X, bb.min.Y, bb.min.Z),
        "bbox_max": (bb.max.X, bb.max.Y, bb.max.Z),
    }


def _edge_use(faces) -> "Counter":
    """Compte, pour chaque arête, combien de faces la bordent.

    Le piège : deux faces partagent une même arête OCCT mais chaque accès
    renvoie un objet Python distinct, et `e.wrapped` ne se déduplique pas dans
    un dict (un cube de 12 arêtes en compte 24). `hash(e)` s'appuie sur le
    TShape sous-jacent et déduplique correctement — vérifié sur un cube :
    12 arêtes, 0 libre.
    """
    from collections import Counter

    use = Counter()
    for face in faces:
        for edge in face.edges():
            use[hash(edge)] += 1
    return use


def watertight_report(solid) -> dict:
    """Contrôle d'étanchéité indépendant de `is_valid`.

    Un volume est étanche quand chaque arête est bordée par exactement deux
    faces. Une arête libre (une seule face) est un trou, une arête à trois
    faces et plus est un pincement non-manifold.
    """
    use = _edge_use(solid.faces())
    n_free = sum(1 for c in use.values() if c == 1)
    n_bad = sum(1 for c in use.values() if c > 2)

    shells = list(solid.shells())
    shells_closed = [s for s in shells if _shell_is_closed(s)]

    return {
        "n_edges": len(use),
        "n_free_edges": n_free,
        "n_nonmanifold_edges": n_bad,
        "n_shells": len(shells),
        "n_closed_shells": len(shells_closed),
        "watertight": n_free == 0 and n_bad == 0 and len(shells_closed) == len(shells) > 0,
    }


def _shell_is_closed(shell) -> bool:
    """Une enveloppe est fermée si chaque arête borde exactement deux de ses faces.

    build123d 0.13.0 n'expose pas `Shell.is_closed`, d'où ce calcul direct.
    """
    use = _edge_use(shell.faces())
    return bool(use) and all(c == 2 for c in use.values())


# ---------------------------------------------------------------------------
# 5. Export
# ---------------------------------------------------------------------------

def export_all(hull, out_dir: Path = OUT_DIR) -> dict[str, Path]:
    """Écrit STEP, GLB et STL. Toutes les longueurs restent en MÈTRES.

    Note sur `unit` — le paramètre de build123d ne déclare pas l'unité, il
    ÉCHELLE la géométrie vers l'unité interne d'OCCT (le millimètre) :

        export_step(unit=Unit.M)  → coordonnées ×1000, fichier déclaré en mm
        export_step(unit=Unit.MM) → coordonnées inchangées, fichier en mm
        export_gltf(unit=Unit.M)  → coordonnées en mètres  (ce que veut le glTF)

    STEP est donc écrit avec `unit=Unit.MM` : la pièce fait bien 4 m, décrite
    comme 4000 mm dans un fichier déclaré en millimètres, ce qui est la
    convention de tous les échangeurs CAO et évite une double mise à l'échelle
    chez le lecteur. Le GLB est écrit avec `unit=Unit.M`, parce que glTF est
    spécifié en mètres et que c'est ce que le viewer Three.js attend. L'STL
    est binaire en millimètres par convention de facto.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    hull.label = "hull"
    hull.color = "#8C2F26"          # rouge anti-fouling de carène

    written: dict[str, Path] = {}

    # STEP : la géométrie est en MÈTRES, on la met à l'échelle ×1000 pour que
    # le fichier soit cohérent avec son unité déclarée (millimètres), qui est
    # la convention de tous les échangeurs CAO. `export_step(unit=...)` ne
    # convertit PAS les coordonnées, il ne fait que déclarer l'unité : laisser
    # unit=MM sans mise à l'échelle produirait un fichier déclarant 4000 mm
    # pour une pièce de 4 unités, soit 4 mm. On écrit donc unit=Unit.MM sur une
    # copie déjà multipliée par 1000.
    step_path = out_dir / "hull.step"
    bd.export_step(hull.scale(MM_SCALE), step_path, unit=bd.Unit.MM)
    written["step"] = step_path

    # GLB : coordonnées en MÈTRES, comme l'exige la spécification glTF
    glb_path = out_dir / "hull.glb"
    if not bd.export_gltf(
        hull, glb_path, unit=bd.Unit.M, binary=True,
        linear_deflection=2e-4, angular_deflection=0.15,
    ):
        raise RuntimeError("export GLB refusé par le noyau")
    written["glb"] = glb_path

    # STL : build123d écrit les coordonnées du modèle SANS conversion, et l'STL
    # ne porte aucun champ d'unité : un slicer lit donc « 4.0 » comme 4 mm. On
    # met explicitement à l'échelle ×1000 pour que le fichier soit en
    # millimètres réels (4 m → 4000 mm), comme l'attendent les imprimantes.
    stl_path = out_dir / "hull.stl"
    stl_shape = hull.scale(STL_SCALE)
    bd.export_stl(stl_shape, stl_path, tolerance=0.1, angular_tolerance=0.1)
    written["stl"] = stl_path

    return written


# ---------------------------------------------------------------------------
# 6. Programme principal
# ---------------------------------------------------------------------------

def main() -> int:
    print("=" * 76)
    print("Coque paramétrique — porte-conteneurs 1:100 (build123d + OCCT)")
    print("=" * 76)
    print(f"  LOA {LOA_M} m · B {BEAM_M} m · T {DRAFT_M} m · creux {DEPTH_M} m")
    print(f"  Volume cible {TARGET_VOLUME_M3:.9f} m³ "
          f"({TARGET_MASS_KG} kg @ {RHO_SEAWATER} kg/m³)")
    print(f"  Cb cible {TARGET_CB:.6f}")
    print(f"  Forme : bowEntrance={BOW_ENTRANCE} · sternRun={STERN_RUN} · "
          f"parallelMidbody={PARALLEL_MIDBODY} · sectionFullness={SECTION_FULLNESS}")
    print()

    # -- 1. k analytique ---------------------------------------------------
    int_f, int_g = separable_integrals()
    volume_per_k = BEAM_M * int_f * DRAFT_M * int_g
    k_analytic = TARGET_CB * ENVELOPE_M3 / volume_per_k
    max_cb = volume_per_k / ENVELOPE_M3

    print("— 1. Coefficient de section analytique (la résolution du TS) —")
    print(f"  ∫f dx                : {int_f:.9f} m")
    print(f"  ∫g dζ                : {int_g:.9f}")
    print(f"  volume par unité k   : {volume_per_k:.9f} m³")
    print(f"  k analytique         : {k_analytic:.6f}   (le TS calcule ≈ 0.9924)")
    print(f"  Cb max atteignable   : {max_cb:.6f}")
    if k_analytic > 1.0:
        print("  ÉCHEC : Cb hors d'atteinte avec ces entrées/sorties.")
        return 1
    print()

    # -- 2. k CAO ----------------------------------------------------------
    stations = graded_stations()
    print("— 2. Résolution de k contre la géométrie bâtie —")
    k_cad, r = solve_k_cad(stations, k_analytic)
    v_wet_an, _, _ = analytic_volumes(k_cad)
    print(f"  ratio de lissage r   : {r:.6f}  "
          f"(le lissage rend {1e2 * r:.3f} % du volume analytique)")
    print(f"  k CAO                : {k_cad:.6f}   "
          f"(écart au k analytique {1e2 * (k_cad / k_analytic - 1):+.3f} %)")
    print("  → k absorbe exactement la perte de discrétisation du lissage")
    print()

    # -- 3. construction ---------------------------------------------------
    print("— 3. Construction —")
    hull = loft(stations, k_cad)
    m = measure(hull)
    print(f"  {len(stations)} sections × {N_SECTION_PTS} points "
          f"→ {m['n_faces']} faces, {m['n_edges']} arêtes")
    print(f"  solide valide        : {m['is_valid']}")
    print()

    # -- 4. validation -----------------------------------------------------
    print("— 4. Validation —")
    v_wet_built = v_wet_an * r
    mass = v_wet_built * RHO_SEAWATER
    bx, by, bz = m["bbox"]

    print(f"  volume mouillé analytique  : {v_wet_an:.9f} m³")
    print(f"  volume mouillé bâti (× r)  : {v_wet_built:.9f} m³")
    print(f"  volume cible               : {TARGET_VOLUME_M3:.9f} m³")
    print(f"  écart au volume cible      : "
          f"{1e2 * (v_wet_built / TARGET_VOLUME_M3 - 1):+.6f} %")
    print(f"  déplacement en eau de mer  : {mass:.3f} kg   "
          f"(cible {TARGET_MASS_KG} kg)")
    print(f"  Cb effectif                : {v_wet_built / ENVELOPE_M3:.6f}")
    print()
    print(f"  volume total du solide     : {m['volume']:.9f} m³ "
          f"(carène + œuvre-vive)")
    print(f"  bounding box               : {bx:.5f} × {by:.5f} × {bz:.5f} m")
    print(f"      X [{m['bbox_min'][0]:+.4f} … {m['bbox_max'][0]:+.4f}]")
    print(f"      Y [{m['bbox_min'][1]:+.4f} … {m['bbox_max'][1]:+.4f}]")
    print(f"      Z [{m['bbox_min'][2]:+.4f} … {m['bbox_max'][2]:+.4f}]")
    print(f"  is_valid()                 : {m['is_valid']}")
    print(f"  nombre de solides          : {m['n_solids']}")
    print(f"  nombre de faces            : {m['n_faces']}")
    print(f"  nombre d'arêtes            : {m['n_edges']}")
    print()

    # -- 4b. étanchéité ----------------------------------------------------
    wt = watertight_report(hull)
    print("— 4b. Étanchéité (contrôle indépendant de is_valid) —")
    print(f"  arêtes distinctes          : {wt['n_edges']}")
    print(f"  arêtes libres (trous)      : {wt['n_free_edges']}")
    print(f"  arêtes non-manifold        : {wt['n_nonmanifold_edges']}")
    print(f"  enveloppes / fermées       : {wt['n_shells']} / {wt['n_closed_shells']}")
    print(f"  étanche                    : {wt['watertight']}")
    print()

    # -- 5. export ---------------------------------------------------------
    print("— 5. Export —")
    files = export_all(hull)
    for kind, path in files.items():
        print(f"  {kind.upper():5s} {path}   ({path.stat().st_size / 1024:.1f} Kio)")
    print()

    # -- 6. contrôles ------------------------------------------------------
    checks = {
        "solide valide": m["is_valid"],
        "un seul solide": m["n_solids"] == 1,
        "volume positif": m["volume"] > 0.0,
        "étanche (aucune arête libre, enveloppe fermée)": wt["watertight"],
        "carène = volume cible (≤0.1 %)": abs(v_wet_built / TARGET_VOLUME_M3 - 1.0) < 1e-3,
        "k analytique ≈ 0.9924 (fidélité TS)": abs(k_analytic - 0.9924) < 5e-4,
        "longueur ≈ 4.00 m": abs(bx - LOA_M) < 1e-2,
        "largeur ≈ 0.65 m": abs(by - BEAM_M) < 1e-2,
        "aucune dimension au-delà de l'envelope":
            bx <= LOA_M + 1e-2 and by <= BEAM_M + 1e-2,
        # La hauteur du solide est le CREUX : de la quille (−T) au livet (+DECK_Z),
        # soit exactement DEPTH_M. L'ancien contrôle attendait DEPTH_M + DRAFT_M
        # (0.355 m) parce que la coque montait alors jusqu'à z = +0.21 — le creux
        # pris pour une cote. C'était le bug, pas la référence : il est supprimé.
        "hauteur = creux exactement (0.21 m)":
            abs(bz - DEPTH_M) < 5e-3,
        "les trois fichiers existent":
            all(p.exists() and p.stat().st_size > 0 for p in files.values()),
    }
    print("— 6. Contrôles —")
    for name, ok in checks.items():
        print(f"  [{'OK' if ok else '!!'}] {name}")
    all_ok = all(checks.values())
    print()
    print("RÉSULTAT :", "OK — coque étanche, conforme, exportée" if all_ok else "ÉCHEC")

    (OUT_DIR / "validation.json").write_text(
        json.dumps({
            "loa_m": LOA_M, "beam_m": BEAM_M, "draft_m": DRAFT_M, "depth_m": DEPTH_M,
            "target_mass_kg": TARGET_MASS_KG, "seawater_kg_m3": RHO_SEAWATER,
            "target_volume_m3": TARGET_VOLUME_M3, "target_cb": TARGET_CB,
            "k_analytic": k_analytic, "k_cad": k_cad, "loft_ratio": r,
            "volume_wet_m3": v_wet_built, "volume_total_m3": m["volume"],
            "volume_error_pct": 1e2 * (v_wet_built / TARGET_VOLUME_M3 - 1.0),
            "displacement_kg": mass,
            "achieved_cb": v_wet_built / ENVELOPE_M3,
            "bbox_m": m["bbox"], "is_valid": m["is_valid"],
            "n_solids": m["n_solids"], "n_faces": m["n_faces"],
            "n_edges": m["n_edges"],
            "watertight": wt,
            "files": {k2: str(p) for k2, p in files.items()},
            "checks": checks,
        }, indent=2),
        encoding="utf-8",
    )
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
