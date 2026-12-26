import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Box, Copy, Download, Focus, Map, MousePointer2, Route, Save, Undo2, Upload, X } from "lucide-react";
import type { SiteTerrain } from "../domain2dCatalog.js";
import { ControleTerrain, modeleControle } from "../ControleTerrain.js";
import { xyTemplate, type Attachment, type CampaignIndex, type CheckXY, type OpenSite, type SiteStudy } from "./siteArchive.js";
import { SiteCampaigns } from "./SiteCampaigns.js";
import { writeExportFile } from "../../lib/tauriBridge.js";
import { useSpatialStudio } from "../useSpatialStudioState.js";
import { pilot, toGeoJson, worldPoint, type Frame, type LocalPoint, type SiteContext } from "./atlas.js";
import { siteScene, type Inspection, type Tool } from "./siteScene.js";
import { section, type SectionPoint } from "./siteProfile.js";
import { SiteSection } from "./SiteSection.js";
import { WorkEditor } from "./WorkEditor.js";
import type { Slice, WorkModel } from "./works.js";

const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const names = { building:"Bâtiment", pier:"Jetée", coast:"Trait de côte" };
const length = (p: LocalPoint[]) => p.slice(1).reduce((s,[x,z],i) => s + Math.hypot(x-p[i][0],z-p[i][1]),0);

