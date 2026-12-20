import * as THREE from "three";
import { solveAsymmetricCatenary } from "../../ship3d/vessel/catenary";

export type MooringLineStatus = "SUSPENDED" | "SEABED" | "TAUT";

export interface LiveMooringLineState {
  readonly id: string;
  readonly label: string;
  readonly spanM: number;
  readonly riseM: number;
  readonly tensionKN: number;
  readonly modelTensionN: number;
  readonly tensionPct: number;
  readonly status: MooringLineStatus;
}

export interface MooringRigUpdateOptions {
  readonly scaleRatio: number;
  readonly slackPercent: number;
  readonly lineWeightNPerM?: number;
  readonly geometryLengthM: number;
  readonly geometryBeamM: number;
  readonly quayFaceZ: number;
  readonly waterY: number;
  readonly floorY: number;
  readonly isV2Quay: boolean;
}

export interface MooringLineRigHandle {
  readonly group: THREE.Group;
  update(vesselMotionRoot: THREE.Object3D, options: MooringRigUpdateOptions): LiveMooringLineState[];
  dispose(): void;
}

interface MooringAnchorDef {
  readonly id: string;
  readonly label: string;
  /** Ship-local bitt position normalized against reference 4.00m x 0.65m model. */
  readonly shipLocal: readonly [number, number, number];
  /** Quay bollard X (m, scaled proportionally with vessel length) and height above water. */
  readonly bollardX: number;
}

const REFERENCE_LOA_M = 4.0;
const REFERENCE_BEAM_M = 0.65;
const SAMPLES = 48;
const DEFAULT_LINE_WEIGHT_N_PER_M = 1200;
/** Typical container-vessel mooring hawser MBL (N) for tension % color-coding. */
const REFERENCE_MBL_N = 1_200_000;

const ANCHORS: readonly MooringAnchorDef[] = [
  {
    id: "AV1",
    label: "AV-1 · Garde avant",
    shipLocal: [1.84, 0.078, -0.14],
    bollardX: 2.5,
  },
  {
    id: "AV2",
    label: "AV-2 · Traversier AV",
    shipLocal: [1.68, 0.074, -0.25],
    bollardX: 1.1,
  },
  {
    id: "AR1",
    label: "AR-1 · Traversier AR",
    shipLocal: [-1.68, 0.074, -0.25],
    bollardX: -1.1,
  },
  {
    id: "AR2",
    label: "AR-2 · Garde arrière",
    shipLocal: [-1.86, 0.078, -0.16],
    bollardX: -2.5,
  },
];

const COLOR_SUSPENDED_LOW = new THREE.Color(0x34d399);
const COLOR_SUSPENDED_MID = new THREE.Color(0xf59e0b);
const COLOR_HIGH_TENSION = new THREE.Color(0xf43f5e);
const COLOR_SEABED = new THREE.Color(0x38bdf8);

function resolveLineColor(status: MooringLineStatus, tensionPct: number, out: THREE.Color): void {
  if (status === "TAUT") {
    out.copy(COLOR_HIGH_TENSION);
    return;
  }
  if (status === "SEABED") {
    out.copy(COLOR_SEABED);
    if (tensionPct > 45) out.lerp(COLOR_SUSPENDED_MID, 0.45);
    return;
  }
  const t = Math.max(0, Math.min(1, tensionPct / 100));
  if (t < 0.4) {
    out.copy(COLOR_SUSPENDED_LOW).lerp(COLOR_SUSPENDED_MID, t / 0.4);
  } else {
    out.copy(COLOR_SUSPENDED_MID).lerp(COLOR_HIGH_TENSION, (t - 0.4) / 0.6);
  }
}

/**
 * Builds and updates 4 real-time animated 3D catenary mooring lines between the
 * moving vessel deck bitts and the fixed quay bollards.
 */
