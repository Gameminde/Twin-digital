"""Banc normal MS92 : prévisions indépendantes, sondes et réémission du générateur."""
import argparse
import csv
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np

G, D, DT = 9.80665, 10., 1 / 32
Z = np.array([208, 224, 240, 264, 212, 232, 248, 256, 272])
PERIODES = {"accord": 6, "mur": 6, "longue": 6, "aval8": 8, "desaccord": 8}
PERIODES.update({f"{type_bord}{t}": t for type_bord in ("reparti", "miroir") for t in (5, 6, 8, 10)})


def reparti(cas):
    return cas.startswith(("reparti", "miroir"))


def miroir(cas):
    return cas == "mur" or cas.startswith("miroir")


def exiger(ok, message):
    if not ok:
        raise ValueError(message)


def nombre_onde(airy, periode, h=2., dt=DT):
    gauche, droite = 0., 1.
    for _ in range(60):
        k = (gauche + droite) / 2
        if airy:
            pulsation = np.sqrt(G * k * np.tanh(k * D))
        else:
            x = k * h / 2
            s = ((9*np.sin(x)/4 - np.sin(3*x)/12) / h)**2
            omega = np.sqrt(G * D * s * (1 + D**2*s/15) / (1 + 0.4*D**2*s))
            pulsation = 2 / dt * np.arctan(omega * dt / 2)
        if pulsation < 2*np.pi/periode:
            gauche = k
        else:
            droite = k
    return droite


def lire(dossier, nom):
    a = np.genfromtxt(dossier / nom, delimiter=";", names=True, encoding="utf-8")
    exiger(all(np.isfinite(a[c]).all() for c in a.dtype.names), f"valeurs non finies : {nom}")
    return a


@dataclass(frozen=True)
class Cuve:
    omega: float
    k: float
    admittance: complex
    ab: np.ndarray
    effort: np.ndarray
    injections: np.ndarray
    debit_modal: np.ndarray

    def retour(self, charge):
        a, b = self.ab @ np.linalg.solve(np.eye(2) + charge*self.effort, [1, 0])
        return b/a


def repartition(angles, h):
    """Candidat 2c, sans dépendance à la période. Voir REEMISSION_P01.md."""
    c0 = np.sqrt(G*D)
    s = 2*np.sin(angles/2)
    face = s*(1 + s*s/24)/h
    y = (D*face)**2
    num = 1 + y/15
    phase = c0*np.sqrt(num/(1 + .4*y))
    groupe = phase*(1 + y/(15+y) - .4*y/(1+.4*y))*np.cos(angles/2)*(1+s*s/8)
    limite = 7/(3*h)
    ymax = (D*limite)**2
    maximum = c0*limite*np.sqrt((1+ymax/15)/(1+.4*ymax))
    densite = np.sqrt(1 - (face*phase/maximum)**2)
    poids = np.sqrt(groupe*densite/(c0*num))/np.cos(angles/2)
    return poids, maximum


@lru_cache(maxsize=32)
def reponse(longueur, periode, h=2., dt=DT, reparti=False):
    """Réponse exacte de la cuve finie par cosinus, deux entrées indépendantes."""
    n = int(longueur/h)
    exiger(n*h == longueur, "maillage")
    z = (np.arange(n) + .5) * h
    angles = np.arange(n) * np.pi / n
    modes = np.sqrt(2/n) * np.cos(np.outer(z/h, angles))
    modes[:, 0] /= np.sqrt(2)
    lam = ((9*np.sin(angles/2)/4 - np.sin(3*angles/2)/12)/h)**2
    num, den = 1 + D**2*lam/15, 1 + .4*D**2*lam
    omega = 2/dt*np.tan(np.pi*dt/periode)
    ecart = G*D*lam*num - omega**2*den
    exiger(np.min(np.abs(ecart)/den) > 1e-10*omega**2, "pôle de cuve fermée")
    ports = modes[[0, -1]]
    if reparti:
        ports = ports * repartition(angles, h)[0]
        np.testing.assert_allclose((ports @ modes.T).sum(axis=1), 1., atol=1e-12, rtol=0)
    modal = (1j*omega*den/ecart)[:, None] * ports.T / h
    eta = modes @ modal
    effort = (ports * num) @ modal
    k = nombre_onde(False, periode, h, dt)
    base = np.exp(1j*np.outer(z-longueur, [-k, k]))
    centre = (z > 128) & (z < 272)
    ab = np.linalg.lstsq(base[centre], eta[centre], rcond=None)[0]
    exiger(np.linalg.cond(ab) < 1e8, "inversion des deux entrées")
    # Commande fictive : amplitude unité, retour nul, sans lire les sondes.
    injections = np.linalg.solve(ab, [1, 0])
    y = -injections[1] / (effort @ injections)[1]
    debit_modal = (G*D*np.sqrt(lam)*num/(1j*omega*den))[:, None] * modal
    return Cuve(omega, k, y, ab, effort, injections, debit_modal)


