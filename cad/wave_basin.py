"""Parametric wave-basin CAD generator (`build123d` -> watertight glTF 2.0 `.glb`).

Generates three meter-scale (Y-up glTF) engineering assets matching `crates/scene/src/bassin.rs`:
1. `basin_structure.glb`: Concrete tank (default `36.3 x 26.0 x 1.0 m` water depth,
   `0.45 m` freeboard), side viewing window bays with steel frames and translucent
   acrylic panes, exterior structural pilasters, coping curbs, depth staff gauges,
   and raised metric calibration grid lines on the floor.
2. `wavemaker_paddle.glb`: Articulated piston/flap wave generator spanning the full
   `26.0 m` tank width with rear stiffener ribs, bottom hinge shaft, 6 hydraulic
   actuator rams, and overhead drive header beam.
3. `wave_probe_rig.glb`: Local overhead instrumentation gantry (`2.20 m` span,
   `<= 5.0 m` envelope) holding 4 asymmetric Mansard & Funke (1980) twin-wire
   resistive wave probes (`S1..S4` at `x = [-0.45, -0.18, 0.00, +0.43] m`)
   dipping cleanly below SWL (`Z_occt = 0`).

Coordinate convention (OCCT Z-up -> glTF Y-up)
-----------------------------------------------
- `X`: along basin (`0` = wavemaker face, `+36.3 m` = dike/end bulkhead).
- `Z_occt` (`Y_gltf`): vertical datum (`0.0` = still water level SWL, `-1.0 m` = floor).
- `Y_occt` (`-Z_gltf`): transverse axis centered on basin centerline `0.0`.
"""

from __future__ import annotations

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

# ---------------------------------------------------------------------------
# Parametric defaults matching crates/scene/src/bassin.rs::DEFAUT
# ---------------------------------------------------------------------------

BASIN_LENGTH_M = 36.3
BASIN_WIDTH_M = 26.0
WATER_DEPTH_M = 1.00
FREEBOARD_M = 0.45
WALL_THICKNESS_M = 0.32
SLAB_THICKNESS_M = 0.25

# Asymmetric Mansard & Funke (1980) probe X offsets (m) matching jumeau.rs [x-0.18, x, x+0.43] + S1
PROBE_OFFSETS_X_M = (-0.45, -0.18, 0.00, 0.43)


def _chamfered_box(
    sx: float,
    sy: float,
    sz: float,
    tx: float = 0.0,
    ty: float = 0.0,
    tz: float = 0.0,
    chamfer_len: float = 0.0,
) -> bd.Solid:
    """Create a positioned box with optional mild edge chamfer."""
    box = bd.Box(sx, sy, sz)
    if chamfer_len > 0.0:
        max_c = min(sx, sy, sz) * 0.22
        c = min(chamfer_len, max_c)
        if c > 1e-4:
            try:
                box = bd.chamfer(box.edges(), c)
            except Exception:
                pass
    if tx != 0.0 or ty != 0.0 or tz != 0.0:
        box = bd.Pos(tx, ty, tz) * box
    return box


def _build_windowed_side_wall(
    length_m: float,
    wall_t: float,
    z_bottom: float,
    z_top: float,
    window_centers_x: tuple[float, ...],
    window_w: float = 4.80,
    window_z_bot: float = -0.82,
    window_z_top: float = 0.24,
) -> tuple[bd.Solid, list[bd.Solid], list[bd.Solid]]:
    """Build front observer wall with clean extruded viewing-window cutouts, frames, and glass."""
    wall_h = z_top - z_bottom
    z_mid = 0.5 * (z_bottom + z_top)

    with bd.BuildSketch(bd.Plane.XZ) as sk:
        bd.Rectangle(length_m + 2.0 * wall_t, wall_h)
        for wx in window_centers_x:
            cx = wx - length_m * 0.5
            cz = 0.5 * (window_z_bot + window_z_top) - z_mid
            with bd.Locations((cx, cz)):
                bd.Rectangle(window_w, window_z_top - window_z_bot, mode=bd.Mode.SUBTRACT)

    wall_solid = bd.extrude(sk.sketch, amount=wall_t * 0.5, both=True)
    # extrude on Plane.XZ goes along -Y/+Y; place centered at Y = 0 first then shift
    wall_solid = bd.Pos(length_m * 0.5, 0.0, z_mid) * wall_solid

    frames: list[bd.Solid] = []
    panes: list[bd.Solid] = []
    frame_border = 0.055
    win_h = window_z_top - window_z_bot
    win_cz = 0.5 * (window_z_bot + window_z_top)

    for wx in window_centers_x:
        with bd.BuildSketch(bd.Plane.XZ) as fsk:
            bd.Rectangle(window_w + 2.0 * frame_border, win_h + 2.0 * frame_border)
            bd.Rectangle(window_w - 0.02, win_h - 0.02, mode=bd.Mode.SUBTRACT)
        frame = bd.extrude(fsk.sketch, amount=wall_t * 0.28, both=True)
        frame = bd.Pos(wx, 0.0, win_cz) * frame
        frames.append(frame)

        pane = bd.Pos(wx, 0.0, win_cz) * bd.Box(window_w - 0.02, 0.036, win_h - 0.02)
        panes.append(pane)

    return wall_solid, frames, panes


