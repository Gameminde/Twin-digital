import type {
  ApercuTerrainDto,
  SourceTerrainDto,
  SpatialRevisionRef,
  SpatialStudyMetadata,
  ClasseNavirePortuaireDto,
  Domain2DBinaryResult,
  Domain2DHeaderDto,
  Domain2DJaugeDto,
  Domain2DSimulateRequestDto,
  FamilleOuvrage2DDto,
  TypeProjetHydrauliqueDto,
} from "@sbg-ops/types";
import { type BreakwaterArmorKind, type PortVisualLayerId } from "./portTwinPhysics.js";

export interface ActiveProjectModules {
  readonly domaine3D: boolean;
  readonly canal2DV: boolean;
  readonly navire6DOF: boolean;
}

export interface SpatialWaveGaugeItem {
  readonly id: number;
  readonly label: string;
  readonly xM: number;
  readonly zM: number;
}

export interface SpatialOuvrageItem {
  readonly id: string;
  readonly label: string;
  readonly famille: FamilleOuvrage2DDto;
  readonly armorKind: BreakwaterArmorKind;
  readonly cxM: number;
  readonly czM: number;
  readonly longueurM: number;
  readonly largeurM: number;
  readonly angleDeg: number;
  readonly coteCreteM: number;
  readonly cotAlpha: number;
  readonly dn50M: number;
  readonly kdHudson: number;
  readonly porosite: number;
  readonly souilleDragageM: number | null;
  /** Sommets `(x, z)` optionnels définissant une polyligne côtière multi-segments curviligne. */
  readonly sommetsXZ?: readonly (readonly [number, number])[];
  /** Rayon de congé circulaire anti-repliement aux coudes de la polyligne (m). */
  readonly rayonCongeM?: number;
}

// The control polygon drives all physical coordinates. Never move only its metadata.
export function editOuvrageGeometry(
  current: SpatialOuvrageItem,
  patch: Partial<SpatialOuvrageItem>,
): SpatialOuvrageItem {
  const next = { ...current, ...patch };
  const points = next.sommetsXZ;
  if (!points || points.length < 2) return next;
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i-1][0], points[i][1] - points[i-1][1]);
  }
  if (length <= 1e-4) return current;
  // Direct vertex edits (including drag) are already in world coordinates.
  if (patch.sommetsXZ) return { ...next, longueurM: length };
  if (patch.cxM == null && patch.czM == null && patch.angleDeg == null && patch.longueurM == null) {
    return next;
  }
  const rad = (next.angleDeg - current.angleDeg) * Math.PI / 180;
  const ratio = patch.longueurM != null ? patch.longueurM / length : 1;
  const c = Math.cos(rad) * ratio;
  const s = Math.sin(rad) * ratio;
  return {
    ...next,
    longueurM: length * ratio,
    sommetsXZ: points.map(([x, z]) => [
      next.cxM + (x - current.cxM) * c - (z - current.czM) * s,
      next.czM + (x - current.cxM) * s + (z - current.czM) * c,
    ] as const),
  };
}

export interface SpatialNavireConfig {
  readonly classe: ClasseNavirePortuaireDto;
  readonly quaiId: string;
  readonly amarrageMouPct: number;
  readonly nbAussieres: number;
}

export interface SiteTerrain extends ApercuTerrainDto {
  readonly source: SourceTerrainDto;
}

export interface SpatialDomainProjectConfig {
  readonly archive?: SpatialStudyMetadata & { revision: SpatialRevisionRef; signature: string };
  readonly terrain?: SiteTerrain;
  readonly coupeXM: number;
  readonly projectName: string;
  readonly typeProjet: TypeProjetHydrauliqueDto;
  readonly modules: ActiveProjectModules;
  readonly largeurDomaineXM: number;
  readonly longueurDomaineZM: number;
  readonly profondeurLargeM: number;
  readonly coteRivageM: number;
  readonly profondeurBassinPortM: number;
  readonly hm0LargeM: number;
  readonly tpS: number;
  readonly dirHouleDeg: number;
  readonly niveauEauZhM: number;
  readonly showIsobaths: boolean;
  readonly visualLayer: PortVisualLayerId | "terrain";
  readonly ouvrages: readonly SpatialOuvrageItem[];
  readonly navire: SpatialNavireConfig;
}

export type SpatialSelectedTarget =
  | { readonly kind: "ocean" }
  | { readonly kind: "ouvrage"; readonly id: string }
  | { readonly kind: "navire" };

export interface DragDepthReadout {
  readonly ouvrageId: string;
  readonly label: string;
  readonly cxM: number;
  readonly czM: number;
  readonly longueurM: number;
  readonly largeurM: number;
  readonly angleDeg: number;
  readonly depthStartM: number;
  readonly depthEndM: number;
  readonly zbCursorM?: number;
  readonly snapBadge?: string | null;
}