def prevision_harmonique(longueur, meta):
    cas = meta["cas"]
    periode = PERIODES[cas]
    cuve = reponse(longueur, periode, reparti=reparti(cas))
    if reparti(cas):
        champs = ("celerite_m_s", "relaxation_s")
        y, c = np.sqrt(G*D), 1/repartition(np.array([0.]), 2.)[1]
        charge = y/(1 + 1j*c*cuve.omega)
        exiger("periode_s" in meta, "période du port réparti absente")
    else:
        champs = ("admittance_m_s", "capacite_m")
        six = reponse(longueur, 6)
        y, c = six.admittance.real, six.admittance.imag/six.omega
        charge = complex(y, c*cuve.omega)
    sortie = {"longue": np.sqrt(G*D), "aval8": cuve.admittance}.get(cas, charge)
    if miroir(cas):
        sortie = 0.
    gain = (cuve.injections[0] + charge*(cuve.effort @ cuve.injections)[0])
    gain *= np.exp(-1j*cuve.k*longueur)*np.cos(np.pi*DT/periode)
    np.testing.assert_allclose([float(meta[champ]) for champ in champs], [y, c], rtol=1e-7, atol=0)
    np.testing.assert_allclose(complex(float(meta["gain_re_m_s"]), float(meta["gain_im_m_s"])),
                               gain, rtol=1e-7)
    ra, rb = cuve.retour(charge), cuve.retour(sortie)
    if "periode_s" in meta:
        exiger(float(meta["periode_s"]) == periode, "période")
        for cote, r in [("amont", ra), ("aval", rb)]:
            np.testing.assert_allclose([float(meta[f"r_{cote}_re"]), float(meta[f"r_{cote}_im"])],
                                       [r.real, r.imag], atol=1e-8, rtol=0)
    incident = .01*np.exp(-1j*cuve.k*longueur)/(1 - ra*rb*np.exp(-2j*cuve.k*longueur))
    return ra, rb, incident


def bilans(dossier, cas, *, duree=None):
    b = lire(dossier, "bilans.csv")
    fin = 240 + (12*PERIODES[cas] if duree is None else duree)
    np.testing.assert_array_equal(b["temps_s"], DT*np.arange(1, int(fin/DT)+1))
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
    if miroir(cas):
        exiger(np.all(b["aval_m3"] == 0) and np.all(b["aval_j"] == 0), "fuite au miroir")
    print(f"Max cumulés : {max(abs(np.cumsum(dv))):.3e} m³ ; {max(abs(np.cumsum(de))):.3e} J")
    return b


