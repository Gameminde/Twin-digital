#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Preuve algebrique de la CONTINUITE de Van der Meer a xi_m = xi_cr.

Question du lead : "la transition a xi_cr est-elle CONTINUE ? Si Ns saute d'un
facteur 2 en passant xi_cr, la formule est piegeuse."

Reponse : par CONSTRUCTION, elle est exactement continue, et xi_cr EST
defini comme l'intersection des deux formules.

Source : Van der Meer (1988b), these TU Delft, eq. 3.25 :
  "The transition from plunging to surging waves is described by the
   INTERSECTION OF BOTH FORMULAE"
http://resolver.tudelft.nl/uuid:67e5692c-0905-4ddd-8487-37fdda9af6b4

Ce script verifie symboliquement avec sympy que :
  Ns_plunging(xi) == Ns_surging(xi)   ssi   xi == xi_cr(P, cot alpha)
pour TOUTES les valeurs de P, cot alpha, Sd, N.
"""
from __future__ import annotations

import math

import sympy as sp

G = sp.Rational("9.81")

# --- symboles ---------------------------------------------------------------
xi, P, ca, Nw, Sd = sp.symbols("xi P ca N Sd", positive=True)
cpl, cs = sp.symbols("cpl cs", positive=True)

tan_a = 1 / ca

# --- les deux formules Van der Meer, telles qu'imprimees --------------------
rap = (Sd / sp.sqrt(Nw)) ** sp.Rational(1, 5)

# [S1] eq.(1) plunging : Ns = cpl * P^0.18 * (Sd/sqrt(N))^0.2 * xi^-0.5
ns_pl = cpl * P ** sp.Rational(18, 100) * rap * xi ** sp.Rational(-1, 2)

# [S1] eq.(2) surging : Ns = cs * P^-0.13 * (Sd/sqrt(N))^0.2 * sqrt(cot a) * xi^P
ns_su = cs * P ** sp.Rational(-13, 100) * rap * sp.sqrt(ca) * xi ** P

print("=" * 78)
print("A. LES DEUX FORMULES")
print("=" * 78)
print("  Ns_plunging =", sp.simplify(ns_pl))
print("  Ns_surging  =", sp.simplify(ns_su))

# --- intersection -----------------------------------------------------------
print("\n" + "=" * 78)
print("B. INTERSECTION : on pose Ns_plunging == Ns_surging et on resout en xi")
print("=" * 78)
eq = sp.Eq(ns_pl, ns_su)
sol = sp.solve(eq, xi)
print("  solutions symboliques en xi :")
for s in sol:
    print("   ", sp.simplify(s))

# On prend la solution reelle positive
xi_int = None
for s in sol:
    s_s = sp.simplify(s)
    # la solution interessante contient P et ca
    if s_s.free_symbols and (P in s_s.free_symbols) and (ca in s_s.free_symbols):
        xi_int = s_s
        break
print("\n  resolution isole :")
xi_int = sp.simplify(sp.solve(eq, xi)[0])
print("  xi_intersection =", xi_int)

# --- comparer a xi_cr tel que publie ---------------------------------------
print("\n" + "=" * 78)
print("C. COMPARAISON AVEC xi_cr PUBLIE (eq. 3 de Van der Meer 2021)")
print("=" * 78)
xi_cr_publie = ((cpl / cs) * P ** sp.Rational(31, 100) * sp.sqrt(tan_a)) ** (
    1 / (P + sp.Rational(1, 2))
)
print("  xi_cr (forme publiee) =", xi_cr_publie)
print("  xi_intersection       =", xi_int)

diff = sp.simplify(sp.log(sp.simplify(xi_int / xi_cr_publie)))
print("\n  log(intersection / publie) =", diff)

# test numerique sur tout le domaine
print("\n  Verification numerique sur 6 * 5 combinaisons (P, cot alpha) :")
import numpy as np
P_vals = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]
ca_vals = [1.5, 2.0, 3.0, 4.0, 6.0]
maxerr = 0.0
worst = None
for Pv in P_vals:
    for cav in ca_vals:
        # cot alpha effectif : min(cot, 3) selon la regle Van der Meer
        cae = min(cav, 3.0)
        xcr_theorie = float(
            ((6.2 / 1.0) * Pv ** 0.31 * math.sqrt(1.0 / cae)) ** (1.0 / (Pv + 0.5))
        )
        # intersection numerique, calculee par solveur independant
        from scipy.optimize import brentq

        def f(x):
            npl = 6.2 * Pv ** 0.18 * x ** -0.5
            nsu = 1.0 * Pv ** -0.13 * math.sqrt(cae) * x ** Pv
            return npl - nsu

        x_int = brentq(f, 1e-6, 1e3)
        err = abs(x_int / xcr_theorie - 1.0)
        if err > maxerr:
            maxerr = err
            worst = (Pv, cav, x_int, xcr_theorie)
print(f"    ecart max = {maxerr:.3e}  (pire cas P={worst[0]}, cot a={worst[1]})")
print(f"      intersection numerique = {worst[2]:.10f}")
print(f"      xi_cr publie           = {worst[3]:.10f}")

# --- consequence : continuite EXACTE ---------------------------------------
print("\n" + "=" * 78)
print("D. CONSEQUENCE : LA TRANSITION EST EXACTEMENT CONTINUE")
print("=" * 78)
print("  Puisque xi_cr est DEFINi comme l'intersection des deux formules,")
print("  Ns a xi_cr est identique par les deux branches. Il n'y a PAS de saut.")
print("  La fonction Ns(xi) est continue mais NON DERIVABLE a xi_cr")
print("  (les deux branches ont des pentes differentes).")

# verification numerique de la continuite
print("\n  Verification numerique (P = 0.4, cot alpha = 2) :")
Pv, cae = 0.4, 2.0
xcr = float(((6.2 / 1.0) * Pv ** 0.31 * math.sqrt(1 / cae)) ** (1.0 / (Pv + 0.5)))
for eps in [1e-3, 1e-6, 1e-9, 1e-12]:
    xl = xcr * (1 - eps)
    xr = xcr * (1 + eps)
    npl = 6.2 * Pv ** 0.18 * xl ** -0.5
    nsu = 1.0 * Pv ** -0.13 * math.sqrt(cae) * xr ** Pv
    print(
        f"    eps={eps:.0e}  Ns(xcr-)={npl:.12f}  Ns(xcr+)={nsu:.12f}  "
        f"rel={abs(npl/nsu-1):.2e}"
    )

# --- et les derivees --------------------------------------------------------
print("\n" + "=" * 78)
print("E. LES PENTES (d Ns / d xi) DES DEUX COTES : differentes -> point anguleux")
print("=" * 78)
print("  d/dxi [cpl P^0.18 (Sd/sqrt N)^0.2 xi^-0.5] = -0.5 * Ns_pl / xi")
print("  d/dxi [cs P^-0.13 (Sd/sqrt N)^0.2 sqrt(cot a) xi^P] = P * Ns_su / xi")
print("  A l'intersection Ns_pl = Ns_su = Ns*, donc :")
print("    pente gauche = -0.5 * Ns*/xi_cr")
print("    pente droite = +P   * Ns*/xi_cr")
print("  Rapport des pentes = -2P  (toujours negatif : V-coup ou point anguleux)")
for Pv in [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]:
    print(f"    P={Pv:.1f} -> rapport des pentes = {-2*Pv:+.2f}")
print("\n  => La fonction est CONTINUE mais C0 seulement (non C1).")
print("     Pour un solveur numerique en Hs, le point anguleux peut provoquer")
print("     une convergence lente ou une oscillation autour de xi_cr.")
print("     MAIS il n'y a AUCUN saut de valeur : pas de risque de double solution.")

print("\n" + "=" * 78)
print("F. VERDICT")
print("=" * 78)
print("  CONTINUITE : OUI, exacte (saut = 0 numeriquement, a 1e-12 pres).")
print("  Le motif est structurel : xi_cr EST l'intersection. Ce n'est pas une")
print("  coincidence de calibration mais une definition.")
print("  RISQUE RESIDUEL : derivee discontinue (point anguleux), pas de saut.")
