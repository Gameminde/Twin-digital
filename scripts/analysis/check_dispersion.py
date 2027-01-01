"""P01.2i: identify propagation on open water, then predict ideal mirrors."""
import argparse
import csv
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

from check_trajet import BLOC, K, OMEGA, RESEAUX, SONDES

Z = np.r_[SONDES - 80, SONDES]
FIT = np.arange(len(Z)) % 9 < 4
ORIGINE = 194.0


def profil_trajet(dossier, cas, longueur, attente):
    nom = cas if longueur == 384 else cas + "_376"
    zs, hauteurs, debits = [], [], []
    for reseau, offset in zip(RESEAUX, [-80, 0, longueur - 280] if cas == "mur" else [-80, 0]):
        fichier = dossier / f"t6_x128_e2_{nom}_mobile_{reseau}.csv"
        with fichier.open(encoding="utf-8", newline="") as f:
            titre = next(csv.reader(f, delimiter=";"))
            x = np.loadtxt(f, delimiter=";")
        z = SONDES + offset
        attendu = ["temps_s"]
        for pos in z:
            attendu.extend([f"eta_{pos}_m", f"q_{pos}_m2_s"])
        assert titre == attendu and x.shape == (2*BLOC, 19) and np.isfinite(x).all()
        np.testing.assert_array_equal(x[:, 0], attente + np.arange(2*BLOC)/32)
        bloc = x[BLOC:]
        projection = np.exp(-1j*OMEGA*bloc[:, 0]) @ bloc[:, 1:] * (2/BLOC)
        zs.extend(z)
        hauteurs.extend(projection[::2])
        debits.extend(projection[1::2])
    return np.array(zs), np.array(hauteurs), np.array(debits)


def base_propagation(z, p):
    return np.exp(p * np.outer(z - ORIGINE, [-1, 1]))


def ajuster_canal_ouvert(h):
    # Eliminate the two complex amplitudes analytically for each trial p.
    def residu(param):
        p = complex(*param)
        base = base_propagation(Z[FIT], p)
        ab = np.linalg.lstsq(base, h[FIT], rcond=None)[0]
        diff = base @ ab - h[FIT]
        return np.r_[diff.real, diff.imag] / np.linalg.norm(h[FIT])

    assert h.shape == Z.shape and np.linalg.norm(h[FIT]) > 1e-6
    fit = least_squares(residu, [0, K], bounds=([-.002, .95*K], [.002, 1.05*K]),
                        gtol=1e-12, ftol=1e-12, xtol=1e-12)
    assert fit.success and not fit.active_mask.any()
    assert np.linalg.matrix_rank(fit.jac) == 2
    return complex(*fit.x)


def prediction_miroir(z, p, incident, longueur):
    # No flux at the ideal wall: both surface amplitudes coincide there.
    retour = incident * np.exp(-2*p*(longueur - ORIGINE))
    base = base_propagation(z, p)
    return base @ [incident, retour], (1j*OMEGA/p) * (base @ [incident, -retour])


def tester_dispersion():
    p = .0002 + 1.002j*K
    a, b = .01*np.exp(.6j), .00025*np.exp(-.41j)
    h = base_propagation(Z, p) @ [a, b]
    for facteur in (1, -4):
        h[~FIT] *= facteur
        np.testing.assert_allclose(ajuster_canal_ouvert(h), p, rtol=0, atol=1e-11)
    for longueur in (376, 384):
        eta, q = prediction_miroir(np.array([longueur]), p, a, longueur)
        np.testing.assert_allclose(q, 0, atol=1e-12)
        np.testing.assert_allclose(eta, 2*a*np.exp(-p*(longueur-ORIGINE)), atol=1e-12)


def controler_miroirs(dossier, attente):
    def ecart(pred, vrai):
        return 100*np.linalg.norm(pred-vrai)/np.linalg.norm(vrai)

    _, h0, _ = profil_trajet(dossier, "ouvert", 384, attente)
    p0 = ajuster_canal_ouvert(h0)
    print(f"Attente {attente} s : alpha={p0.real:.8f}/m k={p0.imag:.9f} rad/m "
          f"dk={100*(p0.imag/K-1):+.4f} %")
    for longueur in (384, 376):
        z, h, q = profil_trajet(dossier, "ouvert", longueur, attente)
        zm, hm, qm = profil_trajet(dossier, "mur", longueur, attente)
        np.testing.assert_array_equal(z, Z)
        for mode, p in [("Airy", 1j*K), ("k seul", 1j*p0.imag),
                        ("alpha seul", p0.real+1j*K), ("canal", p0)]:
            base = base_propagation(z, p)
            ab = np.linalg.lstsq(base[FIT], h[FIT], rcond=None)[0]
            eta = base @ ab
            debit = (1j*OMEGA/p)*(base @ [ab[0], -ab[1]])
            # Transfer the 384 m open incident unchanged, including to the 376 m wall.
            incident = np.linalg.lstsq(base[FIT], h0[FIT], rcond=None)[0][0]
            pred_h, pred_q = prediction_miroir(zm, p, incident, longueur)
            e = [ecart(eta[~FIT], h[~FIT]), ecart(debit, q),
                 ecart(pred_h, hm), ecart(pred_q, qm)]
            print(f"{longueur} m {mode} : erreurs % ouvert (réserves, q), mur (eta, q) :",
                  ", ".join(f"{val:.3f}" for val in e))
            if mode != "canal":
                continue
            assert max(e) <= 5, "échec de la prédiction hors ajustement"
            for i, nom in enumerate(RESEAUX):
                sl = slice(9*i, 9*i+9)
                assert max(ecart(pred_h[sl],hm[sl]), ecart(pred_q[sl],qm[sl])) <= 5, nom
                print(f"  {nom} : {ecart(pred_h[sl],hm[sl]):.3f} / "
                      f"{ecart(pred_q[sl],qm[sl]):.3f} %")


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Les assertions sont requises.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trajet", type=Path)
    parser.add_argument("attente", type=Path)
    args = parser.parse_args()
    tester_dispersion()
    controler_miroirs(args.attente, 240)
    controler_miroirs(args.trajet, 120)
