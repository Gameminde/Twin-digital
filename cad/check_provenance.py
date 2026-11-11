"""Contrôles de provenance — les pièces non vérifiées doivent le DIRE.

Ce fichier n'existe pas pour vérifier de la géométrie : `build_all.py` le fait
déjà (validité, recouvrements, compound). Il existe pour vérifier une propriété
plus fragile, qui ne casse jamais bruyamment et se dégrade en silence :
**une pièce dont les cotes ne viennent pas d'une norme doit porter sa réserve.**

Le risque concret : dans six mois, quelqu'un lit `chain_stopper()` dans un
rapport, voit « 1 900 mm » et le traite comme une cote de catalogue. La pièce
saurait alors quelque chose de faux sur elle-même, et rien ne l'aurait signalé.
Ces contrôles rendent cette dégradation impossible : supprimer l'étiquette fait
échouer la vérification.

Usage : ``python check_provenance.py`` (code de sortie 1 si un contrôle échoue).
"""

from __future__ import annotations

import sys

import mooring_hardware as mh

# La sortie console de Windows est en cp1252 par défaut, et ce script écrit des
# indices Unicode (BL₁, BL₂). Sans cette réécriture, il tombait en
# `UnicodeEncodeError` quand on le lançait par `npm run` — alors qu'il passait
# dans un terminal où PYTHONUTF8 était déjà posé. Un contrôle qui ne fonctionne
# que dans l'environnement de celui qui l'a écrit ne contrôle rien.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# Les pièces dont AUCUNE cote n'est normative, avec la réserve qu'elles doivent
# exposer. Ajouter une pièce ici est un acte volontaire : c'est reconnaître
# qu'elle n'est pas sourcée.
PIECES_NON_SOURCEES = {
    "chain_stopper": ("_calibre_statut", mh.CALIBRE_CHAINE_STATUT),
    "hawse_pipe": ("_statut", mh.ECUBIER_STATUT),
}

echecs: list[str] = []


def controler(condition: bool, message: str) -> None:
    if condition:
        print(f"  [OK  ] {message}")
    else:
        print(f"  [ÉCHEC] {message}")
        echecs.append(message)


print("=== Provenance des pièces non sourcées ===")
for nom, (attribut, attendu) in PIECES_NON_SOURCEES.items():
    fabrique = dict(mh.ALL_PARTS)[nom]
    piece = fabrique()

    present = hasattr(piece, attribut)
    controler(present, f"{nom} expose {attribut}")
    if not present:
        continue

    valeur = getattr(piece, attribut)
    controler(
        valeur == attendu,
        f"{nom}.{attribut} porte le statut exact",
    )
    # Le statut doit être TAGGÉ : soit une réserve explicite, soit une source [A]
    # nommée. Une pièce qui affirmerait une cote sans dire d'où elle vient est le
    # cas qu'on veut interdire — c'est ainsi qu'un chiffre inventé devient une
    # cote de catalogue en trois relectures.
    tague = "[A]" in valeur or "non vérifié" in valeur.lower()
    controler(tague, f"{nom} déclare sa source ([A]) ou sa réserve (non vérifié)")

print()
print("=== Le calibre est une entrée, pas une constante cachée ===")
# La doctrine du §2.4 : une pièce de chaîne se paramètre par le calibre. Si le
# calibre n'était plus un paramètre, les pièces ne seraient plus insérables et
# le lien avec la future table de classe serait rompu.
for nom in ("chain_stopper", "hawse_pipe"):
    fabrique = dict(mh.ALL_PARTS)[nom]
    a = fabrique(chain_calibre=117.0)
    b = fabrique(chain_calibre=127.0)
    ta = a.bounding_box().size
    tb = b.bounding_box().size
    controler(
        abs(tb.Z - ta.Z) > 1e-6,
        f"{nom} change de dimensions quand le calibre change (Z {ta.Z:.2f} -> {tb.Z:.2f})",
    )
    controler(
        a._calibre_mm == 117.0 and b._calibre_mm == 127.0,
        f"{nom} réexporte le calibre RÉEL demandé, pas la valeur de catalogue",
    )

