import { describe, it, expect } from "vitest";
import type {
  CatalogResponse,
  ClashAnaloguesResponse,
  CopernicusDatasetsV2Response,
  FroudeEvaluateResponse,
  LemEngineHealthResponse,
  LemEngineWsClientMessage,
  ProbeCheckResponse,
  ProvenanceMarker,
  SeparateV2Response,
  StudyEvaluateRequest,
  StudyEvaluateResponse,
  StudyExportBlockedResponse,
  StudyExportResponse,
  WaveSpectrumRequest,
  WaveSpectrumResponse
} from "../src/index.js";

describe("@sbg-ops/types lemEngine DTO contracts", () => {
  it("supports all provenance markers and Froude outcome variants", () => {
    const markers: ProvenanceMarker[] = ["[V]", "[L]", "[C]", "[F]", "[M]", "[NV]"];
    expect(markers).toHaveLength(6);

    const health: LemEngineHealthResponse = {
      status: "ok",
      service: "lem-engine",
      version: "0.1.0",
      capabilities: ["catalog", "froude", "wave-spectrum", "ws"],
      timestamp_ms: 0
    };
    expect(health.service).toBe("lem-engine");

    const froude: FroudeEvaluateResponse = {
      bilan: {
        lambda: 1 / 60,
        lambda_t: Math.sqrt(1 / 60),
        facteur_debit: Math.pow(1 / 60, 1.5),
        facteur_masse: Math.pow(1 / 60, 3),
        hm0_modele_m: 0.16,
        tp_modele_s: 1.833,
        rapport_h_sur_d: 0.16,
        nb_blocs_largeur: 780,
        reynolds_bloc: 41700,
        alertes: [],
        flags: {
          re_bloc_low: false,
          bd_low: false,
          wave_breaking: false,
          surface_tension: false
        }
      },
      flags: {
        re_bloc_low: false,
        bd_low: false,
        wave_breaking: false,
        surface_tension: false
      },
      eurotop: { status: "incomplete", manques: ["Tm-1,0"] },
      van_der_meer: {
        status: "computed",
        result: {
          valeur: 8.5,
          unite: "m",
          plage_min: 7.4,
          plage_max: 8.5,
          niveau_confiance: 0.9,
          verdict: "NE TIENT PAS",
          presentable: true,
          provenance: { niveau: "[L]", source: "CIRIA C683", presentable: true },
          biais: [],
          manques: []
        },
        manques: []
      },
      traceability: []
    };
    expect(froude.eurotop.status).toBe("incomplete");
    expect(froude.van_der_meer.status).toBe("computed");

    const catalog: CatalogResponse = {
      djen_djen_essais: [],
      sites: [],
      provenance_notes: []
    };
    expect(catalog.sites).toEqual([]);

    const spectrum: WaveSpectrumResponse = {
      composantes: [],
      kr: 0.95,
      hm0_modele_m: 0.16,
      tp_modele_s: 1.833,
      hm0_reconstitue_m: 0.16,
      longueur_onde_pic_modele_m: 4.5,
      profondeur_modele_m: 1.0,
      longueur_modele_m: 36.3,
      largeur_modele_m: 26.0,
      parois: "Reflechissantes",
      provenance: { niveau: "[C]", source: "lem_scene::ChampHoule", presentable: true }
    };
    expect(spectrum.parois).toBe("Reflechissantes");
  });

  it("enforces Option A V2 Option<f64> nullability and discriminated structures", () => {
    const reqNull: StudyEvaluateRequest = {
      id: "djen-null",
      titre: "Test Option A",
      structure: {
        kind: "talus_blocs_beton",
        nom: "Antifer",
        cot_alpha: 2.0,
        dn_m: null,
        rho_beton: 2400,
        bloc: "antifer",
        zone: "tronc_non_deferlant",
        nod_admissible: 0.5,
        n_vagues: 3000,
        rc_m: 3.5,
        revetement_eurotop: "antifer"
      },
      etat_mer: {
        hm0_m: 6.5,
        tp_s: 12.0,
        beta_deg: null,
        profondeur_toe_m: null,
        est_au_large: true,
        bathymetrie_transfert: {
          d_large_m: 50,
          d_toe_m: 15,
          pente_avant_plage_tan: null,
          k_d: null
        },
        provenance_houle: "[F]"
      }
    };
    const roundtrip = JSON.parse(JSON.stringify(reqNull)) as StudyEvaluateRequest;
    expect(roundtrip.etat_mer.beta_deg).toBeNull();
    expect(roundtrip.etat_mer.bathymetrie_transfert?.pente_avant_plage_tan).toBeNull();

    const specV2: WaveSpectrumRequest = {
      scale_denominator: 60,
      water_depth_modele_m: 1,
      basin_length_m: 36.3,
      basin_width_m: 26,
      parois: "Absorbantes",
      hm0_reel_m: 6,
      tp_reel_s: 11,
      beta_deg: 20
    };
    expect(specV2.beta_deg).toBe(20);

    const wsSub: LemEngineWsClientMessage = {
      type: "subscribeWave",
      interval_ms: 50,
      beta_deg: 25,
      probes_xy_m: [
        [12, -3],
        [12, 3]
      ]
    };
    expect(wsSub.type).toBe("subscribeWave");

    const blocked: StudyExportBlockedResponse = {
      error: "r04_blocked",
      message: "R-04 bloqué [NV]",
      bloque_par_r04: true,
      est_presentable: false,
      entrees_non_verifiees: ["PortAgitation"],
      manques: []
    };
    expect(blocked.error).toBe("r04_blocked");

    const clashOut: ClashAnaloguesResponse = {
      corpus_rows: 8864,
      wf_pool_rows: 8195,
      k: 10,
      kernel: "gaussien",
      pool: "wf_fiable_seulement",
      envelope: "out_of_domain",
      est_presentable: false,
      q_median_m3_s_m: null,
      quantiles_q_m3_s_m: null,
      quantiles_log10_q_star: [-4, -3.5, -3, -2.5, -2],
      d_min: 7.1,
      d_mean: 7.9,
      bandwidth: 7.9,
      analogues: [],
      provenance: { niveau: "[NV]", source: "OutOfDomain", presentable: false },
      diagnostic: "Out of domain"
    };
    expect(clashOut.q_median_m3_s_m).toBeNull();

    // Compile-time assertions for remaining V2 DTO surfaces
    const _v2Refs: [
      StudyEvaluateResponse | null,
      StudyExportResponse | null,
      ProbeCheckResponse | null,
      SeparateV2Response | null,
      CopernicusDatasetsV2Response | null
    ] = [null, null, null, null, null];
    expect(_v2Refs).toHaveLength(5);
  });
});
