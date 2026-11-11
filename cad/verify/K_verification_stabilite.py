#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
K -- Verification independante du module `crates/physics/src/stabilite.rs`.

But : reproduire Hudson (Rock Manual eq. 5.133) et Van der Meer (eq. 5.136-5.138)
SANS lire leur code, depuis les sources primaires, puis comparer.

SOURCES PRIMAIRES (lu en ligne) :
  [S1] Van der Meer, J.W. (2021), "Rock Armour Slope Stability under Wave Attack;
       the Van der Meer Formula revisited", J. Coastal Hydraulic Structures.
       https://www.vandermeerconsulting.nl/downloads/JCHS_2021_Rock_slopes.pdf
       -> Eq. (1) plunging, Eq. (2) surging, Eq. (3) xi_mc, s_om = 2*pi*Hs/(g*Tm^2)
  [S2] Van der Meer (1998), ch.11, vandermeerconsulting.nl/downloads/stability_b/1998_vandermeer_ch11.pdf
       -> eq. (6),(7),(8),(9) + note "cot alpha > 3 -> use cot alpha = 3"
  [S3] Van der Meer (1988b) these TU Delft, eq. 3.23, 3.24, 3.25 + sigma(6.2)=0.4 (6.5%), sigma(1.0)=0.08 (8%)
       http://resolver.tudelft.nl/uuid:67e5692c-0905-4ddd-8487-37fdda9af6b4
  [S4] breakwater lib (open source, reference implementation), hudson + vandermeer_deep
       https://breakwater.readthedocs.io/en/latest/_modules/breakwater/core/stability.html

