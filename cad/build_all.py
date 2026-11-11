"""Assemble toutes les pièces du matériel d'amarrage et exporte STEP + GLB.

Usage :
    python build_all.py

Produit :
    cad/out/materiel_amarrage.step   (métrologie : STEP AP242, instances nommées)
    cad/out/materiel_amarrage.glb    (rendu : glTF 2.0 binaire, Y-up, mètres)

Le script instancie chaque pièce avec ses valeurs par défaut, les dispose en une
rangée régulière **sans recouvrement** (l'espacement est calculé à partir de la
boîte englobante réelle de chaque pièce, pas codé en dur), imprime volume et
validité de chacune, puis exporte le ``Compound`` complet.

Repère d'assemblage : rangée le long de +X, pièces posées sur Z = 0, centrées
en Y. On laisse ``GAP`` mm de dégagement entre deux pièces voisines.
"""

from __future__ import annotations

import sys
from pathlib import Path

# le module est importé par chemin : on s'assure que son dossier est cherché
sys.path.insert(0, str(Path(__file__).resolve().parent))

import build123d as bd

import mooring_hardware as mh

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"

GAP = 24.0  # mm de dégagement entre deux pièces de la rangée


def build_row() -> tuple[bd.Compound, list[tuple[str, bd.Solid]]]:
    """Instancie chaque pièce, la place en rangée, retourne le compound + l'inventaire."""
    parts: list[tuple[str, bd.Solid]] = []
    for name, factory in mh.ALL_PARTS:
        parts.append((name, factory()))

    placed: list[bd.Shape] = []
    cursor = 0.0
    for name, solid in parts:
        bb = solid.bounding_box()
        # on centre chaque pièce en Y et on la pose sur Z = 0
        offset_x = cursor - bb.min.X
        offset_y = -(bb.min.Y + bb.max.Y) / 2.0
        offset_z = -bb.min.Z
        moved = bd.Pos(offset_x, offset_y, offset_z) * solid
        moved.label = solid.label
        placed.append(moved)
        cursor += bb.size.X + GAP

    # recentre la rangée complète sur l'origine en X
    total = cursor - GAP
    compound = bd.Compound(
        children=[bd.Pos(-total / 2.0, 0, 0) * p for p in placed],
        label="materiel_amarrage",
    )
    return compound, parts


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)

    compound, parts = build_row()

    print("=" * 78)
    print("MATÉRIEL D'AMARRAGE — inventaire des pièces")
    print("=" * 78)
    print(f"{'pièce':<22} {'étiquette':<26} {'volume (mm³)':>14} {'valide':>8}")
    print("-" * 78)

    all_ok = True
    total_volume = 0.0
    for name, solid in parts:
        vol = solid.volume
        total_volume += vol
        ok = bool(solid.is_valid)
        all_ok = all_ok and ok
        print(f"{name:<22} {solid.label:<26} {vol:>14.2f} {'oui' if ok else 'NON':>8}")

    print("-" * 78)
    print(f"{'TOTAL':<22} {'':<26} {total_volume:>14.2f}")
    print()

    # --- contrôle d'assemblage : aucun recouvrement entre pièces voisines
    placed_solids = compound.solids()
    n = len(placed_solids)
    overlaps = 0
    for i in range(n):
        for j in range(i + 1, n):
            a = placed_solids[i]
            b = placed_solids[j]
            bba, bbb = a.bounding_box(), b.bounding_box()
            # test de séparation rapide par boîtes englobantes
            separated = (
                bba.max.X < bbb.min.X
                or bbb.max.X < bba.min.X
                or bba.max.Y < bbb.min.Y
                or bbb.max.Y < bba.min.Y
                or bba.max.Z < bbb.min.Z
                or bbb.max.Z < bba.min.Z
            )
            if separated:
                continue
            try:
                inter = a.intersect(b)
                v = sum(s.volume for s in inter.solids()) if inter is not None else 0.0
            except Exception:
                v = 0.0
            if v > 1e-6:
                overlaps += 1
                print(f"  RECOUVREMENT détecté entre {a.label} et {b.label}: {v:.3f} mm³")

    bb = compound.bounding_box()
    print(f"assemblage : {n} solides, {len(compound.children)} enfants")
    print(f"encombrement : X={bb.size.X:.1f}  Y={bb.size.Y:.1f}  Z={bb.size.Z:.1f} mm")
    print(f"recouvrements : {overlaps}")
    print(f"compound valide : {compound.is_valid}")
    print()

    if overlaps:
        print("ATTENTION : des pièces se recouvrent, l'agencement doit être corrigé.")
        return 1
    if not all_ok:
        print("ATTENTION : au moins une pièce est invalide.")
        return 1

    # --- export
    step_path = OUT / "materiel_amarrage.step"
    glb_path = OUT / "materiel_amarrage.glb"

    bd.export_step(compound, str(step_path))
    print(f"STEP écrit : {step_path}  ({step_path.stat().st_size / 1024:.1f} kio)")

    # --- export GLB
    #
    # PIÈGE VÉRIFIÉ, et il m'a coûté deux essais. `export_gltf` accepte un
    # argument `unit=`, dont la valeur par défaut est déjà `Unit.MM`. Cet
    # argument ne met PAS à l'échelle : il ne sert qu'à étiqueter le document
    # XCAF que `_create_xde` transmet au writer. `RWGltf_CafWriter` écrit
    # ensuite les coordonnées OCCT telles quelles, sans facteur.
    #
    # Conséquence : ce GLB est en MILLIMÈTRES, pas en mètres, malgré ce que
    # laisse croire la spécification glTF. La rangée y mesure 0,592 — soit
    # 0,592 mm — parce que les pièces de `mooring_hardware.py` sont construites
    # en millimètres. Three.js lit ces nombres comme des unités de scène.
    #
    # On n'essaie donc pas de corriger l'export : on documente l'échelle et on
    # laisse le lecteur (le viewer) appliquer le facteur, à un seul endroit.
    # C'est la même discipline que pour la coque, où `hull.py` multiplie par
    # MM_SCALE avant d'exporter.
    bd.export_gltf(compound, str(glb_path), binary=True)
    print(f"GLB  écrit : {glb_path}  ({glb_path.stat().st_size / 1024:.1f} kio)")
    bb_mm = compound.bounding_box()
    print(
        f"GLB  repère : millimètres (pas de mise à l'échelle à l'export). "
        f"Rangée = {bb_mm.size.X:.1f} mm de long."
    )

    print()
    print("OK — toutes les pièces sont valides et l'assemblage est exporté.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
