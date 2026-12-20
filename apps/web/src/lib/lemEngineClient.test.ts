import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type {
  CalibrateJumeauResponse,
  CatalogResponse,
  ClashAnaloguesResponse,
  CopernicusDatasetsV2Response,
  FroudeEvaluateResponse,
  IngestParseResponse,
  LemEngineHealthResponse,
  LemEngineWsServerMessage,
  MansardFunkeResponse,
  ProbeCheckResponse,
  SeparateV2Response,
  StudyEvaluateRequest,
  StudyEvaluateResponse,
  StudyExportBlockedResponse,
  StudyExportResponse,
  WaveSpectrumResponse
} from "@sbg-ops/types";
import {
  DEFAULT_LEM_ENGINE_PORT,
  LemEngineClient,
  LemEngineError,
  LemEngineWsClient,
  exportOlaFlowCase,
  fetchFlatbed20ProbesBenchmark,
  isR04BlockedError,
  lemEngineHttpBase,
  lemEngineWebSocketUrl
} from "./lemEngineClient.js";

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  public readonly url: string;
  public readyState: number = MockWebSocket.CONNECTING;
  public sentMessages: string[] = [];
  public onopen: (() => void) | null = null;
  public onclose: ((event?: { code?: number; wasClean?: boolean }) => void) | null = null;
  public onerror: (() => void) | null = null;
  public onmessage: ((event: { data: string }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sentMessages.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    if (this.onclose) this.onclose({ code: 1000, wasClean: true });
  }

  triggerOpen() {
    this.readyState = MockWebSocket.OPEN;
    if (this.onopen) this.onopen();
  }

  triggerMessage(msg: LemEngineWsServerMessage | string) {
    if (this.onmessage) {
      this.onmessage({ data: typeof msg === "string" ? msg : JSON.stringify(msg) });
    }
  }

  triggerClose(code = 1006, wasClean = false) {
    this.readyState = MockWebSocket.CLOSED;
    if (this.onclose) this.onclose({ code, wasClean });
  }
}

describe("lemEngineClient endpoint resolution", () => {
  it("defaults to 127.0.0.1:48733 and derives /ws", () => {
    expect(DEFAULT_LEM_ENGINE_PORT).toBe(48733);
    expect(lemEngineHttpBase()).toBe("http://127.0.0.1:48733");
    expect(lemEngineWebSocketUrl()).toBe("ws://127.0.0.1:48733/ws");
  });

  it("strips trailing slashes and converts https to wss", () => {
    expect(lemEngineHttpBase("https://192.168.1.50:48733/")).toBe("https://192.168.1.50:48733");
    expect(lemEngineWebSocketUrl("https://192.168.1.50:48733/")).toBe(
      "wss://192.168.1.50:48733/ws"
    );
  });

  it("uses plain http:// for LAN hostnames even when window.location is https://", () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { location: { protocol: "https:", hostname: "lab-station.local" } }
    });
    try {
      expect(lemEngineHttpBase()).toBe("http://lab-station.local:48733");
      expect(lemEngineWebSocketUrl()).toBe("ws://lab-station.local:48733/ws");
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: prevWindow
      });
    }
  });
});