export function buildDefaultWaveGauges(
  typeProjet: TypeProjetHydrauliqueDto,
): SpatialWaveGaugeItem[] {
  if (typeProjet === "littoral_plage") {
    return [
      { id: 1, label: "G1 Surf (d≈1,2m)", xM: -62, zM: 18 },
      { id: 2, label: "G2 Zone Abritée", xM: -62, zM: 68 },
    ];
  }
  if (typeProjet === "station_dessalement") {
    return [
      { id: 1, label: "G1 Prise (-16m)", xM: -28, zM: -28 },
      { id: 2, label: "G2 Atterrage", xM: -48, zM: 96 },
    ];
  }
  if (typeProjet === "barrage_hydraulique") {
    return [
      { id: 1, label: "G1 Retenue Amont", xM: 0, zM: -70 },
      { id: 2, label: "G2 Bassin USBR", xM: 0, zM: 32 },
    ];
  }
  return [
    { id: 1, label: "G1 Passe / Musoir", xM: 165, zM: -95 },
    { id: 2, label: "G2 Poste Quai P1", xM: -45, zM: 168 },
  ];
}

export interface ExemplaryCatalogEntry {
  readonly famille: FamilleOuvrage2DDto;
  readonly shortLabel: string;
  readonly badge: string;
  readonly description: string;
  readonly recommendedFor: readonly TypeProjetHydrauliqueDto[];
  readonly defaultLongueurM: number;
  readonly defaultLargeurM: number;
  readonly defaultCoteCreteM: number;
  readonly defaultCotAlpha: number;
  readonly defaultDn50M: number;
  readonly defaultKd: number;
  readonly defaultPorosite: number;
  readonly defaultArmor: BreakwaterArmorKind;
  readonly canBerthShip: boolean;
}

