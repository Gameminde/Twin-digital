import { useEffect, useRef, useState } from "react";
import { Anchor, Compass, Droplets, FileDown, FolderOpen, Layers, Map, Play, Shield, Upload, Waves, X } from "lucide-react";
import { AtlasView } from "./atlas/AtlasView.js";
import { SpatialRevisions } from "./SpatialRevisions.js";
import { ControleTerrain, modeleControle } from "./ControleTerrain.js";
import type { TypeProjetHydrauliqueDto } from "@sbg-ops/types";
import { buildPresetSpatialProject, type ActiveProjectModules, type SiteTerrain } from "./domain2dCatalog.js";
import { useSpatialStudio } from "./useSpatialStudioState.js";

const PROJECT_FAMILIES: readonly {
  readonly id: TypeProjetHydrauliqueDto;
  readonly title: string;
  readonly subtitle: string;
  readonly depthHint: string;
}[] = [
  {
    id: "port_maritime",
    title: "Port Maritime & Darse",
    subtitle: "Digues de protection, quais (Jarlan, pieux, pleins), diffraction & poste à quai.",
    depthHint: "Côte +4,5 m → -30 m (réglable -120 m)",
  },
  {
    id: "littoral_plage",
    title: "Littoral, Plage & Sablette",
    subtitle: "Épis côtiers, brise-lames détachés, zone de surf (1,0 m – 1,3 m) sans navire.",
    depthHint: "Plage +3,2 m → petits fonds -10 m",
  },
  {
    id: "station_dessalement",
    title: "Station de Dessalement",
    subtitle: "Tour de prise sous-marine Velocity-Cap, conduites PEHD et protection d'atterrage.",
    depthHint: "Atterrage → -32 m (réglable -120 m)",
  },
  {
    id: "barrage_hydraulique",
    title: "Barrage & Déversoir Ogee",
    subtitle: "Seuil Creager/WES, pertuis vannés, ressaut hydraulique et bassin USBR.",
    depthHint: "Retenue amont → bassin aval",
  },
];