def build_basin_structure(
    length_m: float = BASIN_LENGTH_M,
    width_m: float = BASIN_WIDTH_M,
    depth_m: float = WATER_DEPTH_M,
    freeboard_m: float = FREEBOARD_M,
    wall_t: float = WALL_THICKNESS_M,
    slab_t: float = SLAB_THICKNESS_M,
) -> list[ScenePart]:
    """Build watertight concrete tank, viewing windows, pilasters, coping, and floor grid."""
    mat_floor = pbr_material("basin_floor_concrete", "#748993", roughness=0.88, metalness=0.02)
    mat_wall = pbr_material("basin_wall_concrete", "#637882", roughness=0.82, metalness=0.03)
    mat_coping = pbr_material("basin_coping_concrete", "#99AAB3", roughness=0.58, metalness=0.06)
    mat_grid = pbr_material("floor_graduation", "#DCE9F0", roughness=0.65, metalness=0.02)
    mat_frame = pbr_material("window_steel_frame", "#44515C", roughness=0.36, metalness=0.68)
    mat_glass = pbr_material("viewing_window_acrylic", "#8ECDE0", roughness=0.06, metalness=0.04, alpha=0.26)
    mat_gauge = pbr_material("depth_staff_gauge", "#E2A829", roughness=0.45, metalness=0.12)

    parts: list[ScenePart] = []

    z_slab_bot = -(depth_m + slab_t)
    z_floor = -depth_m
    z_top = freeboard_m
    wall_h = z_top - z_floor
    wall_cz = 0.5 * (z_floor + z_top)

    # 1. Floor slab
    slab = _chamfered_box(
        length_m + 2.0 * wall_t,
        width_m + 2.0 * wall_t,
        slab_t,
        tx=length_m * 0.5,
        ty=0.0,
        tz=0.5 * (z_slab_bot + z_floor),
        chamfer_len=0.015,
    )
    parts.append(ScenePart("BASIN_FLOOR_SLAB", shape_to_trimesh(slab, mat_floor, lin_defl=0.02)))

    # 2. Graduated metric floor grid (instanced thin bars flush above floor)
    bar_h = 0.008
    bar_w = 0.035
    trans_bar = _chamfered_box(bar_w, width_m - 0.16, bar_h)
    trans_mesh = shape_to_trimesh(trans_bar, mat_grid, lin_defl=0.01)
    x_ticks = np.arange(3.0, length_m - 1.0, 3.0)
    for i, x_tick in enumerate(x_ticks):
        parts.append(
            ScenePart(
                f"FLOOR_GRID_X_{i:02d}",
                trans_mesh,
                geom_name="FLOOR_GRID_TRANS_BAR",
                transform=occt_point_to_gltf(float(x_tick), 0.0, z_floor + bar_h * 0.5),
            )
        )

    long_bar = _chamfered_box(length_m - 0.24, bar_w, bar_h)
    long_mesh = shape_to_trimesh(long_bar, mat_grid, lin_defl=0.01)
    for j, y_tick in enumerate((-width_m * 0.25, 0.0, width_m * 0.25)):
        parts.append(
            ScenePart(
                f"FLOOR_GRID_Y_{j:02d}",
                long_mesh,
                geom_name="FLOOR_GRID_LONG_BAR",
                transform=occt_point_to_gltf(length_m * 0.5, float(y_tick), z_floor + bar_h * 0.5),
            )
        )

    # 3. Far side wall (+Y_occt) & end walls (X = 0 and X = length_m)
    far_wall = _chamfered_box(
        length_m + 2.0 * wall_t,
        wall_t,
        wall_h,
        tx=length_m * 0.5,
        ty=width_m * 0.5 + wall_t * 0.5,
        tz=wall_cz,
        chamfer_len=0.012,
    )
    parts.append(ScenePart("BASIN_WALL_FAR", shape_to_trimesh(far_wall, mat_wall, lin_defl=0.02)))

    x_wall_geom = _chamfered_box(wall_t, width_m, wall_h, chamfer_len=0.012)
    x_wall_mesh = shape_to_trimesh(x_wall_geom, mat_wall, lin_defl=0.02)
    parts.append(
        ScenePart(
            "BASIN_WALL_WAVEMAKER_END",
            x_wall_mesh,
            geom_name="BASIN_END_WALL",
            transform=occt_point_to_gltf(-wall_t * 0.5, 0.0, wall_cz),
        )
    )
    parts.append(
        ScenePart(
            "BASIN_WALL_DIKE_END",
            x_wall_mesh,
            geom_name="BASIN_END_WALL",
            transform=occt_point_to_gltf(length_m + wall_t * 0.5, 0.0, wall_cz),
        )
    )

    # 4. Observer front wall (-Y_occt -> +Z_gl) with 3 viewing windows
    win_centers = (length_m * 0.24, length_m * 0.50, length_m * 0.76)
    front_wall, frames, panes = _build_windowed_side_wall(
        length_m, wall_t, z_floor, z_top, win_centers
    )
    y_front = -(width_m * 0.5 + wall_t * 0.5)
    front_wall = bd.Pos(0.0, y_front, 0.0) * front_wall
    parts.append(
        ScenePart("BASIN_WALL_OBSERVER", shape_to_trimesh(front_wall, mat_wall, lin_defl=0.01))
    )

    frame_mesh = shape_to_trimesh(frames[0], mat_frame, lin_defl=0.005)
    pane_mesh = shape_to_trimesh(panes[0], mat_glass, lin_defl=0.01)
    for idx, wx in enumerate(win_centers):
        dx = wx - win_centers[0]
        parts.append(
            ScenePart(
                f"VIEWING_WINDOW_FRAME_{idx + 1}",
                frame_mesh,
                geom_name="VIEWING_WINDOW_FRAME",
                transform=occt_point_to_gltf(dx, y_front, 0.0),
            )
        )
        parts.append(
            ScenePart(
                f"VIEWING_WINDOW_GLASS_{idx + 1}",
                pane_mesh,
                geom_name="VIEWING_WINDOW_GLASS",
                transform=occt_point_to_gltf(dx, y_front, 0.0),
            )
        )

    # 5. Structural concrete pilasters on side walls (between windows)
    pilaster = _chamfered_box(0.28, 0.22, wall_h, chamfer_len=0.01)
    pilaster_mesh = shape_to_trimesh(pilaster, mat_wall, lin_defl=0.015)
    pilaster_xs = np.linspace(1.5, length_m - 1.5, 8)
    for i, px in enumerate(pilaster_xs):
        for side_idx, sy in enumerate((-1.0, 1.0)):
            py = sy * (width_m * 0.5 + wall_t + 0.11)
            parts.append(
                ScenePart(
                    f"BASIN_PILASTER_{side_idx}_{i:02d}",
                    pilaster_mesh,
                    geom_name="BASIN_PILASTER",
                    transform=occt_point_to_gltf(float(px), float(py), wall_cz),
                )
            )

    # 6. Top coping cap rails around perimeter
    cope_h = 0.06
    cope_w = wall_t + 0.12
    cope_z = z_top + cope_h * 0.5
    cope_long = shape_to_trimesh(
        _chamfered_box(length_m + 2.0 * cope_w, cope_w, cope_h, chamfer_len=0.008),
        mat_coping,
        lin_defl=0.015,
    )
    for idx, sy in enumerate((-1.0, 1.0)):
        parts.append(
            ScenePart(
                f"BASIN_COPING_SIDE_{idx}",
                cope_long,
                geom_name="BASIN_COPING_LONG",
                transform=occt_point_to_gltf(
                    length_m * 0.5, sy * (width_m * 0.5 + wall_t * 0.5), cope_z
                ),
            )
        )
    cope_short = shape_to_trimesh(
        _chamfered_box(cope_w, width_m, cope_h, chamfer_len=0.008),
        mat_coping,
        lin_defl=0.015,
    )
    for idx, cx in enumerate((-wall_t * 0.5, length_m + wall_t * 0.5)):
        parts.append(
            ScenePart(
                f"BASIN_COPING_END_{idx}",
                cope_short,
                geom_name="BASIN_COPING_SHORT",
                transform=occt_point_to_gltf(cx, 0.0, cope_z),
            )
        )

    # 7. Vertical depth staff gauges near viewing windows (0.0 m SWL marker + ticks)
    gauge_bar = shape_to_trimesh(
        _chamfered_box(0.08, 0.025, depth_m + freeboard_m * 0.75, chamfer_len=0.003),
        mat_gauge,
        lin_defl=0.01,
    )
    for i, gx in enumerate((length_m * 0.37, length_m * 0.63)):
        parts.append(
            ScenePart(
                f"DEPTH_STAFF_GAUGE_{i + 1}",
                gauge_bar,
                geom_name="DEPTH_STAFF_GAUGE",
                transform=occt_point_to_gltf(
                    float(gx), width_m * 0.5 - 0.013, 0.5 * (z_floor + freeboard_m * 0.75)
                ),
            )
        )

    return parts


