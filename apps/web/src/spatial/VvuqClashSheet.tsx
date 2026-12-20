import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Download, Lock, ShieldCheck, X } from "lucide-react";
import type { ClashEnvelopeStatusDto, ExportFormatDto, ProvenanceMarker } from "@sbg-ops/types";
import type { SpatialStudioState } from "./types.js";
import { studyExportPolicy, useSpatialStudio } from "./useSpatialStudioState.js";

const CANONICAL_LEM_BIASES: readonly string[] = [
  "1. Batteur directionnel & génération oblique (limites de serpentin / coin mort).",
  "2. Réflexion des parois et coefficient Kr du bassin.",
  "3. Échantillonnage fini (< 1 000 vagues par rafale laboratoire).",
  "4. Effets d'échelle Froude (Re_bloc, B/D, H/d et tension superficielle We).",
];

function fmtNum(value: number | null | undefined, digits = 2, suffix = ""): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return `${value.toFixed(digits)}${suffix}`;
}

function fmtExp(value: number | null | undefined, digits = 2, suffix = ""): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return `${value.toExponential(digits)}${suffix}`;
}

export function formatClashEnvelopeLabel(envelope: ClashEnvelopeStatusDto): string {
  switch (envelope) {
    case "in_domain":
      return "DANS_DOMAINE";
    case "marginal":
      return "MARGINAL";
    case "extrapolated":
      return "EXTRAPOLÉ";
    case "out_of_domain":
      return "Hors domaine (hors_domaine) [NV]";
  }
}

export interface R04BadgeInfo {
  readonly blocked: boolean;
  readonly label: string;
}

export function resolveR04BadgeInfo(state: SpatialStudioState): R04BadgeInfo {
  const result = state.studyEval.result;
  if (state.sceneViewMode === "port_1_1") return { blocked: true, label: "Rapport spatial indisponible" };
  const policy = studyExportPolicy(state.sceneViewMode, state.studyEval, state.studyStale,
    state.exportState.status === "blocked");
  if (!policy.current) return { blocked: true, label: "R-04 Bloqué · Coupe à recalculer [NV]" };
  if (!policy.final) return { blocked: true, label: "R-04 Bloqué [NV]" };
  const prov: ProvenanceMarker = result?.provenances[0]?.niveau ?? "[L]";
  return { blocked: false, label: `R-04 · Exportable ${prov}` };
}

export interface VvuqClashSheetPanelProps {
  readonly state: SpatialStudioState;
  readonly allowDraft: boolean;
  readonly onAllowDraftChange: (next: boolean) => void;
  readonly onExport: (format: ExportFormatDto, allowNonVerifieDraft: boolean) => void;
  readonly inDialog?: boolean;
  readonly onClose?: () => void;
}

