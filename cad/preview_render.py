"""Rendu logiciel minimal (z-buffer) pour contrôle visuel des pièces.

Pas de dépendance : on tesselle chaque face avec build123d/OCCT, on projette en
isométrique et on remplit les triangles avec un z-buffer dans un ``PIL.Image``.
Suffisant pour vérifier qu'une silhouette est celle qu'on croit — pas pour juger
un état de surface.
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

import build123d as bd


def _tessellate(shape: bd.Shape, tolerance: float = 0.08) -> list[tuple]:
    """Retourne une liste de triangles (3 points Vector) en coordonnées monde."""
    tris: list[tuple] = []
    for face in shape.faces():
        verts, facet_tris = None, None
        # OCCT échoue parfois sur une face à tolérance fine ; on réessaie plus gros
        for tol in (tolerance, max(tolerance * 4.0, 0.4)):
            try:
                verts, facet_tris = face.tessellate(tol, 0.4)
                break
            except Exception:
                continue
        if not facet_tris or not verts:
            continue
        for a, b, c in facet_tris:
            try:
                tris.append((verts[a], verts[b], verts[c]))
            except Exception:
                continue
    return tris


def render(
    shape: bd.Shape,
    path: str | Path,
    size: int = 640,
    yaw: float = 35.0,
    pitch: float = 22.0,
    tolerance: float = 0.08,
    bg: tuple[int, int, int] = (24, 26, 30),
) -> Path:
    """Rend ``shape`` dans une image PNG isométrique ombrée."""
    tris = _tessellate(shape, tolerance)
    if not tris:
        raise ValueError("aucun triangle : forme vide ?")

    # rotation : yaw autour de Z, puis pitch autour de X
    cy, sy = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    cp, sin_p = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))

    def project(p):
        x = p.X * cy - p.Y * sy
        y = p.X * sy + p.Y * cy
        z = p.Z
        # vue depuis le dessus : on incline vers le bas, Z contribue au "vers le haut"
        y2 = y * cp + z * sin_p
        z2 = -y * sin_p + z * cp
        return x, y2, z2

    pts = [project(v) for tri in tris for v in tri]
    minx = min(p[0] for p in pts)
    maxx = max(p[0] for p in pts)
    miny = min(p[1] for p in pts)
    maxy = max(p[1] for p in pts)
    span = max(maxx - minx, maxy - miny) or 1.0
    margin = 0.06
    scale = (size * (1 - 2 * margin)) / span
    cx = (minx + maxx) / 2.0
    cyc = (miny + maxy) / 2.0

    img = Image.new("RGB", (size, size), bg)
    draw = ImageDraw.Draw(img)
    zbuf = [[-1e18] * size for _ in range(size)]

    # lumière fixe en vue
    light = (0.42, 0.55, 0.72)

    for tri in tris:
        p = [project(v) for v in tri]
        # normale
        ux, uy, uz = p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]
        vx, vy, vz = p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        nl = math.sqrt(nx * nx + ny * ny + nz * nz)
        if nl < 1e-12:
            continue
        nx, ny, nz = nx / nl, ny / nl, nz / nl
        lam = max(0.0, nx * light[0] + ny * light[1] + nz * light[2])
        shade = int(40 + 195 * (0.28 + 0.72 * lam))
        shade = max(0, min(255, shade))

        sp = [(int((q[0] - cx) * scale + size / 2),
               int(-(q[1] - cyc) * scale + size / 2),
               q[2]) for q in p]

        # boîte englobante écran
        xs = [s[0] for s in sp]
        ys = [s[1] for s in sp]
        x0, x1 = max(min(xs), 0), min(max(xs), size - 1)
        y0, y1 = max(min(ys), 0), min(max(ys), size - 1)
        if x1 < x0 or y1 < y0:
            continue

        (ax, ay, az), (bx, by, bz), (cx2, cy2, cz) = sp
        denom = (by - cy2) * (ax - cx2) + (cx2 - bx) * (ay - cy2)
        if abs(denom) < 1e-12:
            continue
        for py in range(y0, y1 + 1):
            for px in range(x0, x1 + 1):
                w0 = ((by - cy2) * (px - cx2) + (cx2 - bx) * (py - cy2)) / denom
                w1 = ((cy2 - ay) * (px - cx2) + (ax - cx2) * (py - cy2)) / denom
                w2 = 1.0 - w0 - w1
                if w0 < -1e-9 or w1 < -1e-9 or w2 < -1e-9:
                    continue
                z = w0 * az + w1 * bz + w2 * cz
                if z > zbuf[py][px]:
                    zbuf[py][px] = z
                    img.putpixel((px, py), (shade, shade, min(255, shade + 8)))

    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out)
    return out


if __name__ == "__main__":
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import mooring_hardware as mh

    outdir = Path(__file__).resolve().parent / "out" / "preview"
    for name, fn in mh.ALL_PARTS:
        p = fn()
        f = render(p, outdir / f"{name}.png", size=420)
        print(f"{name:22s} -> {f}")
