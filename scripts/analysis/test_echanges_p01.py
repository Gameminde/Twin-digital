"""Contrôles du diagnostic indépendants des CSV du banc."""
import unittest
from unittest.mock import patch

import numpy as np

import check_echanges_p01 as banc
import check_compose_p01 as compose
import check_impedance_p01 as impedance
import check_paquet_modal_p01 as paquet


class DiagnosticCanal(unittest.TestCase):
    def test_paquet_modal_phase_et_debit_sur_face(self):
        w = 2*np.pi/6
        k = paquet.propagation(w, False)
        a, r = .005-.002j, .4+.3j
        phase = np.exp(-1j*k*(paquet.Z-paquet.L))
        face = phase*np.exp(-1j*k*paquet.H/2)
        eta = a*(phase+r*phase.conj())
        f = paquet.symbole(k, paquet.H)
        q = a*(face-r*face.conj())*paquet.nu(k)*f/(f**2+paquet.SX**2)
        np.testing.assert_allclose(paquet.separer(eta, q, k, w, False), [a, r], atol=1e-13)
        with self.assertRaisesRegex(ValueError, "débit longitudinal"):
            paquet.separer(eta, -q, k, w, False)
        with self.assertRaisesRegex(ValueError, "réserve"):
            paquet.separer(eta*np.r_[np.ones(4), np.zeros(5)], q, k, w, False)
        with self.assertRaisesRegex(ValueError, "non propagative"):
            paquet.propagation(.1, True)
        nul = np.zeros((len(paquet.TEMPS), len(paquet.Z)))
        with self.assertRaisesRegex(ValueError, "non identifiable"):
            paquet.trajet(nul, nul)

    def test_coupure_et_refus_du_gain_normal(self):
        for indice, t in [(8, 8), (14, 5), (128, 6), (-1, 8), (1, 2*banc.DT)]:
            with self.assertRaises(ValueError):
                impedance.contre_calcul(384, indice, t)
        for longueur in (376, 384):
            normal, _, cible, _ = impedance.contre_calcul(longueur, 7, 8)
            self.assertAlmostEqual(normal, .63507537, places=7)
            self.assertLess(cible, 1e-8)

    def test_memoire_modale_et_travail(self):
        for indice in (0, 1, 7):
            guide = impedance.Guide.creer(indice)
            impedance.controle_passivite(guide)
            # La longueur du calcul FFT ne doit pas modifier l'histoire passée.
            np.testing.assert_allclose(guide.memoire(512), guide.memoire(10752)[:512],
                                       atol=1e-11, rtol=0)

    def test_spectre_deux_raies_et_parasites(self):
        t = 288 + banc.DT*(np.arange(compose.BLOC)+.5)
        a = np.array([.008, .006*np.exp(1j*np.pi/3)])
        base = np.exp(2j*np.pi*t[:, None]/[6, 8])
        parasites = .001 + .002*np.sin(2*np.pi*t/24)
        mesure, residu = compose.spectre(t, (base @ a).real+parasites)
        np.testing.assert_allclose(mesure, a, atol=1e-14, rtol=0)
        np.testing.assert_allclose(residu, parasites, atol=1e-14, rtol=0)
        with self.assertRaisesRegex(ValueError, "incomplet"):
            compose.spectre(t[1:], parasites[1:])

    def test_puissance_signee_et_quadrature(self):
        t = 288 + banc.DT*(np.arange(compose.BLOC)+.5)
        e = np.cos(2*np.pi*t/6)+np.sin(2*np.pi*t/8)
        q = -2*np.cos(2*np.pi*t/6)+np.cos(2*np.pi*t/8)
        p = compose.puissance(compose.spectre(t, e)[0], compose.spectre(t, q)[0])
        np.testing.assert_allclose(p/compose.FACTEUR, [-1, 0], atol=1e-13)
        self.assertAlmostEqual(p.sum()/compose.FACTEUR, np.mean(e*q))

    def test_commande_composee_non_interchangeable(self):
        six = dict(cas="reparti6+8", longueur_m="384", celerite_m_s="9.9", relaxation_s=".2",
                   modele="lem.p01.ms92.lineaire.faces4.milieu.v1", statut="[NV]",
                   periode_s="6", amplitude_m=".008", phase_deg="0")
        huit = dict(six, periode_s="8", amplitude_m=".006", phase_deg="60")
        self.assertEqual(compose.programme([six, huit]), (384, "reparti6+8"))
        for autre in (six, dict(huit, phase_deg="-60"), dict(huit, longueur_m="376")):
            with self.assertRaises(ValueError):
                compose.programme([six, autre])

    def test_gain_reparti_et_refus_de_mauvaise_phase(self):
        meta = dict(cas="reparti8", longueur_m=384, periode_s=8, celerite_m_s=np.sqrt(banc.G*banc.D),
                    relaxation_s=1/4.92471020246, gain_re_m_s=16.87449591047, gain_im_m_s=-2.69129814635,
                    r_amont_re=.006441381, r_aval_re=.006441381, r_amont_im=0., r_aval_im=0.)
        ra, rb, _ = banc.prevision_harmonique(384, meta)
        self.assertAlmostEqual(ra, rb)
        with self.assertRaises(AssertionError):
            banc.prevision_harmonique(384, dict(meta, gain_im_m_s=2.69129814635))
        with self.assertRaisesRegex(ValueError, "paire"):
            banc.verifier_paire((meta, {}, ra), (dict(meta, cas="miroir6"), {}, rb))

    def test_continuite_locale_et_fenetres_disjointes(self):
        n = 192
        angles = np.arange(n)*np.pi/n
        modes = np.sqrt(2/n)*np.cos(np.outer(np.arange(n)+.5, angles))
        modes[:, 0] /= np.sqrt(2)
        poids = modes @ (modes[0]*banc.repartition(angles, 2.)[0])
        profil = {"z_m": 2*np.arange(n)+1, "poids": poids}
        temps = banc.DT*np.array([1, 2, 7, 8])
        positions = np.array([8, 376])
        bilan = {"amont_m3": np.full(8, -2.), "aval_m3": np.full(8, 1.)}
        sondes = np.zeros(8, dtype=[(nom, float) for nom in
                           ("volume_amont_m3", "q_m2_s", "q_precedent_m2_s", "q_suivant_m2_s")])
        # q interne nul : la variation de volume est celle des seuls dépôts.
        dv = np.array([2*poids[:j].sum()-poids[::-1][:j].sum() for j in positions//2])
        sondes["volume_amont_m3"] = np.outer([0, 1, 10, 11], dv).ravel()
        with patch.object(banc, "lire", return_value=profil):
            def calcul():
                return banc.sections(None, 384, temps, positions, sondes, bilan)

            flux = calcul()
            self.assertTrue(np.isnan(flux[[0, 2]]).all())
            np.testing.assert_allclose(flux[[1, 3]], np.tile((2-dv)/8, (2, 1)))
            sondes["volume_amont_m3"][-1] += .001
            with self.assertRaisesRegex(ValueError, "bilan de section"):
                calcul()

    def test_origine_phase_et_commande_eliminee(self):
        r = .31 - .09j
        k = banc.nombre_onde(False, 8)
        for longueur in (376, 384):
            def mesure(retour):
                incident = .01 + r*retour
                return incident*np.exp(-1j*k*longueur), retour*np.exp(1j*k*longueur)

            obtenu = banc.reemission(mesure(.001j), mesure(.004-.003j), k, longueur)
            self.assertAlmostEqual(obtenu, r)
            with self.assertRaisesRegex(ValueError, "contraste"):
                banc.reemission(mesure(0.), mesure(.0001), k, longueur)

    def test_refus_de_commandes_differentes(self):
        meta = dict(cas="accord", longueur_m="384", admittance_m_s="2", capacite_m="2",
                    gain_re_m_s="5", gain_im_m_s="6")
        autre = dict(meta, cas="mur", gain_im_m_s="-6")
        with self.assertRaisesRegex(ValueError, "gain_im"):
            banc.verifier_paire((meta, {}, 0.), (autre, {}, 0.))

    def test_arrivee_du_miroir(self):
        for longueur in (376, 384):
            for z in (banc.Z-80, banc.Z, banc.Z+longueur-280):
                prevision = (0., 1., .01)
                avant = banc.variation_prevue(z, longueur, 6, 120, prevision)
                apres = banc.variation_prevue(z, longueur, 6, 240, prevision)
                self.assertEqual(avant > .05, z[0] == 128)
                self.assertLess(apres, .05)

    def test_reponse_complexe_et_sensibilite(self):
        six, huit = banc.reponse(384, 6), banc.reponse(384, 8)
        charge = complex(six.admittance.real, six.admittance.imag*huit.omega/six.omega)
        self.assertAlmostEqual(huit.retour(charge), .2879461533-.0952822120j, places=9)
        for h, cible in [(2., .006441381), (1., .001700208), (.5, .000431193)]:
            obtenu = banc.candidat_reparti(376, 8, h, banc.DT)
            self.assertAlmostEqual(obtenu, cible, places=8)


if __name__ == "__main__":
    unittest.main()
