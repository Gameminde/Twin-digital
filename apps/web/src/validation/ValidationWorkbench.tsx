import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Bookmark,
  Check,
  CircleAlert,
  ClipboardCheck,
  Download,
  Flag,
  Play,
  RotateCcw,
  Square,
  Target
} from "lucide-react";
import type {
  AttitudeSample,
  ConnectionState,
  GuidedValidationMarkerAction,
  GuidedValidationTestId,
  MotionChannelKey
} from "@sbg-ops/types";
import { RealtimeClient } from "../lib/realtimeClient.js";
import type { AgentLinkStatus } from "../lib/agentEndpoint.js";
import { agentHttpBase } from "../lib/agentEndpoint.js";

type ValidationAxis = "x" | "y" | "z";

interface ValidationTest {
  id: GuidedValidationTestId;
  label: string;
  shortLabel: string;
  channel: MotionChannelKey;
  unit: "m" | "deg";
  target: number;
  tolerance: number;
  returnTolerance: number;
  axis: ValidationAxis;
  instruction: string;
  unavailableHint?: string;
}

interface LatestChannel {
  value: number;
  timestampMs: number;
  source: string;
  status?: string;
}

interface ReferencePoint {
  value: number;
  timestampMs: number;
}

interface ActivePhase {
  testId: GuidedValidationTestId;
  reference: ReferencePoint;
  startedAtMs: number;
  targetObserved?: number;
  returnObserved?: number;
}

interface MarkerLogRow {
  timestampMs: number;
  testId: GuidedValidationTestId;
  action: GuidedValidationMarkerAction;
  observedValue?: number;
  targetValue?: number;
  unit: "m" | "deg";
  detail: string;
}

interface AnalysisResult {
  testId: GuidedValidationTestId;
  label: string;
  unit: "m" | "deg";
  target: number;
  observed: number | null;
  error: number | null;
  returnResidual: number | null;
  samples: number;
  verdict: "conforme" | "a-revoir" | "incomplet";
}

const TESTS: readonly ValidationTest[] = [
  {
    id: "roll",
    label: "Roulis",
    shortLabel: "Roll",
    channel: "rollDeg",
    unit: "deg",
    target: 15,
    tolerance: 0.5,
    returnTolerance: 0.5,
    axis: "x",
    instruction: "Incline la SBG sur son axe longitudinal jusqu'a 15 degres, marque la cible, puis reviens a plat."
  },
  {
    id: "pitch",
    label: "Tangage",
    shortLabel: "Pitch",
    channel: "pitchDeg",
    unit: "deg",
    target: 15,
    tolerance: 0.5,
    returnTolerance: 0.5,
    axis: "y",
    instruction: "Bascule la SBG vers l'avant ou l'arriere jusqu'a 15 degres, marque la cible, puis reviens a plat."
  },
  {
    id: "heave",
    label: "Pilonnement",
    shortLabel: "Heave",
    channel: "heaveM",
    unit: "m",
    target: 0.3,
    tolerance: 0.015,
    returnTolerance: 0.02,
    axis: "z",
    instruction: "Garde la SBG horizontale. Monte ou descends continument jusqu'a 30 cm, marque la cible et reviens tout de suite a la reference."
  },
  {
    id: "surge",
    label: "Translation X",
    shortLabel: "Surge",
    channel: "surgeM",
    unit: "m",
    target: 0.3,
    tolerance: 0.015,
    returnTolerance: 0.02,
    axis: "x",
    instruction: "Fais glisser la SBG sans la lever sur l'axe avant/arriere X jusqu'a 30 cm, marque la cible et reviens."
  },
  {
    id: "sway",
    label: "Translation Y",
    shortLabel: "Sway",
    channel: "swayM",
    unit: "m",
    target: 0.3,
    tolerance: 0.015,
    returnTolerance: 0.02,
    axis: "y",
    instruction: "Fais glisser la SBG sans la lever lateralement sur l'axe Y jusqu'a 30 cm, marque la cible et reviens."
  },
  {
    id: "yaw",
    label: "Lacet / cap",
    shortLabel: "Yaw",
    channel: "yawDeg",
    unit: "deg",
    target: 90,
    tolerance: 2,
    returnTolerance: 2,
    axis: "z",
    instruction: "Garde la SBG horizontale et tourne-la sur elle-meme de 90 degres, marque la cible puis reviens au cap de reference.",
    unavailableHint: "Le test est arme uniquement lorsque la SBG publie un cap valide."
  }
] as const;

