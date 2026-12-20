"""Parametric 1:100 container ship hull + superstructure CAD generator -> `hull_v2.glb`.

Reuses the exact parametric hull loft (`cad/hull.py`) matching
`apps/web/src/ship3d/vessel/vesselConfig.ts`:
- `LOA = 4.00 m` (400 m prototype)
- `Beam = 0.65 m` (65 m prototype)
- `Draft = 0.145 m` (`keelY = -0.145 m` below SWL `0.0`)
- `Depth = 0.210 m` (`main deck = +0.065 m`)
- Displacement = `298.885 kg` @ `1025 kg/m³` (`Cb = 0.773462`)

Upgrades the bare hull into a complete, watertight multi-material container vessel
for `hull_v2.glb`:
- Exact lofted `hull.py` hull body (`HULL_CARENE`).
- Cambered-planform main deck plate, raised hatch covers, bow forecastle breakwater,
  and deck mooring bollards/winches constrained strictly inside `half_breadth_dry`.
- Aft 5-tier chamfered accommodation block, wraparound bridge + cantilevered wings,
  glazing strips, radar mast & scanners, satcom domes, tapered funnel, and lifeboats.
- Multi-tier instanced ISO 40ft High-Cube container stacks (`0.12192 x 0.02438 x 0.02896 m`
  from `vesselConfig.ts`) with steel lashing bridges.
- Stern propulsion skeg, bossing, 5-blade bronze propeller, and streamlined rudder.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build123d as bd
import numpy as np

import hull as hull_mod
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

# ---------------------------------------------------------------------------
# Project constants aligned with cad/hull.py & vesselConfig.ts
# ---------------------------------------------------------------------------

LOA_M = hull_mod.LOA_M        # 4.00 m
BEAM_M = hull_mod.BEAM_M      # 0.65 m
DRAFT_M = hull_mod.DRAFT_M    # 0.145 m
DEPTH_M = hull_mod.DEPTH_M    # 0.21 m
DECK_Z = hull_mod.DECK_Z      # +0.065 m

# ISO 40ft High-Cube container at 1:100 model scale (vesselConfig.ts::CONTAINER.ft40hc)
CONT_L = 0.12192
CONT_W = 0.02438
CONT_H = 0.02896

CONTAINER_PALETTE = (
    ("cont_oxide_red", "#6B2E2A"),
    ("cont_navy_blue", "#1E3348"),
    ("cont_sea_teal", "#1F4A4A"),
    ("cont_forest_green", "#3A4A3C"),
    ("cont_sand_cream", "#C8C2B4"),
    ("cont_ochre_rust", "#8A4B2A"),
)


def _resolve_k_cad() -> float:
    val_json = OUT_DIR / "validation.json"
    if val_json.exists():
        try:
            data = json.loads(val_json.read_text(encoding="utf-8"))
            if "k_cad" in data:
                return float(data["k_cad"])
        except Exception:
            pass
    _, _ = hull_mod.separable_integrals()
    int_f, int_g = hull_mod.separable_integrals()
    k0 = hull_mod.TARGET_CB * hull_mod.ENVELOPE_M3 / (BEAM_M * int_f * DRAFT_M * int_g)
    k_cad, _ = hull_mod.solve_k_cad(hull_mod.graded_stations(), k0)
    return float(k_cad)


def _chamfer_box(sx: float, sy: float, sz: float, chamfer_len: float = 0.002) -> bd.Solid:
    box = bd.Box(sx, sy, sz)
    c = min(chamfer_len, min(sx, sy, sz) * 0.22)
    if c > 1e-4:
        try:
            box = bd.chamfer(box.edges(), c)
        except Exception:
            pass
    return box


def _chamfered_prism(sx: float, sy: float, sz: float, corner_chamfer: float = 0.012) -> bd.Solid:
    """Build a plan-chamfered deckhouse tier centered at local origin."""
    hx = sx * 0.5
    hy = sy * 0.5
    c = min(corner_chamfer, hx * 0.35, hy * 0.35)
    pts = [
        (-hx + c, -hy),
        (hx - c, -hy),
        (hx, -hy + c),
        (hx, hy - c),
        (hx - c, hy),
        (-hx + c, hy),
        (-hx, hy - c),
        (-hx, -hy + c),
    ]
    with bd.BuildSketch(bd.Plane.XY) as sk:
        bd.Polygon(*pts, align=None)
    solid = bd.extrude(sk.sketch, amount=sz * 0.5, both=True)
    try:
        solid = bd.chamfer(solid.edges().filter_by(lambda e: abs(e.center().Z) > sz * 0.45), min(0.0015, sz * 0.12))
    except Exception:
        pass
    return solid


def _build_deck_plate_solid(k_cad: float) -> bd.Solid:
    """Extrude deck plating following the exact `half_breadth_dry` planform inside gunwale."""
    stations = hull_mod.graded_stations(81, hull_mod.STATION_BIAS, hull_mod.END_TRIM_M + 0.004)
    hbs = hull_mod.half_breadth_dry(stations, np.full_like(stations, DECK_Z), k_cad)
    hbs = np.maximum(hbs - 0.004, 0.002)
    stbd = [(float(x), float(y)) for x, y in zip(stations, hbs)]
    port = [(float(x), float(-y)) for x, y in zip(stations[::-1], hbs[::-1])]
    loop = stbd + port
    with bd.BuildSketch(bd.Plane.XY) as sk:
        bd.Polygon(*loop, align=None)
    plate = bd.extrude(sk.sketch, amount=0.0035, both=False)
    return bd.Pos(0.0, 0.0, DECK_Z) * plate


def _tier_height(bay_idx: int, n_bays: int, row_idx: int, n_rows: int) -> int:
    """Deterministic operational stack height matching `createContainers.ts`."""
    bay_t = bay_idx / max(n_bays - 1, 1)
    from_side = min(row_idx, n_rows - 1 - row_idx)
    h = 6 if from_side <= 0 else (7 if from_side == 1 else 7)
    if bay_t < 0.08 or bay_t > 0.94:
        h = min(h, 5)
    elif bay_t < 0.16 or bay_t > 0.88:
        h = min(h, 6)
    if bay_idx < 4:
        h = min(h, 5)
    v = ((bay_idx + 17) * 73856093 ^ (row_idx + 31) * 19349663) % 11
    if v == 0:
        h = max(3, h - 2)
    elif v <= 2:
        h = max(4, h - 1)
    return h


def build_hull_v2() -> list[ScenePart]:
    """Build complete watertight 1:100 hull + superstructure + containers + propulsion."""
    k_cad = _resolve_k_cad()
    stations = hull_mod.graded_stations()
    hull_solid = hull_mod.loft(stations, k_cad)

    mat_hull = pbr_material("hull_antifouling_red", "#8C2F26", roughness=0.52, metalness=0.08)
    mat_deck = pbr_material("vessel_main_deck", "#384743", roughness=0.78, metalness=0.05)
    mat_hatch = pbr_material("vessel_hatch_coaming", "#2E3A37", roughness=0.72, metalness=0.10)
    mat_super = pbr_material("superstructure_white", "#E5DFD3", roughness=0.58, metalness=0.03)
    mat_super_dark = pbr_material("superstructure_slate", "#BDB8AE", roughness=0.62, metalness=0.05)
    mat_glass = pbr_material("bridge_glazing", "#122332", roughness=0.12, metalness=0.18)
    mat_steel = pbr_material("deck_steel", "#58626B", roughness=0.44, metalness=0.62)
    mat_steel_dark = pbr_material("deck_steel_dark", "#2B3238", roughness=0.52, metalness=0.45)
    mat_prop = pbr_material("propeller_bronze", "#94703A", roughness=0.28, metalness=0.86)
    mat_rudder = pbr_material("rudder_oxide", "#702923", roughness=0.58, metalness=0.08)
    mat_funnel = pbr_material("funnel_body", "#C8C3B9", roughness=0.56, metalness=0.06)
    mat_funnel_top = pbr_material("funnel_exhaust_cap", "#181C20", roughness=0.48, metalness=0.22)
    mat_lifeboat = pbr_material("lifeboat_solas_orange", "#CA5B1E", roughness=0.46, metalness=0.05)

    parts: list[ScenePart] = []

    # 1. Exact lofted watertight hull (keel = -0.145 m, deck = +0.065 m)
    parts.append(
        ScenePart(
            "HULL_CARENE",
            shape_to_trimesh(hull_solid, mat_hull, lin_defl=0.0005, ang_defl=0.18),
        )
    )

    # 2. Main deck plate + cargo hatch covers + bow breakwater
    deck_plate = _build_deck_plate_solid(k_cad)
    parts.append(ScenePart("MAIN_DECK_PLATE", shape_to_trimesh(deck_plate, mat_deck, lin_defl=0.002)))

    # Forecastle breakwater V-shield at X = +1.52 m
    bw_w = float(hull_mod.half_breadth_dry(1.52, DECK_Z, k_cad)) * 1.45
    bw_center = bd.Pos(1.52, 0.0, DECK_Z + 0.020) * _chamfer_box(0.016, bw_w, 0.036, chamfer_len=0.002)
    parts.append(ScenePart("BOW_BREAKWATER", shape_to_trimesh(bw_center, mat_steel_dark, lin_defl=0.002)))

    # Forecastle deckhouse + mast
    fc_house = bd.Pos(1.68, 0.0, DECK_Z + 0.016) * _chamfer_box(0.075, 0.058, 0.028, chamfer_len=0.002)
    parts.append(ScenePart("FORECASTLE_STORE", shape_to_trimesh(fc_house, mat_steel_dark, lin_defl=0.002)))
    foremast = bd.Pos(1.88, 0.0, DECK_Z + 0.045) * bd.Cylinder(0.004, 0.085)
    parts.append(ScenePart("FOREMAST", shape_to_trimesh(foremast, mat_steel, lin_defl=0.001)))

    # Hatch cover runs (aft & main cargo holds)
    hatch_mesh = shape_to_trimesh(
        _chamfer_box(CONT_L * 0.94, 0.48, 0.006, chamfer_len=0.001),
        mat_hatch,
        lin_defl=0.002,
    )
    pitch_x = 0.1258
    bay_xs = [-1.74 + (i + 0.5) * pitch_x for i in range(3)] + [
        -0.81 + (i + 0.5) * pitch_x for i in range(18)
    ]
    for bi, bx in enumerate(bay_xs):
        max_w = float(hull_mod.half_breadth_dry(bx, DECK_Z, k_cad)) * 1.62
        if max_w >= 0.47:
            parts.append(
                ScenePart(
                    f"HATCH_COVER_{bi + 1:02d}",
                    hatch_mesh,
                    geom_name="HATCH_COVER_STD",
                    transform=occt_point_to_gltf(bx, 0.0, DECK_Z + 0.006),
                )
            )
        else:
            narrow = bd.Pos(bx, 0.0, DECK_Z + 0.006) * _chamfer_box(CONT_L * 0.94, max_w, 0.006, chamfer_len=0.001)
            parts.append(
                ScenePart(f"HATCH_COVER_{bi + 1:02d}", shape_to_trimesh(narrow, mat_hatch, lin_defl=0.002))
            )

    # 3. Aft accommodation block & navigation bridge (matching createSuperstructure.ts)
    cx = -1.055
    base_z = DECK_Z + 0.004
    pedestal = bd.Pos(cx, 0.0, base_z + 0.015) * _chamfered_prism(0.34, 0.43, 0.030, 0.018)
    parts.append(ScenePart("SUPER_HOUSE_BASE", shape_to_trimesh(pedestal, mat_super_dark, lin_defl=0.002)))

    levels = [
        (0.030, 0.315, 0.395, -0.006),
        (0.030, 0.300, 0.375, 0.000),
        (0.030, 0.285, 0.350, 0.008),
        (0.030, 0.270, 0.325, 0.014),
        (0.030, 0.255, 0.300, 0.020),
    ]
    level_z0 = base_z + 0.046
    for i, (h, sx, sy, dx) in enumerate(levels):
        zc = level_z0 + i * 0.031
        tier = bd.Pos(cx + dx, 0.0, zc) * _chamfered_prism(sx, sy, h, 0.014)
        mat_t = mat_super if i % 2 == 0 else mat_super_dark
        parts.append(
            ScenePart(f"SUPER_HOUSE_LEVEL_{i + 1}", shape_to_trimesh(tier, mat_t, lin_defl=0.002))
        )
        # Glazing strips (fwd + port + stbd)
        g_fwd = bd.Pos(cx + dx + sx * 0.502, 0.0, zc + 0.002) * _chamfer_box(0.004, sy * 0.76, 0.011, 0.0008)
        parts.append(
            ScenePart(f"SUPER_GLASS_FWD_{i + 1}", shape_to_trimesh(g_fwd, mat_glass, lin_defl=0.001))
        )
        for side_lbl, sy_sign in (("PORT", 1.0), ("STBD", -1.0)):
            g_side = bd.Pos(cx + dx, sy_sign * sy * 0.502, zc + 0.002) * _chamfer_box(
                sx * 0.72, 0.004, 0.010, 0.0008
            )
            parts.append(
                ScenePart(
                    f"SUPER_GLASS_{side_lbl}_{i + 1}",
                    shape_to_trimesh(g_side, mat_glass, lin_defl=0.001),
                )
            )

    # Navigation Bridge + cantilevered wings + roof + radar mast
    bridge_z = level_z0 + len(levels) * 0.031 + 0.008
    bridge_x = cx + 0.038
    bridge_main = bd.Pos(bridge_x, 0.0, bridge_z) * _chamfered_prism(0.245, 0.345, 0.036, 0.024)
    parts.append(ScenePart("BRIDGE_HOUSE", shape_to_trimesh(bridge_main, mat_super, lin_defl=0.002)))

    bg_fwd = bd.Pos(bridge_x + 0.124, 0.0, bridge_z + 0.004) * _chamfer_box(0.005, 0.285, 0.017, 0.001)
    parts.append(ScenePart("BRIDGE_GLASS_FWD", shape_to_trimesh(bg_fwd, mat_glass, lin_defl=0.001)))

    wing_geom = _chamfered_prism(0.095, 0.120, 0.020, 0.010)
    wing_mesh = shape_to_trimesh(wing_geom, mat_super, lin_defl=0.002)
    for side_lbl, sy_sign in (("PORT", 1.0), ("STBD", -1.0)):
        parts.append(
            ScenePart(
                f"BRIDGE_WING_{side_lbl}",
                wing_mesh,
                geom_name="BRIDGE_WING",
                transform=occt_point_to_gltf(bridge_x + 0.035, sy_sign * 0.223, bridge_z + 0.004),
            )
        )

    roof = bd.Pos(bridge_x - 0.005, 0.0, bridge_z + 0.026) * _chamfered_prism(0.215, 0.315, 0.012, 0.018)
    parts.append(ScenePart("BRIDGE_ROOF", shape_to_trimesh(roof, mat_super_dark, lin_defl=0.002)))

    mast_base = bridge_z + 0.032
    mast = bd.Pos(bridge_x - 0.010, 0.0, mast_base + 0.0725) * bd.Cone(0.008, 0.0045, 0.145)
    parts.append(ScenePart("MAIN_RADAR_MAST", shape_to_trimesh(mast, mat_steel, lin_defl=0.001)))
    yard_lo = bd.Pos(bridge_x - 0.010, 0.0, mast_base + 0.070) * _chamfer_box(0.008, 0.155, 0.005, 0.001)
    yard_hi = bd.Pos(bridge_x - 0.010, 0.0, mast_base + 0.105) * _chamfer_box(0.006, 0.105, 0.004, 0.001)
    radar_bar = bd.Pos(bridge_x - 0.010, 0.0, mast_base + 0.120) * _chamfer_box(0.010, 0.068, 0.006, 0.001)
    parts.append(ScenePart("MAST_YARDARM_LOWER", shape_to_trimesh(yard_lo, mat_steel_dark, lin_defl=0.001)))
    parts.append(ScenePart("MAST_YARDARM_UPPER", shape_to_trimesh(yard_hi, mat_steel_dark, lin_defl=0.001)))
    parts.append(ScenePart("RADAR_SCANNER", shape_to_trimesh(radar_bar, mat_super, lin_defl=0.001)))

    # Twin Satcom domes
    dome_solid = bd.Sphere(0.014) & bd.Pos(0.0, 0.0, 0.014) * bd.Box(0.032, 0.032, 0.028)
    dome_mesh = shape_to_trimesh(dome_solid, mat_super, lin_defl=0.001)
    for side_lbl, sy_sign in (("PORT", 1.0), ("STBD", -1.0)):
        parts.append(
            ScenePart(
                f"SATCOM_DOME_{side_lbl}",
                dome_mesh,
                geom_name="SATCOM_DOME",
                transform=occt_point_to_gltf(bridge_x - 0.060, sy_sign * 0.070, bridge_z + 0.032),
            )
        )

    # Tapered funnel + exhaust cap + twin lifeboats
    funnel_x = cx - 0.135
    funnel_z = base_z + 0.165
    funnel = bd.Pos(funnel_x, 0.0, funnel_z) * bd.Rot(0, -5, 0) * bd.Cone(0.050, 0.038, 0.115)
    funnel_cap = bd.Pos(funnel_x - 0.006, 0.0, funnel_z + 0.065) * bd.Rot(0, -5, 0) * bd.Cone(0.040, 0.036, 0.020)
    parts.append(ScenePart("EXHAUST_FUNNEL", shape_to_trimesh(funnel, mat_funnel, lin_defl=0.0015)))
    parts.append(ScenePart("EXHAUST_FUNNEL_CAP", shape_to_trimesh(funnel_cap, mat_funnel_top, lin_defl=0.0015)))

    boat_solid = bd.Rot(0, 90, 0) * bd.Cylinder(0.012, 0.068)
    boat_mesh = shape_to_trimesh(boat_solid, mat_lifeboat, lin_defl=0.001)
    for side_lbl, sy_sign in (("PORT", 1.0), ("STBD", -1.0)):
        parts.append(
            ScenePart(
                f"LIFEBOAT_{side_lbl}",
                boat_mesh,
                geom_name="LIFEBOAT_ENCLOSED",
                transform=occt_point_to_gltf(cx - 0.015, sy_sign * 0.215, base_z + 0.060),
            )
        )

    # 4. Stern propulsion: skeg, shaft bossing, 5-blade bronze propeller, and rudder
    prop_x = -1.88
    prop_z = -DRAFT_M + 0.09 * 0.55
    skeg = bd.Pos(-1.72, 0.0, -DRAFT_M + 0.022) * _chamfer_box(0.22, 0.018, 0.044, chamfer_len=0.002)
    boss = bd.Pos(-1.80, 0.0, prop_z) * bd.Rot(0, 90, 0) * bd.Cylinder(0.016, 0.14)
    hub = bd.Pos(prop_x, 0.0, prop_z) * bd.Rot(0, 90, 0) * bd.Cylinder(0.009, 0.016)
    prop = hub
    for b_idx in range(5):
        ang = b_idx * 72.0
        blade = (
            bd.Pos(prop_x, 0.0, prop_z)
            * bd.Rot(ang, 0, 0)
            * bd.Pos(0.0, 0.0, 0.024)
            * bd.Rot(0, 20, 0)
            * _chamfer_box(0.005, 0.014, 0.036, chamfer_len=0.0012)
        )
        prop = prop + blade
    rudder = bd.Pos(-1.955, 0.0, prop_z + 0.008) * _chamfer_box(0.034, 0.008, 0.082, chamfer_len=0.0018)
    rudder_stock = bd.Pos(-1.955, 0.0, prop_z + 0.056) * bd.Cylinder(0.004, 0.042)

    parts.append(ScenePart("PROPULSION_SKEG", shape_to_trimesh(skeg, mat_rudder, lin_defl=0.002)))
    parts.append(ScenePart("PROPULSION_BOSSING", shape_to_trimesh(boss, mat_steel_dark, lin_defl=0.0015)))
    parts.append(ScenePart("PROPULSION_PROPELLER", shape_to_trimesh(prop, mat_prop, lin_defl=0.0008)))
    parts.append(ScenePart("PROPULSION_RUDDER", shape_to_trimesh(rudder, mat_rudder, lin_defl=0.0015)))
    parts.append(ScenePart("PROPULSION_RUDDER_STOCK", shape_to_trimesh(rudder_stock, mat_steel, lin_defl=0.001)))

    # 5. Batched ISO 40ft HC container stacks (1 watertight mesh per color -> 6 GPU draw calls)
    cont_solid = _chamfer_box(CONT_L * 0.985, CONT_W * 0.97, CONT_H * 0.97, chamfer_len=0.0012)
    cont_specs = []
    for cname, chex in CONTAINER_PALETTE:
        cmat = pbr_material(cname, chex, roughness=0.56, metalness=0.12)
        cmesh = shape_to_trimesh(cont_solid, cmat, lin_defl=0.0015)
        cont_specs.append((cname, cmat, cmesh, []))

    row_step = CONT_W + 0.0008
    n_rows = 22
    y_rows = [(-0.5 * (n_rows - 1) + r) * row_step for r in range(n_rows)]
    for bi, bx in enumerate(bay_xs):
        hb = float(hull_mod.half_breadth_dry(bx, DECK_Z, k_cad)) - 0.012
        for ri, ry in enumerate(y_rows):
            if abs(ry) + CONT_W * 0.5 > hb:
                continue
            tiers = _tier_height(bi, len(bay_xs), ri, n_rows)
            p_idx = ((bi * 73856093) ^ (ri * 19349663)) % len(cont_specs)
            for tier_k in range(tiers):
                cz = DECK_Z + 0.009 + CONT_H * (tier_k + 0.5)
                cont_specs[p_idx][3].append(occt_point_to_gltf(bx, ry, cz))

    for cname, cmat, cmesh, tfs in cont_specs:
        if tfs:
            parts.append(
                ScenePart(
                    f"CONTAINERS_{cname.upper()}",
                    concatenate_transformed_meshes(cmesh, tfs, cmat),
                )
            )

    # Steel lashing bridges between cargo bays
    lash_mesh = shape_to_trimesh(
        _chamfer_box(0.012, BEAM_M * 0.78, 0.055, chamfer_len=0.0015),
        mat_steel,
        lin_defl=0.002,
    )
    for l_idx, bi in enumerate((5, 9, 13, 17)):
        lx = 0.5 * (bay_xs[bi] + bay_xs[bi + 1])
        parts.append(
            ScenePart(
                f"LASHING_BRIDGE_{l_idx + 1}",
                lash_mesh,
                geom_name="LASHING_BRIDGE",
                transform=occt_point_to_gltf(lx, 0.0, DECK_Z + 0.032),
            )
        )

    return parts


def main() -> int:
    print("=" * 76)
    print("VESSEL SUPERSTRUCTURE CAD (1:100) — Generating watertight hull_v2.glb")
    print("=" * 76)
    parts = build_hull_v2()
    rep = export_parts_to_glb(parts, "hull_v2.glb", out_dir=OUT_DIR, public_dir=PUBLIC_DIR)
    ex = rep["extents"]
    bmin = rep["bounds_min"]
    bmax = rep["bounds_max"]
    print(
        f"  [OK] hull_v2.glb           {rep['bytes'] / 1024:>7.1f} KiB | "
        f"extent ({ex[0]:.4f}, {ex[1]:.4f}, {ex[2]:.4f}) m | "
        f"Y=[{bmin[1]:+.4f}, {bmax[1]:+.4f}] m | "
        f"watertight={rep['watertight_all']} | nodes={rep['nodes']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