def sections(dossier, longueur, temps, positions, sondes, bilan):
    """Flux intégré sur la largeur, positif vers +Z, ramené à un mètre de largeur."""
    profil = lire(dossier, "poids.csv")
    n = longueur//2
    np.testing.assert_array_equal(profil["z_m"], 2*np.arange(n)+1)
    angles = np.pi*np.arange(n)/n
    modes = np.sqrt(2/n)*np.cos(np.outer(np.arange(n)+.5, angles))
    modes[:, 0] /= np.sqrt(2)
    poids = modes @ (modes[0]*repartition(angles, 2.)[0])
    np.testing.assert_allclose(profil["poids"], poids, atol=1e-12, rtol=0)
    print(f"Poids au-delà de 8 m : {100*poids[4:].sum():.4f} % ; "
          f"99 % du poids absolu en {2*(np.searchsorted(np.cumsum(abs(poids)), .99*sum(abs(poids)))+1)} m")
    a = sondes.reshape(len(temps), -1)
    q = a["q_m2_s"]
    # La divergence du cœur est DᵀR, pas Dᵀ. Un débit de bord est distribué
    # sur plusieurs cellules : ajouter ce qui traverse la section par ce dépôt.
    rq = q + (2*q-a["q_precedent_m2_s"]-a["q_suivant_m2_s"])/24
    j = positions//2
    cumul = np.cumsum(poids)
    i = np.rint(temps/DT).astype(int)-1
    qa = bilan["amont_m3"][i, None]/(256*DT)
    qb = bilan["aval_m3"][i, None]/(256*DT)
    flux = .5*(rq[1:]+rq[:-1]) - qa[1:]*(1-cumul[j-1]) + qb[1:]*(1-cumul[n-j-1])
    volume = -qa[1:] - np.diff(a["volume_amont_m3"], axis=0)/(256*DT)
    consecutifs = np.diff(i) == 1
    ecart = np.max(abs(flux[consecutifs]-volume[consecutifs]))
    exiger(ecart < 1e-10, f"bilan de section : {ecart}")
    print(f"Écart maximal de continuité par section : {ecart:.3e} m²/s")
    # L'indice est celui de la fin du pas. Le premier bloc fournit le pas
    # précédent du second ; aucun calcul à travers le trou entre fenêtres.
    resultat = np.full(q.shape, np.nan)
    resultat[np.flatnonzero(consecutifs)+1] = flux[consecutifs]
    return resultat


def debit_attendu(z, longueur, cas, incident, retour):
    """Débit interne en régime établi, y compris la zone de dépôt."""
    cuve = reponse(longueur, PERIODES[cas], reparti=True)
    n = longueur//2
    sinus = np.sqrt(2/n)*np.sin(np.outer(z/2, np.pi*np.arange(n)/n))
    injections = np.linalg.solve(cuve.ab, incident*np.array([1., retour]))
    return sinus @ cuve.debit_modal @ injections


def enveloppe(z, longueur, periode, t, prevision):
    """Enveloppe étroite transportée à la vitesse de groupe, sans recalage temporel."""
    ra, rb, _ = prevision
    cuve = reponse(longueur, periode)
    k = cuve.k
    u = np.sin(k)
    face = u*(1 + u**2/6)
    y = (D*face)**2
    cg = cuve.omega/face * (1 + y/(15+y) - .4*y/(1+.4*y))
    cg *= np.cos(k)*(1 + u**2/2)/(1 + (cuve.omega*DT/2)**2)
    champ = np.zeros((len(t), len(z)), dtype=complex)
    for j in range(1 + int(t[-1, 0]*cg/(2*longueur))):
        for chemin, facteur in [(z, 1.), (2*longueur-z, rb)]:
            distance = 2*j*longueur + chemin
            fraction = np.clip((t - distance/cg)/(6*periode), 0., 1.)
            rampe = .5*(1 - np.cos(np.pi*fraction))
            champ += (ra*rb)**j * facteur * np.exp(-1j*k*distance) * rampe
    return champ


def variation_prevue(z, longueur, periode, attente, prevision):
    t = np.arange(attente, attente+12*periode, DT)[:, None]
    champ = enveloppe(z, longueur, periode, t, prevision)
    avant, apres = champ.reshape(2, -1, len(z)).mean(axis=1)
    return np.linalg.norm(apres-avant)/np.linalg.norm(apres)