const TEST_BY_ID = new Map(TESTS.map((test) => [test.id, test]));
const MAX_CAPTURED_SAMPLES = 60_000;
const EMPTY_LINK_STATUS: AgentLinkStatus = {
  phase: "closed",
  reason: "",
  attempts: 0,
  retryInMs: null,
  lastOpenMs: null,
  lastMessageMs: null
};

export function ValidationWorkbench() {
  const [connectionState, setConnectionState] = useState<ConnectionState | null>(null);
  const [linkStatus, setLinkStatus] = useState<AgentLinkStatus>(EMPTY_LINK_STATUS);
  const [latest, setLatest] = useState<Partial<Record<MotionChannelKey, LatestChannel>>>({});
  const [selectedTestId, setSelectedTestId] = useState<GuidedValidationTestId>("heave");
  const [references, setReferences] = useState<Partial<Record<GuidedValidationTestId, ReferencePoint>>>({});
  const [activePhase, setActivePhase] = useState<ActivePhase | null>(null);
  const [markerRows, setMarkerRows] = useState<MarkerLogRow[]>([]);
  const [results, setResults] = useState<AnalysisResult[]>([]);
  const [campaignSessionId, setCampaignSessionId] = useState<string | null>(null);
  const [completedSessionId, setCompletedSessionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("Connexion a l'agent en cours.");
  const [isBusy, setIsBusy] = useState(false);

  const client = useMemo(() => new RealtimeClient(), []);
  const latestRef = useRef<Partial<Record<MotionChannelKey, LatestChannel>>>({});
  const samplesRef = useRef<AttitudeSample[]>([]);
  const visualTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    client.connect();
    const scheduleVisualUpdate = () => {
      if (visualTimerRef.current) return;
      visualTimerRef.current = setTimeout(() => {
        visualTimerRef.current = null;
        setLatest({ ...latestRef.current });
      }, 80);
    };
    const unsubscribeSample = client.onSample((sample) => {
      samplesRef.current.push(sample);
      if (samplesRef.current.length > MAX_CAPTURED_SAMPLES) samplesRef.current.splice(0, samplesRef.current.length - MAX_CAPTURED_SAMPLES);
      for (const test of TESTS) {
        const value = sample[test.channel];
        if (typeof value !== "number" || !Number.isFinite(value)) continue;
        latestRef.current[test.channel] = {
          value,
          timestampMs: sample.hostTimestampMs,
          source: sample.source,
          status: sample.status
        };
      }
      scheduleVisualUpdate();
    });
    const unsubscribeState = client.onState((state) => setConnectionState(state));
    const unsubscribeLink = client.onLinkStatus((state) => setLinkStatus(state));
    return () => {
      unsubscribeSample();
      unsubscribeState();
      unsubscribeLink();
      if (visualTimerRef.current) clearTimeout(visualTimerRef.current);
      visualTimerRef.current = null;
      client.disconnect();
    };
  }, [client]);

  const selectedTest = TEST_BY_ID.get(selectedTestId) ?? TESTS[0];
  const selectedLatest = latest[selectedTest.channel];
  const selectedReference = references[selectedTest.id];
  const isCampaignRecording = Boolean(
    campaignSessionId && connectionState?.isRecording && connectionState.activeSessionId === campaignSessionId
  );
  const headingAvailable = typeof latest.yawDeg?.value === "number";
  const canUseSelectedTest = selectedTest.id !== "yaw" || headingAvailable;
  const currentRelative = selectedLatest && selectedReference
    ? relativeToReference(selectedTest, selectedLatest.value, selectedReference.value)
    : null;
  const targetDistance = currentRelative === null ? null : Math.abs(currentRelative);
  const gaugeMax = selectedTest.target * 1.25;
  const gaugePercent = targetDistance === null ? 0 : Math.min(100, (targetDistance / gaugeMax) * 100);
  const targetPercent = (selectedTest.target / gaugeMax) * 100;
  const targetOnTolerance = targetDistance !== null && Math.abs(targetDistance - selectedTest.target) <= selectedTest.tolerance;
  const activeForSelected = activePhase?.testId === selectedTest.id ? activePhase : null;

  const appendMarker = useCallback(async (
    test: ValidationTest,
    action: GuidedValidationMarkerAction,
    observedValue: number | undefined,
    detail: string,
    direction?: -1 | 1
  ) => {
    const result = await client.sendCommand({
      type: "appendValidationMarker",
      marker: {
        testId: test.id,
        action,
        unit: test.unit,
        targetValue: test.target,
        observedValue,
        direction,
        note: detail
      }
    });
    if (!result.ok) {
      setFeedback(result.message);
      return null;
    }
    setMarkerRows((rows) => [{
      timestampMs: result.timestampMs,
      testId: test.id,
      action,
      observedValue,
      targetValue: test.target,
      unit: test.unit,
      detail
    }, ...rows].slice(0, 80));
    return result.timestampMs;
  }, [client]);

  const startCampaign = useCallback(async () => {
    if (isBusy) return;
    if (!connectionState?.recordingPreflight?.ready) {
      setFeedback("Acquisition non prete : corrige les elements bloquants affiches par l'agent avant de commencer.");
      return;
    }
    setIsBusy(true);
    const result = await client.sendCommand({
      type: "startRecording",
      deviceLabel: "Validation guidee SBG",
      operatorNote: "Campagne manuelle de validation des mouvements. Les jalons operateur sont enregistres dans validation-markers.csv.",
      recordingMode: "diagnostic"
    });
    setIsBusy(false);
    if (!result.ok || !result.sessionId) {
      setFeedback(result.message);
      return;
    }
    samplesRef.current = [];
    latestRef.current = {};
    setLatest({});
    setReferences({});
    setMarkerRows([]);
    setResults([]);
    setActivePhase(null);
    setCompletedSessionId(null);
    setCampaignSessionId(result.sessionId);
    setFeedback(`Campagne en cours : ${result.sessionId}. Capture d'abord une reference pour chaque axe.`);
  }, [client, connectionState?.recordingPreflight?.ready, isBusy]);

  const captureReference = useCallback(async () => {
    if (!isCampaignRecording || isBusy || !selectedLatest || !canUseSelectedTest) return;
    setIsBusy(true);
    const timestampMs = await appendMarker(selectedTest, "reference", selectedLatest.value, "Reference immobile capturee.");
    setIsBusy(false);
    if (!timestampMs) return;
    setReferences((current) => ({
      ...current,
      [selectedTest.id]: { value: selectedLatest.value, timestampMs }
    }));
    setFeedback(`Reference ${selectedTest.label.toLowerCase()} capturee a ${formatSigned(selectedLatest.value, selectedTest.unit)}.`);
  }, [appendMarker, canUseSelectedTest, isBusy, isCampaignRecording, selectedLatest, selectedTest]);

  const startPhase = useCallback(async () => {
    if (!isCampaignRecording || isBusy || activePhase || !selectedReference || !selectedLatest || !canUseSelectedTest) return;
    setIsBusy(true);
    const timestampMs = await appendMarker(selectedTest, "phase-start", 0, "Manipulation commencee depuis la reference.");
    setIsBusy(false);
    if (!timestampMs) return;
    setActivePhase({
      testId: selectedTest.id,
      reference: selectedReference,
      startedAtMs: timestampMs
    });
    setFeedback(`Manipule maintenant la SBG. Arrete a ${formatUnsigned(selectedTest.target, selectedTest.unit)}, puis marque la cible.`);
  }, [activePhase, appendMarker, canUseSelectedTest, isBusy, isCampaignRecording, selectedLatest, selectedReference, selectedTest]);

  const markTarget = useCallback(async () => {
    if (!activeForSelected || !selectedLatest || isBusy || currentRelative === null) return;
    const observed = Math.abs(currentRelative);
    const direction = currentRelative < 0 ? -1 : 1;
    setIsBusy(true);
    const timestampMs = await appendMarker(selectedTest, "target-reached", observed, "Cible marquee par l'operateur.", direction);
    setIsBusy(false);
    if (!timestampMs) return;
    setActivePhase((phase) => phase && phase.testId === selectedTest.id ? { ...phase, targetObserved: observed } : phase);
    setFeedback(`Cible marquee a ${formatUnsigned(observed, selectedTest.unit)}. Reviens maintenant a la reference.`);
  }, [activeForSelected, appendMarker, currentRelative, isBusy, selectedLatest, selectedTest]);

  const markReturn = useCallback(async () => {
    if (!activeForSelected || !selectedLatest || isBusy || currentRelative === null) return;
    const observed = Math.abs(currentRelative);
    setIsBusy(true);
    const timestampMs = await appendMarker(selectedTest, "return-reached", observed, "Retour a la reference marque par l'operateur.");
    setIsBusy(false);
    if (!timestampMs) return;
    setActivePhase((phase) => phase && phase.testId === selectedTest.id ? { ...phase, returnObserved: observed } : phase);
    setFeedback(`Retour marque. Residuel : ${formatUnsigned(observed, selectedTest.unit)}.`);
  }, [activeForSelected, appendMarker, currentRelative, isBusy, selectedLatest, selectedTest]);

  const finishPhase = useCallback(async () => {
    if (!activeForSelected || isBusy) return;
    setIsBusy(true);
    const finishedAtMs = await appendMarker(selectedTest, "phase-end", activeForSelected.targetObserved, "Phase cloturee et analysee.");
    setIsBusy(false);
    if (!finishedAtMs) return;
    const analysis = analysePhase(selectedTest, activeForSelected, finishedAtMs, samplesRef.current);
    setResults((current) => [...current.filter((result) => result.testId !== selectedTest.id), analysis]);
    setActivePhase(null);
    setFeedback(`${selectedTest.label} analyse : ${verdictLabel(analysis.verdict)}.`);
  }, [activeForSelected, appendMarker, isBusy, selectedTest]);

  const endCampaign = useCallback(async () => {
    if (!isCampaignRecording || isBusy || activePhase) return;
    setIsBusy(true);
    const result = await client.sendCommand({ type: "stopRecording" });
    setIsBusy(false);
    if (!result.ok) {
      setFeedback(result.message);
      return;
    }
    const sessionId = result.sessionId ?? campaignSessionId;
    setCampaignSessionId(null);
    setCompletedSessionId(sessionId);
    setFeedback("Campagne cloturee. Les donnees brutes, jalons et analyse locale sont disponibles.");
  }, [activePhase, campaignSessionId, client, isBusy, isCampaignRecording]);

  const downloadAnalysis = useCallback(() => {
    if (results.length === 0) return;
    const rows = [
      "test,unite,cible,observe,erreur,retour_residuel,echantillons,verdict",
      ...results.map((result) => [
        result.label,
        result.unit,
        result.target,
        result.observed ?? "",
        result.error ?? "",
        result.returnResidual ?? "",
        result.samples,
        result.verdict
      ].map(csvCell).join(","))
    ];
    const url = URL.createObjectURL(new Blob([`${rows.join("\n")}\n`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "analyse-validation-sbg.csv";
    link.click();
    URL.revokeObjectURL(url);
  }, [results]);

  const downloadSessionId = completedSessionId ?? campaignSessionId;
  const markerUrl = downloadSessionId ? `${agentHttpBase()}/api/sessions/${encodeURIComponent(downloadSessionId)}/validation-markers.csv` : null;
  const telemetryUrl = downloadSessionId ? `${agentHttpBase()}/api/sessions/${encodeURIComponent(downloadSessionId)}/telemetry.csv` : null;

  return (
    <main className="validation-shell">
      <header className="validation-topbar">
        <a className="validation-back" href="/" title="Retour au tableau de bord">
          <ArrowLeft size={16} aria-hidden />
          <span>Dashboard</span>
        </a>
        <div className="validation-title">
          <span className="validation-kicker">SBG Ekinox-A · protocole operateur</span>
          <h1>Banc de validation des mouvements</h1>
        </div>
        <div className="validation-link-state" data-state={linkStatus.phase}>
          <span className="validation-link-dot" aria-hidden />
          <strong>{connectionState?.serial.open ? "COM4 en direct" : "Liaison a verifier"}</strong>
          <small>{connectionState?.serial.deviceSampleRateHz?.toFixed(0) ?? "--"} Hz · {connectionState?.serial.detectedProtocol?.toUpperCase() ?? "--"}</small>
        </div>
      </header>

      <section className="validation-grid" aria-label="Banc de validation SBG">
        <aside className="validation-protocol" aria-label="Tests disponibles">
          <div className="validation-section-heading">
            <span>SEQUENCE</span>
            <strong>Choisir un mouvement</strong>
          </div>
          <div className="validation-test-list">
            {TESTS.map((test) => {
              const isSelected = selectedTest.id === test.id;
              const isUnavailable = test.id === "yaw" && !headingAvailable;
              const hasResult = results.some((result) => result.testId === test.id);
              return (
                <button
                  className="validation-test-row"
                  data-axis={test.axis}
                  data-selected={isSelected}
                  data-unavailable={isUnavailable}
                  key={test.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => !activePhase && setSelectedTestId(test.id)}
                  disabled={Boolean(activePhase && !isSelected)}
                >
                  <span className="validation-axis-mark" aria-hidden>{test.axis.toUpperCase()}</span>
                  <span className="validation-test-copy">
                    <strong>{test.label}</strong>
                    <small>{formatUnsigned(test.target, test.unit)} cible</small>
                  </span>
                  <span className="validation-test-state" title={isUnavailable ? test.unavailableHint : hasResult ? "Analyse disponible" : "Pret a tester"}>
                    {isUnavailable ? <CircleAlert size={16} aria-hidden /> : hasResult ? <Check size={16} aria-hidden /> : <ChevronMarker />}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="validation-frame-note">
            <strong>Repere SBG</strong>
            <span>+X avant · +Y tribord · +Z bas</span>
          </div>
        </aside>

        <section className="validation-live" aria-label="Mesure en direct">
          <div className="validation-live-heading">
            <div>
              <span className="validation-kicker">MESURE ACTIVE</span>
              <h2>{selectedTest.label}</h2>
            </div>
            <div className="validation-source-readout">
              <Activity size={15} aria-hidden />
              <span>{selectedLatest ? `${selectedLatest.source} · ${ageLabel(selectedLatest.timestampMs)}` : "En attente de cette mesure"}</span>
            </div>
          </div>

          <section className="validation-instrument" data-axis={selectedTest.axis}>
            <div className="validation-instrument-copy">
              <span>ECART DEPUIS REFERENCE</span>
              <strong>{currentRelative === null ? "--" : formatSigned(currentRelative, selectedTest.unit)}</strong>
              <small>{selectedReference ? `reference ${formatSigned(selectedReference.value, selectedTest.unit)}` : "capture une reference immobile"}</small>
            </div>
            <div className="validation-ruler" aria-label={`Mesure ${selectedTest.label} vers cible ${formatUnsigned(selectedTest.target, selectedTest.unit)}`}>
              <div className="validation-ruler-scale" aria-hidden>
                <span>{formatUnsigned(gaugeMax, selectedTest.unit)}</span>
                <span>{formatUnsigned(selectedTest.target, selectedTest.unit)}</span>
                <span>0</span>
              </div>
              <div className="validation-ruler-track">
                <span className="validation-ruler-target" style={{ bottom: `${targetPercent}%` }} />
                <span className="validation-ruler-fill" style={{ height: `${gaugePercent}%` }} />
                <span className="validation-ruler-needle" style={{ bottom: `${gaugePercent}%` }} />
              </div>
              <div className="validation-ruler-target-label">
                <Target size={14} aria-hidden />
                {formatUnsigned(selectedTest.target, selectedTest.unit)}
              </div>
            </div>
            <div className="validation-instrument-status" data-state={targetOnTolerance ? "target" : activeForSelected ? "moving" : "idle"}>
              <span>{targetOnTolerance ? "Cible atteinte" : activeForSelected ? "Manipulation en cours" : "En attente"}</span>
              <strong>{targetDistance === null ? "--" : formatUnsigned(targetDistance, selectedTest.unit)}</strong>
            </div>
          </section>

          <p className="validation-instruction">{selectedTest.instruction}</p>

          <div className="validation-phase-controls">
            <button className="validation-command muted" type="button" onClick={captureReference} disabled={!isCampaignRecording || isBusy || !selectedLatest || !canUseSelectedTest || Boolean(activePhase)}>
              <Bookmark size={16} aria-hidden />
              Reference
            </button>
            <button className="validation-command primary" type="button" onClick={startPhase} disabled={!isCampaignRecording || isBusy || !selectedReference || !canUseSelectedTest || Boolean(activePhase)}>
              <Play size={16} aria-hidden />
              Commencer
            </button>
            <button className="validation-command target" type="button" onClick={markTarget} disabled={!activeForSelected || isBusy || currentRelative === null}>
              <Target size={16} aria-hidden />
              Marquer cible
            </button>
            <button className="validation-command muted" type="button" onClick={markReturn} disabled={!activeForSelected || isBusy || currentRelative === null}>
              <RotateCcw size={16} aria-hidden />
              Marquer retour
            </button>
            <button className="validation-command finish" type="button" onClick={finishPhase} disabled={!activeForSelected || isBusy}>
              <ClipboardCheck size={16} aria-hidden />
              Clore essai
            </button>
          </div>
          {selectedTest.id === "yaw" && !headingAvailable && (
            <p className="validation-warning">Cap indisponible : la SBG doit publier `HDG:VALID` avant que le lacet puisse etre valide.</p>
          )}
        </section>

        <aside className="validation-evidence" aria-label="Campagne et preuves">
          <section className="validation-run-panel">
            <div className="validation-section-heading">
              <span>CAMPAGNE</span>
              <strong>{isCampaignRecording ? "Acquisition active" : completedSessionId ? "Session cloturee" : "Pas de session"}</strong>
            </div>
            <p className="validation-session-id">{campaignSessionId ?? completedSessionId ?? "Les donnees ne sont pas encore enregistrees."}</p>
            {!isCampaignRecording ? (
              <button className="validation-command primary full" type="button" onClick={startCampaign} disabled={isBusy || Boolean(connectionState?.isRecording)}>
                <Play size={16} aria-hidden />
                Demarrer campagne
              </button>
            ) : (
              <button className="validation-command danger full" type="button" onClick={endCampaign} disabled={isBusy || Boolean(activePhase)}>
                <Square size={16} aria-hidden />
                Terminer campagne
              </button>
            )}
            {activePhase && <p className="validation-run-lock">Clore l'essai {TEST_BY_ID.get(activePhase.testId)?.label.toLowerCase()} avant de terminer la campagne.</p>}
          </section>

          <section className="validation-feedback" data-level={feedback.includes("non prete") || feedback.includes("indisponible") ? "warning" : "info"} role="status">
            {feedback}
          </section>

          <section className="validation-results-section">
            <div className="validation-section-heading compact">
              <span>ANALYSE</span>
              <strong>{results.length}/6 essais clos</strong>
            </div>
            {results.length === 0 ? (
              <p className="validation-empty">Les resultats apparaissent apres la cloture de chaque essai.</p>
            ) : (
              <div className="validation-result-table">
                {results.map((result) => (
                  <div className="validation-result-row" data-verdict={result.verdict} key={result.testId}>
                    <strong>{result.label}</strong>
                    <span>{result.observed === null ? "--" : formatUnsigned(result.observed, result.unit)} / {formatUnsigned(result.target, result.unit)}</span>
                    <span>{result.error === null ? "--" : `erreur ${formatSigned(result.error, result.unit)}`}</span>
                    <b>{verdictLabel(result.verdict)}</b>
                  </div>
                ))}
              </div>
            )}
            <button className="validation-download" type="button" onClick={downloadAnalysis} disabled={results.length === 0}>
              <Download size={15} aria-hidden />
              Exporter analyse CSV
            </button>
          </section>

          <section className="validation-log-section">
            <div className="validation-section-heading compact">
              <span>JALONS</span>
              <strong>{markerRows.length} enregistres</strong>
            </div>
            <div className="validation-log-list">
              {markerRows.length === 0 ? <p className="validation-empty">Les actions operateur seront ecrites dans la session.</p> : markerRows.slice(0, 8).map((row) => (
                <div className="validation-log-row" key={`${row.timestampMs}-${row.action}`}>
                  <time>{new Date(row.timestampMs).toLocaleTimeString()}</time>
                  <span>{TEST_BY_ID.get(row.testId)?.shortLabel} · {markerActionLabel(row.action)}</span>
                  <strong>{row.observedValue === undefined ? "" : formatUnsigned(row.observedValue, row.unit)}</strong>
                </div>
              ))}
            </div>
            <div className="validation-artifacts">
              {markerUrl && <a href={markerUrl}><Flag size={14} aria-hidden /> Jalons CSV</a>}
              {telemetryUrl && <a href={telemetryUrl}><Download size={14} aria-hidden /> Telemetrie CSV</a>}
            </div>
          </section>
        </aside>
      </section>
    </main>
  );
}

function analysePhase(test: ValidationTest, phase: ActivePhase, finishedAtMs: number, samples: readonly AttitudeSample[]): AnalysisResult {
  const values = samples
    .filter((sample) => sample.hostTimestampMs >= phase.startedAtMs && sample.hostTimestampMs <= finishedAtMs)
    .map((sample) => sample[test.channel])
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
    .map((value) => Math.abs(relativeToReference(test, value, phase.reference.value)));
  const maximum = values.length > 0 ? Math.max(...values) : null;
  const observed = phase.targetObserved ?? maximum;
  const error = observed === null || observed === undefined ? null : observed - test.target;
  const returnResidual = phase.returnObserved ?? null;
  // Judge on `error` directly, not on `observed`: `error` is the number actually
  // compared against tolerance, and guarding it removes the null-narrowing trap.
  const verdict = error === null || returnResidual === null
    ? "incomplet"
    : Math.abs(error) <= test.tolerance && returnResidual <= test.returnTolerance
      ? "conforme"
      : "a-revoir";
  return {
    testId: test.id,
    label: test.label,
    unit: test.unit,
    target: test.target,
    observed: observed ?? null,
    error,
    returnResidual,    samples: values.length,
    verdict
  };
}

function relativeToReference(test: ValidationTest, current: number, reference: number): number {
  if (test.id !== "yaw") return current - reference;
  const wrapped = (current - reference + 540) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

function formatSigned(value: number, unit: "m" | "deg"): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${formatUnsigned(value, unit)}`;
}

function formatUnsigned(value: number, unit: "m" | "deg"): string {
  if (unit === "deg") return `${value.toFixed(2)} deg`;
  return `${(value * 100).toFixed(1)} cm`;
}

function ageLabel(timestampMs: number): string {
  const age = Math.max(0, Date.now() - timestampMs);
  return age < 1000 ? "direct" : `${(age / 1000).toFixed(1)} s`;
}

function markerActionLabel(action: GuidedValidationMarkerAction): string {
  switch (action) {
    case "reference": return "reference";
    case "phase-start": return "depart";
    case "target-reached": return "cible";
    case "return-reached": return "retour";
    case "phase-end": return "cloture";
  }
}

function verdictLabel(verdict: AnalysisResult["verdict"]): string {
  if (verdict === "conforme") return "Conforme";
  if (verdict === "a-revoir") return "A revoir";
  return "Incomplet";
}

function csvCell(value: string | number): string {
  const raw = String(value);
  return /[",\n]/.test(raw) ? `"${raw.replaceAll("\"", "\"\"")}"` : raw;
}

function ChevronMarker() {
  return <span className="validation-chevron" aria-hidden>›</span>;
}