describe("LemEngineClient HTTP methods", () => {
  it("requests all typed endpoints with proper method, headers, and JSON parsing", async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const responses: Record<string, unknown> = {
      "/api/health": {
        status: "ok",
        service: "lem-engine",
        version: "0.1.0",
        capabilities: ["catalog", "froude", "wave-spectrum", "ws"],
        timestamp_ms: 1700000000000
      } satisfies LemEngineHealthResponse,
      "/api/catalog": {
        djen_djen_essais: [],
        sites: [],
        provenance_notes: []
      } satisfies CatalogResponse,
      "/api/froude/evaluate": {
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
        van_der_meer: { status: "incomplete", manques: ["Tm"] },
        traceability: []
      } satisfies FroudeEvaluateResponse,
      "/api/wave/spectrum": {
        composantes: [],
        kr: 0.95,
        hm0_modele_m: 0.16,
        tp_modele_s: 1.833,
        hm0_reconstitue_m: 0.159,
        longueur_onde_pic_modele_m: 4.5,
        profondeur_modele_m: 1.0,
        longueur_modele_m: 36.3,
        largeur_modele_m: 26.0,
        parois: "Reflechissantes",
        provenance: { niveau: "[C]", source: "lem_scene::ChampHoule", presentable: true }
      } satisfies WaveSpectrumResponse,
      "/api/jumeau/mansard-funke": {
        freqs_hz: [0.5],
        s_inc: [0.01],
        s_ref: [0.002],
        kr_f: [0.44],
        kr_global: 0.44,
        singular_masked_bins: []
      } satisfies MansardFunkeResponse,
      "/api/jumeau/calibrate": {
        time_s: [0, 0.1],
        measured_eta: [0, 0.02],
        reconstructed_eta: [0, 0.019],
        simulated_eta: [0, 0.02],
        residuals: { rmse_m: 0.001, delta_hm0_pct: 1.1, delta_tp_pct: 0.4, within_3pct: true },
        calibrated_kr: 0.45,
        mansard_funke: {
          freqs_hz: [0.5],
          s_inc: [0.01],
          s_ref: [0.002],
          kr_f: [0.45],
          kr_global: 0.45,
          singular_masked_bins: []
        },
        provenance: { niveau: "[C]", source: "test", presentable: true }
      } satisfies CalibrateJumeauResponse,
      "/api/ingest/parse": {
        detected_format: "csv",
        dt_s: 0.05,
        sample_count: 2,
        time_s: [0, 0.05],
        probes: [{ label: "S1", values_m: [0, 0.01] }],
        metadata: {},
        warnings: [],
        provenance: { niveau: "[F]", source: "csv", presentable: true }
      } satisfies IngestParseResponse
    };

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const path = new URL(url).pathname;
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : undefined
      });
      return new Response(JSON.stringify(responses[path]), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    };

    const client = new LemEngineClient({
      baseUrl: "http://127.0.0.1:48733/",
      fetchFn: mockFetch
    });

    await expect(client.health()).resolves.toMatchObject({ status: "ok", service: "lem-engine" });
    await expect(client.catalog()).resolves.toMatchObject({ djen_djen_essais: [], sites: [] });
    await expect(
      client.evaluateFroude({
        scale_denominator: 60,
        basin_length_m: 36.3,
        basin_width_m: 26.0,
        water_depth_modele_m: 1.0,
        hm0_reel_m: 9.6,
        tp_reel_s: 14.2
      })
    ).resolves.toMatchObject({ eurotop: { status: "incomplete" } });
    await expect(
      client.waveSpectrum({
        scale_denominator: 60,
        water_depth_modele_m: 1.0,
        basin_length_m: 36.3,
        basin_width_m: 26.0,
        parois: "Reflechissantes",
        hm0_reel_m: 9.6,
        tp_reel_s: 14.2
      })
    ).resolves.toMatchObject({ kr: 0.95 });
    await expect(
      client.mansardFunke({
        probes_x_m: [10, 10.2, 10.6],
        dt_s: 0.05,
        eta_series: [[0], [0], [0]],
        water_depth_m: 1.0
      })
    ).resolves.toMatchObject({ kr_global: 0.44 });
    await expect(
      client.calibrate({
        raw_payload: "t,eta\n0,0",
        probes_x_m: [10, 10.2, 10.6],
        water_depth_m: 1.0,
        target_hs_m: 0.16,
        target_tp_s: 1.833
      })
    ).resolves.toMatchObject({ calibrated_kr: 0.45 });
    await expect(
      client.ingestParse({ payload: "t,eta\n0,0" })
    ).resolves.toMatchObject({ detected_format: "csv" });

    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual([
      "GET /api/health",
      "GET /api/catalog",
      "POST /api/froude/evaluate",
      "POST /api/wave/spectrum",
      "POST /api/jumeau/mansard-funke",
      "POST /api/jumeau/calibrate",
      "POST /api/ingest/parse"
    ]);
  });

  it("throws LemEngineError with status and details on HTTP 501 / 400 and network errors", async () => {
    const errFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({ error: "not_implemented", milestone: "M2", message: "Planned in M2" }),
        { status: 501, headers: { "Content-Type": "application/json" } }
      );
    const client = new LemEngineClient({ fetchFn: errFetch });

    await expect(
      client.ingestParse({ payload: "t,eta\n0,0" })
    ).rejects.toMatchObject({
      name: "LemEngineError",
      status: 501,
      endpoint: "/api/ingest/parse",
      message: "Planned in M2"
    });

    const netClient = new LemEngineClient({
      fetchFn: async () => {
        throw new Error("ECONNREFUSED");
      }
    });
    try {
      await netClient.health();
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(LemEngineError);
      expect((err as LemEngineError).status).toBe(0);
    }
  });
});

