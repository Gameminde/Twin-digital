import { useState } from "react";
import { ControleTerrain } from "./ControleTerrain.js";
import { coteLevee, type SpatialDomainProjectConfig } from "./domain2dCatalog";

export function TerrainProfile({ project, onChange }: {
  project: SpatialDomainProjectConfig;
  onChange: (patch: Partial<SpatialDomainProjectConfig>) => void;
}) {
  const [fraction, setFraction] = useState(0.5);
  const site = project.terrain;
  if (!site) return null;
  const ref = site.reference;
  const x = project.coupeXM;
  const lo = Math.min(ref.min_zh_m, project.niveauEauZhM) - 0.5;
  const hi = Math.max(ref.max_zh_m, project.niveauEauZhM) + 0.5;
  const py = (y: number) => 98 - 94 * (y - lo) / (hi - lo);
  const sample = (f: number) => coteLevee(site, x, (f - 0.5) * ref.longueur_m);
  const path = Array.from({ length: ref.nz }, (_, i) => {
    const t = i / (ref.nz - 1);
    return (i === 0 ? "M" : "L") + (t * 300) + " " + py(sample(t));
  }).join(" ");
  const niveau = py(project.niveauEauZhM);
  const cote = sample(fraction);
  const z = (fraction - 0.5) * ref.longueur_m;
  const f = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return (
    <section className="site-profile" data-testid="site-profile">
      <div className="port-control-label-row">
        <strong>Terrain initial</strong>
        <span className="port-verdict-pill is-warn">Non qualifié</span>
      </div>
      <div title={ref.sha256} className="site-filename">{ref.nom} · {ref.sha256.slice(0, 8)}</div>
      <div className="site-facts">
        <span>{f(ref.largeur_m)} × {f(ref.longueur_m)} m</span>
        <span>{ref.nx} × {ref.nz} nœuds</span>
      </div>
      <div className="port-control-label-row"><span>Coupe large / côte</span><strong>X = {f(x)} m</strong></div>
      <input type="range" aria-label="Abscisse X de la coupe" data-testid="site-x"
        min={-ref.largeur_m / 2} max={ref.largeur_m / 2} step="any" value={x}
        onChange={e => onChange({ coupeXM: Number(e.target.value) })} />
      <svg viewBox="0 0 300 102" role="img" aria-label="Coupe du terrain avant travaux, en mètres ZH"
        onPointerMove={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          setFraction(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
        }}>
        <rect x="0" y={niveau} width="300" height={102 - niveau} fill="#1a89b4" opacity=".20"/>
        <path d={path + " L300 102 H0 Z"} fill="#705c43"/>
        <path d={path} stroke="#efd39e" strokeWidth="1.7" fill="none"/>
        <path d={`M0 ${niveau} H300`} stroke="#58cddb" strokeDasharray="4 3"/>
        <path d={`M${300*fraction} 0 V102`} stroke="currentColor" opacity=".5"/>
        <circle cx={fraction * 300} cy={py(cote)} r="3.5" fill="#ffca66" stroke="#382d19"/>
      </svg>
      <div className="site-facts"><span>Z = {f(z)} m</span><b>{f(cote)} m ZH</b></div>
      <div className="site-facts">
        <span>Origine fichier</span>
        <span>{f(ref.centre_x_m)} ; {f(ref.centre_z_m)} m</span>
      </div>
      {ref.controle ? <ControleTerrain site={site} /> : <span className="site-filename">Sans contrôle indépendant</span>}
    </section>
  );
}
