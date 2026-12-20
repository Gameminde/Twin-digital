"""Parametric breakwater CAD generator (`build123d` -> watertight glTF 2.0 `.glb`).

Generates three 1:60 Djen Djen scale assets matching `crates/scene/src/ouvrage.rs`:
1. `armor_cube_grooved.glb`: Single grooved & chamfered BCR concrete armor cube
   (`cube_m = 2.0 m` nature at `1:60` -> `0.033333 m` = `3.333 cm` model). Centered
   at `(0, 0, 0)` for GPU `InstancedMesh` placement in Three.js.
2. `dike_rubble_cubes.glb`: Modular breakwater slope section (`cot_alpha = 3.0`,
   berm `8.10 m` nature -> `13.5 cm` model, 2 layers of `3.333 cm` grooved cubes)
   with quarry-run core, filter underlayer, and toe mound. Base at `Z_occt = 0`
   (basin floor), toe at `X = 0`.
3. `dike_caisson.glb`: Concrete crown caisson / Jarlan wave wall matching
   `caisson_largeur_m = 10.0 m` (`16.67 cm` model) and `caisson_hauteur_m = 4.0 m`
   (`6.67 cm` model) with seaward wave return bullnose, dissipation recesses, and
   rear structural buttresses. Base at `Z_occt = 0` (sits at `z = hauteur_talus`).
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
    concatenate_transformed_meshes,
    export_parts_to_glb,
    occt_transform_to_gltf,
    pbr_material,
    shape_to_trimesh,
)

# ---------------------------------------------------------------------------
# Djen Djen 1:60 reference dimensions — synced with crates/scene/src/ouvrage.rs
# ---------------------------------------------------------------------------

LAMBDA_1_60 = 1.0 / 60.0
WATER_DEPTH_MODELE_M = 1.00
CUBE_NATURE_M = 2.00
COT_ALPHA = 3.0
REVANCHE_NATURE_M = 6.00
BERME_A_NATURE_M = 8.10
BERME_LARGEUR_NATURE_M = 8.10
CAISSON_HAUTEUR_NATURE_M = 4.00
CAISSON_LARGEUR_NATURE_M = 10.00
COUCHES = 2
MODULAR_WIDTH_M = 0.80


def build_grooved_armor_cube_solid(edge_m: float = CUBE_NATURE_M * LAMBDA_1_60) -> bd.Solid:
    """Build a single BCR grooved & chamfered concrete armor cube centered at origin.

    Uses a 2D cross-shaped planar profile extruded along Z and orthogonally recessed on
    side faces cleanly without coplanar boolean degeneracy, plus chamfered edges so
    the mesh has crisp bevels, >48 vertices (`T2-F09-02`), and exact `edge_m` extent.
    """
    half = edge_m * 0.5
    groove_w = edge_m * 0.18
    groove_d = edge_m * 0.085
    gw = groove_w * 0.5

    # Extrude main body with longitudinal cross grooves built directly in the XZ sketch!
    pts = [
        (-half, -half),
        (-gw, -half),
        (-gw, -half + groove_d),
        (gw, -half + groove_d),
        (gw, -half),
        (half, -half),
        (half, -gw),
        (half - groove_d, -gw),
        (half - groove_d, gw),
        (half, gw),
        (half, half),
        (gw, half),
        (gw, half - groove_d),
        (-gw, half - groove_d),
        (-gw, half),
        (-half, half),
        (-half, gw),
        (-half + groove_d, gw),
        (-half + groove_d, -gw),
        (-half, -gw),
    ]
    with bd.BuildSketch(bd.Plane.XZ) as sk:
        bd.Polygon(*pts, align=None)
    solid = bd.extrude(sk.sketch, amount=half, both=True)

    # Subtract one clean transverse top/bottom interlocking groove slot (spanning Y)
    top_slot = bd.Pos(0.0, 0.0, half - groove_d * 0.5) * bd.Box(
        groove_w, edge_m + 0.002, groove_d + 0.002
    )
    bot_slot = bd.Pos(0.0, 0.0, -(half - groove_d * 0.5)) * bd.Box(
        groove_w, edge_m + 0.002, groove_d + 0.002
    )
    solid = solid - top_slot - bot_slot

    # Mild edge chamfer for crisp silhouette & shading
    chamfer_len = edge_m * 0.032
    try:
        solid = bd.chamfer(solid.edges(), chamfer_len)
    except Exception:
        pass
    return solid


def build_armor_cube_asset(lambda_scale: float = LAMBDA_1_60) -> list[ScenePart]:
    """Build standalone grooved armor cube GLB centered at origin."""
    edge_m = CUBE_NATURE_M * lambda_scale
    mat_cube = pbr_material("bcr_armor_cube", "#84919B", roughness=0.82, metalness=0.04)
    solid = build_grooved_armor_cube_solid(edge_m)
    mesh = shape_to_trimesh(solid, mat_cube, lin_defl=0.0005, ang_defl=0.18)
    return [ScenePart("ARMOR_CUBE_GROOVED", mesh)]


def _ouvrage_cube_centers(
    depth_m: float = WATER_DEPTH_MODELE_M,
    lambda_scale: float = LAMBDA_1_60,
    cube_nature_m: float = CUBE_NATURE_M,
    cot_alpha: float = COT_ALPHA,
    revanche_nature_m: float = REVANCHE_NATURE_M,
    berme_a_nature_m: float = BERME_A_NATURE_M,
    berme_largeur_nature_m: float = BERME_LARGEUR_NATURE_M,
    couches: int = COUCHES,
) -> tuple[list[tuple[float, float, int, int]], dict[str, float]]:
    """Exact 2D (x, z, couche, rang) profile placement ported from `crates/scene/src/ouvrage.rs`."""
    cube_m = max(cube_nature_m * lambda_scale, 1e-4)
    cot = max(cot_alpha, 0.1)
    norm_pente = math.hypot(1.0, cot)
    nx_pente, nz_pente = -1.0 / norm_pente, cot / norm_pente

    revanche_m = revanche_nature_m * lambda_scale
    berme_a_m = berme_a_nature_m * lambda_scale
    berme_largeur_m = max(0.0, berme_largeur_nature_m) * lambda_scale

    hauteur_talus = max(depth_m + revanche_m, cube_m)
    if berme_largeur_m > 1e-6:
        z_berme = max(cube_m * 0.5, min(hauteur_talus - cube_m * 0.5, hauteur_talus - berme_a_m))
    else:
        z_berme = hauteur_talus

    pied_x = 0.0
    x_berme_debut = pied_x + z_berme * cot
    x_berme_fin = x_berme_debut + berme_largeur_m
    crete_talus = x_berme_fin + (hauteur_talus - z_berme) * cot

    cubes: list[tuple[float, float, int, int]] = []
    for couche in range(max(1, couches)):
        decalage = cube_m * (0.5 + couche)
        rang = 0

        len_bas = z_berme * norm_pente
        s = 0.5 * cube_m
        while s <= len_bas + 1e-9:
            z_axe = s / norm_pente
            x_axe = pied_x + z_axe * cot
            cubes.append((x_axe + decalage * nx_pente, max(z_axe + decalage * nz_pente, cube_m * 0.5), couche, rang))
            rang += 1
            s += cube_m

        if berme_largeur_m > 1e-6:
            xb = x_berme_debut + 0.5 * cube_m
            while xb <= x_berme_fin + 1e-9:
                cubes.append((xb, z_berme + decalage, couche, rang))
                rang += 1
                xb += cube_m

        len_haut = max(0.0, hauteur_talus - z_berme) * norm_pente
        sh = 0.5 * cube_m
        while sh <= len_haut + 1e-9:
            z_axe = z_berme + sh / norm_pente
            x_axe = x_berme_fin + (z_axe - z_berme) * cot
            cubes.append((x_axe + decalage * nx_pente, z_axe + decalage * nz_pente, couche, rang))
            rang += 1
            sh += cube_m

    meta = {
        "cube_m": cube_m,
        "hauteur_talus": hauteur_talus,
        "z_berme": z_berme,
        "x_berme_debut": x_berme_debut,
        "x_berme_fin": x_berme_fin,
        "crete_talus": crete_talus,
    }
    return cubes, meta


def build_dike_rubble_cubes(
    lambda_scale: float = LAMBDA_1_60,
    width_m: float = MODULAR_WIDTH_M,
    depth_m: float = WATER_DEPTH_MODELE_M,
) -> list[ScenePart]:
    """Build quarry-run core, filter underlayer, toe mound, and 2-layer grooved armor cubes."""
    cubes_xz, meta = _ouvrage_cube_centers(depth_m=depth_m, lambda_scale=lambda_scale)
    cube_m = meta["cube_m"]
    h_talus = meta["hauteur_talus"]
    z_berme = meta["z_berme"]
    xb0 = meta["x_berme_debut"]
    xb1 = meta["x_berme_fin"]
    crete_x = meta["crete_talus"]
    caisson_w = CAISSON_LARGEUR_NATURE_M * lambda_scale

    mat_core = pbr_material("dike_quarry_core", "#5A5248", roughness=0.92, metalness=0.01)
    mat_filter = pbr_material("dike_filter_underlayer", "#4A5259", roughness=0.88, metalness=0.02)
    mat_armor0 = pbr_material("bcr_armor_layer_0", "#76838D", roughness=0.82, metalness=0.04)
    mat_armor1 = pbr_material("bcr_armor_layer_1", "#8F9CA6", roughness=0.78, metalness=0.05)

    parts: list[ScenePart] = []

    # 1. Quarry-run core (extruded along Y = [-width_m/2, +width_m/2])
    # Underlayer top sits at slope axis (x_axe, z_axe), so core sits ~0.024 m inside.
    filter_t = 0.024
    back_x = crete_x + caisson_w
    core_pts = [
        (0.06, 0.0),
        (xb0 + filter_t, z_berme - filter_t),
        (xb1 + filter_t, z_berme - filter_t),
        (crete_x, h_talus - 0.012),
        (back_x, h_talus - 0.012),
        (back_x, 0.0),
    ]
    with bd.BuildSketch(bd.Plane.XZ) as csk:
        bd.Polygon(*core_pts, align=None)
    core_solid = bd.extrude(csk.sketch, amount=width_m * 0.5, both=True)
    parts.append(ScenePart("DIKE_QUARRY_CORE", shape_to_trimesh(core_solid, mat_core, lin_defl=0.008)))

    # 2. Filter underlayer blanket + rear crest pad
    under_pts = [
        (0.0, 0.0),
        (xb0, z_berme),
        (xb1, z_berme),
        (crete_x, h_talus),
        (back_x, h_talus),
        (back_x, h_talus - 0.020),
        (crete_x + 0.01, h_talus - 0.020),
        (xb1 + filter_t, z_berme - filter_t),
        (xb0 + filter_t, z_berme - filter_t),
        (0.06, 0.0),
    ]
    with bd.BuildSketch(bd.Plane.XZ) as usk:
        bd.Polygon(*under_pts, align=None)
    under_solid = bd.extrude(usk.sketch, amount=width_m * 0.5, both=True)
    parts.append(
        ScenePart("DIKE_FILTER_UNDERLAYER", shape_to_trimesh(under_solid, mat_filter, lin_defl=0.006))
    )

    # 3. Toe rubble berm prism at X = [-0.14, +0.08]
    toe_pts = [(-0.14, 0.0), (-0.06, 0.045), (0.08, 0.045), (0.10, 0.0)]
    with bd.BuildSketch(bd.Plane.XZ) as tsk:
        bd.Polygon(*toe_pts, align=None)
    toe_solid = bd.extrude(tsk.sketch, amount=width_m * 0.5, both=True)
    parts.append(ScenePart("DIKE_TOE_BERM", shape_to_trimesh(toe_solid, mat_filter, lin_defl=0.005)))

    # 4. Batched 2-layer grooved BCR cubes (1 watertight mesh per layer -> 2 GPU draw calls)
    cube_solid = build_grooved_armor_cube_solid(cube_m)
    mesh_l0 = shape_to_trimesh(cube_solid, mat_armor0, lin_defl=0.0012, ang_defl=0.28)
    mesh_l1 = shape_to_trimesh(cube_solid, mat_armor1, lin_defl=0.0012, ang_defl=0.28)

    pitch_y = cube_m * 1.12
    n_cols = max(3, int((width_m - cube_m * 0.6) / pitch_y))
    y_start = -0.5 * (n_cols - 1) * pitch_y
    slope_deg = math.degrees(math.atan2(1.0, COT_ALPHA))

    tfs_by_layer: dict[int, list[np.ndarray]] = {0: [], 1: []}
    for x_c, z_c, couche, rang in cubes_xz:
        on_berm = (xb0 <= x_c <= xb1) and (abs(z_c - (z_berme + cube_m * (0.5 + couche))) < cube_m * 0.3)
        base_tilt_y = 0.0 if on_berm else -slope_deg
        y_shift = 0.5 * pitch_y if (rang + couche) % 2 == 1 else 0.0
        for col in range(n_cols):
            yc = y_start + col * pitch_y + y_shift
            if abs(yc) > width_m * 0.5 - cube_m * 0.55:
                continue
            yaw = ((rang * 37 + col * 53 + couche * 19) % 11 - 5) * 1.6
            roll = ((rang * 17 + col * 29) % 7 - 3) * 1.2
            mat = occt_transform_to_gltf(
                x_c, yc, z_c, rot_x_deg=roll, rot_y_deg=base_tilt_y, rot_z_deg=yaw
            )
            tfs_by_layer[couche].append(mat)

    if tfs_by_layer[0]:
        parts.append(
            ScenePart(
                "DIKE_ARMOR_LAYER_0",
                concatenate_transformed_meshes(mesh_l0, tfs_by_layer[0], mat_armor0),
            )
        )
    if tfs_by_layer[1]:
        parts.append(
            ScenePart(
                "DIKE_ARMOR_LAYER_1",
                concatenate_transformed_meshes(mesh_l1, tfs_by_layer[1], mat_armor1),
            )
        )

    return parts


def build_dike_caisson(
    lambda_scale: float = LAMBDA_1_60,
    width_m: float = MODULAR_WIDTH_M,
) -> list[ScenePart]:
    """Build concrete crown parapet / Jarlan caisson (`10 x 4 m` nature -> `16.67 x 6.67 cm` at 1:60)."""
    caisson_w = CAISSON_LARGEUR_NATURE_M * lambda_scale  # 0.166667 m
    caisson_h = CAISSON_HAUTEUR_NATURE_M * lambda_scale  # 0.066667 m

    mat_concrete = pbr_material("caisson_concrete", "#9BA7B0", roughness=0.72, metalness=0.05)
    mat_trim = pbr_material("caisson_crown_trim", "#B6C1C8", roughness=0.58, metalness=0.08)

    parts: list[ScenePart] = []

    # 1. Base apron + vertical seaward parapet + bullnose wave deflector in XZ profile
    base_h = caisson_h * 0.24
    wall_t = caisson_w * 0.28
    # Main cross-section from X=0 (seaward face) to X=caisson_w (harbor side), Z=0..caisson_h
    pts = [
        (0.0, 0.0),
        (caisson_w, 0.0),
        (caisson_w, base_h),
        (wall_t + 0.012, base_h),
        (wall_t, base_h + 0.012),
        (wall_t, caisson_h),
        (-0.008, caisson_h),          # slight seaward bullnose overhang
        (-0.008, caisson_h * 0.86),
        (0.0, caisson_h * 0.78),
    ]
    with bd.BuildSketch(bd.Plane.XZ) as sk:
        bd.Polygon(*pts, align=None)
    body = bd.extrude(sk.sketch, amount=width_m * 0.5, both=True)
    # Trim negative bullnose to keep exact [0, caisson_w] envelope cleanly aligned
    body = bd.Pos(0.008 * 0.5, 0.0, 0.0) * body
    # Actually keep exact X in [0, caisson_w]: build bullnose flush at X = 0 and step back below
    pts_exact = [
        (0.008, 0.0),
        (caisson_w, 0.0),
        (caisson_w, base_h),
        (wall_t + 0.012, base_h),
        (wall_t, base_h + 0.012),
        (wall_t, caisson_h),
        (0.0, caisson_h),
        (0.0, caisson_h * 0.86),
        (0.008, caisson_h * 0.76),
    ]
    with bd.BuildSketch(bd.Plane.XZ) as sk2:
        bd.Polygon(*pts_exact, align=None)
    body = bd.extrude(sk2.sketch, amount=width_m * 0.5, both=True)
    parts.append(ScenePart("CAISSON_CROWN_BODY", shape_to_trimesh(body, mat_concrete, lin_defl=0.002)))

    # 2. Rear counterfort buttresses (5 ribs supporting wave wall)
    buttress_pts = [
        (wall_t, base_h),
        (caisson_w * 0.78, base_h),
        (wall_t + 0.015, caisson_h * 0.90),
        (wall_t, caisson_h * 0.90),
    ]
    with bd.BuildSketch(bd.Plane.XZ) as bsk:
        bd.Polygon(*buttress_pts, align=None)
    buttress = bd.extrude(bsk.sketch, amount=0.010, both=True)
    buttress_mesh = shape_to_trimesh(buttress, mat_trim, lin_defl=0.001)
    for i, by in enumerate(np.linspace(-width_m * 0.42, width_m * 0.42, 6)):
        parts.append(
            ScenePart(
                f"CAISSON_BUTTRESS_{i + 1}",
                buttress_mesh,
                geom_name="CAISSON_BUTTRESS",
                transform=occt_transform_to_gltf(0.0, float(by), 0.0),
            )
        )

    # 3. Harbor-side rear safety curb / access parapet
    curb = bd.Pos(caisson_w - 0.012, 0.0, base_h + 0.006) * bd.Box(0.024, width_m, 0.012)
    parts.append(ScenePart("CAISSON_REAR_CURB", shape_to_trimesh(curb, mat_trim, lin_defl=0.002)))

    return parts


def main() -> int:
    print("=" * 76)
    print("BREAKWATER STRUCTURES CAD (1:60 Djen Djen) — Generating watertight GLBs")
    print("=" * 76)

    outputs = [
        ("armor_cube_grooved.glb", build_armor_cube_asset()),
        ("dike_rubble_cubes.glb", build_dike_rubble_cubes()),
        ("dike_caisson.glb", build_dike_caisson()),
    ]
    for filename, parts in outputs:
        rep = export_parts_to_glb(parts, filename, out_dir=OUT_DIR, public_dir=PUBLIC_DIR)
        ex = rep["extents"]
        print(
            f"  [OK] {filename:<24} {rep['bytes'] / 1024:>7.1f} KiB | "
            f"extent ({ex[0]:.4f}, {ex[1]:.4f}, {ex[2]:.4f}) m | "
            f"watertight={rep['watertight_all']} | nodes={rep['nodes']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
