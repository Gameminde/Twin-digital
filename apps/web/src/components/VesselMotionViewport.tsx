import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Activity, Box, Camera, Eye, Focus, Globe, Layers, Radio, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import type { ExperimentalSetup, TelemetryQuality, VesselPointM } from "@sbg-ops/types";
import { createStandaloneTestVessel } from "../ship3d/vessel/createStandaloneTestVessel";
import type { TestVesselHandle } from "../ship3d/vessel/vesselTypes";
import type { MooringHandle } from "../ship3d/vessel/mooringArrangement";
import { createLighting } from "../ship3d/scene/LightingManager";
import { createPremiumEnvironment } from "../ship3d/scene/PremiumEnvironment";
import { createPremiumBasin, type PremiumBasinHandle } from "../ship3d/scene/PremiumBasin";
import { DEFAULT_RENDER_PROFILE } from "../ship3d/scene/renderProfile";
import { createPremiumBasinWater, type PremiumBasinWaterHandle } from "../ship3d/water/PremiumBasinWater";
import { DEFAULT_CG, DEFAULT_SBG, HULL_PARAMS, VESSEL } from "../ship3d/vessel/vesselConfig";
import { resolveSceneWaterline } from "../ship3d/engineering/waterlineMath";
import { channelLabel, type ChannelKey } from "../lib/channelDisplay";

/** Pose components, each null when no source has supplied that channel. */
export interface ViewportPose {
  rollDeg: number | null;
  pitchDeg: number | null;
  yawDeg: number | null;
  heaveM: number | null;
  surgeM: number | null;
  swayM: number | null;
}

interface VesselMotionViewportProps {
  /**
   * A pose whose components can be absent. This used to be six required numbers, and the
   * shell supplied `?? 0` for each — so a dead roll sensor rendered as a vessel sitting
   * perfectly level, which is the one reading an operator must never be shown.
   */
  pose: ViewportPose;
  /** Which pose channels are missing or stale, for the banner and the scene treatment. */
  integrity: { complete: boolean; missing: ChannelKey[]; stale: ChannelKey[] };
  quality: TelemetryQuality;
  experimentalSetup?: ExperimentalSetup;
  onRenderFailure?: () => void;
}


type NavalViewName = "perspective" | "profil" | "top";
type ActiveView = NavalViewName | "custom";
type ViewPreset = { position: [number, number, number]; target: [number, number, number] };

/**
 * Demi-largeur INTÉRIEURE du bassin (m) — `PREMIUM_TEST_BASIN` mesure 10,00 m
 * entre ses parois, donc 5,00 m du centre à la paroi.
 *
 * POURQUOI CE CADRAGE SORT DU BASSIN
 * ----------------------------------
 * La caméra était placée DANS le bassin, à 2,80 m du centre. Depuis l'intérieur,
 * à hauteur d'eau, on ne voit que du béton. On la place donc au-delà de la
 * paroi, en plongée : c'est le point de vue d'un opérateur debout au bord, et
 * personne ne mesure un essai depuis l'intérieur de la cuve.
 */
const DEMI_LARGEUR_BASSIN_M = 5.0;

/**
 * Le navire est centré sur l'axe du bassin, et le quai est sur la rive.
 *
 * POURQUOI CE BLOC EXISTE
 * -----------------------
 * Le navire avait son centre de boîte englobante à Z = −0,33 alors que le bassin
 * est centré sur Z = 0, et le quai s'étendait vers l'intérieur de la cuve. La
 * cause n'était pas un décalage de géométrie mais une absence de décision : rien
 * dans la scène ne disait « le navire est à poste, centré, le long du quai ».
 *
 * Les deux constantes ci-dessous rendent cette décision explicite et vérifiable
 * au lieu de la laisser émerger de la somme de trois repères.
 */
const NAVIRE = {
  /**
   * Décalage en Z appliqué au nœud du navire pour que sa boîte englobante soit
   * centrée sur l'axe du bassin (m).
   *
   * Mesuré sur la scène chargée : centreZ = −0,333. Le bassin est centré sur
   * Z = 0. On compense exactement par +0,333.
   */
  centrageZ: 0.333,
} as const;

/**
 * Côté du quai : +1 = rive en +Z, −1 = rive en −Z.
 *
 * Le navire pointe en +X (`hullMath.xnOf` : proue = +1 ; `BOW_LIGHT` est à
 * x = 1,94) et +Z est son tribord (`SbgOrientationAdapter`). La caméra regarde
 * depuis +Z : poser le quai à bâbord (−Z) le met DERRIÈRE le navire, en fond de
 * cadre. C'est la composition classique d'un poste d'amarrage — la coque se
 * détache devant le quai au lieu d'être écrasée par lui.
 */
const QUAY_SIDE: 1 | -1 = -1;

/**
 * Jeu d'accostage entre la coque et le masque du quai (m) — 3,5 cm réels au
 * 1:100, dans la fourchette 0,3–0,5 m du poste de travail. Non nul pour éviter
 * le z-fighting entre deux solides qui se toucheraient exactement.
 */
const JEU_ACCOSTAGE_M = 0.035;

/**
 * Cotes mesurées sur la scène CHARGÉE, pas déduites de la longueur hors-tout.
 *
 * Lu sur la scène réellement chargée (`SBG_CONTAINER_SHIP`, boîte englobante
 * mesurée dans le navigateur) :
 *
 *     Y de -0,35 à +0,55   (0,90 m — le creux est 0,21 m ; la hauteur vient des
 *                            conteneurs et de la passerelle, c'est normal)
 *     Z de -1,11 à +0,45   (1,56 m) — coque 0,65 m + conteneurs débordants
 *     centre (-0,15 ; +0,10 ; -0,33)
 *
 * Ces cotes décrivent le modèle 1:100 actuel : changer la coque ou le nombre de
 * rangées de conteneurs les invalide, d'où leur nom plutôt que des expressions
 * noyées.
 */