describe("LemEngineWsClient", () => {
  let originalWebSocket: typeof WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    originalWebSocket = globalThis.WebSocket;
    MockWebSocket.instances = [];
    // @ts-expect-error Mocking WebSocket for vitest
    globalThis.WebSocket = MockWebSocket;
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.WebSocket = originalWebSocket;
  });

  it("connects, sends subscribeWave, dispatches messages, ignores bad JSON, and cleans up on disconnect", () => {
    const wsClient = new LemEngineWsClient("ws://127.0.0.1:48733/ws");
    const received: LemEngineWsServerMessage[] = [];
    const phases: string[] = [];

    const unsubMsg = wsClient.onMessage((m) => received.push(m));
    const unsubStatus = wsClient.onStatus((s) => phases.push(s.phase));

    wsClient.connect();
    expect(MockWebSocket.instances).toHaveLength(1);
    const sock = MockWebSocket.instances[0];

    sock.triggerOpen();
    expect(wsClient.connected).toBe(true);
    expect(wsClient.send({ type: "subscribeWave", interval_ms: 100, probes_x_m: [12, 18, 24] })).toBe(
      true
    );
    expect(JSON.parse(sock.sentMessages[0])).toEqual({
      type: "subscribeWave",
      interval_ms: 100,
      probes_x_m: [12, 18, 24]
    });

    expect(
      wsClient.send({
        type: "subscribeWave",
        interval_ms: 50,
        beta_deg: 25,
        probes_xy_m: [
          [12, -3],
          [12, 3]
        ]
      })
    ).toBe(true);
    expect(JSON.parse(sock.sentMessages[1])).toMatchObject({
      type: "subscribeWave",
      beta_deg: 25,
      probes_xy_m: [
        [12, -3],
        [12, 3]
      ]
    });

    sock.triggerMessage({ type: "hello", version: "0.1.0", capabilities: ["ws"] });
    sock.triggerMessage({ type: "waveFrame", t_s: 0.1, probes_eta_m: [0.01, -0.02, 0.005] });
    sock.triggerMessage("{malformed json");
    expect(received).toHaveLength(2);

    unsubMsg();
    sock.triggerMessage({ type: "pong" });
    expect(received).toHaveLength(2);

    // Unexpected close schedules reconnect, then disconnect cancels timer cleanly
    sock.triggerClose(1006, false);
    expect(wsClient.status.retryInMs).toBe(500);
    wsClient.disconnect();
    expect(wsClient.status.retryInMs).toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(phases).toContain("open");
    unsubStatus();
  });

  it("keeps 'failed' phase when onerror triggers close instead of overwriting to 'closed'", () => {
    const wsClient = new LemEngineWsClient("ws://127.0.0.1:48733/ws");
    const phases: string[] = [];
    const unsub = wsClient.onStatus((s) => phases.push(s.phase));

    wsClient.connect();
    const sock = MockWebSocket.instances[0];
    sock.onerror?.();

    expect(wsClient.status.phase).toBe("failed");
    expect(wsClient.status.reason).toContain("Cannot reach lem-engine");
    expect(wsClient.status.retryInMs).toBe(500);
    expect(phases[phases.length - 1]).toBe("failed");

    wsClient.disconnect();
    expect(wsClient.status.phase).toBe("closed");
    unsub();
  });
});

