"""Canal réparti MS92, deux raies simultanées, deux longueurs et deux sorties."""
import argparse
import csv
from pathlib import Path

import numpy as np

import check_echanges_p01 as banc
from check_echanges_p01 import D, DT, G, exiger

RAIES = {6: (.008, 0.), 8: (.006, 60.)}
BLOC = int(48/DT)
LARGEUR = 256.
FACTEUR = 1025*G*LARGEUR


def programme(lignes):
    exiger(len(lignes) == len(RAIES), "deux raies requises")
    cas = lignes[0]["cas"]
    longueur = int(lignes[0]["longueur_m"])
    exiger(cas in ("reparti6+8", "miroir6+8") and longueur in (376, 384), "cas composé")
    for meta, (periode, (amplitude, phase)) in zip(lignes, RAIES.items()):
        for cle in ("cas", "longueur_m", "celerite_m_s", "relaxation_s"):
            exiger(meta[cle] == lignes[0][cle], f"canal incohérent : {cle}")
        exiger(meta["modele"] == "lem.p01.ms92.lineaire.faces4.milieu.v1"
               and meta["statut"] == "[NV]", "identité")
        exiger((float(meta["periode_s"]), float(meta["amplitude_m"]), float(meta["phase_deg"]))
               == (periode, amplitude, phase), "commande composée inattendue")
    return longueur, cas


def direct(periode):
    amplitude, phase = RAIES[periode]
    return amplitude*np.exp(1j*np.deg2rad(phase))


def spectre(t, signal):
    """Amplitudes crêtes complexes, origine des phases à t=0. Conserver aussi le continu."""
    exiger(len(t) == BLOC and np.all(np.diff(t) == DT), "bloc spectral incomplet")
    base = np.exp(2j*np.pi*np.outer(t, 1/np.array(list(RAIES))))
    raies = (2/BLOC)*base.conj().T @ signal
    return raies, signal - (base @ raies).real


def prevoir_variations(z, longueur, t, previsions):
    # L'enveloppe transitoire d'une composante peut contaminer l'autre.
    champ = np.zeros((len(t), len(z)))
    for periode, prevision in previsions.items():
        k = banc.nombre_onde(False, periode)
        env = banc.enveloppe(z, longueur, periode, t[:, None], prevision)
        porteuse = direct(periode)*np.exp(2j*np.pi*t[:, None]/periode)
        champ += np.cos(k)*(porteuse*env).real
    avant, _ = spectre(t[:BLOC], champ[:BLOC])
    apres, _ = spectre(t[BLOC:], champ[BLOC:])
    return np.linalg.norm(apres-avant, axis=1)/np.linalg.norm(apres, axis=1)


def puissance(effort, debit):
    return .5*FACTEUR*(effort*debit.conj()).real


def verifier_ports(dossier, longueur, bilan, metas, previsions):
    ports = banc.lire(dossier, "ports.csv")
    t = ports["temps_milieu_s"]
    np.testing.assert_array_equal(t, bilan["temps_s"] - DT/2)
    commande = np.zeros_like(t)
    for periode, meta in metas.items():
        rampe = .5*(1-np.cos(np.pi*np.minimum(1., t/(6*periode))))
        gain = complex(float(meta["gain_re_m_s"]), float(meta["gain_im_m_s"]))
        commande += rampe*(gain*direct(periode)*np.exp(2j*np.pi*t/periode)).real
    np.testing.assert_allclose(ports["commande_m2_s"], commande, atol=1e-12, rtol=0)
    cotes = ("amont", "aval")
    e = np.column_stack([ports[f"effort_{c}_m"] for c in cotes])
    q = np.column_stack([ports[f"q_{c}_m2_s"] for c in cotes])
    np.testing.assert_allclose(bilan["commande_j"], FACTEUR*DT*e[:, 0]*commande, atol=1e-8, rtol=0)
    for j, cote in enumerate(cotes):
        np.testing.assert_allclose(bilan[f"{cote}_m3"], LARGEUR*DT*q[:, j], atol=1e-12, rtol=0)
        np.testing.assert_allclose(bilan[f"{cote}_j"], FACTEUR*DT*e[:, j]*q[:, j], atol=1e-9, rtol=0)

    t, e, q = t[-BLOC:], e[-BLOC:], q[-BLOC:]
    efforts, re = spectre(t, e)
    debits, rq = spectre(t, q)
    p = puissance(efforts, debits)
    hors_raies = FACTEUR*np.mean(re*rq, axis=0)
    totale = p.sum(axis=0)+hors_raies
    np.testing.assert_allclose(totale, FACTEUR*np.mean(e*q, axis=0), atol=1e-9, rtol=0)
    variation = bilan["energie_j"][-1]-bilan["energie_j"][-BLOC-1]
    exiger(abs(variation+BLOC*DT*totale.sum()) < 1e-4, "travail spectral et énergie de cuve")
    c = np.sqrt(G*D)
    for i, (periode, (_, rb, incident)) in enumerate(previsions.items()):
        cuve = banc.reponse(longueur, periode, reparti=True)
        entree = np.linalg.solve(cuve.ab, [incident, incident*rb])*np.cos(np.pi*DT/periode)
        effort = cuve.effort @ entree
        cible = puissance(effort, -entree)
        # Référence non nulle même si un port réfléchit toute la puissance.
        a = abs(direct(periode))
        exiger(max(abs(efforts[i]-effort)) <= .05*a, "effort complexe")
        exiger(max(abs(debits[i]+entree)) <= .05*a*c, "débit complexe")
        exiger(max(abs(p[i]-cible)) <= .05*(.5*FACTEUR*c*a*a), "puissance par fréquence")
        print(f"T={periode}s, puissance sortante (W) : {p[i]} ; prévue {cible}")
    for residu, echelle in ((re, .01), (rq, c*.01)):
        exiger(max(np.sqrt(np.mean(residu**2, axis=0))) <= .05*echelle/np.sqrt(2),
               "parasites aux ports")
    print(f"Puissance hors raies (W) : {hors_raies} ; variation en cuve {variation:.6f} J")


