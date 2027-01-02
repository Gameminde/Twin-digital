"""Banc normal MS92 à 6 s : contrôles hors solveur, sans ajustement de la charge."""
import argparse
import csv
from pathlib import Path

import numpy as np

G, D, T, DT = 9.80665, 10., 6., 1 / 32
Z = np.array([208, 224, 240, 264, 212, 232, 248, 256, 272])
W = 2 * np.pi / T


def exiger(ok, message):
    if not ok:
        raise ValueError(message)


def nombre_onde(airy):
    gauche, droite = 0., 1.
    for _ in range(60):
        k = (gauche + droite) / 2
        if airy:
            pulsation = np.sqrt(G * k * np.tanh(k * D))
        else:
            s = (9 * np.sin(k) / 8 - np.sin(3 * k) / 24)**2
            omega = np.sqrt(G * D * s * (1 + D**2*s/15) / (1 + 0.4*D**2*s))
            pulsation = 2 / DT * np.arctan(omega * DT / 2)
        if pulsation < W:
            gauche = k
        else:
            droite = k
    return droite


def lire(dossier, nom):
    a = np.genfromtxt(dossier / nom, delimiter=";", names=True, encoding="utf-8")
    exiger(all(np.isfinite(a[c]).all() for c in a.dtype.names), f"valeurs non finies : {nom}")
    return a


def prevision_harmonique(longueur, meta):
    """Réponse exacte de la cuve finie par cosinus, deux entrées indépendantes."""
    h, n = 2., longueur // 2
    z = (np.arange(n) + .5) * h
    angles = np.arange(n) * np.pi / n
    modes = np.sqrt(2/n) * np.cos(np.outer(z/h, angles))
    modes[:, 0] /= np.sqrt(2)
    lam = ((9*np.sin(angles/2)/4 - np.sin(3*angles/2)/12)/h)**2
    num, den = 1 + D**2*lam/15, 1 + .4*D**2*lam
    omega = 2/DT*np.tan(W*DT/2)
    transfert = 1j*omega*den / (G*D*lam*num - omega**2*den)
    eta = (modes * transfert) @ modes[[0, -1]].T / h
    effort = (modes[[0, -1]] * num) @ modes.T @ eta
    k = nombre_onde(False)
    base = np.exp(1j*np.outer(z-longueur, [-k, k]))
    centre = (z > 128) & (z < 272)
    ab = np.linalg.lstsq(base[centre], eta[centre], rcond=None)[0]
    # Commande fictive : amplitude unité, retour nul, sans lire les sondes.
    injections = np.linalg.solve(ab, [1, 0])
    y = -injections[1] / (effort @ injections)[1]
    np.testing.assert_allclose([float(meta["admittance_m_s"]), float(meta["capacite_m"])],
                               [y.real, y.imag/omega], rtol=1e-7, atol=0)
    np.testing.assert_allclose(complex(float(meta["gain_re_m_s"]), float(meta["gain_im_m_s"])),
                               (injections[0]+y*(effort @ injections)[0])
                               * np.exp(-1j*k*longueur)*np.cos(W*DT/2), rtol=1e-7)
    a, b = ab @ np.linalg.solve(np.eye(2)+np.sqrt(G*D)*effort, [1, 0])
    return b/a


def bilans(dossier, cas):
    b = lire(dossier, "bilans.csv")
    np.testing.assert_array_equal(b["temps_s"], DT*np.arange(1, 312*32+1))
    exiger(np.all((b["residu_relatif"] >= 0) & (b["residu_relatif"] <= 1e-11)), "résolution")
    exiger(np.all(b["energie_j"] >= 0), "énergie")
    dv = np.diff(b["volume_m3"], prepend=0) + b["amont_m3"] + b["aval_m3"]
    de = np.diff(b["energie_j"], prepend=0) + b["amont_j"] + b["aval_j"]
    exiger(np.max(np.abs(dv)) <= 0.01, "volume par pas")
    exiger(np.max(np.abs(np.cumsum(dv))) < 1e-7, "volume cumulé")
    exiger(np.max(np.abs(np.cumsum(de))) < 1e-4, "énergie cumulée")
    for cote in ("amont", "aval"):
        stock = b[f"stock_{cote}_j"]
        pertes = b[f"absorption_{cote}_j"]
        apport = b["commande_j"] if cote == "amont" else 0.
        exiger(np.min(np.cumsum(stock)) >= -1e-7 and np.min(pertes) >= 0, "passivité")
        exiger(np.max(np.abs(b[f"defaut_{cote}_m2_s"])) < 1e-10, "loi du port")
        exiger(np.max(np.abs(b[f"{cote}_j"] + apport - pertes - stock)) < 1e-7, "travail")
    if cas == "mur":
        exiger(np.all(b["aval_m3"] == 0) and np.all(b["aval_j"] == 0), "fuite au miroir")
    print(f"Max cumulés : {max(abs(np.cumsum(dv))):.3e} m³ ; {max(abs(np.cumsum(de))):.3e} J")


