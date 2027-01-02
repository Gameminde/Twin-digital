"""P01.2, lot 2g : impédance du demi-guide MS92 et mémoire passive, hors solveur Rust."""
from dataclasses import dataclass

import numpy as np

from check_echanges_p01 import D, DT, G, exiger, nombre_onde, repartition

C0 = np.sqrt(G*D)
B, DX, H = 256., 2., 2.


def symbole(k, h):
    a = k*h/2
    return (2.25*np.sin(a)-np.sin(3*a)/12)/h


def pulsation2(lam):
    y = D**2*lam
    return C0**2*lam*(15+y)/(15+6*y)


def racine_serie(frequence, n):
    """R = √(d²(1−ζ)² + fréquence²(1+ζ)²), via 2P R' = P' R."""
    d = 2/DT
    r = np.zeros(n)
    r[0] = np.hypot(d, frequence)
    c = (d*d-frequence**2)/(d*d+frequence**2)
    r[1] = -c*r[0]
    for i in range(2, n):
        r[i] = ((2*i-3)*c*r[i-1] - (i-3)*r[i-2])/i
    return r


@dataclass(frozen=True)
class Guide:
    sx: float
    coupure: float
    bande: float

    @classmethod
    def creer(cls, m):
        exiger(isinstance(m, int) and 0 <= m < B/DX, "indice hors grille")
        sx = symbole(m*np.pi/B, DX)
        bas = pulsation2(sx*sx)
        haut = pulsation2(sx*sx + (7/(3*H))**2)
        return cls(sx, np.sqrt(bas), np.sqrt(haut-bas))

    def filtre(self, angles):
        """dβ/dkz sans 0/0 au premier mode longitudinal. β² = ν²−ν₀²."""
        z = symbole(angles/H, H)
        y0 = (D*self.sx)**2
        y = y0+(D*z)**2
        rapport = C0*np.sqrt((1+(y+y0)/15+.4*y*y0/15)/((1+.4*y)*(1+.4*y0)))
        pente = C0**2*(1+2*y/15+.4*y*y/15)/(1+.4*y)**2
        derivee = pente*np.cos(angles/2)*(1+.5*np.sin(angles/2)**2)/rapport
        densite = np.sqrt(1-(z*rapport/self.bande)**2)
        return np.sqrt(derivee*densite/(C0*(1+y/15)))/np.cos(angles/2)

    def admittance(self, s):
        """Branche analytique depuis Re(s)>0 ; bord positif par s = +0 + iw."""
        p = np.sqrt(s*s+self.coupure**2+0j)
        return C0*(p/s)/(np.sqrt(1+(p/self.bande)**2+0j)+p/self.bande)

    def oscillateurs(self, n):
        """Quadrature indépendante de la représentation à poids positifs."""
        angle = (np.arange(n)+.5)*np.pi/(2*n)
        v = self.bande*np.sin(angle)
        nu = np.hypot(v, self.coupure)
        poids = C0*self.bande*(v/nu*np.cos(angle))**2/n
        a = self.coupure/self.bande
        integrateur = C0*self.coupure/(np.hypot(1., a)+a)
        return np.r_[0., nu], np.r_[integrateur, poids]

    def memoire(self, n):
        """Série entière de Y((2/δ)(1−ζ)/(1+ζ)), sans identification."""
        exiger(n >= 3, "trois coefficients requis")
        # Factoriser avant la récurrence : racine double du produit à m=0.
        u = racine_serie(self.coupure, n)
        v = racine_serie(np.hypot(self.coupure, self.bande), n)
        # Produit linéaire des séries puis division par 1−ζ².
        r = np.fft.irfft(np.fft.rfft(u, 2*n)*np.fft.rfft(v-u, 2*n), 2*n)[:n]
        r[::2] = np.cumsum(r[::2])
        r[1::2] = np.cumsum(r[1::2])
        return C0*r/(self.bande*(2/DT))


def verifier_stockage(coeff, nu, poids):
    """Comparer la convolution au travail et au stock de l'extérieur au milieu."""
    t = (np.arange(len(coeff))+.5)*DT
    e = .008*np.cos(2*np.pi*t/6)+.006*np.cos(2*np.pi*t/8+np.pi/3)
    e[t >= 8] = 0.
    q = np.convolve(coeff, e)[:len(e)]
    travail = DT*np.cumsum(q*e)
    facteur = 1/(1-.5j*DT*nu)
    etat = np.zeros_like(facteur)
    stock = np.empty_like(t)
    for i, effort in enumerate(e):
        milieu = facteur*(etat+.5*DT*effort)
        etat = 2*milieu-etat
        exiger(abs(q[i]-poids @ milieu.real) < 1e-11, "débit hors prévision des oscillateurs")
        stock[i] = .5*poids @ abs(etat)**2
    exiger(min(e*q) < 0 and min(travail) >= -1e-12, "travail signé ou passivité")
    np.testing.assert_allclose(travail, stock, atol=1e-12, rtol=0)


