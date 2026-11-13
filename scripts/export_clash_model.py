#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Pont Python -> ONNX pour le modèle résiduel CLASH.

Ce script NE RÉENTRAÎNE RIEN. Il reconstruit le réseau perceptron déjà
entraîné, stocké dans `data/clash/clash_model_v2.json`, l'exporte en ONNX
au format graphe NumPy (opérateurs de base), puis vérifie que la sortie ONNX
est identique à la sortie NumPy du JSON à 1e-6 près.

Schéma du JSON source (inspecté, pas supposé) :

    poids.scaler_mean   : (14,)      moyenne de standardisation
    poids.scaler_scale  : (14,)      écart-type de standardisation
    poids.coefs[0]      : (14, 20)   matrice W1
    poids.coefs[1]      : (20, 1)    matrice W2
    poids.intercepts[0] : (20,)      biais b1
    poids.intercepts[1] : (1,)       biais b2
    poids.activation    : "tanh"

    forme : z = (x - mean) / scale
            h = tanh(z @ W1 + b1)
            eps = h @ W2 + b2

    `eps` est un résidu ADDITIF en log10 :
        log10(q_corrigé) = log10(q_EurOtop) + eps

Ce script n'implémente PAS de modèle : il transpose un modèle existant.
La borne ±0,5 décade est appliquée côté Rust (residu.rs), pas ici : le ONNX
doit être le reflet honnête du réseau, la politique de sécurité étant visible
dans le code audité.

Usage :
    python scripts/export_clash_model.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

try:
    import onnx
    from onnx import TensorProto, helper, numpy_helper
except ImportError:  # pragma: no cover
    print("ERREUR : le paquet 'onnx' est requis.  uv pip install onnx", file=sys.stderr)
    raise

# ---------------------------------------------------------------------------
# Chemins
# ---------------------------------------------------------------------------
RACINE = Path(__file__).resolve().parent.parent
JSON_SRC = RACINE / "data" / "clash" / "clash_model_v2.json"
ONNX_DST = RACINE / "data" / "clash" / "clash_residual.onnx"

# Tolérance exigée entre NumPy et ONNX.
TOLERANCE = 1e-6

# Vecteur de test reproductible pour la vérification (graine figée).
GRAINE_TEST = 20261112
N_TEST = 100


