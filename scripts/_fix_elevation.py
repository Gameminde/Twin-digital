"""Corrige le signe temporel de l'onde reflechie dans elevation()."""

p = "crates/scene/src/houle.rs"
t = open(p, encoding="utf-8", newline="").read()

debut_marqueur = "            if r > 0.0 {"
fin_marqueur = "                eta += reflechie;\n            }\n"

debut = t.index(debut_marqueur)
fin = t.index(fin_marqueur, debut) + len(fin_marqueur)

nouveau = """            if r > 0.0 {
                // L'ONDE STATIONNAIRE — la correction qui a demande trois essais.
                //
                // Une onde `a·cos(k·x − ωt)` qui rencontre une paroi en `x = L`
                // revient en sens oppose DANS L'ESPACE, mais conserve son sens
                // de rotation DANS LE TEMPS :
                //
                //     a·cos(k·(2L − x) − ωt) = a·cos(−k·x + 2kL − ωt)
                //
                // Le signe de `ωt` est donc le MEME que celui de l'incidente.
                //
                // Trois versions successives se sont trompees ici :
                //
                // 1. `cos(ψ + ωt)` : meme direction spatiale, temps inverse.
                //    Mesure : amplitude entre 0,0027 et 0,0199 m pour 2a = 0,0200 m,
                //    sans jamais le doublement ni l'annulation.
                // 2. `cos(−ψ + ωt)` : sens spatial inverse, temps TOUJOURS inverse.
                //    Mesure : amplitude temporelle CONSTANTE en x (0,008406 m
                //    partout). Ce n'est plus une onde stationnaire mais deux ondes
                //    d'amplitudes inegales : une onde PROGRESSIVE d'amplitude
                //    reduite. C'est cet essai qui a montre que le signe du TEMPS
                //    etait le point decisif, pas celui de l'espace.
                // 3. la forme ci-dessous : `−k·x` ET `−ωt`.
                //
                // La somme donne alors l'amplitude enveloppe `2a·|cos(kx − kL)|` :
                // ventres a 2a, noeuds a 0, FIXES en x. C'est le clapotis.
                let trajet = 2.0 * c.k * self.longueur;
                let psi_retour = -psi;
                let reflechie =
                    c.amplitude * r * (psi_retour + trajet - c.omega * t + c.phase).cos();
                eta += reflechie;
            }
"""

t = t[:debut] + nouveau + t[fin:]
open(p, "w", encoding="utf-8", newline="\n").write(t)
print("elevation() corrigee : -omega*t dans l'echo")