describe("LemEngineClient V2 Option A methods", () => {
  it("routes all V2 endpoints preserving nulls (AG-04) and typed payloads", async () => {
    const calls: Array<{ path: string; method: string; body?: string }> = [];
    const evalReq: StudyEvaluateRequest = {
      id: "djen-1",
      titre: "Digue Djen Djen",
      structure: {
        kind: "caisson_composite",
        nom: "Caisson",
        d_berme_m: 13,
        h_prime_m: 15,
        h_c_m: 6,
        largeur_b_m: 22,
        largeur_berme_bm_m: 10,
        w_eff_kn_par_m: null,
        mu_frottement: 0.6,
        regle_moins_15_deg: true,
        rho_roche_berme: 2650,
        reflexion_clapotis: 0.9,
        d50_sediment_m: null
      },
      etat_mer: {
        hm0_m: 5.2,
        tp_s: 11,
        beta_deg: 30,
        profondeur_toe_m: 18,
        est_au_large: false,
        bathymetrie_transfert: null,
        provenance_houle: "[L]"
      }
    };

    const fixtures: Record<string, unknown> = {
      "/api/study/evaluate": {
        id: "djen-1",
        titre: "Digue Djen Djen",
        domaine: "CaissonVerticalComposite",
        capacite_status: "calculable",
        modules: ["caisson"],
        est_presentable: true,
        verdict: "TIENT",
        biais: [],
        manques: [],
        entrees_non_verifiees: [],
        provenances: []
      } satisfies StudyEvaluateResponse,
      "/api/study/export": {
        nom_fichier: "lem-djen-1.json",
        statut_domaine: "CaissonVerticalComposite",
        est_presentable: true,
        bloque_par_r04: false,
        est_brouillon_nv: false,
        entrees_non_verifiees: [],
        manques: [],
        verdict_global: "TIENT",
        format: "json",
        contenu_texte: "{}",
        indicateurs: {},
        evaluation: {
          id: "djen-1",
          titre: "Digue Djen Djen",
          domaine: "CaissonVerticalComposite",
          capacite_status: "calculable",
          modules: ["caisson"],
          est_presentable: true,
          verdict: "TIENT",
          biais: [],
          manques: [],
          entrees_non_verifiees: [],
          provenances: []
        }
      } satisfies StudyExportResponse,
      "/api/basin/probes/check": {
        conditioning: {
          nb_sondes: 5,
          beta_deg: 20,
          det_norm_min: 0.42,
          det_norm_moy: 0.71,
          frequences_testees_hz: [0.5],
          frequences_singulieres_hz: [],
          paires_quasi_singulieres: [],
          est_exploitable: true,
          sans_singularite: true
        },
        hors_veine_utile: [],
        sensors: [],
        provenance: { niveau: "[C]", source: "zelt-skjelbreia", presentable: true }
      } satisfies ProbeCheckResponse,
      "/api/jumeau/separate": {
        freqs_hz: [0.5],
        s_inc: [0.02],
        s_ref: [0.006],
        kr_f: [0.55],
        kr_global: 0.55,
        singular_masked_bins: [],
        hm0_inc_m: 0.16,
        hm0_ref_m: 0.088,
        nb_sondes: 5,
        beta_deg: 20,
        conditioning: {
          nb_sondes: 5,
          beta_deg: 20,
          det_norm_min: 0.42,
          det_norm_moy: 0.71,
          frequences_testees_hz: [0.5],
          frequences_singulieres_hz: [],
          paires_quasi_singulieres: [],
          est_exploitable: true,
          sans_singularite: true
        },
        provenance: { niveau: "[C]", source: "zelt-skjelbreia", presentable: true }
      } satisfies SeparateV2Response,
      "/api/datasets/copernicus": {
        schema_version: "2.0",
        dataset_id: "algeria-v2",
        dataset_product: "MEDSEA",
        available_variables: ["VHM0", "VTPK", "VMDR"],
        missing_variables: [],
        sites: [],
        larhat_extremes_reconciliation: {},
        provenance: { niveau: "[F]", source: "copernicus", presentable: true }
      } satisfies CopernicusDatasetsV2Response,
      "/api/clash/analogues": {
        corpus_rows: 8864,
        wf_pool_rows: 8195,
        k: 10,
        kernel: "gaussien",
        pool: "wf_fiable_seulement",
        envelope: "in_domain",
        est_presentable: true,
        q_median_m3_s_m: 0.0012,
        quantiles_q_m3_s_m: [0.0004, 0.0008, 0.0012, 0.002, 0.003],
        quantiles_log10_q_star: [-3.5, -3.2, -3.0, -2.8, -2.5],
        d_min: 1.1,
        d_mean: 2.3,
        bandwidth: 2.3,
        analogues: [],
        provenance: { niveau: "[C]", source: "clash-v2", presentable: true },
        diagnostic: "InDomain"
      } satisfies ClashAnaloguesResponse
    };

    const client = new LemEngineClient({
      baseUrl: "http://127.0.0.1:48733",
      fetchFn: async (input, init) => {
        const path = new URL(String(input)).pathname;
        calls.push({
          path,
          method: init?.method ?? "GET",
          body: typeof init?.body === "string" ? init.body : undefined
        });
        return new Response(JSON.stringify(fixtures[path]), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
    });

    await expect(client.evaluateStudyV2(evalReq)).resolves.toMatchObject({ verdict: "TIENT" });
    await expect(
      client.exportStudyV2({
        titre: "Djen Djen",
        horodatage: "2026-11-28T03:00:00",
        evaluation: evalReq,
        format: "json"
      })
    ).resolves.toMatchObject({ bloque_par_r04: false });
    await expect(
      client.checkBasinProbes({
        enclosure: { kind: "lem_n01_musoir" },
        preset: "reseau_oblique2d",
        f_min_hz: 0.4,
        f_max_hz: 1.2,
        beta_deg: 20
      })
    ).resolves.toMatchObject({ conditioning: { nb_sondes: 5 } });
    await expect(
      client.separateWavesV2({
        probes_x_m: [10, 10.3, 10.8, 11.2, 11.7],
        probes_y_m: [-2, 0, 1.8, -0.9, 2.2],
        eta_series: [[0], [0], [0], [0], [0]],
        dt_s: 0.05,
        water_depth_m: 1,
        beta_deg: 20
      })
    ).resolves.toMatchObject({ kr_global: 0.55 });
    await expect(client.fetchCopernicusV2()).resolves.toMatchObject({ dataset_id: "algeria-v2" });
    await expect(
      client.searchClashAnalogues({
        hm0_toe_m: 0.1,
        tm_m1_0_toe_s: 1.6,
        beta_deg: 20,
        h_m: 0.25,
        ht_m: 0.25,
        bt_m: 0,
        hb_m: 0,
        b_berm_m: 0,
        rc_m: 0.12,
        ac_m: 0.12,
        gc_m: 0,
        cotad: 2,
        cotaincl: 2,
        gf: 0.5
      })
    ).resolves.toMatchObject({ corpus_rows: 8864, est_presentable: true });

    // AG-04 : null préservé tel quel sans substitution à 0
    const sentEvalBody = JSON.parse(calls[0].body!) as StudyEvaluateRequest;
    expect(sentEvalBody.structure.kind === "caisson_composite" && sentEvalBody.structure.w_eff_kn_par_m).toBeNull();
    expect(sentEvalBody.etat_mer.bathymetrie_transfert).toBeNull();
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "POST /api/study/evaluate",
      "POST /api/study/export",
      "POST /api/basin/probes/check",
      "POST /api/jumeau/separate",
      "GET /api/datasets/copernicus",
      "POST /api/clash/analogues"
    ]);
  });

  it("propagates 403 r04_blocked and offline errors without silent 0 fallbacks (AG-05 / AG-07)", async () => {
    const r04Payload: StudyExportBlockedResponse = {
      error: "r04_blocked",
      message: "R-04 bloquée : [NV]",
      bloque_par_r04: true,
      est_presentable: false,
      entrees_non_verifiees: ["etat_mer [NV]"],
      manques: ["[NV]"]
    };
    const r04Client = new LemEngineClient({
      fetchFn: async () =>
        new Response(JSON.stringify(r04Payload), {
          status: 403,
          headers: { "Content-Type": "application/json" }
        })
    });

    try {
      await r04Client.exportStudyV2({
        titre: "Test NV",
        horodatage: "2026-11-28T03:00:00",
        evaluation: {
          id: "nv",
          titre: "NV",
          structure: { kind: "port_agitation", nom: "Port" },
          etat_mer: { est_au_large: false, provenance_houle: "[NV]" }
        }
      });
      expect.unreachable("exportStudyV2 must throw on 403 r04_blocked");
    } catch (err) {
      expect(isR04BlockedError(err)).toBe(true);
      expect(err).toBeInstanceOf(LemEngineError);
      expect((err as LemEngineError).status).toBe(403);
    }

    const offlineClient = new LemEngineClient({
      fetchFn: async () => {
        throw new Error("connect ECONNREFUSED");
      }
    });
    await expect(offlineClient.checkHealth()).rejects.toMatchObject({
      name: "LemEngineError",
      status: 0,
      endpoint: "/api/health"
    });
    await expect(offlineClient.fetchCopernicusV2()).rejects.toBeInstanceOf(LemEngineError);
  });

  it("posts V3 engineering endpoints (/api/metocean/analyze, /api/bathymetry/propagate, /api/structure/multilayer, /api/solver/nlsw1d)", async () => {
    const calledPaths: string[] = [];
    const client = new LemEngineClient({
      baseUrl: "http://127.0.0.1:48733",
      fetchFn: async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        calledPaths.push(new URL(url).pathname);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
    });

    await client.analyzeMetocean({ mode: "local_netcdf", local_site_id: "bouismail_2024_01" });
    await client.propagateBathymetry({
      hm0_large_m: 8.0,
      tp_s: 12.0,
      azimut_houle_deg: 340,
      azimut_normale_ouvrage_deg: 0,
      niveau_zh_m: 0.87,
      points: [
        { x_m: 0, z_fond_zh_m: -45 },
        { x_m: 1500, z_fond_zh_m: -13 }
      ]
    });
    await client.evaluateMultilayerStructure({
      predimensionner_filtre_butee: true,
      sollicitation: {
        hm0_pied_m: 8.5,
        tp_s: 14.2,
        tm_minus_1_0_s: 12.9,
        tm_s: 11.1,
        beta_deg: 0,
        n_vagues: 3000,
        q_admissible_l_s_m: 5,
        niveau_surete: "Moyenne",
        echelle_modele_denom: 60
      }
    });
    await client.simulateNlsw1d({
      profondeur_pied_m: 13.87,
      cot_alpha_ouvrage: 1.5,
      revanche_rc_m: 7.0,
      hm0_m: 8.5,
      tp_s: 14.2
    });

    expect(calledPaths).toEqual([
      "/api/metocean/analyze",
      "/api/bathymetry/propagate",
      "/api/structure/multilayer",
      "/api/solver/nlsw1d"
    ]);
  });

  it("supports T6 flatbed-20probes benchmark and T7 olaFlow case export (standalone + client methods)", async () => {
    const calls: Array<{ path: string; method: string; body: unknown }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const path = new URL(String(input)).pathname;
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ path, method: init?.method ?? "GET", body });

      if (path === "/api/solver/flatbed-20probes") {
        return new Response(
          JSON.stringify({
            profondeur_d0_m: 12,
            tp_s: 8,
            gamma_jonswap: 3.3,
            longueur_onde_pic_m: 76.9,
            dx_m: 1.6,
            dt_s: 0.03,
            nb_pas_temps: 8000,
            hm0_cible_m: 1.5,
            energie_cible_j_m2: 1413.9,
            hm0_moyen_m: 1.498,
            energie_moyenne_j_m2: 1410.2,
            dispersion_inter_sondes_hm0_pct: 0.72,
            derive_energie_g1_gn_pct: -0.65,
            coeff_reflexion_kr: 0.011,
            en_bonne_position: true,
            sondes: [
              {
                id: 1,
                label: "G01",
                abscisse_x_m: 0,
                distance_en_lp: 0,
                m0_m2: 0.1404,
                hm0_mesure_m: 1.499,
                energie_j_m2: 1411.8,
                ecart_hm0_pct: -0.07,
                ecart_energie_pct: -0.15
              }
            ],
            provenance: { niveau: "[C]", source: "banc_fond_plat", presentable: true }
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (path === "/api/export/olaflow-case") {
        return new Response(
          JSON.stringify({
            project_slug: "digue-djen-djen",
            readme_instructions: "blockMesh && setFields && olaFlow",
            files: [
              { relative_path: "system/controlDict", content: "application olaFlow;" },
              { relative_path: "constant/porosityDict", content: "a 4(0.0 1000.0 1000.0 1000.0);" },
              { relative_path: "constant/waveDict", content: "outletAbsorptionBC 2DWaveAbsorptionVelocity;" }
            ],
            provenance: { niveau: "[L]", source: "Higuera 2013 olaFlow", presentable: true }
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
    };

    const benchRes = await fetchFlatbed20ProbesBenchmark(
      { profondeur_d0_m: 12, hm0_cible_m: 1.5, tp_s: 8, nb_sondes: 20 },
      { baseUrl: "http://127.0.0.1:48733", fetchFn: mockFetch }
    );
    expect(benchRes.en_bonne_position).toBe(true);
    expect(benchRes.sondes[0].label).toBe("G01");
    expect(Math.abs(benchRes.derive_energie_g1_gn_pct)).toBeLessThanOrEqual(2.0);

    const olaRes = await exportOlaFlowCase(
      {
        project_name: "Digue Djen Djen",
        hm0_large_m: 6.5,
        tp_s: 12.0,
        dir_houle_deg: 15,
        profondeur_large_m: 24.0,
        niveau_eau_zh_m: 0.6,
        dn50_carapace_m: 2.1,
        porosite_carapace: 0.4,
        cot_alpha: 2.0,
        cote_crete_m: 8.5
      },
      { baseUrl: "http://127.0.0.1:48733", fetchFn: mockFetch }
    );
    expect(olaRes.project_slug).toBe("digue-djen-djen");
    expect(olaRes.files.map((f) => f.relative_path)).toContain("constant/porosityDict");
    expect(olaRes.files.map((f) => f.relative_path)).toContain("constant/waveDict");
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "POST /api/solver/flatbed-20probes",
      "POST /api/export/olaflow-case"
    ]);
  });

  it("decodes both 6-plane and 7-plane (etaSeicheGrid) LEM3 binary packets plus enriched gauge/vessel metadata", async () => {
    function buildLem3Packet(nx: number, nz: number, planes: Float32Array[], headerObj: object): ArrayBuffer {
      const headerRaw = new TextEncoder().encode(JSON.stringify(headerObj));
      const pad = (4 - (headerRaw.byteLength % 4)) % 4;
      const headerAlignedLen = headerRaw.byteLength + pad;
      const nCells = nx * nz;
      const totalBytes = 16 + headerAlignedLen + nCells * 4 * planes.length;
      const buf = new ArrayBuffer(totalBytes);
      const dv = new DataView(buf);
      dv.setUint32(0, 0x334d454c, true); // "LEM3"
      dv.setUint32(4, headerAlignedLen, true);
      dv.setUint32(8, nx, true);
      dv.setUint32(12, nz, true);
      const u8 = new Uint8Array(buf);
      u8.set(headerRaw, 16);
      for (let p = 0; p < pad; p += 1) {
        u8[16 + headerRaw.byteLength + p] = 0x20;
      }
      let offset = 16 + headerAlignedLen;
      for (const plane of planes) {
        new Float32Array(buf, offset, nCells).set(plane);
        offset += nCells * 4;
      }
      return buf;
    }

    const baseHeader = {
      nx: 2,
      nz: 2,
      x_min_m: -100,
      x_max_m: 100,
      z_min_m: -100,
      z_max_m: 100,
      dx_m: 200,
      dz_m: 200,
      temps_final_s: 42.5,
      bilans_ouvrages: [],
      bilan_navire: {
        quai_id: "quai-1",
        classe: "methanier_295m",
        profondeur_poste_m: 16.5,
        tirant_eau_m: 11.8,
        pied_pilote_ok: true,
        hs_poste_m: 0.32,
        hs_adm_pianc_m: 0.45,
        roulis_max_deg: 1.1,
        tangage_max_deg: 0.6,
        pilonnement_max_m: 0.2,
        cavalement_max_m: 0.35,
        embardee_max_m: 0.28,
        lacet_max_deg: 0.5,
        tension_max_kn: 410,
        tension_mbl_pct: 30.37,
        mbl_kn: 1350,
        compression_defense_kn: 280,
        verdict: "CALME"
      },
      mesures_jauges: [
        { id: 1, eta_zh_m: 0.45, hm0_m: 1.48, energie_j_m2: 1376.4 }
      ],
      pose_navire_6dof: [0.12, -0.08, 0.05, 0.8, -0.3, 0.2, 395.0, 210.0],
      provenance: { niveau: "[C]", source: "Celeris LEM3", presentable: true }
    };

    const pZb = new Float32Array([-20, -20, -15, -15]);
    const pHs = new Float32Array([1.5, 1.5, 1.2, 1.2]);
    const pEta = new Float32Array([0.4, -0.3, 0.2, -0.1]);
    const pUx = new Float32Array([0.3, 0.0, 0.6, 0.0]);
    const pUz = new Float32Array([0.4, 0.5, 0.8, 0.0]);
    const pFoam = new Float32Array([0.0, 0.1, 0.5, 0.9]);
    const pSeiche = new Float32Array([0.08, 0.07, -0.05, -0.06]);

    // 1. Backward-compatible 6-plane LEM3 packet
    const pkt6 = buildLem3Packet(2, 2, [pZb, pHs, pEta, pUx, pUz, pFoam], baseHeader);
    const client6 = new LemEngineClient({
      fetchFn: async () => new Response(pkt6, { status: 200, headers: { "Content-Type": "application/octet-stream" } })
    });
    const res6 = await client6.stepCelerisDomain2DBinary({ sessionId: "s6", frame: 0, timeS: 1.2 });
    expect(res6.is_lem3_celeris).toBe(true);
    expect(res6.etaSeicheGrid).toBeUndefined();
    expect(res6.vitesse_m_s[0]).toBeCloseTo(0.5, 5); // hypot(0.3, 0.4)
    expect(res6.header.bilan_navire?.mbl_kn).toBe(1350);
    expect(res6.header.mesures_jauges?.[0]?.energie_j_m2).toBeCloseTo(1376.4, 2);

    // 2. Enriched 7-plane LEM3 packet with etaSeicheGrid
    const pkt7 = buildLem3Packet(2, 2, [pZb, pHs, pEta, pUx, pUz, pFoam, pSeiche], baseHeader);
    const client7 = new LemEngineClient({
      fetchFn: async () => new Response(pkt7, { status: 200, headers: { "Content-Type": "application/octet-stream" } })
    });
    const res7 = await client7.stepCelerisDomain2DBinary({ sessionId: "s7", frame: 0, timeS: 1.2 });
    expect(res7.is_lem3_celeris).toBe(true);
    expect(res7.etaSeicheGrid).toBeInstanceOf(Float32Array);
    expect(Array.from(res7.etaSeicheGrid!)).toEqual(Array.from(pSeiche));

    // 3. Corrupted byte length rejected explicitly (AG-07)
    const badBuf = pkt6.slice(0, pkt6.byteLength - 4);
    const clientBad = new LemEngineClient({
      fetchFn: async () => new Response(badBuf, { status: 200, headers: { "Content-Type": "application/octet-stream" } })
    });
    await expect(
      clientBad.stepCelerisDomain2DBinary({ sessionId: "sbad", frame: 0, timeS: 1.2 })
    ).rejects.toBeInstanceOf(LemEngineError);
  });
});