# ---------------------------------------------------------------------------
# 1. Chargement et validation du schéma
# ---------------------------------------------------------------------------
def charger_modele(chemin: Path) -> dict:
    """Charge le JSON et VALIDE le schéma avant d'aller plus loin.

    Une forme inattendue doit être une erreur immédiate, pas une valeur par
    défaut silencieuse : c'est le même principe que le parseur JSON strict de
    `crates/domain/src/donnees.rs`.
    """
    if not chemin.exists():
        raise SystemExit(f"ERREUR : fichier source absent : {chemin}")

    with chemin.open(encoding="utf-8") as f:
        brut = json.load(f)

    if "poids" not in brut:
        raise SystemExit("ERREUR : clé 'poids' absente du JSON")
    if "features" not in brut:
        raise SystemExit("ERREUR : clé 'features' absente du JSON")

    p = brut["poids"]
    for cle in ("scaler_mean", "scaler_scale", "coefs", "intercepts", "activation"):
        if cle not in p:
            raise SystemExit(f"ERREUR : 'poids.{cle}' absent")

    features = list(brut["features"])
    n_entree = len(features)

    mean = np.asarray(p["scaler_mean"], dtype=np.float64)
    scale = np.asarray(p["scaler_scale"], dtype=np.float64)
    w1 = np.asarray(p["coefs"][0], dtype=np.float64)
    w2 = np.asarray(p["coefs"][1], dtype=np.float64)
    b1 = np.asarray(p["intercepts"][0], dtype=np.float64)
    b2 = np.asarray(p["intercepts"][1], dtype=np.float64)

    # --- contrôles de forme ------------------------------------------------
    if mean.shape != (n_entree,):
        raise SystemExit(f"ERREUR : scaler_mean de forme {mean.shape}, attendu ({n_entree},)")
    if scale.shape != (n_entree,):
        raise SystemExit(f"ERREUR : scaler_scale de forme {scale.shape}, attendu ({n_entree},)")
    if w1.shape[0] != n_entree:
        raise SystemExit(f"ERREUR : coefs[0] de forme {w1.shape}, la 1re dim doit valoir {n_entree}")
    n_cachee = w1.shape[1]
    if b1.shape != (n_cachee,):
        raise SystemExit(f"ERREUR : intercepts[0] de forme {b1.shape}, attendu ({n_cachee},)")
    if w2.shape != (n_cachee, 1):
        raise SystemExit(f"ERREUR : coefs[1] de forme {w2.shape}, attendu ({n_cachee}, 1)")
    if b2.shape != (1,):
        raise SystemExit(f"ERREUR : intercepts[1] de forme {b2.shape}, attendu (1,)")

    activation = str(p["activation"])
    if activation != "tanh":
        raise SystemExit(f"ERREUR : activation '{activation}' non supportée (seul 'tanh' l'est)")

    # --- contrôles de valeur ----------------------------------------------
    # Un scale nul rendrait la normalisation infinie : le modèle serait
    # inutilisable et l'ONNX produirait des NaN silencieux.
    if not np.all(np.isfinite(scale)):
        raise SystemExit("ERREUR : scaler_scale contient une valeur non finie")
    if not np.all(scale > 0.0):
        mauvais = np.where(scale <= 0.0)[0]
        raise SystemExit(f"ERREUR : scaler_scale non strictement positif aux indices {mauvais.tolist()}")

    for nom, arr in (("scaler_mean", mean), ("W1", w1), ("W2", w2), ("b1", b1), ("b2", b2)):
        if not np.all(np.isfinite(arr)):
            raise SystemExit(f"ERREUR : {nom} contient une valeur non finie")

    return {
        "features": features,
        "n_entree": n_entree,
        "n_cachee": n_cachee,
        "mean": mean,
        "scale": scale,
        "w1": w1,
        "w2": w2,
        "b1": b1,
        "b2": b2,
        "activation": activation,
        "brut": brut,
    }


# ---------------------------------------------------------------------------
# 2. Référence NumPy — l'oracle
# ---------------------------------------------------------------------------
def inference_numpy(m: dict, x: np.ndarray) -> np.ndarray:
    """Reconstruit la propagation avant en NumPy.

    `x` de forme (n, 14) -> sortie de forme (n,).

    C'est CETTE fonction qui fait foi : l'ONNX doit la reproduire, pas
    l'inverse. Si les deux divergent, c'est l'export qui est en cause.
    """
    x = np.asarray(x, dtype=np.float64)
    if x.ndim != 2 or x.shape[1] != m["n_entree"]:
        raise ValueError(f"x de forme {x.shape}, attendu (n, {m['n_entree']})")

    z = (x - m["mean"]) / m["scale"]           # standardisation
    h = np.tanh(z @ m["w1"] + m["b1"])         # couche cachée
    eps = (h @ m["w2"] + m["b2"]).ravel()      # sortie 1-D
    return eps


