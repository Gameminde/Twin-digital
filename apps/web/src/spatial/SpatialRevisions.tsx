import { useEffect, useRef, useState } from "react";
import { ArrowLeft, FilePlus2, FolderOpen, Save, X } from "lucide-react";
import type { SpatialRevisionRef, SpatialStudyIndex } from "@sbg-ops/types";
import { useSpatialStudio, useSpatialStudioV4 } from "./useSpatialStudioState.js";
import { createSpatialInput, inputSignature, restoreSpatialStudy } from "./spatialArchive.js";
import { LemEngineError } from "../lib/lemEngineClient.js";

export function SpatialRevisions({ back }: { back: () => void }) {
  const { client, actions, state } = useSpatialStudio();
  const v4 = useSpatialStudioV4();
  const project = state.spatialProject;
  const gauges = state.spatialWaveGauges ?? [];
  const archive = project.archive;
  const canSave = !state.awaitingFirstProject && state.sceneViewMode === "port_1_1" && !v4.flatbedBenchmark.active;
  const [index, setIndex] = useState<SpatialStudyIndex>();
  const [titre, setTitre] = useState(project.projectName);
  const [site, setSite] = useState(archive?.site_id ?? project.terrain?.reference.nom ?? "Site synthétique");
  const [variant, setVariant] = useState(archive?.variante ?? "État initial");
  const [threshold, setThreshold] = useState(archive?.seuil_hm0_m?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replacement, setReplacement] = useState<SpatialRevisionRef>();
  const pending = useRef<AbortController | null>(null);
  const close = () => actions.setProjectLauncherOpen(false);

  const failure = (err: unknown) => {
    setError(err instanceof LemEngineError && err.status === 0
      ? "Moteur local indisponible." : err instanceof Error ? err.message : "Étude indisponible.");
  };

  useEffect(() => {
    const controller = new AbortController();
    pending.current = controller;
    void client.listSpatialStudies(controller.signal).then(data => {
      if (!controller.signal.aborted) setIndex(data);
    }).catch(err => { if (!controller.signal.aborted) failure(err); });
    return () => controller.abort();
  }, [client]);

  async function save(copy: boolean) {
    const value = threshold.trim() === "" ? null : Number(threshold.replace(",", "."));
    if (value !== null && (!Number.isFinite(value) || value <= 0)) {
      setError("Le seuil Hm0 doit être positif ou laissé vide.");
      return;
    }
    const metadata = { titre: titre.trim(), site_id: site.trim(), variante: variant.trim(), seuil_hm0_m: value };
    setBusy(true);
    setError("");
    try {
      const input = createSpatialInput(project, gauges, metadata);
      const revision = await client.saveSpatialStudy(input, copy ? undefined : archive?.revision);
      if (pending.current?.signal.aborted) return;
      const updated = { ...project, projectName: metadata.titre };
      actions.updateSpatialProject({
        projectName: updated.projectName,
        archive: { ...metadata, revision, signature: inputSignature(updated, gauges) },
      });
      close();
    } catch (err) {
      failure(err);
    } finally {
      setBusy(false);
    }
  }

  async function open(revision: SpatialRevisionRef, confirmed = false) {
    if (!confirmed && !state.awaitingFirstProject && (
      !archive || archive.signature !== inputSignature(project, gauges) ||
      titre !== archive.titre || site !== archive.site_id || variant !== archive.variante ||
      threshold !== (archive.seuil_hm0_m?.toString() ?? "")
    )) {
      setReplacement(revision);
      return;
    }
    const signal = pending.current?.signal;
    setReplacement(undefined);
    setBusy(true);
    setError("");
    try {
      const restored = await restoreSpatialStudy(client, revision, signal);
      if (signal?.aborted) return;
      actions.applySpatialProjectPreset(restored.project.typeProjet, restored.project, restored.gauges);
      close();
    } catch (err) {
      if (!signal?.aborted) failure(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="port-launcher-backdrop" role="dialog" aria-modal="true" aria-label="Études enregistrées">
      <div className="port-launcher-card spatial-glass">
        <div className="port-launcher-head">
          <button className="port-icon-btn" title="Retour" aria-label="Retour" disabled={busy} onClick={back}>
            <ArrowLeft size={16} />
          </button>
          <div className="revision-heading">
            <span className="port-launcher-kicker">DOMAINE 3D · STOCKAGE LOCAL</span>
            <h1 className="port-launcher-title">Études et révisions</h1>
          </div>
          <button className="port-icon-btn" disabled={busy} onClick={state.awaitingFirstProject ? back : close} aria-label="Fermer"><X size={16} /></button>
        </div>
        <div className="port-launcher-body">
          {replacement ? (
            <div className="revision-actions" role="alert">
              <span>Ouvrir R{replacement.numero} et perdre les modifications non enregistrées ?</span>
              <button className="port-secondary-btn" onClick={() => setReplacement(undefined)}>Annuler</button>
              <button className="port-secondary-btn" onClick={() => void open(replacement, true)}>Remplacer</button>
            </div>
          ) : canSave && <>
            <div className="revision-fields">
              <label>Étude<input disabled={busy} className="port-text-input" value={titre} onChange={e => setTitre(e.target.value)} /></label>
              <label>Site<input disabled={busy} className="port-text-input" value={site} onChange={e => setSite(e.target.value)} /></label>
              <label>Variante<input disabled={busy} className="port-text-input" value={variant} onChange={e => setVariant(e.target.value)} /></label>
              <label>Seuil Hm0 (m)<input disabled={busy} className="port-text-input" inputMode="decimal" placeholder="Non fixé"
                value={threshold} onChange={e => setThreshold(e.target.value)} /></label>
            </div>
            <div className="revision-actions">
              <button type="button" className="port-simulate-cta" disabled={busy} onClick={() => void save(false)}>
                <Save size={14} />{archive ? "Enregistrer une révision" : "Enregistrer l’étude"}
              </button>
              {archive && <button className="port-secondary-btn" disabled={busy} onClick={() => void save(true)}>
                <FilePlus2 size={14} />Créer une copie
              </button>}
            </div>
          </>}
          {error && <div role="alert" className="revision-alert">{error}</div>}
          {index && index.illisibles > 0 && <div role="alert" className="revision-alert">Révisions illisibles : {index.illisibles}</div>}
          <div>
            <h2 className="port-launcher-label">Historique du poste</h2>
            {!index && !error && "Lecture…"}
            {index?.revisions.length === 0 && <p className="port-family-desc">Aucune révision enregistrée.</p>}
            {index?.revisions.map(row => (
              <button key={row.revision.sha256} type="button" className="revision-entry"
                title={row.revision.sha256} disabled={busy || !!replacement} onClick={() => void open(row.revision)}>
                <FolderOpen size={16} />
                <span><b>{row.titre}</b><small>{row.site_id} · {row.variante}</small></span>
                <span>R{row.revision.numero} · {row.revision.etude_id.slice(0, 8)}
                  <small>{new Date(row.cree_ms).toLocaleString("fr-FR")}</small></span>
                <span>Large : {String(row.hm0_large_m).replace(".", ",")} m
                  <small>Seuil : {row.seuil_hm0_m == null ? "non fixé" : String(row.seuil_hm0_m).replace(".", ",") + " m"}</small></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
