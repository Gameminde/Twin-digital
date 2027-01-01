"""Contrôle hors application de l'exemple miroir_p01. NumPy seulement."""
import argparse
import csv
from pathlib import Path

import numpy as np

G, D, RHO = 9.80665, 10.0, 1025.0
DX, DZ, DT = 3.5, 2.0, 1 / 16
LX, LZ = 21.0, 384.0
X = np.arange(DX / 2, LX, DX)
Z = np.array([61, 107, 149, 193, 221, 257, 279, 307, 343, 369, 87, 177, 241, 383])
T = np.arange(0.0, 72.01, 0.25)
AJUSTEMENT = 10
MODES = np.arange(8, 25)
K = MODES * np.pi / LZ
POIDS = np.exp(-0.5 * ((MODES - 16) / 2.5) ** 2)
AMPLITUDE = 0.01 * POIDS / POIDS.sum()
MOYENNE = 0.001


def verifier(condition, raison):
    if not condition:
        raise ValueError(raison)


def lire(dossier, nom):
    with (dossier / nom).open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter=";"))


def colonne(lignes, cle):
    valeurs = np.array([float(ligne[cle]) for ligne in lignes])
    verifier(np.isfinite(valeurs).all(), f"{cle} non fini")
    return valeurs


def symbole(k, h):
    s = 2 * np.sin(k * h / 2)
    return s * (1 + s**2 / 24) / h


def polynomes(y, loi):
    if loi == "ms92":
        return 1 + y / 15, 1 + 0.4 * y
    if loi == "pade22":
        return 1 + y / 9 + y**2 / 945, 1 + 4 * y / 9 + y**2 / 63
    raise ValueError("loi inconnue")


def pulsation(l, loi):
    n, den = polynomes(D**2 * l, loi)
    omega = np.sqrt(G * D * l * n / den)
    return omega, 2 * np.arctan(omega * DT / 2) / DT


def reference(loi):
    # Solution modale aux instants exacts de sortie, aucun pas de temps réintégré.
    forme = (len(T), len(Z), len(X))
    eta = np.full(forme, MOYENNE)
    p, q = np.zeros(forme), np.zeros(forme)
    energie = MOYENNE**2
    modes = [(0.0, k, 2 * a, k * 151) for k, a in zip(K, AMPLITUDE)]
    modes.append((np.pi / LX, 11 * np.pi / LZ, 0.003, -0.7))
    for kx, kz, amplitude, phase in modes:
        sx, sz = symbole(kx, DX), symbole(kz, DZ)
        l = sx**2 + sz**2
        omega, w = pulsation(l, loi)
        angle = (w * T + phase)[:, None, None]
        cx = np.cos(kx * X)
        cz = np.cos(kz * Z[:, None])
        eta += amplitude * np.cos(angle) * cx * cz
        debit = amplitude * np.sin(angle) * omega / l
        p += debit * sx * np.sin(kx * (X + DX / 2)) * cz
        q += debit * sz * cx * np.sin(kz * (Z[:, None] + DZ / 2))
        # Orthogonalité des cosinus dans la cuve, y compris la composante constante.
        energie += amplitude**2 * polynomes(D**2 * l, loi)[0] / (4 if kx else 2)
    return (eta, p, q), RHO * G * LX * LZ * energie / 2


def verifier_bilans(dossier, e0, loi):
    inv = lire(dossier, "inversion.csv")
    verifier(len(inv) == 1 and inv[0]["modele"] == f"lem.p01.{loi}.lineaire.faces4.milieu.v1"
             and inv[0]["provenance"] == "[NV]", "mauvais modèle ou export incomplet")
    for cle, seuil in [("ecart_eta_m", 1e-9), ("ecart_debit_m2_s", 1e-8)]:
        valeur = colonne(inv, cle)[0]
        verifier(0 <= valeur <= seuil, f"inversion : {cle}")
        print(f"Inversion {cle} : {valeur:.5e}")
    b = lire(dossier, "bilans.csv")
    t = np.arange(1153) * DT
    verifier([r["sens"] for r in b] == ["aller"] * len(t) + ["inverse"] * len(t),
             "séquences absentes ou incomplètes")
    np.testing.assert_array_equal(colonne(b, "temps_s"), np.tile(t, 2))
    volume = colonne(b, "volume_m3")
    energie = colonne(b, "energie_j")
    residu = colonne(b, "residu_relatif")
    iterations = colonne(b, "iterations")
    dv = np.max(np.abs(volume - MOYENNE * LX * LZ))
    de = np.max(np.abs(energie / e0 - 1))
    derive = np.max(np.abs(energie / energie[0] - 1))
    print(f"Énergie attendue {e0:.8f} J, écart relatif max {de:.5e}, dérive {derive:.5e}")
    print(f"Écart de volume {dv:.5e} m³, résidu {residu.max():.5e}, "
          f"itérations max {iterations.max():.0f}")
    verifier(dv < 1e-9 and max(de, derive) < 1e-8, "volume ou énergie")
    verifier(np.all((0 <= residu) & (residu <= 1e-11)), "résidu du système")
    verifier(np.all((iterations >= 0) & (iterations <= 1024))
             and np.array_equal(iterations == 0, colonne(b, "temps_s") == 0), "itérations")


