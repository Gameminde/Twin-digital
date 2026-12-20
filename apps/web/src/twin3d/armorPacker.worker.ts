import {
  packCurvilinearCorridorArmor,
  type CurvilinearArmorPackSpec,
  type PackedArmorTransferBundle,
} from "./NaturalArmorPacker";

export interface ArmorWorkerRequestMessage {
  readonly requestId: number;
  readonly ouvrageId: string;
  readonly spec: CurvilinearArmorPackSpec;
}

export interface ArmorWorkerResponseMessage {
  readonly requestId: number;
  readonly ouvrageId: string;
  readonly bundle: PackedArmorTransferBundle;
}

const workerScope = globalThis as unknown as {
  onmessage: ((ev: MessageEvent<ArmorWorkerRequestMessage>) => void) | null;
  postMessage: (msg: ArmorWorkerResponseMessage, transfer?: Transferable[]) => void;
};

if (typeof workerScope.postMessage === "function" && typeof window === "undefined") {
  workerScope.onmessage = (ev: MessageEvent<ArmorWorkerRequestMessage>) => {
    const { requestId, ouvrageId, spec } = ev.data;
    const bundle = packCurvilinearCorridorArmor(spec);
    const transfers: Transferable[] = [];
    for (const b of bundle.buckets) {
      transfers.push(b.posScale.buffer, b.quat.buffer, b.meta.buffer);
    }
    workerScope.postMessage({ requestId, ouvrageId, bundle }, transfers);
  };
}