# ---------------------------------------------------------------------------
# 3. Construction du graphe ONNX
# ---------------------------------------------------------------------------
def construire_onnx(m: dict) -> onnx.ModelProto:
    """Construit le graphe ONNX à la main (onnx.helper), sans torch.

    Opérateurs utilisés, tous du domaine standard, tous supportés par
    `tract-onnx` : Sub, Div, MatMul, Add, Tanh, Reshape.

    Convention d'entrée : `x` de forme (n, 14), float32.
    Convention de sortie : `eps` de forme (n, 1), float32.
    """
    n_in = m["n_entree"]
    n_h = m["n_cachee"]

    # --- tenseurs initiaux (poids) ---------------------------------------
    init_mean = numpy_helper.from_array(m["mean"].astype(np.float32), name="mean")
    init_scale = numpy_helper.from_array(m["scale"].astype(np.float32), name="scale")
    init_w1 = numpy_helper.from_array(m["w1"].astype(np.float32), name="W1")
    init_b1 = numpy_helper.from_array(m["b1"].astype(np.float32), name="b1")
    init_w2 = numpy_helper.from_array(m["w2"].astype(np.float32), name="W2")
    init_b2 = numpy_helper.from_array(m["b2"].astype(np.float32), name="b2")

    # Forme de sortie : (n, 1). Construite dynamiquement à partir de x.shape[0].
    # On passe par Shape -> Slice -> Concat pour rester dynamique sur n.
    init_indice_0 = numpy_helper.from_array(np.array([0], dtype=np.int64), name="idx0")
    init_indice_1 = numpy_helper.from_array(np.array([1], dtype=np.int64), name="idx1")
    init_un = numpy_helper.from_array(np.array([1], dtype=np.int64), name="un")

    noeuds = [
        # z = (x - mean) / scale
        helper.make_node("Sub", ["x", "mean"], ["x_centre"], name="centre"),
        helper.make_node("Div", ["x_centre", "scale"], ["z"], name="standardise"),
        # h = tanh(z @ W1 + b1)
        helper.make_node("MatMul", ["z", "W1"], ["zW1"], name="couche1_mmul"),
        helper.make_node("Add", ["zW1", "b1"], ["a1"], name="couche1_biais"),
        helper.make_node("Tanh", ["a1"], ["h"], name="couche1_activation"),
        # out = h @ W2 + b2   ->  (n, 1)
        helper.make_node("MatMul", ["h", "W2"], ["hW2"], name="couche2_mmul"),
        helper.make_node("Add", ["hW2", "b2"], ["sortie_brute"], name="couche2_biais"),
        # eps = Reshape(sortie_brute, [n, 1])  -- déjà (n,1), Reshape l'explicite
        helper.make_node("Shape", ["x"], ["forme_x"], name="forme_entree"),
        helper.make_node("Slice", ["forme_x", "idx0", "idx1"], ["n_batch"], name="extrait_n"),
        helper.make_node("Concat", ["n_batch", "un"], ["forme_sortie"], name="forme_cible", axis=0),
        helper.make_node("Reshape", ["sortie_brute", "forme_sortie"], ["eps"], name="mise_en_forme"),
    ]

    graphe = helper.make_graph(
        nodes=noeuds,
        name="clash_residual",
        inputs=[
            helper.make_tensor_value_info("x", TensorProto.FLOAT, [None, n_in]),
        ],
        outputs=[
            helper.make_tensor_value_info("eps", TensorProto.FLOAT, [None, 1]),
        ],
        initializer=[
            init_mean, init_scale, init_w1, init_b1, init_w2, init_b2,
            init_indice_0, init_indice_1, init_un,
        ],
    )

    modele = helper.make_model(
        graphe,
        producer_name="lem-export-clash-residu",
        opset_imports=[helper.make_opsetid("", 17)],
    )
    # On renseigne la version d'IR explicitement et on valide.
    modele.ir_version = 9
    onnx.checker.check_model(modele)
    return modele


