import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Box, Download, Focus, Map, MousePointer2, Route, Undo2, Upload, X } from "lucide-react";
import type { ApercuTerrainDto } from "@sbg-ops/types";
import { writeExportFile } from "../../lib/tauriBridge.js";
import { useSpatialStudio } from "../useSpatialStudioState.js";
import { pilot, toGeoJson, worldPoint, type Frame, type LocalPoint, type SiteContext } from "./atlas.js";
import { siteScene, type Inspection, type Tool } from "./siteScene.js";

const fmt = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const names = { building:"Bâtiment", pier:"Jetée", coast:"Trait de côte" };
const length = (p: LocalPoint[]) => p.slice(1).reduce((s,[x,z],i) => s + Math.hypot(x-p[i][0],z-p[i][1]),0);

export function SiteStudio({ frame, back }: { frame: Frame; back: () => void }) {
  const { client } = useSpatialStudio();
  const [site, setSite] = useState<SiteContext>();
  const [pick, setPick] = useState<Inspection | null>(null);
  const [coast, setCoast] = useState(true);
  const [built, setBuilt] = useState(true);
  const [tool, setTool] = useState<Tool>("select");
  const [points, setPoints] = useState<LocalPoint[]>([]);
  const [error, setError] = useState("");
  const [failure, setFailure] = useState("");
  const [file, setFile] = useState<ApercuTerrainDto>();
  const [survey, setSurvey] = useState(false);
  const [reading, setReading] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof siteScene> | null>(null);
  const pending = useRef<AbortController | null>(null);
  const terrain = survey ? file : undefined;
  const add = useCallback((p: LocalPoint) => setPoints(prev => [...prev,p]), []);
  const selected = site && pick?.id != null ? site.objects[pick.id] : null;
  const coordinates = pick && worldPoint(frame,pick.point);
  const ref = file?.reference;
  const leave = () => {
    if (!points.length || window.confirm("Quitter le site et perdre le tracé en mémoire ?")) back();
  };

  useEffect(() => {
    const controller = new AbortController();
    client.prepareSite(frame, controller.signal).then(data => {
      if (!controller.signal.aborted) setSite(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailure("Contexte indisponible. Vérifier la couverture et la version du moteur LEM.");
    });
    return () => { controller.abort(); pending.current?.abort(); };
  }, [client, frame]);

  useEffect(() => {
    if (!site || !host.current || failure) return;
    const fail = () => setFailure("Vue 3D indisponible. Vérifier WebGL et les données locales.");
    try { scene.current = siteScene(host.current, site, terrain, setPick, add, fail); }
    catch (e) { console.error(e); fail(); }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [site, terrain, failure, add]);

  useEffect(() => {
    scene.current?.update(tool, points, pick, coast, built);
  }, [site, terrain, tool, points, pick, coast, built]);

  const load = async (input: File) => {
    setError("");
    setSurvey(false);
    setFile(undefined);
    setReading(true);
    const controller = new AbortController();
    pending.current = controller;
    try {
      if (input.size > 4 * 1024 * 1024) throw Error("Taille maximale : 4 Mio.");
      const texte = new TextDecoder("utf-8", {fatal:true}).decode(await input.arrayBuffer());
      if (controller.signal.aborted) return;
      const data = await client.inspectTerrain({ nom:input.name, texte }, controller.signal);
      const r = data.reference;
      if (Math.abs(r.largeur_m-frame.width)>1e-6 || Math.abs(r.longueur_m-frame.height)>1e-6) {
        throw Error("Grille de " + fmt(r.largeur_m) + " × " + fmt(r.longueur_m) + " m : dimensions différentes de l’emprise. Aucun étirement.");
      }
      setFile(data);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Import refusé.");
    } finally {
      if (!controller.signal.aborted) setReading(false);
    }
  };
  const save = async () => {
    if (!site || points.length < 2) return;
    const base = toGeoJson(pilot, frame);
    const axis = {
      type:"Feature", properties: {
        role:"axe_propose", longueur_plane_m:length(points), hydraulique:false,
        satellite:site.satellite, grille_declaree_sha256:terrain?.reference.sha256,
      },
      geometry:{type:"LineString", coordinates:points.map(p => worldPoint(frame,p))},
    };
    try {
      await writeExportFile("djendjen-axe.geojson", JSON.stringify({ ...base, features:[...base.features,axis] }), "geojson");
    } catch { setError("Export impossible."); }
  };

  return (
    <div className="atlas" data-testid="site-studio">
      <header className="atlas-head">
        <button onClick={leave}><ArrowLeft />Atlas</button>
        <span className="atlas-brand">Djen Djen</span>
        <span className="atlas-title">Studio 1:1 <span>/</span> Implantation</span>
        <button onClick={() => void save()} disabled={points.length<2}><Download />Exporter l’axe</button>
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
          <div className="atlas-source">{terrain ? "Cotes déclarées · m ZH" : "Copernicus Sentinel-2 modifié · 26/06/2025 · 10 m"}</div>
          <div className="atlas-credit">
            <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>
            <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a>
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
            {!terrain && <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Mapzen</a>}
          </div>
        </section>
        <aside className="atlas-panel">
          <div className="atlas-fields">
            <section>
              <div className="atlas-row"><h2>Emprise WGS84</h2><span>{fmt(frame.bearing)}° nord vrai</span></div>
              <div className="site-value">{fmt(frame.width)} × {fmt(frame.height)} m</div>
              <div className="atlas-note">{frame.center.lat.toFixed(6)}° N · {frame.center.lon.toFixed(6)}° E</div>
            </section>
            <section>
              <h2>Couches du site</h2>
              <div className="atlas-note">{terrain ? "Grille locale · repère déclaré" : "Relief terrestre indicatif · Mapzen"}</div>
              <label className="site-layer"><input type="checkbox" checked={coast} onChange={() => { setCoast(!coast); setPick(null); }} />Trait de côte OSM</label>
              <label className="site-layer"><input type="checkbox" disabled={survey} checked={built && !survey} onChange={() => { setBuilt(!built); setPick(null); }} />Bâti et jetées OSM</label>
              {site && !survey && <div className="atlas-note">{site.objects.filter(f=>f.kind==="building").length} empreintes · {site.objects.filter(f=>f.kind==="pier").length} jetées · hauteurs indicatives</div>}
              {pick && coordinates && <div className="site-inspect" data-testid="site-pick">
                <div className="atlas-row"><b>{selected ? names[selected.kind] : "Point du site"}</b>
                  <button onClick={()=>setPick(null)} aria-label="Fermer la sélection"><X /></button>
                </div>
                <div>{coordinates[1].toFixed(6)}° N · {coordinates[0].toFixed(6)}° E</div>
                <div>X {fmt(pick.point[0])} · Z {fmt(pick.point[1])} m</div>
                {terrain && <div>Cote du maillage 3D : {fmt(pick.level)} m ZH</div>}
                {selected && <div>{selected.kind==="coast" ? "Longueur dans la zone" : "Contour extérieur"} : {fmt(selected.kind==="coast" ? selected.rings.reduce((s,r)=>s+length(r),0) : length(selected.rings[0]))} m</div>}
                {selected?.height != null && <div>Hauteur de rendu : {selected.height} m</div>}
              </div>}
            </section>
            <section>
              <h2>Axe proposé</h2>
              <div className="atlas-row"><span>{points.length} sommet(s)</span><strong data-testid="axis-length">{fmt(length(points))} m</strong></div>
              {points.length > 0 && <div className="atlas-note">Dernier point · X {fmt(points.at(-1)![0])} · Z {fmt(points.at(-1)![1])} m</div>}
            </section>
            <section>
              <h2>Levé du laboratoire</h2>
              <label className="site-file"><Upload size={15} />{reading ? "Inspection…" : "Importer une grille CSV"}
                <input aria-label="Grille du site" type="file" accept=".csv" disabled={reading || !site} onChange={e=>{
                  const f=e.target.files?.[0]; if (f) void load(f);
                  e.target.value="";
                }} />
              </label>
              {ref && <>
                <div className="site-inspect">{ref.nom} · {ref.nx} × {ref.nz}<br />
                  Cotes : {fmt(ref.min_zh_m)} à {fmt(ref.max_zh_m)} m ZH<br />
                  Centre source : X {fmt(ref.centre_x_m)} · Z {fmt(ref.centre_z_m)} m
                </div>
                <label className="site-layer"><input type="checkbox" checked={survey} onChange={() => {setSurvey(!survey);setPick(null);}} />
                  Je confirme le même centre et les axes de l’emprise (+X droite, +Z bas), cotes en m ZH</label>
              </>}
              {error && <div role="alert" className="atlas-warning">{error}</div>}
            </section>
          </div>
          <footer>
            <div className="atlas-row"><Focus size={16} /><b>Calcul hydraulique bloqué</b></div>
            <div className="atlas-note">{survey ? "Rattachement déclaré, non vérifié" : "Sans bathymétrie rattachée"} · aucun forçage</div>
          </footer>
        </aside>
      </div>
    </div>
  );
}
