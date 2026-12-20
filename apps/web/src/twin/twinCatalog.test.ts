import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { PropagationPiedDto, StudyStructureDto } from "@sbg-ops/types";
import { resolveActiveAppView } from "../App";
import {
  DEFAULT_ALGERIAN_SITES,
  DEFAULT_BASIN_CONFIG,
  DEFAULT_COPERNICUS_V2_SITES,
  DEFAULT_DJEN_DJEN_ESSAIS,
  DEFAULT_PROBES,
  DEFAULT_STRUCTURE_PARAMS,
  DEFAULT_STUDY_CONFIG,
  DEFAULT_WAVE_PARAMS,
  buildClashRequestFromStudy,
  buildDefaultStructureV2,
  buildPresetProbes,
  buildStudyEvaluateRequest,
  computeLocalScaleGuardrails,
  evaluateProbeSpacing,
  isNonVerifiedStructureKind,
  modelToPrototypeLength,
  modelToPrototypeTime,
  parseOptionalNumberInput,
  prototypeToModelLength,
  prototypeToModelTime,
  resolveBasinPresetConfig,
  resolveCopernicusV2SiteDefaults,
  resolveSiteWaveDefaults,
  toBasinEnclosureRequestDto,
} from "./twinCatalog";
import type { StudyStructureKind } from "./twinTypes";

describe("resolveActiveAppView", () => {
  it("routes root, ?view=twin, and legacy ?bench=validation to the primary Spatial Studio", () => {
    expect(resolveActiveAppView("", "/")).toBe("twin");
    expect(resolveActiveAppView("?view=twin", "/")).toBe("twin");
    expect(resolveActiveAppView("?bench=validation", "/")).toBe("twin");
  });

  it("routes ?window=ekinox, ?view=ekinox, ?bench=ekinox, and /ekinox path aliases to the isolated Ekinox window", () => {
    expect(resolveActiveAppView("?window=ekinox", "/")).toBe("ekinox");
    expect(resolveActiveAppView("?view=ekinox", "/")).toBe("ekinox");
    expect(resolveActiveAppView("?view=EKINOX", "/")).toBe("ekinox");
    expect(resolveActiveAppView("?bench=ekinox", "/")).toBe("ekinox");
    expect(resolveActiveAppView("", "/ekinox")).toBe("ekinox");
    expect(resolveActiveAppView("", "/ekinox/")).toBe("ekinox");
    expect(resolveActiveAppView("", "/ekinox.html")).toBe("ekinox");
  });
});