def separation(z, longueur, eta, debit, t, cas, reference, prevision, flux=None,
               *, amplitude=.01, variation=None):
    periode = PERIODES[cas]
    k = nombre_onde(reference == "airy", periode)
    base = np.exp(1j * (z[:, None] - longueur) * np.array([-k, k]))
    det = np.linalg.det(base[:4].conj().T @ base[:4] / 4).real
    exiger(det >= .2, "géométrie de sondes")
    n = len(t)//2
    exiger(2*n == len(t) and n*DT >= 6*periode and n*DT % periode == 0, "blocs incomplets")
    w = 2*np.pi/periode
    phase = 2 / n * np.exp(-1j * w * t)
    avant = phase[:n] @ eta[:n]
    h = phase[n:] @ eta[n:]
    q = phase[n:] @ debit[n:]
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
    etiquette = f"{int(t[0])}s z={z[0]} {reference}"
    exiger(max(erreurs[:2]) <= .05, f"{etiquette} résidu ou réserve : {erreurs}")
    eq = erreur(q, w/k * (base @ [a, -b]))
    if flux is None:
        exiger(eq <= .05, "débit")
    else:
        # Moyenne au milieu du pas : déphasage de -ωδ/2 et facteur cos(ωδ/2).
        facteur = np.exp(-1j*w*DT/2)*np.cos(w*DT/2)
        es = erreur(phase[n:] @ flux[n:], facteur*w/k * (base @ [a, -b]))
        exiger(es <= .05, f"{etiquette} débit de section : {es}")
        print(f"{etiquette} : section={100*es:.5f} % ; débit brut "
              f"{'refusé' if eq > .05 else 'conforme'} ({100*eq:.4f} %)")
        if eq > .05 or (reference == "grille" and t[0] == 240):
            attendu = debit_attendu(z, longueur, cas, prevision[2], prevision[1])
            ecart = erreur(q, attendu)
            exiger(ecart <= .05, "champ proche hors prévision modale")
            if eq > .05:
                # Aucun passe-droit par numéro de sonde : l'écart doit être
                # prédit avant lecture des mesures, avec les amplitudes prescrites.
                libre = w/k * (base @ [prevision[2], -prevision[2]*prevision[1]])
                exiger(erreur(attendu, libre) > .05, "écart de débit brut non prévu")
            print(f"{etiquette} : écart au débit modal={100*ecart:.6f} %")
    if erreurs[2] > .05:
        prevue = (variation_prevue(z, longueur, periode, t[0], prevision)
                  if variation is None else variation)
        print(f"{etiquette} : séparation refusée, variation={100*erreurs[2]:.4f} %"
              f" (enveloppe {100*prevue:.4f} %)")
        exiger(t[0] == 120 and prevue > .05 and abs(erreurs[2]-prevue) <= .05,
               "instabilité imprévue")
        return None
    kr = abs(b/a)
    angle = np.angle(b/a, deg=True)
    print(f"{etiquette} : A={1000*abs(a):.6f} mm Kr={100*kr:.6f} %"
          f" phase={angle:.4f}° réservé={100*erreurs[1]:.4f} % débit={100*eq:.4f} %")
    amplitude_ok = abs(abs(a)/amplitude-1) <= .05
    if cas != "desaccord":
        exiger(amplitude_ok, "amplitude")
    _, retour, incident = prevision
    if miroir(cas):
        exiger(abs(kr-1) <= .05 and abs(angle) <= 5, "miroir")
    elif cas == "longue":
        exiger(kr > .5, "retour parasite du témoin non détecté")
    elif cas == "desaccord":
        exiger(kr > .05, "désaccord non détecté")
        print("  sortie refusée ; amplitude", "conforme" if amplitude_ok else "hors seuil")
    else:
        exiger(kr <= .05, "retour parasite")
    if reference == "grille" and t[0] == 240:
        tolerance = .01 if cas in ("longue", "desaccord") else .05
        exiger(abs(b/a - retour) < tolerance, "retour complexe hors prédiction")
        exiger(abs(a/incident - 1) <= .05, "incident complexe hors prédiction")
    return a, b