export const EXEMPLARY_STRUCTURES_CATALOG: readonly ExemplaryCatalogEntry[] = [
  {
    famille: "quai_jarlan",
    shortLabel: "Quai Caisson Jarlan Perforé",
    badge: "Kr ≈ 0,30–0,42",
    description: "Paroi avant ajourée + chambre d'interférence dissipant le clapotis portuaire.",
    recommendedFor: ["port_maritime", "littoral_plage"],
    defaultLongueurM: 220,
    defaultLargeurM: 18,
    defaultCoteCreteM: 4.5,
    defaultCotAlpha: 1.5,
    defaultDn50M: 1.4,
    defaultKd: 7.0,
    defaultPorosite: 0.30,
    defaultArmor: "roche_voronoi",
    canBerthShip: true,
  },
  {
    famille: "quai_pieux_talus",
    shortLabel: "Quai sur Pieux & Talus Absorbant",
    badge: "Kr ≈ 0,22–0,30",
    description: "Dalle suspendue sur pieux tubulaires et talus d'enrochements Voronoï sous-quai.",
    recommendedFor: ["port_maritime", "littoral_plage"],
    defaultLongueurM: 200,
    defaultLargeurM: 20,
    defaultCoteCreteM: 4.5,
    defaultCotAlpha: 2.0,
    defaultDn50M: 1.3,
    defaultKd: 4.0,
    defaultPorosite: 0.38,
    defaultArmor: "roche_voronoi",
    canBerthShip: true,
  },
  {
    famille: "quai_plein",
    shortLabel: "Quai Poids / Palplanches Plein",
    badge: "Kr ≈ 0,92",
    description: "Mur vertical réfléchissant classique (génère un fort clapotis stationnaire).",
    recommendedFor: ["port_maritime", "littoral_plage"],
    defaultLongueurM: 200,
    defaultLargeurM: 16,
    defaultCoteCreteM: 4.5,
    defaultCotAlpha: 1.5,
    defaultDn50M: 1.2,
    defaultKd: 4.0,
    defaultPorosite: 0.08,
    defaultArmor: "roche_voronoi",
    canBerthShip: true,
  },
  {
    famille: "digue_talus",
    shortLabel: "Digue à Talus Multicouche",
    badge: "Brise-lames",
    description: "Ouvrage principal en blocs béton (Antifer/Accropode/Tétrapode) ou roche clivée.",
    recommendedFor: ["port_maritime", "littoral_plage", "station_dessalement"],
    defaultLongueurM: 340,
    defaultLargeurM: 14,
    defaultCoteCreteM: 7.5,
    defaultCotAlpha: 2.0,
    defaultDn50M: 2.2,
    defaultKd: 7.0,
    defaultPorosite: 0.40,
    defaultArmor: "antifer",
    canBerthShip: false,
  },
  {
    famille: "digue_caisson",
    shortLabel: "Digue Caisson Vertical Chasse-Mer",
    badge: "Eau profonde",
    description: "Caisson alvéolaire sur soubassement avec parapets chasse-mer incurvés.",
    recommendedFor: ["port_maritime", "station_dessalement"],
    defaultLongueurM: 260,
    defaultLargeurM: 18,
    defaultCoteCreteM: 8.0,
    defaultCotAlpha: 1.5,
    defaultDn50M: 1.8,
    defaultKd: 7.0,
    defaultPorosite: 0.12,
    defaultArmor: "roche_voronoi",
    canBerthShip: true,
  },
  {
    famille: "epi_brise_lames",
    shortLabel: "Épi Littoral / Brise-Lames Côtier",
    badge: "Zone 0,8–4 m",
    description: "Ouvrage d'enrochement naturel posé sur petits fonds (ex. 1,0 m à 1,3 m).",
    recommendedFor: ["littoral_plage", "port_maritime", "station_dessalement"],
    defaultLongueurM: 65,
    defaultLargeurM: 5.5,
    defaultCoteCreteM: 2.4,
    defaultCotAlpha: 2.2,
    defaultDn50M: 1.15,
    defaultKd: 3.8,
    defaultPorosite: 0.40,
    defaultArmor: "roche_voronoi",
    canBerthShip: false,
  },
  {
    famille: "plage_absorbante",
    shortLabel: "Plage / Talus Absorbant Intérieur",
    badge: "Kr ≈ 0,16",
    description: "Rampe poreuse à pente douce dissipant l'énergie résiduelle en fond de darse.",
    recommendedFor: ["littoral_plage", "port_maritime"],
    defaultLongueurM: 140,
    defaultLargeurM: 12,
    defaultCoteCreteM: 3.2,
    defaultCotAlpha: 3.5,
    defaultDn50M: 0.95,
    defaultKd: 3.5,
    defaultPorosite: 0.42,
    defaultArmor: "roche_voronoi",
    canBerthShip: false,
  },
  {
    famille: "prise_dessalement",
    shortLabel: "Tour de Prise d'Eau & Conduites",
    badge: "Sous-marin",
    description: "Prise octogonale Velocity-Cap immergée, conduites PEHD DN1800 et matelas béton.",
    recommendedFor: ["station_dessalement"],
    defaultLongueurM: 48,
    defaultLargeurM: 18,
    defaultCoteCreteM: -6.5,
    defaultCotAlpha: 2.0,
    defaultDn50M: 1.1,
    defaultKd: 4.5,
    defaultPorosite: 0.35,
    defaultArmor: "roche_voronoi",
    canBerthShip: false,
  },
  {
    famille: "barrage_deversoir",
    shortLabel: "Barrage Déversoir Profilé Ogee",
    badge: "Hydraulique",
    description: "Seuil Creager/WES, piles de pertuis profilées, vannes segment et bassin USBR.",
    recommendedFor: ["barrage_hydraulique"],
    defaultLongueurM: 120,
    defaultLargeurM: 22,
    defaultCoteCreteM: 2.0,
    defaultCotAlpha: 1.5,
    defaultDn50M: 1.5,
    defaultKd: 6.0,
    defaultPorosite: 0.10,
    defaultArmor: "roche_voronoi",
    canBerthShip: false,
  },
];

export function getCatalogEntry(famille: FamilleOuvrage2DDto): ExemplaryCatalogEntry {
  const found = EXEMPLARY_STRUCTURES_CATALOG.find((item) => item.famille === famille);
  return found ? found : EXEMPLARY_STRUCTURES_CATALOG[0];
}

/** Interpolation Q1, aux mêmes nœuds que le levé contrôlé par Rust. */
export function coteLevee(site: SiteTerrain, x: number, z: number): number {
  const { nx, nz, largeur_m, longueur_m } = site.reference;
  const u = Math.max(0, Math.min(1, x / largeur_m + 0.5)) * (nx - 1);
  const v = Math.max(0, Math.min(1, z / longueur_m + 0.5)) * (nz - 1);
  const i = Math.min(nx - 2, Math.floor(u));
  const j = Math.min(nz - 2, Math.floor(v));
  const tx = u - i, tz = v - j;
  const idx = j * nx + i;
  const c = site.cotes_zh_m;
  const a = c[idx] * (1 - tx) + c[idx + 1] * tx;
  const b = c[idx + nx] * (1 - tx) + c[idx + nx + 1] * tx;
  return a * (1 - tz) + b * tz;
}

/**
 * Aperçu géométrique. Un levé remplace le profil synthétique ; les souilles
 * s'appliquent ensuite et ne modifient jamais les points du fichier.
 */