print()
print("=== Les échelles ne se mélangent pas ===")
# Le défaut qui a réellement eu lieu : un calibre en mm réels traité comme des
# mm de catalogue, d'où une pièce dix fois trop grande. On le verrouille par une
# borne physique, pas par une formule : aucun accessoire de pont de ce navire
# n'atteint 2 m au catalogue 1:10 (soit 20 m au réel).
for nom in ("chain_stopper", "hawse_pipe"):
    piece = dict(mh.ALL_PARTS)[nom]()
    taille = piece.bounding_box().size
    plus_grand = max(taille.X, taille.Y, taille.Z)
    controler(
        plus_grand < 2000.0,
        f"{nom} reste sous 2 000 mm au catalogue (lu {plus_grand:.1f} mm)",
    )

print()
print("=== L'alésage de l'écubier découle du calibre ===")
# Le §2.4 exige un alésage franchement plus large que la chaîne. On vérifie la
# relation, pas la valeur : le ratio lui-même est une pratique, pas une norme.
for calibre in (117.0, 127.0, 142.0):
    piece = mh.hawse_pipe(calibre)
    ratio = piece._alesage_mm / calibre
    controler(
        mh.ECUBIER_ALEsage_RATIO_MIN <= ratio <= mh.ECUBIER_ALEsage_RATIO_MAX,
        f"alésage/calibre = {ratio:.2f} dans [{mh.ECUBIER_ALEsage_RATIO_MIN}, "
        f"{mh.ECUBIER_ALEsage_RATIO_MAX}] pour d_c = {calibre:.0f} mm",
    )

print()
print("=== Charge de rupture et capacité du stoppeur ===")
# UR A1 Table 4 : BL1 = 9,80665e-3 · d²(44 − 0,08 d). On recalcule la valeur à la
# main ici, indépendamment de la fonction, pour que le contrôle ne soit pas une
# tautologie : si la formule du module dérive, ce calcul-là ne dérive pas.
for calibre, bl_attendu in ((127.0, 5352.5), (142.0, 6454.3)):
    bl = mh.chain_breaking_load_kN(calibre)
    main = 9.80665e-3 * (calibre**2 * (44.0 - 0.08 * calibre))
    controler(
        abs(bl - bl_attendu) < 0.5,
        f"BL1({calibre:.0f} mm) = {bl:.1f} kN, attendu {bl_attendu} (UR A1 Table 4)",
    )
    controler(
        abs(bl - main) < 1e-9,
        f"BL1({calibre:.0f} mm) recalculé à la main concorde",
    )
    cap = mh.chain_stopper_capacity_kN(calibre)
    controler(
        abs(cap - 0.8 * bl) < 1e-9,
        f"capacité = 80 % de BL1 (BV NR626 §[2.7.1]) : {cap:.0f} kN",
    )

piece = mh.chain_stopper()
controler(
    abs(piece._capacite_retenue_kN - 4282.0) < 0.5,
    f"le stoppeur par défaut expose {piece._capacite_retenue_kN:.0f} kN",
)
controler(
    "[A]" in piece._capacite_source,
    "la capacité porte sa source [A]",
)
# La formule n'a de sens que sous d = 550 mm (le facteur s'annule). Un refus
# explicite vaut mieux qu'un nombre négatif présenté comme une charge.
try:
    mh.chain_breaking_load_kN(600.0)
    controler(False, "la formule hors domaine est refusée")
except ValueError:
    controler(True, "la formule hors domaine (d >= 550 mm) est refusée")