export function VvuqClashSheetPanel({
  state,
  allowDraft,
  onAllowDraftChange,
  onExport,
  inDialog = false,
  onClose,
}: VvuqClashSheetPanelProps) {
  const { studyEval, studyStale, froude, localGuardrails, spectrum, probeCheck, calibration, separateV2, exportState } =
    state;
  const result = studyEval.status === "ready" && !studyStale ? studyEval.result : null;
  const r04 = resolveR04BadgeInfo(state);
  const spatial = state.sceneViewMode === "port_1_1";
  const policy = studyExportPolicy(state.sceneViewMode, studyEval, studyStale, exportState.status === "blocked");
  const draft = policy.draft && allowDraft;
  const disabled = exportState.status === "running" || !(policy.final || draft);

  const activeFroude = !studyStale && localGuardrails !== null ? froude : null;

  const froudeReBloc =
    activeFroude?.bilan && Number.isFinite(activeFroude.bilan.reynolds_bloc)
      ? activeFroude.bilan.reynolds_bloc
      : localGuardrails && !localGuardrails.invalidInputReason && Number.isFinite(localGuardrails.reynoldsBloc)
        ? localGuardrails.reynoldsBloc
        : null;
  const froudeBD =
    activeFroude?.bilan && Number.isFinite(activeFroude.bilan.nb_blocs_largeur)
      ? activeFroude.bilan.nb_blocs_largeur
      : localGuardrails && !localGuardrails.invalidInputReason && Number.isFinite(localGuardrails.nbBlocsLargeur)
        ? localGuardrails.nbBlocsLargeur
        : null;
  const froudeHD =
    activeFroude?.bilan && Number.isFinite(activeFroude.bilan.rapport_h_sur_d)
      ? activeFroude.bilan.rapport_h_sur_d
      : localGuardrails && !localGuardrails.invalidInputReason && Number.isFinite(localGuardrails.rapportHSurD)
        ? localGuardrails.rapportHSurD
        : null;
  const froudeTpMod =
    activeFroude?.bilan && Number.isFinite(activeFroude.bilan.tp_modele_s)
      ? activeFroude.bilan.tp_modele_s
      : localGuardrails && !localGuardrails.invalidInputReason && Number.isFinite(localGuardrails.tpModeleS)
        ? localGuardrails.tpModeleS
        : null;

  const scaleAlerts =
    activeFroude?.bilan.alertes ??
    (localGuardrails && !localGuardrails.invalidInputReason ? localGuardrails.alertes : []);
  const froudeProv: ProvenanceMarker =
    activeFroude?.traceability[0]?.niveau ?? (localGuardrails && !localGuardrails.invalidInputReason ? "[C]" : "[NV]");

  const zeltProv: ProvenanceMarker =
    separateV2.result?.provenance.niveau ??
    calibration.result?.provenance.niveau ??
    probeCheck?.provenance?.niveau ??
    "[NV]";

  const clash = result?.clash ?? null;
  const clashProv: ProvenanceMarker = clash?.provenance.niveau ?? "[NV]";
  const propProv: ProvenanceMarker = result?.propagation ? "[C]" : state.study.seaState.estAuLarge ? "[NV]" : state.study.seaState.provenanceHoule;
  const deanProv: ProvenanceMarker = result?.dean ? "[L]" : "[NV]";
  const synthProv: ProvenanceMarker = result
    ? result.est_presentable
      ? result.provenances[0]?.niveau ?? "[L]"
      : "[NV]"
    : "[NV]";

  const title = spatial ? "Domaine 3D · " + state.spatialProject.projectName : "Coupe 2DV · " + state.study.titre;
  const description = spatial
    ? "La note VVUQ de la coupe 2DV ne décrit pas ce domaine. Export spatial suspendu."
    : "Note de calcul VVUQ, analogues CLASH et contrôle R-04 de la coupe.";
  const titleEl = inDialog ? (
    <Dialog.Title className="spatial-sheet-title">
      {title}
    </Dialog.Title>
  ) : (
    <h2 className="spatial-sheet-title">
      {title}
    </h2>
  );

  const descEl = inDialog ? (
    <Dialog.Description className="spatial-sheet-desc">
      {description}
    </Dialog.Description>
  ) : (
    <p className="spatial-sheet-desc">
      {description}
    </p>
  );

  const closeBtn = (
    <button
      type="button"
      data-testid="vvuq-close-btn"
      className="spatial-pill-btn"
      aria-label="Fermer la note VVUQ"
      onClick={onClose}
    >
      <X size={14} aria-hidden />
      <span>Fermer</span>
    </button>
  );

  const content = (
    <>
          <header className="spatial-sheet-head">
            <div className="min-w-0 flex-1">
              {titleEl}
              {descEl}
            </div>

            <div className="spatial-sheet-actions">
              <span
                data-testid="r04-status-badge"
                className={`spatial-r04-badge ${r04.blocked ? "is-blocked" : "is-ready"}`}
              >
                {r04.blocked ? <Lock size={12} aria-hidden /> : <ShieldCheck size={12} aria-hidden />}
                <span>{r04.label}</span>
              </span>

              <label className="spatial-draft-toggle">
                <input
                  type="checkbox"
                  data-testid="export-draft-checkbox"
                  disabled={!policy.draft || exportState.status === "running"}
                  checked={draft}
                  onChange={(event) => onAllowDraftChange(event.target.checked)}
                />
                <span>Brouillon [NV]</span>
              </label>

              <button
                type="button"
                data-testid="export-txt-btn"
                className="spatial-pill-btn"
                disabled={disabled}
                onClick={() => onExport("txt", draft)}
              >
                <Download size={13} aria-hidden />
                <span>Export TXT</span>
              </button>

              <button
                type="button"
                data-testid="export-json-btn"
                className="spatial-cta-pill"
                disabled={disabled}
                onClick={() => onExport("json", draft)}
              >
                <Download size={13} aria-hidden />
                <span>Export JSON</span>
              </button>

              {inDialog ? <Dialog.Close asChild>{closeBtn}</Dialog.Close> : closeBtn}
            </div>
          </header>

          {spatial ? (
            <div className="spatial-sheet-body" role="status">
              <p className="spatial-sheet-note">Aucun rapport n’est lié au domaine actif. La coupe 2DV reste une étude distincte.</p>
            </div>
          ) : (
          <div className="spatial-sheet-body">
            {exportState.status === "blocked" && (
              <div className="spatial-sheet-banner is-error" role="alert">
                <strong>403 r04_blocked — Export bloqué par le verrou R-04 [NV]</strong>
                <span>{exportState.blocked?.message ?? exportState.error}</span>
                {exportState.blocked && exportState.blocked.entrees_non_verifiees.length > 0 && (
                  <span>
                    Entrées [NV] : {exportState.blocked.entrees_non_verifiees.join(" · ")}
                  </span>
                )}
              </div>
            )}

            {exportState.status === "error" && exportState.error && (
              <div className="spatial-sheet-banner is-error" role="alert">
                <strong>Erreur d&apos;export :</strong>
                <span>{exportState.error}</span>
              </div>
            )}

            {exportState.status === "ready" && exportState.result && (
              <div className="spatial-sheet-banner is-ok" role="status">
                <strong>
                  {exportState.result.est_brouillon_nv
                    ? "BROUILLON NON CERTIFIÉ [NV] exporté :"
                    : "Note de coupe 2DV exportée :"}
                </strong>
                <span className="font-mono">{exportState.result.nom_fichier}</span>
              </div>
            )}

            <div className="spatial-vvuq-grid">
              {/* 1. Synthèse VVUQ */}
              <section className="spatial-vvuq-card">
                <div className="spatial-vvuq-card-head">
                  <h3>Synthèse VVUQ &amp; Verdict</h3>
                  <span className="spatial-prov-badge">{synthProv}</span>
                </div>
                {studyEval.status === "error" ? (
                  <p className="spatial-sheet-note is-crit">
                    {studyEval.error ?? "Erreur moteur lem-engine."}
                  </p>
                ) : !result ? (
                  <p className="spatial-sheet-note">
                    État non calé / en attente d&apos;évaluation [NV]. Lancez <strong>Évaluer Cas</strong> pour obtenir le verdict et la plage d&apos;incertitude.
                  </p>
                ) : (
                  <div className="spatial-kv-list">
                    <div className="spatial-kv">
                      <span>Verdict {studyStale ? "(modifié)" : ""}</span>
                      <strong>{result.verdict}</strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Présentable R-04</span>
                      <strong>{result.est_presentable ? "Oui" : "Non [NV]"}</strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Plage d&apos;incertitude</span>
                      <strong>
                        {result.plage
                          ? `[${result.plage.min.toFixed(2)} – ${result.plage.max.toFixed(2)}] (${Math.round(result.plage.niveau_confiance * 100)}%)`
                          : "-- [NV]"}
                      </strong>
                    </div>
                    {result.surverse && (
                      <div className="spatial-kv">
                        <span>Franchissement q</span>
                        <strong>
                          {fmtNum(result.surverse.valeur, 2, ` ${result.surverse.unite}`)}
                        </strong>
                      </div>
                    )}
                    {result.grandeur_principale && (
                      <div className="spatial-kv">
                        <span>Grandeur principale</span>
                        <strong>
                          {fmtNum(result.grandeur_principale.valeur, 2, ` ${result.grandeur_principale.unite}`)}
                        </strong>
                      </div>
                    )}
                    {result.caisson && (
                      <div className="spatial-kv">
                        <span>Goda P_tot / SF_gliss.</span>
                        <strong>
                          {fmtNum(result.caisson.p_total_kn_par_m, 1, " kN/m")} ·{" "}
                          {fmtNum(result.caisson.sf_glissement, 2)}
                        </strong>
                      </div>
                    )}
                    {result.affouillement && (
                      <div className="spatial-kv">
                        <span>Affouillement S / KC</span>
                        <strong>
                          {fmtNum(result.affouillement.s_m_m, 2, " m")} · KC={fmtNum(result.affouillement.kc, 1)}
                        </strong>
                      </div>
                    )}
                    {result.entrees_non_verifiees.length > 0 && (
                      <p className="spatial-sheet-note is-warn">
                        Entrées [NV] : {result.entrees_non_verifiees.join(" · ")}
                      </p>
                    )}
                    {result.manques.length > 0 && (
                      <p className="spatial-sheet-note">
                        Manques : {result.manques.join(" · ")}
                      </p>
                    )}
                    {result.provenances.length > 0 && (
                      <div className="spatial-prov-row">
                        {result.provenances.map((p, idx) => (
                          <span key={`${p.niveau}-${idx}`} className="spatial-prov-chip" title={p.source}>
                            {p.niveau} {p.source}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 2. Propagation Large -> Pied */}
              <section className="spatial-vvuq-card">
                <div className="spatial-vvuq-card-head">
                  <h3>Propagation Large → Pied</h3>
                  <span className="spatial-prov-badge">{propProv}</span>
                </div>
                {result?.propagation ? (
                  <div className="spatial-kv-list">
                    <div className="spatial-kv">
                      <span>H1/3 pied / Hmax</span>
                      <strong>
                        {fmtNum(result.propagation.h_1_3_toe_m, 2, " m")} / {fmtNum(result.propagation.h_max_toe_m, 2, " m")}
                      </strong>
                    </div>
                    <div className="spatial-kv">
                      <span>β_toe / Tm-1,0</span>
                      <strong>
                        {fmtNum(result.propagation.beta_toe_deg, 1, "°")} · {fmtNum(result.propagation.t_m_minus_1_0_s, 2, " s")}
                      </strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Goda Hb / Qb</span>
                      <strong>
                        {fmtNum(result.propagation.h_b_goda_2010_m, 2, " m")} · {fmtNum(result.propagation.q_b * 100, 1, " %")}
                      </strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Kr / Ks,lin / Ks,Shuto</span>
                      <strong>
                        {fmtNum(result.propagation.k_r, 3)} · {fmtNum(result.propagation.k_s_lin_toe, 3)} · {fmtNum(result.propagation.k_s_shuto, 3)}
                      </strong>
                    </div>
                    <div className="spatial-kv">
                      <span>L0 / L_toe</span>
                      <strong>
                        {fmtNum(result.propagation.l_0_m, 1, " m")} / {fmtNum(result.propagation.l_toe_m, 1, " m")}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="spatial-sheet-note">
                    {state.study.seaState.estAuLarge
                      ? "Transfert bathymétrique Snell + Shuto + Goda en attente d'évaluation [NV]."
                      : "Conditions de houle définies directement au pied d'ouvrage."}
                  </p>
                )}
              </section>

              {/* 3. Dean / Ursell */}
              <section className="spatial-vvuq-card">
                <div className="spatial-vvuq-card-head">
                  <h3>Dean / Ursell &amp; Non-linéarité</h3>
                  <span className="spatial-prov-badge">{deanProv}</span>
                </div>
                {result?.dean ? (
                  <div className="spatial-kv-list">
                    <div className="spatial-kv">
                      <span>Nombre d&apos;Ursell U_R</span>
                      <strong>{fmtNum(result.dean.ursell, 2)}</strong>
                    </div>
                    <div className="spatial-kv">
                      <span>L_lin / Ratio L/d</span>
                      <strong>
                        {fmtNum(result.dean.l_lin_m, 1, " m")} · {fmtNum(result.dean.ratio_l_d, 2)}
                      </strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Seuil Fenton–McKee</span>
                      <strong>{fmtNum(result.dean.seuil_fenton_mckee, 2)}</strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Théorie recommandée</span>
                      <strong>{result.dean.theorie_recommandee}</strong>
                    </div>
                    {(result.dean.avis_non_lineaire || result.dean.bascule_non_lineaire_obligatoire) && (
                      <p className="spatial-sheet-note is-warn">
                        {result.dean.bascule_non_lineaire_obligatoire
                          ? "Bascule non-linéaire Dean / Stream Function obligatoire (U_R ≥ 26)."
                          : "Avis non-linéaire actif (U_R ≥ 5)."}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="spatial-sheet-note">
                    Diagnostic Dean / Fenton–McKee en attente d&apos;évaluation [NV].
                  </p>
                )}
              </section>

              {/* 4. Spectres & Séparation Zelt & Skjelbreia */}
              <section className="spatial-vvuq-card">
                <div className="spatial-vvuq-card-head">
                  <h3>Spectres &amp; Séparation Zelt &amp; Skjelbreia</h3>
                  <span className="spatial-prov-badge">{zeltProv}</span>
                </div>
                <div className="spatial-kv-list">
                  <div className="spatial-kv">
                    <span>Conditionnement 3..N</span>
                    <strong>
                      {probeCheck
                        ? `det_norm=${fmtNum(probeCheck.conditioning.det_norm_min, 3)} · ${probeCheck.conditioning.sans_singularite ? "Sans singularité L/2" : "Singulier"}`
                        : `${state.probes.length} sondes · en attente [NV]`}
                    </strong>
                  </div>
                  <div className="spatial-kv">
                    <span>Spectre JONSWAP modèle</span>
                    <strong>
                      {spectrum
                        ? `Hm0=${fmtNum(spectrum.hm0_modele_m, 3, " m")} · Tp=${fmtNum(spectrum.tp_modele_s, 2, " s")} · Lp=${fmtNum(spectrum.longueur_onde_pic_modele_m, 2, " m")}`
                        : "--"}
                    </strong>
                  </div>
                  {calibration.result && (
                    <div className="spatial-kv">
                      <span>Calibration multi-sondes</span>
                      <strong>
                        Kr={fmtNum(calibration.result.calibrated_kr, 3)} · RMSE={fmtNum(calibration.result.residuals.rmse_m, 4, " m")} ·{" "}
                        {calibration.result.residuals.within_3pct ? "Conforme ±3 %" : "Écart > 3 %"}
                      </strong>
                    </div>
                  )}
                  {separateV2.result && (
                    <div className="spatial-kv">
                      <span>Séparation Zelt &amp; Skjelbreia</span>
                      <strong>
                        Kr={fmtNum(separateV2.result.kr_global, 3)} · Hm0_inc={fmtNum(separateV2.result.hm0_inc_m, 3, " m")} · Hm0_ref={fmtNum(separateV2.result.hm0_ref_m, 3, " m")} ({separateV2.result.singular_masked_bins.length} masqués)
                      </strong>
                    </div>
                  )}
                  {!calibration.result && !separateV2.result && (
                    <p className="spatial-sheet-note">
                      Séparation oblique Zelt &amp; Skjelbreia active dès qu&apos;une série multi-sondes (3..N) est importée et évaluée [NV].
                    </p>
                  )}
                </div>
              </section>

              {/* 5. 4 Biais Bassin LEM & Garde-fous Froude */}
              <section className="spatial-vvuq-card spatial-vvuq-card-wide">
                <div className="spatial-vvuq-card-head">
                  <h3>4 Biais Bassin LEM &amp; Garde-fous Froude</h3>
                  <span className="spatial-prov-badge">{froudeProv}</span>
                </div>
                <div className="spatial-froude-grid">
                  <div className="spatial-kv-list">
                    <div className="spatial-kv">
                      <span>Re_bloc (seuil ≥ 30 000)</span>
                      <strong>
                        {froudeReBloc !== null ? Math.round(froudeReBloc).toLocaleString("fr-FR") : "--"}
                      </strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Blocage largeur B/D (seuil ≥ 25)</span>
                      <strong>{fmtNum(froudeBD, 1)}</strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Critère déferlement H/d (seuil &lt; 0,78)</span>
                      <strong>{fmtNum(froudeHD, 2)}</strong>
                    </div>
                    <div className="spatial-kv">
                      <span>Période modèle Tp_mod (seuil ≥ 0,35 s)</span>
                      <strong>{fmtNum(froudeTpMod, 3, " s")}</strong>
                    </div>
                    {scaleAlerts.length > 0 ? (
                      <ul className="spatial-alert-list">
                        {scaleAlerts.map((al, idx) => (
                          <li key={`${al.critere}-${idx}`} className={al.critique ? "is-crit" : "is-warn"}>
                            <strong>{al.critere}</strong> : {al.detail}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="spatial-sheet-note">
                        {localGuardrails === null && !activeFroude
                          ? "Garde-fous Re_bloc / B/D / H/d non renseignés pour cette géométrie (--)."
                          : "Aucune alerte d'effet d'échelle Froude active."}
                      </p>
                    )}
                  </div>

                  <div className="spatial-kv-list">
                    <span className="spatial-subhead">4 Biais de Bassin LEM</span>
                    <ul className="spatial-bias-list">
                      {(result?.biais && result.biais.length > 0 ? result.biais : CANONICAL_LEM_BIASES).map(
                        (bias, idx) => (
                          <li key={`bias-${idx}`}>{bias}</li>
                        ),
                      )}
                    </ul>
                  </div>
                </div>
              </section>
            </div>

            {/* 6. Analogues CLASH (8 864) */}
            <section className="spatial-vvuq-card">
              <div className="spatial-vvuq-card-head">
                <h3>Analogues CLASH (8 864 essais physiques)</h3>
                <span className="spatial-prov-badge">{clashProv}</span>
              </div>

              {clash ? (
                <>
                  <div className="spatial-clash-summary">
                    <span>
                      Corpus : <strong>{clash.corpus_rows.toLocaleString("fr-FR")}</strong> essais (WF fiable :{" "}
                      <strong>{clash.wf_pool_rows.toLocaleString("fr-FR")}</strong>)
                    </span>
                    <span>
                      Enveloppe :{" "}
                      <strong className={clash.envelope === "out_of_domain" ? "is-crit-text" : ""}>
                        {formatClashEnvelopeLabel(clash.envelope)}
                      </strong>
                    </span>
                    <span>
                      d_mean = <strong>{fmtNum(clash.d_mean, 3)}</strong> (d_min = {fmtNum(clash.d_min, 3)})
                    </span>
                    <span>
                      q_médian = <strong>{fmtExp(clash.q_median_m3_s_m, 3, " m³/s/m")}</strong>
                    </span>
                  </div>

                  <div
                    className="spatial-table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Tableau des 10 analogues CLASH"
                  >
                    <table data-testid="clash-analogues-table" className="spatial-clash-table tabular-nums">
                      <caption>Top {clash.analogues.length} analogues physiques CLASH (sur 8 864 essais)</caption>
                      <thead>
                        <tr>
                          <th scope="col">Essai</th>
                          <th scope="col">Réf.</th>
                          <th scope="col">Distance d</th>
                          <th scope="col">Poids</th>
                          <th scope="col">log10(q*)</th>
                          <th scope="col">q_obs (m³/s/m)</th>
                          <th scope="col">q_réech. (m³/s/m)</th>
                          <th scope="col">WF</th>
                        </tr>
                      </thead>
                      <tbody>
                        {clash.analogues.map((row) => (
                          <tr key={row.id}>
                            <td className="font-mono">{row.test_name}</td>
                            <td title={row.reference_citation ?? "Citation absente [NV]"}>
                              #{row.reference_id} {row.reference_citation ? "" : "[NV]"}
                            </td>
                            <td className="spatial-num-cell">{row.distance.toFixed(3)}</td>
                            <td className="spatial-num-cell">{row.poids_noyau.toFixed(3)}</td>
                            <td className="spatial-num-cell">{row.log10_q_star.toFixed(3)}</td>
                            <td className="spatial-num-cell">{row.q_obs_m3_s_m.toExponential(2)}</td>
                            <td className="spatial-num-cell">{row.q_reechelle_m3_s_m.toExponential(2)}</td>
                            <td>{row.wf_pool_eligible ? "OK" : "[NV]"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="spatial-sheet-note">
                  Corpus CLASH (8 864 essais) en attente d&apos;évaluation [NV] (ou famille d&apos;ouvrage sans module franchissement).
                </p>
              )}
            </section>
          </div>
          )}
    </>
  );

  if (inDialog) {
    return content;
  }

  return (
    <div data-testid="vvuq-clash-sheet" className="spatial-vvuq-sheet spatial-sheet tabular-nums">
      {content}
    </div>
  );
}

export function VvuqClashSheet() {
  const { state, actions } = useSpatialStudio();
  const [allowDraft, setAllowDraft] = useState(false);

  useEffect(() => {
    setAllowDraft(false);
  }, [state.casePresetId, state.sceneViewMode, state.studyEval, state.studyStale]);

  return (
    <Dialog.Root open={state.vvuqSheetOpen} onOpenChange={actions.setVvuqSheetOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="spatial-dialog-overlay" />
        <Dialog.Content
          data-testid="vvuq-clash-sheet"
          className="spatial-vvuq-sheet spatial-sheet tabular-nums"
        >
          <VvuqClashSheetPanel
            state={state}
            allowDraft={allowDraft}
            onAllowDraftChange={setAllowDraft}
            onExport={(format, draft) => void actions.exportStudy(format, draft)}
            inDialog
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