def observations(dossier, longueur, meta, n, bilan):
    cas = meta["cas"]
    a = lire(dossier, "sondes.csv")
    temps = np.concatenate([attente + DT*np.arange(n) for attente in (120, 240)])
    reseaux = [Z, Z - 80, Z + longueur - 280]
    if "periode_s" not in meta:
        exiger(PERIODES[cas] == 6, "archive sans période")
        reseaux = [Z]  # Archive 2a, avant instrumentation des deux autres réseaux.
    positions = np.concatenate(reseaux)
    np.testing.assert_array_equal(a["temps_s"], np.repeat(temps, len(positions)))
    np.testing.assert_array_equal(a["z_m"], np.tile(positions, len(temps)))
    eta = ((a["eta_gauche_m"] + a["eta_droite_m"])/2).reshape(-1, len(reseaux), len(Z))
    q = a["q_m2_s"].reshape(eta.shape)
    flux = None
    if reparti(cas):
        flux = sections(dossier, longueur, temps, positions, a, bilan).reshape(eta.shape)
    return temps, reseaux, eta, q, flux


def controler(dossier):
    with (dossier / "canal.csv").open(encoding="utf-8", newline="") as f:
        meta, = csv.DictReader(f, delimiter=";")
    longueur, cas = int(meta["longueur_m"]), meta["cas"]
    exiger(longueur in (376, 384) and cas in PERIODES, "cas")
    exiger(meta["modele"] == "lem.p01.ms92.lineaire.faces4.milieu.v1"
           and meta["statut"] == "[NV]", "identité")
    print(longueur, cas)
    periode = PERIODES[cas]
    prevision = prevision_harmonique(longueur, meta)
    ra, rb, incident = prevision
    print(f"Prévision : amont {100*abs(ra):.5f} %, aval {100*abs(rb):.5f} %, "
          f"incident {1000*abs(incident):.5f} mm")
    bilan = bilans(dossier, cas)
    n = int(12*periode/DT)
    temps, reseaux, eta, q, flux = observations(dossier, longueur, meta, n, bilan)
    mesures = {}
    for i in [0, n]:
        bloc = slice(i, i+n)
        for j, z in enumerate(reseaux):
            for nom in ["airy", "grille"]:
                mesures[int(temps[i]), z[0], nom] = separation(
                    z, longueur, eta[bloc, j], q[bloc, j], temps[bloc], cas, nom, prevision,
                    None if flux is None else flux[bloc, j])
    return meta, mesures, ra


def reemission(reference, essai, k, longueur):
    da, db = np.subtract(essai, reference)
    exiger(abs(db) >= .001, "contraste de retour inférieur à 1 mm")
    return da/db * np.exp(2j*k*longueur)


def verifier_paire(ouvert, essai):
    ref, mesures_ref, _ = ouvert
    meta, mesures, ra = essai
    longueur, cas = int(meta["longueur_m"]), meta["cas"]
    periode = PERIODES[cas]
    if reparti(cas):
        exiger((ref["cas"], cas) == (f"reparti{periode}", f"miroir{periode}"), "paire")
        champs = ("celerite_m_s", "relaxation_s")
    else:
        exiger((ref["cas"], cas) in (("accord", "mur"), ("aval8", "desaccord")), "paire")
        champs = ("admittance_m_s", "capacite_m")
    for champ in ("longueur_m", *champs, "gain_re_m_s", "gain_im_m_s"):
        exiger(ref[champ] == meta[champ], f"paire incompatible : {champ}")
    exiger(mesures.keys() == mesures_ref.keys(), "réseaux incompatibles")
    for cle, ab in mesures.items():
        attente, z, nom = cle
        if ab is None or mesures_ref[cle] is None:
            print(f"{longueur}m {periode}s {cle} : réémission non mesurable")
            continue
        k = nombre_onde(nom == "airy", periode)
        r = reemission(mesures_ref[cle], ab, k, longueur)
        print(f"{longueur}m T={periode}s {attente}s z={z} {nom} : réémission={100*abs(r):.4f} %"
              f" phase={np.angle(r, deg=True):.4f}°")
        if periode == 6 or reparti(cas):
            exiger(abs(r) <= .05, "réémission hors seuil")
        else:
            exiger(abs(r) > .05, "désaccord amont non détecté")
        if nom == "grille":
            exiger(abs(r-ra) <= .05, "réémission hors prédiction")