def emprise(z, longueur, t, debit, previsions):
    q, _ = spectre(t, debit)
    for i, (periode, (_, rb, incident)) in enumerate(previsions.items()):
        k = banc.nombre_onde(False, periode)
        echelle = (2*np.pi/periode)/k
        onde = np.exp(-1j*k*(z-longueur))
        libre = echelle*incident*(onde - rb*onde.conj())
        modal = banc.debit_attendu(z, longueur, f"reparti{periode}", incident, rb)
        erreur = abs(q[i]-libre)/(echelle*abs(incident))
        exiger(max(abs(q[i]-modal)) <= .05*echelle*abs(incident), "dépôt non expliqué")
        distances = sorted(zip(longueur-z, erreur))
        print(f"T={periode}s écart local/incident : "
              + " ".join(f"{d}m={100*x:.4f}%" for d, x in distances))
        refuses = [d for d, x in distances if x > .05]
        exiger(refuses == [8, 16], "emprise du dépôt modifiée : réexaminer les mesures locales")


def verifier_compose(dossier):
    with (dossier / "canal.csv").open(encoding="utf-8", newline="") as f:
        lignes = list(csv.DictReader(f, delimiter=";"))
    longueur, cas = programme(lignes)
    print(longueur, cas)
    metas, previsions = {}, {}
    for periode, ligne in zip(RAIES, lignes):
        meta = dict(ligne, cas=cas.removesuffix("6+8")+str(periode))
        ra, rb, incident = banc.prevision_harmonique(longueur, meta)
        metas[periode] = meta
        previsions[periode] = ra, rb, incident*direct(periode)/.01
    bilan = banc.bilans(dossier, cas, duree=2*BLOC*DT)
    verifier_ports(dossier, longueur, bilan, metas, previsions)
    temps, reseaux, eta, q, flux = banc.observations(dossier, longueur, lignes[0], 2*BLOC, bilan)
    mesures = {periode: {} for periode in RAIES}
    for i in (0, 2*BLOC):
        bloc = slice(i, i+2*BLOC)
        t = temps[bloc]
        for j, z in enumerate(reseaux):
            h = eta[bloc, j]
            _, residu = spectre(t[BLOC:], h[BLOC:])
            norme = np.linalg.norm(h[BLOC:])
            exiger(norme > 0, "réseau muet")
            taux = np.linalg.norm(residu)/norme
            print(f"{int(t[0])}s z={z[0]} élévation hors raies={100*taux:.6f} %")
            if t[0] == 240:
                exiger(taux <= .05, "parasites en régime établi")
            variations = prevoir_variations(z, longueur, t, previsions)
            for periode, variation in zip(RAIES, variations):
                print(f"T={periode}s")
                for nom in ("airy", "grille"):
                    mesures[periode][int(t[0]), z[0], nom] = banc.separation(
                        z, longueur, h, q[bloc, j], t, metas[periode]["cas"], nom,
                        previsions[periode], flux[bloc, j], amplitude=abs(direct(periode)),
                        variation=variation)
    if not banc.miroir(cas):
        emprise(reseaux[-1], longueur, temps[-BLOC:], q[-BLOC:, -1], previsions)
    return (longueur, cas), {p: (metas[p], mesures[p], previsions[p][0]) for p in RAIES}


def verifier_lot(dossiers):
    resultats = {}
    for dossier in dossiers:
        cle, mesures = verifier_compose(dossier)
        exiger(cle not in resultats, "doublon")
        resultats[cle] = mesures
    for longueur in (384, 376):
        for cas in ("reparti6+8", "miroir6+8"):
            exiger((longueur, cas) in resultats, f"cas manquant : {longueur} {cas}")
        for periode in RAIES:
            banc.verifier_paire(resultats[longueur, "reparti6+8"][periode],
                                resultats[longueur, "miroir6+8"][periode])
    print("Contre-calcul 2d terminé [NV] ; débit local non qualifié près du dépôt.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dossiers", nargs=4, type=Path)
    verifier_lot(parser.parse_args().dossiers)
