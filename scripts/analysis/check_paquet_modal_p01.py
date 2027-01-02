"""Lot 2h : contrôles indépendants du paquet transversal de Rust."""
import argparse
import csv
from pathlib import Path

import numpy as np

from check_echanges_p01 import D, G, exiger, lire
from check_impedance_p01 import C0, Guide, pulsation2, symbole

NX, NZ, DX, H = 8, 192, 8., 2.
B, L, DT = NX*DX, NZ*H, 1/16
Z = np.array([177, 193, 209, 233, 181, 201, 217, 225, 241])
TEMPS = DT*np.arange(1, 3841)
SX = symbole(np.pi/B, DX)
FACTEUR = 1025*G*B/2
A2 = pulsation2(SX**2)
GUIDE = Guide(SX, np.sqrt(A2), np.sqrt(pulsation2(SX**2+(7/(3*H))**2)-A2))


def valider_sortie(dossier, sortie):
    with (dossier / "canal.csv").open(encoding="utf-8", newline="") as f:
        meta, = csv.DictReader(f, delimiter=";")
    exiger(meta["modele"] == "lem.p01.ms92.lineaire.faces4.milieu.v1"
           and meta["statut"] == "[NV]" and meta["sortie"] == sortie, "identité du banc")
    for champ, valeur in zip(("nx", "nz", "dx_m", "dz_m", "profondeur_m", "dt_s", "indice"),
                             (NX, NZ, DX, H, D, DT, 1)):
        exiger(float(meta[champ]) == valeur, champ)
    depot = lire(dossier, "poids.csv")
    np.testing.assert_array_equal(depot["z_m"], 2*np.arange(NZ)+1)
    angles = np.arange(NZ)*np.pi/NZ
    modes = np.sqrt(2/NZ)*np.cos(np.outer(np.arange(NZ)+.5, angles))
    modes[:, 0] /= np.sqrt(2)
    p = modes @ (modes[0]*GUIDE.filtre(angles))
    np.testing.assert_allclose(depot["poids"], p, atol=1e-12, rtol=0)
    print(f"{sortie}, 99 % du dépôt absolu sur {2*(1+np.searchsorted(np.cumsum(abs(p)),.99*sum(abs(p))))} m")


def bilan_ports(dossier, mur):
    b = lire(dossier, "bilans.csv")
    np.testing.assert_array_equal(b["temps_s"], TEMPS)
    t = TEMPS-DT/2
    f = .12*np.exp(-.5*((t-36)/8)**2)*np.cos(2*np.pi*(t-36)/6)
    np.testing.assert_allclose(b["commande_m2_s"], f, atol=1e-14, rtol=0)
    exiger(np.min(b["energie_j"]) >= 0 and np.max(abs(b["volume_m3"])) < 1e-7, "masse ou énergie")
    exiger(np.all((b["residu_relatif"] >= 0) & (b["residu_relatif"] <= 1e-11)), "résolution")
    travail = np.cumsum(FACTEUR*DT*f*b["e0_m"])
    residu = b["energie_j"]+b["stock0_j"]+b["stock1_j"]-travail
    exiger(max(abs(residu)) < 1e-4, "travail cumulé")
    nu, poids = GUIDE.oscillateurs(1536)
    facteur = 1/(1-.5j*DT*nu)
    for j in (0, 1):
        q, stock = b[f"q{j}_m2_s"], b[f"stock{j}_j"]
        exiger(np.min(stock) >= -1e-7, "stock négatif")
        if mur and j == 1:
            exiger(np.all(q == 0) and np.all(stock == 0), "fuite au miroir")
            continue
        etat = np.zeros_like(facteur)
        debit, energie = np.empty_like(q), np.empty_like(q)
        for i, e in enumerate(b[f"e{j}_m"]):
            milieu = facteur*(etat+.5*DT*e)
            etat = 2*milieu-etat
            debit[i] = poids @ milieu.real
            energie[i] = .5*FACTEUR*(poids @ abs(etat)**2)
        np.testing.assert_allclose(q+(f if j == 0 else 0), debit, rtol=0, atol=1e-10)
        np.testing.assert_allclose(stock, energie, rtol=0, atol=1e-4)
    print(f"Volume max={max(abs(b['volume_m3'])):.3e} m³ ; résidu max={max(abs(residu)):.3e} J ; "
          f"apport={travail[-1]:.6f} J ; énergie finale={b['energie_j'][-1]:.6e} J")
    return f


def sondes(dossier):
    a = lire(dossier, "sondes.csv")
    np.testing.assert_array_equal(a["temps_s"], np.repeat(TEMPS, NX*len(Z)))
    np.testing.assert_array_equal(a["z_m"], np.tile(np.repeat(Z, NX), len(TEMPS)))
    x = DX*(np.arange(NX)+.5)
    np.testing.assert_array_equal(a["x_m"], np.tile(x, len(TEMPS)*len(Z)))
    phi = np.cos(np.pi*x/B)
    champs = []
    for nom in ("eta_m", "qz_face_plus_m2_s"):
        brut = a[nom].reshape(len(TEMPS), len(Z), NX)
        coeff = brut @ phi/(phi @ phi)
        exiger(np.max(abs(brut-coeff[:, :, None]*phi)) < 1e-10, "fuite intermodale")
        champs.append(coeff)
    return champs


def nu(k):
    return np.sqrt(pulsation2(SX**2+symbole(k, H)**2))