def controle_passivite(guide):
    nu, poids = guide.oscillateurs(1536)
    exiger(np.all(poids >= 0), "poids actif")
    for s in (64., .1+.4j, .2+6j, .1+1j*guide.coupure):
        y = guide.admittance(s)
        exiger(y.real > 0, "admittance active")
        np.testing.assert_allclose(y, poids @ (s/(s*s+nu**2)), atol=1e-11, rtol=0)
    if guide.coupure > 0:
        y = guide.admittance(.5j*guide.coupure)
        exiger(y.real == 0 and y.imag < 0, "dissipation sous coupure")
    n = 512
    complet = guide.memoire(int(336/DT))
    coeff = complet[:n]
    d = 2/DT
    phases = 2*np.arctan(nu/d)
    indices = np.r_[0:n, 2048, 4096, 8192, len(complet)-1]
    reference = 2*np.cos(np.outer(indices, phases)) @ (poids*d/(d*d+nu*nu))
    reference[0] /= 2
    erreurs = abs(complet[indices]-reference)
    exiger(np.isfinite(complet).all() and np.max(erreurs) < 1e-10, "dérive du noyau temporel")
    verifier_stockage(coeff, nu, poids)
    # Matrice symétrique du travail de toute histoire réelle sur n pas.
    indices = np.arange(n)
    travail = coeff[abs(indices[:, None]-indices)]/2
    travail += np.eye(n)*coeff[0]/2
    minimum = np.linalg.eigvalsh(travail)[0]
    exiger(minimum >= -1e-9, "travail négatif hors arrondi")
    return max(erreurs), minimum


def propagation_guide(guide, m, periode):
    exiger(np.isfinite(periode) and periode > 2*DT, "Nyquist temporel")
    k = nombre_onde(True, periode)
    exiger(0 < k*D < 3 and k > m*np.pi/B, "coupure ou domaine Airy")
    w = 2/DT*np.tan(np.pi*DT/periode)
    exiger(guide.coupure < w < np.hypot(guide.coupure, guide.bande), "coupure ou Nyquist spatial")
    lo, hi = 0., np.pi/H
    for _ in range(60):
        kz = (lo+hi)/2
        if pulsation2(guide.sx**2+symbole(kz, H)**2) < w*w:
            lo = kz
        else:
            hi = kz
    return w, hi


def contre_calcul(longueur, m, periode):
    exiger(longueur in (376, 384), "longueur de cuve hors banc")
    guide = Guide.creer(m)
    w, kz = propagation_guide(guide, m, periode)
    n = int(longueur/H)
    angles = np.arange(n)*np.pi/n
    filtre = guide.filtre(angles)
    if m == 0:
        np.testing.assert_allclose(filtre, repartition(angles, H)[0], rtol=1e-10, atol=0)
    # Cuve finie : deux injections unitaires, aucune admittance prescrite.
    z = (np.arange(n)+.5)*H
    modes = np.sqrt(2/n)*np.cos(np.outer(z/H, angles))
    modes[:, 0] /= np.sqrt(2)
    ports = modes[[0, -1]]*filtre
    lam = guide.sx**2+symbole(angles/H, H)**2
    ecart = pulsation2(lam)-w*w
    exiger(min(abs(ecart)) > 1e-10*w*w, "pôle de cuve")
    modal = (1j*w/ecart)[:, None]*ports.T/H
    efforts = (ports*(1+lam*D**2/15)) @ modal
    eta = modes @ modal
    base = np.exp(1j*np.outer(z-longueur, [-kz, kz]))
    centre = (z > 128) & (z < 272)
    exiger(np.linalg.cond(base[centre]) < 10, "séparation mal conditionnée")
    ab = np.linalg.lstsq(base[centre], eta[centre], rcond=None)[0]
    exiger(np.linalg.cond(ab) < 1e8, "inversion des deux commandes")
    reserve = (z > 96) & (z < longueur-80) & ~centre
    erreur = np.linalg.norm(eta[reserve]-base[reserve] @ ab)/np.linalg.norm(eta[reserve])
    exiger(erreur < 1e-6, "champ proche sur les lignes réservées")
    injections = np.linalg.solve(ab, [1., 0.])
    y_mesure = -injections[1]/(efforts @ injections)[1]
    y = guide.admittance(1j*w)
    np.testing.assert_allclose(y_mesure, y, atol=0, rtol=1e-8)

    def retour(charge):
        j = np.linalg.solve(np.eye(2)+charge*efforts, [1., 0.])
        a, b = ab @ j
        return b/a

    normal = C0/(1+1j*w/Guide.creer(0).bande)
    beta = np.sqrt(w*w-guide.coupure**2)
    relaxation = C0*beta/w/(1+1j*beta/guide.bande)
    racine = np.sqrt(1-(beta/guide.bande)**2)
    np.testing.assert_allclose(retour(relaxation), (1-racine)/(1+racine), atol=1e-8, rtol=0)
    exiger(abs(retour(y)) < 1e-8, "retour résiduel de la référence")
    return abs(retour(normal)), abs(retour(relaxation)), abs(retour(y)), erreur


if __name__ == "__main__":
    print("MS92 [NV] · contre-calcul harmonique, pas de mesure temporelle Rust")
    print("m | écart maximal (512 + 4 coefficients) | valeur propre minimale sur 512 pas")
    for indice in (0, 1, 6, 7, 10, 13):
        ecart, minimum = controle_passivite(Guide.creer(indice))
        print(f"{indice} | {ecart:.3e} | {minimum:.3e}")
    print("L | T | m | charge normale (%) | relaxation modale (%) | Kr de référence | résidu réservé")
    for taille in (384, 376):
        for t, indice in [(6, 0), (6, 6), (6, 10), (8, 0), (8, 6), (8, 7), (5, 13)]:
            ancien, candidat, cible, reserve = contre_calcul(taille, indice, t)
            print(f"{taille} | {t} | {indice} | {100*ancien:.6f} | {100*candidat:.6f} | "
                  f"{cible:.3e} | {reserve:.3e}")
