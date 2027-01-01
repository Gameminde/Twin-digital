"""P01.2i: optional, offline audit of the Rust flume. No project data required."""
import argparse
import csv
from importlib.metadata import version
from pathlib import Path

import numpy as np
from deltares_wave_toolbox.cores.core_dispersion import disper
from deltares_wave_toolbox.cores.core_wave_decomposition import decompose_linear_ZS

T = 6.0
OMEGA = 2 * np.pi / T
BLOC = 1152
K = float(disper(np.array([OMEGA]), 10.0, 9.80665)[0])
KD = float(disper(np.array([OMEGA]), 10.0, 9.81)[0])
SONDES = np.array([208, 224, 240, 264, 212, 232, 248, 256, 272])
CAS = ("ouvert", "amont_court", "mur_amont_court", "ouvert_376", "mur", "mur_376")
PHASES = ("mobile", "fixe")
RESEAUX = ("amont", "historique", "proche")


def separer_deltares(t, eta, z, face, meme_k):
    # Deltares returns both signals at the first probe with g=9.81.
    # For the shared-k control only, make k_D * spacing_D = k_LEM * spacing.
    k = K if meme_k else KD
    positions = (z[:4] - z[0]) * k / KD
    signaux = decompose_linear_ZS(t, eta[:, :4], 10.0, positions, np.ones(4), detLim=0.8)
    phase = np.exp(1j * k * (face - z[0]) * np.array([-1, 1]))
    return np.array(signaux) @ np.exp(-1j * OMEGA * t) * (2 / BLOC) * phase


def mesurer_trajet(t, eta, debit, z, face):
    # SVD of the reference problem; neither q nor the last five probes enter the fit.
    def projection(y):
        return np.exp(-1j * OMEGA * t) @ y * (2 / BLOC)

    def relatif(y, pred):
        return np.linalg.norm(pred - y) / max(np.linalg.norm(y), 1e-6)

    old, h, q = projection(eta[:BLOC]), projection(eta[BLOC:]), projection(debit[BLOC:])
    base = np.exp(1j * K * np.outer(z - face, [-1, 1]))
    gram = base[:4].conj().T @ base[:4] / 4
    det = np.linalg.det(gram).real
    assert det >= 0.2
    ab = np.linalg.lstsq(base[:4], h[:4], rcond=None)[0]
    ajuste = base @ ab
    metriques = dict(determinant=det, residu=relatif(h[:4], ajuste[:4]),
                     prediction=relatif(h[4:], ajuste[4:]), derive=relatif(h, old))
    partage = separer_deltares(t, eta[BLOC:], z, face, True)
    np.testing.assert_allclose(partage, ab, rtol=0, atol=1e-10)
    natif = separer_deltares(t, eta[BLOC:], z, face, False)
    ecart_natif = None
    refus = []
    if abs(ab[0]) < 1e-6:
        refus.append("incident_faible")
    for key, motif in [("residu", "ajustement"), ("prediction", "prediction"), ("derive", "transitoire")]:
        if metriques[key] > .05:
            refus.append(motif)
    if not refus:
        a, b = ab
        assert abs(natif[0]) > 0
        ecart_natif = abs(abs(natif[1]/natif[0]) - abs(b/a))
        metriques.update(incident_re_m=a.real, incident_im_m=a.imag, retour_re_m=b.real,
                         retour_im_m=b.imag, kr=abs(b/a), phase_deg=np.angle(b/a, deg=True),
                         ecart_debit=relatif(q, (OMEGA/K) * (base @ [a, -b])))
    return metriques, refus, max(abs(partage-ab)), ecart_natif


def prediction_trajet(kr_loin, kr_milieu, face):
    # Effective reference = centroid of the four fit probes, not a new physical gauge.
    alpha = np.log(kr_milieu / kr_loin) / (2 * 80)
    return (alpha, kr_milieu * np.exp(2 * alpha * (face - 46 - 234)),
            kr_milieu * np.exp(2 * alpha * (face - 234)))


def tester_trajet():
    t = 156 + np.arange(BLOC) / 32
    for mur in [376, 384]:
        z = SONDES + mur - 280
        a, b = .01*np.exp(.42j), .007*np.exp(-.21j)
        phase = np.exp(1j * np.outer(t, [OMEGA]))
        incident = a * phase * np.exp(-1j*K*(z-mur))
        retour = b * phase * np.exp(1j*K*(z-mur))
        h = np.tile((incident+retour).real, (2, 1))
        q = np.tile((OMEGA/K)*(incident-retour).real, (2, 1))
        stats, refus, *_ = mesurer_trajet(t, h, q, z, mur)
        assert not refus and stats["ecart_debit"] < 1e-10
        np.testing.assert_allclose([stats["kr"], stats["phase_deg"]],
                                   [.7, np.degrees(-.63)], rtol=0, atol=1e-9)
        assert mesurer_trajet(t, h, -q, z, mur)[0]["ecart_debit"] > 1.99
        stats, refus, _, ecart = mesurer_trajet(t, h*0, q*0, z, mur)
        assert refus == ["incident_faible"] and "kr" not in stats and ecart is None
        h[:, 4] *= -1
        stats, refus, *_ = mesurer_trajet(t, h, q, z, mur)
        assert refus == ["prediction"] and "kr" not in stats
        for alpha in [0., .0002, -.0001]:
            r = .95 * np.exp(-2*alpha*(mur - np.array([154, 234, mur-46])))
            np.testing.assert_allclose(prediction_trajet(r[0], r[1], mur),
                                       [alpha, r[2], .95], rtol=0, atol=1e-12)


