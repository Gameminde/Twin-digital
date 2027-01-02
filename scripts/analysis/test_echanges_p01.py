"""Contrôles du diagnostic indépendants des CSV du banc."""
import unittest
from unittest.mock import patch

import numpy as np

import check_echanges_p01 as banc


class DiagnosticCanal(unittest.TestCase):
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