export function evaluateBathymetryNatural1_1(
  cfg: Pick<
    SpatialDomainProjectConfig,
    | "typeProjet"
    | "terrain"
    | "largeurDomaineXM"
    | "longueurDomaineZM"
    | "profondeurLargeM"
    | "coteRivageM"
    | "profondeurBassinPortM"
    | "ouvrages"
  >,
  x: number,
  z: number,
): number {
  const halfZ = Math.max(20.0, cfg.longueurDomaineZM * 0.5);
  const uZ = Math.max(0.0, Math.min(1.0, (z + halfZ) / (2.0 * halfZ)));
  const zLarge = -Math.max(1.5, Math.abs(cfg.profondeurLargeM));
  const zCote = cfg.coteRivageM;

  let zb: number;
  if (cfg.terrain) {
    zb = coteLevee(cfg.terrain, x, z);
  } else if (cfg.typeProjet === "littoral_plage") {
    const shorelineU = 0.86;
    if (uZ <= shorelineU) {
      const sSea = (shorelineU - uZ) / shorelineU;
      const dean = Math.pow(sSea, 1.32);
      const ondulation = 0.18 * Math.sin(x * 0.025) * sSea;
      zb = zLarge * dean + ondulation;
    } else {
      const sBeach = (uZ - shorelineU) / (1.0 - shorelineU);
      zb = zCote * Math.pow(sBeach, 0.92);
    }
  } else if (cfg.typeProjet === "station_dessalement") {
    const shorelineU = 0.90;
    if (uZ <= shorelineU) {
      const sSea = (shorelineU - uZ) / shorelineU;
      zb = -1.2 + (zLarge + 1.2) * Math.pow(sSea, 1.15) + 0.25 * Math.cos(x * 0.018 + z * 0.015);
    } else {
      const sLand = (uZ - shorelineU) / (1.0 - shorelineU);
      zb = zCote * sLand;
    }
  } else if (cfg.typeProjet === "barrage_hydraulique") {
    const halfX = Math.max(20.0, cfg.largeurDomaineXM * 0.5);
    const rBank = Math.min(1.5, Math.abs(x) / Math.max(12.0, halfX * 0.82));
    const valleyWall = Math.pow(rBank, 2.4) * (Math.abs(zLarge) + Math.max(4.0, zCote));
    const thalwegSlope = -uZ * 2.2;
    zb = zLarge + thalwegSlope + valleyWall;
  } else {
    const zBassin = -Math.max(4.0, Math.abs(cfg.profondeurBassinPortM));
    if (uZ < 0.36) {
      const t = uZ / 0.36;
      zb = zLarge * (1.0 - t) + (zBassin - 2.0) * t;
    } else if (uZ < 0.82) {
      zb = zBassin + 0.15 * Math.sin(x * 0.02) * Math.cos(z * 0.02);
    } else {
      const s = (uZ - 0.82) / 0.18;
      zb = zBassin * (1.0 - Math.min(1.0, s * 3.2)) + Math.max(3.5, zCote) * Math.min(1.0, s * 1.4);
    }
    // Natural eastern coastal headland / port reclamation backing (`x > +252 m`)
    const halfXPort = Math.max(100.0, cfg.largeurDomaineXM * 0.5);
    const uEast = (x - halfXPort * 0.54) / Math.max(24.0, halfXPort * 0.46);
    if (uEast > 0.0 && uZ > 0.28) {
      const eastBlend = Math.min(1.0, uEast * 2.4) * Math.min(1.0, (uZ - 0.28) / 0.18);
      zb = zb * (1.0 - eastBlend) + Math.max(3.8, zCote) * eastBlend;
    }
  }

  for (const ouv of cfg.ouvrages) {
    if (ouv.souilleDragageM !== null && ouv.souilleDragageM > 0.2) {
      const zDrag = -Math.abs(ouv.souilleDragageM);
      const rad = (ouv.angleDeg * Math.PI) / 180;
      const dx = x - ouv.cxM;
      const dz = z - ouv.czM;
      const s = dx * Math.cos(rad) + dz * Math.sin(rad);
      const r = dx * Math.sin(rad) - dz * Math.cos(rad);
      const halfL = ouv.longueurM * 0.5 + 24.0;
      const halfB = ouv.largeurM * 0.5;
      if (Math.abs(s) <= halfL && r >= -halfB && r <= halfB + 85) {
        const fadeS = Math.min(1, (halfL - Math.abs(s)) / 18);
        const fadeR = Math.min(1, (halfB + 85 - r) / 22);
        zb += fadeS * fadeR * (Math.min(zb, zDrag) - zb);
      }
    }
  }

  return zb;
}