def verifier_trajet(dossier, ancien, attente=120):
    with (dossier / "synthese.csv").open(encoding="utf-8", newline="") as f:
        lignes = list(csv.DictReader(f, delimiter=";"))
    assert attente in (120, 240)
    assert len(lignes) == (30 if attente == 120 else 10)
    partage, natif, index = [], [], 0
    par_cas = {}
    for cas in CAS:
        if attente == 240 and "court" in cas:
            continue
        mur = cas.startswith("mur")
        face = 376 if cas.endswith("376") else 384
        large = 28 if "court" in cas else 56
        for phase in (PHASES if attente == 120 else ("mobile",)):
            mesures = {}
            par_cas[cas, phase] = mesures
            for nom in RESEAUX[:3 if mur else 2]:
                z = SONDES + {"amont": -80, "historique": 0, "proche": face-280}[nom]
                racine = "t6_x128_e2_" + cas
                ident = racine + "_" + phase + "_" + nom
                s = lignes[index]
                index += 1
                assert s["cas"] == ident
                fichier = dossier / (ident+".csv")
                if (attente == 120 and phase == "mobile" and nom == "historique"
                        and cas != "mur_amont_court"):
                    assert fichier.read_bytes() == (ancien/(racine+".csv")).read_bytes()
                with fichier.open(encoding="utf-8") as f:
                    titres = ["temps_s"]
                    for p in z:
                        titres.extend([f"eta_{p}_m", f"q_{p}_m2_s"])
                    assert f.readline().strip().split(";") == titres
                    x = np.loadtxt(f, delimiter=";")
                assert x.shape == (2*BLOC, 19) and np.isfinite(x).all()
                np.testing.assert_array_equal(x[:, 0], attente+np.arange(2*BLOC)/32)
                attendu = dict(k_rad_m=K, periode_s=6, dz_m=2, miroir=int(mur), longueur_m=face,
                               pas=attente*32+2*BLOC, amont_m=large, aval_m=0 if mur else 2*np.pi/K,
                               initial_m3=2560*face)
                for key, val in attendu.items():
                    np.testing.assert_allclose(float(s[key]), val, rtol=0, atol=1e-8)
                if mur:
                    assert float(s["nord_m3"]) == 0
                delta = sum(float(s[k]) for k in ["final_m3", "sud_m3", "nord_m3"])
                delta -= sum(float(s[k]) for k in ["initial_m3", "source_m3", "eponge_m3"])
                assert abs(delta) <= float(s["defaut_max_m3"]) + 1e-9 <= .010000001
                stats, refus, ds, dn = mesurer_trajet(x[BLOC:,0], x[:,1::2], x[:,2::2], z, face)
                partage.append(ds)
                if dn is not None:
                    natif.append(dn)
                for key, val in stats.items():
                    np.testing.assert_allclose(float(s[key]), val, rtol=0, atol=1e-8)
                if refus:
                    assert not any(s[k] for k in ("kr", "phase_deg", "ecart_debit",
                        "incident_re_m", "incident_im_m", "retour_re_m", "retour_im_m"))
                else:
                    if stats["ecart_debit"] > .05:
                        refus.append("debit")
                    if mur:
                        if abs(stats["kr"]-1) > .05:
                            refus.append("amplitude_mur")
                        if abs(stats["phase_deg"]) > 5:
                            refus.append("phase_mur")
                    elif stats["kr"] > .05:
                        refus.append("retour")
                    a = complex(stats["incident_re_m"], stats["incident_im_m"])
                    if abs(abs(a)/.01-1) > .05:
                        refus.append("incident")
                    if stats["ecart_debit"] <= .05:
                        mesures[nom] = (abs(a), stats["kr"], stats["phase_deg"])
                assert s["controle"] == ("|".join(refus) or "ok"), ident
    assert len(natif) == index == len(lignes), "séparation inexploitable sur un réseau du banc"
    print(f"Deltares {version('deltares-wave-toolbox')}, {attente} s, {index} réseaux : "
          f"écart max commun {max(partage):.3g} m, natif {100*max(natif):.5f} point de Kr.")
    for (cas, phase), mesures in par_cas.items():
        print(cas, phase, end=" : ")
        for net in RESEAUX:
            if net in mesures:
                a, r, phi = mesures[net]
                print(f"{net} {a*1000:.3f} mm / {100*r:.3f} % / {phi:.2f}°", end=" ; ")
        if len(mesures) == 3:
            face = 376 if cas.endswith("376") else 384
            alpha, proche, limite = prediction_trajet(mesures["amont"][1], mesures["historique"][1], face)
            erreur = 100*(proche-mesures["proche"][1])
            print(f"alpha={alpha:.6g}/m, proche prédit={100*proche:.3f} %, "
                  f"écart={erreur:+.3f} pt, face extrapolée={100*limite:.3f} %", end="")
        print()
    return par_cas


def verifier_attente(initial, tardif):
    for key, reseaux in tardif.items():
        ecarts = []
        for net, (a, r, phi) in reseaux.items():
            a0, r0, phi0 = initial[key][net]
            dphi = (phi-phi0+180) % 360 - 180
            ecarts.append(f"{net}: {1000*(a-a0):+.4f} mm, {100*(r-r0):+.3f} pt, {dphi:+.3f}°")
        print(key[0], "240 s - 120 s :", "; ".join(ecarts))


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Ne pas désactiver les assertions du vérificateur.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trajet", type=Path)
    parser.add_argument("fin", type=Path)
    parser.add_argument("attente", type=Path, nargs="?")
    args = parser.parse_args()
    tester_trajet()
    initial = verifier_trajet(args.trajet, args.fin)
    if args.attente:
        verifier_attente(initial, verifier_trajet(args.attente, args.fin, 240))