def build_wavemaker_paddle(
    width_m: float = BASIN_WIDTH_M,
    depth_m: float = WATER_DEPTH_M,
    freeboard_m: float = FREEBOARD_M,
) -> list[ScenePart]:
    """Build articulated piston/flap wave generator centered at local X = 0 (SWL = Z 0)."""
    mat_paddle = pbr_material("wavemaker_paddle_steel", "#2B5675", roughness=0.42, metalness=0.45)
    mat_frame = pbr_material("wavemaker_drive_frame", "#46545F", roughness=0.48, metalness=0.55)
    mat_chrome = pbr_material("wavemaker_hydraulic_rod", "#D0D9E0", roughness=0.18, metalness=0.90)
    mat_yellow = pbr_material("wavemaker_safety_trim", "#E2A829", roughness=0.45, metalness=0.15)

    span = width_m - 0.08  # 25.92 m clean tank clearance
    z_bot = -depth_m + 0.02
    z_top = freeboard_m + 0.08
    board_h = z_top - z_bot
    board_cz = 0.5 * (z_bot + z_top)

    parts: list[ScenePart] = []

    # 1. Main hydrodynamic paddle plate (front wave-generating face at X = 0)
    board = _chamfered_box(0.06, span, board_h, tx=-0.03, ty=0.0, tz=board_cz, chamfer_len=0.008)
    parts.append(ScenePart("WAVEMAKER_PADDLE_BOARD", shape_to_trimesh(board, mat_paddle, lin_defl=0.01)))

    # 2. Bottom articulated hinge barrel along Y
    hinge = bd.Pos(-0.03, 0.0, z_bot + 0.035) * bd.Rot(90, 0, 0) * bd.Cylinder(
        0.045, span, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER)
    )
    parts.append(ScenePart("WAVEMAKER_HINGE_SHAFT", shape_to_trimesh(hinge, mat_frame, lin_defl=0.008)))

    # 3. Rear vertical stiffening ribs
    rib_mesh = shape_to_trimesh(
        _chamfered_box(0.18, 0.05, board_h * 0.92, chamfer_len=0.006),
        mat_frame,
        lin_defl=0.01,
    )
    for i, ry in enumerate(np.linspace(-span * 0.44, span * 0.44, 9)):
        parts.append(
            ScenePart(
                f"WAVEMAKER_RIB_{i + 1:02d}",
                rib_mesh,
                geom_name="WAVEMAKER_STIFFENER_RIB",
                transform=occt_point_to_gltf(-0.15, float(ry), board_cz),
            )
        )

    # 4. Hydraulic piston actuators & cylinders (6 bays)
    cyl_barrel = bd.Rot(0, 90, 0) * bd.Cylinder(
        0.055, 0.52, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER)
    )
    cyl_mesh = shape_to_trimesh(cyl_barrel, mat_frame, lin_defl=0.005)
    rod = bd.Rot(0, 90, 0) * bd.Cylinder(
        0.028, 0.48, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER)
    )
    rod_mesh = shape_to_trimesh(rod, mat_chrome, lin_defl=0.004)
    z_act = freeboard_m * 0.55
    for i, ay in enumerate(np.linspace(-span * 0.40, span * 0.40, 6)):
        parts.append(
            ScenePart(
                f"WAVEMAKER_ACTUATOR_CYL_{i + 1}",
                cyl_mesh,
                geom_name="WAVEMAKER_ACTUATOR_CYL",
                transform=occt_point_to_gltf(-0.68, float(ay), z_act),
            )
        )
        parts.append(
            ScenePart(
                f"WAVEMAKER_ACTUATOR_ROD_{i + 1}",
                rod_mesh,
                geom_name="WAVEMAKER_ACTUATOR_ROD",
                transform=occt_point_to_gltf(-0.28, float(ay), z_act),
            )
        )

    # 5. Top actuator drive beam + safety end bumper caps
    header = _chamfered_box(
        0.26, span * 0.98, 0.14, tx=-0.16, ty=0.0, tz=z_top + 0.07, chamfer_len=0.01
    )
    parts.append(ScenePart("WAVEMAKER_DRIVE_BEAM", shape_to_trimesh(header, mat_frame, lin_defl=0.01)))

    bumper_mesh = shape_to_trimesh(
        _chamfered_box(0.28, 0.16, 0.16, chamfer_len=0.01), mat_yellow, lin_defl=0.006
    )
    for idx, sy in enumerate((-1.0, 1.0)):
        parts.append(
            ScenePart(
                f"WAVEMAKER_SAFETY_CAP_{idx}",
                bumper_mesh,
                geom_name="WAVEMAKER_SAFETY_CAP",
                transform=occt_point_to_gltf(-0.16, sy * (span * 0.49), z_top + 0.07),
            )
        )

    return parts


