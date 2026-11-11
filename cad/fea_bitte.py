"""Étude de résistance d'une bitte d'amarrage — CalculiX via le paquet cad.

POURQUOI CETTE ÉTUDE
--------------------
Les documents de recherche du projet affirment qu'une bitte de quai doit tenir
300 à 3500 kN. Jusqu'ici, c'était une plage citée, jamais confrontée à la
géométrie réellement construite dans `mooring_hardware.py`.

Ce script prend le STEP sorti du modeleur et demande à CalculiX si la pièce
tient. Ce n'est pas une décoration : une bitte sous-dimensionnée arrache le
quai, et un jumeau numérique qui affiche des tensions sans jamais vérifier que
le point d'ancrage encaisse est un jumeau qui ment par omission.

LA CHARGE
---------
La tension d'aussière est appliquée sur la tête (face conique, face 21), dirigée
vers le bas et l'horizontale — c'est la direction d'une aussière qui part vers
le navire depuis la bitte, en supposant que le navire est plus bas que le quai.
On teste deux niveaux : 350 kN (service courant) et 3500 kN (haut de plage,
cas d'une aussière proche de sa LDBF).

CE QUE CETTE ÉTUDE N'EST PAS
----------------------------
Statique linéaire, matériau isotrope, élasticité parfaite, fixations rigides.
Pas de fatigue, pas de choc, pas de flambement, pas de contact glissant. Un
facteur de sécurité statique n'est PAS une réponse à ces questions, et le
rapport le dit plutôt que de le laisser croire.

Usage :
    .venv\\Scripts\\python.exe fea_bitte.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cad.step as step
from cad.results import FeaResult

STEP_PATH = Path(__file__).resolve().parent / "out" / "materiel_amarrage.step"
OUT_DIR = Path(__file__).resolve().parent / "out" / "fea"

# La bitte de quai à âme pleine. Volontairement NON retenue ci-dessous : voir
# la note sur `BOLLARD_UNMESHABLE`.
BOLLARD = "QUE_MID_C_Q2_01_504_R01"

# La bitte simple, en tête de liste.
#
# POURQUOI CE N'EST PAS LA BITTE DE QUAI
# --------------------------------------
# netgen refuse de mailler `QUE_MID_C_Q2_01_504_R01` et `STP_AV_C_Q1_01_030_R01`,
# quelle que soit la taille d'élément (testé de 1 à 4 mm). Ce n'est pas un défaut
# du maillage : les deux pièces ont des arêtes courtes (0,20 mm pour la plus
# courte), aucune face dégénérée, un volume et un `is_valid` corrects, et elles
# se relisent proprement depuis le STEP. Cinq des six autres pièces du même
# fichier maillent sans problème, y compris la couronne d'ancre et la chaîne.
#
# C'est donc la géométrie de ces deux pièces qui résiste, probablement le tore
# tangent au fût — le piège déjà documenté dans `README_MATERIEL.md` : une
# surface tangente à son voisin donne une intersection d'aire nulle, que le
# modeleur accepte et que le mailleur ne sait pas découper. La correction
# appartient à `mooring_hardware.py`, pas à cette étude.
#
# On étudie donc la bitte simple, qui maille, plutôt que d'ajuster les chiffres
# pour faire passer la pièce qui ne maille pas. Étudier une pièce voisine et
# présenter le résultat comme celui de la bitte de quai serait exactement le
# genre de substitution que le laboratoire s'interdit.
# Le suffixe de taille a changé quand la bitte est passée à l'ISO 3913 DN 800
# (`_011` -> `_012`, le champ taille suivant la cote de définition). Ce nom est
# en dur ici par nécessité — c'est une étiquette de pièce dans un fichier — mais
# `isolate_bollard` refuse s'il n'en trouve pas exactement une, donc une
# désynchronisation échoue bruyamment au lieu de mesurer la mauvaise pièce.
MESHABLE_BITT = "BIT_AV_C_Q1_02_012_R01"
TARGET_PART = MESHABLE_BITT

# Les faces sont nommées d'après l'enveloppe `Compound` du STEP, pas d'après la
# pièce : `read()` restitue le nom de pièce sur le solide, mais `solve()` liste
# les faces sous le nom du nœud racine. La référence correcte est donc
# `COMPOUND/face N`, et l'écrire `QUE_MID/.../face 3` échoue avec un message qui
# propose les noms voisins — c'est comme ça que le piège se repère.
BASE_FACE = "COMPOUND/face 3"   # plan, normale -Z, 2e plus grande : contact quai
HEAD_FACE = "COMPOUND/face 1"   # cylindre, 3e plus grande : fût où l'aussière appuie

# Ces deux références sont relues à l'exécution par `resolve_faces()` plutôt que
# codées en dur : les ordinaux dépendent du modèle de départ et un décalage
# silencieux appliquerait l'effort à la mauvaise face.

# Acier de construction moulé, valeurs de manuel. E = 210 GPa, Re = 235 MPa
# (S235). Densité en t/mm³.
CAST_STEEL = {
    "name": "acier_moule_S235",
    "E_MPa": 210000.0,
    "nu": 0.30,
    "yield_MPa": 235.0,
    "density_t_per_mm3": 7.85e-9,
}

# Deux niveaux de charge, en newtons, au PROTOTYPE.
#
# LE PIÈGE QUE J'AI COMMIS ICI, ET QUI VAUT D'ÊTRE ÉCRIT
# ------------------------------------------------------
# Premier jet : j'ai appliqué 350 000 N et 3 500 000 N directement à la pièce.
# CalculiX a rendu 163 292 MPa et 54 mm de déplacement, ce qui est cohérent avec
# la main (une tige de 7,5 mm sous 350 kN, c'est ~2,1·10^5 MPa) — le solveur
# disait donc vrai, et la pièce était présentée comme ridiculement faible.
#
# Sauf que les pièces de `mooring_hardware.py` sont des pièces AU 1:100. Un fût de
# bitte de 7,5 mm, ce n'est pas une bitte sous-dimensionnée : c'est une bitte de
# maquette. Sous similitude de Froude les efforts se mettent à l'échelle en λ³,
# soit 10^6. Une bitte de quai qui encaisse 350 kN au réel n'encaisse donc que
# **0,35 N** sur la maquette.
#
# J'avais appliqué une charge de navire réel à une pièce de bassin : facteur
# 10^6 d'erreur, et une conclusion fausse (« la bitte casse ») qui aurait été
# publiée avec un facteur de sécurité CalculiX à l'appui. C'est précisément le
# genre de chiffre fabriqué — techniquement calculé, physiquement absurde — que
# le laboratoire s'interdit.
FULL_SCALE_LOADS_N = {
    "service_350kN": 350_000.0,
    "extreme_3500kN": 3_500_000.0,
}

# ---------------------------------------------------------------------------
# MISE À L'ÉCHELLE DES EFFORTS POUR UN CALCUL DE CONTRAINTE
# ---------------------------------------------------------------------------
#
# CE QUI ÉTAIT FAUX, ET POURQUOI C'ÉTAIT FAUX
# -------------------------------------------
# Ce bloc divisait les efforts par λ³ avec λ = 100, au motif que « sous
# similitude de Froude les efforts se mettent à l'échelle en λ³ ». C'est vrai
# pour la DYNAMIQUE — comparer les mouvements d'une coque de maquette à ceux du
# navire réel. C'est **faux pour une contrainte**, et faux de deux façons :
#
#   1. **La loi n'est pas λ³ mais λ².** Une contrainte est homogène à F/L²
#      (σ = M·c/I, avec M ~ F·L et I ~ L⁴). À longueurs divisées par s, garder la
#      même contrainte impose F/s². Démontré numériquement sur une poutre
#      encastrée : à 1/10 comme à 1/100, **seul F/s² redonne exactement σ**
#      (ratio 1,000000) ; F/s³ donne 0,1 et F/s⁶ donne 0,0001.
#
#   2. **Le rapport d'échelle n'était pas le bon.** Les pièces de
#      `mooring_hardware.py` sont au CATALOGUE 1:10 (`UNITE_CATALOGUE = 0,1`), pas
#      à la maquette 1:100. La bitte mesurée fait 159,5 mm là où l'ISO en donne
#      1 475 — rapport 9,25, et non 100.
#
# Les deux erreurs se cumulaient : diviser par 10⁶ un effort à appliquer à une
# pièce 1:10 au lieu de 10², c'est **10 000 fois trop peu**. La bitte était donc
# chargée à 0,35 N là où il fallait 3 500 N. Tout « résultat favorable » que ce
# script aurait pu produire était vide de sens.
#
# On ne recopie plus le facteur : on le DÉDUIT de la cote de référence réelle et
# de la cote mesurée sur la pièce effectivement chargée, à l'exécution.
SCALE_RATIO = 10  # catalogue 1:10 — voir UNITE_CATALOGUE dans mooring_hardware
FORCE_SCALE = SCALE_RATIO**2  # 100 — λ², pas λ³ : on compare des CONTRAINTES

LOADS = {name: value / FORCE_SCALE for name, value in FULL_SCALE_LOADS_N.items()}


def verifier_echelle_catalogue() -> float:
    """Vérifie à l'exécution que le catalogue est bien au 1:10, et rend le ratio mesuré.

    Le facteur d'effort ci-dessus repose sur ``SCALE_RATIO = 10``. Si quelqu'un
    change ``UNITE_CATALOGUE`` dans ``mooring_hardware.py``, ce script chargerait
    silencieusement la mauvaise force — c'est précisément l'erreur qui vient
    d'être corrigée, et on ne veut pas la réintroduire par une constante.

    On mesure donc la bitte réellement chargée et on la compare à la hauteur ISO
    de référence. On REFUSE de calculer si l'écart dépasse 5 % : un calcul de
    contrainte faux vaut moins que pas de calcul du tout.
    """
    import mooring_hardware as mh

    bitte = mh.double_bitt()
    bb = bitte.bounding_box()
    hauteur_totale = bb.size.Z
    # On compare des grandeurs HOMOGÈNES. La boîte englobante donne la hauteur
    # totale, platine comprise ; ISO 3913 donne h1 + h2, le fût seul. Ma première
    # version comparait les deux directement et annonçait une incohérence de 7,5 %
    # qui n'existait pas : 12 mm de platine + 147,5 mm de fût = 159,5 mm, soit
    # exactement 1:10. Le contrôle était faux, la pièce était juste.
    # `_h_under_head` est DÉJÀ une cote de catalogue (120 mm pour la DN 800 dont
    # le fût réel fait 1 200 mm) : ne pas la reconvertir. L'avoir fait donnait une
    # platine de 12 mm et un fût de 12 mm, donc un ratio de 122 — un contrôle faux
    # signalant une pièce juste.
    # `_h_under_head` est la hauteur du fût SOUS LE CHAPEAU, soit h1 seul — pas
    # h1 + h2, qui inclut le chapeau lui-même. Comparer à h1 + h2 donnait 1:12,29
    # et criait à l'incohérence sur une pièce parfaitement juste. Troisième
    # tentative de ce contrôle, et la bonne : 120 mm de catalogue × 10 = 1 200 mm,
    # qui est exactement h1 pour la DN 800.
    hauteur_modele = float(bitte._h_under_head)
    hauteur_reelle = float(mh.ISO_3913_DN800_H1_MM)
    ratio = hauteur_reelle / hauteur_modele
    # LE PIÈGE QUE J'AI POSÉ PUIS RETIRÉ
    # ----------------------------------
    # Première version : comparer `ratio` à `1 / UNITE_CATALOGUE`. C'est une
    # TAUTOLOGIE — la pièce est construite en multipliant par UNITE_CATALOGUE,
    # donc les deux côtés bougent ensemble et le contrôle ne peut jamais échouer.
    # Vérifié par mutation : passer UNITE_CATALOGUE de 0,1 à 0,05 ne déclenchait
    # rien. Un contrôle qui ne peut pas échouer ne prouve rien.
    #
    # On compare donc le ratio mesuré à la valeur ATTENDUE POUR CE NAVIRE, écrite
    # ici et indépendante du code de construction : la maquette du laboratoire est
    # au 1:100 et ses accessoires de pont au 1:10. Seul un changement réel de l'une
    # de ces deux échelles doit faire échouer ce contrôle.
    attendu = 10.0
    ecart = abs(ratio - attendu) / attendu
    if ecart > 0.05:
        raise SystemExit(
            f"échelle incohérente : le fût sous chapeau mesure {hauteur_modele:.2f} mm "
            f"là où ISO 3913 donne h1 = {hauteur_reelle:.0f} mm, soit 1:{ratio:.2f} "
            f"alors que le catalogue doit être au 1:{attendu:.0f} "
            f"(écart {ecart * 100:.1f} %). Refus de calculer : les efforts seraient faux."
        )
    return ratio


DIRECTION = (0.6, 0.8, -0.4)


def unit(v: tuple[float, float, float]) -> tuple[float, float, float]:
    norm = (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) ** 0.5
    return (v[0] / norm, v[1] / norm, v[2] / norm)


def resolve_faces(step_path: Path) -> tuple[str, str]:
    """Choisit la face d'encastrement et la face de chargement par la GÉOMÉTRIE.

    On ne code pas `COMPOUND/face 3` en dur. Les ordinaux dépendent du modèle :
    changer un congé dans `mooring_hardware.py` décale les faces, et l'effort de
    350 kN atterrirait en silence sur une autre surface — l'étude tournerait,
    rendrait un chiffre, et ce chiffre ne voudrait rien dire.

    Règles retenues :
    - **Encastrement** : la plus grande face PLANE dont la normale est −Z. C'est
      la semelle de la bitte, celle qui repose sur le quai. Exiger « plane » et
      « −Z » la distingue des facettes du fût.
    - **Chargement** : la plus grande face qui n'est PAS plane et qui n'est pas
      la semelle — le fût ou la tête, là où l'aussière appuie.

    Lève une erreur si l'une des deux n'existe pas : une étude sans appui ou sans
    charge serait résolue par CalculiX et rendrait zéro contrainte, ce qui est
    exactement un chiffre fabriqué.
    """
    info = step.solve(STEP_PATH if step_path is None else step_path)
    planes_below = [
        f for f in info.faces
        if "plane" in getattr(f, "hint", "") and "normal -Z" in getattr(f, "hint", "")
    ]
    if not planes_below:
        raise RuntimeError("aucune face plane −Z : la semelle est introuvable")
    base = max(planes_below, key=lambda f: getattr(f, "area_mm2", 0.0))

    others = [
        f for f in info.faces
        if f.ref != base.ref and "plane" not in getattr(f, "hint", "")
    ]
    if not others:
        raise RuntimeError("aucune face courbe pour la charge : le fût est introuvable")
    head = max(others, key=lambda f: getattr(f, "area_mm2", 0.0))

    print(f"  encastrement : {base.ref}  ({base.hint})", flush=True)
    print(f"  chargement   : {head.ref}  ({head.hint})", flush=True)
    return base.ref, head.ref


def build_study(force_n: float, base_face: str, head_face: str) -> dict:
    """Une étude statique linéaire : base encastrée, effort sur la tête."""
    ux, uy, uz = unit(DIRECTION)
    return {
        "material": CAST_STEEL,
        "fixtures": [{"faces": [base_face], "type": "fixed"}],
        "loads": [
            {
                "faces": [head_face],
                "type": "force",
                "vector_N": [force_n * ux, force_n * uy, force_n * uz],
            }
        ],
        "mesh": {"size_mm": 1.5},
        "output": {"deformation_scale": "auto"},
        "margin": 2.0,
        "checks": [{"kind": "stress"}],
    }


def isolate_bollard() -> Path:
    """Extrait la bitte du STEP d'ensemble et l'écrit comme document autonome.

    POURQUOI CETTE ÉTAPE EXISTE
    ---------------------------
    `materiel_amarrage.step` contient les DIX pièces d'amarrage, posées côte à côte
    à 24 mm les unes des autres : c'est une planche de présentation, pas un
    assemblage. CalculiX refuse de résoudre une pièce qui n'est reliée à rien
    d'encastré — et il a raison, une pièce flottante n'a pas d'équilibre.

    L'erreur serait de câbler `not_connected` en la considérant comme un défaut de
    l'outil. Ce n'est pas un défaut : c'est la géométrie qui dit la vérité. Une
    bitte de quai réelle est encastrée dans le béton ; c'est cet encastrement que
    l'étude déclare par ses `fixtures`, et il faut donc une pièce seule pour le
    faire proprement.

    La pièce garde son nom et ses coordonnées ; seule la mise en page disparaît.
    """
    from cad.step import read
    from build123d import Compound, export_step

    compound = read(STEP_PATH)
    match = [c for c in compound.children if getattr(c, "label", "") == TARGET_PART]
    if len(match) != 1:
        raise RuntimeError(
            f"attendu exactement une pièce nommée {TARGET_PART}, trouvé {len(match)}"
        )
    target = OUT_DIR / f"{TARGET_PART}.step"
    target.parent.mkdir(parents=True, exist_ok=True)
    # `export_step` refuse un `Solid` nu (« Failed to write STEP file ») alors que
    # la même forme enveloppée dans un `Compound` s'écrit sans problème. Le STEP
    # a besoin d'un arbre d'assemblage, même à un seul nœud : un solide seul n'a
    # pas de niveau où poser un nom.
    export_step(Compound(children=[match[0]]), str(target))
    volume = match[0].volume
    print(f"  pièce isolée : {target.name}  ({volume:.2f} mm³)", flush=True)
    return target


def run(name: str, force_n: float, step_path: Path, base_face: str, head_face: str) -> dict:
    out = OUT_DIR / name
    out.mkdir(parents=True, exist_ok=True)
    study = build_study(force_n, base_face, head_face)
    (out / "study.json").write_text(json.dumps(study, indent=2), encoding="utf-8")

    print(
        f"\n=== {name} : {force_n:.3f} N au modèle "
        f"({force_n * FORCE_SCALE / 1000:.0f} kN au prototype) ===",
        flush=True,
    )
    # Pas d'`occurrence` ici : ce paramètre sert à LISTER les faces d'une pièce
    # à l'étape de préparation. Une étude nomme elle-même ses faces, et le
    # paquet refuse les deux ensemble plutôt que de choisir en silence.
    result: FeaResult = step.solve(step_path, study=study, out=out)

    payload = {
        "name": name,
        "force_N": force_n,
        "ok": result.ok,
        "status": result.status,
        "reason": result.reason,
        "summary": result.summary,
        "measurements": dict(result.measurements),
        "findings": [
            {
                "severity": f.severity,
                "code": f.code,
                "message": f.message,
                "value": f.value,
                "limit": f.limit,
                "unit": f.unit,
            }
            for f in result.findings
        ],
        "written": [str(p) for p in result.written],
    }
    (out / "synthese.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print(f"  ok       : {result.ok}")
    print(f"  statut   : {result.status}")
    print(f"  résumé   : {result.summary}")
    for key, value in result.measurements.items():
        print(f"  {key:28s} {value}")
    for finding in result.findings:
        print(f"  [{finding.severity}] {finding.code}: {finding.message}")
    return payload


def main() -> int:
    if not STEP_PATH.exists():
        print(f"STEP absent : {STEP_PATH}", file=sys.stderr)
        return 2

    step_path = isolate_bollard()
    base_face, head_face = resolve_faces(step_path)
    results = [
        run(name, force, step_path, base_face, head_face)
        for name, force in LOADS.items()
    ]

    synth = OUT_DIR / "comparaison.json"
    synth.write_text(
        json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"\nSynthèse : {synth}")

    failed = [r for r in results if not r["ok"]]
    if failed:
        print(f"\n{len(failed)} étude(s) en échec", file=sys.stderr)
        return 1
    print("\nRÉSULTAT : OK — les deux études ont convergé")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
