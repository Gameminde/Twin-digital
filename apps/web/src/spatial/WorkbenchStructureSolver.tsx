import { useState } from "react";
import { Calculator, Layers, Pause, Play, Sparkles } from "lucide-react";
import type {
  ArmorBlockTypeDto,
  ConcreteEurotopRevetementDto,
  ConcreteZoneDto,
  IndicateursCaissonV2Dto,
  PileShapeDto,
  SolverNlsw1dResponse,
  WeirCrestShapeDto,
} from "@sbg-ops/types";
import { getStructureVariantLabel } from "../twin/twinCatalog.js";
import type { StudyStructureKind } from "../twin/twinTypes.js";
import { NumericDraftField } from "./WorkbenchFields.js";
import { useSpatialStudio } from "./useSpatialStudioState.js";

/** Strictly the 7 real coastal structures in Atelier 1 (no dead [NV] ship/port options). */
export const COASTAL_STRUCTURE_KINDS: readonly StudyStructureKind[] = [
  "talus_blocs_beton",
  "talus_enrochement",
  "caisson_composite",
  "pieu",
  "conduite_sous_marine",
  "barrage_deversoir",
  "sablette_fond",
];

const ARMOR_BLOCKS: readonly { readonly id: ArmorBlockTypeDto; readonly label: string }[] = [
  { id: "antifer", label: "Blocs Antifer" },
  { id: "cube_deux_couches", label: "Cubes 2 couches" },
  { id: "cube_une_couche", label: "Cubes 1 couche" },
  { id: "tetrapode", label: "Tétrapodes" },
  { id: "dolos", label: "Dolos" },
  { id: "accropode", label: "Accropode I" },
  { id: "core_loc_ou_xbloc", label: "Core-Loc / Xbloc" },
];

const CONCRETE_ZONES: readonly { readonly id: ConcreteZoneDto; readonly label: string }[] = [
  { id: "tronc_deferlant", label: "Tronc — houle déferlante" },
  { id: "tronc_non_deferlant", label: "Tronc — non déferlante" },
  { id: "musoir_deferlant", label: "Musoir — houle déferlante" },
  { id: "musoir_non_deferlant", label: "Musoir — non déferlante" },
];

const EUROTOP_REVETEMENTS: readonly { readonly id: ConcreteEurotopRevetementDto; readonly label: string }[] = [
  { id: "antifer", label: "Antifer (γf=0,47)" },
  { id: "cubes_deux_couches", label: "Cubes 2 couches (γf=0,47)" },
  { id: "cubes_une_couche", label: "Cubes 1 couche (γf=0,49)" },
  { id: "tetrapodes", label: "Tétrapodes (γf=0,38)" },
  { id: "dolos", label: "Dolos (γf=0,43)" },
  { id: "accropode_i", label: "Accropode I (γf=0,46)" },
  { id: "monocouche_imbrique_avance", label: "Core-Loc / Xbloc (γf=0,44)" },
];

const WEIR_SHAPES: readonly { readonly id: WeirCrestShapeDto; readonly label: string }[] = [
  { id: "ogee_charge_de_projet", label: "Seuil Creager / Ogee" },
  { id: "crete_epaisse_arrondie", label: "Crête épaisse arrondie" },
  { id: "crete_epaisse_arrondie_parement_incline", label: "Crête épaisse parement incliné" },
  { id: "crete_epaisse_arete_vive", label: "Crête épaisse arête vive" },
  { id: "evacuateur_terre", label: "Évacuateur en terre" },
];

function GodaPressureSvg({ caisson }: { readonly caisson: IndicateursCaissonV2Dto }) {
  const p1 = Math.max(1, caisson.p1_kpa);
  const scaleX = (p: number) => 22 + (Math.min(p, p1) / p1) * 120;
  const pTop = p1 * 0.45;
  const pBase = p1 * 0.78;
  return (
    <svg
      data-testid="goda-pressure-svg"
      viewBox="0 0 220 116"
      className="w-full h-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)]"
      role="img"
      aria-label="Diagramme trapézoïdal des pressions Goda-Takahashi"
    >
      <rect x={154} y={18} width={48} height={74} fill="var(--hud-inset-strong)" stroke="var(--text-secondary)" />
      <polygon
        points={`154,18 ${154 - scaleX(pTop) + 22},18 ${154 - scaleX(p1) + 22},48 ${154 - scaleX(pBase) + 22},92 154,92`}
        fill="var(--accent-primary)"
        fillOpacity={0.32}
        stroke="var(--accent-primary)"
        strokeWidth={1.4}
      />
      <polygon
        points="154,92 202,92 154,108"
        fill="var(--accent-brass)"
        fillOpacity={0.35}
        stroke="var(--accent-brass)"
        strokeWidth={1.2}
      />
      <text x={8} y={50} fontSize={10} fill="var(--accent-primary)">
        p1={caisson.p1_kpa.toFixed(1)} kPa
      </text>
      <text x={8} y={70} fontSize={9.5} fill="var(--text-primary)">
        P={caisson.p_total_kn_par_m.toFixed(0)} kN/m
      </text>
      <text x={8} y={106} fontSize={9.5} fill="var(--accent-brass)">
        U={caisson.u_total_kn_par_m.toFixed(0)} kN/m
      </text>
    </svg>
  );
}

