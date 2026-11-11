#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Tests croises sur des EXEMPLES PUBLIES, independants de mon code et du code Rust.

Cas 1 : Verhagen (TU Delft, CT4310 ch.10 "Dimensions", 2012), approche deterministe.
  https://ocw.tudelft.nl/wp-content/uploads/Lecture_11_-_Dimensions_01.pdf
  "No swell, so s= 0.05 ; slope 1:4, so plunging ; P (revetment) = 0.1 ;
   Delta = 1.65 ; N = 7000 ; S = 2
   From computation follows dn50 = 0.56  ->  rock 300/1000 kg"
  Resultat annonce : Dn50 = 0.56 m

  => c'est un point de controle EXTERNE : il ne depend ni de moi ni du Rust.

Cas 2 : Rock Manual C683 (2007) ch.5, Table 5.24 -- plages de validite.
  https://kennisbank-waterbouw.tudelft.nl/DesignCodes/rockmanual/chapter%205.pdf

Cas 3 : verification que xi_m est bien SANS dimension, quel que soit le systeme
  d'unites (test de changement d'unites g, Hs, Tm).
"""
from __future__ import annotations

import math

G = 9.81


def xi_m(hs, tm, alpha, g=G):
    """xi_m = tan(alpha)/sqrt(s_om) avec s_om = 2*pi*Hs/(g*Tm^2).
    -> xi = tan(alpha)*Tm*sqrt(g/(2*pi*Hs))
    """
    return math.tan(alpha) * tm * math.sqrt(g / (2.0 * math.pi * hs))


def xi_m_rust(hs, tm, cot_alpha, g=G):
    """La formule du code Rust, ligne 300, generalisee en g."""
    return (1.0 / cot_alpha) * tm / math.sqrt(2.0 * math.pi * g * hs)


print("=" * 78)
print("CAS 1 -- EXEMPLE PUBLIE VERHAGEN (TU Delft CT4310)")
print("=" * 78)
print("  s = 0.05, pente 1:4, P = 0.1, Delta = 1.65, N = 7000, S = 2")
print("  Resultat publie : Dn50 = 0.56 m\n")

# On ne connait pas Hs ni Tm separement ; on connait s = 0.05.
# s = 2*pi*Hs/(g*Tm^2) = 0.05   =>  xi = tan(alpha)/sqrt(s)
s = 0.05
cot_alpha = 4.0
tan_alpha = 1.0 / cot_alpha
xi = tan_alpha / math.sqrt(s)
print(f"  xi_m = tan(alpha)/sqrt(s) = {tan_alpha:.4f}/{math.sqrt(s):.6f} = {xi:.6f}")
print(f"  (pente 1:4 -> tan alpha = 0.25 ; sqrt(0.05) = {math.sqrt(s):.6f})")

xi_cr = ((6.2 / 1.0) * 0.1 ** 0.31 * math.sqrt(tan_alpha)) ** (1.0 / (0.1 + 0.5))
print(f"  xi_cr (eq. 3) = {xi_cr:.6f}")
br = "plunging" if xi < xi_cr else "surging"
print(f"  -> branche = {br}   (l'enonce dit 'so plunging')")

# Ns : formule plunging, isolee depuis Hs/(Delta*Dn50)
# Ns = 6.2 * P^0.18 * (S/sqrt(N))^0.2 * xi^-0.5
Ns = 6.2 * 0.1 ** 0.18 * (2.0 / math.sqrt(7000)) ** 0.2 * xi ** -0.5
Dn50 = 1.0 / (1.65 * Ns)  # car Ns = Hs/(Delta*Dn50) et Hs = 1 m ici (par unite de Hs)
# Plus propre : Dn50/Hs = 1/(Delta*Ns). Prenons Hs = 1 m.
print(f"\n  Ns admissible = {Ns:.6f}")
print(f"  Dn50/Hs = 1/(Delta*Ns) = 1/(1.65*{Ns:.6f}) = {1/(1.65*Ns):.6f}")
print(f"  => pour Hs = 1 m, Dn50 = {1/(1.65*Ns):.4f} m")

# Pour retrouver Dn50 = 0.56 m il faut Hs. Cherchons Hs implicite.
d50_cible = 0.56
hs_implique = d50_cible * 1.65 * Ns
print(f"\n  Si Dn50 = 0.56 m, alors Hs implique = {hs_implique:.4f} m")
tm_implique = math.sqrt(2 * math.pi * hs_implique / (G * s))
print(f"  et Tm implique (s = 0.05) = {tm_implique:.4f} s")

# Verification aller-retour : avec ce Hs et Tm, recalcule-t-on Dn50 = 0.56 ?
d50_check = hs_implique / (1.65 * Ns)
print(f"\n  CONTROLE aller-retour : Dn50 = {d50_check:.6f} m  "
      f"(cible 0.56)   {'OK' if abs(d50_check-0.56) < 1e-9 else 'ECHEC'}")
print(f"  (trivial par construction, mais confirme que Ns = {Ns:.4f} est coherent)")
print(f"  Poids Dn50 = {d50_check:.4f} m -> W50 = rho_r*g*Dn50^3 = "
      f"{2650*G*d50_check**3/1000:.1f} kN = {2650*G*d50_check**3/G/1000:.0f} kg")

# maintenant LE controle qui compte : avec la formule Rust
print("\n  --- Meme cas avec la formule xi_m du code Rust ---")
# la formule rust a besoin de Hs et Tm SEPAREMENT ; prenons les valeurs implicites
xi_r = xi_m_rust(hs_implique, tm_implique, cot_alpha)
print(f"  xi_rust = {xi_r:.6f}  (vs xi_ref = {xi:.6f})")
print(f"  rapport = {xi_r/xi:.6f}   (1/g = {1/G:.6f})")
# attention : le code refuse cot alpha >= 4 => il forcerait 'DeferlanteParTalusDoux'
# on prend quand meme la formule plunging, identique
Ns_r = 6.2 * 0.1 ** 0.18 * (2.0 / math.sqrt(7000)) ** 0.2 * xi_r ** -0.5
d50_r = hs_implique / (1.65 * Ns_r)
print(f"  Ns_rust = {Ns_r:.6f}  -> Dn50_rust = {d50_r:.4f} m")
print(f"  ECART : Dn50_rust/Dn50_vrai = {d50_r/0.56:.4f}")
print(f"  Le code Rust prescrirait Dn50 = {d50_r:.2f} m au lieu de 0.56 m")

print("\n" + "=" * 78)
print("CAS 2 -- TABLE 5.24 DU ROCK MANUAL : PLAGES DE VALIDITE")
print("=" * 78)
print("  Source : CIRIA C683 (2007) ch.5, Table 5.24")
print("  https://kennisbank-waterbouw.tudelft.nl/DesignCodes/rockmanual/chapter%205.pdf")
print("""
  | Parametre                     | Symbole    | Plage        |
  |-------------------------------|------------|--------------|
  | Angle de talus                | tan a      | 1:6 - 1:1.5  |
  | Nombre de vagues              | N          | < 7500       |
  | Cambrure fictive basee sur Tm | s_om       | 0.01 - 0.06  |
  | Parametre de similitude       | xi_m       | 0.7 - 7      |
  | Densite relative              | Delta      | 1 - 2.1      |
  | Profondeur relative au pied   | h/Hs_toe   | > 3          |
  | Permeabilite notionnelle      | P          | 0.1 - 0.6    |
  | Granulometrie armure          | Dn85/Dn15  | < 2.5        |
  | Rapport dommage/duree         | Sd/sqrt(N) | < 0.9        |
  | Nombre de stabilite           | Hs/(D Dn50)| 1 - 4        |
  | Niveau de dommage             | Sd         | 1 - 20       |