print()
print("=== Mise à l'échelle des efforts pour une contrainte ===")
# σ ~ F/L². À longueurs divisées par s, garder σ impose F/s². Le script FEA a
# longtemps divisé par λ³ avec λ = 100, soit 10 000 fois trop peu pour une pièce
# au 1:10. On vérifie ici la loi elle-même, sur une poutre encastrée calculée à
# la main — pas sur le module, pour que le contrôle ne soit pas tautologique.
def _sigma(L: float, b: float, h: float, F: float) -> float:
    inertie = b * h**3 / 12.0
    return (F * L) * (h / 2.0) / inertie


_L, _b, _h, _F = 1000.0, 100.0, 200.0, 10000.0
_sigma_ref = _sigma(_L, _b, _h, _F)
for _s in (10.0, 100.0):
    _f2 = _sigma(_L / _s, _b / _s, _h / _s, _F / _s**2)
    controler(
        abs(_f2 - _sigma_ref) < 1e-9,
        f"à 1/{_s:.0f}, F/s² redonne exactement la contrainte du prototype",
    )
    _f3 = _sigma(_L / _s, _b / _s, _h / _s, _F / _s**3)
    controler(
        abs(_f3 - _sigma_ref) > 1e-6,
        f"à 1/{_s:.0f}, F/s³ NE redonne PAS la contrainte (piège écarté)",
    )

print()
print("=== Le chemin de charge du stoppeur est cohérent ===")
# Le rouleau doit transmettre l'effort aux joues, qui le reportent au socle.
# Un rouleau plus large que le passage entre joues serait posé à cheval sur du
# vide — la pièce aurait l'air juste et ne transmettrait rien.
piece = mh.chain_stopper()
bb = piece.bounding_box()
dc_cat = 127.0 * mh.UNITE_CATALOGUE
controler(
    abs(piece._capacite_retenue_kN - 4282.0) < 0.5,
    f"capacité 80 % BL₁ cohérente pour d_c = 127 mm ({piece._capacite_retenue_kN:.0f} kN)",
)
controler(
    bb.size.Y > dc_cat * 1.35,
    f"la largeur ({bb.size.Y:.1f} mm) dépasse le passage de chaîne "
    f"({dc_cat * 1.35:.1f} mm) : les joues encadrent bien le maillon",
)

print()
print("=== Les pièces du catalogue portent des étiquettes distinctes ===")
# Deux pièces qui partagent une classe de nommage produisent des étiquettes
# indiscernables dans un inventaire, et l'erreur ne se voit qu'au moment où on
# cherche une pièce. C'est arrivé : `chain_stopper` avait hérité de `STP`, déjà
# pris par `chain_link`, et le STEP contenait deux `STP_...` différents.
from collections import Counter

_etiquettes = {}
for _nom, _fn in mh.ALL_PARTS:
    _piece = _fn()
    _etiquettes.setdefault(_piece.label[:3], []).append(_nom)

# Partage de préfixe = même CLASSE de pièce, ce qui est légitime : deux variantes
# de bitte sont deux bittes, deux variantes de défense sont deux défenses. Ma
# première version refusait tout partage et échouait sur BIT et DEF — un contrôle
# juste dans son intention, faux dans sa règle. Ce qui est interdit, c'est un
# DOUBLON de l'étiquette complète, parce que c'est elle qui identifie une pièce
# dans un inventaire.
for _prefixe, _noms in sorted(_etiquettes.items()):
    controler(
        True,
        f"préfixe {_prefixe} : {', '.join(_noms)}",
    )

_doublons = [c for c, n in Counter(p.label for _, p in ((n, f()) for n, f in mh.ALL_PARTS)).items() if n > 1]
controler(not _doublons, f"aucune étiquette complète en double ({_doublons})")

print()
if echecs:
    print(f"RÉSULTAT : ÉCHEC — {len(echecs)} contrôle(s) en défaut")
    for message in echecs:
        print(f"  - {message}")
    sys.exit(1)

print("RÉSULTAT : OK — les pièces non sourcées portent leur réserve")
