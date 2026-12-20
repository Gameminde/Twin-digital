"""Check physical scale and meter-frame bounds baked into exported STEP, STL, and GLB assets.

Supports:
- Default mode (`python check_scale.py`): validates baseline `hull.*` artifacts
  plus every Phase 2 GLB in `cad/out/` and its mirrored copy in `apps/web/public/`.
- Targeted mode (`python check_scale.py <path1> [<path2> ...]`): validates each
  explicit GLB file path and exits non-zero if missing, corrupt, or out of meter bounds.
"""

from __future__ import annotations

import json
import re
import struct
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import numpy as np
import trimesh

CAD_DIR = Path(__file__).resolve().parent
OUT = CAD_DIR / "out"
PUBLIC = CAD_DIR.parent / "apps" / "web" / "public"

CUBE_1_60_M = 2.0 / 60.0


def _read_glb_json(glb_path: Path) -> dict:
    data = glb_path.read_bytes()
    if len(data) < 20:
        raise ValueError(f"{glb_path}: truncated GLB ({len(data)} bytes)")
    magic, version, total = struct.unpack("<4sII", data[:12])
    clen, ctype = struct.unpack("<I4s", data[12:20])
    if magic != b"glTF" or version != 2 or total != len(data) or ctype != b"JSON":
        raise ValueError(
            f"{glb_path}: invalid GLB header magic={magic!r} ver={version} "
            f"declared={total} actual={len(data)} c0={ctype!r}"
        )
    return json.loads(data[20 : 20 + clen].decode("utf-8"))