""")

print("=" * 78)
print("CAS 3 -- VERIFICATION DIMENSIONNELLE : xi_m est-il sans dimension ?")
print("=" * 78)
print("  xi = tan(a)*Tm*sqrt(g/(2*pi*Hs))")
print("  unites : [-] * [s] * sqrt([m/s2]/[m]) = [-] * [s] * [1/s] = [-]  OK")
print("\n  Test : changer d'unites (pieds, secondes) ne change pas xi.")
pied = 0.3048
hs_m, tm_s, a = 3.0, 8.0, math.atan(1 / 2.0)
v_m = xi_m(hs_m, tm_s, a)
v_ft = xi_m(hs_m / pied, tm_s, a, g=G / pied)
print(f"    en SI          : xi = {v_m:.10f}")
print(f"    en pieds       : xi = {v_ft:.10f}")
print(f"    ecart          : {abs(v_m/v_ft-1):.2e}  -> {'SANS DIMENSION, OK' if abs(v_m/v_ft-1)<1e-12 else 'PROBLEME'}")

print("\n  La formule du code Rust, elle :")
print("  xi_rust = tan(a)*Tm/sqrt(2*pi*g*Hs)")
print("  unites : [-] * [s] / sqrt([m/s2]*[m]) = [s]/[m/s] = [s^2/m]  -> PAS sans dimension")
print("  Test de changement d'unites :")
r_m = xi_m_rust(hs_m, tm_s, 2.0)
try:
    r_ft = xi_m_rust(hs_m / pied, tm_s, 2.0, g=G / pied)
    print(f"    en SI    : xi_rust = {r_m:.10f}")
    print(f"    en pieds : xi_rust = {r_ft:.10f}")
    print(f"    rapport  : {r_ft/r_m:.10f}  (pied = {pied} m)")
    print("    => la valeur CHANGE d'un facteur 1/0.3048 = 3.28 : dimensionnellement FAUX.")
except Exception as e:  # pragma: no cover
    print("  ", e)
