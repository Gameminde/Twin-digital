import { Download, FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import type { ProbeRoleDto, SensorPlanPresetDto, WallType } from "@sbg-ops/types";
import type { BasinEnclosurePresetId } from "../twin3d";
import { prototypeToModelLength, prototypeToModelTime } from "../twin/twinCatalog.js";
import { NumericDraftField, ProbeCoordField } from "./WorkbenchFields.js";
import { getLemExperimentalRef } from "./lemExperimentalRef.js";
import { useSpatialStudio } from "./useSpatialStudioState.js";

/** All 7 enclosures (real LEM Hydra basins first, plus historic presets & custom). */
export const ENCLOSURE_OPTIONS: readonly { readonly id: BasinEnclosurePresetId; readonly label: string }[] = [
  { id: "LemCanal2DHydra", label: "LEM Hydra — Canal 2D (40×0,60×1,0 m) [L]" },
  { id: "LemBassin3D26x19", label: "LEM Hydra — Bassin 3D (26×19×1,0 m) [L]" },
  { id: "LemBassin3D34x19", label: "LEM Hydra — Bassin 3D (34×19×1,0 m) [L]" },
  { id: "LemN01Musoir", label: "LEM N°01 — Bassin Musoirs (36,3×26 m)" },
  { id: "LemN02", label: "LEM N°02 — Points Singuliers (18×26 m)" },
  { id: "LemCanal2D", label: "LEM Canal 2D nominal (40×0,60 m)" },
  { id: "CustomBasin", label: "Bassin personnalisé calibré" },
];

const SENSOR_PRESETS: readonly { readonly id: SensorPlanPresetDto; readonly label: string }[] = [
  { id: "rampe_canal1d", label: "Canal 1D (3 sondes)" },
  { id: "reseau_oblique2d", label: "Réseau oblique 2D" },
  { id: "profil_musoir", label: "Profil musoir" },
  { id: "mixte_caisson", label: "Mixte caisson" },
];

const PROBE_ROLES: readonly { readonly id: ProbeRoleDto; readonly label: string }[] = [
  { id: "large_reference", label: "Large" },
  { id: "incident_reflechi", label: "Inc/Réfl" },
  { id: "pied_ouvrage", label: "Pied" },
  { id: "oblique2d", label: "Oblique" },
  { id: "libre", label: "Libre" },
];

export function WorkbenchBasinStep() {
  const { state, actions } = useSpatialStudio();
  const {
    study,
    basin,
    probes,
    validation,
    probeSpacing,
    casePresetId,
    localGuardrails,
    multilayerEval,
    nlswEval,
    studyEval,
    separateV2,
    calibration,
    labMeasurements,
  } = state;

  const resetKey = `${casePresetId}:${basin.enclosureId ?? ""}:basin`;
  const resistiveCount = probes.filter((p) => p.typeCapteur.kind === "sonde_resistive").length;
  const halfWidth = Math.max(0.25, basin.widthM / 2);

  const probeCheckWarn =
    state.probeCheck &&
    (!state.probeCheck.conditioning.sans_singularite ||
      !state.probeCheck.conditioning.est_exploitable ||
      state.probeCheck.hors_veine_utile.length > 0);

  const maq = multilayerEval.result?.evaluation.maquette ?? null;
  const hm0ModCm =
    study.seaState.hm0ProtoM !== null
      ? prototypeToModelLength(study.seaState.hm0ProtoM, basin.scaleDenominator) * 100
      : null;
  const tpModS =
    study.seaState.tpProtoS !== null
      ? prototypeToModelTime(study.seaState.tpProtoS, basin.scaleDenominator)
      : null;

  const normQ =
    multilayerEval.result?.evaluation.q_eurotop_moyen_l_s_m ??
    studyEval.result?.surverse?.valeur ??
    null;
  const normRu = multilayerEval.result?.evaluation.ru_2pct_eurotop_m ?? null;
  const nlswQ = nlswEval.result?.q_moyen_l_s_m ?? null;
  const nlswRu = nlswEval.result?.ru_2pct_m ?? null;
  const nlswKr = nlswEval.result?.kr_estime ?? null;
  const lemRef = getLemExperimentalRef(casePresetId);
  const mesKr = separateV2.result?.kr_global ?? calibration.result?.calibrated_kr ?? null;
  const mesHm0Pied = separateV2.result?.hm0_inc_m
    ? separateV2.result.hm0_inc_m * basin.scaleDenominator
    : lemRef?.hsPiedMesureM ?? null;
  const effectiveNodMesure =
    labMeasurements.nodMesure !== null
      ? labMeasurements.nodMesure
      : lemRef
        ? lemRef.nodCumule
        : null;
  const normHm0Pied =
    studyEval.result?.propagation && Number.isFinite(studyEval.result.propagation.h_1_3_toe_m)
      ? studyEval.result.propagation.h_1_3_toe_m
      : study.seaState.hm0ProtoM;

  return (
    <div className="flex flex-col gap-3">
      <section className="spatial-section-box">
        <span className="text-xs font-semibold">Enceinte Bassin LEM &amp; Similitude de Froude</span>

        <label className="spatial-field">
          <span className="spatial-field-label"><span>Bassin / Canal (7 enceintes)</span></span>
          <select
            data-testid="enclosure-select"
            aria-label="Enceinte bassin LEM"
            className="spatial-select"
            value={basin.enclosureId ?? "CustomBasin"}
            onChange={(e) => actions.setBasinEnclosure(e.target.value as BasinEnclosurePresetId)}
          >
            {ENCLOSURE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <div className="spatial-subgrid-2">
          <NumericDraftField
            testId="scale-denom-input"
            label="Échelle 1/N"
            unit="N"
            value={basin.scaleDenominator}
            positiveRequired
            step="1"
            resetKey={resetKey}
            externalError={validation.errors.scaleDenominator}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => {
              if (next !== null) actions.updateBasin({ scaleDenominator: next });
            }}
          />
          <NumericDraftField
            testId="water-depth-input"
            label="Profondeur h_mod"
            unit="m"
            value={basin.waterDepthModeleM}
            positiveRequired
            step="0.02"
            resetKey={resetKey}
            externalError={validation.errors.waterDepthModeleM}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => {
              if (next !== null) actions.updateBasin({ waterDepthModeleM: next });
            }}
          />
          <NumericDraftField
            testId="basin-width-input"
            label="Largeur bassin"
            unit="m"
            value={basin.widthM}
            positiveRequired
            step="0.1"
            resetKey={resetKey}
            externalError={validation.errors.widthM}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => {
              if (next !== null) actions.updateBasin({ widthM: next });
            }}
          />
          <NumericDraftField
            testId="basin-length-input"
            label="Longueur bassin"
            unit="m"
            value={basin.lengthM}
            positiveRequired
            step="0.5"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => {
              if (next !== null) actions.updateBasin({ lengthM: next });
            }}
          />
        </div>

        <label className="spatial-field">
          <span className="spatial-field-label"><span>Parois latérales</span></span>
          <select
            className="spatial-select"
            value={study.seaState.parois}
            onChange={(e) => actions.updateSeaState({ parois: e.target.value as WallType })}
          >
            <option value="Absorbantes">Absorbantes (amortisseurs latéraux)</option>
            <option value="Reflechissantes">Réfléchissantes (canal vitré / béton)</option>
          </select>
        </label>

        {localGuardrails && (
          <div className={`spatial-mini-note tabular-nums${localGuardrails.alertes.some((a) => a.critique) ? " is-warn" : ""}`}>
            <div>
              <strong>Garde-fous échelle 1:{basin.scaleDenominator}</strong> :
              Re_bloc={localGuardrails.reynoldsBloc.toFixed(0)} · H/d={localGuardrails.rapportHSurD.toFixed(2)} ·
              N_blocs={localGuardrails.nbBlocsLargeur.toFixed(1)} · Alertes : {localGuardrails.alertes.length}
            </div>
          </div>
        )}
      </section>

      <section className="spatial-section-box">
        <span className="text-xs font-semibold">Fiche Maquette Laboratoire (Froude + Densité eau douce)</span>
        <div className="spatial-mini-note tabular-nums flex flex-col gap-1">
          <div>
            Houle modèle : Hm0 = <strong>{hm0ModCm !== null ? `${hm0ModCm.toFixed(2)} cm` : "--"}</strong> ·
            Tp = <strong>{tpModS !== null ? `${tpModS.toFixed(3)} s` : "--"}</strong>
          </div>
          {maq ? (
            <>
              <div>
                Correction eau douce (1000 vs {maq.rho_eau_mer_kg_m3} kg/m³) :
                <strong> k = {maq.facteur_correction_masse_densite.toFixed(4)}</strong>
              </div>
              <div>
                Carapace : <strong>{maq.masse_carapace_modele_g.toFixed(1)} g</strong> (Dn={maq.dn_carapace_modele_cm.toFixed(2)} cm) ·
                Sous-couche : <strong>{maq.masse_sous_couche_modele_g.toFixed(1)} g</strong> ·
                Butée : <strong>{maq.masse_butee_modele_g.toFixed(1)} g</strong>
              </div>
              <div>
                Gabarit maquette : H={maq.hauteur_totale_modele_cm.toFixed(1)} cm ·
                Emprise={maq.emprise_base_modele_cm.toFixed(1)} cm · Rc={maq.revanche_rc_modele_cm.toFixed(1)} cm
              </div>
            </>
          ) : (
            <div>
              Lancez « Calculer Coupe » à l&apos;étape 3 pour obtenir les grammages corrigés en densité eau douce.
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="export-wavegen-btn"
          className="spatial-pill-btn w-full justify-center"
          onClick={() => void actions.exportWaveGenCsv()}
        >
          <Download size={13} aria-hidden />
          <span>Exporter Consigne Batteur WaveGen (CSV)</span>
        </button>
      </section>

      <section className="spatial-section-box">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold">Plan de Sondes ({probes.length} capteurs · X &amp; Z)</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="spatial-pill-btn"
              style={{ minHeight: 24, padding: "0 8px" }}
              onClick={actions.toggleProbePlan}
            >
              <span>Carte 2D/3D</span>
            </button>
            <button
              type="button"
              data-testid="add-probe-btn"
              className="spatial-pill-btn"
              style={{ minHeight: 24, padding: "0 8px" }}
              onClick={actions.addProbe}
            >
              <Plus size={12} aria-hidden />
              <span>Sonde</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1">
          {SENSOR_PRESETS.map((sp) => (
            <button
              key={sp.id}
              type="button"
              className="spatial-pill-btn"
              style={{ minHeight: 24, padding: "0 8px" }}
              onClick={() => actions.applySensorPlanPreset(sp.id)}
            >
              {sp.label}
            </button>
          ))}
        </div>

        <div
          data-testid="probe-conditioning-pill"
          className={`spatial-mini-note tabular-nums${probeCheckWarn || probeSpacing.hasOverlap || probeSpacing.hasSingularityRisk ? " is-warn" : ""}`}
        >
          Mansard–Funke ({resistiveCount} sondes) :{" "}
          {probeSpacing.messages.length > 0
            ? probeSpacing.messages.join(" · ")
            : "Conditionnement nominal sans singularité"}
          {state.probeCheck && (
            <div>
              Cond. moteur : det_min={state.probeCheck.conditioning.det_norm_min.toFixed(3)} ·
              Hors veine : {state.probeCheck.hors_veine_utile.length}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          {probes.map((probe, idx) => (
            <div key={probe.id} className="grid grid-cols-[34px_1fr_1fr_84px_26px] gap-1 items-center">
              <span className="spatial-probe-id">{probe.id}</span>
              <ProbeCoordField
                testId={`probe-x-${idx}`}
                errorKey={`probe-x-${probe.id}`}
                ariaLabel={`Position X de la sonde ${probe.id} (m)`}
                value={probe.xBasinM}
                minVal={0}
                maxVal={basin.lengthM}
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(xBasinM) => actions.updateProbe(probe.id, { xBasinM })}
              />
              <ProbeCoordField
                testId={`probe-z-${idx}`}
                errorKey={`probe-z-${probe.id}`}
                ariaLabel={`Position Z de la sonde ${probe.id} (m)`}
                value={probe.zBasinM}
                minVal={-halfWidth}
                maxVal={halfWidth}
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(zBasinM) => actions.updateProbe(probe.id, { zBasinM })}
              />
              <select
                aria-label={`Rôle de la sonde ${probe.id}`}
                className="spatial-select"
                style={{ padding: "4px 4px", minHeight: 30 }}
                value={probe.role}
                onChange={(e) => actions.updateProbe(probe.id, { role: e.target.value as ProbeRoleDto })}
              >
                {PROBE_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Supprimer la sonde ${probe.id}`}
                className="spatial-rail-btn"
                style={{ width: 26, height: 26 }}
                disabled={probe.typeCapteur.kind === "sonde_resistive" && resistiveCount <= 3}
                onClick={() => actions.removeProbe(probe.id)}
              >
                <Trash2 size={12} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="spatial-section-box">
        <span className="text-xs font-semibold">Confrontation Triptyque : Normatif · NLSW 1D · Bassin LEM</span>

        <div className="spatial-subgrid-2">
          <NumericDraftField
            testId="lab-q-mesure-input"
            label="q mesuré bassin"
            unit="L/s/m"
            value={labMeasurements.qMesureLsM}
            nullable
            step="0.5"
            resetKey={resetKey}
            onCommit={(next) => actions.updateLabMeasurements({ qMesureLsM: next })}
          />
          <NumericDraftField
            testId="lab-nod-mesure-input"
            label="Nod / Sd mesuré"
            unit="-"
            value={labMeasurements.nodMesure}
            nullable
            step="0.1"
            resetKey={resetKey}
            onCommit={(next) => actions.updateLabMeasurements({ nodMesure: next })}
          />
        </div>

        <table data-testid="triptych-comparison-table" className="spatial-data-table">
          <thead>
            <tr>
              <th>Grandeur</th>
              <th>Normatif</th>
              <th>NLSW 1D</th>
              <th>Bassin LEM</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Hm0 pied (m)</td>
              <td className="tabular-nums">{normHm0Pied !== null ? normHm0Pied.toFixed(2) : "--"}</td>
              <td className="tabular-nums">{nlswEval.result?.hm0_pied_simule_m.toFixed(2) ?? "--"}</td>
              <td className="tabular-nums">{mesHm0Pied !== null ? mesHm0Pied.toFixed(2) : "--"}</td>
            </tr>
            <tr>
              <td>Kr (-)</td>
              <td className="tabular-nums">--</td>
              <td className="tabular-nums">{nlswKr !== null ? nlswKr.toFixed(2) : "--"}</td>
              <td className="tabular-nums">{mesKr !== null ? mesKr.toFixed(2) : "--"}</td>
            </tr>
            <tr>
              <td>Ru2% (m)</td>
              <td className="tabular-nums">{normRu !== null ? normRu.toFixed(2) : "--"}</td>
              <td className="tabular-nums">{nlswRu !== null ? nlswRu.toFixed(2) : "--"}</td>
              <td className="tabular-nums">--</td>
            </tr>
            <tr>
              <td>q moyen (L/s/m)</td>
              <td className="tabular-nums">{normQ !== null ? normQ.toFixed(2) : "--"}</td>
              <td className="tabular-nums">{nlswQ !== null ? nlswQ.toFixed(2) : "--"}</td>
              <td className="tabular-nums">
                {labMeasurements.qMesureLsM !== null ? labMeasurements.qMesureLsM.toFixed(2) : "--"}
              </td>
            </tr>
            <tr>
              <td>Dommage Nod/Sd</td>
              <td className="tabular-nums">
                {study.structure.kind === "talus_blocs_beton"
                  ? `≤ ${study.structure.nod_admissible.toFixed(1)}`
                  : study.structure.kind === "talus_enrochement"
                    ? (study.structure.sd_admissible ? `≤ ${study.structure.sd_admissible.toFixed(1)}` : "--")
                    : "--"}
              </td>
              <td className="tabular-nums">--</td>
              <td className="tabular-nums">
                {effectiveNodMesure !== null ? effectiveNodMesure.toFixed(2) : "--"}
              </td>
            </tr>
          </tbody>
        </table>

        {lemRef && (
          <div className="spatial-mini-note tabular-nums">
            <strong>{lemRef.provenance} {lemRef.code}</strong> ({lemRef.sourceCitation}) :{" "}
            {lemRef.blocsBcrDeplaces} blocs BCR 8 m³ déplacés · {lemRef.observationBassin}
          </div>
        )}

        <button
          type="button"
          className="spatial-pill-btn w-full justify-center"
          onClick={() => actions.setVvuqSheetOpen(true)}
        >
          <FileSpreadsheet size={13} aria-hidden />
          <span>Ouvrir Dossier VVUQ &amp; Export R-04</span>
        </button>
      </section>
    </div>
  );
}
