"""Aligne amplitude_temporelle() sur la convention corrigee de elevation().

Desormais les DEUX ondes tournent en `-wt` :
    incidente : a cos(kx - wt + phi)      -> A_inc = a e^{i(kx + phi)}
    reflechie : a cos(-kx + 2kL - wt + phi) -> A_ref = a r e^{i(-kx + 2kL + phi)}
Les deux phasors tournent dans le MEME sens `e^{-iwt}` : on les ajoute
directement, SANS conjuguer.
"""

p = "crates/scene/src/houle.rs"
t = open(p, encoding="utf-8", newline="").read()

# --- remplacer le corps de amplitude_temporelle ---
d0 = t.index("    pub fn amplitude_temporelle(&self, x: f64, y: f64) -> f64 {")
# fin = la ligne "    }" qui ferme la fonction (precedee de "(re * re + im * im).sqrt()")
fin_marqueur = "        (re * re + im * im).sqrt()\n    }\n"
f0 = t.index(fin_marqueur, d0) + len(fin_marqueur)

nouveau = '''    pub fn amplitude_temporelle(&self, x: f64, y: f64) -> f64 {
        let reflectif = self.parois == Parois::Reflechissantes;
        let r = if reflectif {
            self.coefficient_reflexion.clamp(0.0, 1.0)
        } else {
            0.0
        };
        // Les DEUX ondes tournent en `e^{-iwt}` : leurs phasors s'ajoutent
        // directement, sans conjugaison. Voir `elevation` pour la derivation.
        let mut re = 0.0;
        let mut im = 0.0;
        for c in &self.composantes {
            let psi = c.k * (x * c.cx + y * c.cy);
            // A_inc = a e^{i(psi + phase)}
            let th_inc = psi + c.phase;
            re += c.amplitude * th_inc.cos();
            im += c.amplitude * th_inc.sin();
            if r > 0.0 {
                // A_ref = a r e^{i(-psi + 2kL + phase)}
                let trajet = 2.0 * c.k * self.longueur;
                let th_ref = -psi + trajet + c.phase;
                re += c.amplitude * r * th_ref.cos();
                im += c.amplitude * r * th_ref.sin();
            }
        }
        (re * re + im * im).sqrt()
    }
'''

t = t[:d0] + nouveau + t[f0:]
open(p, "w", encoding="utf-8", newline="\n").write(t)
print("amplitude_temporelle() : somme directe des phasors (plus de conjugue)")
