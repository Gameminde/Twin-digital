"""Is the STEP geometry really 4 m (4000 mm)? Separate vertex points from
direction/unit vectors."""

import re
from pathlib import Path

STEP = Path(__file__).resolve().parent / "out" / "hull.step"
txt = STEP.read_text(errors="replace")

# Every CARTESIAN_POINT in a STEP is a 3-tuple. Axis directions are
# DIRECTION(...) entities, not CARTESIAN_POINT, so all CARTESIAN_POINTs here
# should be real geometry. Report the distribution instead of just extremes.
pts = re.findall(r"CARTESIAN_POINT\s*\(\s*'[^']*'\s*,\s*\(\s*([^)]*)\)\s*\)", txt)
print(f"CARTESIAN_POINT entities: {len(pts)}")

xs, ys, zs = [], [], []
bad = 0
for p in pts:
    parts = [v.strip() for v in p.split(",")]
    if len(parts) != 3:
        bad += 1
        continue
    try:
        x, y, z = (float(v) for v in parts)
    except ValueError:
        bad += 1
        continue
    xs.append(x); ys.append(y); zs.append(z)

print(f"parsed 3-tuples         : {len(xs)}  (skipped {bad})")
def rng(a, label):
    a2 = sorted(a)
    print(f"  {label}: min={a2[0]:.3f} max={a2[-1]:.3f} extent={a2[-1]-a2[0]:.3f}")

rng(xs, "X")
rng(ys, "Y")
rng(zs, "Z")

# the outlier hunt
big = [v for v in xs + ys + zs if abs(v) > 1000]
print(f"\nvalues |v|>1000        : {len(big)}   {sorted(set(big))[:10]}")

# what's a triple with the odd 321 value?
for p in pts:
    parts = [v.strip() for v in p.split(",")]
    if len(parts) == 3:
        try:
            x, y, z = (float(v) for v in parts)
        except ValueError:
            continue
        if abs(x) > 1000 or abs(y) > 1000 or abs(z) > 1000:
            print("  outlier point:", p)
            break

print("\nLENGTH_UNIT declared:")
for m in re.findall(r"LENGTH_UNIT\(\)[^;]*;", txt)[:3]:
    print("  ", m.replace("\n", " ")[:160])
for m in re.findall(r"SI_UNIT\([^)]*\)[^;]*;", txt)[:5]:
    print("  ", m.replace("\n", " ")[:160])
