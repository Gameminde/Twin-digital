import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Box, Copy, Download, Focus, Map, MousePointer2, Route, Save, Undo2, Upload, X, Waves, FolderOpen,
  Plus, Minus, PenTool, ScanLine, Ruler, Layers3, Compass, FileChartColumn, MapPinned, ChevronsLeft, ChevronsRight, RotateCcw } from "lucide-react";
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
import { exampleProject, proposeWork, quantities, type Profile, type Workspace } from "./workshop.js";
import type { Slice, WorkModel, Works } from "./works.js";

const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const names = { building:"Bâtiment", pier:"Jetée", coast:"Trait de côte" };
const length = (p: LocalPoint[]) => p.slice(1).reduce((s,[x,z],i) => s + Math.hypot(x-p[i][0],z-p[i][1]),0);

export function SiteStudio({ frame, opened, back, example }: { frame: Frame; opened?: OpenSite; back: (history?:boolean) => void; example:boolean }) {
  const { client } = useSpatialStudio();
  const original = opened?.dossier.etude;
  const [title, setTitle] = useState(example ? "Digue expérimentale" : original?.titre ?? "Djen Djen");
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
  const [attempt,setAttempt]=useState(0);
  const [file, setFile] = useState<SiteTerrain | undefined>(opened?.preview);
  const [survey, setSurvey] = useState(original?.declaration ?? false);
  const [xy, setXY] = useState<Attachment | null>(original?.controle_xy ?? null);
  const [check, setCheck] = useState<CheckXY | null>(opened?.planimetrie ?? null);
  const [campaigns, setCampaigns] = useState(original?.campagnes);
  const [inventory, setInventory] = useState<CampaignIndex | null>(opened?.inventaire ?? null);
  const [stationId, setStationId] = useState<string>();
  const station = inventory?.stations.find(s => s.id === stationId && s.dans_emprise);
  const [project, setProject] = useState(example ? exampleProject : original?.projet);
  const [draftLevel,setDraftLevel]=useState("");
  const [profile,setProfile]=useState<Profile>("digue");
  const [stage,setStage]=useState<Workspace>(project?"design":"site");
  const [view,setView]=useState<"plan"|"perspective">("perspective");
  const [immersive,setImmersive]=useState(false);
  const [water,setWater]=useState(example);
  const [level,setLevel]=useState("0");
  const autoFrame=useRef(!!project);
  const [reference,setReference]=useState<ReturnType<typeof quantities>>();
  const [previous,setPrevious]=useState<{project?:Works;active:number;points:LocalPoint[]}>();
  const editing=stage!=="site";
  const [active, setActive] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [gridSize,setGridSize] = useState<number|null>(null);
  const [baseline, setBaseline] = useState({ title, points, file, survey, xy, campaigns, project });
  const dirty = title !== baseline.title || (points !== baseline.points && !!(points.length || baseline.points.length)) || file !== baseline.file ||
    survey !== baseline.survey || xy !== baseline.xy || campaigns !== baseline.campaigns || project !== baseline.project;
  const [reading, setReading] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof siteScene> | null>(null);
  const pending = useRef<AbortController | null>(null);
  const rejected = !!check?.hors_tolerance || !!file?.reference.controle?.hors_tolerance;
  const terrain = survey && !rejected ? file : undefined;
  const draft = useMemo(()=>tool==="draw" && (!file || terrain)
    ? proposeWork(project,profile,points,!!terrain,draftLevel) : undefined,
    [tool,file,terrain,project,profile,points,draftLevel]);
  const shown = draft ?? project;
  const design = useMemo(() => site && shown ? {
    titre:"Géométrie", frame, edition:site.edition, satellite:site.satellite, axe:[],
    terrain:file?.source ?? null, declaration:survey, controle_xy:xy, projet:shown,
  } : undefined,[site, frame, file, survey, xy, shown]);
  const [preview, setPreview] = useState<{ request:SiteStudy; models?:WorkModel[]; problem?:string }>();
  const current = preview && preview.request === design ? preview : undefined;
  // Draft geometry is display-only. Committing the same object reuses its validated mesh.
  const models = draft ? undefined : current?.models;
  const candidate = draft ? current?.models?.at(-1) : undefined;
  const shownIndex = draft ? draft.ouvrages.length-1 : active;
  const resolutions = stage==='check' && !hidden ? models?.[active]?.controles : undefined;
  const grid = resolutions?.find(r=>r.nx===gridSize);
  const proposedLevel=shown?.plan_zh_m;
  const plane = !terrain && proposedLevel!=null && Number.isFinite(proposedLevel) && Math.abs(proposedLevel)<=200
    ? proposedLevel : example ? exampleProject.plan_zh_m : null;
  const flat=plane!==null;
  const work=project?.ouvrages[active];
  const selectWork=useCallback((index:number)=>{
    setStage("design");setTool("select");setActive(index);setPick(null);setHidden(false);
  },[]);
  const editingRef=useRef({project,points,active});
  editingRef.current={project,points,active};
  const moveVertex=useCallback((vertex:number,position:LocalPoint)=>{
    const snapshot=editingRef.current;
    if(!snapshot.project) return;
    setPrevious(snapshot);
    setProject({...snapshot.project,ouvrages:snapshot.project.ouvrages.map((w,i)=>i!==snapshot.active ? w :
      {...w,axe:w.axe.map((p,j)=>j===vertex ? position : p)})});
  },[]);
  const edit=(next?:Works)=>{
    setPrevious({project,points,active});
    setProject(next);
    setPick(null);
    if(!next) {setTool("select");setStage("design");}
  };
  const undo=()=>{
    if(!previous) return;
    setProject(previous.project);
    setPoints(previous.points);
    setActive(previous.active);
    setStage("design");
    setTool(previous.points.length ? "draw":"select");
    setHidden(false);
    if (previous.points.length) {setView("plan");scene.current?.fit("plan");}
    setPrevious(undefined);
  };
  useEffect(()=>{
    if(models && !reference) setReference(quantities(models));
  },[models,reference]);
  const issue = current?.problem ?? "";
  useEffect(()=>{ if (failure) setImmersive(false); },[failure]);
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
  const blocked = !site || reading || saving || rejected || !title.trim() || !!draft || (!!project && !models);
  const leave = (history=false) => {
    if (!dirty || window.confirm("Quitter le site sans enregistrer les modifications ?")) back(history);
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
  }, [client, frame, original, attempt]);

  useLayoutEffect(() => {
    if (!site || !host.current || failure) return;
    const fail = () => setFailure("Vue 3D indisponible. Vérifier WebGL et les données locales.");
    try { scene.current = siteScene(host.current, site, terrain, setPick, add, fail, flat, example, selectWork, moveVertex); }
    catch (e) { console.error(e); fail(); }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [site, terrain, failure, add, flat, example, selectWork, moveVertex]);

  useLayoutEffect(()=>{
    if(plane!==null) scene.current?.setBed(plane);
  },[site,terrain,plane]);
  useEffect(()=>{
    scene.current?.fit(view);
    if(work && stage==="design" && tool!=="draw") autoFrame.current=true;
  },[site,terrain,flat]);
  useEffect(()=>{
    scene.current?.reference(water && level!=="" && Number.isFinite(Number(level)) && (!!terrain || plane!==null),Number(level));
  },[site,terrain,plane,water,level]);
  useEffect(()=>{
    if (tool==="reshape" && work && !hidden && Number.isFinite(work.crete_zh_m) && work.axe.flat().every(Number.isFinite)) {
      scene.current?.handles(work.axe,work.crete_zh_m);
    } else scene.current?.handles([],0);
  },[tool,work,hidden,site,terrain,plane]);

  useEffect(() => {
    scene.current?.works.replace(shown, hidden ? undefined : current?.models, shownIndex);
    if(models && !hidden && autoFrame.current && scene.current) {
      autoFrame.current=false;
      scene.current.fit(view);
      scene.current.focusWork(active);
    }
  },[site, terrain, plane, models, shown, current, shownIndex, hidden, active]);

  useEffect(()=>{
    const show=work && editing && !hidden && stage==="design" && models && tool!=="draw";
    scene.current?.dimensions(show ? work.axe : [],show ? work.crete_zh_m : 0);
  },[site,terrain,plane,work,stage,hidden,models,tool,editing]);

  useEffect(() => {
    scene.current?.works.resolution(models,active,grid?.nx ?? null);
  },[site, terrain, plane, models, active, hidden, grid]);

  useEffect(() => {
    scene.current?.update(tool, points, pick, coast, built, samples);
  }, [site, terrain, plane, tool, points, pick, coast, built, samples]);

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
        setReference(undefined);
        setPrevious(undefined);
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
      const total=quantities(models);
      await writeExportFile("metre-ouvrages.json",JSON.stringify({
        titre:title,exemple_synthetique:example,revision:dirty ? null : revision ?? null,frame:example ? {width:frame.width,height:frame.height} : frame,edition:site.edition, hydraulique:false,
        statut:"Géométrie exploratoire 1:1, matériau homogène, sans avis de dimensionnement",
        plan_hypothetique_zh_m:project.plan_zh_m, leve_sha256:terrain?.reference.sha256, ouvrages,
        volume_brut_total_m3:total.volume, masse_seche_totale_t:total.mass,
        emprise_totale_m2:total.area, volume_solide_total_m3:total.solid, longueur_totale_m:total.length,
      },null,2),"json");
    } catch { setError("Export du métré impossible."); }
  };

  const go=(next:Workspace)=>{
    setStage(next);setImmersive(false);
    setTool("select");
    if(next==="check"){setHidden(false);setGridSize(64);}
    if(next==="design" && !project && points.length) setTool("draw");
    if(next==="site") {setView("plan");scene.current?.fit("plan");}
  };
  const fit=(v:"plan"|"perspective")=>{
    setView(v);scene.current?.fit(v);
    if(work && !hidden && stage!=="site" && tool!=="draw") scene.current?.focusWork(active);
  };
  const draw=()=>{
    setPick(null);setStage("design");setTool("draw");setImmersive(false);setHidden(false);
    setView("plan");scene.current?.fit("plan");
  };
  const guide= tool==="draw" ? points.length<2 ? points.length ? "Placer le deuxième point" : "Placer le premier point" :
    points.length>128 ? "Axe trop long · 128 sommets maximum" :
    project?.ouvrages.length===12 ? "Limite de 12 ouvrages" :
    file && !terrain ? "Confirmer le repère du levé" :
    issue ? "Tracé à corriger" : candidate ? "Aperçu · "+draft?.ouvrages.at(-1)?.nom :
    draft ? "Calcul de l’aperçu" : "Définir le fond ou importer un levé" :
    tool==="reshape" ? "Déplacement des sommets" : stage==="check" ? "Contrôle géométrique" : stage==="results" ? "Bilan des ouvrages" :
    stage==="design" ? work?.nom || "Nouvel ouvrage" : "Emprise de travail";
  const stages = [
    ["site","Site et levé",MapPinned],["design","Conception",PenTool],["check","Vérification",ScanLine],["results","Métré",FileChartColumn],
  ] as const;
  const hasDatum=!!terrain || plane!==null;
  const canReview=!!models && !!work;
  return (
    <div className={"atlas lab"+(immersive && !failure?" wide":"")} data-testid="site-studio">
      <header className="atlas-head">
        <span className="atlas-brand"><Waves/>LEM <b>Studio</b></span>
        <button aria-label="Atlas" title="Atlas du littoral" onClick={()=>leave()} disabled={saving}><Map/>Atlas</button>
        {example ? <strong className="example-label">Exemple 1:1</strong> :
          <input className="site-name" aria-label="Nom du site" maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/>}
        <nav aria-label="Étapes de l’étude">
          {stages.map(([key,label,Icon])=><button key={key} aria-pressed={stage===key} onClick={()=>example && key==="site"?leave():go(key)}
            disabled={(key==="check"||key==="results")&&!canReview} title={key==="site" && example ? "Choisir un site dans l’Atlas" : label}>
            <Icon/>{label}</button>)}
        </nav>
        {example ? <>
          <button onClick={()=>leave(true)} title="Sites enregistrés" aria-label="Sites enregistrés"><FolderOpen/></button>
          <button className="atlas-cta" onClick={()=>leave()}><Plus/>Nouvelle étude</button>
        </> : <>
          <span className="site-version" role="status" title={revision?.sha256}>
            {saving ? "Enregistrement…" : (revision ? "R" + revision.numero : "Nouveau") + (dirty ? " · modifié" : revision ? " · enregistré" : "")}
          </span>
          <button onClick={()=>void save()} title="Exporter l’axe" aria-label="Exporter l’axe" disabled={(!project && points.length<2) || (!!project && !models)}><Download/></button>
          {revision && <button title="Créer une copie" aria-label="Créer une copie" disabled={blocked} onClick={()=>void persist(true)}><Copy/></button>}
          <button className="atlas-cta" onClick={()=>void persist(false)} disabled={blocked || (!!revision && !dirty)}>
            <Save/>{revision ? "Enregistrer la révision" : "Enregistrer le site"}
          </button></>}
      </header>
      <div className="atlas-stage">
        <section className="atlas-map site-viewport" aria-label={example?"Atelier 3D synthétique":"Site géographique de Djen Djen"}>
          <div ref={host} className="site-host" data-testid="site-scene"/>
          <div className="scene-caption" aria-live="polite">
            <small>{example?"ATELIER SYNTHÉTIQUE":title}</small>
            <h1>{guide}</h1>
            <div>{tool==="draw" ? fmt(length(points))+" m · "+points.length+" pts" : work && stage!=="site" && models ?
              "Axe "+fmt(models[active].longueur_m)+" m · Crête "+fmt(work.crete_zh_m)+" m ZH" :
              fmt(frame.width)+" × "+fmt(frame.height)+" m"}</div>
          </div>
          {failure || !site ? <p className="site-state" role="status">{failure || "Préparation du site…"}</p> :
          <>
            <div className="view-tools">
              <div role="group" aria-label="Caméra">
                <button aria-label="Perspective" title="Perspective" aria-pressed={view==="perspective"} onClick={()=>fit("perspective")}><Box/>3D</button>
                <button aria-label="Vue du dessus" title="Vue du dessus" aria-pressed={view==="plan"} onClick={()=>fit("plan")}><Map/>Plan</button>
              </div>
              <button aria-label={immersive?"Afficher le panneau":"Masquer le panneau"} title={immersive?"Afficher le panneau":"Masquer le panneau"}
                onClick={()=>setImmersive(!immersive)}>{immersive?<ChevronsLeft/>:<ChevronsRight/>}</button>
            </div>
            <div className="tool-rail">
              <button title="Inspecter" aria-label="Inspecter" aria-pressed={tool==="select"} onClick={()=>{setTool("select");if(!example && !work) go("site");}}><MousePointer2/></button>
              <button title="Tracer un axe" aria-label="Tracer un axe" aria-pressed={tool==="draw"} onClick={draw}><Route/></button>
              <button title="Déplacer les sommets" aria-label="Déplacer les sommets" disabled={!work || hidden} aria-pressed={tool==="reshape"}
                onClick={()=>{go("design");setTool("reshape");fit("plan");}}><PenTool/></button>
              <button title="Annuler le dernier point" aria-label="Annuler le dernier point" disabled={!points.length} onClick={()=>setPoints(p=>p.slice(0,-1))}><Undo2/></button>
              <hr/>
              <button title="Zoom avant" aria-label="Zoom avant" onClick={()=>scene.current?.zoom(1.25)}><Plus/></button>
              <button title="Zoom arrière" aria-label="Zoom arrière" onClick={()=>scene.current?.zoom(0.8)}><Minus/></button>
              <button title="Voir toute l’emprise" aria-label="Voir toute l’emprise" onClick={()=>scene.current?.fit(view)}><Focus/></button>
            </div>
            <div className="scene-dock">
              {stage==="check" && resolutions ? <div className="work-views" role="group" aria-label="Représentation des ouvrages">
                <button aria-pressed={!grid} onClick={()=>setGridSize(null)}>Projet</button>
                {resolutions.map(r=><button key={r.nx} aria-pressed={grid===r} onClick={()=>setGridSize(r.nx)}>{r.nx}×{r.nz}</button>)}
              </div> : <>
                {hasDatum && <div className="level-tools">
                  <button title="Plan d’eau de référence, hors simulation" aria-pressed={water} onClick={()=>setWater(!water)}><Waves/>Plan d’eau</button>
                  {water && <><input type="number" aria-label="Niveau visuel (m ZH)" step="0.25" value={level} onChange={e=>setLevel(e.target.value)}/><span>m ZH</span></>}
                </div>}
                {tool==="draw" && <button onClick={()=>{setPoints([]);setTool("select");}}><X/>Effacer le tracé</button>}
                {tool==="reshape" && <button onClick={()=>setTool("select")}>Terminer l’édition</button>}
                {tool==="select" && !!work && <button onClick={draw}><Plus/>{points.length?"Reprendre le tracé":"Tracer un ouvrage"}</button>}
              </>}
            </div>
          </>}
          {pick && editing && <div className="grid-status" role="status">
            X {fmt(pick.point[0])} · Z {fmt(pick.point[1])} m{hasDatum && " · Fond "+fmt(pick.level)+" m ZH"}
            <button aria-label="Fermer la sélection" title="Fermer la sélection" onClick={()=>setPick(null)}><X/></button>
          </div>}
          {grid && !pick && <div className="grid-status">Grille géométrique · hors solveur{!grid.noeuds ? " · ouvrage actif absent" :
              grid.contact ? " · passage à vérifier" : ""}</div>}
          {station && <button className="site-location" title="Masquer la position" onClick={() => setStationId(undefined)}>
            <span/>{station.id} · position en plan<X/>
          </button>}
        </section>
        <aside className="atlas-panel" key={stage}>
          {failure ? <div className="atlas-fields"><section>
            <h2>Atelier indisponible</h2>
            <button className="atlas-cta" onClick={()=>{
              setSite(undefined);setFailure("");setAttempt(n=>n+1);setImmersive(false);
            }}><RotateCcw/>Réessayer</button>
            <button className="work-create" onClick={()=>leave()} disabled={saving}><Map/>Retour à l’Atlas</button>
          </section></div> : editing ? <WorkEditor project={project} models={models} index={active} points={points}
            draft={draft} candidate={candidate} level={draftLevel} setLevel={setDraftLevel}
            profile={profile} setProfile={setProfile} waterLevel={water && level!=="" && hasDatum ? Number(level) : undefined}
            stage={stage} go={go} drawing={tool==="draw"} draw={draw} cancel={()=>setTool("select")}
            baseline={reference} example={example} undo={undo} canUndo={!!previous}
            problem={issue} survey={!!terrain} unplaced={!!file && !terrain}
            select={i=>{setActive(i);scene.current?.focusWork(i);}} change={edit}
            hidden={hidden} toggle={()=>{setTool("select");setHidden(!hidden);}}
            mark={markSlice} focus={()=>scene.current?.focusWork(active)} report={()=>void report()}
            create={next=>{
              autoFrame.current=true;
              edit(next);setActive(next.ouvrages.length-1);
              setPoints([]);setTool("select");setHidden(false);setView("perspective");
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
                    setPrevious(undefined);setReference(undefined);setProject({...project,plan_zh_m:null});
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
          {!failure && <footer>
            {!editing && issue && <div className="atlas-warning">{issue}</div>}
            {error && <div role="alert" className="atlas-warning">{error}</div>}
            {rejected && <div className="atlas-warning">Hors tolérance · enregistrement bloqué</div>}
            {stage==="site" && <button className="atlas-cta" onClick={()=>work?go("design"):draw()} disabled={!site || !!failure}>
              {work?"Revenir à l’ouvrage":points.length>=2?"Configurer un ouvrage":"Commencer le tracé"} <ArrowRight/></button>}
            {stage==="design" && tool!=="draw" && work && <button className="atlas-cta" disabled={!canReview} onClick={()=>go("check")}>Vérifier la géométrie <ArrowRight/></button>}
            {stage==="check" && <button className="atlas-cta" disabled={!canReview} onClick={()=>go("results")}>Voir le métré <ArrowRight/></button>}
            {stage==="results" && <button onClick={()=>go("design")}><PenTool/>Modifier le projet</button>}
          </footer>}
        </aside>
      </div>
      <div className="studio-status">
        <span><Layers3/>{terrain ? "Cotes déclarées · m ZH" : plane!==null ? "Fond hypothétique · "+fmt(plane)+" m ZH" : "Sentinel-2 · 26/06/2025 · 10 m"}</span>
        <span><Ruler/>{fmt(frame.width)} × {fmt(frame.height)} m</span>
        {!example && <span><Compass/>{frame.bearing}° N</span>}
        <span>Géométrie · hors simulation</span>
        {example ? <button onClick={()=>{
          if(dirty && !window.confirm("Réinitialiser l’exemple et abandonner les modifications ?")) return;
          setProject(exampleProject);setPrevious(undefined);setPoints([]);setActive(0);setHidden(false);
          setLevel("0");setWater(true);go("design");fit("perspective");autoFrame.current=project!==exampleProject;
        }}><RotateCcw/>Réinitialiser l’exemple</button> :
        <div className="atlas-credit">
          <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>
          <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
          {!terrain && plane===null && <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Mapzen</a>}
        </div>}
      </div>
    </div>
  );
}