# ---------------------------------------------------------------------------
# 4. Vérification ONNX vs NumPy, avec un évaluateur pur-Python
# ---------------------------------------------------------------------------
def evaluer_onnx_sans_runtime(modele: onnx.ModelProto, x: np.ndarray) -> np.ndarray:
    """Évalue le graphe ONNX en NumPy, sans onnxruntime.

    Pourquoi pas onnxruntime ? Parce que vérifier l'export avec un moteur
    qui pourrait partager des bugs avec l'exporteur est une vérification
    faible. Ici, chaque opérateur du graphe est ré-implémenté en NumPy à
    partir des nœuds RÉELLEMENT présents dans le modèle exporté : on lit le
    graphe, on ne suppose pas sa composition.

    Cela vérifie aussi que le graphe contient bien les opérateurs attendus
    et dans le bon ordre — ce qu'un simple test de bout en bout ne dirait pas.
    """
    # Récupérer les tenseurs initiaux
    initiaux: dict[str, np.ndarray] = {}
    for t in modele.graph.initializer:
        initiaux[t.name] = numpy_helper.to_array(t).astype(np.float64)

    # Table des nœuds disponibles
    valeur: dict[str, np.ndarray] = {"x": np.asarray(x, dtype=np.float64)}
    noeuds_restants = list(modele.graph.node)
    operandes_attendues = set()

    def pret(n: onnx.NodeProto) -> bool:
        # Un opérande est disponible s'il est une valeur calculée OU un
        # tenseur initial du graphe. Oublier les initiaux bloquait tous les
        # nœuds consommant un poids — le vérificateur aurait accusé l'export
        # alors que c'est lui qui était faux.
        return all((i in valeur) or (i in initiaux) for i in n.input)

    # Résolution jusqu'à épuisement (le graphe est un DAG ordonné en pratique)
    while noeuds_restants:
        progress = False
        for n in list(noeuds_restants):
            if not pret(n):
                continue
            ins = [valeur[i] if i in valeur else initiaux[i] for i in n.input]
            op = n.op_type
            if op == "Sub":
                r = ins[0] - ins[1]
            elif op == "Div":
                r = ins[0] / ins[1]
            elif op == "MatMul":
                r = ins[0] @ ins[1]
            elif op == "Add":
                r = ins[0] + ins[1]
            elif op == "Tanh":
                r = np.tanh(ins[0])
            elif op == "Shape":
                r = np.asarray(ins[0].shape, dtype=np.int64)
            elif op == "Slice":
                # Les bornes sont des scalaires INT64 dans le graphe ; on les
                # caste explicitement, sinon Python refuse l'indice de tranche.
                debut = int(ins[1][0])
                fin = int(ins[2][0])
                r = ins[0][debut:fin]
            elif op == "Concat":
                axe = next((a.i for a in n.attribute if a.name == "axis"), 0)
                r = np.concatenate(ins, axis=axe)
            elif op == "Reshape":
                r = np.reshape(ins[0], tuple(int(v) for v in ins[1]))
            else:
                raise SystemExit(f"ERREUR : opérateur ONNX '{op}' non géré par le vérificateur")
            valeur[n.output[0]] = r
            noeuds_restants.remove(n)
            progress = True
            operandes_attendues.add(op)
        if not progress:
            manquants = [f"{n.op_type}({','.join(n.input)})" for n in noeuds_restants]
            raise SystemExit(f"ERREUR : graphe ONNX impossible à évaluer, nœuds bloqués : {manquants}")

    # Le graphe doit contenir la séquence complète attendue : un export
    # tronqué qui ne ferait que la couche 1 serait détecté ici.
    attendus = {"Sub", "Div", "MatMul", "Add", "Tanh", "Reshape"}
    if not attendus.issubset(operandes_attendues):
        raise SystemExit(
            f"ERREUR : opérateurs manquants dans le graphe exporté "
            f"(attendu {sorted(attendus)}, vu {sorted(operandes_attendues)})"
        )

    sortie = modele.graph.output[0].name
    return valeur[sortie].ravel()