Conventions : SI, Ns = Hs/(Delta*Dn50) [-], Hs [m], Tm [s], g = 9.81 m/s2.
"""
from __future__ import annotations

import itertools
import json
import math
from dataclasses import dataclass, asdict

import numpy as np
import pandas as pd

G = 9.81

# ---------------------------------------------------------------------------
# Coefficients Van der Meer [S1] eq.(1)(2), [S3] eq. 3.23/3.24
# ---------------------------------------------------------------------------
C_PL = 6.2
C_S = 1.0
SIGMA_C_PL = 0.4   # [S3] "the standard deviation of the coefficient 6.2 amounted to 0.4 (6.5%)"
SIGMA_C_S = 0.08   # [S3] "for the coefficient 1.0 this amounted to 0.08 (8%)"


# ---------------------------------------------------------------------------
# VdM -- implementation de reference, ecrite depuis les equations imprimees
# ---------------------------------------------------------------------------
def s_om(hs: float, tm: float) -> float:
    """Cambrure notionnelle. [S1] : som = 2*pi*Hs/(g*Tm^2)."""
    return 2.0 * math.pi * hs / (G * tm * tm)


def xi_m_reference(hs: float, tm: float, alpha: float) -> float:
    """Iribarren / surf similarity. [S1] : xi_m = tan(alpha) / sqrt(som).

    Developpe : xi_m = tan(alpha) * Tm * sqrt(g / (2*pi*Hs)).
    """
    return math.tan(alpha) / math.sqrt(s_om(hs, tm))


def xi_m_developpe_alt(hs: float, tm: float, alpha: float) -> float:
    """Forme algebriquement equivalente, ecrite autrement, pour un test croise."""
    return math.tan(alpha) * tm * math.sqrt(G / (2.0 * math.pi * hs))


def xi_m_comme_rust(hs: float, tm: float, cot_alpha: float) -> float:
    """Reproduit EXACTEMENT la ligne 300 de stabilite.rs :
        tan_alpha * tm / sqrt(TAU * G * hs)
    (formule telle qu'ecrite dans le code Rust, pour diagnostiquer)
    """
    tan_alpha = 1.0 / cot_alpha
    return tan_alpha * tm / math.sqrt(2.0 * math.pi * G * hs)


def u(hs, tm, alpha):
    """H* / L* : cambrure adimensionnelle H/L. [S3] eq. 2.18."""
    return s_om(hs, tm)


# ---------------------------------------------------------------------------
# Branch selection
# ---------------------------------------------------------------------------
def cot_alpha_effectif(cot_alpha: float) -> float:
    """[S2] : 'In those situations, where cotalpha > 3 ... one should use
    cotalpha = 3 in equation 7, also for calculation of xi_m.'
    [S1] : 'For cotalpha >= 3 one should use cotalpha = 3 to calculate the
    critical breaker parameter with Eq. 3.'"""
    return min(cot_alpha, 3.0)


def xi_cr(p: float, cot_alpha: float, cpl: float = C_PL, cs: float = C_S) -> float:
    """[S1] eq.(3) / [S2] eq.(8) : xi_mc = [ (cpl/cs) * P^0.31 * sqrt(tan alpha) ]^(1/(P+0.5)).
    sqrt(tan alpha) = 1/sqrt(cot alpha)."""
    tan_alpha = 1.0 / cot_alpha
    return ((cpl / cs) * p ** 0.31 * math.sqrt(tan_alpha)) ** (1.0 / (p + 0.5))


def xi_cr_gentle_slope(p: float, cpl: float = C_PL, cs: float = C_S) -> float:
    """[S2] eq.(9) : variante talus doux, 3.58*P^0.31 -> (1/(P+0.5)).
    Note : 3.58 == cpl/cs / sqrt(3) = 6.2/sqrt(3). Verification de coherence."""
    return ((cpl / cs / math.sqrt(3.0)) * p ** 0.31) ** (1.0 / (p + 0.5))


def branche_reference(hs, tm, p, cot_alpha, cpl=C_PL, cs=C_S):
    """Branche selon la regle Van der Meer d'origine.

    Regle explicite de la source :
      - xi_cr est calcule avec cot_alpha_effectif = min(cot_alpha, 3)
      - xi_m est calcule avec cot_alpha_effectif = min(cot_alpha, 3)
      - xi < xi_cr -> plunging, sinon surging
    NB : PAS de "cot alpha >= 4 => toujours plunging". Voir rapport.
    """
    ca_eff = cot_alpha_effectif(cot_alpha)
    alpha_eff = math.atan(1.0 / ca_eff)
    xi = xi_m_reference(hs, tm, alpha_eff)
    xcr = xi_cr(p, ca_eff, cpl, cs)
    return ("plunging" if xi < xcr else "surging"), xi, xcr


def branche_comme_rust(hs, tm, p, cot_alpha):
    """Reproduit la logique des lignes 335-347 de stabilite.rs."""
    xi = xi_m_comme_rust(hs, tm, cot_alpha)
    if cot_alpha >= 4.0:
        return "DeferlanteParTalusDoux", xi
    tan_alpha = 1.0 / cot_alpha
    xcr = ((C_PL / C_S) * p ** 0.31 * math.sqrt(tan_alpha)) ** (1.0 / (p + 0.5))
    return ("Deferlante" if xi < xcr else "Glissante"), xi


def ns_reference(hs, tm, p, sd, n_waves, cot_alpha, branche=None, cpl=C_PL, cs=C_S):
    """Ns = Hs/(Delta*Dn50) admissible.

    [S1] eq.(1) plunging : Ns = cpl * P^0.18 * (Sd/sqrt(N))^0.2 * xi_m^-0.5
    [S1] eq.(2) surging : Ns = cs * P^-0.13 * (Sd/sqrt(N))^0.2 * sqrt(cot alpha) * xi_m^P
    """
    if branche is None:
        branche, _, _ = branche_reference(hs, tm, p, cot_alpha, cpl, cs)
    ca_eff = cot_alpha_effectif(cot_alpha)
    alpha_eff = math.atan(1.0 / ca_eff)
    xi = xi_m_reference(hs, tm, alpha_eff)
    rap = (sd / math.sqrt(n_waves)) ** 0.2
    if branche == "plunging":
        return cpl * p ** 0.18 * rap * xi ** -0.5
    return cs * p ** (-0.13) * rap * math.sqrt(ca_eff) * xi ** p


def ns_comme_rust(hs, tm, p, sd, n_waves, cot_alpha):
    """Reproduit les lignes 382-396 de stabilite.rs, y compris xi_m ligne 300."""
    br, xi = branche_comme_rust(hs, tm, p, cot_alpha)
    rap = (sd / math.sqrt(n_waves)) ** 0.2
    tan_alpha = 1.0 / cot_alpha
    if br in ("Deferlante", "DeferlanteParTalusDoux"):
        return C_PL * p ** 0.18 * rap * xi ** -0.5, br
    ns = C_S * p ** (-0.13) * rap * (1.0 / math.sqrt(tan_alpha)) * xi ** p
    return ns, br


# ---------------------------------------------------------------------------
# Hudson -- Rock Manual eq. 5.133
# ---------------------------------------------------------------------------
def hudson_w50(hs, kd, delta, cot_alpha, rho_r):
    """W50 = rho_r * g * H^3 / (KD * Delta^3 * cot alpha)   [N].
    [S4] hudson() ecrit Dn50 = H/(Delta*(Kd/tan alpha)^(1/3)) ; equivalent."""
    h = hs
    return rho_r * G * h ** 3 / (kd * delta ** 3 * cot_alpha)


def hudson_w50_via_dn50(hs, kd, delta, cot_alpha, rho_r):
    """Voie independante : Dn50 puis W50 = rho_r*g*Dn50^3. Doit coincider."""
    tan_alpha = 1.0 / cot_alpha
    dn50 = hs / (delta * (kd / tan_alpha) ** (1.0 / 3.0))
    return rho_r * G * dn50 ** 3


# ---------------------------------------------------------------------------
# Rapport
# ---------------------------------------------------------------------------
def fmt(x, n=4):
    if x is None or (isinstance(x, float) and (math.isnan(x) or math.isinf(x))):
        return "n/a"
    return f"{x:.{n}f}"


def section(title):
    print("\n" + "=" * 78)
    print(title)
    print("=" * 78)


def main():
    out = {}

    # ------------------------------------------------------------------
    section("0. TESTS DE COHERENCE INTERNE DE MA PROPRE IMPLEMENTATION")
    # ------------------------------------------------------------------
    # xi_m : trois ecritures algebriquement identiques doivent coincider
    cases = [(0.5, 4, 1.5), (3.0, 8.0, 2.0), (8.0, 16.0, 6.0), (2.0, 12.0, 3.0)]
    print("\nxi_m : forme de reference vs forme developpee alteree")
    max_dev = 0.0
    for hs, tm, ca in cases:
        a = math.atan(1.0 / ca)
        v1 = xi_m_reference(hs, tm, a)
        v2 = xi_m_developpe_alt(hs, tm, a)
        dev = abs(v1 / v2 - 1.0)
        max_dev = max(max_dev, dev)
        print(f"  Hs={hs:4.1f} Tm={tm:5.1f} cot={ca:3.1f} -> xi={v1:8.5f} / {v2:8.5f}  dev={dev:.2e}")
    print(f"  ecart max = {max_dev:.3e}  -> {'OK' if max_dev < 1e-12 else 'ALERTE'}")

    # eq.(9) doit egaler eq.(8) avec cot_alpha=3
    print("\neq.(9) (talus doux, 3.58) vs eq.(8) avec cot alpha = 3 :")
    max_dev2 = 0.0
    for p in [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]:
        e8 = xi_cr(p, 3.0)
        e9 = xi_cr_gentle_slope(p)
        dev = abs(e8 / e9 - 1.0)
        max_dev2 = max(max_dev2, dev)
    print(f"  ecart max = {max_dev2:.3e}  -> {'OK (6.2/sqrt(3) = 3.5796)' if max_dev2 < 1e-12 else 'ALERTE'}")

    # Hudson : deux voies
    print("\nHudson : voie W50 directe vs voie Dn50 :")
    h1 = hudson_w50(2.0, 3.5, 1.65, 1.5, 2650.0)
    h2 = hudson_w50_via_dn50(2.0, 3.5, 1.65, 1.5, 2650.0)
    print(f"  W50 = {h1:.4f} N / {h2:.4f} N  dev={abs(h1/h2-1):.2e}")
    out["hudson_cas_test_W50_N"] = h1
    out["hudson_cas_test_kg"] = h1 / G

    # ------------------------------------------------------------------
    section("1. LE XI_M DU CODE RUST -- CONTROLE DIMENSIONNEL")
    # ------------------------------------------------------------------
    print("\nComparaison xi_m : reference (Van der Meer 2021) vs l.300 de stabilite.rs")
    print(f"{'Hs':>5} {'Tm':>5} {'cot a':>6} {'xi_ref':>10} {'xi_rust':>10} {'rapport':>9}")
    rows = []
    for hs, tm, ca in cases:
        a = math.atan(1.0 / ca)
        r = xi_m_reference(hs, tm, a)
        z = xi_m_comme_rust(hs, tm, ca)
        rows.append((hs, tm, ca, r, z, z / r))
        print(f"{hs:5.1f} {tm:5.1f} {ca:6.1f} {r:10.5f} {z:10.5f} {z/r:9.5f}")
    ratios = [r[5] for r in rows]
    print(f"\n  rapport xi_rust/xi_ref : min={min(ratios):.6f} max={max(ratios):.6f}")
    print(f"  1/sqrt(g) = {1/math.sqrt(G):.6f}   sqrt(g) = {math.sqrt(G):.6f}")
    # Analyse dimensionnelle
    print("\n  Analyse dimensionnelle :")
    print("    xi_ref  = tan(a)*Tm*sqrt(g/(2*pi*Hs))   -> sqrt(g) AU NUMERATEUR")
    print("    xi_rust = tan(a)*Tm/sqrt(2*pi*g*Hs)     -> sqrt(g) AU DENOMINATEUR")
    print("    d'ou xi_rust/xi_ref = 1/g en module... verifions numeriquement")
    print(f"    ratio calcule 1/g = {1/G:.6f}")
    out["xi_rust_sur_xi_ref"] = ratios
    out["xi_rust_sur_xi_ref_moyen"] = float(np.mean(ratios))

    # ------------------------------------------------------------------
    section("2. CAS DE REFERENCE DU TEST Rust `vdm_valeurs_absolues`")
    # ------------------------------------------------------------------
    hs, tm, n, sd, p, ca, dl = 3.0, 8.0, 3000.0, 2.0, 0.4, 2.0, 1.65
    br, xi, xcr = branche_reference(hs, tm, p, ca)
    ns_ref = ns_reference(hs, tm, p, sd, n, ca, br)
    ns_rust, br_rust = ns_comme_rust(hs, tm, p, sd, n, ca)
    print(f"\nCas : Hs={hs} Tm={tm} N={n} Sd={sd} P={p} cot a={ca} Delta={dl}")
    print(f"  REFERENCE : xi_m = {xi:.6f}  xi_cr = {xcr:.6f}  branche = {br}")
    print(f"              Ns   = {ns_ref:.6f}")
    print(f"  RUST      : xi_m = {xi_m_comme_rust(hs,tm,ca):.6f}  branche = {br_rust}")
    print(f"              Ns   = {ns_rust:.6f}   (le test Rust attend 4.999560)")
    print(f"  RATIO Ns_ref / Ns_rust = {ns_ref/ns_rust:.4f}")
    print(f"  Hs admissible (Dn50=1m) : ref={ns_ref*dl:.4f} m  rust={ns_rust*dl:.4f} m")
    out["cas_ref"] = {
        "xi_ref": xi, "xi_cr": xcr, "branche_ref": br, "Ns_ref": ns_ref,
        "xi_rust": xi_m_comme_rust(hs, tm, ca), "branche_rust": br_rust, "Ns_rust": ns_rust,
    }

    # ------------------------------------------------------------------
    section("3. BALAYAGE DU DOMAINE -- STABILITE ET COHERENCE DE BRANCHE")
    # ------------------------------------------------------------------
    hs_grid = np.arange(0.5, 8.0 + 1e-9, 0.25)
    tm_grid = np.arange(4.0, 16.0 + 1e-9, 0.5)
    n_grid = [1000.0, 2000.0, 3000.0, 5000.0, 7500.0]
    sd_grid = [2.0, 5.0, 8.0, 12.0]
    p_grid = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]
    ca_grid = [1.5, 2.0, 3.0, 4.0, 6.0]
    dl_grid = [1.2, 1.65, 2.0]

    recs = []
    for hs in hs_grid:
        for tm in tm_grid:
            for n in n_grid:
                for sd in sd_grid:
                    for p in p_grid:
                        for ca in ca_grid:
                            try:
                                br, xi, xcr = branche_reference(hs, tm, p, ca)
                                ns = ns_reference(hs, tm, p, sd, n, ca, br)
                            except (ValueError, ZeroDivisionError, OverflowError):
                                continue
                            recs.append(dict(
                                hs=hs, tm=tm, n=n, sd=sd, p=p, cot=ca, delta=1.65,
                                xi=xi, xi_cr=xcr, branche=br, ns=ns,
                                ratio=xi / xcr, som=s_om(hs, tm),
                            ))
    df = pd.DataFrame(recs)
    print(f"\n{len(df)} combinaisons evaluees.")
    print(f"  Ns non fini / <= 0 : {(~np.isfinite(df.ns)).sum()} / {(df.ns <= 0).sum()}")
    print(f"  Ns min = {df.ns.min():.4f}   max = {df.ns.max():.4f}")
    print(f"  repartition : plunging = {(df.branche=='plunging').sum()}  "
          f"surging = {(df.branche=='surging').sum()}")

    # coherence branche <-> xi/xi_cr
    ok_pl = ((df.branche == "plunging") & (df.ratio < 1.0)).sum()
    ok_su = ((df.branche == "surging") & (df.ratio >= 1.0)).sum()
    tot_pl = (df.branche == "plunging").sum()
    tot_su = (df.branche == "surging").sum()
    print(f"  coherence : plunging avec xi<xi_cr : {ok_pl}/{tot_pl} ; "
          f"surging avec xi>=xi_cr : {ok_su}/{tot_su}")
    out["balayage"] = {
        "n_combinaisons": len(df),
        "ns_min": float(df.ns.min()), "ns_max": float(df.ns.max()),
        "n_plunging": int(tot_pl), "n_surging": int(tot_su),
    }

    # zone de transition
    zone = df[(df.ratio > 0.8) & (df.ratio < 1.25)]
    print(f"\n  combinaisons dans la zone de transition 0.8 < xi/xi_cr < 1.25 : {len(zone)}"
          f" ({100*len(zone)/len(df):.2f} %)")
    out["zone_transition_pct"] = 100 * len(zone) / len(df)

    # ------------------------------------------------------------------
    section("4. *** QUESTION CRITIQUE *** CONTINUITE A xi_cr")
    # ------------------------------------------------------------------
    print("On evalue Ns des DEUX cotes de xi_cr sur un meme cas, par variation continue.")
    print("Saut relatif = |Ns_plunging(xi_cr-) - Ns_surging(xi_cr+)| / moyenne\n")

    jump_recs = []
    print(f"{'P':>5} {'cot a':>6} {'xi_cr':>8} {'Ns_pl-':>10} {'Ns_su+':>10} {'saut':>8} {'facteur':>8}")
    for p in p_grid:
        for ca in [1.5, 2.0, 3.0]:
            xcr = xi_cr(p, ca)
            # inverser xi_cr en Hs pour un Tm fixe : xi = tanA*Tm*sqrt(g/(2pi Hs))
            tm0 = 10.0
            a = math.atan(1.0 / ca)
            # xi = tanA*sqrt(g*Tm^2/(2*pi*Hs)) -> Hs = tanA^2*g*Tm^2/(2*pi*xi^2)
            hs_at = math.tan(a) ** 2 * G * tm0 ** 2 / (2 * math.pi * xcr ** 2)
            eps = 1e-7
            n0, sd0 = 3000.0, 2.0
            ns_pl = ns_reference(hs_at, tm0, p, sd0, n0, ca, "plunging")
            ns_su = ns_reference(hs_at, tm0, p, sd0, n0, ca, "surging")
            jump = abs(ns_pl - ns_su) / (0.5 * (ns_pl + ns_su))
            factor = ns_pl / ns_su
            jump_recs.append(dict(p=p, cot=ca, xi_cr=xcr, ns_pl=ns_pl, ns_su=ns_su,
                                  jump=jump, factor=factor, hs_at=xcr))
            print(f"{p:5.1f} {ca:6.1f} {xcr:8.4f} {ns_pl:10.4f} {ns_su:10.4f} "
                  f"{100*jump:7.2f}% {factor:8.4f}")
    jdf = pd.DataFrame(jump_recs)
    print(f"\n  Saut relatif : min={100*jdf.jump.min():.2f}%  max={100*jdf.jump.max():.2f}%  "
          f"moyen={100*jdf.jump.mean():.2f}%")
    print(f"  Facteur Ns_plunging/Ns_surging : min={jdf.factor.min():.4f}  max={jdf.factor.max():.4f}")
    jdf.to_csv("docs/recherche/_t1_discontinuite.csv", index=False)
    out["discontinuite"] = {
        "saut_relatif_pct_min": float(100*jdf.jump.min()),
        "saut_relatif_pct_max": float(100*jdf.jump.max()),
        "saut_relatif_pct_moyen": float(100*jdf.jump.mean()),
        "facteur_min": float(jdf.factor.min()),
        "facteur_max": float(jdf.factor.max()),
    }

    # balayage fin AUTOUR de xi_cr : est-ce que Ns saute ou est-ce continu ?
    print("\nBalayage fin autour de xi_cr (P=0.4, cot a=2), en faisant varier Tm :")
    p, ca = 0.4, 2.0
    xcr = xi_cr(p, ca)
    print(f"  xi_cr = {xcr:.6f}")
    print(f"  {'xi':>9} {'branch':>9} {'Ns':>10}")
    prev = None
    max_rel_jump = 0.0
    jump_at = None
    for xi in np.linspace(xcr * 0.97, xcr * 1.03, 121):
        a = math.atan(1.0 / ca)
        hs = math.tan(a) ** 2 * G * 10.0 ** 2 / (2 * math.pi * xi ** 2)
        br = "plunging" if xi < xcr else "surging"
        ns = ns_reference(hs, 10.0, p, 2.0, 3000.0, ca, br)
        if prev is not None:
            rj = abs(ns - prev[1]) / (0.5 * (ns + prev[1]))
            if rj > max_rel_jump:
                max_rel_jump = rj
                jump_at = (prev[0], xi, prev[1], ns)
        prev = (xi, ns)
    if jump_at:
        print(f"  plus grand saut d'un pas a l'autre : {100*max_rel_jump:.2f}%")
        print(f"    entre xi={jump_at[0]:.6f} et xi={jump_at[1]:.6f} "
              f"(Ns {jump_at[2]:.4f} -> {jump_at[3]:.4f})")
    out["balayage_fin_saut_max_pct"] = float(100 * max_rel_jump)

    # ------------------------------------------------------------------
    section("5. LIMITE cot alpha >= 4 -- REGLE DU CODE vs REGLE VAN DER MEER")
    # ------------------------------------------------------------------
    print("Le code Rust (l.335, 218) applique :'cot a >= 4 -> uniquement eq. 5.136'.")
    print("La source Van der Meer dit :'cot a >= 3 -> utiliser cot a = 3' (dans xi_cr ET xi_m).")
    print("\nTest : meme condition de houle, cot a = 3.99 puis 4.00")
    hs0, tm0, p0, sd0, n0 = 4.0, 12.0, 0.4, 2.0, 3000.0
    res = []
    for ca in [3.5, 3.9, 3.99, 4.0, 4.0001, 4.5, 6.0]:
        br_r, xi_r, _xcr_r = branche_reference(hs0, tm0, p0, ca)
        ns_r = ns_reference(hs0, tm0, p0, sd0, n0, ca, br_r)
        br_z, xi_z = branche_comme_rust(hs0, tm0, p0, ca)
        ns_z, _ = ns_comme_rust(hs0, tm0, p0, sd0, n0, ca)
        res.append(dict(cot=ca, br_ref=br_r, xi_ref=xi_r, ns_ref=ns_r,
                        br_rust=br_z, xi_rust=xi_z, ns_rust=ns_z))
    rdf = pd.DataFrame(res)
    print(rdf.to_string(index=False, float_format=lambda x: f"{x:.5f}"))
    rdf.to_csv("docs/recherche/_t2_cot_alpha_limite.csv", index=False)

    # saut du code Rust au passage 3.99 -> 4.00
    a = rdf[rdf.cot == 3.99].iloc[0]
    b = rdf[rdf.cot == 4.0].iloc[0]
    print(f"\n  CODE RUST : cot 3.99 -> {a.br_rust}, Ns={a.ns_rust:.5f}")
    print(f"              cot 4.00 -> {b.br_rust}, Ns={b.ns_rust:.5f}")
    print(f"              rapport Ns = {b.ns_rust/a.ns_rust:.5f}")
    print(f"  REFERENCE : cot 3.99 -> {a.br_ref}, Ns={a.ns_ref:.5f}")
    print(f"              cot 4.00 -> {b.br_ref}, Ns={b.ns_ref:.5f}")
    print(f"              rapport Ns = {b.ns_ref/a.ns_ref:.5f}")
    out["cot_alpha"] = res

    # ------------------------------------------------------------------
    section("6. INCERTITUDE -- propagation sur Ns")
    # ------------------------------------------------------------------
    print("Coefficients stochastiques [S3] : cpl = 6.2 +/- 0.4 ; cs = 1.0 +/- 0.08")
    print("(Gaussiennes independantes ; Van der Meer 1988b : 0.4 = 6.5 %, 0.08 = 8 %)\n")

    def ns_with_coeffs(hs, tm, p, sd, n, ca, cpl, cs):
        br, xi, xcr = branche_reference(hs, tm, p, ca, cpl, cs)
        return ns_reference(hs, tm, p, sd, n, ca, br, cpl, cs), br

    ref_cases = [
        ("deferlante (cas du test Rust)", 3.0, 8.0, 0.4, 2.0, 3000.0, 2.0),
        ("glissante (Talash raide, houle longue)", 3.0, 14.0, 0.4, 2.0, 3000.0, 2.0),
        ("Sd eleve (12)", 5.0, 10.0, 0.5, 12.0, 5000.0, 1.5),
        ("P = 0.1 (noyau impermeable)", 3.0, 9.0, 0.1, 2.0, 3000.0, 2.0),
    ]
    unc = []
    for label, hs, tm, p, sd, n, ca in ref_cases:
        ns0, br = ns_with_coeffs(hs, tm, p, sd, n, ca, C_PL, C_S)
        ns_lo, _ = ns_with_coeffs(hs, tm, p, sd, n, ca, C_PL - SIGMA_C_PL, C_S - SIGMA_C_S)
        ns_hi, _ = ns_with_coeffs(hs, tm, p, sd, n, ca, C_PL + SIGMA_C_PL, C_S + SIGMA_C_S)
        # linearisation : dNs/Ns = -(dcpl/cpl) en plunging ; -(dcs/cs) en surging (approx)
        rel = abs(ns_hi - ns_lo) / 2 / ns0
        unc.append(dict(cas=label, branche=br, ns=ns0, ns_moins=ns_lo, ns_plus=ns_hi,
                        amplitude_relative=rel))
        print(f"{label}")
        print(f"  branche={br:9s} Ns={ns0:.5f}  [-1s, +1s] = [{ns_lo:.5f}, {ns_hi:.5f}]"
              f"  amplitude = +/-{100*rel:.2f} %")
    uncdf = pd.DataFrame(unc)
    uncdf.to_csv("docs/recherche/_t3_incertitude.csv", index=False)
    print(f"\n  amplitude relative moyenne = {100*uncdf.amplitude_relative.mean():.2f} %")

    # Monte-Carlo : distribution complete de Ns
    print("\nMonte-Carlo (n = 200 000) sur le cas de reference :")
    rng = np.random.default_rng(20261112)
    M = 200_000
    cpl_s = rng.normal(C_PL, SIGMA_C_PL, M)
    cs_s = rng.normal(C_S, SIGMA_C_S, M)
    hs0, tm0, p0, sd0, n0, ca0 = 3.0, 8.0, 0.4, 2.0, 3000.0, 2.0
    br0, xi0, _ = branche_reference(hs0, tm0, p0, ca0)
    rap = (sd0 / math.sqrt(n0)) ** 0.2
    ns_mc = cpl_s * p0 ** 0.18 * rap * xi0 ** -0.5
    print(f"  moyenne = {np.mean(ns_mc):.5f}   ecart-type = {np.std(ns_mc):.5f}")
    print(f"  CV = {100*np.std(ns_mc)/np.mean(ns_mc):.2f} %")
    print(f"  quantiles 5/50/95 % = {np.percentile(ns_mc,5):.5f} / "
          f"{np.percentile(ns_mc,50):.5f} / {np.percentile(ns_mc,95):.5f}")
    q5, q95 = np.percentile(ns_mc, [5, 95])
    print(f"  rapport q95/q5 = {q95/q5:.4f}  -> Dn50 varie de (q95/q5)^(1/1) ...")
    print(f"  ATTENTION : pour une Dn50 donnee, Hs admissible est LINEAIRE en Ns,")
    print(f"  donc Hs admissible varie de +/- {100*np.std(ns_mc)/np.mean(ns_mc):.1f} %")
    out["incertitude"] = {
        "sigma_cpl": SIGMA_C_PL, "sigma_cs": SIGMA_C_S,
        "amplitude_moyenne_pct": float(100*uncdf.amplitude_relative.mean()),
        "mc_cv_pct": float(100*np.std(ns_mc)/np.mean(ns_mc)),
        "mc_q05": float(q5), "mc_q50": float(np.percentile(ns_mc,50)), "mc_q95": float(q95),
    }

    # ------------------------------------------------------------------
    section("7. HUDSON vs VAN DER MEER -- 20 CAS REALISTES")
    # ------------------------------------------------------------------
    print("Hudson SPM 1984 : H = H1/10 = 1.27 Hs ; KD = 2.0 (deferlante), 4.0 (non-deferlante)")
    print("Hudson SPM 1977 : H = Hs          ; KD = 3.5 (deferlante), 4.0 (non-deferlante)")
    print("On resout Dn50 par les deux voies pour le MEME Hs, puis on compare W50.\n")

    rho_r = 2650.0
    rho_w = 1025.0
    delta_ref = rho_r / rho_w - 1.0
    print(f"  Delta de reference (granit 2650 / eau de mer 1025) = {delta_ref:.4f}")

    # 20 cas : Hs, Tm, cot a, P, Sd, N, KD-choix, Delta
    cas_hudson = [
        # (Hs, Tm, cot_a, P, Sd, N, KD_situation, Delta)
        (1.0, 5.0, 1.5, 0.4, 2.0, 1000, "deferlante", 1.60),
        (1.5, 6.0, 2.0, 0.4, 2.0, 1000, "non_deferlante", 1.65),
        (2.0, 7.0, 1.5, 0.5, 2.0, 2000, "deferlante", 1.65),
        (2.0, 9.0, 2.0, 0.5, 2.0, 3000, "non_deferlante", 1.65),
        (2.5, 8.0, 1.5, 0.4, 5.0, 3000, "deferlante", 1.65),
        (2.5, 10.0, 2.0, 0.4, 2.0, 3000, "non_deferlante", 1.58),
        (3.0, 8.0, 2.0, 0.4, 2.0, 3000, "deferlante", 1.65),
        (3.0, 11.0, 1.5, 0.5, 5.0, 5000, "non_deferlante", 1.65),
        (3.0, 14.0, 2.0, 0.4, 2.0, 3000, "non_deferlante", 1.65),
        (3.5, 9.0, 1.5, 0.4, 8.0, 5000, "deferlante", 1.60),
        (4.0, 10.0, 2.0, 0.5, 2.0, 3000, "deferlante", 1.65),
        (4.0, 12.0, 3.0, 0.4, 2.0, 3000, "non_deferlante", 1.65),
        (4.5, 11.0, 1.5, 0.3, 5.0, 5000, "deferlante", 1.58),
        (5.0, 10.0, 2.0, 0.4, 12.0, 7500, "deferlante", 1.65),
        (5.0, 13.0, 1.5, 0.5, 2.0, 3000, "non_deferlante", 1.65),
        (5.5, 12.0, 2.0, 0.4, 2.0, 3000, "deferlante", 1.65),
        (6.0, 14.0, 3.0, 0.4, 5.0, 5000, "non_deferlante", 1.65),
        (6.5, 12.0, 1.5, 0.5, 8.0, 7500, "deferlante", 1.70),
        (7.0, 15.0, 2.0, 0.4, 2.0, 3000, "non_deferlante", 1.65),
        (8.0, 16.0, 1.5, 0.4, 12.0, 7500, "deferlante", 1.65),
    ]

    cmp = []
    for i, (hs, tm, ca, p, sd, n, sit, dl) in enumerate(cas_hudson, 1):
        kd84 = 2.0 if sit == "deferlante" else 4.0
        kd77 = 3.5 if sit == "deferlante" else 4.0
        # Van der Meer -> Ns admissible, puis Dn50 pour ce Hs
        br, xi, xcr = branche_reference(hs, tm, p, ca)
        ns = ns_reference(hs, tm, p, sd, n, ca, br)
        dn50_vdm = hs / (dl * ns)
        w50_vdm = rho_r * G * dn50_vdm ** 3
        # Hudson SPM 1984 -> Dn50
        h84 = 1.27 * hs
        tan_a = 1.0 / ca
        dn50_h84 = h84 / (dl * (kd84 / tan_a) ** (1 / 3))
        w50_h84 = rho_r * G * dn50_h84 ** 3
        # Hudson SPM 1977
        dn50_h77 = hs / (dl * (kd77 / tan_a) ** (1 / 3))
        w50_h77 = rho_r * G * dn50_h77 ** 3
        cmp.append(dict(
            n=i, hs=hs, tm=tm, cot=ca, p=p, sd=sd, N=n, situation=sit, delta=dl,
            xi=xi, xi_cr=xcr, branche=br, ns=ns,
            w50_vdm=w50_vdm, dn50_vdm=dn50_vdm,
            w50_h84=w50_h84, dn50_h84=dn50_h84,
            w50_h77=w50_h77,
            ratio_vdm_sur_h84=w50_vdm / w50_h84,
            ratio_h84_sur_h77=w50_h84 / w50_h77,
        ))
    cdf = pd.DataFrame(cmp)
    pd.set_option("display.width", 200)
    show = cdf[["n", "hs", "tm", "cot", "p", "sd", "N", "situation", "branche",
                "w50_vdm", "w50_h84", "ratio_vdm_sur_h84"]].copy()
    show.columns = ["#", "Hs", "Tm", "cotA", "P", "Sd", "N", "situation", "branche",
                    "W50_VdM_kg?" ,"W50_H84", "VdM/H84"]
    # convertir en kg pour la lisibilite
    show["W50_VdM_kg"] = cdf.w50_vdm / G
    show["W50_H84_kg"] = cdf.w50_h84 / G
    show["W50_H77_kg"] = cdf.w50_h77 / G
    show["VdM/H84"] = cdf.ratio_vdm_sur_h84
    show = show.drop(columns=["W50_VdM_kg?", "W50_H84"])
    with pd.option_context("display.float_format", lambda x: f"{x:.4g}"):
        print(show.to_string(index=False))
    cdf.to_csv("docs/recherche/_t4_hudson_vs_vdm.csv", index=False)

    print(f"\n  Rapport W50(VdM)/W50(Hudson SPM1984) :")
    print(f"    min = {cdf.ratio_vdm_sur_h84.min():.3f}   "
          f"max = {cdf.ratio_vdm_sur_h84.max():.3f}   "
          f"mediane = {cdf.ratio_vdm_sur_h84.median():.3f}")
    n_gt2 = (cdf.ratio_vdm_sur_h84 > 2.0).sum()
    n_lt05 = (cdf.ratio_vdm_sur_h84 < 0.5).sum()
    print(f"    cas ou VdM exige > 2x la masse de Hudson : {n_gt2}/20")
    print(f"    cas ou VdM exige < 0.5x la masse de Hudson : {n_lt05}/20")
    print(f"    ecart > facteur 2 (dans un sens ou l'autre) : {n_gt2 + n_lt05}/20")

    print(f"\n  Facteur SPM1984/SPM1977 sur W50 (doit valoir 3.584) :")
    print(f"    min = {cdf.ratio_h84_sur_h77.min():.4f}  "
          f"max = {cdf.ratio_h84_sur_h77.max():.4f}  "
          f"(theorique 1.27^3*3.5/2 = {1.27**3*3.5/2:.4f})")
    out["compare"] = {
        "ratio_vdm_h84_min": float(cdf.ratio_vdm_sur_h84.min()),
        "ratio_vdm_h84_max": float(cdf.ratio_vdm_sur_h84.max()),
        "ratio_vdm_h84_med": float(cdf.ratio_vdm_sur_h84.median()),
        "n_ecart_gt_facteur2": int(n_gt2 + n_lt05),
        "facteur_spm": float(1.27**3 * 3.5 / 2),
    }

    # ------------------------------------------------------------------
    section("8. DOMAINES DE VALIDITE [S4] breakwater -- signales dans le balayage")
    # ------------------------------------------------------------------
    tot = len(df)
    chk = {
        "s_om hors [0.01, 0.06]": ((df.som < 0.01) | (df.som > 0.06)).sum(),
        "xi_m hors [0.7, 7]": ((df.xi < 0.7) | (df.xi > 7)).sum(),
        "Ns hors [1, 4]": ((df.ns < 1.0) | (df.ns > 4.0)).sum(),
        "Sd/sqrt(N) > 0.9": (df.sd / np.sqrt(df.n) > 0.9).sum(),
        "Delta hors [1, 2.1]": 0,
    }
    for k, v in chk.items():
        print(f"  {k:34s} : {v:7d} / {tot}  ({100*v/tot:5.1f} %)")
    out["hors_validite"] = {k: int(v) for k, v in chk.items()}

    with open("docs/recherche/_k_resultats.json", "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
    print("\n[OK] ecrit : docs/recherche/_k_resultats.json + 4 CSV")


if __name__ == "__main__":
    main()
