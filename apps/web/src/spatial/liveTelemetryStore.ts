import { useSyncExternalStore } from "react";
import type { FlumeLiveTelemetrySample } from "../twin3d";

export interface LiveTelemetryHistorySnapshot {
  readonly latest: FlumeLiveTelemetrySample | null;
  readonly probeHistoryById: Readonly<Record<string, readonly number[]>>;
  readonly runupHistoryM: readonly number[];
  readonly qHistoryLsM: readonly number[];
}

const MAX_HISTORY_POINTS = 76;

const EMPTY_SNAPSHOT: LiveTelemetryHistorySnapshot = {
  latest: null,
  probeHistoryById: {},
  runupHistoryM: [],
  qHistoryLsM: [],
};

let currentSnapshot: LiveTelemetryHistorySnapshot = EMPTY_SNAPSHOT;
const listeners = new Set<() => void>();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function pushLiveTelemetrySample(sample: FlumeLiveTelemetrySample): void {
  const nextProbes: Record<string, readonly number[]> = {};
  for (const probe of sample.probes) {
    const prevSeries = currentSnapshot.probeHistoryById[probe.id];
    const nextSeries = prevSeries ? [...prevSeries, probe.etaProtoM] : [probe.etaProtoM];
    nextProbes[probe.id] =
      nextSeries.length > MAX_HISTORY_POINTS
        ? nextSeries.slice(nextSeries.length - MAX_HISTORY_POINTS)
        : nextSeries;
  }

  const nextRunup = [...currentSnapshot.runupHistoryM, sample.runupInstM];
  const nextQ = [...currentSnapshot.qHistoryLsM, sample.qInstLsM];

  currentSnapshot = {
    latest: sample,
    probeHistoryById: nextProbes,
    runupHistoryM:
      nextRunup.length > MAX_HISTORY_POINTS
        ? nextRunup.slice(nextRunup.length - MAX_HISTORY_POINTS)
        : nextRunup,
    qHistoryLsM:
      nextQ.length > MAX_HISTORY_POINTS
        ? nextQ.slice(nextQ.length - MAX_HISTORY_POINTS)
        : nextQ,
  };
  emitChange();
}

export function resetLiveTelemetryHistory(): void {
  currentSnapshot = EMPTY_SNAPSHOT;
  emitChange();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLiveTelemetrySnapshot(): LiveTelemetryHistorySnapshot {
  return currentSnapshot;
}

function getServerSnapshot(): LiveTelemetryHistorySnapshot {
  return EMPTY_SNAPSHOT;
}

export function useLiveTelemetrySnapshot(): LiveTelemetryHistorySnapshot {
  return useSyncExternalStore(subscribe, getLiveTelemetrySnapshot, getServerSnapshot);
}
