"""Verify the three exported files independently: STL size/triangles, GLB header
and JSON chunk, STEP header/entity counts and units."""

import json
import struct
from pathlib import Path

OUT = Path(__file__).resolve().parent / "out"

for f in sorted(OUT.iterdir()):
    print(f"{f.name:18s} {f.stat().st_size:>12,} bytes")

# --- STL -------------------------------------------------------------------
stl = OUT / "hull.stl"
with open(stl, "rb") as fh:
    fh.read(80)
    n = struct.unpack("<I", fh.read(4))[0]
sz = stl.stat().st_size
print(f"\nSTL triangles      : {n:,}")
print(f"STL expected size  : {84 + 50 * n:,}   actual {sz:,}   match={84 + 50 * n == sz}")

# --- GLB -------------------------------------------------------------------
glb = OUT / "hull.glb"
with open(glb, "rb") as fh:
    magic, ver, total = struct.unpack("<4sII", fh.read(12))
    clen, ctype = struct.unpack("<I4s", fh.read(8))
    js = json.loads(fh.read(clen).decode("utf-8"))

print(f"\nGLB magic={magic!r} version={ver} declared={total:,} actual={glb.stat().st_size:,} "
      f"match={total == glb.stat().st_size}")
print(f"GLB chunk0 type   : {ctype!r}")
print(f"GLB meshes={len(js.get('meshes', []))} nodes={len(js.get('nodes', []))} "
      f"materials={len(js.get('materials', []))}")
for mat in js.get("materials", []):
    print(f"  material: {json.dumps(mat)}")
for node in js.get("nodes", []):
    print(f"  node: name={node.get('name')!r} mesh={node.get('mesh')} "
          f"matrix={'yes' if 'matrix' in node else 'no'}")
print(f"  meshes prim counts: {[len(m.get('primitives', [])) for m in js.get('meshes', [])]}")

# --- STEP ------------------------------------------------------------------
step = OUT / "hull.step"
txt = step.read_text(errors="replace")
print(f"\nSTEP starts with ISO-10303-21 : {txt.startswith('ISO-10303-21')}")
print(f"STEP MANIFOLD_SOLID_BREP      : {txt.count('MANIFOLD_SOLID_BREP')}")
print(f"STEP CLOSED_SHELL             : {txt.count('CLOSED_SHELL')}")
print(f"STEP ADVANCED_FACE            : {txt.count('ADVANCED_FACE')}")
print(f"STEP unit metre (plain)       : {txt.count('SI_UNIT($,.METRE.)')}")
print(f"STEP unit milli-metre         : {txt.count('SI_UNIT(.MILLI.,.METRE.)')}")
print(f"STEP product name hull        : {txt.count(chr(39) + 'hull' + chr(39))}")

# --- validation.json -------------------------------------------------------
v = json.loads((OUT / "validation.json").read_text(encoding="utf-8"))
print("\nvalidation.json key numbers:")
for key in ("k_analytic", "k_cad", "loft_ratio", "volume_wet_m3", "volume_total_m3",
            "volume_error_pct", "displacement_kg", "achieved_cb", "is_valid",
            "n_solids", "n_faces", "n_edges"):
    print(f"  {key:20s}: {v[key]}")
print(f"  bbox_m              : {v['bbox_m']}")
print(f"  all checks pass     : {all(v['checks'].values())}")