export function createMooringLineRig(): MooringLineRigHandle {
  const group = new THREE.Group();
  group.name = "mooringLines";

  const shipPos = new THREE.Vector3();
  const quayPos = new THREE.Vector3();
  const tempColor = new THREE.Color();

  const slots = ANCHORS.map((def) => {
    const positions = new Float32Array(SAMPLES * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.92,
    });
    const line = new THREE.Line(geometry, material);
    line.name = `mooringLine_${def.id}`;
    line.frustumCulled = false;
    line.renderOrder = 5;
    group.add(line);
    return { def, line, geometry, material, positions };
  });

  return {
    group,
    update(vesselMotionRoot: THREE.Object3D, options: MooringRigUpdateOptions): LiveMooringLineState[] {
      const scale = Math.max(1, options.scaleRatio);
      const q = Math.max(10, options.lineWeightNPerM ?? DEFAULT_LINE_WEIGHT_N_PER_M);
      const slackRatio = Math.max(0.002, options.slackPercent / 100);
      const lx = options.geometryLengthM / REFERENCE_LOA_M;
      const bz = options.geometryBeamM / REFERENCE_BEAM_M;
      const bollardZ = options.quayFaceZ - (options.isV2Quay ? 0.068 : 0.09);
      const bollardY = options.waterY + (options.isV2Quay ? 0.195 : 0.185);
      const scaleCube = scale * scale * scale;

      vesselMotionRoot.updateMatrixWorld(true);
      const states: LiveMooringLineState[] = [];

      for (const slot of slots) {
        const { def, geometry, material, positions } = slot;
        const restShipX = def.shipLocal[0] * lx;
        const restShipY = def.shipLocal[1];
        const restShipZ = def.shipLocal[2] * bz;

        shipPos.set(restShipX, restShipY, restShipZ).applyMatrix4(vesselMotionRoot.matrixWorld);
        quayPos.set(def.bollardX * lx, bollardY, bollardZ);

        // Rest chord fixes deployed hawser length L_real so 6-DOF motion pulls taut or goes slack.
        const restDx = quayPos.x - restShipX;
        const restDy = quayPos.y - (restShipY + options.waterY);
        const restDz = quayPos.z - restShipZ;
        const restChordReal = Math.hypot(restDx, restDy, restDz) * scale;
        const deployedLengthReal = Math.max(1, restChordReal * (1 + slackRatio));

        const dx = quayPos.x - shipPos.x;
        const dy = quayPos.y - shipPos.y;
        const dz = quayPos.z - shipPos.z;
        const horizModel = Math.max(0.01, Math.hypot(dx, dz));
        const spanReal = horizModel * scale;
        const riseReal = dy * scale;
        const dirX = dx / horizModel;
        const dirZ = dz / horizModel;

        let status: MooringLineStatus = "SUSPENDED";
        let tensionN = 0;

        let solved: ReturnType<typeof solveAsymmetricCatenary> | null = null;
        try {
          solved = solveAsymmetricCatenary({
            X: spanReal,
            Y: riseReal,
            L: deployedLengthReal,
            q,
          });
          tensionN = solved.Tmax;
        } catch {
          solved = null;
          status = "TAUT";
          // Taut hawser tension estimate above catenary threshold for color/telemetry cue.
          tensionN = REFERENCE_MBL_N * 0.88;
        }

        if (solved) {
          const u1 = solved.m - solved.h;
          const u2 = solved.m + solved.h;
          const x0 = solved.a * u1;
          const y0 = solved.a * Math.cosh(u1);
          let hitSeabed = false;

          for (let i = 0; i < SAMPLES; i += 1) {
            const u = u1 + ((u2 - u1) * i) / (SAMPLES - 1);
            const sHorizModel = (solved.a * u - x0) / scale;
            const sVertModel = (solved.a * Math.cosh(u) - y0) / scale;
            let wy = shipPos.y + sVertModel;
            if (wy <= options.floorY + 0.002) {
              wy = options.floorY + 0.002;
              hitSeabed = true;
            }
            const idx = i * 3;
            positions[idx] = shipPos.x + dirX * sHorizModel;
            positions[idx + 1] = wy;
            positions[idx + 2] = shipPos.z + dirZ * sHorizModel;
          }
          if (hitSeabed) status = "SEABED";
        } else {
          for (let i = 0; i < SAMPLES; i += 1) {
            const t = i / (SAMPLES - 1);
            const idx = i * 3;
            positions[idx] = shipPos.x + dx * t;
            positions[idx + 1] = shipPos.y + dy * t;
            positions[idx + 2] = shipPos.z + dz * t;
          }
        }

        const posAttr = geometry.getAttribute("position") as THREE.BufferAttribute;
        posAttr.needsUpdate = true;

        const tensionPct = Math.max(0, Math.min(100, (tensionN / REFERENCE_MBL_N) * 100));
        resolveLineColor(status, tensionPct, tempColor);
        material.color.copy(tempColor);

        states.push({
          id: def.id,
          label: def.label,
          spanM: spanReal,
          riseM: riseReal,
          tensionKN: tensionN / 1000,
          modelTensionN: tensionN / scaleCube,
          tensionPct,
          status,
        });
      }

      return states;
    },
    dispose() {
      for (const slot of slots) {
        slot.geometry.dispose();
        slot.material.dispose();
      }
      group.clear();
      group.removeFromParent();
    },
  };
}
