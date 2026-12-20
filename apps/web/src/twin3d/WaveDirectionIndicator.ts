import * as THREE from "three";
import { estimateDominantWaveParams, type WaveComponent } from "../ship3d/water/waveKinematics";

export interface WaveDirectionIndicatorOptions {
  /** World X center for the indicator arrow tail/origin ahead of the structure. */
  worldX: number;
  /** World Z center (usually basin centerline). */
  worldZ?: number;
  /** World Y height of calm water level (indicator sits just above SWL). */
  waterLevelY?: number;
  /** Longitudinal scale for the arrow & arc radius (m). */
  scaleLengthM?: number;
  /** Initial wave attack angle beta (degrees, positive rotates toward +Z). */
  waveAngleDeg?: number;
}

/**
 * In-basin water-surface wave-ray arrow and oblique attack-angle `beta` arc overlay
 * placed immediately upstream of the test structure.
 */
export class WaveDirectionIndicator {
  readonly group: THREE.Group;
  readonly rayPivot: THREE.Group;

  private readonly arcLine: THREE.Line;
  private readonly arcSector: THREE.Mesh;
  private readonly arrowMat: THREE.MeshBasicMaterial;
  private readonly axisMat: THREE.LineBasicMaterial;
  private readonly arcMat: THREE.LineBasicMaterial;
  private readonly sectorMat: THREE.MeshBasicMaterial;
  private readonly radiusM: number;
  private angleDeg = 0;

  constructor(options: WaveDirectionIndicatorOptions) {
    const worldX = options.worldX;
    const worldZ = options.worldZ ?? 0;
    const waterLevelY = options.waterLevelY ?? 0;
    const scaleLengthM = Math.max(0.8, options.scaleLengthM ?? 2.2);
    this.radiusM = scaleLengthM * 0.62;

    this.group = new THREE.Group();
    this.group.name = "WAVE_DIRECTION_INDICATOR";
    this.group.position.set(worldX, waterLevelY + 0.022, worldZ);

    this.axisMat = new THREE.LineBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.72,
    });
    this.arcMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    });
    this.sectorMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.arrowMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.92,
    });

    // Reference axis ray (beta = 0 deg, straight along +X)
    const axisGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-scaleLengthM * 0.2, 0, 0),
      new THREE.Vector3(scaleLengthM * 0.9, 0, 0),
    ]);
    const axisLine = new THREE.Line(axisGeom, this.axisMat);
    axisLine.name = "WAVE_DIR_AXIS_RAY";
    this.group.add(axisLine);

    // Oblique incident wave-ray arrow rotating around +Y by -betaRad
    this.rayPivot = new THREE.Group();
    this.rayPivot.name = "WAVE_DIR_INCIDENT_RAY";
    const shaftLen = scaleLengthM * 0.85;
    const shaftGeom = new THREE.CylinderGeometry(0.024, 0.024, shaftLen, 10);
    shaftGeom.rotateZ(-Math.PI / 2);
    const shaft = new THREE.Mesh(shaftGeom, this.arrowMat);
    shaft.position.set(shaftLen * 0.5, 0, 0);
    this.rayPivot.add(shaft);

    const headGeom = new THREE.ConeGeometry(0.085, 0.24, 14);
    headGeom.rotateZ(-Math.PI / 2);
    const head = new THREE.Mesh(headGeom, this.arrowMat);
    head.position.set(shaftLen + 0.11, 0, 0);
    this.rayPivot.add(head);
    this.group.add(this.rayPivot);

    // Attack-angle arc and translucent protractor sector
    this.arcLine = new THREE.Line(new THREE.BufferGeometry(), this.arcMat);
    this.arcLine.name = "WAVE_DIR_ATTACK_ARC";
    this.group.add(this.arcLine);

    this.arcSector = new THREE.Mesh(new THREE.BufferGeometry(), this.sectorMat);
    this.arcSector.name = "WAVE_DIR_ATTACK_SECTOR";
    this.group.add(this.arcSector);

    this.setWaveAngleDeg(options.waveAngleDeg ?? 0);
  }

  setPosition(worldX: number, worldZ = 0, waterLevelY = 0): void {
    this.group.position.set(worldX, waterLevelY + 0.022, worldZ);
  }

  /** Updates indicator azimuth (`beta > 0` points toward `+X, +Z`). */
  setWaveAngleDeg(betaDeg: number): void {
    const clean = Number.isFinite(betaDeg) ? Math.max(-89.9, Math.min(89.9, betaDeg)) : 0;
    this.angleDeg = clean;
    const betaRad = (clean * Math.PI) / 180;
    // Right-hand rotation around +Y: +angle turns +X toward -Z, so -betaRad aligns with (+cos beta, 0, +sin beta).
    this.rayPivot.rotation.y = -betaRad;

    const absAngle = Math.abs(betaRad);
    const showArc = absAngle >= 0.008;
    this.arcLine.visible = showArc;
    this.arcSector.visible = showArc;
    if (!showArc) return;

    const segs = 28;
    const pts: THREE.Vector3[] = [];
    const sectorPos: number[] = [];
    const sectorIdx: number[] = [];

    for (let i = 0; i <= segs; i += 1) {
      const a = (i / segs) * betaRad;
      pts.push(new THREE.Vector3(Math.cos(a) * this.radiusM, 0.003, Math.sin(a) * this.radiusM));
    }
    this.arcLine.geometry.dispose();
    this.arcLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);

    sectorPos.push(0, 0.001, 0);
    for (let i = 0; i <= segs; i += 1) {
      const a = (i / segs) * betaRad;
      sectorPos.push(Math.cos(a) * this.radiusM, 0.001, Math.sin(a) * this.radiusM);
    }
    for (let i = 1; i <= segs; i += 1) {
      sectorIdx.push(0, i, i + 1);
    }
    this.arcSector.geometry.dispose();
    const sectorGeom = new THREE.BufferGeometry();
    sectorGeom.setAttribute("position", new THREE.Float32BufferAttribute(sectorPos, 3));
    sectorGeom.setIndex(sectorIdx);
    sectorGeom.computeVertexNormals();
    this.arcSector.geometry = sectorGeom;
  }

  syncFromComponents(components: readonly WaveComponent[]): number {
    const dom = estimateDominantWaveParams(components);
    if (dom) {
      this.setWaveAngleDeg(dom.waveAngleDeg);
    }
    return this.angleDeg;
  }

  getWaveAngleDeg(): number {
    return this.angleDeg;
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
      }
    });
    this.arrowMat.dispose();
    this.axisMat.dispose();
    this.arcMat.dispose();
    this.sectorMat.dispose();
    this.group.removeFromParent();
  }
}