def candidat_reparti(longueur, periode, h, dt):
    cuve = reponse(longueur, periode, h, dt, reparti=True)
    _, maximum = repartition(np.array([0.]), h)
    x = cuve.omega/maximum
    c0 = np.sqrt(G*D)
    a = np.sqrt(1 - x*x)
    z = 1/np.conj(cuve.admittance)
    np.testing.assert_allclose(z, (a-1j*x)/c0, atol=1e-9, rtol=0)
    r = cuve.retour(c0/(1 + 1j*x))
    exiger(abs(r - (1-a)/(1+a)) < 1e-8, "réponse du port réparti")
    return r


def sensibilite():
    for h, dt in [(2., DT), (2., DT/2), (1., DT), (.5, DT)]:
        for periode in (5, 6, 8, 10):
            retours = []
            for longueur in (376, 384):
                six = reponse(longueur, 6, h, dt)
                cuve = reponse(longueur, periode, h, dt)
                charge = complex(six.admittance.real, six.admittance.imag*cuve.omega/six.omega)
                r = cuve.retour(charge)
                exiger(abs(r) <= 1+1e-10, "passivité harmonique")
                exiger(abs(cuve.retour(cuve.admittance)) <= 1e-8, "accord harmonique")
                retours.append(r)
                candidat = candidat_reparti(longueur, periode, h, dt)
            exiger(abs(retours[0]-retours[1]) < 1e-8, "dépendance à la longueur")
            print(f"Δz={h} m Δt={dt} s T={periode} s retour={100*abs(r):.5f} %"
                  f" candidat harmonique={100*abs(candidat):.5f} %")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sensibilite", action="store_true", help="contre-calcul harmonique")
    lots = parser.add_mutually_exclusive_group()
    lots.add_argument("--lot2b", action="store_true", help="paires du canal ponctuel")
    lots.add_argument("--lot2c", action="store_true", help="paires réparties à 6 et 8 s")
    parser.add_argument("dossiers", nargs="*", type=Path)
    args = parser.parse_args()
    if not args.dossiers and not args.sensibilite:
        parser.error("indiquer les dossiers ou --sensibilite")
    if args.sensibilite:
        sensibilite()
    resultats = {}
    for dossier in args.dossiers:
        resultat = controler(dossier)
        meta, mesures, _ = resultat
        if args.lot2b or args.lot2c:
            cle = (int(meta["longueur_m"]), meta["cas"])
            exiger(cle not in resultats and len(mesures) == 12, "doublon ou réseau manquant")
            resultats[cle] = resultat
    if args.lot2b or args.lot2c:
        paires = ([("reparti6", "miroir6"), ("reparti8", "miroir8")] if args.lot2c
                  else [("accord", "mur"), ("aval8", "desaccord")])
        exiger(len(resultats) == 8, "huit cas requis, sans essai supplémentaire")
        for longueur in (384, 376):
            for ouvert, essai in paires:
                exiger((longueur, ouvert) in resultats and (longueur, essai) in resultats,
                       f"paire incomplète : {longueur} {ouvert}/{essai}")
                verifier_paire(resultats[longueur, ouvert], resultats[longueur, essai])
        if args.lot2c:
            print("Contrôles répartis terminés ; débit brut non qualifié dans la zone de dépôt.")
        else:
            print("Contre-calcul terminé ; témoins désaccordés refusés pour une étude.")