describe("twinCatalog & Froude similitude", () => {
  it("includes all 9 Djen Djen cases A-0..A-8 with exact A-6 values (9.60 m, 14.20 s, +0.87 m)", () => {
    expect(DEFAULT_DJEN_DJEN_ESSAIS).toHaveLength(9);
    const a6 = DEFAULT_DJEN_DJEN_ESSAIS.find((c) => c.code === "A-6");
    expect(a6).toBeDefined();
    expect(a6?.hs_m).toBe(9.6);
    expect(a6?.tp_s).toBe(14.2);
    expect(a6?.niveau_m).toBe(0.87);
  });

  it("includes all 5 valid Algerian coast sites + larhat [NV] in V1 and promotes larhat 0.76 km in Copernicus V2", () => {
    const ids = DEFAULT_ALGERIAN_SITES.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["bouismail", "alger", "arzew", "djendjen", "benihaoua", "larhat"]));
    const bouismail = DEFAULT_ALGERIAN_SITES.find((s) => s.id === "bouismail")!;
    const defaults = resolveSiteWaveDefaults(bouismail);
    expect(defaults.hsProtoM).toBeCloseTo(6.27, 2);

    const larhatV2 = DEFAULT_COPERNICUS_V2_SITES.find((s) => s.id === "larhat")!;
    expect(larhatV2).toBeDefined();
    expect(larhatV2.dist_km).toBeCloseTo(0.761, 3);
    expect(larhatV2.provenance.presentable).toBe(true);
    expect(larhatV2.vtm10_available).toBe(true);
    expect(larhatV2.vtm10_mean_s).toBeCloseTo(5.256, 3);

    const bouismailV2 = DEFAULT_COPERNICUS_V2_SITES.find((s) => s.id === "bouismail")!;
    const v2Def = resolveCopernicusV2SiteDefaults(bouismailV2, 100);
    expect(v2Def.hm0ProtoM).toBeCloseTo(6.269, 3);
    expect(v2Def.tmMinus10ProtoS).toBeNull();
    expect(v2Def.tmProtoS).toBeNull();
  });

  it("performs exact bidirectional Froude conversion for A-6 at 1:60 (0.160 m, 1.833 s)", () => {
    const hsMod = prototypeToModelLength(9.6, 60);
    const tpMod = prototypeToModelTime(14.2, 60);
    expect(hsMod).toBeCloseTo(0.16, 4);
    expect(tpMod).toBeCloseTo(1.8332, 3);
    expect(modelToPrototypeLength(hsMod, 60)).toBeCloseTo(9.6, 6);
    expect(modelToPrototypeTime(tpMod, 60)).toBeCloseTo(14.2, 6);
  });

  it("triggers Re_bloc < 3e4, B/D < 25, H/d >= 0.78 and guards invalid <= 0 inputs", () => {
    const ok = computeLocalScaleGuardrails(DEFAULT_BASIN_CONFIG, DEFAULT_WAVE_PARAMS, DEFAULT_STRUCTURE_PARAMS);
    expect(ok.invalidInputReason).toBeNull();
    expect(ok.flags.wave_breaking).toBe(false);

    const lowRe = computeLocalScaleGuardrails(
      { ...DEFAULT_BASIN_CONFIG, scaleDenominator: 150 },
      DEFAULT_WAVE_PARAMS,
      DEFAULT_STRUCTURE_PARAMS,
    );
    expect(lowRe.flags.re_bloc_low).toBe(true);

    const narrow = computeLocalScaleGuardrails(
      { ...DEFAULT_BASIN_CONFIG, widthM: 0.5 },
      DEFAULT_WAVE_PARAMS,
      DEFAULT_STRUCTURE_PARAMS,
    );
    expect(narrow.flags.bd_low).toBe(true);

    const breaking = computeLocalScaleGuardrails(
      { ...DEFAULT_BASIN_CONFIG, waterDepthModeleM: 0.18 },
      { ...DEFAULT_WAVE_PARAMS, hsProtoM: 10.5 },
      DEFAULT_STRUCTURE_PARAMS,
    );
    expect(breaking.flags.wave_breaking).toBe(true);

    const invalid = computeLocalScaleGuardrails(
      { ...DEFAULT_BASIN_CONFIG, waterDepthModeleM: -1 },
      DEFAULT_WAVE_PARAMS,
      DEFAULT_STRUCTURE_PARAMS,
    );
    expect(invalid.invalidInputReason).not.toBeNull();
    expect(Number.isFinite(invalid.reynoldsBloc)).toBe(true);
  });

  it("detects overlapping probes and oblique k_x * dx singularities", () => {
    const clean = evaluateProbeSpacing(DEFAULT_PROBES, 1.833, 1.0, 20);
    expect(clean.hasOverlap).toBe(false);

    const overlapped = evaluateProbeSpacing(
      [DEFAULT_PROBES[0], { ...DEFAULT_PROBES[1], xBasinM: DEFAULT_PROBES[0].xBasinM }, DEFAULT_PROBES[2]],
      1.833,
      1.0,
    );
    expect(overlapped.hasOverlap).toBe(true);
    expect(overlapped.messages[0]).toMatch(/singuli|confondu/i);
  });

  it("supports all 9 StudyStructureDto variants, dynamic 3..N sensor presets, and LEM enclosure presets", () => {
    const kinds: StudyStructureKind[] = [
      "talus_enrochement",
      "talus_blocs_beton",
      "caisson_composite",
      "pieu",
      "conduite_sous_marine",
      "barrage_deversoir",
      "sablette_fond",
      "port_agitation",
      "navire_tenue6_dof",
    ];
    const built: StudyStructureDto[] = kinds.map((k) => buildDefaultStructureV2(k));
    expect(built.map((s) => s.kind)).toEqual(kinds);
    expect(isNonVerifiedStructureKind("port_agitation")).toBe(true);
    expect(isNonVerifiedStructureKind("navire_tenue6_dof")).toBe(true);
    expect(isNonVerifiedStructureKind("caisson_composite")).toBe(false);

    const n01 = resolveBasinPresetConfig("LemN01Musoir");
    expect([n01.lengthM, n01.widthM, n01.waterDepthModeleM]).toEqual([36.3, 26.0, 1.0]);
    expect(toBasinEnclosureRequestDto(n01, "Reflechissantes")).toEqual({ kind: "lem_n01_musoir" });

    const n02 = resolveBasinPresetConfig("LemN02");
    expect([n02.lengthM, n02.widthM, n02.waterDepthModeleM]).toEqual([18.0, 26.0, 1.0]);
    expect(toBasinEnclosureRequestDto(n02, "Reflechissantes")).toEqual({ kind: "lem_n02" });

    const canal = resolveBasinPresetConfig("LemCanal2D");
    expect([canal.lengthM, canal.widthM, canal.waterDepthModeleM]).toEqual([40.0, 0.6, 1.0]);
    expect(toBasinEnclosureRequestDto(canal, "Absorbantes").kind).toBe("lem_canal2d");

    const hydra2d = resolveBasinPresetConfig("LemCanal2DHydra");
    expect([hydra2d.lengthM, hydra2d.widthM, hydra2d.waterDepthModeleM]).toEqual([40.0, 0.6, 1.0]);
    expect(toBasinEnclosureRequestDto(hydra2d, "Reflechissantes").kind).toBe("lem_canal2d_hydra");

    const hydra26 = resolveBasinPresetConfig("LemBassin3D26x19");
    expect([hydra26.lengthM, hydra26.widthM, hydra26.waterDepthModeleM]).toEqual([26.0, 19.0, 1.0]);
    expect(toBasinEnclosureRequestDto(hydra26, "Absorbantes").kind).toBe("lem_bassin3d_26x19");

    const hydra34 = resolveBasinPresetConfig("LemBassin3D34x19");
    expect([hydra34.lengthM, hydra34.widthM, hydra34.waterDepthModeleM]).toEqual([34.0, 19.0, 1.0]);
    expect(toBasinEnclosureRequestDto(hydra34, "Absorbantes").kind).toBe("lem_bassin3d_34x19");

    const obliqueProbes = buildPresetProbes("reseau_oblique2d", n01);
    expect(obliqueProbes).toHaveLength(6);
    expect(obliqueProbes.filter((p) => p.typeCapteur.kind === "sonde_resistive")).toHaveLength(5);
  });

  it("strictly preserves null for optional V2 fields without ever coercing blank inputs to 0 (AG-04)", () => {
    expect(parseOptionalNumberInput("")).toBeNull();
    expect(parseOptionalNumberInput("   ")).toBeNull();
    expect(parseOptionalNumberInput("abc")).toBeNull();
    expect(parseOptionalNumberInput("0")).toBe(0);

    const studyWithNulls = {
      ...DEFAULT_STUDY_CONFIG,
      seaState: {
        ...DEFAULT_STUDY_CONFIG.seaState,
        tmMinus10ProtoS: null,
        tmProtoS: null,
        hLargeProtoM: null,
        hPiedProtoM: null,
        cotPenteFond: null,
      },
    };
    const req = buildStudyEvaluateRequest(studyWithNulls, true);
    expect(req.etat_mer.tm_minus_1_0_s).toBeNull();
    expect(req.etat_mer.tm_s).toBeNull();
    expect(req.etat_mer.profondeur_toe_m).toBeNull();
    expect(req.etat_mer.bathymetrie_transfert).toBeNull();
    expect(buildClashRequestFromStudy(studyWithNulls)).toBeNull();
    expect(req.clash_query).toBeNull();
  });

  it("aligns EVERY site in DEFAULT_COPERNICUS_V2_SITES verbatim against sites_v2_joint.json pot_extremes.return_levels_m (AG-02)", () => {
    const jsonPath = fileURLToPath(new URL("../../../../data/houle/sites_v2_joint.json", import.meta.url));
    const raw = JSON.parse(readFileSync(jsonPath, "utf8")) as {
      sites: Record<
        string,
        {
          pot_extremes: {
            return_levels_m: Record<string, number>;
          };
        }
      >;
    };

    const expectedIds = ["djendjen", "alger", "arzew", "larhat", "bouismail", "benihaoua"] as const;
    expect(DEFAULT_COPERNICUS_V2_SITES.map((s) => s.id)).toEqual(expect.arrayContaining([...expectedIds]));

    for (const id of expectedIds) {
      const site = DEFAULT_COPERNICUS_V2_SITES.find((s) => s.id === id);
      expect(site).toBeDefined();
      const expectedLevels = Object.entries(raw.sites[id].pot_extremes.return_levels_m)
        .map(([rp, hs]) => ({ return_period_years: Number(rp), hs_m: hs }))
        .sort((a, b) => a.return_period_years - b.return_period_years);

      const actualLevels = site!.return_levels.map((r) => ({
        return_period_years: r.return_period_years,
        hs_m: r.hs_m,
      }));
      expect(actualLevels).toEqual(expectedLevels);
    }
  });

  it("gates CLASH requests on propagated toe parameters when estAuLarge is true and avoids Tp/1.1071 fabrication", () => {
    // estAuLarge: true without propagation must NOT leak offshore Hm0 into toe CLASH
    expect(buildClashRequestFromStudy(DEFAULT_STUDY_CONFIG)).toBeNull();
    const initialEvalReq = buildStudyEvaluateRequest(DEFAULT_STUDY_CONFIG, true);
    expect(initialEvalReq.clash_query).toBeNull();
    expect(initialEvalReq.include_clash_analogues).toBeNull();

    const propagation: PropagationPiedDto = {
      l_0_m: 314.8,
      l_toe_m: 185.4,
      beta_toe_deg: 11.4,
      k_r: 0.96,
      k_s_lin_large: 0.99,
      k_s_lin_toe: 1.04,
      k_s_shuto: 1.07,
      h_0_m: 9.6,
      h_0_prime_m: 9.22,
      h_1_3_toe_m: 7.48,
      h_max_toe_m: 11.9,
      h_b_goda_2010_m: 13.8,
      t_m_minus_1_0_s: 12.2,
      q_b: 0.05,
    };
    const propagatedClash = buildClashRequestFromStudy(DEFAULT_STUDY_CONFIG, propagation);
    expect(propagatedClash).not.toBeNull();
    expect(propagatedClash?.hm0_toe_m).toBe(7.48);
    expect(propagatedClash?.tm_m1_0_toe_s).toBe(12.2);
    expect(propagatedClash?.beta_deg).toBe(11.4);
    expect(propagatedClash?.h_m).toBe(DEFAULT_STUDY_CONFIG.seaState.hPiedProtoM);

    const propagatedEvalReq = buildStudyEvaluateRequest(DEFAULT_STUDY_CONFIG, true, propagation);
    expect(propagatedEvalReq.include_clash_analogues).toBe(true);
    expect(propagatedEvalReq.clash_query?.hm0_toe_m).toBe(7.48);

    // Direct toe (estAuLarge: false) uses seaState directly when tmMinus10ProtoS is given,
    // and returns null when tmMinus10ProtoS is null (never fabricating Tp / 1.1071).
    const directStudy = {
      ...DEFAULT_STUDY_CONFIG,
      seaState: {
        ...DEFAULT_STUDY_CONFIG.seaState,
        estAuLarge: false,
        hm0ProtoM: 5.5,
        tmMinus10ProtoS: 10.4,
        betaDeg: 15,
      },
    };
    const directClash = buildClashRequestFromStudy(directStudy);
    expect(directClash?.hm0_toe_m).toBe(5.5);
    expect(directClash?.tm_m1_0_toe_s).toBe(10.4);
    expect(directClash?.beta_deg).toBe(15);

    const directMissingTm10 = {
      ...directStudy,
      seaState: {
        ...directStudy.seaState,
        tmMinus10ProtoS: null,
      },
    };
    expect(buildClashRequestFromStudy(directMissingTm10)).toBeNull();
  });
});
