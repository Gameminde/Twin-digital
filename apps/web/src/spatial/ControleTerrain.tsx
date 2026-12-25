import { useState } from "react";
import type { SiteTerrain } from "./domain2dCatalog.js";

const format = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 6 });
const metres = (n: number) => format.format(n);

// Bind to this exact CSV, but leave expected dimensions and measurements independent.
export function modeleControle(sha256: string) {
  const point = (id: string) => ({ id, x_m: null, z_m: null, cote_zh_m: null });
  const fiche = {
    schema: 1, leve_sha256: sha256, source: "", date_leve: "AAAA-MM-JJ",
    repere_horizontal: "", rattachement_zh: "", origine_controles: "",
    emprise: { x_min_m: null, x_max_m: null, z_min_m: null, z_max_m: null, nx: null, nz: null },
    tolerance_m: null, profil: [point("P1"), point("P2"), point("P3")], temoins: [point("T1")],
  };
  return "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(fiche, null, 2));
}

export function ControleTerrain({ site }: { site: SiteTerrain }) {
  const [expanded, setExpanded] = useState(false);
  const bilan = site.reference.controle;
  if (!bilan) return null;
  const refus = bilan.hors_tolerance > 0;
  return (
    <details className="site-check" onToggle={e => setExpanded(e.currentTarget.open)}>
      <summary data-testid="check-summary" className={refus ? "revision-alert" : ""}>
        <strong>{refus ? bilan.hors_tolerance + " hors tolérance" : "Écarts dans la tolérance"}</strong>
        {" · "}Max. {metres(bilan.max_abs_m)} m sur {bilan.id_max} · Limite {metres(bilan.tolerance_m)} m
      </summary>
      {expanded && <>
        <div className="site-filename" title={bilan.sha256}>{bilan.nom} · {bilan.sha256.slice(0, 8)}</div>
        <div>{bilan.source} · {bilan.date_leve} · {bilan.repere_horizontal} · {bilan.rattachement_zh}</div>
        <div>Contrôles : {bilan.origine_controles}</div>
        <div className="site-facts">
          <span>Coupe : {bilan.nb_profil} · Témoins : {bilan.nb_temoins}</span>
          <span>Biais : {metres(bilan.biais_m)} m</span>
          <span>Erreur quadratique moyenne (racine) : {metres(bilan.rmse_m)} m</span>
        </div>
        <div className="site-check-scroll">
          <table aria-label="Contrôles du terrain initial">
            <thead><tr><th>Point</th><th>X (m)</th><th>Z (m)</th><th>Réf. (m ZH)</th>
              <th>Grille (m ZH)</th><th>Grille − réf. (m)</th></tr></thead>
            <tbody>{site.ecarts?.map((p, i) => (
              <tr key={p.id} className={p.hors_tolerance ? "revision-alert" : ""}>
                <th scope="row">{i < bilan.nb_profil ? "Coupe" : "Témoin"} · {p.id}</th>
                <td>{metres(p.x_m)}</td><td>{metres(p.z_m)}</td>
                <td>{metres(p.cote_zh_m)}</td><td>{metres(p.grille_zh_m)}</td>
                <td>{metres(p.ecart_m)}{p.hors_tolerance && " (hors limite)"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </>}
    </details>
  );
}
