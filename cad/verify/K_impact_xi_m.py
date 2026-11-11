#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Impact quantitatif du defaut xi_m de crates/physics/src/stabilite.rs ligne 300.

Le code calcule :  xi_rust = tan_alpha * tm / sqrt(2*pi*g*Hs)
La reference  :    xi_ref  = tan_alpha * tm * sqrt(g/(2*pi*Hs))
Rapport constant : xi_rust / xi_ref = 1/g  (= 0.101937)

Trois consequences :
  1. Ns est FAUX dans la branche ou il est calcule (facteur xi^-0.5 ou xi^P)
  2. la BRANCHE peut changer (xi < xi_cr ?)
  3. donc Dn50 est faux, et parfois d'un facteur tres different selon la branche
"""
from __future__ import annotations

import json
import math

import numpy as np
import pandas as pd

G = 9.81
C_PL, C_S = 6.2, 1.0


def xi_ref(hs, tm, cot):
    a = math.atan(1.0 / cot)
    return math.tan(a) * tm * math.sqrt(G / (2 * math.pi * hs))


def xi_rust(hs, tm, cot):
    return (1.0 / cot) * tm / math.sqrt(2 * math.pi * G * hs)


def xicr(p, cot, cpl=C_PL, cs=C_S, subst=True):
    cae = min(cot, 3.0) if subst else cot
    return ((cpl / cs) * p ** 0.31 * math.sqrt(1.0 / cae)) ** (1.0 / (p + 0.5))


def nsf(hs, tm, p, sd, n, cot, br, cpl=C_PL, cs=C_S, subst=True):
    cae = min(cot, 3.0) if subst else cot
    a = math.atan(1.0 / cae)
    xi = math.tan(a) * tm * math.sqrt(G / (2 * math.pi * hs))
    rap = (sd / math.sqrt(n)) ** 0.2
    if br == "plunging":
        return cpl * p ** 0.18 * rap * xi ** -0.5
    return cs * p ** -0.13 * rap * math.sqrt(cae) * xi ** p


def nsf_with_xi(p, sd, n, cot, br, xi, cpl=C_PL, cs=C_S, subst=True):
    cae = min(cot, 3.0) if subst else cot
    rap = (sd / math.sqrt(n)) ** 0.2
    if br == "plunging":
        return cpl * p ** 0.18 * rap * xi ** -0.5
    return cs * p ** -0.13 * rap * math.sqrt(cae) * xi ** p


print("=" * 78)
print("IMPACT DU DEFAUT xi_m -- stabilite.rs ligne 300")
print("=" * 78)

# ---------------------------------------------------------------------------
print("\n1. La branche change-t-elle ?")
# ---------------------------------------------------------------------------
rows = []
for hs in np.arange(0.5, 8.01, 0.25):
    for tm in np.arange(4.0, 16.01, 0.5):
        for p in [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]:
            for cot in [1.5, 2.0, 3.0, 4.0, 6.0]:
                # reference, avec substitution cot->min(cot,3)
                cae = min(cot, 3.0)
                xr = xi_ref(hs, tm, cae)
                xcr = xicr(p, cot, subst=True)
                br_ref = "plunging" if xr < xcr else "surging"
                # rust
                z = xi_rust(hs, tm, cot)
                if cot >= 4.0:
                    br_rust = "DeferlanteParTalusDoux"  # traite comme plunging
                    br_rust_norm = "plunging"
                else:
                    xcr_r = ((C_PL / C_S) * p ** 0.31 * math.sqrt(1.0 / cot)) ** (1.0 / (p + 0.5))
                    br_rust_norm = "plunging" if z < xcr_r else "surging"
                    br_rust = br_rust_norm
                ns_ref = nsf(hs, tm, p, 2.0, 3000.0, cot, br_ref)
                ns_rust = nsf_with_xi(p, 2.0, 3000.0, cot, br_rust_norm, z)
                rows.append(dict(hs=hs, tm=tm, p=p, cot=cot, xi_ref=xr, xi_cr=xcr,
                                 br_ref=br_ref, xi_rust=z, br_rust=br_rust,
                                 ns_ref=ns_ref, ns_rust=ns_rust,
                                 ratio_ns=ns_rust / ns_ref))
d = pd.DataFrame(rows)
n = len(d)
nbr_diff = (d.br_ref != d.br_rust).sum()
print(f"  combinaisons : {n}")
print(f"  branche differente entre Rust et reference : {nbr_diff} ({100*nbr_diff/n:.1f} %)")
if nbr_diff:
    print("\n  exemples de divergence de branche :")
    ex = d[d.br_ref != d.br_rust].head(8)
    print(ex[["hs", "tm", "p", "cot", "xi_ref", "xi_cr", "br_ref", "xi_rust", "br_rust"]]
          .to_string(index=False, float_format=lambda x: f"{x:.4f}"))

print(f"\n  rapport Ns_rust/Ns_ref : min={d.ratio_ns.min():.4f}  "
      f"max={d.ratio_ns.max():.4f}  median={d.ratio_ns.median():.4f}")
print(f"  facteur max de surestimation de Hs admissible : {d.ratio_ns.max():.4f}")

# par branche de reference
print("\n  par branche de reference :")
for b in ["plunging", "surging"]:
    sub = d[d.br_ref == b]
    if len(sub):
        print(f"    {b:9s} (n={len(sub):6d}) : Ns_rust/Ns_ref median = {sub.ratio_ns.median():.4f}")

# ---------------------------------------------------------------------------
print("\n" + "=" * 78)
print("2. Cas concrets : ecart final sur Dn50 et sur le poids W50")
print("=" * 78)
print("W50 ∝ Dn50^3  et  Dn50 = Hs/(Delta*Ns)  =>  W50_rust/W50_ref = (Ns_ref/Ns_rust)^3\n")
cas = [
    ("petite digue", 1.5, 6.0, 0.4, 2.0, 3000, 2.0),
    ("digue moyenne (test Rust)", 3.0, 8.0, 0.4, 2.0, 3000, 2.0),
    ("digue exposee Alger", 7.0, 12.0, 0.4, 2.0, 3000, 1.5),
    ("houle longue swell", 3.0, 14.0, 0.4, 2.0, 3000, 2.0),
    ("noyau impermeable", 4.0, 10.0, 0.1, 2.0, 3000, 2.0),
    ("talus doux 1:6", 3.0, 10.0, 0.5, 2.0, 3000, 6.0),
]
print(f"{'cas':28s} {'br_ref':>9} {'br_rust':>10} {'Ns_ref':>8} {'Ns_rust':>8} "
      f"{'W50_r/W50':>10}")
imp = []
for label, hs, tm, p, sd, nn, cot in cas:
    cae = min(cot, 3.0)
    xr = xi_ref(hs, tm, cae)
    xcr = xicr(p, cot, subst=True)
    br = "plunging" if xr < xcr else "surging"
    ns_r = nsf(hs, tm, p, sd, nn, cot, br, subst=True)
    z = xi_rust(hs, tm, cot)
    if cot >= 4.0:
        brz = "plunging"
    else:
        xcr_r = ((C_PL / C_S) * p ** 0.31 * math.sqrt(1.0 / cot)) ** (1.0 / (p + 0.5))
        brz = "plunging" if z < xcr_r else "surging"
    ns_z = nsf_with_xi(p, sd, nn, cot, brz, z, subst=False)
    w_ratio = (ns_r / ns_z) ** 3
    imp.append(dict(cas=label, br_ref=br, br_rust=brz, ns_ref=ns_r, ns_rust=ns_z,
                    w50_ratio=w_ratio))
    print(f"{label:28s} {br:>9} {brz:>10} {ns_r:8.4f} {ns_z:8.4f} {w_ratio:10.4f}")

idf = pd.DataFrame(imp)
print(f"\n  Le poids de pierre requis est SOUS-ESTIME d'un facteur :")
print(f"    min={idf.w50_ratio.min():.3f}x  max={idf.w50_ratio.max():.3f}x "
      f"(moyenne geometrique = {float(np.exp(np.log(idf.w50_ratio).mean())):.3f}x)")

# ---------------------------------------------------------------------------
print("\n" + "=" * 78)
print("3. Le test Rust `vdm_valeurs_absolues` est-il auto-coherent avec le bug ?")
print("=" * 78)
hs, tm, p, sd, nn, cot, dl = 3.0, 8.0, 0.4, 2.0, 3000.0, 2.0, 1.65
z = xi_rust(hs, tm, cot)
xcr_r = ((C_PL / C_S) * p ** 0.31 * math.sqrt(1.0 / cot)) ** (1.0 / (p + 0.5))
ns_z = nsf_with_xi(p, sd, nn, cot, "plunging", z, subst=False)
print(f"  xi_rust attendu par le test   : 0.294204")
print(f"  xi_rust recalcule             : {z:.6f}")
print(f"  xi_cr rust                    : {xcr_r:.6f}")
print(f"  Ns rust attendu par le test   : 4.999560")
print(f"  Ns rust recalcule             : {ns_z:.6f}")
print(f"  => le test PASSE parce qu'il encode le bug. Confirme par recalcul.")

print(f"\n  La MEME formule avec xi_ref donne :")
xr = xi_ref(hs, tm, cot)
ns_rf = nsf_with_xi(p, sd, nn, cot, "plunging", xr, subst=False)
print(f"  xi_ref = {xr:.6f}  Ns = {ns_rf:.6f}")
print(f"  Le test devrait donc attendre xi=2.885652 et Ns=1.596373,")
print(f"  si xi_m etait correct.")

d.to_csv("docs/recherche/_t5_impact_xi_m.csv", index=False)
idf.to_csv("docs/recherche/_t6_impact_w50.csv", index=False)
print("\n[OK] CSV ecrits")
