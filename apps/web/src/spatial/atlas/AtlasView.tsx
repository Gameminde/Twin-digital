import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { ArrowRight, Box, Download, FolderOpen, MapPin, RotateCcw, Waves, X } from "lucide-react";
import { exampleFrame } from "./workshop.js";
import { writeExportFile } from "../../lib/tauriBridge.js";
import {
  catalog, distanceKm, footprint, initialFrame, pilot, stations, toGeoJson, validateFrame, withinSheet,
  type Frame, type Position, type Station,
} from "./atlas.js";
import "./atlas.css";
import type { OpenSite } from "./siteArchive.js";
import { SiteHistory } from "./SiteHistory.js";

const AtlasMap = lazy(() => import("./AtlasMap.js").then(module => ({ default: module.AtlasMap })));
const SiteStudio = lazy(() => import("./SiteStudio.js").then(module => ({ default: module.SiteStudio })));
const pilotSheet = catalog.sheets.find(s => s.id === "port")!;
const number = (value: number, digits: number) => value.toLocaleString("fr-FR", {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
});
const coords = ({ lat, lon }: Position) =>
  number(lat,5) + "° N · " + number(Math.abs(lon),5) + (lon < 0 ? "° O" : "° E");

const draftFrom = (f: Frame) => ({
  lat: f.center.lat.toFixed(6), lon: f.center.lon.toFixed(6),
  width: String(f.width), height: String(f.height), bearing: String(f.bearing),
});
type Draft = ReturnType<typeof draftFrom>;
const parse = (s: string) => /^-?(?:\d+|\d*[.,]\d+)$/.test(s.trim()) ? Number(s.replace(",", ".")) : NaN;
const parseDraft = (d: Draft): Frame => ({
  center: { lat: parse(d.lat), lon: parse(d.lon) }, width: parse(d.width), height: parse(d.height), bearing: parse(d.bearing),
});

interface Props {
  openProject: () => void;
  openHistory: () => void;
  back?: () => void;
}

