"""Verify exported CAD artifacts: baseline STL/GLB/STEP/validation.json plus all
Phase 2 GLB meshes in `cad/out/` and `apps/web/public/`.
"""

from __future__ import annotations

import hashlib
import json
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

PHASE2_GLBS = (
    "basin_structure.glb",
    "wavemaker_paddle.glb",
    "wave_probe_rig.glb",
    "dike_rubble_cubes.glb",
    "dike_caisson.glb",
    "armor_cube_grooved.glb",
    "poste_a_quai_v2.glb",
    "hull_v2.glb",
)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _verify_glb(path: Path, *, require_watertight: bool) -> tuple[bool, str]:
    if not path.exists():
        return False, "missing"
    data = path.read_bytes()
    sz = len(data)
    if sz < 20:
        return False, f"truncated ({sz} bytes)"
    magic, ver, total = struct.unpack("<4sII", data[:12])
    clen, ctype = struct.unpack("<I4s", data[12:20])
    hdr_ok = magic == b"glTF" and ver == 2 and total == sz and ctype == b"JSON" and 20 + clen <= sz
    if not hdr_ok:
        return False, f"bad header magic={magic!r} ver={ver} match={total == sz}"
    js = json.loads(data[20 : 20 + clen].decode("utf-8"))
    scene = trimesh.load(str(path), force="scene")
    if not isinstance(scene, trimesh.Scene) or len(scene.geometry) == 0:
        return False, "empty scene"

    geoms = list(scene.geometry.values())
    all_wt = all(bool(g.is_watertight) for g in geoms)
    bounds = scene.bounds
    ext = scene.extents
    finite_ok = bool(np.all(np.isfinite(bounds)) and np.all(ext > 0.0))
    total_verts = sum(len(g.vertices) for g in geoms)
    total_faces = sum(len(g.faces) for g in geoms)
    ok = hdr_ok and finite_ok and total_verts > 0 and total_faces > 0 and (all_wt if require_watertight else True)
    summary = (
        f"match={total == sz} meshes={len(js.get('meshes', []))} "
        f"nodes={len(js.get('nodes', []))} mats={len(js.get('materials', []))} "
        f"verts={total_verts} faces={total_faces} watertight={all_wt} "
        f"ext=({ext[0]:.3f}, {ext[1]:.3f}, {ext[2]:.3f}) m"
    )
    if not ok and require_watertight and not all_wt:
        bad = [k for k, g in scene.geometry.items() if not g.is_watertight]
        summary += f" [non-watertight={bad[:5]}]"
    return ok, summary


def main() -> int:
    failures: list[str] = []

    for f in sorted(OUT.iterdir()):
        print(f"{f.name:24s} {f.stat().st_size:>12,} bytes")

    # --- STL ----------------------------------------------------------------
    stl = OUT / "hull.stl"
    with open(stl, "rb") as fh:
        fh.read(80)
        n = struct.unpack("<I", fh.read(4))[0]
    sz = stl.stat().st_size
    stl_match = 84 + 50 * n == sz
    print(f"\nSTL triangles      : {n:,}")
    print(f"STL expected size  : {84 + 50 * n:,}   actual {sz:,}   match={stl_match}")
    if not stl_match:
        failures.append("hull.stl size mismatch")

    # --- Baseline hull.glb --------------------------------------------------
    glb = OUT / "hull.glb"
    with open(glb, "rb") as fh:
        magic, ver, total = struct.unpack("<4sII", fh.read(12))
        clen, ctype = struct.unpack("<I4s", fh.read(8))
        js = json.loads(fh.read(clen).decode("utf-8"))
    glb_match = total == glb.stat().st_size
    print(
        f"\nGLB magic={magic!r} version={ver} declared={total:,} actual={glb.stat().st_size:,} "
        f"match={glb_match}"
    )
    print(f"GLB chunk0 type   : {ctype!r}")
    print(
        f"GLB meshes={len(js.get('meshes', []))} nodes={len(js.get('nodes', []))} "
        f"materials={len(js.get('materials', []))}"
    )
    for mat in js.get("materials", []):
        print(f"  material: {json.dumps(mat)}")
    for node in js.get("nodes", []):
        print(
            f"  node: name={node.get('name')!r} mesh={node.get('mesh')} "
            f"matrix={'yes' if 'matrix' in node else 'no'}"
        )
    print(f"  meshes prim counts: {[len(m.get('primitives', [])) for m in js.get('meshes', [])]}")
    if not glb_match:
        failures.append("hull.glb size mismatch")

    # --- STEP ---------------------------------------------------------------
    step = OUT / "hull.step"
    txt = step.read_text(errors="replace")
    print(f"\nSTEP starts with ISO-10303-21 : {txt.startswith('ISO-10303-21')}")
    print(f"STEP MANIFOLD_SOLID_BREP      : {txt.count('MANIFOLD_SOLID_BREP')}")
    print(f"STEP CLOSED_SHELL             : {txt.count('CLOSED_SHELL')}")
    print(f"STEP ADVANCED_FACE            : {txt.count('ADVANCED_FACE')}")
    print(f"STEP unit metre (plain)       : {txt.count('SI_UNIT($,.METRE.)')}")
    print(f"STEP unit milli-metre         : {txt.count('SI_UNIT(.MILLI.,.METRE.)')}")
    print(f"STEP product name hull        : {txt.count(chr(39) + 'hull' + chr(39))}")

    # --- validation.json ----------------------------------------------------
    v = json.loads((OUT / "validation.json").read_text(encoding="utf-8"))
    print("\nvalidation.json key numbers:")
    for key in (
        "k_analytic",
        "k_cad",
        "loft_ratio",
        "volume_wet_m3",
        "volume_total_m3",
        "volume_error_pct",
        "displacement_kg",
        "achieved_cb",
        "is_valid",
        "n_solids",
        "n_faces",
        "n_edges",
    ):
        print(f"  {key:20s}: {v[key]}")
    print(f"  bbox_m              : {v['bbox_m']}")
    val_ok = all(v["checks"].values())
    print(f"  all checks pass     : {val_ok}")
    if not val_ok:
        failures.append("validation.json checks failed")

    # --- Phase 2 GLBs (cad/out & apps/web/public) ---------------------------
    print("\n=== Phase 2 Watertight GLB Verification ===")
    for name in PHASE2_GLBS:
        out_p = OUT / name
        pub_p = PUBLIC / name
        ok_out, info_out = _verify_glb(out_p, require_watertight=True)
        synced = out_p.exists() and pub_p.exists() and _sha256(out_p) == _sha256(pub_p)
        if synced and ok_out:
            ok_pub, info_pub = True, info_out
        else:
            ok_pub, info_pub = _verify_glb(pub_p, require_watertight=True)
        status = ok_out and ok_pub and synced
        print(f"  [{'OK' if status else '!!'}] {name:<24} {info_out} | public_sync={synced}")
        if not ok_out:
            failures.append(f"cad/out/{name}: {info_out}")
        if not ok_pub:
            failures.append(f"apps/web/public/{name}: {info_pub}")
        if not synced:
            failures.append(f"{name}: SHA mismatch or missing in public/")

    if failures:
        print("\nFAILED:")
        for msg in failures:
            print(f"  - {msg}")
        return 1

    print("\nALL CAD OUTPUTS VERIFIED OK.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
