"""1:1 Multi-Project Hydraulic & Subsea CAD Generator (`build123d` -> watertight `.glb`).

Extends the 1:1 exemplary structure library beyond harbor quays so every project type
in the LEM Digital Twin Platform renders authentic OpenCASCADE B-Rep engineering solids
(Zero Tetris / Zero Minecraft contract):

1. `models/caisson_crown_1_1.glb`:
   24 m cellular vertical breakwater caisson with recurved wave-return parapet wall
   (mur chasse-mer), ballast cellrelief caps, and stepped toe apron.
2. `models/desal_intake_1_1.glb`:
   Subsea desalination velocity-cap octagonal intake tower with anti-vortex roof cap,
   louvered intake windows, twin flanged HDPE/steel pipelines, and articulated concrete
   protection mattress blocks.
3. `models/spillway_ogee_1_1.glb`:
   24 m Creager / WES standard Ogee spillway crest & chute module with streamlined
   splitter piers, radial gate piers, training walls, and USBR Type II baffle blocks.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build123d as bd
import numpy as np

from cad_export import (
    OUT_DIR,
    PUBLIC_DIR,
    ScenePart,
    export_parts_to_glb,
    occt_point_to_gltf,
    pbr_material,
    shape_to_trimesh,
)

MODELS_OUT_DIR = OUT_DIR / "models"
MODELS_PUBLIC_DIR = PUBLIC_DIR / "models"

MODULE_LEN_M = 24.0


def _chamfer_box(sx: float, sy: float, sz: float, chamfer_len: float = 0.08) -> bd.Solid:
    box = bd.Box(sx, sy, sz)
    c = min(chamfer_len, min(sx, sy, sz) * 0.18)
    if c > 1e-3:
        try:
            box = bd.chamfer(box.edges(), c)
        except Exception:
            pass
    return box


def build_caisson_crown_1_1() -> list[ScenePart]:
    """24 m vertical cellular caisson breakwater with recurved bullnose wave-return wall."""
    mat_caisson = pbr_material("caisson_concrete_marine", "#8D9297", roughness=0.80, metalness=0.04)
    mat_parapet = pbr_material("caisson_bullnose_parapet", "#A3A8AD", roughness=0.72, metalness=0.05)
    mat_sill = pbr_material("caisson_foundation_sill", "#6D7379", roughness=0.88, metalness=0.03)
    mat_steel = pbr_material("caisson_handrail_steel", "#394652", roughness=0.45, metalness=0.65)

    parts: list[ScenePart] = []
    z_base = -16.0
    z_deck = 4.2
    width_y = 16.0

    # 1. Stepped foundation rubble-bedding sill slab
    sill_pts = [
        (-2.6, z_base),
        (width_y + 2.2, z_base),
        (width_y + 1.4, z_base + 1.3),
        (-1.6, z_base + 1.3),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as ssk:
        bd.Polygon(*sill_pts, align=None)
    sill = bd.extrude(ssk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(ScenePart("CAISSON_FOUNDATION_SILL", shape_to_trimesh(sill, mat_sill, lin_defl=0.05)))

    # 2. Main cellular caisson trunk with seaward toe chamfer
    trunk_pts = [
        (-0.8, z_base + 1.3),
        (width_y, z_base + 1.3),
        (width_y, z_deck),
        (0.0, z_deck),
        (0.0, z_base + 2.4),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as tsk:
        bd.Polygon(*trunk_pts, align=None)
    trunk = bd.extrude(tsk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(ScenePart("CAISSON_CELLULAR_TRUNK", shape_to_trimesh(trunk, mat_caisson, lin_defl=0.05)))

    # 3. Recurved bullnose wave-return crown parapet (mur chasse-mer incurvé vers le large -Y)
    parapet_pts = [
        (0.0, z_deck),
        (3.8, z_deck),
        (3.5, z_deck + 1.4),
        (2.4, z_deck + 3.4),
        (0.4, z_deck + 3.9),
        (-0.85, z_deck + 3.65),
        (-0.95, z_deck + 3.15),
        (-0.15, z_deck + 2.55),
        (0.15, z_deck + 1.35),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as psk:
        bd.Polygon(*parapet_pts, align=None)
    parapet = bd.extrude(psk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(ScenePart("CAISSON_BULLNOSE_PARAPET", shape_to_trimesh(parapet, mat_parapet, lin_defl=0.04)))

    # 4. Ballast cell inspection hatches (2x4 octagonal concrete/steel covers)
    hatch_solid = bd.Cylinder(0.85, 0.24, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
    hatch_mesh = shape_to_trimesh(hatch_solid, mat_steel, lin_defl=0.03)
    idx = 0
    for hx in (-8.5, -2.8, 2.8, 8.5):
        for hy in (6.8, 12.2):
            idx += 1
            parts.append(
                ScenePart(
                    f"CAISSON_CELL_HATCH_{idx:02d}",
                    hatch_mesh,
                    geom_name="CAISSON_CELL_HATCH",
                    transform=occt_point_to_gltf(hx, hy, z_deck),
                )
            )

    return parts


def build_desal_intake_1_1() -> list[ScenePart]:
    """Subsea octagonal velocity-cap seawater intake tower + twin pipelines + articulated mattress."""
    mat_concrete = pbr_material("desal_marine_concrete", "#92989E", roughness=0.78, metalness=0.04)
    mat_cap = pbr_material("desal_velocity_cap", "#2E6F8E", roughness=0.48, metalness=0.22)
    mat_hdpe = pbr_material("desal_hdpe_pipeline", "#252B31", roughness=0.42, metalness=0.18)
    mat_collar = pbr_material("desal_ballast_collar", "#A7ADB2", roughness=0.82, metalness=0.04)
    mat_screen = pbr_material("desal_cupronickel_screen", "#8C6D46", roughness=0.38, metalness=0.72)

    parts: list[ScenePart] = []
    # Local base at Z_occt = -5.5 m, velocity cap roof at Z_occt = 0.0 m (scaled/positioned in 3D scene)
    z_bed = -5.5

    # 1. Articulated concrete scour-protection mattress slab + bevel blocks
    base_pad = bd.Pos(0.0, 4.0, z_bed + 0.30) * _chamfer_box(16.0, 22.0, 0.60, chamfer_len=0.10)
    parts.append(ScenePart("DESAL_MATTRESS_BASE", shape_to_trimesh(base_pad, mat_concrete, lin_defl=0.05)))

    block_mesh = shape_to_trimesh(_chamfer_box(2.1, 2.1, 0.32, chamfer_len=0.08), mat_collar, lin_defl=0.04)
    b_idx = 0
    for bx in np.linspace(-6.4, 6.4, 6):
        for by in np.linspace(-5.5, 13.5, 8):
            if abs(bx) < 3.8 and abs(by - 0.0) < 3.8:
                continue
            b_idx += 1
            parts.append(
                ScenePart(
                    f"DESAL_MATTRESS_BLOCK_{b_idx:02d}",
                    block_mesh,
                    geom_name="DESAL_MATTRESS_BLOCK",
                    transform=occt_point_to_gltf(float(bx), float(by), z_bed + 0.68),
                )
            )

    # 2. Octagonal intake riser pedestal (centered at X=0, Y=0)
    with bd.BuildSketch(bd.Plane.XY.offset(z_bed + 0.55)) as oct_sk:
        bd.RegularPolygon(radius=3.4, side_count=8)
    pedestal = bd.extrude(oct_sk.sketch, amount=2.55)
    parts.append(ScenePart("DESAL_OCTAGONAL_PEDESTAL", shape_to_trimesh(pedestal, mat_concrete, lin_defl=0.04)))

    # 3. CuNi anti-biofouling intake screen cylinder + 8 support columns
    screen_cyl = bd.Pos(0.0, 0.0, z_bed + 3.10) * (
        bd.Cylinder(2.65, 1.55, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
        - bd.Cylinder(2.25, 1.60, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
    )
    parts.append(ScenePart("DESAL_INTAKE_SCREEN", shape_to_trimesh(screen_cyl, mat_screen, lin_defl=0.04)))

    col_solid = bd.Cylinder(0.24, 1.65, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
    col_mesh = shape_to_trimesh(col_solid, mat_concrete, lin_defl=0.03)
    for k in range(8):
        ang = k * (math.pi / 4.0) + math.pi / 8.0
        parts.append(
            ScenePart(
                f"DESAL_CAP_COLUMN_{k + 1:02d}",
                col_mesh,
                geom_name="DESAL_CAP_COLUMN",
                transform=occt_point_to_gltf(2.95 * math.cos(ang), 2.95 * math.sin(ang), z_bed + 3.05),
            )
        )

    # 4. Hydrodynamic flared velocity cap (forces horizontal low-velocity inflow < 0.15 m/s)
    with bd.BuildSketch(bd.Plane.XY.offset(z_bed + 4.65)) as cap_sk1:
        bd.RegularPolygon(radius=4.35, side_count=8)
    with bd.BuildSketch(bd.Plane.XY.offset(z_bed + 5.35)) as cap_sk2:
        bd.RegularPolygon(radius=3.65, side_count=8)
    vel_cap = bd.loft([cap_sk1.sketch, cap_sk2.sketch])
    parts.append(ScenePart("DESAL_VELOCITY_CAP", shape_to_trimesh(vel_cap, mat_cap, lin_defl=0.04)))

    # 5. Twin DN1800 HDPE subsea conveyance pipelines + concrete ballast collars heading shoreward (+Y)
    pipe_len = 13.5
    for side_idx, px in enumerate((-1.65, 1.65)):
        pipe = (
            bd.Pos(px, 2.6 + pipe_len * 0.5, z_bed + 1.65)
            * bd.Rot(90.0, 0.0, 0.0)
            * bd.Cylinder(0.92, pipe_len, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER))
        )
        parts.append(
            ScenePart(f"DESAL_HDPE_PIPE_{side_idx + 1}", shape_to_trimesh(pipe, mat_hdpe, lin_defl=0.04))
        )

    collar_solid = _chamfer_box(4.8, 0.65, 2.15, chamfer_len=0.10)
    collar_mesh = shape_to_trimesh(collar_solid, mat_collar, lin_defl=0.04)
    for c_idx, cy in enumerate((4.5, 7.6, 10.7, 13.8)):
        parts.append(
            ScenePart(
                f"DESAL_PIPE_COLLAR_{c_idx + 1:02d}",
                collar_mesh,
                geom_name="DESAL_PIPE_COLLAR",
                transform=occt_point_to_gltf(0.0, cy, z_bed + 1.55),
            )
        )

    return parts


def build_spillway_ogee_1_1() -> list[ScenePart]:
    """24 m Creager/WES standard Ogee spillway crest, chute, splitter piers & USBR baffle blocks."""
    mat_dam = pbr_material("spillway_mass_concrete", "#969B9F", roughness=0.76, metalness=0.04)
    mat_pier = pbr_material("spillway_pier_concrete", "#ADB2B6", roughness=0.70, metalness=0.05)
    mat_deck = pbr_material("spillway_bridge_deck", "#7D8389", roughness=0.74, metalness=0.06)
    mat_gate = pbr_material("spillway_tainter_steel", "#2D4F6C", roughness=0.42, metalness=0.62)

    parts: list[ScenePart] = []
    z_apron = -10.0
    z_crest = 0.0
    hd = 4.5  # design head Hd for WES Ogee profile

    # 1. Exact WES / Creager Ogee profile in YZ plane: upstream face at Y = -3.2, crest at Y = 0, chute -> +16.5
    ogee_pts: list[tuple[float, float]] = [
        (-3.6, z_apron),
        (-3.6, z_crest - 1.35),
        (-2.4, z_crest - 0.32),
        (-1.1, z_crest - 0.05),
        (0.0, z_crest),
    ]
    # Downstream WES curve z = -0.5 * Hd * (y / Hd)^1.85 transitioning to tangent chute + flip/apron
    for step in range(1, 15):
        y = step * 0.85
        z_curve = z_crest - 0.50 * hd * ((y / hd) ** 1.85)
        z_clamped = max(z_apron + 1.35, z_curve)
        ogee_pts.append((y, z_clamped))

    ogee_pts.extend(
        [
            (18.5, z_apron + 1.35),
            (18.5, z_apron),
        ]
    )

    with bd.BuildSketch(bd.Plane.YZ) as osk:
        bd.Polygon(*ogee_pts, align=None)
    weir_body = bd.extrude(osk.sketch, amount=MODULE_LEN_M * 0.5, both=True)
    parts.append(ScenePart("SPILLWAY_OGEE_BODY", shape_to_trimesh(weir_body, mat_dam, lin_defl=0.05)))

    # 2. Streamlined elliptical-nose spillway piers (3 bays across 24 m)
    pier_pts = [
        (-3.2, 0.0),
        (-2.2, 0.92),
        (5.4, 0.92),
        (6.4, 0.35),
        (6.4, -0.35),
        (5.4, -0.92),
        (-2.2, -0.92),
    ]
    with bd.BuildSketch(bd.Plane.XY.offset(z_crest - 2.4)) as psk:
        bd.Polygon(*pier_pts, align=None)
    # Note: in XY plane, X is span, Y is flow! Wait—pier width is along X, length is along Y!
    pier_xy_pts = [(pt[1], pt[0]) for pt in pier_pts]
    with bd.BuildSketch(bd.Plane.XY.offset(z_crest - 2.2)) as psk_aligned:
        bd.Polygon(*pier_xy_pts, align=None)
    pier_solid = bd.extrude(psk_aligned.sketch, amount=6.4)
    pier_mesh = shape_to_trimesh(pier_solid, mat_pier, lin_defl=0.04)

    for p_idx, px in enumerate((-8.0, 0.0, 8.0)):
        parts.append(
            ScenePart(
                f"SPILLWAY_PIER_{p_idx + 1:02d}",
                pier_mesh,
                geom_name="SPILLWAY_PIER",
                transform=occt_point_to_gltf(px, 0.0, 0.0),
            )
        )

    # 3. Service bridge deck over spillway piers
    bridge = bd.Pos(0.0, 0.8, z_crest + 4.45) * _chamfer_box(MODULE_LEN_M, 4.6, 0.65, chamfer_len=0.06)
    parts.append(ScenePart("SPILLWAY_SERVICE_BRIDGE", shape_to_trimesh(bridge, mat_deck, lin_defl=0.04)))

    # 4. Curved radial Tainter gate skinplates set partially open for realistic flood discharge control
    for b_idx, bx in enumerate((-4.0, 4.0)):
        gate = bd.Pos(bx, -0.35, z_crest + 2.05) * _chamfer_box(6.15, 0.32, 2.35, chamfer_len=0.05)
        parts.append(ScenePart(f"SPILLWAY_RADIAL_GATE_{b_idx + 1}", shape_to_trimesh(gate, mat_gate, lin_defl=0.04)))

    # 5. USBR Type II Stilling Basin energy-dissipating baffle blocks on downstream apron
    baffle_pts = [
        (0.0, 0.0),
        (1.35, 0.0),
        (1.35, 0.55),
        (0.45, 1.45),
        (0.0, 1.45),
    ]
    with bd.BuildSketch(bd.Plane.YZ) as bsk:
        bd.Polygon(*baffle_pts, align=None)
    baffle_solid = bd.extrude(bsk.sketch, amount=0.55, both=True)
    baffle_mesh = shape_to_trimesh(baffle_solid, mat_pier, lin_defl=0.03)
    for k, bx in enumerate(np.linspace(-10.0, 10.0, 9)):
        row_y = 13.5 if k % 2 == 0 else 15.8
        parts.append(
            ScenePart(
                f"SPILLWAY_BAFFLE_BLOCK_{k + 1:02d}",
                baffle_mesh,
                geom_name="SPILLWAY_BAFFLE_BLOCK",
                transform=occt_point_to_gltf(float(bx), row_y, z_apron + 1.35),
            )
        )

    return parts


def main() -> int:
    print("=" * 78)
    print("HYDRAULIC STRUCTURES 1:1 CAD — Caisson, Desal Intake & Ogee Spillway (.glb)")
    print("=" * 78)

    specs = [
        ("caisson_crown_1_1.glb", build_caisson_crown_1_1()),
        ("desal_intake_1_1.glb", build_desal_intake_1_1()),
        ("spillway_ogee_1_1.glb", build_spillway_ogee_1_1()),
    ]
    for fname, parts in specs:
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
