"""Contrôles du diagnostic indépendants des CSV du banc."""
import unittest

import numpy as np

import check_echanges_p01 as banc


class DiagnosticCanal(unittest.TestCase):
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