export function SiteStudio({ frame, opened, back }: { frame: Frame; opened?: OpenSite; back: () => void }) {
  const { client } = useSpatialStudio();
  const original = opened?.dossier.etude;
  const [title, setTitle] = useState(original?.titre ?? "Djen Djen");
  const [revision, setRevision] = useState(opened?.revision);
  const [saving, setSaving] = useState(false);
  const [site, setSite] = useState<SiteContext>();
  const [pick, setPick] = useState<Inspection | null>(null);
  const [coast, setCoast] = useState(true);
  const [built, setBuilt] = useState(true);
  const [tool, setTool] = useState<Tool>("select");
  const [points, setPoints] = useState<LocalPoint[]>(original?.axe ?? []);
  const [error, setError] = useState("");
  const [failure, setFailure] = useState("");
  const [file, setFile] = useState<SiteTerrain | undefined>(opened?.preview);
  const [survey, setSurvey] = useState(original?.declaration ?? false);
  const [xy, setXY] = useState<Attachment | null>(original?.controle_xy ?? null);
  const [check, setCheck] = useState<CheckXY | null>(opened?.planimetrie ?? null);
  const [campaigns, setCampaigns] = useState(original?.campagnes);
  const [inventory, setInventory] = useState<CampaignIndex | null>(opened?.inventaire ?? null);
  const [stationId, setStationId] = useState<string>();
  const station = inventory?.stations.find(s => s.id === stationId && s.dans_emprise);
  const [project, setProject] = useState(original?.projet);
  const [editing, setEditing] = useState(!!original?.projet);
  const [active, setActive] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [gridSize,setGridSize] = useState<number|null>(null);
  const [baseline, setBaseline] = useState({ title, points, file, survey, xy, campaigns, project });
  const dirty = title !== baseline.title || points !== baseline.points || file !== baseline.file ||
    survey !== baseline.survey || xy !== baseline.xy || campaigns !== baseline.campaigns || project !== baseline.project;
  const [reading, setReading] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof siteScene> | null>(null);
  const pending = useRef<AbortController | null>(null);
  const rejected = !!check?.hors_tolerance || !!file?.reference.controle?.hors_tolerance;
  const terrain = survey && !rejected ? file : undefined;
  const design = useMemo(() => site && project ? {
    titre:"Géométrie", frame, edition:site.edition, satellite:site.satellite, axe:[],
    terrain:file?.source ?? null, declaration:survey, controle_xy:xy, projet:project,
  } : undefined,[site, frame, file, survey, xy, project]);
  const [preview, setPreview] = useState<{ request:SiteStudy; models?:WorkModel[]; problem?:string }>();
  const current = preview && preview.request === design ? preview : undefined;
  const models = current?.models;
  const resolutions = editing && !hidden ? models?.[active]?.controles : undefined;
  const grid = resolutions?.find(r=>r.nx===gridSize);
  const plane = !terrain && preview?.models ? preview.request.projet?.plan_zh_m ?? null : null;
  const issue = current?.problem ?? "";
  useEffect(() => {
    if (!design) { setPreview(undefined); return; }
    if (design.projet.ouvrages.some(w=>![w.crete_zh_m,w.largeur_m,w.gauche_h_v,w.droite_h_v,
      w.porosite,w.masse_volumique_kg_m3,...w.axe.flat()].every(Number.isFinite)) ||
      (design.projet.plan_zh_m!==null && !Number.isFinite(design.projet.plan_zh_m))) {
      setPreview({request:design,problem:"Une valeur numérique est manquante."});
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await client.buildWorks(design,controller.signal);
        if (!controller.signal.aborted) setPreview({request:design,models:result});
      } catch (e) {
        if (!controller.signal.aborted) setPreview({request:design,problem:e instanceof Error ? e.message : "Calcul géométrique refusé."});
      }
    },250);
    return () => { clearTimeout(timer); controller.abort(); };
  },[client,design]);
  const markSlice = useCallback((slice:Slice) => scene.current?.works.slice(hidden ? [] : slice),[hidden]);
  const add = useCallback((p: LocalPoint) => setPoints(prev => {
    const last = prev.at(-1);
    if (prev.length >= 4096 || (last && last[0] === p[0] && last[1] === p[1])) return prev;
    return [...prev,p];
  }), []);
  const samples = useMemo(() => {
    if (!site) return [];
    return section({
      width: frame.width, height: frame.height,
      nx: terrain?.reference.nx ?? site.grid,
      nz: terrain?.reference.nz ?? site.grid,
      level: i => Math.fround(terrain ? terrain.cotes_zh_m[i] : plane ?? site.surface[i][2]),
    }, points);
  }, [site, terrain, plane, frame, points]);
  const mark = useCallback((p: SectionPoint | null) => scene.current?.mark(p), []);
  const selected = site && pick?.id != null ? site.objects[pick.id] : null;
  const coordinates = pick && worldPoint(frame,pick.point);
  const ref = file?.reference;
  const blocked = !site || reading || saving || rejected || !title.trim() || (!!project && !models);
  const leave = () => {
    if (!dirty || window.confirm("Quitter le site sans enregistrer les modifications ?")) back();
  };

  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  useEffect(() => {
    const controller = new AbortController();
    client.prepareSite(frame, controller.signal).then(data => {
      if (original && (original.edition !== data.edition || original.satellite !== data.satellite)) {
        setFailure("Édition du fond différente de la révision.");
        return;
      }
      if (!controller.signal.aborted) setSite(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailure("Contexte indisponible. Vérifier la couverture et la version du moteur LEM.");
    });
    return () => { controller.abort(); pending.current?.abort(); };
  }, [client, frame, original]);

  useLayoutEffect(() => {
    if (!site || !host.current || failure) return;
    const fail = () => setFailure("Vue 3D indisponible. Vérifier WebGL et les données locales.");
    try { scene.current = siteScene(host.current, site, terrain, setPick, add, fail, plane); }
    catch (e) { console.error(e); fail(); }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [site, terrain, failure, add, plane]);

  useEffect(() => {
    scene.current?.works.replace(project, hidden ? undefined : models, active);
  },[site, terrain, plane, models, project, hidden, active]);

  useEffect(() => {
    scene.current?.works.resolution(models,active,grid?.nx ?? null);
  },[site, terrain, plane, models, active, hidden, grid]);

  useEffect(() => {
    scene.current?.update(tool, points, pick, coast, built, samples);
  }, [site, terrain, tool, points, pick, coast, built, samples]);

  useEffect(() => {
    scene.current?.locate(station?.local ?? null);
  }, [site, terrain, plane, station]);

  const study = (context: SiteContext): SiteStudy => ({
    titre: title, frame, edition: context.edition, satellite: context.satellite, axe: points,
    terrain: file?.source ?? null, declaration: survey, controle_xy: xy,
    campagnes: campaigns, projet:project,
  });

  const persist = async (copy: boolean) => {
    if (blocked || !site) return;
    setSaving(true);
    setError("");
    try {
      const key = await client.saveSite(study(site), copy ? undefined : revision);
      setRevision(key);
      setBaseline({ title, points, file, survey, xy, campaigns, project });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally { setSaving(false); }
  };

  const load = async (input: File, kind: "csv" | "zh" | "xy" | "stations" = "csv") => {
    if (!site || reading || saving) return;
    setError("");
    setReading(true);
    const controller = new AbortController();
    pending.current = controller;
    try {
      if (input.size > 4 * 1024 * 1024) throw Error("Taille maximale : 4 Mio.");
      const texte = new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(await input.arrayBuffer());
      if (controller.signal.aborted) return;
      const attachment = { nom:input.name, texte };
      if (kind === "stations") {
        const result = await client.inspectCampaigns({ ...study(site), projet:undefined, campagnes: attachment }, controller.signal);
        if (controller.signal.aborted) return;
        setInventory(result);
        setStationId(undefined);
        setCampaigns(attachment);
        return;
      }
      if (kind === "xy") {
        const result = await client.checkSite({ ...study(site), projet:undefined, controle_xy: attachment }, controller.signal);
        if (controller.signal.aborted || !result) return;
        setXY(attachment);
        setCheck(result);
        setPick(null);
        if (result.hors_tolerance) setSurvey(false);
        return;
      }
      const source = kind === "zh" && file ? { ...file.source, controle: attachment } : attachment;
      const data = await client.inspectTerrain(source, controller.signal);
      if (controller.signal.aborted) return;
      const r = data.reference;
      if (Math.abs(r.largeur_m-frame.width)>1e-6 || Math.abs(r.longueur_m-frame.height)>1e-6) {
        throw Error("Grille de " + fmt(r.largeur_m) + " × " + fmt(r.longueur_m) + " m : dimensions différentes de l’emprise. Aucun étirement.");
      }
      if (kind === "csv") {
        setXY(null);
        setCheck(null);
        setSurvey(false);
      } else if (r.controle?.hors_tolerance) setSurvey(false);
      setPick(null);
      setFile({ ...data, source });
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Import refusé.");
    } finally {
      if (!controller.signal.aborted) setReading(false);
    }
  };
  const importCheck = (kind: "xy" | "zh", label: string, href: string) => (
    <div className="site-control">
      <label className="site-file"><Upload size={14} />{label}
        <input aria-label={label} type="file" accept=".json" disabled={reading || saving || !site}
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) void load(f, kind);
            e.target.value = "";
          }} />
      </label>
      <a href={href} title={"Modèle " + label} aria-label={"Modèle " + label}
        download={"controle-" + kind + ".json"}><Download size={16} /></a>
    </div>
  );
  const save = async () => {
    if (!site) return;
    const base = toGeoJson(pilot, frame);
    const axis = {
      type:"Feature", properties: {
        role:"axe_propose", longueur_plane_m:length(points), hydraulique:false,
        satellite:site.satellite, grille_declaree_sha256:terrain?.reference.sha256,
      },
      geometry:{type:"LineString", coordinates:points.map(p => worldPoint(frame,p))},
    };
    try {
      const features = [...base.features, ...(points.length>=2 ? [axis] : [])];
      const designs = project?.ouvrages.map(({axe,...spec})=>({
        type:"Feature", properties:{role:"axe_ouvrage",...spec, hydraulique:false, plan_zh_m:project.plan_zh_m,
          grille_declaree_sha256:terrain?.reference.sha256},
        geometry:{type:"LineString",coordinates:axe.map(p=>worldPoint(frame,p))},
      })) ?? [];
      await writeExportFile("djendjen-axe.geojson", JSON.stringify({ ...base, features:[...features,...designs] }), "geojson");
    } catch { setError("Export impossible."); }
  };
  const report = async () => {
    if (!project || !models || !site) return;
    try {
      const ouvrages = project.ouvrages.map((work,i) => {
        const {longueur_m,emprise_m2,volume_m3,volume_solide_m3,masse_t}=models[i];
        return {...work,longueur_m,emprise_m2,volume_m3,volume_solide_m3,masse_t,
          controle_geometrique_hors_solveur:models[i].controles?.map(({echantillons,...bilan})=>bilan)};
      });
      await writeExportFile("metre-ouvrages.json",JSON.stringify({
        titre:title,revision:dirty ? null : revision ?? null,frame,edition:site.edition, hydraulique:false,
        statut:"Géométrie exploratoire 1:1, matériau homogène, sans avis de dimensionnement",
        plan_hypothetique_zh_m:project.plan_zh_m, leve_sha256:terrain?.reference.sha256, ouvrages,
        volume_brut_total_m3:models.reduce((s,m)=>s+m.volume_m3,0),
        masse_seche_totale_t:models.reduce((s,m)=>s+m.masse_t,0),
      },null,2),"json");
    } catch { setError("Export du métré impossible."); }
  };

  return (
    <div className="atlas" data-testid="site-studio">
      <header className="atlas-head">
        <button onClick={leave} disabled={saving}><ArrowLeft />Atlas</button>
        <span className="atlas-brand">Studio 1:1</span>
        <input className="site-name" aria-label="Nom du site" maxLength={100} value={title}
          onChange={e => setTitle(e.target.value)} />
        <span className="site-version" role="status" title={revision?.sha256}>
          {saving ? "Enregistrement…" : (revision ? "R" + revision.numero : "Nouveau") + (dirty ? " · modifié" : revision ? " · enregistré" : "")}
        </span>
        <button onClick={() => void save()} disabled={(!project && points.length<2) || (!!project && !models)}><Download />Exporter l’axe</button>
        {revision && <button title="Créer une copie" aria-label="Créer une copie" disabled={blocked}
          onClick={() => void persist(true)}><Copy /></button>}
        <button className="atlas-cta" onClick={() => void persist(false)} disabled={blocked || (!!revision && !dirty)}>
          <Save />{revision ? "Enregistrer la révision" : "Enregistrer le site"}
        </button>
      </header>
      <div className="atlas-stage">
        <section className="atlas-map site-viewport" aria-label="Site géographique de Djen Djen">
          <div ref={host} className="site-host" data-testid="site-scene" />
          {failure || !site ? <p className="site-state" role="status">{failure || "Préparation du domaine par le moteur LEM…"}</p> :
            <div className="atlas-switch">
              <button title="Perspective" aria-label="Perspective" onClick={() => scene.current?.fit("perspective")}><Box /></button>
              <button title="Vue du dessus" aria-label="Vue du dessus" onClick={() => scene.current?.fit("plan")}><Map /></button>
              <button aria-pressed={tool==="select"} onClick={() => setTool("select")}><MousePointer2 />Inspecter</button>
              <button aria-pressed={tool==="draw"} onClick={() => { setTool("draw"); setPick(null); }}><Route />Tracer un axe</button>
              <button title="Annuler le dernier point" aria-label="Annuler le dernier point" disabled={!points.length}
                onClick={() => setPoints(p => p.slice(0,-1))}><Undo2 /></button>
            </div>}
          {resolutions?.length && resolutions.every(r=>r.echantillons) ? <div className="work-views">
            <div role="group" aria-label="Représentation des ouvrages">
              <button aria-pressed={!grid} onClick={()=>setGridSize(null)}>Projet</button>
              {resolutions.map(r=><button key={r.nx} aria-pressed={grid===r}
                title={"Grille "+r.nx+" × "+r.nz+" · pas "+fmt(r.dx_m)+" × "+fmt(r.dz_m)+" m"}
                onClick={()=>setGridSize(r.nx)}>{r.nx}×{r.nz}</button>)}
            </div>
            {grid && <span>Grille géométrique · hors solveur{!grid.noeuds ? " · ouvrage actif absent" :
              grid.contact ? " · passage à vérifier" : ""}</span>}
          </div> : null}
          <div className="atlas-source">{terrain ? "Cotes déclarées · m ZH" :
            "Sentinel-2 · 26/06/2025 · 10 m"+(plane!==null ? " · Fond hypothétique · "+fmt(plane)+" m ZH" : "")}</div>
          {station && <button className="site-location" title="Masquer la position" onClick={() => setStationId(undefined)}>
            <span />{station.id} · position en plan<X />
          </button>}
          <div className="atlas-credit">
            <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>
            <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a>
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
            {!terrain && plane===null && <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Mapzen</a>}
          </div>
        </section>
        <aside className="atlas-panel">
          <div className="work-tabs">
            <button aria-pressed={!editing} onClick={()=>setEditing(false)}>Site et levé</button>
            <button aria-pressed={editing} onClick={()=>setEditing(true)}>Ouvrages{project ? " · "+project.ouvrages.length : ""}</button>
          </div>
          {editing ? <WorkEditor project={project} models={models} index={active} points={points}
            problem={issue} survey={!!terrain} unplaced={!!file && !terrain} select={setActive}
            change={next=>{setProject(next); setPick(null);}} hidden={hidden} toggle={()=>setHidden(!hidden)}
            mark={markSlice} focus={()=>scene.current?.focusWork(active)} report={()=>void report()}
            create={next=>{
              setActive(next.ouvrages.length-1);
              setProject(next); setPoints([]); setTool("select"); setHidden(false); setPick(null);
            }}/>
          : <div className="atlas-fields">
            <section>
              <div className="atlas-row"><h2>Emprise WGS84</h2><span>{fmt(frame.bearing)}° nord vrai</span></div>
              <div className="site-value">{fmt(frame.width)} × {fmt(frame.height)} m</div>
              <div className="atlas-note">{frame.center.lat.toFixed(6)}° N · {frame.center.lon.toFixed(6)}° E</div>
            </section>
            <section>
              <h2>Couches du site</h2>
              <div className="atlas-note">{terrain ? "Grille locale · repère déclaré" : plane!==null ? "Plan hypothétique" : "Relief terrestre indicatif · Mapzen"}</div>
              <label className="site-layer"><input type="checkbox" checked={coast} onChange={() => { setCoast(!coast); setPick(null); }} />Trait de côte OSM</label>
              <label className="site-layer"><input type="checkbox" disabled={survey || plane!==null} checked={built && !survey && plane===null} onChange={() => { setBuilt(!built); setPick(null); }} />Bâti et jetées OSM</label>
              {site && !survey && plane===null && <div className="atlas-note">{site.objects.filter(f=>f.kind==="building").length} empreintes · {site.objects.filter(f=>f.kind==="pier").length} jetées · hauteurs indicatives</div>}
              {pick && coordinates && <div className="site-inspect" data-testid="site-pick">
                <div className="atlas-row"><b>{selected ? names[selected.kind] : "Point du site"}</b>
                  <button onClick={()=>setPick(null)} aria-label="Fermer la sélection"><X /></button>
                </div>
                <div>{coordinates[1].toFixed(6)}° N · {coordinates[0].toFixed(6)}° E</div>
                <div>X {fmt(pick.point[0])} · Z {fmt(pick.point[1])} m</div>
                {terrain && <div>Cote du maillage 3D : {fmt(pick.level)} m ZH</div>}
                {terrain && <div>Source : X {fmt(terrain.reference.centre_x_m + pick.point[0])} · Z {fmt(terrain.reference.centre_z_m + pick.point[1])} m</div>}
                {selected && <div>{selected.kind==="coast" ? "Longueur dans la zone" : "Contour extérieur"} : {fmt(selected.kind==="coast" ? selected.rings.reduce((s,r)=>s+length(r),0) : length(selected.rings[0]))} m</div>}
                {selected?.height != null && <div>Hauteur de rendu : {selected.height} m</div>}
              </div>}
            </section>
            <section>
              <h2>Axe proposé</h2>
              <div className="atlas-row"><span>{points.length} sommet(s)</span><strong data-testid="axis-length">{fmt(length(points))} m</strong></div>
              {points.length > 0 && <div className="atlas-note">Dernier point · X {fmt(points.at(-1)![0])} · Z {fmt(points.at(-1)![1])} m</div>}
              {points.length >= 4096 && <div className="atlas-warning">Limite de 4 096 sommets atteinte.</div>}
              {!samples && <div className="atlas-warning">Plus de 32 000 intersections : tracé 3D et coupe suspendus.</div>}
              {terrain && samples && samples.length > 1 && <SiteSection samples={samples} mark={mark} />}
              {points.length>=2 && <button className="work-create" onClick={()=>setEditing(true)}>Configurer un ouvrage</button>}
            </section>
            <section>
              <h2>Levé du laboratoire</h2>
              <label className="site-file"><Upload size={15} />{reading ? "Inspection…" : "Importer une grille CSV"}
                <input aria-label="Grille du site" type="file" accept=".csv" disabled={reading || saving || !site} onChange={e=>{
                  const f=e.target.files?.[0]; if (f) void load(f);
                  e.target.value="";
                }} />
              </label>
              {ref && file && <>
                <div className="site-inspect">{ref.nom} · {ref.nx} × {ref.nz}<br />
                  Cotes : {fmt(ref.min_zh_m)} à {fmt(ref.max_zh_m)} m ZH<br />
                  Centre source : X {fmt(ref.centre_x_m)} · Z {fmt(ref.centre_z_m)} m
                </div>
                <label className="site-layer"><input type="checkbox" checked={survey} disabled={reading || rejected} onChange={() => {
                  if (!survey && project && project.plan_zh_m!==null) {
                    if (!window.confirm("Remplacer le plan hypothétique par ce levé pour tous les ouvrages ?")) return;
                    setProject({...project,plan_zh_m:null});
                  }
                  setSurvey(!survey);setPick(null);
                }} />
                  Je confirme le même centre et les axes de l’emprise (+X droite, +Z bas), cotes en m ZH</label>
                {importCheck("zh", "Contrôle des cotes ZH", modeleControle(ref.sha256))}
                <ControleTerrain site={file} />
                {importCheck("xy", "Témoins XY et WGS84", xyTemplate(ref.sha256))}
                {check && <details className="site-check">
                  <summary className={check.hors_tolerance ? "revision-alert" : ""}>
                    XY · {check.hors_tolerance ? check.hors_tolerance + " hors tolérance" : "Écarts dans la tolérance"}
                    {" · Max. "}{check.max_m.toLocaleString("fr-FR",{maximumFractionDigits:6})} m
                  </summary>
                  <div>{xy?.nom} · {check.origine_controles}</div>
                  <div>Tolérance {check.tolerance_m} m · RMSE {check.rmse_m.toFixed(6)} m</div>
                  <div className="site-check-scroll">
                    <table aria-label="Écarts planimétriques en mètres">
                      <thead><tr><th>Point</th><th>ΔX (m)</th><th>ΔZ (m)</th><th>Écart (m)</th></tr></thead>
                      <tbody>{check.ecarts.map(p => <tr key={p.id} className={p.distance_m > check.tolerance_m ? "revision-alert" : ""}>
                        <th>{p.id}</th><td>{p.dx_m.toFixed(6)}</td><td>{p.dz_m.toFixed(6)}</td><td>{p.distance_m.toFixed(6)}</td>
                      </tr>)}</tbody>
                    </table>
                  </div>
                </details>}
              </>}
            </section>
            <section>
              <div className="atlas-row">
                <h2>Campagnes en mer</h2>
                {campaigns && <button aria-label="Retirer les campagnes" title="Retirer les campagnes" disabled={reading || saving}
                  onClick={() => { setCampaigns(undefined); setInventory(null); setStationId(undefined); setError(""); }}><X /></button>}
              </div>
              <label className="site-file"><Upload size={15} />{campaigns ? "Remplacer l’inventaire" : "Importer les stations JSON"}
                <input aria-label="Campagnes en mer" type="file" accept=".json" disabled={reading || saving || !site}
                  onChange={e => {
                    const f=e.target.files?.[0]; if (f) void load(f, "stations");
                    e.target.value="";
                  }} />
              </label>
              {campaigns && inventory ? <>
                <div className="site-inspect">{campaigns.nom} · {inventory.stations.length} station(s)</div>
                <SiteCampaigns inventory={inventory} selected={stationId} select={setStationId} />
              </> : <div className="atlas-note">Houle · Niveaux · ADCP fixe</div>}
            </section>
          </div>}
          <footer>
            {!editing && issue && <div className="atlas-warning">{issue}</div>}
            {error && <div role="alert" className="atlas-warning">{error}</div>}
            <div className="atlas-row"><Focus size={16} /><b>Calcul hydraulique bloqué</b></div>
            <div className="atlas-note">{rejected ? "Hors tolérance · enregistrement bloqué" :
              survey ? "Repère déclaré, non certifié" : "Sans bathymétrie rattachée"} · aucun forçage</div>
          </footer>
        </aside>
      </div>
    </div>
  );
}
