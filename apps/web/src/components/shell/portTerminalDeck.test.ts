import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createPortTerminalDeck, PORT_QUAY_CROWN_HEIGHT_M } from "./portTerminalDeck";

describe("createPortTerminalDeck", () => {
  it("builds a continuous solid quay & terminal deck strictly on the landward -Z side flush at +0.180 m", () => {
    const quayFaceZ = -0.367;
    const waterY = 0;
    const floorY = -1.68;
    const handle = createPortTerminalDeck({
      basinLengthM: 26.4,
      basinWidthM: 10.0,
      quayFaceZ,
      waterY,
      floorY,
    });

    expect(handle.group.name).toBe("PORT_TERMINAL_DECK");
    handle.group.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(handle.group);
    // Nothing on PORT_TERMINAL_DECK protrudes seaward past quayFaceZ
    expect(box.max.z).toBeLessThanOrEqual(quayFaceZ + 1e-4);
    // Extends solidly past -basinWidthM/2 (-5.0 m)
    expect(box.min.z).toBeLessThan(-10.0);
    // Spans full basin X length [-13.2, +13.2]
    expect(box.min.x).toBeLessThanOrEqual(-13.2);
    expect(box.max.x).toBeGreaterThanOrEqual(13.2);
    // Seawalls reach down below basin floorY
    expect(box.min.y).toBeLessThanOrEqual(floorY);

    // Apron deck top is flush with poste_a_quai_v2 crown (+0.180 m)
    const apronLeft = handle.group.getObjectByName("PORT_TERMINAL_APRON_LEFT")!;
    const apronBox = new THREE.Box3().setFromObject(apronLeft);
    expect(apronBox.max.y).toBeCloseTo(waterY + PORT_QUAY_CROWN_HEIGHT_M, 4);

    // Zero forbidden breakwater/flume node names (T2-F18-03 isolation guard)
    const forbidden: string[] = [];
    handle.group.traverse((obj) => {
      if (/(breakwater|dike|caisson|armor_cube|houle_digue|flume|batteur)/i.test(obj.name || "")) {
        forbidden.push(obj.name);
      }
    });
    expect(forbidden).toEqual([]);

    handle.dispose();
  });

  it("updates berth opening for legacy quay fallback and adjusts floor/water elevations cleanly", () => {
    const handle = createPortTerminalDeck({
      basinLengthM: 24,
      basinWidthM: 9,
      quayFaceZ: -0.36,
      waterY: 0,
      floorY: -1.5,
    });

    handle.setBerthOpening(-2.1, 2.1, 0.2);
    handle.updateElevation(0.04, -2.5);
    handle.group.updateMatrixWorld(true);

    const apronRight = handle.group.getObjectByName("PORT_TERMINAL_APRON_RIGHT")!;
    const apronBox = new THREE.Box3().setFromObject(apronRight);
    expect(apronBox.min.x).toBeCloseTo(2.1, 3);
    expect(apronBox.max.y).toBeCloseTo(0.04 + PORT_QUAY_CROWN_HEIGHT_M, 4);

    const wall = handle.group.getObjectByName("PORT_TERMINAL_TERRE_PLEIN_BASE")!;
    const wallBox = new THREE.Box3().setFromObject(wall);
    expect(wallBox.min.y).toBeLessThanOrEqual(-2.5);

    handle.dispose();
  });
});
