import { useEffect, useRef, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import type { SpatialRevisionRef } from "@sbg-ops/types";
import { useSpatialStudio } from "../useSpatialStudioState.js";
import type { OpenSite, SiteIndex } from "./siteArchive.js";
import type { Frame } from "./atlas.js";

const date = new Intl.DateTimeFormat("fr-FR", {dateStyle:"short", timeStyle:"short"});
const metres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });

function sameFrame(a: Frame, b: Frame) {
  return a.center.lat === b.center.lat && a.center.lon === b.center.lon &&
    a.width === b.width && a.height === b.height && a.bearing === b.bearing;
}

export function SiteHistory({ frame, close, restore }: {
  frame: Frame; close: () => void; restore: (site: OpenSite) => void;
}) {
  const { client } = useSpatialStudio();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [index, setIndex] = useState<SiteIndex>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [match, setMatch] = useState(false);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    const controller = new AbortController();
    pending.current = controller;
    client.listSites(controller.signal).then(value => {
      if (!controller.signal.aborted) setIndex(value);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Dossiers inaccessibles. Vérifier le moteur local et sa version.");
    });
    return () => { controller.abort(); modal.close(); };
  }, [client]);

  const open = async (revision: SpatialRevisionRef) => {
    const signal = pending.current!.signal;
    setError("");
    setBusy(true);
    try {
      const record = await client.openSite(revision, signal);
      const source = record.dossier.etude.terrain;
      const preview = source ? { ...await client.inspectTerrain(source, signal), source } : undefined;
      if (preview?.reference.sha256 !== record.dossier.terrain?.sha256 ||
          preview?.reference.controle?.sha256 !== record.dossier.terrain?.controle?.sha256) {
        throw Error("Levé ou fiche de contrôle différents de la révision.");
      }
      if (!signal.aborted) restore({ ...record, preview });
    } catch (e) {
      if (!signal.aborted) {
        setError(e instanceof Error ? e.message : "Échec de la relecture du site.");
        setBusy(false);
      }
    }
  };
  const rows = index?.revisions.filter(r => {
    if (match && !sameFrame(frame, r.frame)) return false;
    const check = r.terrain?.controle;
    return [r.titre, r.terrain?.nom, r.campagnes, check?.source, check?.date_leve, r.revision.etude_id]
      .join(" ").toLowerCase().includes(filter.trim().toLowerCase());
  });
  return (
    <dialog className="site-history" ref={dialog} aria-label="Sites enregistrés" onCancel={close}>
      <div className="atlas-row">
        <h2>Sites enregistrés · Djen Djen</h2>
        <button aria-label="Fermer les sites" onClick={close}><X /></button>
      </div>
      <div className="atlas-row site-search">
        <input aria-label="Rechercher un site" placeholder="Nom, levé, source, date…" type="search"
          value={filter} onChange={e => setFilter(e.target.value)} />
        <label className="site-layer"><input type="checkbox" checked={match}
          onChange={e => setMatch(e.target.checked)} />Même emprise</label>
      </div>
      {error && <div role="alert" className="atlas-warning">{error}</div>}
      {!!index?.illisibles && <div className="atlas-warning">{index.illisibles} révision(s) illisible(s)</div>}
      <div className="site-list">
        {(!rows || !rows.length || busy) && !error &&
          <p role="status">{!rows || busy ? "Lecture en cours…" : "Aucune révision trouvée."}</p>}
        {rows?.map(({ revision, titre, frame: f, terrain: t, sommets, cree_ms, declaration, controle_xy, campagnes, ouvrages }) =>
          <button key={revision.sha256} disabled={busy} onClick={() => void open(revision)}
            className="site-entry" title={revision.etude_id}>
            <span><strong>{titre} · R{revision.numero}</strong>
              <small>{date.format(cree_ms)} · {revision.etude_id.slice(0,8)} · {sommets} sommet(s)</small>
              <small>{f.width} × {f.height} m · {f.bearing}° · {f.center.lat}° N, {f.center.lon}° E</small>
              {campagnes && <small>Campagnes : {campagnes}</small>}
              {!!ouvrages && <small>{ouvrages} ouvrage(s)</small>}
            </span>
            <span>{t ? <>
              <b>{t.nom} · {t.nx} × {t.nz}</b>
              <small>{t.controle ? t.controle.source + " · " + t.controle.date_leve : "Source et date non documentées"}</small>
              <small>Pas : {metres.format(t.largeur_m/(t.nx-1))} × {metres.format(t.longueur_m/(t.nz-1))} m</small>
              <small>{declaration ? "Repère déclaré" : "Grille non placée"} · {controle_xy ? "XY contrôlé" : "Sans contrôle XY"} · {t.controle ? "Cotes contrôlées" : "Sans contrôle ZH"}</small>
            </> : "Sans levé"}</span>
            <ChevronRight />
          </button>)}
      </div>
    </dialog>
  );
}
