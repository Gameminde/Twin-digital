"""Check the physical scale actually baked into the exported STEP and STL."""

import re
import struct
from pathlib import Path

OUT = Path(__file__).resolve().parent / "out"

# --- STEP ------------------------------------------------------------------
txt = (OUT / "hull.step").read_text(errors="replace")
pts = re.findall(r"CARTESIAN_POINT\s*\(\s*''\s*,\s*\(([^)]*)\)\s*\)", txt)
vals = []
for p in pts:
    try:
        vals.extend(float(v) for v in p.split(","))
    except ValueError:
        pass

print(f"STEP CARTESIAN_POINT count : {len(pts)}")
if vals:
    lo, hi = min(vals), max(vals)
    print(f"STEP coord range           : {lo:.2f} … {hi:.2f}")
    print(f"STEP extent                : {hi - lo:.1f} mm  = {(hi - lo) / 1000:.4f} m")

# --- STL -------------------------------------------------------------------
with open(OUT / "hull.stl", "rb") as fh:
    fh.read(80)
    n = struct.unpack("<I", fh.read(4))[0]
    xs, ys, zs = [], [], []
    for _ in range(n):
        d = fh.read(50)
        for k in range(3):
            x, y, z = struct.unpack("<fff", d[12 + k * 12: 24 + k * 12])
            xs.append(x); ys.append(y); zs.append(z)

print(f"\nSTL triangles              : {n:,}")
print(f"STL bbox X                 : {min(xs):.2f} … {max(xs):.2f}  ({max(xs) - min(xs):.1f} mm)")
print(f"STL bbox Y                 : {min(ys):.2f} … {max(ys):.2f}  ({max(ys) - min(ys):.1f} mm)")
print(f"STL bbox Z                 : {min(zs):.2f} … {max(zs):.2f}  ({max(zs) - min(zs):.1f} mm)")
print(f"STL bbox as metres         : {(max(xs)-min(xs))/1000:.4f} × "
      f"{(max(ys)-min(ys))/1000:.4f} × {(max(zs)-min(zs))/1000:.4f} m")

# --- GLB -------------------------------------------------------------------
import json
with open(OUT / "hull.glb", "rb") as fh:
    fh.read(12)
    clen, _ = struct.unpack("<I4s", fh.read(8))
    js = json.loads(fh.read(clen).decode())
acc = js["accessors"][0]
print(f"\nGLB accessor0 min         : {acc['min']}")
print(f"GLB accessor0 max         : {acc['max']}")