# ---------------------------------------------------------------------------
# 5. Programme principal
# ---------------------------------------------------------------------------
def main() -> int:
    print("=" * 74)
    print("EXPORT DU MODELE RESIDUEL CLASH -> ONNX")
    print("=" * 74)

    m = charger_modele(JSON_SRC)
    print(f"source            : {JSON_SRC}")
    print(f"features ({m['n_entree']:2d})     : {m['features']}")
    print(f"architecture      : {m['n_entree']} -> {m['n_cachee']} ({m['activation']}) -> 1")
    print(f"paramètres        : {m['n_entree']*m['n_cachee'] + m['n_cachee'] + m['n_cachee'] + 1}")
    print()

    # --- construction -----------------------------------------------------
    modele = construire_onnx(m)
    ONNX_DST.parent.mkdir(parents=True, exist_ok=True)
    onnx.save(modele, str(ONNX_DST))
    taille = ONNX_DST.stat().st_size
    print(f"ONNX écrit        : {ONNX_DST}  ({taille} octets)")
    print(f"  opset           : {modele.opset_import[0].version}")
    print(f"  ir_version      : {modele.ir_version}")
    print(f"  entrée          : x  float32 [None, {m['n_entree']}]")
    print(f"  sortie          : eps float32 [None, 1]")
    print(f"  nœuds           : {len(modele.graph.node)}")
    print()

    # --- vérification -----------------------------------------------------
    rng = np.random.default_rng(GRAINE_TEST)
    # Domaine de test : on utilise l'ordre de grandeur réel des features
    # issues de CLASH, recalé sur scaler_mean/scale, plutôt que du bruit
    # uniforme qui sortirait du domaine du réseau et ne testerait rien.
    x_test = m["mean"] + m["scale"] * rng.normal(0.0, 1.0, size=(N_TEST, m["n_entree"]))
    x_test = np.asarray(x_test, dtype=np.float64)

    ref = inference_numpy(m, x_test)
    obtenu = evaluer_onnx_sans_runtime(modele, x_test.astype(np.float32))

    ecart = np.abs(ref - obtenu)
    ecart_max = float(ecart.max())
    i_max = int(np.argmax(ecart))

    print("VERIFICATION ONNX vs NUMPY")
    print(f"  n échantillons  : {N_TEST}")
    print(f"  écart max       : {ecart_max:.3e}")
    print(f"  écart moyen     : {ecart.mean():.3e}")
    print(f"  tolérance       : {TOLERANCE:.0e}")
    print(f"  pire cas        : x[{i_max}] ref={ref[i_max]:.10f} onnx={obtenu[i_max]:.10f}")
    print()

    # Contrôle de non-trivialité : une sortie constante passerait le test
    # d'égalité si les deux côté retournaient la même constante.
    if np.std(ref) < 1e-9:
        print(f"ECHEC : la sortie de référence est constante (std={np.std(ref):.3e})")
        print("        le test d'égalité ne prouverait rien. Modèle suspect.")
        return 2
    print(f"  dispersion sortie: std={np.std(ref):.4f}  min={ref.min():.4f}  max={ref.max():.4f}")
    print()

    # Contrôle de sensibilité : le réseau doit réagir à chaque entrée.
    # Un poids mort (colonne nulle) signifierait une feature jamais apprise.
    print("SENSIBILITE PAR FEATURE (variation de eps sur ±1 sigma de l'entrée)")
    for j, nom in enumerate(m["features"]):
        x_plus = x_test.copy(); x_plus[:, j] += m["scale"][j]
        x_moins = x_test.copy(); x_moins[:, j] -= m["scale"][j]
        d = float(np.mean(np.abs(inference_numpy(m, x_plus) - inference_numpy(m, x_moins))))
        marque = "  <-- POIDS MORT" if d < 1e-6 else ""
        print(f"  {nom:12s} : {d:.6f}{marque}")
    print()

    if ecart_max <= TOLERANCE:
        print(f"SUCCES : écart {ecart_max:.3e} <= {TOLERANCE:.0e}")
        print(f"  -> {ONNX_DST.name} est le reflet fidèle de clash_model_v2.json")
        return 0
    print(f"ECHEC : écart {ecart_max:.3e} > tolérance {TOLERANCE:.0e}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