def build_wave_probe_rig(
    probe_offsets_x: tuple[float, ...] = PROBE_OFFSETS_X_M,
    gantry_span_y: float = 2.20,
    z_bridge: float = 0.52,
    probe_immersion_m: float = 0.36,
) -> list[ScenePart]:
    """Build local overhead instrumentation gantry + 4 asymmetric Mansard & Funke probes.

    Kept compact (`<= 2.25 m` max extent) so it drops onto the wave channel centerline
    and respects the `<= 5.0 m` rig envelope check (`T1-F08-04`).
    """
    mat_alu = pbr_material("gantry_aluminum", "#B6C0C8", roughness=0.30, metalness=0.80)
    mat_dark = pbr_material("gantry_carriage_steel", "#2F3A44", roughness=0.52, metalness=0.45)
    mat_wire = pbr_material("probe_stainless_wire", "#DDE4EA", roughness=0.20, metalness=0.90)
    probe_palette = ("#D94E34", "#E2A829", "#2E86AB", "#3CA374", "#8B5CF6")

    parts: list[ScenePart] = []

    # 1. Twin cross-gantry beams along Y_occt
    beam_mesh = shape_to_trimesh(
        _chamfered_box(0.06, gantry_span_y, 0.07, chamfer_len=0.005), mat_alu, lin_defl=0.004
    )
    for idx, bx in enumerate((-0.24, 0.24)):
        parts.append(
            ScenePart(
                f"GANTRY_CROSS_BEAM_{idx + 1}",
                beam_mesh,
                geom_name="GANTRY_CROSS_BEAM",
                transform=occt_point_to_gltf(bx, 0.0, z_bridge),
            )
        )

    # 2. End carriage rail bogies
    bogie_mesh = shape_to_trimesh(
        _chamfered_box(0.62, 0.12, 0.11, chamfer_len=0.006), mat_dark, lin_defl=0.004
    )
    for idx, sy in enumerate((-1.0, 1.0)):
        parts.append(
            ScenePart(
                f"GANTRY_END_BOGIE_{idx + 1}",
                bogie_mesh,
                geom_name="GANTRY_END_BOGIE",
                transform=occt_point_to_gltf(0.0, sy * (gantry_span_y * 0.5 - 0.06), z_bridge - 0.04),
            )
        )

    # 3. Longitudinal probe boom spanning all asymmetric Mansard & Funke probe offsets
    x_min = min(probe_offsets_x) - 0.14
    x_max = max(probe_offsets_x) + 0.14
    boom_len = x_max - x_min
    boom_cx = 0.5 * (x_min + x_max)
    boom = _chamfered_box(
        boom_len, 0.07, 0.055, tx=boom_cx, ty=0.0, tz=z_bridge + 0.06, chamfer_len=0.004
    )
    parts.append(ScenePart("PROBE_LONGITUDINAL_BOOM", shape_to_trimesh(boom, mat_alu, lin_defl=0.004)))

    # 4. Asymmetric Mansard & Funke probes (S1..Sn): clamp head + twin resistive rods + tip block
    z_head = z_bridge + 0.04
    rod_top = z_head - 0.02
    rod_bot = -probe_immersion_m
    rod_h = rod_top - rod_bot
    rod_cz = 0.5 * (rod_top + rod_bot)

    clamp_geom = _chamfered_box(0.06, 0.09, 0.08, chamfer_len=0.004)
    rod_geom = bd.Cylinder(0.005, rod_h, align=(bd.Align.CENTER, bd.Align.CENTER, bd.Align.CENTER))
    rod_mesh = shape_to_trimesh(rod_geom, mat_wire, lin_defl=0.002)
    tip_geom = _chamfered_box(0.024, 0.052, 0.020, chamfer_len=0.003)
    tip_mesh = shape_to_trimesh(tip_geom, mat_dark, lin_defl=0.002)

    for i, px in enumerate(probe_offsets_x):
        col = probe_palette[i % len(probe_palette)]
        head_mat = pbr_material(f"probe_head_S{i + 1}", col, roughness=0.40, metalness=0.15)
        head_mesh = shape_to_trimesh(clamp_geom, head_mat, lin_defl=0.002)
        parts.append(
            ScenePart(
                f"WAVE_PROBE_S{i + 1}_HEAD",
                head_mesh,
                transform=occt_point_to_gltf(px, 0.0, z_head),
            )
        )
        for wire_idx, wy in enumerate((-0.015, 0.015)):
            parts.append(
                ScenePart(
                    f"WAVE_PROBE_S{i + 1}_ROD_{wire_idx + 1}",
                    rod_mesh,
                    geom_name="WAVE_PROBE_ROD",
                    transform=occt_point_to_gltf(px, wy, rod_cz),
                )
            )
        parts.append(
            ScenePart(
                f"WAVE_PROBE_S{i + 1}_TIP",
                tip_mesh,
                geom_name="WAVE_PROBE_TIP",
                transform=occt_point_to_gltf(px, 0.0, rod_bot - 0.008),
            )
        )

    return parts


def main() -> int:
    print("=" * 76)
    print("WAVE BASIN CAD — Generating parametric watertight GLBs")
    print("=" * 76)

    outputs = [
        ("basin_structure.glb", build_basin_structure()),
        ("wavemaker_paddle.glb", build_wavemaker_paddle()),
        ("wave_probe_rig.glb", build_wave_probe_rig()),
    ]
    for filename, parts in outputs:
        rep = export_parts_to_glb(parts, filename, out_dir=OUT_DIR, public_dir=PUBLIC_DIR)
        ex = rep["extents"]
        print(
            f"  [OK] {filename:<24} {rep['bytes'] / 1024:>7.1f} KiB | "
            f"extent ({ex[0]:.3f}, {ex[1]:.3f}, {ex[2]:.3f}) m | "
            f"watertight={rep['watertight_all']} | nodes={rep['nodes']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