def _scene_bounds(glb_path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    scene = trimesh.load(str(glb_path), force="scene")
    if not isinstance(scene, trimesh.Scene) or len(scene.geometry) == 0:
        raise ValueError(f"{glb_path}: empty GLB scene")
    bmin = np.asarray(scene.bounds[0], dtype=float)
    bmax = np.asarray(scene.bounds[1], dtype=float)
    ext = np.asarray(scene.extents, dtype=float)
    if not (np.all(np.isfinite(bmin)) and np.all(np.isfinite(bmax)) and np.all(ext > 0.0)):
        raise ValueError(f"{glb_path}: non-finite or degenerate bounds {bmin} .. {bmax}")
    return bmin, bmax, ext


def _check_hull_baseline() -> list[str]:
    failures: list[str] = []

    step_path = OUT / "hull.step"
    stl_path = OUT / "hull.stl"
    hull_glb = OUT / "hull.glb"
    for p in (step_path, stl_path, hull_glb):
        if not p.exists():
            failures.append(f"Missing baseline file: {p}")
    if failures:
        return failures

    txt = step_path.read_text(errors="replace")
    pts = re.findall(r"CARTESIAN_POINT\s*\(\s*''\s*,\s*\(([^)]*)\)\s*\)", txt)
    vals: list[float] = []
    for p in pts:
        try:
            vals.extend(float(v) for v in p.split(","))
        except ValueError:
            pass
    print(f"STEP CARTESIAN_POINT count : {len(pts)}")
    if vals:
        lo, hi = min(vals), max(vals)
        print(f"STEP coord range           : {lo:.2f} ... {hi:.2f}")
        print(f"STEP extent                : {hi - lo:.1f} mm  = {(hi - lo) / 1000:.4f} m")

    with open(stl_path, "rb") as fh:
        fh.read(80)
        n = struct.unpack("<I", fh.read(4))[0]
        xs, ys, zs = [], [], []
        for _ in range(n):
            d = fh.read(50)
            for k in range(3):
                x, y, z = struct.unpack("<fff", d[12 + k * 12 : 24 + k * 12])
                xs.append(x)
                ys.append(y)
                zs.append(z)
    print(f"\nSTL triangles              : {n:,}")
    print(f"STL bbox X                 : {min(xs):.2f} ... {max(xs):.2f}  ({max(xs) - min(xs):.1f} mm)")
    print(f"STL bbox Y                 : {min(ys):.2f} ... {max(ys):.2f}  ({max(ys) - min(ys):.1f} mm)")
    print(f"STL bbox Z                 : {min(zs):.2f} ... {max(zs):.2f}  ({max(zs) - min(zs):.1f} mm)")
    print(
        f"STL bbox as metres         : {(max(xs) - min(xs)) / 1000:.4f} x "
        f"{(max(ys) - min(ys)) / 1000:.4f} x {(max(zs) - min(zs)) / 1000:.4f} m"
    )

    js = _read_glb_json(hull_glb)
    acc = js["accessors"][0]
    print(f"\nGLB accessor0 min         : {acc['min']}")
    print(f"GLB accessor0 max         : {acc['max']}")

    _, _, ext = _scene_bounds(hull_glb)
    if not (3.9 <= max(ext) <= 4.1):
        failures.append(f"hull.glb LOA {max(ext):.4f} m out of [3.9, 4.1]")
    return failures


def _validate_phase2_glb(name: str, bmin: np.ndarray, bmax: np.ndarray, ext: np.ndarray) -> list[str]:
    errs: list[str] = []
    s0, s1, s2 = sorted(float(v) for v in ext)
    if s2 >= 100.0:
        errs.append(f"{name}: max extent {s2:.3f} m looks like unscaled mm")
    if s0 <= 0.005:
        errs.append(f"{name}: degenerate min extent {s0:.5f} m")

    if name == "basin_structure.glb":
        if not (35.0 <= s2 <= 42.0 and 24.0 <= s1 <= 30.0 and 1.0 <= s0 <= 6.0):
            errs.append(f"{name}: unexpected basin extents ({s0:.3f}, {s1:.3f}, {s2:.3f}) m")
    elif name == "wavemaker_paddle.glb":
        if not (0.8 <= s2 <= 28.0 and s0 >= 0.3):
            errs.append(f"{name}: unexpected paddle extents ({s0:.3f}, {s1:.3f}, {s2:.3f}) m")
    elif name == "wave_probe_rig.glb":
        if not (0.1 <= s2 <= 5.0 and bmin[1] < 0.0 < bmax[1]):
            errs.append(f"{name}: rig extent={s2:.3f} m or probe tips do not cross SWL Y=0 ({bmin[1]:.3f}..{bmax[1]:.3f})")
    elif name == "armor_cube_grooved.glb":
        for axis, val in enumerate(ext):
            if abs(val - CUBE_1_60_M) / CUBE_1_60_M > 0.10:
                errs.append(f"{name}: axis {axis}={val:.5f} m deviates >10% from 1:60 cube {CUBE_1_60_M:.5f} m")
    elif name == "dike_rubble_cubes.glb":
        if not (0.10 <= s0 <= 1.5 and 0.30 <= s2 <= 5.0):
            errs.append(f"{name}: unexpected 1:60 dike extents ({s0:.3f}, {s1:.3f}, {s2:.3f}) m")
    elif name == "dike_caisson.glb":
        if not (0.04 <= s0 <= 0.6 and 0.12 <= s2 <= 4.0):
            errs.append(f"{name}: unexpected 1:60 caisson extents ({s0:.4f}, {s1:.4f}, {s2:.4f}) m")
    elif name == "poste_a_quai_v2.glb":
        if not (6.5 <= s2 <= 30.0 and bmin[1] <= -0.10 and bmax[1] >= 0.175):
            errs.append(f"{name}: unexpected quay v2 bounds ext={ext.tolist()} Y=[{bmin[1]:.3f}, {bmax[1]:.3f}]")
    elif name == "hull_v2.glb":
        if not (abs(s2 - 4.0) <= 0.2 and abs(s1 - 0.65) <= 0.05 and abs(bmin[1] - (-0.145)) < 0.03 and bmax[1] > 0.20):
            errs.append(
                f"{name}: unexpected hull v2 bounds ext=({ext[0]:.3f}, {ext[1]:.3f}, {ext[2]:.3f}) "
                f"Y=[{bmin[1]:.4f}, {bmax[1]:.4f}]"
            )
    return errs


def main(argv: list[str]) -> int:
    if argv:
        failures: list[str] = []
        for raw in argv:
            p = Path(raw)
            if not p.exists():
                print(f"[FAIL] Missing GLB path: {p}", file=sys.stderr)
                failures.append(f"Missing {p}")
                continue
            try:
                _read_glb_json(p)
                bmin, bmax, ext = _scene_bounds(p)
            except Exception as exc:
                print(f"[FAIL] {p}: {exc}", file=sys.stderr)
                failures.append(str(exc))
                continue
            print(
                f"[OK] {p.name:<24} min={np.round(bmin, 4).tolist()} "
                f"max={np.round(bmax, 4).tolist()} ext={np.round(ext, 4).tolist()} m"
            )
            failures.extend(_validate_phase2_glb(p.name, bmin, bmax, ext))
        return 1 if failures else 0

    failures = _check_hull_baseline()

    phase2_assets = [
        "basin_structure.glb",
        "wavemaker_paddle.glb",
        "wave_probe_rig.glb",
        "armor_cube_grooved.glb",
        "dike_rubble_cubes.glb",
        "dike_caisson.glb",
        "poste_a_quai_v2.glb",
        "hull_v2.glb",
    ]
    print("\n=== Phase 2 GLB Scale Verification (meters, glTF Y-up) ===")
    for name in phase2_assets:
        out_p = OUT / name
        pub_p = PUBLIC / name
        for loc_lbl, p in (("cad/out", out_p), ("public", pub_p)):
            if not p.exists():
                msg = f"Missing {loc_lbl}/{name}"
                print(f"  [!!] {msg}")
                failures.append(msg)
        if not out_p.exists():
            continue
        try:
            _read_glb_json(out_p)
            bmin, bmax, ext = _scene_bounds(out_p)
            errs = _validate_phase2_glb(name, bmin, bmax, ext)
            if errs:
                for e in errs:
                    print(f"  [!!] {e}")
                failures.extend(errs)
            else:
                print(
                    f"  [OK] {name:<24} ext=({ext[0]:.4f}, {ext[1]:.4f}, {ext[2]:.4f}) m "
                    f"Y=[{bmin[1]:+.4f}, {bmax[1]:+.4f}]"
                )
        except Exception as exc:
            print(f"  [!!] {name}: {exc}")
            failures.append(f"{name}: {exc}")

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