export function sampleStructureEndpointsDepth(
  cfg: SpatialDomainProjectConfig,
  ouv: SpatialOuvrageItem,
): { depthStartM: number; depthEndM: number; depthMeanM: number } {
  if (ouv.sommetsXZ && ouv.sommetsXZ.length >= 2) {
    const first = ouv.sommetsXZ[0];
    const last = ouv.sommetsXZ[ouv.sommetsXZ.length - 1];
    let sumD = 0;
    for (const pt of ouv.sommetsXZ) {
      const zbP = evaluateBathymetryNatural1_1(cfg, pt[0], pt[1]);
      sumD += Math.max(0.0, cfg.niveauEauZhM - zbP);
    }
    const dA = Math.max(0.0, cfg.niveauEauZhM - evaluateBathymetryNatural1_1(cfg, first[0], first[1]));
    const dB = Math.max(0.0, cfg.niveauEauZhM - evaluateBathymetryNatural1_1(cfg, last[0], last[1]));
    return {
      depthStartM: Number(dA.toFixed(2)),
      depthEndM: Number(dB.toFixed(2)),
      depthMeanM: Number((sumD / ouv.sommetsXZ.length).toFixed(2)),
    };
  }
  const rad = (ouv.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const halfL = ouv.longueurM * 0.5;
  const zbA = evaluateBathymetryNatural1_1(cfg, ouv.cxM - halfL * cosA, ouv.czM - halfL * sinA);
  const zbMid = evaluateBathymetryNatural1_1(cfg, ouv.cxM, ouv.czM);
  const zbB = evaluateBathymetryNatural1_1(cfg, ouv.cxM + halfL * cosA, ouv.czM + halfL * sinA);
  const dA = Math.max(0.0, cfg.niveauEauZhM - zbA);
  const dM = Math.max(0.0, cfg.niveauEauZhM - zbMid);
  const dB = Math.max(0.0, cfg.niveauEauZhM - zbB);
  return {
    depthStartM: Number(dA.toFixed(2)),
    depthEndM: Number(dB.toFixed(2)),
    depthMeanM: Number(((dA + dM + dB) / 3).toFixed(2)),
  };
}

export function buildPresetSpatialProject(
  typeProjet: TypeProjetHydrauliqueDto,
): SpatialDomainProjectConfig {
  if (typeProjet === "littoral_plage") {
    return {
      projectName: "Protection Littorale & Plage — Sablette (Petits Fonds 1,0–2,5 m)",
      typeProjet: "littoral_plage",
      modules: {
        domaine3D: true,
        canal2DV: true,
        navire6DOF: false,
      },
      largeurDomaineXM: 340,
      longueurDomaineZM: 280,
      profondeurLargeM: 9.5,
      coteRivageM: 3.2,
      profondeurBassinPortM: 3.5,
      hm0LargeM: 2.1,
      tpS: 8.4,
      dirHouleDeg: 14,
      niveauEauZhM: 0.25,
      coupeXM: 0,
      showIsobaths: true,
      visualLayer: "realistic",
      ouvrages: [
        {
          id: "brise-lames-cotiere-1",
          label: "Brise-Lames Détaché Ouest",
          famille: "epi_brise_lames",
          armorKind: "roche_voronoi",
          cxM: -62,
          czM: 46,
          longueurM: 82,
          largeurM: 5.5,
          angleDeg: 4,
          coteCreteM: 2.4,
          cotAlpha: 2.2,
          dn50M: 1.15,
          kdHudson: 3.8,
          porosite: 0.40,
          souilleDragageM: null,
          sommetsXZ: [
            [-102, 52],
            [-62, 43],
            [-21, 50],
          ],
          rayonCongeM: 14,
        },
        {
          id: "quai-promenade-plage",
          label: "Quai Promenade / Épi (Zone 1,0–1,3 m)",
          famille: "quai_jarlan",
          armorKind: "roche_voronoi",
          cxM: 48,
          czM: 76.0,
          longueurM: 56,
          largeurM: 8.5,
          angleDeg: 0,
          coteCreteM: 2.6,
          cotAlpha: 1.8,
          dn50M: 0.95,
          kdHudson: 5.0,
          porosite: 0.32,
          souilleDragageM: null,
        },
      ],
      navire: {
        classe: "roro_190m",
        quaiId: "quai-promenade-plage",
        amarrageMouPct: 1.5,
        nbAussieres: 8,
      },
    };
  }

  if (typeProjet === "station_dessalement") {
    return {
      projectName: "Station de Dessalement — Prise d'Eau Sous-Marine & Émissaire",
      typeProjet: "station_dessalement",
      modules: {
        domaine3D: true,
        canal2DV: true,
        navire6DOF: false,
      },
      largeurDomaineXM: 480,
      longueurDomaineZM: 440,
      profondeurLargeM: 32,
      coteRivageM: 4.0,
      profondeurBassinPortM: 12.0,
      hm0LargeM: 4.8,
      tpS: 11.6,
      dirHouleDeg: 18,
      niveauEauZhM: 0.40,
      coupeXM: 0,
      showIsobaths: true,
      visualLayer: "realistic",
      ouvrages: [
        {
          id: "prise-eau-principale",
          label: "Tour de Prise Velocity-Cap (-16 m)",
          famille: "prise_dessalement",
          armorKind: "roche_voronoi",
          cxM: -28,
          czM: -18,
          longueurM: 52,
          largeurM: 20,
          angleDeg: 0,
          coteCreteM: -9.5,
          cotAlpha: 2.0,
          dn50M: 1.25,
          kdHudson: 4.5,
          porosite: 0.35,
          souilleDragageM: null,
        },
        {
          id: "epi-protection-conduite",
          label: "Épi Enraciné Protection Conduites",
          famille: "epi_brise_lames",
          armorKind: "antifer",
          cxM: -52,
          czM: 136,
          longueurM: 148,
          largeurM: 7.5,
          angleDeg: 78,
          coteCreteM: 3.8,
          cotAlpha: 2.0,
          dn50M: 1.55,
          kdHudson: 7.0,
          porosite: 0.38,
          souilleDragageM: null,
          sommetsXZ: [
            [-74, 208],
            [-60, 128],
            [-32, 72],
          ],
          rayonCongeM: 18,
        },
      ],
      navire: {
        classe: "vraquier_225m",
        quaiId: "",
        amarrageMouPct: 1.5,
        nbAussieres: 10,
      },
    };
  }

  if (typeProjet === "barrage_hydraulique") {
    return {
      projectName: "Évacuateur de Crues — Barrage Déversoir Ogee & Bassin USBR",
      typeProjet: "barrage_hydraulique",
      modules: {
        domaine3D: true,
        canal2DV: true,
        navire6DOF: false,
      },
      largeurDomaineXM: 260,
      longueurDomaineZM: 300,
      profondeurLargeM: 16,
      coteRivageM: 8.0,
      profondeurBassinPortM: 12.0,
      hm0LargeM: 4.2,
      tpS: 8.0,
      dirHouleDeg: 0,
      niveauEauZhM: 3.5,
      coupeXM: 0,
      showIsobaths: false,
      visualLayer: "realistic",
      ouvrages: [
        {
          id: "deversoir-central-ogee",
          label: "Barrage Déversoir Creager / WES",
          famille: "barrage_deversoir",
          armorKind: "roche_voronoi",
          cxM: 0,
          czM: -12,
          longueurM: 168,
          largeurM: 22,
          angleDeg: 0,
          coteCreteM: 2.2,
          cotAlpha: 1.5,
          dn50M: 1.6,
          kdHudson: 6.5,
          porosite: 0.10,
          souilleDragageM: null,
        },
        {
          id: "tapis-enrochement-aval",
          label: "Seuil Parafouille & Riprap Aval",
          famille: "plage_absorbante",
          armorKind: "roche_voronoi",
          cxM: 0,
          czM: 42,
          longueurM: 164,
          largeurM: 14,
          angleDeg: 0,
          coteCreteM: -5.4,
          cotAlpha: 3.0,
          dn50M: 2.25,
          kdHudson: 4.5,
          porosite: 0.40,
          souilleDragageM: null,
        },
      ],
      navire: {
        classe: "vraquier_225m",
        quaiId: "",
        amarrageMouPct: 1.5,
        nbAussieres: 10,
      },
    };
  }

  return {
    projectName: "Port Maritime Djen Djen — Bassin & Tenue à Quai (1:1)",
    typeProjet: "port_maritime",
    modules: {
      domaine3D: true,
      canal2DV: true,
      navire6DOF: true,
    },
    largeurDomaineXM: 920,
    longueurDomaineZM: 740,
    profondeurLargeM: 30,
    coteRivageM: 4.5,
    profondeurBassinPortM: 16.5,
    hm0LargeM: 5.4,
    tpS: 12.2,
    dirHouleDeg: 15,
    niveauEauZhM: 0.55,
    coupeXM: 0,
    showIsobaths: true,
    visualLayer: "realistic",
    ouvrages: [
      {
        id: "digue-ouest-principale",
        label: "Digue Principale Enracinée Antifer",
        famille: "digue_talus",
        armorKind: "antifer",
        cxM: -95,
        czM: -45,
        longueurM: Math.hypot(66, 353) + Math.hypot(427, 30),
        largeurM: 14,
        angleDeg: 8,
        coteCreteM: 8.5,
        cotAlpha: 2.0,
        dn50M: 2.55,
        kdHudson: 7.0,
        porosite: 0.40,
        souilleDragageM: null,
        sommetsXZ: [
          [-358, 305],
          [-292, -48],
          [135, -78],
        ],
        rayonCongeM: 36,
      },
      {
        id: "quai-nord-p1",
        label: "Quai Nord Poste P1 (Jarlan)",
        famille: "quai_jarlan",
        armorKind: "roche_voronoi",
        cxM: 20,
        czM: 224,
        longueurM: 432,
        largeurM: 22,
        angleDeg: 0,
        coteCreteM: 4.5,
        cotAlpha: 1.5,
        dn50M: 1.4,
        kdHudson: 7.0,
        porosite: 0.28,
        souilleDragageM: 17.5,
      },
      {
        id: "quai-est-p2",
        label: "Quai Est Secondaire (Pieux + Talus)",
        famille: "quai_pieux_talus",
        armorKind: "roche_voronoi",
        cxM: 246,
        czM: 104,
        longueurM: 264,
        largeurM: 20,
        angleDeg: -90,
        coteCreteM: 4.5,
        cotAlpha: 2.0,
        dn50M: 1.35,
        kdHudson: 4.0,
        porosite: 0.38,
        souilleDragageM: 16.5,
      },
    ],
    navire: {
      classe: "methanier_295m",
      quaiId: "quai-nord-p1",
      amarrageMouPct: 1.5,
      nbAussieres: 14,
    },
  };
}

export interface Domain2DRequestOptions {
  readonly fastInteractive?: boolean;
  readonly celerisSessionId?: string;
  readonly celerisStepOnly?: boolean;
  readonly celerisSubsteps?: number;
  readonly resolutionOverride?: number;
  readonly jauges?: readonly Domain2DJaugeDto[];
}

export function toDomain2DSimulateRequest(
  cfg: SpatialDomainProjectConfig,
  optionsOrFast: boolean | Domain2DRequestOptions = false,
): Domain2DSimulateRequestDto {
  const opts: Domain2DRequestOptions =
    typeof optionsOrFast === "boolean" ? { fastInteractive: optionsOrFast } : optionsOrFast;
  const isFast = Boolean(opts.fastInteractive);
  const defaultRes = isFast ? 88 : 112;
  const gridRes = typeof opts.resolutionOverride === "number" ? opts.resolutionOverride : defaultRes;
  const steps = isFast ? 90 : 140;

  return {
    type_projet: cfg.typeProjet,
    terrain: cfg.terrain?.source,
    largeur_domaine_x_m: cfg.largeurDomaineXM,
    longueur_domaine_z_m: cfg.longueurDomaineZM,
    profondeur_large_m: cfg.profondeurLargeM,
    cote_rivage_m: cfg.coteRivageM,
    profondeur_bassin_port_m: cfg.profondeurBassinPortM,
    hm0_large_m: cfg.hm0LargeM,
    tp_s: cfg.tpS,
    dir_houle_deg: cfg.dirHouleDeg,
    niveau_eau_zh_m: cfg.niveauEauZhM,
    resolution_grille: gridRes,
    nb_pas_temps: steps,
    celeris_session_id: opts.celerisSessionId,
    celeris_step_only: opts.celerisStepOnly,
    celeris_substeps: opts.celerisSubsteps,
    jauges: opts.jauges ? [...opts.jauges] : undefined,
    ouvrages: cfg.ouvrages.map((o) => ({
      id: o.id,
      label: o.label,
      famille: o.famille,
      cx_m: o.cxM,
      cz_m: o.czM,
      longueur_m: o.longueurM,
      largeur_m: o.largeurM,
      angle_deg: o.angleDeg,
      cote_crete_m: o.coteCreteM,
      cot_alpha: o.cotAlpha,
      dn50_m: o.dn50M,
      kd_hudson: o.kdHudson,
      porosite: o.porosite,
      souille_dragage_m: o.souilleDragageM,
      sommets_xz: o.sommetsXZ ? o.sommetsXZ.map((pt) => [pt[0], pt[1]] as [number, number]) : undefined,
      rayon_conge_m: o.rayonCongeM,
    })),
    navire:
      cfg.modules.navire6DOF && cfg.navire.quaiId.trim().length > 0
        ? {
            classe: cfg.navire.classe,
            quai_id: cfg.navire.quaiId,
            amarrage_mou_pct: cfg.navire.amarrageMouPct,
            nb_aussieres: cfg.navire.nbAussieres,
          }
        : null,
  };
}

/** Visual field only. No structural or vessel assessment before an engine response. */
export function buildFastPreviewDomain2D(cfg: SpatialDomainProjectConfig): Domain2DBinaryResult {
  const nx = 72;
  const nz = 72;
  const nCells = nx * nz;
  const xMin = -cfg.largeurDomaineXM * 0.5;
  const xMax = cfg.largeurDomaineXM * 0.5;
  const zMin = -cfg.longueurDomaineZM * 0.5;
  const zMax = cfg.longueurDomaineZM * 0.5;
  const dx = (xMax - xMin) / (nx - 1);
  const dz = (zMax - zMin) / (nz - 1);

  const zbFond = new Float32Array(nCells);
  const hsChamp = new Float32Array(nCells);
  const etaInst = new Float32Array(nCells);
  const vitesse = new Float32Array(nCells);
  const deferlement = new Float32Array(nCells);

  const dirRad = (cfg.dirHouleDeg * Math.PI) / 180;
  const dirX = Math.sin(dirRad);
  const dirZ = Math.cos(dirRad);

  for (let iz = 0; iz < nz; iz += 1) {
    const z = zMin + iz * dz;
    for (let ix = 0; ix < nx; ix += 1) {
      const x = xMin + ix * dx;
      const idx = iz * nx + ix;
      const zb = evaluateBathymetryNatural1_1(cfg, x, z);
      zbFond[idx] = zb;
      const depth = Math.max(0.0, cfg.niveauEauZhM - zb);
      if (depth <= 0.05) {
        hsChamp[idx] = 0;
        etaInst[idx] = zb;
        vitesse[idx] = 0;
        deferlement[idx] = 0;
        continue;
      }

      if (cfg.terrain) {
        // Un levé seul ne contient ni houle ni vitesse de courant.
        etaInst[idx] = cfg.niveauEauZhM;
        continue;
      }

      // Shoaling + Miche surf-zone depth limit (`Hb <= 0.78 * d`)
      const shoal = Math.min(1.28, Math.pow(Math.max(1.5, cfg.profondeurLargeM) / Math.max(0.8, depth), 0.18));
      let hsLoc = Math.min(cfg.hm0LargeM * shoal, 0.78 * depth);
      if (cfg.hm0LargeM * shoal > 0.78 * depth) {
        deferlement[idx] = Math.min(1.0, (cfg.hm0LargeM * shoal - 0.78 * depth) / Math.max(0.3, 0.4 * depth));
      }

      // Shadowing & reflection from each structure
      for (const ouv of cfg.ouvrages) {
        if (ouv.famille === "prise_dessalement") continue;
        const rad = (ouv.angleDeg * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);
        const s = (x - ouv.cxM) * cosA + (z - ouv.czM) * sinA;
        const r = (x - ouv.cxM) * sinA - (z - ouv.czM) * cosA;
        const halfL = ouv.longueurM * 0.5;
        // Behind structure (`r < 0` in local shoreward side)
        if (r < -ouv.largeurM * 0.4 && Math.abs(s) < halfL + Math.abs(r) * 0.45) {
          const edgeDist = halfL - Math.abs(s);
          const kd = Math.max(0.18, Math.min(1.0, 0.5 - 0.34 * Math.tanh(edgeDist / 38.0)));
          hsLoc *= kd;
        } else if (r > 0 && r < 65 && Math.abs(s) <= halfL) {
          const krApprox =
            ouv.famille === "quai_plein" || ouv.famille === "digue_caisson"
              ? 0.90
              : ouv.famille === "quai_jarlan"
                ? 0.34
                : 0.28;
          hsLoc *= Math.sqrt(1 + krApprox * krApprox * Math.exp(-r / 36.0));
        }
      }

      hsChamp[idx] = hsLoc;
      const kWave = (4 * Math.PI * Math.PI) / (9.81 * cfg.tpS * cfg.tpS);
      etaInst[idx] = cfg.niveauEauZhM + 0.35 * hsLoc * Math.sin(kWave * (x * dirX + z * dirZ));
      vitesse[idx] = (Math.PI * hsLoc) / Math.max(2.5, cfg.tpS * Math.sinh(Math.min(3.0, Math.max(0.25, kWave * depth))));
    }
  }

  const header: Domain2DHeaderDto = {
    nx,
    nz,
    x_min_m: xMin,
    x_max_m: xMax,
    z_min_m: zMin,
    z_max_m: zMax,
    dx_m: dx,
    dz_m: dz,
    temps_final_s: 0,
    bilans_ouvrages: [],
    bilan_navire: null,
    provenance: {
      niveau: "[NV]",
      source: "Aperçu analytique local, sans bilan du moteur",
      presentable: false,
    },
  };

  return {
    header,
    zb_fond_m: zbFond,
    hs_champ_m: hsChamp,
    eta_inst_m: etaInst,
    vitesse_m_s: vitesse,
    deferlement_masque: deferlement,
  };
}