function NlswTimeSeriesSvg({ nlsw }: { readonly nlsw: SolverNlsw1dResponse }) {
  const W = 380;
  const H = 132;
  const padL = 32;
  const padR = 12;
  const padT = 14;
  const padB = 20;
  const n = nlsw.t_serie_s.length;
  if (n < 2) return null;

  const tMax = Math.max(1, nlsw.t_serie_s[n - 1]);
  const ruMax = Math.max(0.5, ...nlsw.runup_serie_m);
  const qMax = Math.max(1, ...nlsw.q_crete_serie_l_s_m);

  const sx = (t: number) => padL + (t / tMax) * (W - padL - padR);
  const syRu = (r: number) => padT + (1 - Math.max(0, r) / ruMax) * (H - padT - padB);
  const syQ = (q: number) => padT + (1 - Math.max(0, q) / qMax) * (H - padT - padB);

  const ruPath = nlsw.t_serie_s
    .map((t, i) => {
      const ruVal = i < nlsw.runup_serie_m.length ? nlsw.runup_serie_m[i] : 0;
      return `${i === 0 ? "M" : "L"} ${sx(t).toFixed(1)} ${syRu(ruVal).toFixed(1)}`;
    })
    .join(" ");
  const qPath = nlsw.t_serie_s
    .map((t, i) => {
      const qVal = i < nlsw.q_crete_serie_l_s_m.length ? nlsw.q_crete_serie_l_s_m[i] : 0;
      return `${i === 0 ? "M" : "L"} ${sx(t).toFixed(1)} ${syQ(qVal).toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      data-testid="nlsw-timeseries-svg"
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)]"
      role="img"
      aria-label="Séries temporelles Ru(t) et q_crete(t) du solveur NLSW 1D"
    >
      <path d={ruPath} fill="none" stroke="var(--accent-primary)" strokeWidth={1.5} />
      <path d={qPath} fill="none" stroke="var(--status-critical)" strokeWidth={1.2} strokeOpacity={0.85} />
      <text x={4} y={20} fontSize={9} fill="var(--accent-primary)">Ru max {ruMax.toFixed(1)}m</text>
      <text x={W - padR} y={20} textAnchor="end" fontSize={9} fill="var(--status-critical)">
        q pic {qMax.toFixed(0)} L/s/m
      </text>
      <text x={padL} y={H - 5} fontSize={9} fill="var(--text-secondary)">0 s</text>
      <text x={W - padR} y={H - 5} textAnchor="end" fontSize={9} fill="var(--text-secondary)">
        {tMax.toFixed(0)} s
      </text>
    </svg>
  );
}

export function WorkbenchStructureStep() {
  const { state, actions } = useSpatialStudio();
  const { study, basin, validation, casePresetId, multilayerSpec, multilayerEval } = state;
  const { structure } = study;
  const resetKey = `${casePresetId}:${basin.enclosureId ?? ""}:${structure.kind}`;

  const isLegacyNonCoastal =
    structure.kind === "port_agitation" || structure.kind === "navire_tenue6_dof";

  const rhoWater = Math.max(900, multilayerSpec.rho_eau_mer_kg_m3);
  const deltaArmor =
    multilayerSpec.carapace.kind === "bloc_beton"
      ? multilayerSpec.carapace.rho_beton_kg_m3 / rhoWater - 1
      : multilayerSpec.carapace.rho_roche_kg_m3 / rhoWater - 1;

  const isMultilayerKind =
    structure.kind === "talus_blocs_beton" || structure.kind === "talus_enrochement";

  return (
    <div className="flex flex-col gap-3">
      <section className="spatial-section-box">
        <label className="spatial-field">
          <span className="spatial-field-label">
            <span>Famille d&apos;ouvrage côtier (7 vérifiés)</span>
          </span>
          <select
            data-testid="structure-kind-select"
            aria-label="Famille d'ouvrage"
            className="spatial-select"
            value={isLegacyNonCoastal ? "talus_blocs_beton" : structure.kind}
            onChange={(e) => {
              const nextKind = e.target.value as StudyStructureKind;
              actions.setStructureKind(nextKind);
              if (nextKind === "talus_enrochement" && multilayerSpec.carapace.kind !== "enrochement") {
                actions.updateMultilayerSpec({
                  carapace: {
                    kind: "enrochement",
                    rho_roche_kg_m3: 2650,
                    dn50_m: 1.5,
                    permeabilite_p: 0.4,
                    sd_admissible: 2.0,
                    revetement_eurotop: "EnrochementDeuxCouches",
                  },
                });
              } else if (nextKind === "talus_blocs_beton" && multilayerSpec.carapace.kind !== "bloc_beton") {
                actions.updateMultilayerSpec({
                  carapace: {
                    kind: "bloc_beton",
                    bloc: "antifer",
                    zone: "tronc_non_deferlant",
                    rho_beton_kg_m3: 2400,
                    dn_m: 2.38,
                    nod_admissible: 0.5,
                    revetement_eurotop: "antifer",
                  },
                });
              }
            }}
          >
            {COASTAL_STRUCTURE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {getStructureVariantLabel(kind)}
              </option>
            ))}
          </select>
        </label>

        {isLegacyNonCoastal && (
          <div className="spatial-mini-note is-warn flex flex-col gap-2">
            <span>
              Cet ouvrage appartient à l&apos;Atelier 2 (Navire 6-DOF SBG Ekinox) ou à une géométrie non disponible en Atelier 1.
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                className="spatial-pill-btn"
                onClick={() => actions.setStructureKind("talus_blocs_beton")}
              >
                Passer en Digue Talus
              </button>
              <button
                type="button"
                className="spatial-pill-btn"
                onClick={actions.openEkinoxWindow}
              >
                Ouvrir Atelier 2 · Ekinox
              </button>
            </div>
          </div>
        )}
      </section>

      {isMultilayerKind && (
        <>
          <section className="spatial-section-box">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Layers size={13} aria-hidden />
                Carapace &amp; Densités (Δ = {deltaArmor.toFixed(3)})
              </span>
            </div>

            {structure.kind === "talus_blocs_beton" && multilayerSpec.carapace.kind === "bloc_beton" && (
              <div className="spatial-subgrid-2">
                <label className="spatial-field">
                  <span className="spatial-field-label"><span>Bloc artificiel</span></span>
                  <select
                    className="spatial-select"
                    value={multilayerSpec.carapace.bloc}
                    onChange={(e) =>
                      actions.updateMultilayerSpec({
                        carapace: {
                          ...multilayerSpec.carapace,
                          kind: "bloc_beton",
                          bloc: e.target.value as ArmorBlockTypeDto,
                        } as typeof multilayerSpec.carapace,
                      })
                    }
                  >
                    {ARMOR_BLOCKS.map((b) => (
                      <option key={b.id} value={b.id}>{b.label}</option>
                    ))}
                  </select>
                </label>
                <label className="spatial-field">
                  <span className="spatial-field-label"><span>Zone (Hudson/VdM)</span></span>
                  <select
                    className="spatial-select"
                    value={multilayerSpec.carapace.zone}
                    onChange={(e) =>
                      actions.updateMultilayerSpec({
                        carapace: {
                          ...multilayerSpec.carapace,
                          kind: "bloc_beton",
                          zone: e.target.value as ConcreteZoneDto,
                        } as typeof multilayerSpec.carapace,
                      })
                    }
                  >
                    {CONCRETE_ZONES.map((z) => (
                      <option key={z.id} value={z.id}>{z.label}</option>
                    ))}
                  </select>
                </label>
                <label className="spatial-field col-span-2">
                  <span className="spatial-field-label"><span>Rugosité EurOtop (γf)</span></span>
                  <select
                    className="spatial-select"
                    value={multilayerSpec.carapace.revetement_eurotop}
                    onChange={(e) =>
                      actions.updateMultilayerSpec({
                        carapace: {
                          ...multilayerSpec.carapace,
                          kind: "bloc_beton",
                          revetement_eurotop: e.target.value as ConcreteEurotopRevetementDto,
                        } as typeof multilayerSpec.carapace,
                      })
                    }
                  >
                    {EUROTOP_REVETEMENTS.map((r) => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                </label>
                <NumericDraftField
                  testId="dn-input"
                  label="Dn bloc"
                  unit="m"
                  value={multilayerSpec.carapace.dn_m}
                  positiveRequired
                  step="0.05"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null && multilayerSpec.carapace.kind === "bloc_beton") {
                      actions.updateMultilayerSpec({
                        carapace: { ...multilayerSpec.carapace, dn_m: next },
                      });
                    }
                  }}
                />
                <NumericDraftField
                  testId="rho-armor-input"
                  label="ρ béton"
                  unit="kg/m³"
                  value={multilayerSpec.carapace.rho_beton_kg_m3}
                  positiveRequired
                  step="20"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null && multilayerSpec.carapace.kind === "bloc_beton") {
                      actions.updateMultilayerSpec({
                        carapace: { ...multilayerSpec.carapace, rho_beton_kg_m3: next },
                      });
                    }
                  }}
                />
                <NumericDraftField
                  testId="nod-adm-input"
                  label="Nod admissible"
                  unit="-"
                  value={multilayerSpec.carapace.nod_admissible}
                  positiveRequired
                  step="0.1"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null && multilayerSpec.carapace.kind === "bloc_beton") {
                      actions.updateMultilayerSpec({
                        carapace: { ...multilayerSpec.carapace, nod_admissible: next },
                      });
                    }
                  }}
                />
                <NumericDraftField
                  testId="rho-water-input"
                  label="ρ eau de mer"
                  unit="kg/m³"
                  value={multilayerSpec.rho_eau_mer_kg_m3}
                  positiveRequired
                  step="5"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null) actions.updateMultilayerSpec({ rho_eau_mer_kg_m3: next });
                  }}
                />
              </div>
            )}

            {structure.kind === "talus_enrochement" && multilayerSpec.carapace.kind === "enrochement" && (
              <div className="spatial-subgrid-2">
                <NumericDraftField
                  testId="dn50-input"
                  label="Dn50 carapace"
                  unit="m"
                  value={multilayerSpec.carapace.dn50_m}
                  positiveRequired
                  step="0.05"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null && multilayerSpec.carapace.kind === "enrochement") {
                      actions.updateMultilayerSpec({
                        carapace: { ...multilayerSpec.carapace, dn50_m: next },
                      });
                    }
                  }}
                />
                <NumericDraftField
                  testId="rho-rock-input"
                  label="ρ roche"
                  unit="kg/m³"
                  value={multilayerSpec.carapace.rho_roche_kg_m3}
                  positiveRequired
                  step="20"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null && multilayerSpec.carapace.kind === "enrochement") {
                      actions.updateMultilayerSpec({
                        carapace: { ...multilayerSpec.carapace, rho_roche_kg_m3: next },
                      });
                    }
                  }}
                />
                <NumericDraftField
                  testId="permeabilite-input"
                  label="Perméabilité P"
                  unit="-"
                  value={multilayerSpec.carapace.permeabilite_p}
                  positiveRequired
                  step="0.05"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null && multilayerSpec.carapace.kind === "enrochement") {
                      actions.updateMultilayerSpec({
                        carapace: { ...multilayerSpec.carapace, permeabilite_p: next },
                      });
                    }
                  }}
                />
                <NumericDraftField
                  testId="sd-adm-input"
                  label="Sd admissible"
                  unit="-"
                  value={multilayerSpec.carapace.sd_admissible}
                  positiveRequired
                  step="0.5"
                  resetKey={resetKey}
                  onDraftErrorChange={actions.setDraftError}
                  onCommit={(next) => {
                    if (next !== null && multilayerSpec.carapace.kind === "enrochement") {
                      actions.updateMultilayerSpec({
                        carapace: { ...multilayerSpec.carapace, sd_admissible: next },
                      });
                    }
                  }}
                />
              </div>
            )}

            <div className="spatial-subgrid-3">
              <NumericDraftField
                testId="cot-alpha-input"
                label="cot(α) ext"
                unit="H/V"
                value={multilayerSpec.cot_alpha_ext}
                positiveRequired
                step="0.1"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ cot_alpha_ext: next });
                }}
              />
              <NumericDraftField
                testId="nb-couches-input"
                label="Couches n"
                unit="-"
                value={multilayerSpec.nb_couches_carapace}
                positiveRequired
                step="1"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ nb_couches_carapace: Math.round(next) });
                }}
              />
              <NumericDraftField
                testId="q-adm-input"
                label="q adm."
                unit="L/s/m"
                value={study.qAdmissibleLsM}
                nullable
                positiveRequired
                step="1"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => actions.updateStudyConfig({ qAdmissibleLsM: next })}
              />
            </div>
          </section>

          <section className="spatial-section-box">
            <span className="text-xs font-semibold">Couronnement, Risberme &amp; Talus Interne</span>
            <div className="spatial-subgrid-3">
              <NumericDraftField
                testId="rc-input"
                label="Revanche Rc"
                unit="m"
                value={structure.rc_m ?? multilayerSpec.revanche_mur_rc_m}
                nullable
                positiveRequired
                step="0.2"
                resetKey={resetKey}
                externalError={validation.errors.rc_m}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  actions.updateStructure({ rc_m: next });
                  if (next !== null) actions.updateMultilayerSpec({ revanche_mur_rc_m: next });
                }}
              />
              <NumericDraftField
                testId="ac-input"
                label="Crête Ac"
                unit="m"
                value={multilayerSpec.revanche_carapace_ac_m}
                positiveRequired
                step="0.2"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ revanche_carapace_ac_m: next });
                }}
              />
              <NumericDraftField
                testId="gc-input"
                label="Largeur Gc"
                unit="m"
                value={multilayerSpec.largeur_crete_gc_m}
                positiveRequired
                step="0.5"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ largeur_crete_gc_m: next });
                }}
              />
              <NumericDraftField
                testId="berm-b-input"
                label="Risberme B"
                unit="m"
                value={multilayerSpec.berme_largeur_b_m}
                step="0.5"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ berme_largeur_b_m: Math.max(0, next) });
                }}
              />
              <NumericDraftField
                testId="largeur-mur-input"
                label="Mur L_mur"
                unit="m"
                value={multilayerSpec.largeur_mur_m}
                positiveRequired
                step="0.5"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ largeur_mur_m: next });
                }}
              />
              <NumericDraftField
                testId="cot-int-input"
                label="cot(α) int"
                unit="H/V"
                value={multilayerSpec.cot_alpha_int}
                positiveRequired
                step="0.1"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ cot_alpha_int: next });
                }}
              />
            </div>
          </section>

          <section className="spatial-section-box">
            <span className="text-xs font-semibold">Sous-couche Filtre, Noyau TVC &amp; Butée de Pied</span>
            <div className="spatial-subgrid-3">
              <NumericDraftField
                testId="filtre-dn50-input"
                label="Filtre Dn50"
                unit="m"
                value={multilayerSpec.sous_couche_dn50_m}
                positiveRequired
                step="0.05"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ sous_couche_dn50_m: next });
                }}
              />
              <NumericDraftField
                testId="noyau-dn50-input"
                label="Noyau Dn50"
                unit="m"
                value={multilayerSpec.noyau_dn50_m}
                positiveRequired
                step="0.05"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ noyau_dn50_m: next });
                }}
              />
              <NumericDraftField
                testId="noyau-porosite-input"
                label="Porosité nv"
                unit="-"
                value={multilayerSpec.noyau_porosite_nv}
                positiveRequired
                step="0.02"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ noyau_porosite_nv: next });
                }}
              />
              <NumericDraftField
                testId="butee-bt-input"
                label="Butée Bt"
                unit="m"
                value={multilayerSpec.butee_largeur_bt_m}
                positiveRequired
                step="0.5"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ butee_largeur_bt_m: next });
                }}
              />
              <NumericDraftField
                testId="butee-ep-input"
                label="Ép. butée"
                unit="m"
                value={multilayerSpec.butee_epaisseur_m}
                positiveRequired
                step="0.2"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ butee_epaisseur_m: next });
                }}
              />
              <NumericDraftField
                testId="butee-dn50-input"
                label="Butée Dn50"
                unit="m"
                value={multilayerSpec.butee_dn50_m}
                positiveRequired
                step="0.05"
                resetKey={resetKey}
                onDraftErrorChange={actions.setDraftError}
                onCommit={(next) => {
                  if (next !== null) actions.updateMultilayerSpec({ butee_dn50_m: next });
                }}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="predim-multilayer-btn"
                className="spatial-pill-btn flex-1 justify-center"
                disabled={multilayerEval.status === "running"}
                onClick={() => void actions.evaluateMultilayer(true)}
              >
                <Sparkles size={13} aria-hidden />
                <span>Pré-dim. CIRIA C683</span>
              </button>
              <button
                type="button"
                data-testid="eval-multilayer-btn"
                className="spatial-cta-pill flex-1 justify-center"
                disabled={multilayerEval.status === "running"}
                onClick={() => void actions.evaluateMultilayer(false)}
              >
                <Calculator size={13} aria-hidden />
                <span>Calculer Coupe</span>
              </button>
            </div>
            {multilayerEval.error && (
              <div className="spatial-mini-note is-warn" role="alert">
                {multilayerEval.error}
              </div>
            )}
          </section>
        </>
      )}

      {structure.kind === "caisson_composite" && (
        <section className="spatial-section-box">
          <span className="text-xs font-semibold">Caisson Composite (Goda–Takahashi)</span>
          <div className="spatial-subgrid-2">
            <NumericDraftField
              testId="rc-input"
              label="Revanche hc"
              unit="m"
              value={structure.h_c_m}
              positiveRequired
              step="0.2"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ h_c_m: next });
              }}
            />
            <NumericDraftField
              testId="caisson-b-input"
              label="Largeur B"
              unit="m"
              value={structure.largeur_b_m}
              positiveRequired
              step="0.5"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ largeur_b_m: next });
              }}
            />
            <NumericDraftField
              testId="caisson-hprime-input"
              label="Profondeur h'"
              unit="m"
              value={structure.h_prime_m}
              positiveRequired
              step="0.2"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ h_prime_m: next });
              }}
            />
            <NumericDraftField
              testId="caisson-dberme-input"
              label="Hauteur d berme"
              unit="m"
              value={structure.d_berme_m}
              positiveRequired
              step="0.2"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ d_berme_m: next });
              }}
            />
            <NumericDraftField
              testId="caisson-bm-input"
              label="Largeur berme Bm"
              unit="m"
              value={structure.largeur_berme_bm_m}
              positiveRequired
              step="0.5"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ largeur_berme_bm_m: next });
              }}
            />
            <NumericDraftField
              testId="caisson-weff-input"
              label="Poids déjaugé Weff"
              unit="kN/m"
              value={structure.w_eff_kn_par_m ?? null}
              nullable
              positiveRequired
              step="50"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStructure({ w_eff_kn_par_m: next })}
            />
            <NumericDraftField
              testId="caisson-mu-input"
              label="Frottement μ"
              unit="-"
              value={structure.mu_frottement}
              positiveRequired
              step="0.05"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ mu_frottement: next });
              }}
            />
            <NumericDraftField
              testId="caisson-sfmin-input"
              label="SF minimal"
              unit="-"
              value={study.sfCaissonMin}
              nullable
              positiveRequired
              step="0.05"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStudyConfig({ sfCaissonMin: next })}
            />
            <NumericDraftField
              testId="caisson-rhoroche-input"
              label="ρ roche berme"
              unit="kg/m³"
              value={structure.rho_roche_berme}
              positiveRequired
              step="20"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ rho_roche_berme: next });
              }}
            />
            <NumericDraftField
              testId="caisson-d50sed-input"
              label="d50 sédiment"
              unit="m"
              value={structure.d50_sediment_m ?? null}
              nullable
              positiveRequired
              step="0.0001"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStructure({ d50_sediment_m: next })}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={structure.regle_moins_15_deg}
                onChange={(e) => actions.updateStructure({ regle_moins_15_deg: e.target.checked })}
              />
              <span>Règle Goda −15° (obliquité)</span>
            </label>
            <button
              type="button"
              className="spatial-pill-btn"
              style={{ minHeight: 26, padding: "0 8px" }}
              onClick={() => {
                // Realistic buoyant weight estimate: concrete + sand fill (21 kN/m³ dry, 11 kN/m³ submerged)
                const estWeff = Math.round(
                  structure.largeur_b_m * (structure.h_c_m * 21 + structure.h_prime_m * 11),
                );
                actions.updateStructure({ w_eff_kn_par_m: estWeff });
              }}
            >
              Estimer Weff
            </button>
          </div>
        </section>
      )}

      {structure.kind === "pieu" && (
        <section className="spatial-section-box">
          <span className="text-xs font-semibold">Pieu / Colonne Marine (Morison + Sumer–Fredsøe)</span>
          <div className="spatial-subgrid-2">
            <label className="spatial-field">
              <span className="spatial-field-label"><span>Section</span></span>
              <select
                className="spatial-select"
                value={structure.forme}
                onChange={(e) => actions.updateStructure({ forme: e.target.value as PileShapeDto })}
              >
                <option value="circulaire">Circulaire</option>
                <option value="carre90">Carré 90°</option>
                <option value="carre45">Carré 45°</option>
              </select>
            </label>
            <NumericDraftField
              testId="pieu-d-input"
              label="Diamètre / côté D"
              unit="m"
              value={structure.diametre_m}
              positiveRequired
              step="0.1"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ diametre_m: next });
              }}
            />
            <NumericDraftField
              testId="pieu-rug-input"
              label="Rugosité k_s"
              unit="m"
              value={structure.rugosite_m}
              step="0.001"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ rugosite_m: Math.max(0, next) });
              }}
            />
            <NumericDraftField
              testId="pieu-z-input"
              label="Cote évaluation z"
              unit="m"
              value={structure.z_evaluation_m}
              step="0.5"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ z_evaluation_m: next });
              }}
            />
          </div>
        </section>
      )}

      {structure.kind === "conduite_sous_marine" && (
        <section className="spatial-section-box">
          <span className="text-xs font-semibold">Conduite Sous-Marine (Affouillement &amp; Enfouissement)</span>
          <div className="spatial-subgrid-2">
            <NumericDraftField
              testId="pipe-d-input"
              label="Diamètre D"
              unit="m"
              value={structure.diametre_m}
              positiveRequired
              step="0.05"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ diametre_m: next });
              }}
            />
            <NumericDraftField
              testId="pipe-e-input"
              label="Enfouissement e0"
              unit="m"
              value={structure.enfouissement_initial_m}
              step="0.05"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ enfouissement_initial_m: Math.max(0, next) });
              }}
            />
            <NumericDraftField
              testId="pipe-d50-input"
              label="d50 sédiment"
              unit="m"
              value={structure.d50_sediment_m ?? null}
              nullable
              positiveRequired
              step="0.0001"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStructure({ d50_sediment_m: next })}
            />
            <NumericDraftField
              testId="pipe-duree-input"
              label="Durée tempête"
              unit="s"
              value={study.dureeAffouillementS}
              nullable
              positiveRequired
              step="600"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStudyConfig({ dureeAffouillementS: next })}
            />
          </div>
        </section>
      )}

      {structure.kind === "barrage_deversoir" && (
        <section className="spatial-section-box">
          <span className="text-xs font-semibold">Barrage / Déversoir Hydraulique</span>
          <div className="spatial-subgrid-2">
            <label className="spatial-field col-span-2">
              <span className="spatial-field-label"><span>Profil de crête</span></span>
              <select
                className="spatial-select"
                value={structure.forme}
                onChange={(e) => actions.updateStructure({ forme: e.target.value as WeirCrestShapeDto })}
              >
                {WEIR_SHAPES.map((w) => (
                  <option key={w.id} value={w.id}>{w.label}</option>
                ))}
              </select>
            </label>
            <NumericDraftField
              testId="weir-b-input"
              label="Largeur déversante B"
              unit="m"
              value={structure.largeur_m}
              positiveRequired
              step="1"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ largeur_m: next });
              }}
            />
            <NumericDraftField
              testId="weir-h0-input"
              label="Charge H0"
              unit="m"
              value={structure.charge_h0_m}
              positiveRequired
              step="0.1"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ charge_h0_m: next });
              }}
            />
            <NumericDraftField
              testId="weir-p-input"
              label="Hauteur crête P"
              unit="m"
              value={structure.hauteur_crete_p_m ?? null}
              nullable
              positiveRequired
              step="0.5"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStructure({ hauteur_crete_p_m: next })}
            />
            <NumericDraftField
              testId="weir-c-input"
              label="Coeff. C imposé"
              unit="-"
              value={structure.coeff_c_impose ?? null}
              nullable
              positiveRequired
              step="0.05"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStructure({ coeff_c_impose: next })}
            />
          </div>
        </section>
      )}

      {structure.kind === "sablette_fond" && (
        <section className="spatial-section-box">
          <span className="text-xs font-semibold">Fond Mobile &amp; Transport Sédimentaire (Shields)</span>
          <div className="spatial-subgrid-2">
            <NumericDraftField
              testId="sand-d50-input"
              label="d50 sédiment"
              unit="m"
              value={structure.d50_sediment_m}
              positiveRequired
              step="0.0001"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ d50_sediment_m: next });
              }}
            />
            <NumericDraftField
              testId="sand-rho-input"
              label="ρ sédiment"
              unit="kg/m³"
              value={structure.rho_sediment}
              positiveRequired
              step="10"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ rho_sediment: next });
              }}
            />
            <NumericDraftField
              testId="sand-kr-input"
              label="Réflexion R"
              unit="-"
              value={structure.reflexion_r}
              step="0.05"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => {
                if (next !== null) actions.updateStructure({ reflexion_r: Math.max(0, Math.min(1, next)) });
              }}
            />
            <NumericDraftField
              testId="sand-duree-input"
              label="Durée"
              unit="s"
              value={study.dureeAffouillementS}
              nullable
              positiveRequired
              step="600"
              resetKey={resetKey}
              onDraftErrorChange={actions.setDraftError}
              onCommit={(next) => actions.updateStudyConfig({ dureeAffouillementS: next })}
            />
          </div>
        </section>
      )}
    </div>
  );
}

export function WorkbenchSolverStep() {
  const { state, actions } = useSpatialStudio();
  const { studyEval, multilayerEval, nlswEval, nlswFrameIndex, nlswPlaying } = state;

  const [regime, setRegime] = useState<"jonswap" | "reguliere">("jonswap");
  const [dureeEnTp, setDureeEnTp] = useState<number>(20);
  const [nCells, setNCells] = useState<number>(220);

  const ml = multilayerEval.result?.evaluation ?? null;
  const nlsw = nlswEval.result;
  const frameCount = nlsw ? nlsw.frames.length : 0;
  const activeFrame =
    nlsw && frameCount > 0 ? nlsw.frames[Math.min(nlswFrameIndex, frameCount - 1)] : undefined;
  const clash = multilayerEval.result?.clash ?? studyEval.result?.clash ?? null;

  return (
    <div className="flex flex-col gap-3">
      <section className="spatial-section-box">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold">Solveur Temporel 1D — NLSW Volumes Finis</span>
          <span className="spatial-inspector-tag">MUSCL-RK2 · HLL</span>
        </div>

        <div className="spatial-subgrid-3">
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Régime</span></span>
            <select
              data-testid="nlsw-regime-select"
              className="spatial-select"
              value={regime}
              onChange={(e) => setRegime(e.target.value as "jonswap" | "reguliere")}
            >
              <option value="jonswap">JONSWAP</option>
              <option value="reguliere">Régulière</option>
            </select>
          </label>
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Durée (×Tp)</span></span>
            <input
              type="number"
              min="8"
              max="60"
              step="2"
              className="spatial-input"
              value={dureeEnTp}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 8) setDureeEnTp(v);
              }}
            />
          </label>
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Mailles Nx</span></span>
            <input
              type="number"
              min="120"
              max="360"
              step="20"
              className="spatial-input"
              value={nCells}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 80) setNCells(v);
              }}
            />
          </label>
        </div>

        <button
          type="button"
          data-testid="run-nlsw-btn"
          className="spatial-cta-pill w-full justify-center"
          disabled={nlswEval.status === "running"}
          onClick={() => void actions.runNlswSimulation({ regime, dureeEnTp, nCells })}
        >
          <Play size={13} aria-hidden />
          <span>
            {nlswEval.status === "running"
              ? "Intégration hydrodynamique NLSW 1D…"
              : "Lancer simulation NLSW 1D"}
          </span>
        </button>

        {nlswEval.error && (
          <div className="spatial-mini-note is-warn" role="alert">
            {nlswEval.error}
          </div>
        )}

        {nlsw && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="nlsw-play-btn"
                className="spatial-pill-btn"
                onClick={() => actions.setNlswPlaying(!nlswPlaying)}
              >
                {nlswPlaying ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
                <span>{nlswPlaying ? "Pause" : "Lecture 2D/3D"}</span>
              </button>
              <input
                type="range"
                aria-label="Trame temporelle NLSW"
                min={0}
                max={Math.max(0, nlsw.frames.length - 1)}
                value={nlswFrameIndex}
                onChange={(e) => {
                  actions.setNlswPlaying(false);
                  actions.setNlswFrameIndex(Number(e.target.value));
                }}
                className="flex-1"
              />
              <span className="text-xs tabular-nums" style={{ color: "var(--text-secondary)" }}>
                t={activeFrame ? activeFrame.t_s.toFixed(1) : "0.0"}s
              </span>
            </div>

            <div className="spatial-subgrid-2 tabular-nums text-xs">
              <div className="spatial-mini-note">
                <div>Ru2% : <strong>{nlsw.ru_2pct_m.toFixed(2)} m</strong></div>
                <div>Ru max : <strong>{nlsw.ru_max_m.toFixed(2)} m</strong></div>
                <div>q moyen : <strong>{nlsw.q_moyen_l_s_m.toFixed(2)} L/s/m</strong></div>
              </div>
              <div className="spatial-mini-note">
                <div>V max : <strong>{nlsw.v_max_par_vague_l_m.toFixed(1)} L/m</strong></div>
                <div>Kr estimé : <strong>{nlsw.kr_estime.toFixed(2)}</strong></div>
                <div>
                  Franch. : <strong>{nlsw.nb_vagues_franchissantes}/{nlsw.nb_vagues_incidentes}</strong> · err {(nlsw.erreur_masse_relative * 100).toExponential(1)}%
                </div>
              </div>
            </div>

            <NlswTimeSeriesSvg nlsw={nlsw} />
          </div>
        )}
      </section>

      {ml && (
        <section className="spatial-section-box">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">Vérification Multicouche (EurOtop / CIRIA / VdM)</span>
            <span className="spatial-inspector-tag">{ml.verdict_global}</span>
          </div>
          <div className="spatial-mini-note tabular-nums flex flex-col gap-1">
            <div>Carapace : {ml.carapace_message}</div>
            <div>Filtre CIRIA : {ml.filtre.detail}</div>
            <div>Butée Eq. 5.188 : {ml.butee.message}</div>
            <div>
              EurOtop 2018 : q_moy={ml.q_eurotop_moyen_l_s_m?.toFixed(2) ?? "--"} ·
              q_design={ml.q_eurotop_design_l_s_m?.toFixed(2) ?? "--"} L/s/m ·
              Ru2%={ml.ru_2pct_eurotop_m?.toFixed(2) ?? "--"} m
            </div>
          </div>
          <table className="spatial-data-table">
            <thead>
              <tr>
                <th>Couche</th>
                <th>Aire (m²/ml)</th>
                <th>Tonnage (t/ml)</th>
              </tr>
            </thead>
            <tbody>
              {ml.polygones.map((p) => (
                <tr key={p.id}>
                  <td>{p.label}</td>
                  <td className="tabular-nums">{p.aire_m2_par_ml.toFixed(1)}</td>
                  <td className="tabular-nums">{p.tonnage_apparent_t_par_ml.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {studyEval.result?.caisson && (
        <section className="spatial-section-box">
          <span className="text-xs font-semibold">Diagramme Goda–Takahashi (Caisson)</span>
          <GodaPressureSvg caisson={studyEval.result.caisson} />
          <div className="spatial-mini-note tabular-nums">
            SF glissement : <strong>{studyEval.result.caisson.sf_glissement?.toFixed(2) ?? "--"}</strong> ·
            SF renversement : <strong>{studyEval.result.caisson.sf_renversement?.toFixed(2) ?? "--"}</strong> ·
            Berme M50 : <strong>{studyEval.result.caisson.berme_m50_t?.toFixed(2) ?? "--"} t</strong>
          </div>
        </section>
      )}

      {clash && (
        <section className="spatial-section-box">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">Corpus CLASH ({clash.corpus_rows} essais)</span>
            <span className="spatial-inspector-tag">{clash.envelope}</span>
          </div>
          <div className="spatial-mini-note tabular-nums">
            d_min={clash.d_min.toFixed(2)} · q_médian={clash.q_median_m3_s_m !== null ? (clash.q_median_m3_s_m * 1000).toFixed(2) : "--"} L/s/m · {clash.diagnostic}
          </div>
          <button
            type="button"
            className="spatial-pill-btn w-full justify-center"
            onClick={() => actions.setVvuqSheetOpen(true)}
          >
            Ouvrir Dossier VVUQ &amp; Analogues CLASH
          </button>
        </section>
      )}
    </div>
  );
}