export function ProjectLauncherModal() {
  const { state, actions, client } = useSpatialStudio();
  const cur = state.spatialProject.terrain
    ? buildPresetSpatialProject(state.spatialProject.typeProjet)
    : state.spatialProject;

  const [draftType, setDraftType] = useState<TypeProjetHydrauliqueDto>(cur.typeProjet);
  const [draftName, setDraftName] = useState<string>(cur.projectName);
  const [draftModules, setDraftModules] = useState<ActiveProjectModules>(cur.modules);
  const [draftLx, setDraftLx] = useState<number>(cur.largeurDomaineXM);
  const [draftLz, setDraftLz] = useState<number>(cur.longueurDomaineZM);
  const [draftDepthMax, setDraftDepthMax] = useState<number>(cur.profondeurLargeM);
  const [site, setSite] = useState<SiteTerrain>();
  const [loading, setLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [atlasOpen, setAtlasOpen] = useState<boolean | undefined>(state.awaitingFirstProject || undefined);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const fiche = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  const importer = async (file: File) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setSite(undefined);
    setError("");
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error("Taille maximale : 4 Mio.");
      const source = { nom: file.name, texte: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()) };
      if (controller.signal.aborted) return;
      const result = await client.inspectTerrain(source, controller.signal);
      if (controller.signal.aborted) return;
      setSite({ ...result, source });
      setDraftName(name => name === cur.projectName || name === buildPresetSpatialProject(draftType).projectName ||
        name === site?.reference.nom.replace(/\.csv$/i, "") ? file.name.replace(/\.csv$/i, "") : name);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Levé non lisible.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const controler = async (file: File) => {
    if (!site) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError("");
    try {
      if (file.size > 256 * 1024) throw new Error("Fiche de contrôle : maximum 256 Kio.");
      const texte = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
      if (controller.signal.aborted) return;
      const source = { ...site.source, controle: { nom: file.name, texte } };
      const result = await client.inspectTerrain(source, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.reference.controle || result.reference.sha256 !== site.reference.sha256) {
        throw new Error("Contrôle du levé non confirmé par le moteur.");
      }
      setSite({ ...result, source });
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Fiche non lisible.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const horsTolerance = Boolean(site?.reference.controle?.hors_tolerance);
  if (!state.projectLauncherOpen) return null;
  // Keep the geographic draft while visiting the study picker; it is not a terrain.
  const atlas = atlasOpen !== undefined && (
    <div hidden={!atlasOpen || historyOpen}>
      <AtlasView openHistory={() => setHistoryOpen(true)} openProject={() => setAtlasOpen(false)}
        back={state.awaitingFirstProject ? undefined : () => actions.setProjectLauncherOpen(false)} />
    </div>
  );
  if (historyOpen) return <>{atlas}<SpatialRevisions back={() => setHistoryOpen(false)} /></>;
  if (atlasOpen) return <>{atlas}</>;

  const handleSelectFamily = (nextType: TypeProjetHydrauliqueDto) => {
    if (nextType === "barrage_hydraulique" || site || loading || error) {
      pending.current?.abort();
      setSite(undefined);
      setError("");
      setLoading(false);
    }
    const preset = buildPresetSpatialProject(nextType);
    setDraftType(nextType);
    setDraftName(preset.projectName);
    setDraftModules(preset.modules);
    setDraftLx(preset.largeurDomaineXM);
    setDraftLz(preset.longueurDomaineZM);
    setDraftDepthMax(preset.profondeurLargeM);
  };

  const toggleModule = (key: keyof ActiveProjectModules) => {
    setDraftModules((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.domaine3D && !next.canal2DV) {
        return { ...next, domaine3D: true };
      }
      return next;
    });
  };

  const handleLaunch = () => {
    if (error || loading || horsTolerance) return;
    actions.applySpatialProjectPreset(draftType, site ? {
      projectName: draftName.trim() || site.reference.nom,
      terrain: site,
      largeurDomaineXM: site.reference.largeur_m,
      longueurDomaineZM: site.reference.longueur_m,
      profondeurLargeM: site.reference.profondeur_large_zh_m,
      niveauEauZhM: 0,
      hm0LargeM: 0,
      dirHouleDeg: 0,
      showIsobaths: true,
      visualLayer: "terrain",
      ouvrages: [],
      modules: { domaine3D: true, canal2DV: false, navire6DOF: false },
    } : {
      projectName: draftName.trim().length > 0 ? draftName.trim() : cur.projectName,
      modules: draftModules,
      largeurDomaineXM: Math.max(80, Math.min(3000, draftLx)),
      longueurDomaineZM: Math.max(80, Math.min(3000, draftLz)),
      profondeurLargeM: Math.max(2, Math.min(120, draftDepthMax)),
    });
    actions.setProjectLauncherOpen(false);
  };

  const shipApplicable = draftType === "port_maritime";

  const launcher = (
    <div
      data-testid="project-launcher-modal"
      className="port-launcher-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Configuration du projet hydraulique et maritime 1:1"
    >
      <div className="port-launcher-card spatial-glass">
        <div className="port-launcher-head">
          <div>
            <span className="port-launcher-kicker">LEM STUDIO · REPÈRE LOCAL NON RATTACHÉ À L’ATLAS</span>
            <h1 className="port-launcher-title">Nouvelle étude maritime</h1>
          </div>
          <button type="button" className="port-secondary-btn revision-link" disabled={loading}
            onClick={() => setAtlasOpen(true)}>
            <Map size={15} />Atlas
          </button>
          <button type="button" className="port-secondary-btn" disabled={loading}
            onClick={() => setHistoryOpen(true)} data-testid="open-revisions">
            <FolderOpen size={15} />Études et révisions
          </button>
          <button
            type="button"
            data-testid="close-launcher-btn"
            aria-label={state.awaitingFirstProject ? "Retour à l’Atlas" : "Fermer et revenir au domaine actif"}
            className="port-icon-btn"
            onClick={() => state.awaitingFirstProject ? setAtlasOpen(true) : actions.setProjectLauncherOpen(false)}
          >
            <X size={15} aria-hidden />
          </button>
        </div>

        <div className="port-launcher-body">
          {/* 1. Nom du projet */}
          <label className="port-launcher-field">
            <span className="port-launcher-label">Intitulé du projet d&apos;ingénierie</span>
            <input
              type="text"
              data-testid="launcher-project-name"
              className="port-text-input"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
            />
          </label>

          {/* 2. Famille d'ouvrage / site */}
          <div>
            <span className="port-launcher-label">Famille d’étude</span>
            <div className={site ? "port-launcher-grid site-families" : "port-launcher-grid"}>
              {PROJECT_FAMILIES.map((fam) => {
                const active = draftType === fam.id;
                return (
                  <button
                    key={fam.id}
                    type="button"
                    data-testid={`launcher-family-${fam.id}`}
                    aria-pressed={active}
                    className={`port-family-card${active ? " is-selected" : ""}`}
                    disabled={Boolean((loading || site) && fam.id === "barrage_hydraulique")}
                    onClick={() => site || loading ? setDraftType(fam.id) : handleSelectFamily(fam.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs">{fam.title}</span>
                      {fam.id === "port_maritime" ? (
                        <Anchor size={14} aria-hidden />
                      ) : fam.id === "littoral_plage" ? (
                        <Waves size={14} aria-hidden />
                      ) : fam.id === "station_dessalement" ? (
                        <Droplets size={14} aria-hidden />
                      ) : (
                        <Shield size={14} aria-hidden />
                      )}
                    </div>
                    {!site && <p className="port-family-desc">{fam.subtitle}</p>}
                    {!site && <span className="port-family-meta">{fam.depthHint}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="site-import">
            <div className="site-import-row">
              <strong>{loading ? "Contrôle du levé…" : site ? site.reference.nom : "Terrain synthétique"}</strong>
              <input type="file" hidden ref={input} data-testid="site-file" accept=".csv,text/csv"
                onChange={e => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void importer(file);
                }} />
              {draftType !== "barrage_hydraulique" && <>
                <a className="port-icon-btn" title="Exemple synthétique CSV" aria-label="Télécharger un exemple synthétique CSV"
                  download="Plage-exemple-synthetique.csv" href="data:text/csv;charset=utf-8,x_m%3Bz_m%3Bcote_zh_m%0A-240%3B-160%3B-18%0A0%3B-160%3B-20%0A240%3B-160%3B-19%0A-240%3B0%3B-6%0A0%3B0%3B-9%0A240%3B0%3B-7%0A-240%3B160%3B4%0A0%3B160%3B2%0A240%3B160%3B5"><FileDown size={15}/></a>
                <button type="button" className="port-secondary-btn" data-testid="site-import"
                  onClick={() => input.current?.click()}><Upload size={14}/>{site ? "Changer de levé" : "Importer un levé CSV"}</button>
              </>}
              {(site || loading || error) && <button className="port-icon-btn" type="button" title="Revenir au scénario synthétique"
                aria-label="Revenir au scénario synthétique" onClick={() => handleSelectFamily(draftType)}><X size={14}/></button>}
            </div>
            {error && <div role="alert" className="port-physics-alert">{error}</div>}
            {site ? <div className="site-facts" data-testid="site-preview">
              <span>Emprise <b>{site.reference.largeur_m} × {site.reference.longueur_m} m</b></span>
              <span>Grille <b>{site.reference.nx} × {site.reference.nz}</b></span>
              <span>Cotes <b>{site.reference.min_zh_m.toFixed(2).replace(".", ",")} à {site.reference.max_zh_m.toFixed(2).replace(".", ",")} m ZH</b></span>
              <span>Houle <b>Au repos</b></span>
            </div> : draftType !== "barrage_hydraulique" && <small>Grille locale régulière · x_m ; z_m ; cote_zh_m · −Z au large, +Z à terre</small>}
            {site && <>
              <div className="site-import-row">
                <strong>Coupe et points témoins</strong>
                <input type="file" ref={fiche} hidden data-testid="check-file" accept=".json,application/json"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void controler(file);
                  }} />
                <a className="port-icon-btn" title="Modèle de contrôle JSON" aria-label="Modèle de contrôle JSON"
                  download="controle-terrain.json" href={modeleControle(site.reference.sha256)}><FileDown size={15}/></a>
                <button type="button" disabled={loading} className="port-secondary-btn"
                  onClick={() => fiche.current?.click()}><Upload size={14}/>Importer la fiche JSON</button>
              </div>
              {!loading && !error && <ControleTerrain site={site} />}
            </>}
          </div>
          {!site && <>
          <div>
            <span className="port-launcher-label">Modules de l’étude</span>
            <div className="port-modules-row">
              <label
                data-testid="launcher-mod-3d"
                className={`port-module-toggle${draftModules.domaine3D ? " is-checked" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={draftModules.domaine3D}
                  onChange={() => toggleModule("domaine3D")}
                />
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-xs">
                    <Compass size={13} aria-hidden />
                    <span>Domaine Spatial 3D (2DH)</span>
                  </div>
                  <span className="port-module-sub">Placement libre à la souris des quais &amp; ouvrages</span>
                </div>
              </label>

              <label
                data-testid="launcher-mod-2dv"
                className={`port-module-toggle${draftModules.canal2DV ? " is-checked" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={draftModules.canal2DV}
                  onChange={() => toggleModule("canal2DV")}
                />
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-xs">
                    <Layers size={13} aria-hidden />
                    <span>Étude Canal / Coupe 2DV</span>
                  </div>
                  <span className="port-module-sub">Profil transversal multicouche &amp; NLSW 1D</span>
                </div>
              </label>

              <label
                data-testid="launcher-mod-ship"
                className={`port-module-toggle${draftModules.navire6DOF ? " is-checked" : ""}${!shipApplicable ? " is-muted" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={draftModules.navire6DOF}
                  disabled={!shipApplicable}
                  onChange={() => toggleModule("navire6DOF")}
                />
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-xs">
                    <Anchor size={13} aria-hidden />
                    <span>Tenue de Navire 6-DOF</span>
                  </div>
                  <span className="port-module-sub">
                    {shipApplicable
                      ? "Amarrage caténaire, PIANC & centrale SBG Ekinox"
                      : "Désactivé (sans objet hors poste portuaire profond)"}
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* 4. Domaine adaptatif & Bathymétrie */}
          <div className="port-domain-sliders">
            <div className="port-slider-block">
              <div className="flex justify-between text-xs">
                <span>Largeur domaine Lx</span>
                <strong className="tabular-nums">{draftLx} m</strong>
              </div>
              <input
                type="range"
                min={120}
                max={2400}
                step={20}
                value={draftLx}
                onChange={(e) => setDraftLx(Number(e.target.value))}
              />
            </div>

            <div className="port-slider-block">
              <div className="flex justify-between text-xs">
                <span>Étendue large–côte Lz</span>
                <strong className="tabular-nums">{draftLz} m</strong>
              </div>
              <input
                type="range"
                min={120}
                max={2400}
                step={20}
                value={draftLz}
                onChange={(e) => setDraftLz(Number(e.target.value))}
              />
            </div>

            <div className="port-slider-block">
              <div className="flex justify-between text-xs">
                <span>Profondeur au large</span>
                <strong className="tabular-nums">-{draftDepthMax.toFixed(1)} m ZH</strong>
              </div>
              <input
                type="range"
                data-testid="launcher-depth-slider"
                min={3}
                max={120}
                step={0.5}
                value={draftDepthMax}
                onChange={(e) => setDraftDepthMax(Number(e.target.value))}
              />
            </div>
          </div>
          </>}
        </div>

        <div className="port-launcher-foot">
          <span className="text-xs opacity-75">
            {!site ? "Exemple paramétrique · données synthétiques" :
              error || horsTolerance ? "Ouverture suspendue · contrôle à corriger" :
              site.reference.controle ? "Contrôle ponctuel · site non qualifié" : "Exploration · sans contrôle indépendant"}
          </span>
          <button
            type="button"
            data-testid="launcher-confirm-btn"
            disabled={loading || Boolean(error) || horsTolerance}
            className="port-simulate-cta"
            onClick={handleLaunch}
          >
            <Play size={13} aria-hidden />
            <span>{site ? "Ouvrir le terrain" : "Ouvrir le scénario"}</span>
          </button>
        </div>
      </div>
    </div>
  );
  return <>{atlas}{launcher}</>;
}