export function AtlasView({ openProject, openHistory, back }: Props) {
  const [station, setStation] = useState(pilot);
  const [frames, setFrames] = useState<Record<string, Frame>>({});
  const [draft, setDraft] = useState(() => draftFrom(initialFrame(pilot)));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [mapKey, setMapKey] = useState(0);
  const [studio, setStudio] = useState(false);
  const [example,setExample]=useState(!back);
  const [history, setHistory] = useState(false);
  const [opened, setOpened] = useState<OpenSite>();
  const frame = useMemo(() => frames[station.id] ?? initialFrame(station), [frames, station]);
  const covered = station.id === pilot.id && withinSheet(footprint(frame), pilotSheet);
  const error = validateFrame(parseDraft(draft));
  const update = useCallback((d: Draft) => {
    setDraft(d);
    setNotice("");
    const next = parseDraft(d);
    if (!validateFrame(next)) setFrames(prev => ({ ...prev, [station.id]: next }));
  }, [station]);
  const move = useCallback((p: Position) => {
    update({ ...draft, lat: p.lat.toFixed(6), lon: p.lon.toFixed(6) });
  }, [draft, update]);
  const select = useCallback((s: Station) => {
    setStation(s);
    setDraft(draftFrom(frames[s.id] ?? initialFrame(s)));
    setNotice("");
    setMapKey(k => k + 1);
  }, [frames]);
  const field = (id: keyof Draft, title: string) => (
    <label>{title}
      <input aria-label={title} value={draft[id]} inputMode="decimal" autoComplete="off"
        onChange={e => update({ ...draft, [id]: e.target.value })} />
    </label>
  );
  const save = async () => {
    if (error || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const content = JSON.stringify(toGeoJson(station, frame), null, 2);
      const result = await writeExportFile("emprise-" + station.id + ".geojson", content, "geojson");
      if (result.saved) setNotice(result.path ? "GeoJSON enregistré." : "Export GeoJSON lancé.");
    } catch {
      setNotice("Échec de l’export GeoJSON.");
    } finally {
      setBusy(false);
    }
  };

  if (studio || example) return (
    <Suspense fallback={<div className="atlas"><div className="atlas-wait">Ouverture du site…</div></div>}>
      <SiteStudio frame={example ? exampleFrame : frame} example={example} opened={opened}
        back={(history=false) => { setStudio(false); setExample(false); setOpened(undefined); setHistory(history); }} />
    </Suspense>
  );
  return (
    <div className="atlas atlas-browse" data-testid="coastal-atlas">
      <header className="atlas-head">
        <span className="atlas-brand"><Waves size={23} strokeWidth={2.4} />LEM Studio</span>
        <span className="atlas-title">Littoral algérien</span>
        <button onClick={()=>setExample(true)}><Box/>Atelier exemple</button>
        <button onClick={() => setHistory(true)}><FolderOpen />Sites enregistrés</button>
        <button onClick={openHistory} data-testid="atlas-revisions">Études et révisions</button>
        <button onClick={openProject} data-testid="atlas-project">Scénarios locaux</button>
        {back && <button title="Retour au projet actuel" aria-label="Retour au projet actuel" onClick={back}><X /></button>}
      </header>
      {history && <SiteHistory frame={frame} close={() => setHistory(false)} restore={record => {
        const saved = record.dossier.etude.frame;
        setStation(pilot);
        setFrames(prev => ({ ...prev, [pilot.id]: saved }));
        setDraft(draftFrom(saved));
        setNotice("");
        setOpened(record);
        setHistory(false);
        setStudio(true);
      }} />}
      <div className="atlas-stage">
        <Suspense fallback={<div className="atlas-wait" role="status">Lecture de la carte locale…</div>}>
          <AtlasMap key={mapKey} station={station} frame={frame} select={select} move={move} />
        </Suspense>
        <aside className="atlas-panel" aria-label="Préparation du site">
          <div className="atlas-fields">
            <section>
              <div className="atlas-row"><h2>Site d’étude</h2></div>
              <label className="atlas-site">
                <MapPin size={19} />
                <select value={station.id} aria-label="Site du catalogue" onChange={e => {
                  const s = stations.find(item => item.id === e.target.value);
                  if (s) select(s);
                }}>
                  {stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <div className="atlas-note">{covered ? "Site 3D · Sentinel-2 et géométries OSM" :
                station.id === pilot.id ? "Hors couverture 3D · Réinitialiser l’emprise" : "Carte seule · 3D disponible à Djen Djen"}</div>
            </section>
            <section>
              <div className="atlas-row">
                <h2>Emprise de travail</h2>
                <button title="Rétablir l’emprise initiale" aria-label="Rétablir l’emprise initiale" onClick={() => {
                  update(draftFrom(initialFrame(station)));
                  setMapKey(k => k + 1);
                }}><RotateCcw /></button>
              </div>
              <div className="atlas-grid">
                {field("lat", "Latitude (°)")}
                {field("lon", "Longitude (°)")}
                {field("width", "Largeur (m)")}
                {field("height", "Hauteur (m)")}
                {field("bearing", "Azimut du haut (°)")}
                <div className="atlas-area">Surface nominale<strong>{error ? "—" : number(frame.width * frame.height / 1e6, 3) + " km²"}</strong></div>
              </div>
              {error && <div role="alert" className="atlas-warning">{error} Dernier tracé valide conservé.</div>}
            </section>
            <section>
              <details><summary>Repères géographiques</summary>
              {station.port && <div className="atlas-point port"><b>Port indicatif</b><span>{coords(station.port)}</span></div>}
              <div className="atlas-point anchor"><b>Catalogue LEM</b><span>{coords(station.anchor)}</span></div>
              <div className="atlas-point wave" title={catalog.dataset}><b>Maille Copernicus</b><span>{coords(station.wave)}</span></div>
              <div className="atlas-row atlas-gap"><span>Centre → maille</span><b>{error ? "—" : number(distanceKm(frame.center,station.wave),2) + " km"}</b></div>
              {station.port && <div className="atlas-warning">Port et catalogue distants de {number(distanceKm(station.port,station.anchor),1)} km. Rattachement à vérifier.</div>}
              </details>
            </section>
          </div>
          <footer>
            {notice && <span role="status">{notice}</span>}
            <button disabled={busy || !!error} onClick={() => void save()}><Download />Exporter en GeoJSON</button>
            <button onClick={() => setStudio(true)} disabled={!covered || !!error} className="atlas-cta" aria-label="Ouvrir le site 3D">Ouvrir le site 3D <ArrowRight/></button>
          </footer>
        </aside>
      </div>
    </div>
  );
}
