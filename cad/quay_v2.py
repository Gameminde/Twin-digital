"""Parametric port berth v2 CAD generator (`build123d` -> `poste_a_quai_v2.glb`).

Replaces the flat rectangular block of `poste_a_quai.glb` with a realistic
1:100 scale port container berth (`7.20 m` length = `720 m` prototype, covering the
`4.00 m` ship + `4.71 m` mooring arrangement with generous safety margins):
- Ribbed concrete apron deck (`Z_occt = +0.180 m`) with chamfered seaward cope nose
  and recessed counterfort buttress bays down to `-0.120 m` below waterline (`Z = 0`).
- Safety yellow coping edge curb (`#DDA422`) and twin gantry crane rail plinths.
- 17 cone marine rubber fenders with UHMW-PE steel frontal rubbing pads along the
  berth face (`Y_occt = 0`, protruding seaward toward `-Y_occt` / `+Z_gltf`).
- 11 heavy harbor bollards positioned along the full berth (including `x = ±1.70 m`
  matching `VesselMotionViewport.tsx` mooring line attachments).
- 3 vertical steel & safety-yellow access ladders descending below waterline.

Coordinate convention (aligned 1:1 with `apps/web/src/ship3d/vessel/quay.ts`)
----------------------------------------------------------------------------
- `X`: along berth (`[-3.60, +3.60] m`).
- `Z_occt` (`Y_gltf`): vertical datum, `0.0` = waterline (`[-0.120, +0.214] m`).
- `Y_occt` (`-Z_gltf`): cross-berth, `0.0` = seaward concrete mask face, `+0.55 m`
  toward land, `-0.026 m` seaward fender face.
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
    occt_transform_to_gltf,
    pbr_material,
    shape_to_trimesh,
)

# ---------------------------------------------------------------------------
# 1:100 Berth dimensions — synced with quay.ts / 01-cad-tooling.e2e.mjs
# ---------------------------------------------------------------------------

SCALE_1_100 = 1.0 / 100.0
QUAY_LENGTH_M = 7.20       # >= 6.5 m E2E contract, covers 4.71 m vessel + mooring
QUAY_APRON_DEPTH_M = 0.55  # 55 m real landward apron
QUAY_CROWN_Z_M = 0.180     # +18 m above SWL (QUAY_CROWN_ABOVE_WATER_M)
QUAY_FOOT_Z_M = -0.120     # -12 m below SWL (QUAY_FOOT_BELOW_WATER_M)
DECK_SLAB_T_M = 0.042
FENDER_PITCH_M = 0.40


def _chamfer_box(sx: float, sy: float, sz: float, chamfer_len: float = 0.003) -> bd.Solid:
    box = bd.Box(sx, sy, sz)
    c = min(chamfer_len, min(sx, sy, sz) * 0.22)
    if c > 1e-4:
        try:
            box = bd.chamfer(box.edges(), c)
        except Exception:
            pass
    return box


def _build_quay_bollard_solid(scale_m: float = 0.00082) -> tuple[bd.Solid, bd.Solid]:
    """Build a crisp two-tone cast-iron + safety-yellow T-head quay bollard in meters.

    Base sits on Z = 0; height ~0.032 m (3.2 m prototype scale for readability).
    """
    h_tot = 40.0 * scale_m
    r_base = 13.0 * scale_m
    t_base = 5.5 * scale_m
    r_shaft = 7.2 * scale_m
    r_head = 11.5 * scale_m
    h_head = 7.0 * scale_m

    base = bd.Cylinder(r_base, t_base, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN))
    try:
        base = bd.chamfer(
            [e for e in base.edges() if abs(e.center().Z - t_base) < 1e-6],
            t_base * 0.28,
        )
    except Exception:
        pass

    # Cast-iron column + 4 stiffening ribs merged cleanly
    col = bd.Pos(0.0, 0.0, t_base * 0.8) * bd.Cone(
        r_shaft * 1.12,
        r_shaft * 0.96,
        h_tot - t_base * 0.8 - h_head * 0.6,
        align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN),
    )
    iron_body = base + col
    for idx in range(4):
        rib = (
            bd.Pos(0.0, 0.0, t_base * 0.9)
            * bd.Rot(0, 0, idx * 90.0)
            * bd.Pos(r_shaft * 0.85, 0.0, 0.0)
            * bd.Box(
                r_base * 0.42,
                2.2 * scale_m,
                (h_tot - h_head) * 0.42,
                align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN),
            )
        )
        iron_body = iron_body + rib

    # Mushroom cap head (distinct safety-yellow piece resting on top of column)
    z_cap = h_tot - h_head
    cap = bd.Pos(0.0, 0.0, z_cap) * bd.Cone(
        r_head,
        r_head * 0.78,
        h_head,
        align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.MIN),
    )
    try:
        cap = bd.chamfer(cap.edges(), h_head * 0.14)
    except Exception:
        pass

    return iron_body, cap


def _build_fender_unit() -> tuple[bd.Solid, bd.Solid]:
    """Build rubber cone fender + frontal UHMW-PE steel rubbing pad protruding toward -Y_occt."""
    rubber_depth = 0.018
    pad_depth = 0.008
    pad_w = 0.044
    pad_h = 0.088

    cone = (
        bd.Pos(0.0, -rubber_depth * 0.5, 0.0)
        * bd.Rot(90, 0, 0)
        * bd.Cone(0.024, 0.015, rubber_depth, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER))
    )
    pad = bd.Pos(0.0, -(rubber_depth + pad_depth * 0.5), 0.0) * _chamfer_box(
        pad_w, pad_depth, pad_h, chamfer_len=0.0025
    )
    return cone, pad


def build_quay_v2(
    length_m: float = QUAY_LENGTH_M,
    apron_depth_m: float = QUAY_APRON_DEPTH_M,
    crown_z: float = QUAY_CROWN_Z_M,
    foot_z: float = QUAY_FOOT_Z_M,
) -> list[ScenePart]:
    """Assemble detailed ribbed concrete quay apron, fenders, bollards, rails, and ladders."""
    mat_deck = pbr_material("quay_deck_concrete", "#96A3AA", roughness=0.78, metalness=0.04)
    mat_wall = pbr_material("quay_wall_concrete", "#77848C", roughness=0.86, metalness=0.03)
    mat_sub = pbr_material("quay_submerged_concrete", "#5C6870", roughness=0.90, metalness=0.02)
    mat_curb = pbr_material("quay_safety_yellow", "#DDA422", roughness=0.52, metalness=0.08)
    mat_rail = pbr_material("quay_crane_rail", "#4C555E", roughness=0.35, metalness=0.75)
    mat_rubber = pbr_material("fender_marine_rubber", "#1C2024", roughness=0.90, metalness=0.02)
    mat_pad = pbr_material("fender_uhmw_pad", "#234A6B", roughness=0.45, metalness=0.25)
    mat_iron = pbr_material("bollard_cast_iron", "#2B3136", roughness=0.55, metalness=0.60)
    mat_ladder = pbr_material("ladder_galvanized_steel", "#A4B0B8", roughness=0.38, metalness=0.72)

    parts: list[ScenePart] = []

    # 1. Cantilevered concrete apron deck slab with chamfered seaward cope
    deck_cz = crown_z - DECK_SLAB_T_M * 0.5
    deck = bd.Pos(0.0, apron_depth_m * 0.5, deck_cz) * _chamfer_box(
        length_m, apron_depth_m, DECK_SLAB_T_M, chamfer_len=0.005
    )
    parts.append(ScenePart("QUAY_DECK_APRON", shape_to_trimesh(deck, mat_deck, lin_defl=0.005)))

    # 2. Recessed retaining wall behind counterfort bays (Y_occt in [0.13, apron_depth_m])
    wall_h = (crown_z - DECK_SLAB_T_M) - foot_z
    wall_cz = 0.5 * ((crown_z - DECK_SLAB_T_M) + foot_z)
    wall_y0 = 0.13
    wall_t = apron_depth_m - wall_y0
    wall_cy = wall_y0 + wall_t * 0.5
    rear_wall = bd.Pos(0.0, wall_cy, wall_cz) * _chamfer_box(
        length_m, wall_t, wall_h, chamfer_len=0.004
    )
    parts.append(ScenePart("QUAY_RETAINING_WALL", shape_to_trimesh(rear_wall, mat_wall, lin_defl=0.005)))

    # 3. Bottom pile-cap footing beam along seaward toe (Z in [-0.120, -0.090])
    toe_beam = bd.Pos(0.0, 0.065, foot_z + 0.015) * _chamfer_box(
        length_m, 0.13, 0.030, chamfer_len=0.003
    )
    parts.append(ScenePart("QUAY_TOE_FOOTING", shape_to_trimesh(toe_beam, mat_sub, lin_defl=0.004)))

    # 4. 17 vertical counterfort buttress ribs creating relief bays under the apron
    rib_h = (crown_z - DECK_SLAB_T_M) - (foot_z + 0.030)
    rib_cz = 0.5 * ((crown_z - DECK_SLAB_T_M) + (foot_z + 0.030))
    rib_mesh = shape_to_trimesh(
        _chamfer_box(0.068, 0.132, rib_h, chamfer_len=0.004),
        mat_wall,
        lin_defl=0.004,
    )
    for idx, rx in enumerate(np.linspace(-length_m * 0.47, length_m * 0.47, 17)):
        parts.append(
            ScenePart(
                f"QUAY_COUNTERFORT_RIB_{idx + 1:02d}",
                rib_mesh,
                geom_name="QUAY_COUNTERFORT_RIB",
                transform=occt_point_to_gltf(float(rx), 0.066, rib_cz),
            )
        )

    # 5. Horizontal seaward cope beam fascia under deck edge (gives crisp fender mounting face)
    cope_fascia = bd.Pos(0.0, 0.032, 0.042) * _chamfer_box(
        length_m, 0.064, 0.196, chamfer_len=0.003
    )
    parts.append(ScenePart("QUAY_FENDER_FASCIA_BEAM", shape_to_trimesh(cope_fascia, mat_wall, lin_defl=0.004)))

    # 6. Safety yellow cope edge stripe + expansion-joint concrete deck blocks
    curb_seg_mesh = shape_to_trimesh(
        _chamfer_box(0.54, 0.022, 0.004, chamfer_len=0.001),
        mat_curb,
        lin_defl=0.002,
    )
    for idx, cx in enumerate(np.linspace(-length_m * 0.45, length_m * 0.45, 12)):
        parts.append(
            ScenePart(
                f"QUAY_COPE_STRIPE_{idx + 1:02d}",
                curb_seg_mesh,
                geom_name="QUAY_COPE_STRIPE",
                transform=occt_point_to_gltf(float(cx), 0.020, crown_z + 0.002),
            )
        )

    # 7. Twin container-gantry crane rails along apron
    rail_mesh = shape_to_trimesh(
        _chamfer_box(length_m - 0.16, 0.014, 0.008, chamfer_len=0.0015),
        mat_rail,
        lin_defl=0.003,
    )
    for idx, ry in enumerate((0.18, 0.44)):
        parts.append(
            ScenePart(
                f"QUAY_CRANE_RAIL_{idx + 1}",
                rail_mesh,
                geom_name="QUAY_CRANE_RAIL",
                transform=occt_point_to_gltf(0.0, ry, crown_z + 0.004),
            )
        )

    # 8. 17 Marine fenders along seaward face (avoiding ladder stations at x = ±1.90, 0.0)
    cone_solid, pad_solid = _build_fender_unit()
    cone_mesh = shape_to_trimesh(cone_solid, mat_rubber, lin_defl=0.0015)
    pad_mesh = shape_to_trimesh(pad_solid, mat_pad, lin_defl=0.0015)

    fender_xs = [float(x) for x in np.linspace(-3.20, 3.20, 17)]
    ladder_xs = (-1.90, 0.0, 1.90)
    for idx, fx in enumerate(fender_xs):
        # Shift slightly if colliding with ladder station
        x_adj = fx + 0.12 if any(abs(fx - lx) < 0.08 for lx in ladder_xs) else fx
        parts.append(
            ScenePart(
                f"QUAY_FENDER_RUBBER_{idx + 1:02d}",
                cone_mesh,
                geom_name="QUAY_FENDER_RUBBER",
                transform=occt_point_to_gltf(x_adj, 0.0, 0.032),
            )
        )
        parts.append(
            ScenePart(
                f"QUAY_FENDER_PAD_{idx + 1:02d}",
                pad_mesh,
                geom_name="QUAY_FENDER_PAD",
                transform=occt_point_to_gltf(x_adj, 0.0, 0.032),
            )
        )

    # 9. 11 Harbor bollards along the quay cope (aligned with ±1.70 m ship mooring lines)
    iron_solid, cap_solid = _build_quay_bollard_solid()
    iron_mesh = shape_to_trimesh(iron_solid, mat_iron, lin_defl=0.0005)
    cap_mesh = shape_to_trimesh(cap_solid, mat_curb, lin_defl=0.0005)
    bollard_xs = (-3.25, -2.50, -1.70, -1.10, -0.50, 0.0, 0.50, 1.10, 1.70, 2.50, 3.25)
    for idx, bx in enumerate(bollard_xs):
        tf = occt_point_to_gltf(bx, 0.068, crown_z)
        parts.append(
            ScenePart(
                f"QUAY_BOLLARD_BASE_{idx + 1:02d}",
                iron_mesh,
                geom_name="QUAY_BOLLARD_BASE",
                transform=tf,
            )
        )
        parts.append(
            ScenePart(
                f"QUAY_BOLLARD_CAP_{idx + 1:02d}",
                cap_mesh,
                geom_name="QUAY_BOLLARD_CAP",
                transform=tf,
            )
        )

    # 10. 3 Vertical quay safety access ladders descending from +0.18 m to -0.08 m
    lad_h = crown_z - (-0.080)
    lad_cz = 0.5 * (crown_z + (-0.080))
    stringer_mesh = shape_to_trimesh(
        bd.Cylinder(0.0035, lad_h, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER)),
        mat_ladder,
        lin_defl=0.001,
    )
    rung_mesh = shape_to_trimesh(
        bd.Rot(0, 90, 0)
        * bd.Cylinder(0.0028, 0.044, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER)),
        mat_curb,
        lin_defl=0.001,
    )
    for l_idx, lx in enumerate(ladder_xs):
        for s_idx, sx in enumerate((-0.022, 0.022)):
            parts.append(
                ScenePart(
                    f"QUAY_LADDER_{l_idx + 1}_RAIL_{s_idx + 1}",
                    stringer_mesh,
                    geom_name="QUAY_LADDER_RAIL",
                    transform=occt_point_to_gltf(lx + sx, -0.008, lad_cz),
                )
            )
        for r_idx, rz in enumerate(np.linspace(-0.060, crown_z - 0.018, 7)):
            parts.append(
                ScenePart(
                    f"QUAY_LADDER_{l_idx + 1}_RUNG_{r_idx + 1}",
                    rung_mesh,
                    geom_name="QUAY_LADDER_RUNG",
                    transform=occt_point_to_gltf(lx, -0.008, float(rz)),
                )
            )

    return parts


def main() -> int:
    print("=" * 76)
    print("QUAY V2 CAD (1:100 Berth) — Generating watertight poste_a_quai_v2.glb")
    print("=" * 76)
    parts = build_quay_v2()
    rep = export_parts_to_glb(parts, "poste_a_quai_v2.glb", out_dir=OUT_DIR, public_dir=PUBLIC_DIR)
    ex = rep["extents"]
    print(
        f"  [OK] poste_a_quai_v2.glb   {rep['bytes'] / 1024:>7.1f} KiB | "
        f"extent ({ex[0]:.3f}, {ex[1]:.3f}, {ex[2]:.3f}) m | "
        f"watertight={rep['watertight_all']} | nodes={rep['nodes']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
