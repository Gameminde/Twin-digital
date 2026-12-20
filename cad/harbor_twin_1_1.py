"""1:1 Ground-Truth Port Digital Twin CAD Generator (`build123d` + `scipy` -> watertight `.glb`).

Generates realistic 1:1 coastal & port CAD assets for the unified Harbor Digital Twin
(Zero Tetris / Zero Minecraft contract):

1. `models/quarry_rock_voronoi_a.glb`, `quarry_rock_voronoi_b.glb`, `quarry_rock_voronoi_c.glb`:
   Three distinct multi-scale Voronoi / half-space cleaved polyhedral quarry rock boulders
   normalized to unit Dn50 = 1.0 m (volume = 1.0 m^3) with crisp geological fracture faces
   and `is_watertight == True`.
2. `models/quay_jarlan_1_1.glb`:
   Exemplary 1:1 Perforated Jarlan Anti-Wave Caisson Quay module (24 m length x 18 m apron,
   [-16.0 m .. +4.5 m] ZH, Kr ~ 0.35): pierced seaward Jarlan curtain wall (16 circular
   dissipation orifices), internal 4.8 m wave-damping chamber with transverse bulkheads,
   vented concrete apron deck, crane rails, safety curb, cone rubber fenders, and bollards.
3. `models/quay_piled_1_1.glb`:
   Exemplary 1:1 Open-Piled Wharf over Rubble-Mound Slope module (24 m length, Kr ~ 0.25):
   suspended concrete deck on soffit beams, 3x5 tubular piles (dia 1.15 m), 2H:1V absorbing
   sub-deck rock slope with cleaved Voronoi boulders, fenders, bollards, and crane rails.
4. `models/quay_solid_1_1.glb`:
   Exemplary 1:1 Solid Gravity / Sheet-Pile Quay Wall module (24 m length, Kr ~ 0.95):
   full-height reflective concrete gravity caisson with sheet-pile pilasters, toe scour slab,
   cope apron, crane rails, fenders, and bollards.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build123d as bd
import numpy as np
import trimesh
from scipy.spatial import ConvexHull, HalfspaceIntersection

from cad_export import (
    OUT_DIR,
    PUBLIC_DIR,
    ScenePart,
    concatenate_transformed_meshes,
    export_parts_to_glb,
    occt_point_to_gltf,
    occt_transform_to_gltf,
    pbr_material,
    shape_to_trimesh,
)

MODELS_OUT_DIR = OUT_DIR / "models"
MODELS_PUBLIC_DIR = PUBLIC_DIR / "models"

MODULE_LEN_M = 24.0
APRON_DEPTH_M = 18.0
CROWN_Z_M = 4.50
SEABED_Z_M = -16.00


def build_voronoi_cleaved_rock_mesh(
    seed: int,
    material_name: str,
    hex_color: str,
    *,
    anisotropy: tuple[float, float, float] = (1.22, 0.84, 0.96),
    n_primary_planes: int = 16,
    n_bevel_planes: int = 10,
) -> trimesh.Trimesh:
    """Construct a watertight cleaved polyhedral quarry rock boulder normalized to Dn50 = 1.0 m.

    Uses half-space intersection of geological bedding + quarry blast fracture planes
    followed by exact convex polyhedral reconstruction with flat per-face normals so
    every rock face exhibits realistic crisp angular quarry cleavage (never spherical/boxy).
    """
    rng = np.random.default_rng(seed)

    # Golden-spiral base directions perturbed to mimic quarry blast cleavage
    normals: list[np.ndarray] = []
    offsets: list[float] = []

    golden_angle = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n_primary_planes):
        y = 1.0 - (2.0 * (i + 0.5)) / n_primary_planes
        radius = math.sqrt(max(0.0, 1.0 - y * y))
        theta = golden_angle * i + rng.uniform(-0.28, 0.28)
        n = np.array(
            [
                math.cos(theta) * radius + rng.normal(0.0, 0.14),
                y * 1.12 + rng.normal(0.0, 0.12),
                math.sin(theta) * radius + rng.normal(0.0, 0.14),
            ],
            dtype=np.float64,
        )
        n /= np.linalg.norm(n)
        normals.append(n)
        offsets.append(rng.uniform(0.46, 0.62))

    # Secondary edge-chipping bevel planes
    for _ in range(n_bevel_planes):
        n = rng.normal(0.0, 1.0, size=3)
        n /= np.linalg.norm(n)
        normals.append(n)
        offsets.append(rng.uniform(0.54, 0.66))

    # Halfspaces in scipy format: A x + b <= 0  =>  [nx, ny, nz, -d]
    halfspaces = np.column_stack([np.vstack(normals), -np.asarray(offsets, dtype=np.float64)])
    hs = HalfspaceIntersection(halfspaces, np.zeros(3, dtype=np.float64))
    verts = hs.intersections.copy()

    # Apply limestone/granite armorstone elongation anisotropy (CIRIA C683 L/D < 2.5)
    verts[:, 0] *= anisotropy[0]
    verts[:, 1] *= anisotropy[1]
    verts[:, 2] *= anisotropy[2]

    hull = ConvexHull(verts)
    raw_mesh = trimesh.Trimesh(vertices=hull.points, faces=hull.simplices, process=True)
    trimesh.repair.fix_normals(raw_mesh)
    trimesh.repair.fix_winding(raw_mesh)

    # Center at center of mass and normalize exact nominal diameter Dn50 = V^(1/3) = 1.0 m
    raw_mesh.vertices -= raw_mesh.center_mass
    vol = float(abs(raw_mesh.volume))
    if vol <= 1e-9:
        raise RuntimeError(f"Degenerate Voronoi rock volume for seed={seed}")
    scale = (1.0 / vol) ** (1.0 / 3.0)
    raw_mesh.vertices *= scale

    if not raw_mesh.is_watertight:
        raise RuntimeError(f"Voronoi rock seed={seed} failed watertight check")

    mat = pbr_material(material_name, hex_color, roughness=0.88, metalness=0.03)
    raw_mesh.visual = trimesh.visual.TextureVisuals(material=mat)
    return raw_mesh


def _chamfer_box(sx: float, sy: float, sz: float, chamfer_len: float = 0.08) -> bd.Solid:
    box = bd.Box(sx, sy, sz)
    c = min(chamfer_len, min(sx, sy, sz) * 0.18)
    if c > 1e-3:
        try:
            box = bd.chamfer(box.edges(), c)
        except Exception:
            pass
    return box


def _build_1_1_bollard() -> tuple[bd.Solid, bd.Solid]:
    """1:1 150-tonne T-head harbor bollard (height 0.92 m, base dia 0.78 m)."""
    base = bd.Cylinder(0.39, 0.12, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
    col = bd.Pos(0.0, 0.0, 0.10) * bd.Cone(
        0.24, 0.20, 0.64, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN)
    )
    iron = base + col
    cap = bd.Pos(0.0, 0.0, 0.72) * bd.Cone(
        0.34, 0.26, 0.20, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN)
    )
    return iron, cap


def _build_1_1_cone_fender() -> tuple[bd.Solid, bd.Solid]:
    """1:1 Super Cone marine fender + frontal UHMW-PE steel frame protruding toward -Y_occt."""
    rubber_depth = 1.35
    pad_depth = 0.32
    cone = (
        bd.Pos(0.0, -rubber_depth * 0.5, 0.0)
        * bd.Rot(90, 0, 0)
        * bd.Cone(1.10, 0.68, rubber_depth, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER))
    )
    pad = bd.Pos(0.0, -(rubber_depth + pad_depth * 0.5), 0.0) * _chamfer_box(
        2.10, pad_depth, 3.40, chamfer_len=0.08
    )
    return cone, pad


def _append_common_berth_furniture(
    parts: list[ScenePart],
    length_m: float = MODULE_LEN_M,
    crown_z: float = CROWN_Z_M,
) -> None:
    """Append 1:1 fenders, bollards, safety-yellow cope curb, and STS crane rails."""
    mat_curb = pbr_material("quay_safety_curb_1_1", "#DDA422", roughness=0.50, metalness=0.08)
    mat_rail = pbr_material("quay_sts_rail_1_1", "#49545E", roughness=0.34, metalness=0.78)
    mat_rubber = pbr_material("fender_rubber_1_1", "#1B2026", roughness=0.90, metalness=0.02)
    mat_pad = pbr_material("fender_uhmw_1_1", "#1E496D", roughness=0.42, metalness=0.28)
    mat_iron = pbr_material("bollard_iron_1_1", "#2A3036", roughness=0.52, metalness=0.65)

    # Safety yellow cope edge curb segments
    curb_mesh = shape_to_trimesh(
        _chamfer_box(length_m - 0.4, 0.55, 0.16, chamfer_len=0.03),
        mat_curb,
        lin_defl=0.03,
    )
    parts.append(
        ScenePart(
            "QUAY_SAFETY_CURB",
            curb_mesh,
            transform=occt_point_to_gltf(0.0, 0.42, crown_z + 0.08),
        )
    )

    # Twin STS container crane rails (waterside y = 3.2 m, landside y = 13.7 m -> 10.5 m / 30.5 m gauge)
    rail_mesh = shape_to_trimesh(
        _chamfer_box(length_m - 0.2, 0.28, 0.18, chamfer_len=0.02),
        mat_rail,
        lin_defl=0.03,
    )
    for idx, ry in enumerate((3.2, 13.7)):
        parts.append(
            ScenePart(
                f"QUAY_STS_RAIL_{idx + 1}",
                rail_mesh,
                geom_name="QUAY_STS_RAIL",
                transform=occt_point_to_gltf(0.0, ry, crown_z + 0.09),
            )
        )

    # 4 Super-Cone marine fenders at 6.0 m pitch
    cone_solid, pad_solid = _build_1_1_cone_fender()
    cone_mesh = shape_to_trimesh(cone_solid, mat_rubber, lin_defl=0.03)
    pad_mesh = shape_to_trimesh(pad_solid, mat_pad, lin_defl=0.03)
    for idx, fx in enumerate((-9.0, -3.0, 3.0, 9.0)):
        tf = occt_point_to_gltf(fx, 0.0, 1.45)
        parts.append(
            ScenePart(
                f"QUAY_FENDER_CONE_{idx + 1}",
                cone_mesh,
                geom_name="QUAY_FENDER_CONE",
                transform=tf,
            )
        )
        parts.append(
            ScenePart(
                f"QUAY_FENDER_PAD_{idx + 1}",
                pad_mesh,
                geom_name="QUAY_FENDER_PAD",
                transform=tf,
            )
        )

    # 3 Heavy 150t bollards
    iron_solid, cap_solid = _build_1_1_bollard()
    iron_mesh = shape_to_trimesh(iron_solid, mat_iron, lin_defl=0.02)
    cap_mesh = shape_to_trimesh(cap_solid, mat_curb, lin_defl=0.02)
    for idx, bx in enumerate((-8.0, 0.0, 8.0)):
        tf = occt_point_to_gltf(bx, 1.45, crown_z)
        parts.append(
            ScenePart(
                f"QUAY_BOLLARD_BODY_{idx + 1}",
                iron_mesh,
                geom_name="QUAY_BOLLARD_BODY",
                transform=tf,
            )
        )
        parts.append(
            ScenePart(
                f"QUAY_BOLLARD_CAP_{idx + 1}",
                cap_mesh,
                geom_name="QUAY_BOLLARD_CAP",
                transform=tf,
            )
        )


def build_quay_jarlan_1_1() -> list[ScenePart]:
    """1:1 Jarlan Perforated Caisson Quay (Kr ~ 0.35) with true perforated wall & wave chamber."""
    mat_deck = pbr_material("jarlan_deck_concrete", "#9AA6AE", roughness=0.76, metalness=0.04)
    mat_perf = pbr_material("jarlan_perforated_wall", "#7E8C95", roughness=0.82, metalness=0.04)
    mat_chamber = pbr_material("jarlan_chamber_concrete", "#627079", roughness=0.88, metalness=0.03)
    mat_bedding = pbr_material("jarlan_rubble_bedding", "#52585E", roughness=0.92, metalness=0.02)

    parts: list[ScenePart] = []

    # 1. Crushed stone foundation bedding mattress [-17.4 .. -16.0 m]
    bed_pts = [
        (-2.2, -17.4),
        (APRON_DEPTH_M + 1.5, -17.4),
        (APRON_DEPTH_M + 0.6, SEABED_Z_M),
        (-1.1, SEABED_Z_M),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as bsk:
        bd.Polygon(*bed_pts, align=None)
    bed_solid = bd.extrude(bsk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(
        ScenePart("JARLAN_FOUNDATION_MATTRESS", shape_to_trimesh(bed_solid, mat_bedding, lin_defl=0.06))
    )

    # 2. Lower solid caisson box [-16.0 .. -6.5 m] + Rear chamber retaining mass [Y = 6.2 .. 18.0 m, Z = -6.5 .. +3.2 m]
    caisson_pts = [
        (0.0, SEABED_Z_M),
        (APRON_DEPTH_M, SEABED_Z_M),
        (APRON_DEPTH_M, CROWN_Z_M - 1.3),
        (6.2, CROWN_Z_M - 1.3),
        (6.2, -6.5),
        (0.0, -6.5),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as csk:
        bd.Polygon(*caisson_pts, align=None)
    caisson_body = bd.extrude(csk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(
        ScenePart("JARLAN_CAISSON_REAR_BODY", shape_to_trimesh(caisson_body, mat_chamber, lin_defl=0.05))
    )

    # 3. Perforated seaward Jarlan curtain wall [Y = 0.0 .. 1.35 m, Z = -6.5 .. +3.2 m]
    wall_h = (CROWN_Z_M - 1.3) - (-6.5)  # 9.7 m
    wall_cz = 0.5 * ((CROWN_Z_M - 1.3) + (-6.5))
    front_wall = bd.Pos(0.0, 0.675, wall_cz) * bd.Box(MODULE_LEN_M, 1.35, wall_h)

    # Subtract 2 rows x 8 circular wave-dissipation Jarlan orifices (dia = 1.65 m) around waterline [-3.6 m, +0.4 m]
    hole_xs = np.linspace(-MODULE_LEN_M * 0.42, MODULE_LEN_M * 0.42, 8)
    for hx in hole_xs:
        for hz in (-3.3, -0.35):
            cyl = (
                bd.Pos(float(hx), 0.675, float(hz))
                * bd.Rot(90, 0, 0)
                * bd.Cylinder(0.82, 2.2, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER))
            )
            front_wall = front_wall - cyl

    parts.append(
        ScenePart("JARLAN_PERFORATED_CURTAIN", shape_to_trimesh(front_wall, mat_perf, lin_defl=0.04))
    )

    # 4. Internal wave-damping chamber transverse partition bulkheads (4 ribs across Y = 1.35 .. 6.2 m)
    rib_solid = bd.Box(0.55, 4.85, wall_h)
    rib_mesh = shape_to_trimesh(rib_solid, mat_chamber, lin_defl=0.04)
    for idx, rx in enumerate((-9.0, -3.0, 3.0, 9.0)):
        parts.append(
            ScenePart(
                f"JARLAN_CHAMBER_BULKHEAD_{idx + 1}",
                rib_mesh,
                geom_name="JARLAN_CHAMBER_BULKHEAD",
                transform=occt_point_to_gltf(rx, 3.775, wall_cz),
            )
        )

    # 5. Upper apron deck slab [Z = +3.2 .. +4.5 m] with air-relief vent slots over the Jarlan chamber
    deck_solid = bd.Pos(0.0, APRON_DEPTH_M * 0.5, CROWN_Z_M - 0.65) * bd.Box(
        MODULE_LEN_M, APRON_DEPTH_M, 1.30
    )
    for vx in (-6.0, 0.0, 6.0):
        vent = bd.Pos(vx, 3.75, CROWN_Z_M - 0.65) * bd.Box(2.8, 0.75, 1.8)
        deck_solid = deck_solid - vent
    parts.append(ScenePart("JARLAN_APRON_DECK", shape_to_trimesh(deck_solid, mat_deck, lin_defl=0.04)))

    _append_common_berth_furniture(parts, MODULE_LEN_M, CROWN_Z_M)
    return parts


def build_quay_piled_1_1() -> list[ScenePart]:
    """1:1 Open-Piled Wharf over Absorbing Rubble-Mound Slope (Kr ~ 0.25)."""
    mat_deck = pbr_material("piled_deck_concrete", "#9DA9B1", roughness=0.75, metalness=0.04)
    mat_beam = pbr_material("piled_soffit_concrete", "#828F98", roughness=0.82, metalness=0.04)
    mat_pile = pbr_material("piled_tubular_steel", "#586672", roughness=0.48, metalness=0.58)
    mat_slope = pbr_material("piled_filter_core", "#5A554D", roughness=0.92, metalness=0.02)

    parts: list[ScenePart] = []

    # 1. Suspended concrete deck slab [Z = +3.3 .. +4.5 m] + seaward fender fascia skirt [Z = -0.8 .. +4.5 m]
    deck = bd.Pos(0.0, APRON_DEPTH_M * 0.5, CROWN_Z_M - 0.60) * _chamfer_box(
        MODULE_LEN_M, APRON_DEPTH_M, 1.20, chamfer_len=0.06
    )
    parts.append(ScenePart("PILED_WHARF_DECK", shape_to_trimesh(deck, mat_deck, lin_defl=0.04)))

    fascia = bd.Pos(0.0, 0.70, 1.25) * _chamfer_box(MODULE_LEN_M, 1.40, 4.10, chamfer_len=0.05)
    parts.append(ScenePart("PILED_FENDER_FASCIA", shape_to_trimesh(fascia, mat_beam, lin_defl=0.04)))

    # 2. 5 Transverse pile-cap crosshead beams (`poutres chevetres`) under deck [Z = +2.1 .. +3.3 m]
    beam_mesh = shape_to_trimesh(
        _chamfer_box(1.15, APRON_DEPTH_M - 1.2, 1.20, chamfer_len=0.04),
        mat_beam,
        lin_defl=0.04,
    )
    pile_xs = (-9.6, -4.8, 0.0, 4.8, 9.6)
    for idx, bx in enumerate(pile_xs):
        parts.append(
            ScenePart(
                f"PILED_CROSSHEAD_BEAM_{idx + 1}",
                beam_mesh,
                geom_name="PILED_CROSSHEAD_BEAM",
                transform=occt_point_to_gltf(bx, APRON_DEPTH_M * 0.5 + 0.3, 2.70),
            )
        )

    # 3. 3 rows x 5 cylindrical steel-cased piles (dia = 1.15 m) descending into sloped seabed
    pile_rows = (
        (2.4, SEABED_Z_M),
        (8.6, -11.5),
        (14.8, -6.2),
    )
    for r_idx, (py, z_bot) in enumerate(pile_rows):
        p_h = 2.25 - z_bot
        p_cz = 0.5 * (2.25 + z_bot)
        p_mesh = shape_to_trimesh(
            bd.Cylinder(0.58, p_h, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER)),
            mat_pile,
            lin_defl=0.03,
        )
        for c_idx, px in enumerate(pile_xs):
            parts.append(
                ScenePart(
                    f"PILED_COLUMN_R{r_idx + 1}_C{c_idx + 1}",
                    p_mesh,
                    geom_name=f"PILED_COLUMN_ROW_{r_idx + 1}",
                    transform=occt_point_to_gltf(px, py, p_cz),
                )
            )

    # 4. Sub-deck absorbing 2H:1V rubble-mound prism + rear cutoff sheet wall
    slope_pts = [
        (1.6, SEABED_Z_M),
        (APRON_DEPTH_M, SEABED_Z_M),
        (APRON_DEPTH_M, CROWN_Z_M - 1.15),
        (15.6, 1.8),
        (9.2, -5.8),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as ssk:
        bd.Polygon(*slope_pts, align=None)
    slope_solid = bd.extrude(ssk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(
        ScenePart("PILED_UNDERDECK_RUBBLE_CORE", shape_to_trimesh(slope_solid, mat_slope, lin_defl=0.06))
    )

    # 5. Non-grid cleaved Voronoi armor stones covering the sub-deck slope
    rock_mesh = build_voronoi_cleaved_rock_mesh(41, "piled_armor_rock", "#6D7378")
    rng = np.random.default_rng(107)
    rock_tfs: list[np.ndarray] = []
    # Sample stochastic non-grid positions along the slope segment from (y=2.2, z=-15.2) to (y=15.8, z=+1.6)
    for k in range(88):
        u = (k + 0.5) / 88.0 + rng.uniform(-0.008, 0.008)
        u = max(0.03, min(0.97, u))
        ry = 2.2 + u * 13.6 + rng.uniform(-0.35, 0.35)
        rz = -15.0 + u * 16.4 + 0.55
        rx = rng.uniform(-MODULE_LEN_M * 0.46, MODULE_LEN_M * 0.46)
        s = rng.uniform(1.05, 1.48)
        tf = occt_transform_to_gltf(
            rx,
            ry,
            rz,
            rot_x_deg=rng.uniform(-35, 35),
            rot_y_deg=rng.uniform(-35, 35),
            rot_z_deg=rng.uniform(0, 360),
        )
        S = np.diag([s, s, s, 1.0])
        rock_tfs.append(tf @ S)

    parts.append(
        ScenePart(
            "PILED_SLOPE_VORONOI_ARMOR",
            concatenate_transformed_meshes(rock_mesh, rock_tfs, rock_mesh.visual.material),
        )
    )

    _append_common_berth_furniture(parts, MODULE_LEN_M, CROWN_Z_M)
    return parts


def build_quay_solid_1_1() -> list[ScenePart]:
    """1:1 Solid Gravity Caisson / Sheet-Pile Quay Wall (Kr ~ 0.95)."""
    mat_deck = pbr_material("solid_deck_concrete", "#96A2AA", roughness=0.78, metalness=0.04)
    mat_wall = pbr_material("solid_gravity_wall", "#738089", roughness=0.86, metalness=0.05)
    mat_pilaster = pbr_material("solid_sheet_pilaster", "#56636E", roughness=0.56, metalness=0.45)

    parts: list[ScenePart] = []

    # 1. Full-height gravity concrete wall & backfill block [-16.0 .. +3.2 m] with toe scour apron
    wall_pts = [
        (-1.8, -17.0),
        (APRON_DEPTH_M, -17.0),
        (APRON_DEPTH_M, CROWN_Z_M - 1.25),
        (0.0, CROWN_Z_M - 1.25),
        (0.0, SEABED_Z_M + 0.6),
        (-1.8, SEABED_Z_M),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as wsk:
        bd.Polygon(*wall_pts, align=None)
    wall_solid = bd.extrude(wsk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(
        ScenePart("SOLID_GRAVITY_WALL_BODY", shape_to_trimesh(wall_solid, mat_wall, lin_defl=0.05))
    )

    # 2. Corrugated vertical AZ sheet-pile relief pilasters along seaward face [Y = -0.22 .. 0.0 m]
    pil_h = (CROWN_Z_M - 1.3) - SEABED_Z_M
    pil_cz = 0.5 * ((CROWN_Z_M - 1.3) + SEABED_Z_M)
    pil_mesh = shape_to_trimesh(
        _chamfer_box(0.85, 0.36, pil_h, chamfer_len=0.04),
        mat_pilaster,
        lin_defl=0.04,
    )
    for idx, px in enumerate(np.linspace(-MODULE_LEN_M * 0.45, MODULE_LEN_M * 0.45, 12)):
        parts.append(
            ScenePart(
                f"SOLID_SHEET_PILASTER_{idx + 1:02d}",
                pil_mesh,
                geom_name="SOLID_SHEET_PILASTER",
                transform=occt_point_to_gltf(float(px), -0.14, pil_cz),
            )
        )

    # 3. Heavy concrete cope apron deck [+3.25 .. +4.50 m]
    deck = bd.Pos(0.0, APRON_DEPTH_M * 0.5, CROWN_Z_M - 0.625) * _chamfer_box(
        MODULE_LEN_M, APRON_DEPTH_M, 1.25, chamfer_len=0.06
    )
    parts.append(ScenePart("SOLID_QUAY_COPE_DECK", shape_to_trimesh(deck, mat_deck, lin_defl=0.04)))

    _append_common_berth_furniture(parts, MODULE_LEN_M, CROWN_Z_M)
    return parts


def main() -> int:
    print("=" * 78)
    print("HARBOR TWIN 1:1 CAD — Generating Voronoi Rocks & Exemplary Port Quays (.glb)")
    print("=" * 78)

    rock_specs = [
        ("quarry_rock_voronoi_a.glb", 17, "voronoi_limestone_a", "#787D82", (1.24, 0.82, 0.96)),
        ("quarry_rock_voronoi_b.glb", 53, "voronoi_granite_b", "#6B7278", (1.16, 0.88, 0.98)),
        ("quarry_rock_voronoi_c.glb", 89, "voronoi_basalt_c", "#5E656B", (1.28, 0.79, 0.94)),
    ]

    for fname, seed, mat_name, color, aniso in rock_specs:
        mesh = build_voronoi_cleaved_rock_mesh(seed, mat_name, color, anisotropy=aniso)
        rep = export_parts_to_glb(
            [ScenePart(fname.replace(".glb", "").upper(), mesh)],
            fname,
            out_dir=MODELS_OUT_DIR,
            public_dir=MODELS_PUBLIC_DIR,
        )
        ex = rep["extents"]
        print(
            f"  [OK] models/{fname:<26} {rep['bytes'] / 1024:>6.1f} KiB | "
            f"extent ({ex[0]:.2f}, {ex[1]:.2f}, {ex[2]:.2f}) m | watertight={rep['watertight_all']}"
        )

    quay_specs = [
        ("quay_jarlan_1_1.glb", build_quay_jarlan_1_1()),
        ("quay_piled_1_1.glb", build_quay_piled_1_1()),
        ("quay_solid_1_1.glb", build_quay_solid_1_1()),
    ]
    for fname, parts in quay_specs:
        rep = export_parts_to_glb(
            parts,
            fname,
            out_dir=MODELS_OUT_DIR,
            public_dir=MODELS_PUBLIC_DIR,
        )
        ex = rep["extents"]
        print(
            f"  [OK] models/{fname:<26} {rep['bytes'] / 1024:>6.1f} KiB | "
            f"extent ({ex[0]:.1f}, {ex[1]:.1f}, {ex[2]:.1f}) m | "
            f"watertight={rep['watertight_all']} | nodes={rep['nodes']}"
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