def propagation(omega, airy):
    exiger(0 < omega*DT < np.pi and
           omega**2 > G*(np.pi/B)*np.tanh(np.pi*D/B) and
           2/DT*np.tan(omega*DT/2) > GUIDE.coupure, "raie non propagative")
    lo, hi = 0., 1.
    for _ in range(60):
        k = (lo+hi)/2
        radial = np.hypot(k, np.pi/B)
        w = np.sqrt(G*radial*np.tanh(D*radial)) if airy else 2/DT*np.arctan(DT*nu(k)/2)
        if w < omega:
            lo = k
        else:
            hi = k
    exiger(0 < lo < hi < 1., "raie non propagative")
    return hi


def coefficient(temps, signal, w):
    return (2/len(temps))*np.exp(-1j*w*temps) @ signal


def incident_prevu(w, k, commande):
    v = (nu(k+1e-6)-nu(k-1e-6))/2e-6
    alpha = GUIDE.filtre(k*H)*np.cos(k*H/2)/v
    y = GUIDE.admittance(1j*nu(k))
    return commande*alpha*np.exp(-1j*k*L)/((1+y/y.conjugate())*np.cos(w*DT/2))


def separer(eta, q, k, w, airy):
    base = np.exp(1j*np.outer(Z-L, [-k, k]))
    det = np.linalg.det(base[:4].conj().T @ base[:4]/4).real
    exiger(det >= .2, "géométrie de sondes")
    a, b = np.linalg.lstsq(base[:4], eta[:4], rcond=None)[0]
    exiger(abs(a) >= 1e-6, "incident non identifiable")
    ecart = eta-base @ [a, b]
    for s in (slice(4), slice(4, None)):
        exiger(np.linalg.norm(ecart[s]) <= .05*np.linalg.norm(eta[s]), "résidu ou réserve")
    # Le CSV associe chaque centre à la face suivante, un demi-pas spatial plus loin.
    face = np.exp(1j*np.outer(Z+H/2-L, [-k, k]))
    rapport = w*k/(k*k+(np.pi/B)**2) if airy else nu(k)*symbole(k, H)/(SX**2+symbole(k, H)**2)
    exiger(np.linalg.norm(q-rapport*(face @ [a, -b])) <= .05*np.linalg.norm(q), "débit longitudinal")
    return a, b/a


def mesurer_paquet(dossier, sortie):
    mur = sortie == "mur"
    valider_sortie(dossier, sortie)
    f = bilan_ports(dossier, mur)
    h, q = sondes(dossier)
    lignes = []
    for i in range(35, 44):
        w = 2*np.pi*i/240
        eta = coefficient(TEMPS, h, w)
        debit = coefficient(TEMPS, q, w)
        k = propagation(w, False)
        attendu = incident_prevu(w, k, coefficient(TEMPS-DT/2, f, w))
        a, r = separer(eta, debit, k, w, False)
        _, ra = separer(eta, debit, propagation(w, True), w, True)
        print(f"{i} A={1000*abs(a):.5f} mm ; écart complexe={100*abs(a/attendu-1):.5f} % ; "
              f"Kr grille={100*abs(r):.6f} % ({np.angle(r, deg=True):.3f}°) ; "
              f"Airy={100*abs(ra):.6f} % ({np.angle(ra, deg=True):.3f}°)")
        exiger(abs(a/attendu-1) <= .05, "incident complexe")
        for retour in (r, ra):
            if mur:
                exiger(abs(abs(retour)-1) <= .05 and abs(np.angle(retour, deg=True)) <= 5, "miroir")
            else:
                exiger(abs(retour) <= .05, "réflexion parasite")
        lignes.append((a, r))
    return np.array(lignes), h


def trajet(ouvert, mur):
    # Retard de groupe à la porteuse sur les cotes, pas sur la position
    # de la crête. La différence des deux essais isole le premier retour.
    w = 2*np.pi/6
    dw = 2*np.pi/240/4

    def retard(h):
        avant = coefficient(TEMPS, h, w-dw)
        apres = coefficient(TEMPS, h, w+dw)
        exiger(min(abs(avant)) > 1e-6 and min(abs(apres)) > 1e-6, "paquet non identifiable")
        return -np.angle(apres/avant)/(2*dw)

    aller, retour = retard(ouvert), retard(mur-ouvert)
    exiger(np.all((aller > 0) & (retour > aller) & (retour < np.pi/(2*dw))), "temps de vol")
    vitesse = 2*(L-Z)/(retour-aller)
    for airy in (False, True):
        theorie = 2e-6/(propagation(w+1e-6, airy)-propagation(w-1e-6, airy))
        exiger(max(abs(vitesse/theorie-1)) <= .05, "vitesse normale du paquet")
        print(f"{'Airy' if airy else 'Grille'} : {theorie:.6f} m/s")
    print(f"z={Z[0]} m : aller {aller[0]:.4f} s, retour {retour[0]:.4f} s ; "
          f"vitesse mesurée {min(vitesse):.6f} à {max(vitesse):.6f} m/s")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ouvert", type=Path)
    parser.add_argument("mur", type=Path)
    args = parser.parse_args()
    ouvert, incident = mesurer_paquet(args.ouvert, "ouvert")
    mur, reflechi = mesurer_paquet(args.mur, "mur")
    exiger(max(abs(mur[:, 0]/ouvert[:, 0]-1)) <= .05, "réémission ou variation de l'incident")
    trajet(incident, reflechi)
    print("Paquet 2h : contrôles terminés [NV].")
