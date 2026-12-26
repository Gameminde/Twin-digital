import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair, Focus, Minus, Plus, LocateFixed, Satellite } from "lucide-react";
import { catalog, footprint, limits, stations, type Frame, type Position, type Station } from "./atlas.js";

export type Mode = "littoral" | "reperes" | "emprise";
const modes: Record<Mode, string> = { littoral: "Littoral", reperes: "Repères", emprise: "Emprise" };
const ll = (p: Position) => L.latLng(p.lat, p.lon);
const position = ({ lat, lng }: L.LatLng) => ({ lat, lon: lng });
const sheets = catalog.sheets.map(s => {
  const { south, west, north, east } = limits(s);
  return { ...s, bounds: L.latLngBounds([south, west], [north, east]) };
});

type Props = {
  station: Station;
  frame: Frame;
  select: (s: Station) => void;
  move: (p: Position) => void;
};

export function AtlasMap({ station, frame, select, move }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLSpanElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [mode, setMode] = useState<Mode>("emprise");
  const [reset, setReset] = useState(0);
  const [placing, setPlacing] = useState(false);
  const [detail, setDetail] = useState("");
  const [missing, setMissing] = useState(false);
  const [imagery, setImagery] = useState(true);
  const satellite = useRef<L.ImageOverlay | null>(null);
  const latest = useRef(frame);
  latest.current = frame;

  useEffect(() => {
    const el = host.current!;
    const map = L.map(el, {
      attributionControl: false, zoomControl: false, minZoom: 6, maxZoom: 16,
      maxBounds: sheets[0].bounds, maxBoundsViscosity: 1, zoomSnap: 0.25, zoomAnimation: false, fadeAnimation: false,
    });
    mapRef.current = map;
    satellite.current = L.imageOverlay("/atlas/djendjen-s2.png", sheets.find(s => s.id === "port")!.bounds, {
      zIndex: 15, alt: "Sentinel-2 · Djen Djen · 26 juin 2025",
    }).on("error", () => setMissing(true));
    const layers = sheets.map(s => L.imageOverlay("/atlas/" + s.id + ".webp", s.bounds, {
      zIndex: s.z, alt: "Repérage cartographique : " + s.id,
    }).on("error", () => setMissing(true)));
    const redraw = () => {
      const z = map.getZoom();
      const visible = map.getBounds();
      let level = "Régional";
      sheets.forEach((s,i) => {
        const on = (s.z === 8 || z >= s.z - 2) && s.bounds.intersects(visible);
        if (on) {
          if (!map.hasLayer(layers[i])) layers[i].addTo(map);
          if (s.bounds.contains(map.getCenter())) level = s.z === 14 ? "Port" : s.z === 12 ? "Local" : "Régional";
        } else layers[i].remove();
      });
      setDetail(level);
    };
    map.on("moveend", redraw);
    map.on("mousemove", e => {
      if (cursor.current) cursor.current.textContent = e.latlng.lat.toFixed(5) + "°  /  " + e.latlng.lng.toFixed(5) + "°";
    });
    L.control.scale({ imperial: false, maxWidth: 115 }).addTo(map);
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(el);
    return () => {
      observer.disconnect();
      map.remove();
      satellite.current = null;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const image = satellite.current!;
    if (imagery && detail === "Port" && mode === "emprise") image.addTo(mapRef.current!);
    else image.remove();
    return () => { image.remove(); };
  }, [imagery, detail, mode]);

  useEffect(() => {
    const map = mapRef.current!;
    const focus = () => {
      const f = latest.current;
      if (mode === "littoral") {
        map.fitBounds([[35.0, -2.25],[37.3, 8.75]], { padding: [24, 48], animate: false });
      } else if (mode === "reperes") {
        map.fitBounds(L.latLngBounds([ll(station.anchor), ll(station.wave), ll(f.center), ll(station.port ?? station.anchor)]),
          { padding: [110, 100], maxZoom: 13, animate: false });
      } else {
        map.fitBounds(L.latLngBounds(footprint(f).map(ll)), { padding: [105, 112], maxZoom: station.port ? 15 : 14, animate: false });
      }
    };
    focus();
    setPlacing(false);
  }, [mode, reset, station]);

  useEffect(() => {
    const map = mapRef.current!;
    const group = L.layerGroup().addTo(map);
    const pin = (p: Position, text: string, style: string, offset: [number, number], onPick?: () => void) => {
      const marker = L.marker(ll(p), {
        title: text, keyboard: !!onPick, interactive: !!onPick,
        icon: L.divIcon({ className: "atlas-pin " + style, iconSize: [14,14] }),
      }).addTo(group);
      marker.bindTooltip(text, {
        permanent: true, interactive: !!onPick, direction: "center", offset, className: "atlas-tag " + style, opacity: 1,
      });
      if (onPick) marker.on("click", onPick);
    };
    if (mode === "littoral") {
      const offsets: Record<string, [number,number]> = {
        arzew: [0, -25], benihaoua: [-35, 30], larhat: [0,-30],
        bouismail: [43, 30], alger: [30, -28], djendjen: [0,-26],
      };
      for (const site of stations) pin(site.port ?? site.anchor, site.name, "port", offsets[site.id], () => select(site));
    } else {
      const corners = footprint(frame).map(ll);
      const outline = L.polygon(corners, {
        weight: 2, color: "#ffda70", dashArray: "8 4", fillOpacity: 0.08,
        fillColor: "#ffda70", interactive: false,
      }).addTo(group);
      if (mode === "emprise") {
        for (const point of corners) L.circleMarker(point, {
          color: "#172b30", fillColor: "#ffdf78", fillOpacity: 1, radius: 4, weight: 1.5, interactive: false,
        }).addTo(group);
        const center = L.marker(ll(frame.center), {
          draggable: true, title: "Centre de l’emprise", icon: L.divIcon({ className: "atlas-origin", iconSize: [22,22] }),
        }).addTo(group);
        center.on("drag", () => outline.setLatLngs(footprint({ ...frame, center: position(center.getLatLng()) }).map(ll)));
        center.on("dragend", () => move(position(center.getLatLng())));
        if (!map.getBounds().contains(ll(frame.center))) map.panTo(ll(frame.center), { animate: false });
      } else {
        L.polyline([ll(station.anchor), ll(station.wave)], {
          color: "#eaf5fb", weight: 1.5, dashArray: "4 6", interactive: false,
        }).addTo(group);
        pin(station.anchor, "Catalogue", "anchor", [0, 26]);
        pin(station.wave, "Copernicus", "wave", [0,-26]);
        if (station.port) pin(station.port, "Port indicatif", "port", [0,26]);
      }
    }
    return () => { group.remove(); };
  }, [station, frame, mode, select, move]);

  useEffect(() => {
    if (!placing) return;
    const map = mapRef.current!;
    const pick = (e: L.LeafletMouseEvent) => {
      move(position(e.latlng));
      setPlacing(false);
      setMode("emprise");
    };
    const cancel = (e: KeyboardEvent) => { if (e.key === "Escape") setPlacing(false); };
    map.on("click", pick);
    window.addEventListener("keydown", cancel);
    return () => { map.off("click", pick); window.removeEventListener("keydown", cancel); };
  }, [placing, move]);

  const frameView = (value: Mode) => {
    setMode(value);
    setReset(i => i + 1);
  };
  return (
    <section className="atlas-map" aria-label="Carte du littoral algérien">
      <div className={"atlas-leaflet" + (placing ? " placing" : "")} ref={host} data-testid="atlas-map" />
      <div className="atlas-switch">
        {(Object.keys(modes) as Mode[]).map(id =>
          <button type="button" key={id} aria-pressed={mode === id} onClick={() => frameView(id)}>{modes[id]}</button>)}
        {detail === "Port" && mode === "emprise" && <button aria-pressed={imagery} title="Sentinel-2 · 26 juin 2025" onClick={() => setImagery(v => !v)}>
          <Satellite />Satellite
        </button>}
      </div>
      <div className="atlas-nav">
        <div className="atlas-north" aria-label="Nord géographique">N<span /></div>
        <button title="Zoom avant" aria-label="Zoom avant" onClick={() => mapRef.current?.zoomIn()}><Plus /></button>
        <button title="Zoom arrière" aria-label="Zoom arrière" onClick={() => mapRef.current?.zoomOut()}><Minus /></button>
        <button title="Recadrer la vue" aria-label="Recadrer la vue" onClick={() => frameView(mode)}><Focus /></button>
        <button title="Placer le centre sur la carte" aria-label="Placer le centre sur la carte" aria-pressed={placing}
          onClick={() => setPlacing(p => !p)}><Crosshair /></button>
      </div>
      <div className="atlas-source">
        {missing ? <strong role="alert">Fond indisponible</strong> : <><LocateFixed size={14} />
          {imagery && detail === "Port" && mode === "emprise" ? "Copernicus Sentinel-2 modifié · 26/06/2025" : "Fond " + detail.toLowerCase()}</>}
        <span ref={cursor}>WGS84</span>
      </div>
      <div className="atlas-credit">
        <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a>
        <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
        <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Relief Mapzen</a>
      </div>
    </section>
  );
}