def separation(k, longueur, eta, debit, t, cas, reference, temoin):
    base = np.exp(1j * (Z[:, None] - longueur) * np.array([-k, k]))
    det = np.linalg.det(base[:4].conj().T @ base[:4] / 4).real
    exiger(det >= .2, "géométrie de sondes")
    phase = 2 / 1152 * np.exp(-1j * W * t)
    avant = phase[:1152] @ eta[:1152]
    h = phase[1152:] @ eta[1152:]
    q = phase[1152:] @ debit[1152:]
    # Les cotes sont à z-1 et z+1, les débits à z. Moyenne symétrique,
    # même transfert cos(k Δz/2) dans l'opérateur d'observation du modèle.
    observation = np.cos(k) * base
    a, b = np.linalg.lstsq(observation[:4], h[:4], rcond=None)[0]
    exiger(abs(a) >= 1e-6, "incident non identifiable")
    prediction = observation @ [a, b]

    def erreur(x, y):
        exiger(np.linalg.norm(x) > 0, "mesure nulle")
        return np.linalg.norm(x-y) / np.linalg.norm(x)

    erreurs = [erreur(h[:4], prediction[:4]), erreur(h[4:], prediction[4:]), erreur(h, avant)]
    exiger(max(erreurs) <= .05, f"séparation refusée : {erreurs}")
    eq = erreur(q, W/k * (base @ [a, -b]))
    kr = abs(b/a)
    angle = np.angle(b/a, deg=True)
    print(f"{t[0]:.0f}s {reference} : A={1000*abs(a):.6f} mm Kr={100*kr:.6f} %"
          f" phase={angle:.4f}° réservé={100*erreurs[1]:.4f} % débit={100*eq:.4f} %")
    exiger(eq <= .05 and abs(abs(a)/.01-1) <= .05, "débit ou amplitude")
    if cas == "mur":
        exiger(abs(kr-1) <= .05 and abs(angle) <= 5, "miroir")
    elif cas == "longue":
        exiger(kr > .5, "retour parasite du témoin non détecté")
        if reference == "grille" and t[0] == 240:
            exiger(abs(b/a - temoin) < .01, "témoin hors prédiction")
    else:
        exiger(kr <= .05, "retour parasite")


def controler(dossier):
    with (dossier / "canal.csv").open(encoding="utf-8", newline="") as f:
        meta, = csv.DictReader(f, delimiter=";")
    longueur, cas = int(meta["longueur_m"]), meta["cas"]
    exiger(longueur in (376, 384) and cas in ("longue", "mur", "accord"), "cas")
    exiger(meta["modele"] == "lem.p01.ms92.lineaire.faces4.milieu.v1"
           and meta["statut"] == "[NV]", "identité")
    print(longueur, cas)
    temoin = prevision_harmonique(longueur, meta)
    print(f"Retour prédit sans mémoire : {100*abs(temoin):.5f} %, {np.angle(temoin, deg=True):.4f}°")
    bilans(dossier, cas)
    a = lire(dossier, "sondes.csv")
    temps = np.r_[120:192:DT, 240:312:DT]
    np.testing.assert_array_equal(a["temps_s"], np.repeat(temps, len(Z)))
    np.testing.assert_array_equal(a["z_m"], np.tile(Z, len(temps)))
    eta = ((a["eta_gauche_m"] + a["eta_droite_m"])/2).reshape(-1, len(Z))
    q = a["q_m2_s"].reshape(eta.shape)
    for i in [0, 2304]:
        bloc = slice(i, i+2304)
        for nom in ["airy", "grille"]:
            separation(nombre_onde(nom == "airy"), longueur, eta[bloc], q[bloc], temps[bloc], cas, nom, temoin)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dossiers", nargs="+", type=Path)
    for dossier in parser.parse_args().dossiers:
        controler(dossier)