const MODELE_CAISSE = {
  /** Centre de la boîte englobante en X, repère scène (m) — inchangé par le centrage. */
  centreX: -0.155,
  /** Centre de la boîte englobante en Y (m). */
  centreY: 0.1,
  /** Demi-compréhension en Z de la boîte, conteneurs débordants compris (m). */
  demiLargeurZ: 0.78,
  /** Hauteur totale du navire chargé, conteneurs compris (m). */
  hauteur: 0.9,
} as const;

/**
 * Cote du masque du quai : la coque s'arrête à `demiLargeurZ` du centre, le
 * quai commence juste derrière, côté rive.
 */
const QUAY_FACE_Z = QUAY_SIDE * (MODELE_CAISSE.demiLargeurZ + JEU_ACCOSTAGE_M);

function createViewPresets(lengthM: number, beamM: number, aspect = 16 / 9): Record<NavalViewName, ViewPreset> {
  const length = Math.max(0.5, lengthM);
  const beam = Math.max(0.1, beamM);
  // Le navire est recentré : sa cible est le centre du bassin, en X et en Z.
  const { centreX, centreY } = MODELE_CAISSE;
  const centreZ = 0;

  // Distance : le navire occupe ~92 % du champ horizontal.
  //
  // La section réelle mesure 1250 × 474 px, soit un aspect ≈ 2,64. À 78 % le
  // navire restait un objet au milieu d'une étendue d'eau : la composition ne
  // mettait pas le sujet en valeur. À 92 %, la proue et la poupe restent dans
  // le cadre avec une marge lisible, et le quai occupe le fond plutôt que la
  // moitié de l'image.
  const fovVerticalRad = (31 * Math.PI) / 180;
  const fovHorizontalRad = 2 * Math.atan(Math.tan(fovVerticalRad / 2) * (aspect > 0 ? aspect : 16 / 9));
  const distanceVoulue = length / 0.92 / 2 / Math.tan(fovHorizontalRad / 2);
  const distance = Math.max(distanceVoulue, DEMI_LARGEUR_BASSIN_M + 0.5);

  // Élévation : trois-quarts à ~24° de plongée, et légèrement décalé pour
  // montrer l'épaisseur du quai derrière la coque.
  const elevated = centreY + distance * 0.44;

  return {
    // Trois-quarts depuis l'avant-tribord : pont, ligne d'eau et proue d'un
    // seul regard, le quai à bâbord servant de fond.
    perspective: {
      position: [centreX + length * 0.30, elevated, centreZ + distance * 0.94],
      target: [centreX, centreY - 0.04, centreZ],
    },
    // Profil franc depuis le travers : la flottaison et l'assiette se lisent
    // sans perspective. Plongée plus faible — c'est ce qu'on veut d'un profil.
    profil: {
      position: [centreX, Math.max(centreY + distance * 0.34, 1.5), centreZ + distance],
      target: [centreX, centreY - 0.02, centreZ],
    },
    top: {
      position: [centreX + 0.001, centreY + Math.max(length * 1.02, beam * 5.3), centreZ + 0.001],
      target: [centreX, centreY, centreZ],
    },
  };
}

function completePoint(point?: VesselPointM): boolean {
  return point?.xM !== undefined && point.yM !== undefined && point.zM !== undefined;
}

/**
 * The WebGL clear colour comes from the token layer, not from a literal.
 *
 * A hardcoded `0x0a131b` was a dark rectangle punched into the page — in light mode it read
 * as a hole. `--scene-bg` is defined in both theme blocks a step off the page plane, so the
 * stage reads as part of the same surface.
 */
function readSceneBackground(element: Element | null): string {
  if (!element) return SCENE_BG_FALLBACK;
  const value = getComputedStyle(element).getPropertyValue("--scene-bg").trim();
  return value || SCENE_BG_FALLBACK;
}

// Aligné sur `--scene-bg` de :root. Un repli qui ne vaut pas la valeur normale
// est un second réglage qui dérive en silence : celui-ci valait `#0a131b`, un
// bleu presque noir qui donnait 1,29:1 de contraste avec la coque — le navire
// s'y noyait, alors que le fond réel était beige. Deux décors contradictoires
// pour une seule scène, selon qu'un jeton CSS avait été lu ou non.
const SCENE_BG_FALLBACK = "#1f2d36";

