"""Shared parametric CAD validation and watertight glTF 2.0 (.glb) export helpers.

Why this module exists
----------------------
OpenCASCADE (`RWGltf_CafWriter`) writes one glTF primitive per B-Rep face without
welding vertices across shared edges. When `trimesh` loads such a GLB as a scene,
every face appears as an open patch (`is_watertight == False`), and downstream
vertex counts inflate.

This module enforces a two-tier geometric contract on every exported asset:
1. **OCCT B-Rep level**: every `Solid` is checked with `is_valid`, positive
   volume, zero free edges, zero non-manifold edges, and closed shells (reusing
   the TShape `hash(edge)` deduplication strategy from `cad/hull.py`).
2. **glTF 2.0 / trimesh mesh level**: each solid is meshed as a whole via
   `BRepMesh_IncrementalMesh`, transformed cleanly from OCCT (+Z up) to glTF
   (+Y up, meters), welded across shared edges, verified `is_watertight == True`,
   assigned PBR materials, and exported identically to `cad/out/<name>.glb` and
   `apps/web/public/<name>.glb`.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import struct
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import build123d as bd
import numpy as np
import trimesh
from OCP.BRep import BRep_Tool
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopLoc import TopLoc_Location
from trimesh.visual.material import PBRMaterial

CAD_DIR = Path(__file__).resolve().parent
OUT_DIR = CAD_DIR / "out"
PUBLIC_DIR = CAD_DIR.parent / "apps" / "web" / "public"


def pbr_material(
    name: str,
    hex_color: str,
    *,
    roughness: float = 0.65,
    metalness: float = 0.08,
    alpha: float = 1.0,
    double_sided: bool = False,
) -> PBRMaterial:
    """Create a glTF 2.0 PBR material from a hex color and scalar parameters."""
    cleaned = hex_color.lstrip("#")
    if len(cleaned) != 6:
        raise ValueError(f"Expected 6-digit hex color, got {hex_color!r}")
    r = int(cleaned[0:2], 16)
    g = int(cleaned[2:4], 16)
    b = int(cleaned[4:6], 16)
    a = max(0, min(255, round(alpha * 255)))
    alpha_mode = "BLEND" if a < 254 else "OPAQUE"
    return PBRMaterial(
        name=name,
        baseColorFactor=[r, g, b, a],
        metallicFactor=float(metalness),
        roughnessFactor=float(roughness),
        alphaMode=alpha_mode,
        doubleSided=bool(double_sided or alpha_mode == "BLEND"),
    )


def _edge_use(faces: Iterable[bd.Face]) -> Counter[int]:
    """Count half-edge face references per topological edge using TShape hash.

    Periodic B-Rep surfaces (cylinders, cones, spheres, tori) contain a seam
    edge where the face meets itself; `BRep_Tool.IsClosed_s` identifies seam
    edges so they contribute two half-edges rather than looking like free edges.
    """
    use: Counter[int] = Counter()
    for face in faces:
        unique_edges = {hash(edge): edge for edge in face.edges()}
        for edge_hash, edge in unique_edges.items():
            use[edge_hash] += 2 if BRep_Tool.IsClosed_s(edge.wrapped, face.wrapped) else 1
    return use


def _shell_is_closed(shell: bd.Shell) -> bool:
    use = _edge_use(shell.faces())
    return bool(use) and all(count == 2 for count in use.values())


def watertight_report(shape: bd.Shape) -> dict[str, object]:
    """Check B-Rep topological watertightness across all solids in `shape`."""
    solids = list(shape.solids())
    if not solids:
        return {
            "n_solids": 0,
            "all_valid": False,
            "n_free_edges": 0,
            "n_nonmanifold_edges": 0,
            "n_shells": 0,
            "n_closed_shells": 0,
            "volume": 0.0,
            "watertight": False,
        }

    total_free = 0
    total_nonmanifold = 0
    total_shells = 0
    closed_shells = 0
    all_valid = True
    total_vol = 0.0

    for solid in solids:
        all_valid = all_valid and bool(solid.is_valid)
        total_vol += float(solid.volume)
        use = _edge_use(solid.faces())
        total_free += sum(1 for c in use.values() if c == 1)
        total_nonmanifold += sum(1 for c in use.values() if c > 2)
        shells = list(solid.shells())
        total_shells += len(shells)
        closed_shells += sum(1 for sh in shells if _shell_is_closed(sh))

    watertight = (
        all_valid
        and total_vol > 0.0
        and total_free == 0
        and total_nonmanifold == 0
        and total_shells > 0
        and closed_shells == total_shells
    )
    return {
        "n_solids": len(solids),
        "all_valid": all_valid,
        "n_free_edges": total_free,
        "n_nonmanifold_edges": total_nonmanifold,
        "n_shells": total_shells,
        "n_closed_shells": closed_shells,
        "volume": total_vol,
        "watertight": watertight,
    }


def _tessellate_merged(
    shape: bd.Shape,
    material: PBRMaterial,
    lin_defl: float,
    ang_defl: float,
) -> trimesh.Trimesh:
    BRepMesh_IncrementalMesh(shape.wrapped, lin_defl, False, ang_defl, True)

    verts_list: list[np.ndarray] = []
    faces_list: list[np.ndarray] = []
    offset = 0

    for face in shape.faces():
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face.wrapped, loc)
        if tri is None:
            continue
        trsf = loc.Transformation()
        n_v = tri.NbNodes()
        n_t = tri.NbTriangles()
        if n_v == 0 or n_t == 0:
            continue

        f_verts = np.empty((n_v, 3), dtype=np.float64)
        for i in range(1, n_v + 1):
            p = tri.Node(i).Transformed(trsf)
            # OCCT (X, Y, Z) -> glTF Y-up (X, Z, -Y)
            f_verts[i - 1] = (p.X(), p.Z(), -p.Y())

        orient_rev = int(face.wrapped.Orientation()) == 1
        f_tris = np.empty((n_t, 3), dtype=np.int64)
        for i in range(1, n_t + 1):
            i1, i2, i3 = tri.Triangle(i).Get()
            if orient_rev:
                f_tris[i - 1] = (i1 - 1 + offset, i3 - 1 + offset, i2 - 1 + offset)
            else:
                f_tris[i - 1] = (i1 - 1 + offset, i2 - 1 + offset, i3 - 1 + offset)

        verts_list.append(f_verts)
        faces_list.append(f_tris)
        offset += n_v

    if not verts_list or not faces_list:
        raise RuntimeError(
            f"Tessellation produced zero triangles for '{getattr(shape, 'label', '')}'"
        )

    mesh = trimesh.Trimesh(
        vertices=np.vstack(verts_list),
        faces=np.vstack(faces_list),
        process=True,
    )
    mesh.merge_vertices(merge_tex=True, merge_norm=True)
    # Remove only topologically collapsed triangles (shared vertex index after merge);
    # avoid area-threshold pruning which can punch micro-holes in narrow lofted stems.
    f = mesh.faces
    valid_topo = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    if not np.all(valid_topo):
        mesh.update_faces(valid_topo)
    mesh.remove_unreferenced_vertices()
    trimesh.repair.fix_normals(mesh)
    mesh.visual = trimesh.visual.TextureVisuals(material=material)
    return mesh


def shape_to_trimesh(
    shape: bd.Shape,
    material: PBRMaterial,
    *,
    lin_defl: float = 0.002,
    ang_defl: float = 0.22,
    require_watertight: bool = True,
) -> trimesh.Trimesh:
    """Tessellate an OCCT solid/compound and weld vertices into a watertight Y-up mesh."""
    brep = watertight_report(shape)
    if require_watertight and not brep["watertight"]:
        raise RuntimeError(
            f"B-Rep shape '{getattr(shape, 'label', '')}' failed watertightness: {brep}"
        )

    mesh = _tessellate_merged(shape, material, lin_defl, ang_defl)
    if require_watertight and not mesh.is_watertight:
        mesh = _tessellate_merged(
            shape,
            material,
            max(min(lin_defl * 0.5, 0.0005), 1e-4),
            max(ang_defl * 0.75, 0.08),
        )
    if require_watertight and not mesh.is_watertight:
        raise RuntimeError(
            f"Mesh '{getattr(shape, 'label', '')}' is not watertight after fine tessellation"
        )
    return mesh


def occt_point_to_gltf(x: float, y: float, z: float) -> np.ndarray:
    """Convert an OCCT point (X, Y, Z) to a 4x4 glTF translation matrix in Y-up space."""
    mat = np.eye(4, dtype=np.float64)
    mat[:3, 3] = [x, z, -y]
    return mat


def occt_transform_to_gltf(
    tx: float,
    ty: float,
    tz: float,
    rot_x_deg: float = 0.0,
    rot_y_deg: float = 0.0,
    rot_z_deg: float = 0.0,
) -> np.ndarray:
    """Convert OCCT Euler rotation + translation to a 4x4 glTF Y-up transform matrix."""
    c_occt_to_gl = np.array(
        [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, -1.0, 0.0, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    c_gl_to_occt = c_occt_to_gl.T

    rx = trimesh.transformations.rotation_matrix(np.deg2rad(rot_x_deg), [1, 0, 0])
    ry = trimesh.transformations.rotation_matrix(np.deg2rad(rot_y_deg), [0, 1, 0])
    rz = trimesh.transformations.rotation_matrix(np.deg2rad(rot_z_deg), [0, 0, 1])
    t_occt = np.eye(4, dtype=np.float64)
    t_occt[:3, 3] = [tx, ty, tz]
    m_occt = t_occt @ rz @ ry @ rx
    return c_occt_to_gl @ m_occt @ c_gl_to_occt


@dataclass
class ScenePart:
    """One geometry or instanced node in an exported glTF 2.0 scene."""

    node_name: str
    mesh: trimesh.Trimesh
    geom_name: str | None = None
    transform: np.ndarray | None = None


def concatenate_transformed_meshes(
    base_mesh: trimesh.Trimesh,
    transforms: list[np.ndarray],
    material: PBRMaterial,
) -> trimesh.Trimesh:
    """Batch many disjoint transformed copies of a watertight mesh into one watertight mesh.

    Reduces glTF scene graph nodes from thousands to one per material group, keeping
    Three.js draw calls and `trimesh.load` inspection under 1 second while preserving
    `is_watertight == True`.
    """
    if not transforms:
        raise ValueError("transforms must be non-empty")
    base_v = np.asarray(base_mesh.vertices, dtype=np.float64)
    base_f = np.asarray(base_mesh.faces, dtype=np.int64)
    n_v = len(base_v)

    verts_list: list[np.ndarray] = []
    faces_list: list[np.ndarray] = []
    ones = np.ones((n_v, 1), dtype=np.float64)
    hom_v = np.hstack([base_v, ones])

    for idx, tf in enumerate(transforms):
        verts_list.append((hom_v @ tf.T)[:, :3])
        faces_list.append(base_f + idx * n_v)

    batched = trimesh.Trimesh(
        vertices=np.vstack(verts_list),
        faces=np.vstack(faces_list),
        process=False,
    )
    batched.visual = trimesh.visual.TextureVisuals(material=material)
    return batched


def inspect_glb_bytes(glb_path: Path) -> dict[str, object]:
    """Validate GLB v2 header, scene bounds, and per-geometry watertightness."""
    data = glb_path.read_bytes()
    if len(data) < 20:
        raise RuntimeError(f"{glb_path} too small ({len(data)} bytes)")
    magic, version, declared_len = struct.unpack("<4sII", data[:12])
    c0_len, c0_type = struct.unpack("<I4s", data[12:20])
    if magic != b"glTF" or version != 2 or declared_len != len(data) or c0_type != b"JSON":
        raise RuntimeError(
            f"Invalid GLB header in {glb_path}: magic={magic!r} ver={version} "
            f"declared={declared_len} actual={len(data)} c0={c0_type!r}"
        )
    js = json.loads(data[20 : 20 + c0_len].decode("utf-8"))
    loaded = trimesh.load(str(glb_path), force="scene")
    if not isinstance(loaded, trimesh.Scene) or len(loaded.geometry) == 0:
        raise RuntimeError(f"{glb_path} contains no trimesh geometry")
    wt = {name: bool(g.is_watertight) for name, g in loaded.geometry.items()}
    if not all(wt.values()):
        bad = [name for name, ok in wt.items() if not ok]
        raise RuntimeError(f"{glb_path} has non-watertight geometries: {bad}")
    bounds = loaded.bounds
    extents = loaded.extents
    return {
        "file": glb_path.name,
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "meshes": len(js.get("meshes", [])),
        "nodes": len(js.get("nodes", [])),
        "materials": len(js.get("materials", [])),
        "geometries": len(loaded.geometry),
        "watertight_all": all(wt.values()),
        "bounds_min": [float(v) for v in bounds[0]],
        "bounds_max": [float(v) for v in bounds[1]],
        "extents": [float(v) for v in extents],
    }


def export_parts_to_glb(
    parts: list[ScenePart],
    filename: str,
    *,
    out_dir: Path = OUT_DIR,
    public_dir: Path | None = PUBLIC_DIR,
) -> dict[str, object]:
    """Assemble watertight `ScenePart` entries, export GLB, verify, and sync to public/."""
    if not parts:
        raise ValueError(f"Cannot export empty scene '{filename}'")

    scene = trimesh.Scene()
    for part in parts:
        g_name = part.geom_name or part.node_name
        scene.add_geometry(
            part.mesh,
            node_name=part.node_name,
            geom_name=g_name,
            transform=part.transform,
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / filename
    glb_bytes = scene.export(file_type="glb")
    out_path.write_bytes(glb_bytes)

    report = inspect_glb_bytes(out_path)

    if public_dir is not None:
        public_dir.mkdir(parents=True, exist_ok=True)
        pub_path = public_dir / filename
        shutil.copy2(out_path, pub_path)
        pub_sha = hashlib.sha256(pub_path.read_bytes()).hexdigest()
        if pub_sha != report["sha256"]:
            raise RuntimeError(f"SHA mismatch copying {filename} to {pub_path}")
        report["public_path"] = str(pub_path)

    report["out_path"] = str(out_path)
    return report