def verifier_champ(dossier, champs):
    lignes = lire(dossier, "sondes.csv")
    for cle, grille in zip(["temps_s", "z_m", "x_m"], np.meshgrid(T, Z, X, indexing="ij")):
        np.testing.assert_array_equal(colonne(lignes, cle), grille.ravel())
    eta = None
    for cle, valeur in zip(["eta_m", "p_face_x_m2_s", "q_face_z_m2_s"], champs):
        champ = colonne(lignes, cle).reshape(valeur.shape)
        ecart = np.max(np.abs(champ - valeur))
        print(f"{cle}, écart maximal : {ecart:.5e}")
        verifier(ecart < (1e-9 if cle == "eta_m" else 1e-8), f"champ : {cle}")
        if cle == "eta_m":
            eta = champ.mean(axis=2)
        if cle == "p_face_x_m2_s":
            verifier(np.all(champ[:, :, -1] == 0), "fuite au mur +X")
        if cle == "q_face_z_m2_s":
            verifier(np.all(champ[:, -1, :] == 0), "fuite au mur +Z")
    return eta


def separer(eta, w):
    # Deux amplitudes complexes libres par raie, et un niveau moyen inconnu.
    # Pas d'hypothèse sur Kr, la phase, l'amplitude ou le débit au mur.
    base = np.exp(1j * (T[:, None, None] * np.tile(w, 2)
                        + (Z[None, :, None] - LZ) * np.r_[-K, K]))
    matrice = np.concatenate((np.ones((*eta.shape, 1)), base.real, -base.imag), axis=2)
    a = matrice[:, :AJUSTEMENT].reshape(-1, matrice.shape[2])
    coef, _, rang, s = np.linalg.lstsq(a, eta[:, :AJUSTEMENT].ravel(), rcond=None)
    verifier(rang == a.shape[1] and s[0] / s[-1] < 30, "séparation mal conditionnée")
    erreur = np.max(np.abs((matrice @ coef - eta)[:, AJUSTEMENT:]))
    verifier(erreur < 1e-9, "échec aux quatre lignes réservées")
    re, im = np.split(coef[1:], 2)
    incident, retour = np.split(re + 1j * im, 2)
    verifier(np.all(np.abs(incident) > 1e-6), "incident trop faible")
    return incident, retour / incident, erreur, s[0] / s[-1]


def verifier_miroir(eta, loi):
    _, w = pulsation(symbole(K, DZ)**2, loi)
    # Témoin non symétrique : ne pas confondre une convention inversée avec un miroir.
    u = w * T[:, None, None] + 0.35
    v = (Z[:, None] - LZ) * K
    temoin = 0.002 + (np.cos(u - v) + 0.6 * np.cos(u + v + 0.4)) @ AMPLITUDE
    _, partiel, _, _ = separer(temoin, w)
    np.testing.assert_allclose(partiel, 0.6 * np.exp(0.4j), rtol=0, atol=1e-9)
    incident, r, erreur, condition = separer(eta, w)
    da = np.max(np.abs(np.abs(incident) / AMPLITUDE - 1))
    dr = np.max(np.abs(np.abs(r) - 1))
    dp = np.max(np.abs(np.angle(r, deg=True)))
    print(f"Condition {condition:.4f}, écart réservé {erreur:.5e} m")
    print(f"17 raies : erreur relative incident {da:.5e}, |Kr - 1| {dr:.5e}, "
          f"phase au mur {dp:.5e}°")
    print(f"Raie centrale : T modèle {2*np.pi/w[8]:.8f} s, "
          f"T Airy {2*np.pi/np.sqrt(G*K[8]*np.tanh(D*K[8])):.8f} s")
    verifier(max(da, dr) < 1e-5 and dp < 1e-3, "amplitude ou phase au mur")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dossier", type=Path)
    parser.add_argument("loi", nargs="?", choices=["ms92", "pade22"], default="ms92")
    args = parser.parse_args()
    champs, energie = reference(args.loi)
    verifier_bilans(args.dossier, energie, args.loi)
    verifier_miroir(verifier_champ(args.dossier, champs), args.loi)