export function VesselMotionViewport({ pose, integrity, quality, experimentalSetup, onRenderFailure }: VesselMotionViewportProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const vesselRef = useRef<TestVesselHandle | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const waterRef = useRef<PremiumBasinWaterHandle | null>(null);
  const basinRef = useRef<PremiumBasinHandle | null>(null);
  /**
   * Le plan d'amarrage chargé, s'il a pu l'être.
   *
   * `null` est un état normal, pas une panne : le GLB est produit par
   * `cad/mooring_arrangement.py` et peut manquer dans un clone sans CAD. La scène
   * affiche alors le navire sans son matériel de pont, et le message en console
   * nomme la commande qui le produit.
   */
  const mooringRef = useRef<MooringHandle | null>(null);
  /**
   * Le poste à quai. Séparé du matériel d'amarrage parce qu'il n'a ni la même
   * durée de vie ni le même parent : l'amarrage suit le navire, le quai reste
   * fixe dans la scène. Les mélanger dans une seule référence rendrait leur
   * libération impossible à ordonner proprement au démontage.
   */
  const quayRef = useRef<THREE.Group | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const followAnchorRef = useRef(new THREE.Vector3());
  const stableViewRef = useRef(true);
  const viewRef = useRef<ActiveView>("perspective");
  /**
   * Last finite value per component.
   *
   * An absent channel freezes the corresponding degree of freedom rather than driving it to
   * zero: zero is a measurement ("level"), holding is the absence of one. The banner states
   * which components are frozen, so the still geometry is never read as data.
   */
  const heldPoseRef = useRef({ rollDeg: 0, pitchDeg: 0, yawDeg: 0, heaveM: 0, surgeM: 0, swayM: 0 });

  const [view, setView] = useState<ActiveView>("perspective");
  const [showWater, setShowWater] = useState(true);
  const [showReferences, setShowReferences] = useState(false);
  const [showWaterline, setShowWaterline] = useState(true);
  const [stableView, setStableView] = useState(true);
  const [visualZeroCapturedAt, setVisualZeroCapturedAt] = useState<number | undefined>(undefined);
  /**
   * Null until a frame interval has actually been timed.
   *
   * This was `useState(60)`, so the ribbon reported a confident "60 fps" with no agent
   * connected and not one frame rendered — the same plausible-default fabrication as the
   * old hardcoded "40.0 Hz" sample rate, in the one readout whose job is to say whether
   * the view you are watching is keeping up.
   */
  const [fps, setFps] = useState<number | null>(null);

  // Zeroing the visual reference is only meaningful against a complete, near-neutral pose.
  const poseNearNeutral = integrity.missing.length === 0
    && near(pose.rollDeg, 0.35) && near(pose.pitchDeg, 0.35) && near(pose.yawDeg, 1.0)
    && near(pose.heaveM, 0.015) && near(pose.surgeM, 0.015) && near(pose.swayM, 0.015);

  const geometryLengthM = experimentalSetup?.modelLengthM && experimentalSetup.modelLengthM > 0 ? experimentalSetup.modelLengthM : HULL_PARAMS.loa;
  const geometryBeamM = experimentalSetup?.modelBeamM && experimentalSetup.modelBeamM > 0 ? experimentalSetup.modelBeamM : HULL_PARAMS.beam;

  /**
   * Cote du livet (pont) au-dessus de la flottaison, en mètres.
   *
   * `HULL_PARAMS.depth` est le creux mesuré depuis la quille, `draft` le tirant :
   * le livet est donc à `depth − draft` au-dessus de la flottaison, soit
   * 0,210 − 0,145 = 0,065 m pour la maquette. C'est la même relation que
   * `DECK_Z_MM` côté CAD (`mooring_arrangement.py`) et `deckY` côté coque
   * (`cadHull.ts`) — les trois doivent donner le même nombre, et il est dérivé
   * ici plutôt que recopié pour qu'un changement de tirant se propage.
   */
  const deckAboveWaterlineM = HULL_PARAMS.depth - HULL_PARAMS.draft;

  /**
   * Whether surge/sway may drive the vessel across the basin.
   *
   * Per SBG's SHIP_MOTION contract, SURGE, SWAY, VEL_X/Y and ACCEL_X/Y/Z are only valid
   * when the configured output monitoring point is the bare IMU. When a different point is
   * selected — or simply has not been confirmed — those channels must be treated as
   * invalid. The agent already tags every such sample with
   * BARE_IMU_ONLY_CHANNELS:UNCONFIRMED rather than deleting it (raw evidence is never
   * destroyed), so the tag is available; it was just being ignored here.
   *
   * Translating an unconfirmed surge moves the hull metres across the tank for a quantity
   * the instrument is explicitly not measuring. Heave and attitude are unaffected: HEAVE
   * and VEL_Z ARE relocated to the configured monitoring point and remain valid.
   */
  const bareImuConfirmed = experimentalSetup?.shipMotionMonitoringMode === "bare-imu";

  useEffect(() => {
    const held = heldPoseRef.current;
    // Only finite arrivals advance the held pose; nulls leave the previous value in place.
    if (pose.rollDeg !== null && Number.isFinite(pose.rollDeg)) held.rollDeg = pose.rollDeg;
    if (pose.pitchDeg !== null && Number.isFinite(pose.pitchDeg)) held.pitchDeg = pose.pitchDeg;
    if (pose.yawDeg !== null && Number.isFinite(pose.yawDeg)) held.yawDeg = pose.yawDeg;
    if (pose.heaveM !== null && Number.isFinite(pose.heaveM)) held.heaveM = pose.heaveM;
    if (pose.surgeM !== null && Number.isFinite(pose.surgeM)) held.surgeM = pose.surgeM;
    if (pose.swayM !== null && Number.isFinite(pose.swayM)) held.swayM = pose.swayM;

    vesselRef.current?.setSbgMotion({
      roll: THREE.MathUtils.degToRad(held.rollDeg),
      pitch: THREE.MathUtils.degToRad(held.pitchDeg),
      yaw: THREE.MathUtils.degToRad(held.yawDeg),
      // Held at zero unless the bare IMU point is confirmed: an unconfirmed surge is not
      // a measurement, and animating the hull with one is a fiction presented as motion.
      surge: bareImuConfirmed ? held.surgeM : 0,
      sway: bareImuConfirmed ? held.swayM : 0,
      heave: held.heaveM
    });
  }, [pose, bareImuConfirmed]);


  useEffect(() => {
    stableViewRef.current = stableView;
    const vessel = vesselRef.current;
    if (vessel) {
      vessel.setVisualSmoothing(stableView ? 0.10 : 0);
      followAnchorRef.current.copy(vessel.motionRoot.position);
    }
  }, [stableView]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const presets = createViewPresets(geometryLengthM, geometryBeamM);
    const scene = new THREE.Scene();
    // Read the scene colour off the token layer rather than baking it in, so the 3D view is
    // part of the selected theme instead of a second visual language seamed onto the page.
    const sceneColor = new THREE.Color(readSceneBackground(mount));
    scene.background = sceneColor;
    scene.fog = new THREE.Fog(sceneColor.getHex(), Math.max(12, geometryLengthM * 3.5), Math.max(42, geometryLengthM * 12.5));
    sceneRef.current = scene;
    // Sonde de diagnostic temporaire : expose la scène pour l'inspection depuis
    // le navigateur. À RETIRER une fois le placement du navire corrigé.
    (window as unknown as { __sbgScene?: unknown }).__sbgScene = { scene, THREE, camera: null };

    const camera = new THREE.PerspectiveCamera(31, 1, 0.03, Math.max(100, geometryLengthM * 30));
    camera.position.set(...presets.perspective.position);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: DEFAULT_RENDER_PROFILE.antialias,
      alpha: false,
      powerPreference: "high-performance"
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, DEFAULT_RENDER_PROFILE.pixelRatioCap));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    // ACES était un choix de pellicule : il écrase les basses lumières, et la
    // coque vit précisément là (albédo ~0,02). Neutral conserve les teintes et
    // comprime moins les ombres, ce qui est le comportement voulu pour un
    // instrument : on veut lire la peinture, pas la filmer.
    //
    // L'exposition passe de 1,18 à 1,00. À 1,18, les hautes lumières (panneaux
    // d'environnement à ×1,9, superstructure claire) poussaient vers le blanc
    // pendant que le fond, lui, n'est pas soumis au tone mapping du tout — les
    // deux n'avaient alors aucun point blanc commun. À 1,00, le fond et la
    // coque se lisent dans la même échelle.
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = DEFAULT_RENDER_PROFILE.shadowMap;
    if (DEFAULT_RENDER_PROFILE.shadowMap) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = "vessel-canvas";
    mount.appendChild(renderer.domElement);

    const renderQuality = DEFAULT_RENDER_PROFILE.waterQuality;
    const environment = createPremiumEnvironment(renderer, renderQuality);
    scene.environment = environment.environment;

    const lighting = createLighting(scene, geometryLengthM);

    const basin = createPremiumBasin(
      geometryLengthM,
      geometryBeamM,
      experimentalSetup?.waterDepthM
    );
    basinRef.current = basin;
    scene.add(basin.group);

    const water = createPremiumBasinWater({
      lengthM: Math.max(1, basin.innerLengthM - 0.18),
      widthM: Math.max(1, basin.innerWidthM - 0.18),
      modelLengthM: geometryLengthM,
      floorY: basin.floorY,
      envMap: environment.cubeTexture,
      quality: renderQuality,
      planarReflection: DEFAULT_RENDER_PROFILE.planarReflection
    });
    water.setKeyDirection(lighting.keyDirection);
    waterRef.current = water;
    scene.add(water.mesh);

    const vessel = createStandaloneTestVessel({
      // DISPLAY-ONLY smoothing, not a filter on the data. A bench unit reports a few
      // hundredths of a degree of noise while the rig is being touched, and at smoothing
      // 0 every one of those samples reached the mesh: the hull visibly buzzed and the
      // operator could not tell a real roll from a hand on the sensor. Smoothing here
      // changes only the rendered pose — the channel readouts, traces and every recorded
      // sample are untouched, because that is the measurement.
      visualSmoothing: 0.35,
      hull: { loa: geometryLengthM, beam: geometryBeamM }
    });
    vesselRef.current = vessel;
    setVisualZeroCapturedAt(undefined);
    vessel.root.name = "SBG_CONTAINER_SHIP";
    // Le navire est mis à poste au centre du bassin : sa boîte englobante avait
    // son centre à Z = −0,333 alors que le bassin est centré sur Z = 0. Ce
    // décalage est une POSE, pas une transformation de la géométrie — la même
    // distinction que pour le quai : le modèle reste intact, c'est sa mise en
    // scène qui est décidée ici.
    vessel.root.position.z = NAVIRE.centrageZ;
    scene.add(vessel.root);

    for (const layer of ["cg", "sbg", "leverArm", "bodyAxes", "sbgAxes", "worldAxes", "motionOrigin"] as const) {
      vessel.setEngineeringLayer(layer, false);
    }
    vessel.setEngineeringLayer("waterline", true);

    const p = heldPoseRef.current;
    vessel.setSbgMotion({
      roll: THREE.MathUtils.degToRad(p.rollDeg),
      pitch: THREE.MathUtils.degToRad(p.pitchDeg),
      yaw: THREE.MathUtils.degToRad(p.yawDeg),
      surge: p.surgeM,
      sway: p.swayM,
      heave: p.heaveM
    });
    vessel.update(0);
    vessel.setVisualSmoothing(stableViewRef.current ? 0.10 : 0);
    followAnchorRef.current.copy(vessel.motionRoot.position);

    /** Garde de destruction : le chargement de l'amarrage est asynchrone et
     *  peut aboutir APRÈS le démontage du composant. Sans ce drapeau, un montage
     *  suivi d'un démontage immédiat ajouterait un amarrage à un nœud détruit. */
    let disposed = false;

    /**
     * Empreintes au sol des solides immergés, pour l'occlusion de contact de
     * l'eau. Mesurées sur les boîtes englobantes RÉELLES, jamais estimées : une
     * empreinte inventée poserait l'assombrissement au mauvais endroit, ce qui
     * se lit comme une tache.
     */
    const publishWaterContact = () => {
      const footprints: Array<{ x: number; z: number; halfX: number; halfZ: number }> = [];
      const collect = (root: THREE.Object3D | null) => {
        if (!root) return;
        const box = new THREE.Box3().setFromObject(root);
        if (box.isEmpty()) return;
        const centre = box.getCenter(new THREE.Vector3());
        const taille = box.getSize(new THREE.Vector3());
        footprints.push({
          x: centre.x,
          z: centre.z,
          halfX: Math.max(0.01, taille.x * 0.5),
          halfZ: Math.max(0.01, taille.z * 0.5),
        });
      };
      collect(vessel.root);
      collect(quayRef.current);
      water.setContactFootprints(footprints);
    };

    // Première publication : le navire seul, tant que le quai n'est pas chargé.
    publishWaterContact();

    // --- Matériel d'amarrage, posé sur le pont -----------------------------
    //
    // Le plan vient de `cad/mooring_arrangement.py` : vingt et une instances
    // réellement placées par station et par bord, à l'échelle de la maquette.
    // Il est accroché au nœud du NAVIRE et non à la scène, pour qu'il gîte,
    // tangue et embarque avec la coque. Un accessoire de pont qui resterait
    // horizontal pendant que le navire roule serait un contresens physique
    // visible à l'œil nu — et c'est le genre d'erreur qu'un jumeau numérique
    // ne peut pas se permettre.
    //
    // Le chargement est facultatif par construction : le fichier peut manquer
    // d'un clone sans CAD. Le navire s'affiche alors sans matériel de pont, et
    // le message nomme la commande qui le produit.
    mooringRef.current = null;
    void (async () => {
      try {
        const { loadMooringArrangement } = await import("../ship3d/vessel/mooringArrangement");
        if (disposed) return;
        const mooring = await loadMooringArrangement("/amarrage_navire.glb", deckAboveWaterlineM);
        if (disposed) {
          mooring.dispose();
          return;
        }
        vessel.root.add(mooring.root);
        mooringRef.current = mooring;
      } catch (error) {
        // `warn` et non `error` : l'absence du fichier n'est pas une panne de
        // l'application, c'est un CAD qui n'a pas été généré sur ce poste.
        console.warn(
          "matériel d'amarrage non chargé —",
          error instanceof Error ? error.message : error
        );
      }
    })();

    // --- Le poste à quai ----------------------------------------------------
    //
    // Le quai va dans la SCÈNE, jamais dans le nœud du navire. Un quai ne gîte
    // pas, ne tangue pas et n'embarque pas : c'est un ouvrage fixe. L'accrocher
    // au navire le ferait rouler avec la coque — exactement le contresens que le
    // commentaire ci-dessus interdit pour les aussières, et pour la même raison.
    //
    // Son repère est déjà le bon : `cad/quay.py` le construit avec Z = 0 au
    // niveau d'eau, et son masque à une cote positive en Z. Aucun ajustement
    // vertical n'est donc nécessaire, et en ajouter un masquerait un désaccord
    // d'échelle au lieu de le montrer.
    quayRef.current = null;
    void (async () => {
      try {
        const { loadQuay, assertQuayCoversShip, assertQuayMeetsWater, assertQuayOnBank, measureQuay } =
          await import("../ship3d/vessel/quay");
        if (disposed) return;
        const quay = await loadQuay("/poste_a_quai.glb", {
          faceZ: QUAY_FACE_Z,
          side: QUAY_SIDE,
          waterY: water.mesh.position.y,
        });
        if (disposed) {
          quay.traverse((child) => {
            const mesh = child as { geometry?: { dispose(): void } };
            mesh.geometry?.dispose();
          });
          return;
        }
        // Les trois contrôles refusent plutôt que d'avertir : un quai flottant,
        // trop court, couché en travers ou posé dans l'eau est une erreur de
        // fabrication de la scène, pas une variation. Le troisième est celui
        // qui manquait — les deux premiers étaient verts sur un quai qui
        // occupait la moitié du bassin.
        const bounds = measureQuay(quay);
        assertQuayMeetsWater(bounds);
        assertQuayCoversShip(bounds, geometryLengthM);
        assertQuayOnBank(bounds, MODELE_CAISSE.demiLargeurZ, QUAY_SIDE);
        scene.add(quay);
        quayRef.current = quay;
        // Le quai est connu : on repeint l'occlusion de contact de l'eau avec
        // les DEUX empreintes réelles (navire + quai) plutôt qu'une estimation.
        publishWaterContact();
      } catch (error) {
        // Comme pour l'amarrage : un CAD non généré n'est pas une panne.
        console.warn(
          "poste à quai non chargé —",
          error instanceof Error ? error.message : error
        );
      }
    })();

    // --- Aussières, dessinées depuis la caténaire résolue ------------------
    //
    // DIFFÉRENCE ESSENTIELLE AVEC LE MATÉRIEL DE PONT : une aussière joint le
    // navire à un point FIXE du quai. Elle ne peut donc pas être enfant du nœud
    // du navire — sinon son extrémité de quai se mettrait à rouler avec la coque,
    // ce qui est physiquement absurde et se verrait immédiatement. Elle est
    // accrochée à la SCÈNE.
    //
    // Les points d'attache suivaient auparavant une croix symétrique « bâbord et
    // tribord », alors qu'il n'y a qu'UN quai : la moitié des aussières partait
    // vers du vide. Elles partent maintenant de la coque côté quai (`QUAY_SIDE`)
    // vers la rive et son couronnement.
    const mooringLinesGroup = new THREE.Group();
    mooringLinesGroup.name = "mooringLines";
    scene.add(mooringLinesGroup);

    void (async () => {
    try {
      const { buildMooringLine, createMooringLineMaterial } = await import(
        "../ship3d/vessel/mooringLine"
      );
      const material = createMooringLineMaterial(0xff9e3b);

      // Quatre aussières : deux à l'avant et deux à l'arrière, en croix sur le
      // quai. Une portée de 130 m réels à 1:100 fait 1,30 m dans la scène.
      const SPAN_M = 130;
      const RISE_M = 6;
      const SLACK = 0.02;
      const chordM = Math.hypot(SPAN_M, RISE_M);
      const attachments: Array<{ x: number }> = [
        { x: -1.7 },
        { x: 1.7 }
      ];

      for (const attachment of attachments) {
        const line = buildMooringLine(
          {
            spanM: SPAN_M,
            riseM: RISE_M,
            lengthM: chordM * (1 + SLACK),
            lineWeightNPerM: 1200
          },
          VESSEL.scaleRatio,
          material
        );
        // `null` = géométrie sans solution caténaire. On ne trace rien plutôt
        // que de dessiner une ligne droite, qui serait un mensonge sur la
        // tension.
        if (!line) continue;
        // Départ de la bitte, côté quai, puis départ latéral vers le quai.
        // Le signe de rotation place la ligne du bon côté de la coque.
        line.mesh.position.set(attachment.x, deckAboveWaterlineM, QUAY_SIDE * MODELE_CAISSE.demiLargeurZ * 0.55);
        line.mesh.rotation.y = QUAY_SIDE > 0 ? -Math.PI / 2 : Math.PI / 2;
        mooringLinesGroup.add(line.mesh);
      }

      // Le matériau est partagé par les quatre traits : on ne le libère donc pas
      // ici, seulement au démontage du composant, avec le groupe.
    } catch (error) {
      console.warn(
        "aussières non tracées —",
        error instanceof Error ? error.message : error
      );
    }
    })();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.enablePan = false;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.80;
    controls.minDistance = Math.max(0.9, geometryLengthM * 0.50);
    controls.maxDistance = Math.max(12, geometryLengthM * 4.5);
    controls.minPolarAngle = 0.035;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(...presets.perspective.target);
    controls.update();
    const markCustomView = () => {
      viewRef.current = "custom";
      setView("custom");
    };
    controls.addEventListener("start", markCustomView);
    controlsRef.current = controls;

    let frame = 0;
    let previous = performance.now();
    let reflectionFrame = 0;
    let lastRender = 0;
    let renderFailed = false;
    const minRenderIntervalMs = 1000 / DEFAULT_RENDER_PROFILE.maxFps;
    const followDelta = new THREE.Vector3();
    let frameCount = 0;
    let lastFpsUpdate = performance.now();

    const resize = () => {
      if (disposed) return;
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      const activeView = viewRef.current;
      if (activeView !== "custom") {
        const preset = createViewPresets(geometryLengthM, geometryBeamM, camera.aspect)[activeView];
        const anchor = stableViewRef.current ? vessel.motionRoot.position : new THREE.Vector3();
        camera.position.set(preset.position[0] + anchor.x, preset.position[1] + anchor.y, preset.position[2] + anchor.z);
        controls.target.set(preset.target[0] + anchor.x, preset.target[1] + anchor.y, preset.target[2] + anchor.z);
        followAnchorRef.current.copy(vessel.motionRoot.position);
        controls.update();
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();

    const failRender = () => {
      if (renderFailed) return;
      renderFailed = true;
      onRenderFailure?.();
    };
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      failRender();
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);

    const animate = (now: number) => {
      if (disposed || renderFailed) return;
      if (now - lastRender < minRenderIntervalMs) {
        frame = requestAnimationFrame(animate);
        return;
      }
      lastRender = now;
      const dt = Math.min(0.1, Math.max(0, (now - previous) / 1000));
      previous = now;

      // FPS tracking. Reported as measured, unclamped: this was
      // `Math.min(60, Math.max(20, measuredFps))`, which floored a renderer struggling at
      // 8 fps to a reassuring "20 fps" and capped a 144 Hz display at 60. Clamping the bad
      // news out of a health readout removes the only reason to show it.
      frameCount++;
      if (now - lastFpsUpdate >= 600) {
        setFps(Math.round((frameCount * 1000) / (now - lastFpsUpdate)));
        frameCount = 0;
        lastFpsUpdate = now;
      }

      vessel.update(dt);

      const anchor = vessel.motionRoot.position;
      if (stableViewRef.current) {
        followDelta.copy(anchor).sub(followAnchorRef.current);
        if (followDelta.lengthSq() > 0) {
          camera.position.add(followDelta);
          controls.target.add(followDelta);
        }
      }
      followAnchorRef.current.copy(anchor);

      if (water.mesh.visible) {
        water.setTime(now / 1000);
        if (DEFAULT_RENDER_PROFILE.planarReflection && (reflectionFrame++ % 3) === 0) {
          try {
            water.prepareReflection(renderer, scene, camera);
          } catch {
            failRender();
            return;
          }
        }
      }
      controls.update();
      try {
        renderer.render(scene, camera);
      } catch {
        failRender();
        return;
      }
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      // Les aussières portent chacune leur géométrie, et partagent un matériau :
      // on libère les géométries une par une, puis le matériau une seule fois.
      mooringLinesGroup.traverse((child) => {
        const line = child as THREE.Line;
        if (!line.isLine) return;
        line.geometry.dispose();
        if (line.material instanceof THREE.Material) line.material.dispose();
      });
      mooringLinesGroup.clear();
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
      controls.removeEventListener("start", markCustomView);
      controls.dispose();
      // L'amarrage est un enfant du nœud du navire : on le libère AVANT
      // `vessel.dispose()`, sinon ses géométries survivent au nœud qui les porte
      // et la mémoire GPU n'est jamais rendue.
      mooringRef.current?.dispose();
      mooringRef.current = null;
      // Le quai n'a pas de `dispose()` à lui : il est enfant direct de la scène,
      // donc `scene.dispose()` ci-dessous le libère. On coupe seulement la
      // référence, sinon le prochain montage la croirait encore vivante et
      // refuserait d'ajouter le quai rechargé.
      quayRef.current = null;
      vessel.dispose();
      vesselRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      waterRef.current = null;
      basinRef.current = null;
      sceneRef.current = null;
      water.dispose();
      basin.dispose();
      lighting.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [geometryLengthM, geometryBeamM, onRenderFailure]);

  /**
   * Keep the scene colour in step with the theme without rebuilding the scene.
   *
   * The theme can change two ways — the operator picks one, or the OS preference changes
   * while "System" is selected — so both are watched. Rebuilding the WebGL context for a
   * colour change would drop the camera position and the visual zero reference.
   */
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const sync = () => {
      const scene = sceneRef.current;
      if (!scene) return;
      const color = new THREE.Color(readSceneBackground(mount));
      scene.background = color;
      if (scene.fog) scene.fog.color = color;
    };

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    const vessel = vesselRef.current;
    if (!vessel) return;

    const cg = completePoint(experimentalSetup?.centerOfGravityM)
      ? { x: experimentalSetup!.centerOfGravityM!.xM!, y: experimentalSetup!.centerOfGravityM!.yM!, z: experimentalSetup!.centerOfGravityM!.zM!, status: "MEASURED" as const }
      : DEFAULT_CG;
    const sbg = completePoint(experimentalSetup?.sbgSensorM)
      ? { x: experimentalSetup!.sbgSensorM!.xM!, y: experimentalSetup!.sbgSensorM!.yM!, z: experimentalSetup!.sbgSensorM!.zM!, status: "MEASURED" as const }
      : DEFAULT_SBG;

    vessel.setCenterOfGravity(cg);
    vessel.setSbgReference(sbg);

    const sceneWaterline = resolveSceneWaterline({
      hullDraftM: vessel.getHullParams().draft,
      measuredDraftM: experimentalSetup?.measuredDraftM,
      cgZM: cg.status === "MEASURED" ? cg.z : undefined
    });
    vessel.setWaterlineOffset(sceneWaterline.surfaceY);
    const basin = basinRef.current;
    if (basin && experimentalSetup?.waterDepthM !== undefined && experimentalSetup.waterDepthM > 0) {
      basin.setDepth(experimentalSetup.waterDepthM);
    }
    basin?.setWaterSurfaceY(sceneWaterline.surfaceY);
    waterRef.current?.setWaterLevel(sceneWaterline.surfaceY);
    if (basin) waterRef.current?.setFloorY(basin.floorY);
  }, [experimentalSetup]);

  const applyNavalView = (next: NavalViewName) => {
    viewRef.current = next;
    setView(next);
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const vessel = vesselRef.current;
    if (!camera || !controls) return;
    const preset = createViewPresets(geometryLengthM, geometryBeamM, camera.aspect)[next];
    const anchor = stableViewRef.current && vessel ? vessel.motionRoot.position : new THREE.Vector3();
    camera.position.set(preset.position[0] + anchor.x, preset.position[1] + anchor.y, preset.position[2] + anchor.z);
    controls.target.set(preset.target[0] + anchor.x, preset.target[1] + anchor.y, preset.target[2] + anchor.z);
    followAnchorRef.current.copy(vessel?.motionRoot.position ?? new THREE.Vector3());
    controls.update();
  };

  const fitModel = () => {
    applyNavalView(view === "custom" || view === "profil" || view === "top" ? view === "custom" ? "perspective" : view : "perspective");
  };

  const toggleWater = () => {
    const next = !showWater;
    setShowWater(next);
    if (waterRef.current) waterRef.current.mesh.visible = next;
    if (basinRef.current) basinRef.current.group.visible = next;
  };

  const toggleReferences = () => {
    const next = !showReferences;
    setShowReferences(next);
    const vessel = vesselRef.current;
    if (!vessel) return;
    for (const layer of ["cg", "sbg", "leverArm", "sbgAxes", "motionOrigin"] as const) vessel.setEngineeringLayer(layer, next);
  };

  const toggleWaterline = () => {
    const next = !showWaterline;
    setShowWaterline(next);
    vesselRef.current?.setEngineeringLayer("waterline", next);
  };

  const toggleStableView = () => setStableView((value) => !value);

  const toggleVisualZero = () => {
    const vessel = vesselRef.current;
    if (!vessel) return;
    if (visualZeroCapturedAt !== undefined) {
      vessel.clearReferenceAttitude();
      setVisualZeroCapturedAt(undefined);
    } else {
      if (!poseNearNeutral) return;
      vessel.zeroAttitude();
      setVisualZeroCapturedAt(Date.now());
    }
  };

  return (
    <div className={`vessel-viewport${integrity.complete ? "" : " pose-incomplete"}`}>
      <div ref={mountRef} className="vessel-stage" />

      {/* Top ribbon: render health only; setup and frame facts live in the setup card/footer. */}
      <div className="hud-top-ribbon">
        <div className="hud-ribbon-group hud-render-chip">
          <Activity size={13} className="hud-icon" aria-hidden />
          <span className="hud-fps readout">{fps === null ? "-- fps" : `${fps} fps`}</span>
          <span className={`hud-quality-chip quality-${quality}`}>
            {quality === "good" ? "good" : quality === "degraded" ? "degraded" : "no q"}
          </span>
        </div>
      </div>

      {stableView && (
        <div className="viewport-stability-badge stable">
          <ShieldCheck size={12} aria-hidden />
          <span>Stabilized view</span>
        </div>
      )}
      {visualZeroCapturedAt !== undefined && (
        <div className="viewport-zero-badge">
          <RefreshCw size={12} aria-hidden />
          <span>Zero reference set {new Date(visualZeroCapturedAt).toLocaleTimeString()}</span>
        </div>
      )}

      {/*
        The bottom of the stage is a single stack, not two independent absolutes.
        The banner and the camera dock were both anchored to `bottom` with the dock at a
        higher z-index, and a layout probe measured the result: the dock covered the banner
        by 331x49px — the whole of it. The one message in this app that says "what you are
        looking at is not a measurement" was hidden behind four view buttons. Stacking them
        makes that geometrically impossible rather than a matter of tuning offsets.
      */}
      <div className="hud-bottom-stack">
        {/*
          The banner that the `?? 0` pose made impossible. It is persistent, not a toast: a
          frozen axis stays frozen until a source returns, so the warning must stay too.
        */}
        {!integrity.complete && (
          <div className="pose-integrity-banner" role="status">
            <TriangleAlert size={14} aria-hidden />
            <div>
              <strong>Pose incomplete — the geometry is not a measurement</strong>
              <span>
                {integrity.missing.length > 0 && <>Frozen, no source: {integrity.missing.map(channelLabel).join(", ")}. </>}
                {integrity.stale.length > 0 && <>Stale: {integrity.stale.map(channelLabel).join(", ")}.</>}
              </span>
            </div>
          </div>
        )}

      <div className="hud-bottom-dock">
        <div className="hud-control-cluster camera-cluster">
          <button className={`hud-btn ${view === "perspective" ? "active" : ""}`} type="button" onClick={() => applyNavalView("perspective")} title="Three-quarter broadside view" aria-label="Perspective view">
            <Camera size={12} aria-hidden />
          </button>
          <button className={`hud-btn ${view === "profil" ? "active" : ""}`} type="button" onClick={() => applyNavalView("profil")} title="Lateral starboard profile" aria-label="Profile view">
            <Eye size={12} aria-hidden />
          </button>
          <button className={`hud-btn ${view === "top" ? "active" : ""}`} type="button" onClick={() => applyNavalView("top")} title="Nadir plan view" aria-label="Top view">
            <Layers size={12} aria-hidden />
          </button>
          <button className="hud-btn" type="button" onClick={fitModel} title="Recentre on the model" aria-label="Fit model">
            <Focus size={12} aria-hidden />
          </button>
        </div>

        <div className="hud-control-cluster toggle-cluster">
          <button className={`hud-btn ${showWater ? "active" : ""}`} type="button" onClick={toggleWater} title="Toggle the water basin" aria-label="Toggle basin">
            <Globe size={12} aria-hidden />
          </button>
          <button className={`hud-btn ${showReferences ? "active" : ""}`} type="button" onClick={toggleReferences} title="Toggle CG, sensor and reference axes" aria-label="Toggle references">
            <Radio size={12} aria-hidden />
          </button>
          <button className={`hud-btn ${showWaterline ? "active" : ""}`} type="button" onClick={toggleWaterline} title="Toggle the measured waterline marker" aria-label="Toggle waterline">
            <Box size={12} aria-hidden />
          </button>
          <button className={`hud-btn ${stableView ? "active" : ""}`} type="button" onClick={toggleStableView} title={stableView ? "Stabilized visual motion" : "Direct vessel tracking"} aria-label={stableView ? "Use direct vessel tracking" : "Use stabilized visual motion"}>
            <ShieldCheck size={12} aria-hidden />
          </button>
          <button
            className={`hud-btn ${visualZeroCapturedAt !== undefined ? "active" : ""}`}
            type="button"
            onClick={toggleVisualZero}
            disabled={visualZeroCapturedAt === undefined && !poseNearNeutral}
            aria-label={visualZeroCapturedAt !== undefined ? "Clear visual zero reference" : "Set visual zero reference"}
            title={
              visualZeroCapturedAt !== undefined
                ? "Clear the visual neutral reference"
                : integrity.missing.length > 0
                  ? "A zero reference needs a complete pose"
                  : poseNearNeutral
                    ? "Set the visual neutral reference"
                    : "The vessel must be near neutral to capture a zero reference"
            }
          >
            <RefreshCw size={12} aria-hidden />
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}

function near(value: number | null, tolerance: number): boolean {
  return value !== null && Number.isFinite(value) && Math.abs(value) <= tolerance;
}
