import { useRef, useState, type ChangeEvent } from "react";
import { ArrowDownToLine, Compass, Plus, Trash2, Upload, Waves } from "lucide-react";
import type {
  BathymetryPointDto,
  BathymetryPropagateResponse,
  CasTempeteImporteDto,
  MetoceanAnalyzeMode,
  SecteurRoseHouleDto,
} from "@sbg-ops/types";
import { NumericDraftField } from "./WorkbenchFields.js";
import { uint8ToBase64, useSpatialStudio } from "./useSpatialStudioState.js";

const BATHY_PRESETS: readonly {
  readonly id: string;
  readonly label: string;
  readonly points: readonly BathymetryPointDto[];
}[] = [
  {
    id: "djendjen",
    label: "Djen Djen (-45 → -13 m)",
    points: [
      { x_m: 0, z_fond_zh_m: -45.0 },
      { x_m: 500, z_fond_zh_m: -32.0 },
      { x_m: 1000, z_fond_zh_m: -22.0 },
      { x_m: 1400, z_fond_zh_m: -16.0 },
      { x_m: 1700, z_fond_zh_m: -13.0 },
    ],
  },
  {
    id: "plage50",
    label: "Plage régulière 1:50",
    points: [
      { x_m: 0, z_fond_zh_m: -35.0 },
      { x_m: 400, z_fond_zh_m: -27.0 },
      { x_m: 800, z_fond_zh_m: -19.0 },
      { x_m: 1100, z_fond_zh_m: -13.0 },
      { x_m: 1350, z_fond_zh_m: -8.0 },
    ],
  },
  {
    id: "hautfond",
    label: "Haut-fond + Fosse",
    points: [
      { x_m: 0, z_fond_zh_m: -40.0 },
      { x_m: 450, z_fond_zh_m: -20.0 },
      { x_m: 850, z_fond_zh_m: -10.5 },
      { x_m: 1150, z_fond_zh_m: -14.0 },
      { x_m: 1500, z_fond_zh_m: -12.0 },
    ],
  },
];

function WaveRoseSvg({ sectors }: { readonly sectors: readonly SecteurRoseHouleDto[] }) {
  const maxPct = Math.max(5, ...sectors.map((s) => s.frequence_pct));
  const cx = 86;
  const cy = 86;
  const rMax = 64;
  const halfStep = (22.5 * Math.PI) / 180 / 2;

  return (
    <svg
      data-testid="metocean-wave-rose"
      viewBox="0 0 172 172"
      className="w-full max-w-[190px] h-auto mx-auto block"
      role="img"
      aria-label="Rose des houles 16 secteurs"
    >
      {[0.33, 0.66, 1].map((frac) => (
        <circle
          key={frac}
          cx={cx}
          cy={cy}
          r={rMax * frac}
          fill="none"
          stroke="var(--border-subtle)"
          strokeDasharray="2 2"
        />
      ))}
      <line x1={cx} y1={cy - rMax} x2={cx} y2={cy + rMax} stroke="var(--border-subtle)" />
      <line x1={cx - rMax} y1={cy} x2={cx + rMax} y2={cy} stroke="var(--border-subtle)" />
      {sectors.map((s) => {
        const r = (s.frequence_pct / maxPct) * rMax;
        if (r < 1) return null;
        const azRad = ((s.azimut_centre_deg - 90) * Math.PI) / 180;
        const a1 = azRad - halfStep * 0.86;
        const a2 = azRad + halfStep * 0.86;
        const x1 = cx + r * Math.cos(a1);
        const y1 = cy + r * Math.sin(a1);
        const x2 = cx + r * Math.cos(a2);
        const y2 = cy + r * Math.sin(a2);
        const d = `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
        const fill =
          s.hm0_max_m >= 5
            ? "var(--status-critical)"
            : s.hm0_max_m >= 3
              ? "var(--accent-brass)"
              : "var(--accent-primary)";
        return (
          <path key={s.index} d={d} fill={fill} fillOpacity={0.78} stroke="var(--bg-card)" strokeWidth={0.6}>
            <title>
              {`${s.label} (${s.azimut_centre_deg.toFixed(0)}°) : ${s.frequence_pct.toFixed(1)} %, Hm0 max ${s.hm0_max_m.toFixed(2)} m`}
            </title>
          </path>
        );
      })}
      <text x={cx} y={13} textAnchor="middle" fontSize={10} fill="var(--text-secondary)">N</text>
      <text x={162} y={cy + 3} textAnchor="middle" fontSize={10} fill="var(--text-secondary)">E</text>
      <text x={cx} y={166} textAnchor="middle" fontSize={10} fill="var(--text-secondary)">S</text>
      <text x={11} y={cy + 3} textAnchor="middle" fontSize={10} fill="var(--text-secondary)">O</text>
    </svg>
  );
}

function BathymetryChartSvg({
  points,
  result,
  niveauZhM,
}: {
  readonly points: readonly BathymetryPointDto[];
  readonly result: BathymetryPropagateResponse | null;
  readonly niveauZhM: number;
}) {
  const W = 380;
  const H = 160;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 22;

  const xs = points.map((p) => p.x_m);
  const zs = points.map((p) => p.z_fond_zh_m);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(minX + 1, ...xs) : 1000;
  const minZ = zs.length ? Math.min(-5, ...zs) : -45;
  const maxHm0 = result?.stations.length ? Math.max(...result.stations.map((s) => s.hm0_m)) : 8;
  const maxZ = Math.max(niveauZhM + maxHm0 + 2, 6);

  const sx = (x: number) => padL + ((x - minX) / (maxX - minX)) * (W - padL - padR);
  const sy = (z: number) => padT + ((maxZ - z) / (maxZ - minZ)) * (H - padT - padB);

  const bedPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${sx(p.x_m).toFixed(1)} ${sy(p.z_fond_zh_m).toFixed(1)}`)
    .join(" ");
  const bedFill =
    points.length >= 2
      ? `${bedPath} L ${sx(points[points.length - 1].x_m).toFixed(1)} ${(H - padB).toFixed(1)} L ${sx(points[0].x_m).toFixed(1)} ${(H - padB).toFixed(1)} Z`
      : "";

  const hm0Line =
    result && result.stations.length >= 2
      ? result.stations
          .map((s, i) => `${i === 0 ? "M" : "L"} ${sx(s.x_m).toFixed(1)} ${sy(niveauZhM + s.hm0_m).toFixed(1)}`)
          .join(" ")
      : "";

  return (
    <svg
      data-testid="bathymetry-svg-chart"
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)]"
      role="img"
      aria-label="Profil bathymétrique 1D et enveloppe Hm0(x)"
    >
      <line
        x1={padL}
        y1={sy(niveauZhM)}
        x2={W - padR}
        y2={sy(niveauZhM)}
        stroke="var(--accent-primary)"
        strokeDasharray="4 3"
        strokeWidth={1.1}
      />
      {bedFill && <path d={bedFill} fill="var(--accent-brass)" fillOpacity={0.18} />}
      {bedPath && <path d={bedPath} fill="none" stroke="var(--accent-brass)" strokeWidth={1.8} />}
      {hm0Line && <path d={hm0Line} fill="none" stroke="var(--accent-primary)" strokeWidth={1.8} />}
      {result?.stations.map(
        (s, idx) =>
          s.est_deferle && (
            <circle
              key={idx}
              cx={sx(s.x_m)}
              cy={sy(niveauZhM + s.hm0_m)}
              r={3.2}
              fill="var(--status-critical)"
            >
              <title>{`Déferlement x=${s.x_m.toFixed(0)} m, Hm0=${s.hm0_m.toFixed(2)} m`}</title>
            </circle>
          ),
      )}
      <text x={4} y={sy(niveauZhM) + 3} fontSize={9} fill="var(--accent-primary)">ZH</text>
      <text x={4} y={H - padB} fontSize={9} fill="var(--text-secondary)">{minZ.toFixed(0)}m</text>
      <text x={padL} y={H - 6} fontSize={9} fill="var(--text-secondary)">Large ({minX.toFixed(0)} m)</text>
      <text x={W - padR} y={H - 6} textAnchor="end" fontSize={9} fill="var(--text-secondary)">
        Pied ({maxX.toFixed(0)} m)
      </text>
    </svg>
  );
}

export function WorkbenchMetoceanStep() {
  const { state, actions } = useSpatialStudio();
  const { study, basin, validation, casePresetId, metocean, catalog } = state;
  const { seaState } = study;
  const resetKey = `${casePresetId}:${basin.enclosureId ?? ""}:metocean`;

  const [mode, setMode] = useState<MetoceanAnalyzeMode>("table_csv");
  const [seuilQuantile, setSeuilQuantile] = useState<number>(0.95);
  const [delaiH, setDelaiH] = useState<number>(48);
  const [secteurMin, setSecteurMin] = useState<string>("");
  const [secteurMax, setSecteurMax] = useState<string>("");
  const [selectedCopSiteId, setSelectedCopSiteId] = useState<string>(
    catalog.copernicusSites?.[0]?.id ?? "djendjen",
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedCopSite = (catalog.copernicusSites ?? []).find((s) => s.id === selectedCopSiteId);

  const parseSector = (raw: string): number | null => {
    const t = raw.trim();
    if (!t) return null;
    const v = Number(t);
    return Number.isFinite(v) ? v : null;
  };

  const handleLocalPot = () => {
    void actions.runMetoceanAnalysis({
      mode: "local_netcdf",
      local_site_id: "bouismail_2024_01",
      seuil_quantile: seuilQuantile,
      delai_independance_h: delaiH,
      secteur_min_deg: parseSector(secteurMin),
      secteur_max_deg: parseSector(secteurMax),
    });
  };

  const handleFileImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isNc = lower.endsWith(".nc") || lower.endsWith(".cdf") || mode === "netcdf_upload";
    if (isNc) {
      const buf = await file.arrayBuffer();
      const b64 = uint8ToBase64(new Uint8Array(buf));
      await actions.runMetoceanAnalysis({
        mode: "netcdf_upload",
        filename: file.name,
        content_base64: b64,
        seuil_quantile: seuilQuantile,
        delai_independance_h: delaiH,
        secteur_min_deg: parseSector(secteurMin),
        secteur_max_deg: parseSector(secteurMax),
      });
    } else {
      const text = await file.text();
      await actions.runMetoceanAnalysis({
        mode: mode === "timeseries_csv" ? "timeseries_csv" : "table_csv",
        filename: file.name,
        content_text: text,
        seuil_quantile: seuilQuantile,
        delai_independance_h: delaiH,
        secteur_min_deg: parseSector(secteurMin),
        secteur_max_deg: parseSector(secteurMax),
      });
    }
  };

  const handleInjectCopReturnLevel = (rl: { return_period_years: number; hs_m: number; ci95_m?: [number, number] }) => {
    if (!selectedCopSite) return;
    const tpEst = Number((4.6 * Math.sqrt(Math.max(0.5, rl.hs_m))).toFixed(2));
    const storm: CasTempeteImporteDto = {
      code: `${selectedCopSite.id.toUpperCase()}-T${rl.return_period_years}`,
      periode_retour_ans: rl.return_period_years,
      hm0_m: rl.hs_m,
      ic95_m: rl.ci95_m ?? null,
      tp_s: tpEst,
      tm_minus_1_0_s: Number((tpEst / 1.1).toFixed(2)),
      tm_s: Number((tpEst / 1.28).toFixed(2)),
      periodes_estimees_jonswap: true,
      direction_deg: selectedCopSite.dm_mean_deg ?? null,
      niveau_zh_m: seaState.niveauZhM,
      duree_min: 180,
      provenance: selectedCopSite.provenance,
    };
    actions.injectMetoceanStorm(storm);
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="spatial-section-box">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <Waves size={13} aria-hidden />
            État de mer actif (Large / Pied)
          </span>
          <span className="spatial-inspector-tag">{seaState.provenanceHoule}</span>
        </div>

        <div className="spatial-subgrid-2">
          <NumericDraftField
            testId="hs-input"
            label="Hm0"
            unit="m"
            value={seaState.hm0ProtoM}
            positiveRequired
            commitNullOnBlank
            step="0.05"
            resetKey={resetKey}
            externalError={validation.errors.hm0ProtoM}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => actions.updateSeaState({ hm0ProtoM: next })}
          />
          <NumericDraftField
            testId="tp-input"
            label="Tp"
            unit="s"
            value={seaState.tpProtoS}
            positiveRequired
            commitNullOnBlank
            step="0.1"
            resetKey={resetKey}
            externalError={validation.errors.tpProtoS}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => actions.updateSeaState({ tpProtoS: next })}
          />
          <NumericDraftField
            testId="tm-minus10-input"
            label="Tm-1,0"
            unit="s"
            value={seaState.tmMinus10ProtoS}
            nullable
            positiveRequired
            step="0.1"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => actions.updateSeaState({ tmMinus10ProtoS: next })}
          />
          <NumericDraftField
            testId="tm-input"
            label="Tm02"
            unit="s"
            value={seaState.tmProtoS}
            nullable
            positiveRequired
            step="0.1"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => actions.updateSeaState({ tmProtoS: next })}
          />
          <NumericDraftField
            testId="beta-deg-input"
            label="Obliquité β"
            unit="°"
            value={seaState.betaDeg}
            disabled={basin.directional === false}
            step="1"
            resetKey={resetKey}
            externalError={validation.errors.betaDeg}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => {
              if (next !== null) actions.updateSeaState({ betaDeg: next });
            }}
          />
          <NumericDraftField
            testId="zh-input"
            label="Niveau d'eau ZH"
            unit="m"
            value={seaState.niveauZhM}
            step="0.05"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => {
              if (next !== null) actions.updateSeaState({ niveauZhM: next });
            }}
          />
          <NumericDraftField
            testId="kd-input"
            label="Diffraction Kd"
            unit="-"
            value={seaState.kDiffraction}
            nullable
            positiveRequired
            step="0.02"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => actions.updateSeaState({ kDiffraction: next })}
          />
          <NumericDraftField
            testId="cot-pente-input"
            label="Avant-plage cot(m)"
            unit="H/V"
            value={seaState.cotPenteFond}
            nullable
            positiveRequired
            step="1"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => actions.updateSeaState({ cotPenteFond: next })}
          />
          <NumericDraftField
            testId="gamma-input"
            label="JONSWAP γ"
            unit="-"
            value={seaState.gamma}
            positiveRequired
            step="0.1"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => {
              if (next !== null) actions.updateSeaState({ gamma: next });
            }}
          />
          <NumericDraftField
            testId="h-pied-input"
            label="Profondeur pied d"
            unit="m"
            value={seaState.hPiedProtoM}
            nullable
            positiveRequired
            step="0.2"
            resetKey={resetKey}
            onDraftErrorChange={actions.setDraftError}
            onCommit={(next) => actions.updateSeaState({ hPiedProtoM: next })}
          />
        </div>
      </section>

      <section className="spatial-section-box">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold">Données Offshore : Table Traitée ou POT/GPD Brut</span>
        </div>

        <div className="spatial-subgrid-2">
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Mode d&apos;import</span></span>
            <select
              data-testid="metocean-mode-select"
              className="spatial-select"
              value={mode}
              onChange={(e) => setMode(e.target.value as MetoceanAnalyzeMode)}
            >
              <option value="table_csv">Table états de mer traités (CSV)</option>
              <option value="timeseries_csv">Série temporelle brute (CSV → POT/GPD)</option>
              <option value="netcdf_upload">Fichier Copernicus NetCDF (.nc)</option>
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              data-testid="metocean-upload-btn"
              className="spatial-pill-btn w-full justify-center"
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={13} aria-hidden />
              <span>Charger CSV / .nc</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,.nc,.cdf"
              className="sr-only"
              onChange={(e) => void handleFileImport(e)}
            />
          </div>
        </div>

        <div className="spatial-subgrid-3">
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Seuil q</span></span>
            <input
              type="number"
              step="0.01"
              min="0.5"
              max="0.99"
              className="spatial-input"
              value={seuilQuantile}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0 && v < 1) setSeuilQuantile(v);
              }}
            />
          </label>
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Déclust. (h)</span></span>
            <input
              type="number"
              step="6"
              min="6"
              className="spatial-input"
              value={delaiH}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) setDelaiH(v);
              }}
            />
          </label>
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Secteur °</span></span>
            <div className="flex gap-1">
              <input
                type="number"
                placeholder="Min"
                className="spatial-input"
                value={secteurMin}
                onChange={(e) => setSecteurMin(e.target.value)}
              />
              <input
                type="number"
                placeholder="Max"
                className="spatial-input"
                value={secteurMax}
                onChange={(e) => setSecteurMax(e.target.value)}
              />
            </div>
          </label>
        </div>

        <button
          type="button"
          data-testid="run-local-pot-btn"
          className="spatial-cta-pill w-full justify-center"
          disabled={metocean.status === "running"}
          onClick={handleLocalPot}
        >
          <span>
            {metocean.status === "running"
              ? "Calcul POT/GPD & Bootstrap IC95…"
              : "Analyser NetCDF local Bou-Ismail (POT/GPD)"}
          </span>
        </button>

        {metocean.error && (
          <div className="spatial-mini-note is-warn" role="alert">
            {metocean.error}
          </div>
        )}

        {metocean.result && (
          <div className="flex flex-col gap-2">
            {metocean.result.analyse && (
              <>
                <WaveRoseSvg sectors={metocean.result.analyse.rose_houles} />
                <div className="spatial-mini-note tabular-nums">
                  <strong>GPD ({metocean.result.analyse.gpd.methode})</strong> : u={metocean.result.analyse.gpd.seuil_u_m.toFixed(2)} m ·
                  ξ={metocean.result.analyse.gpd.xi.toFixed(3)} · σ={metocean.result.analyse.gpd.sigma.toFixed(3)} ·
                  {metocean.result.analyse.gpd.n_pics} pics ({metocean.result.analyse.gpd.lambda_annuel.toFixed(1)}/an) ·
                  IC95 {metocean.result.analyse.bootstrap_converged ? "convergé" : "partiel"}
                </div>
              </>
            )}

            <table className="spatial-data-table">
              <thead>
                <tr>
                  <th>Cas / TR</th>
                  <th>Hm0 (m)</th>
                  <th>Tp (s)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {metocean.result.cas_tempetes.map((storm, idx) => (
                  <tr key={`${storm.code}-${idx}`}>
                    <td>
                      {storm.code}
                      {storm.periode_retour_ans ? ` (${storm.periode_retour_ans}a)` : ""}
                    </td>
                    <td className="tabular-nums">
                      {storm.hm0_m.toFixed(2)}
                      {storm.ic95_m ? ` [${storm.ic95_m[0].toFixed(1)}–${storm.ic95_m[1].toFixed(1)}]` : ""}
                    </td>
                    <td className="tabular-nums">{storm.tp_s.toFixed(1)}</td>
                    <td>
                      <button
                        type="button"
                        data-testid={`inject-storm-btn-${idx}`}
                        className="spatial-pill-btn"
                        style={{ minHeight: 24, padding: "0 8px" }}
                        onClick={() => actions.injectMetoceanStorm(storm)}
                      >
                        <ArrowDownToLine size={12} aria-hidden />
                        <span>Injecter</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {catalog.copernicusSites && catalog.copernicusSites.length > 0 && (
        <section className="spatial-section-box">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">Catalogue Copernicus Algérie (V2)</span>
            <select
              aria-label="Site Copernicus Algérie"
              className="spatial-select"
              style={{ width: "auto", minHeight: 26 }}
              value={selectedCopSiteId}
              onChange={(e) => setSelectedCopSiteId(e.target.value)}
            >
              {catalog.copernicusSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {selectedCopSite && selectedCopSite.return_levels.length > 0 && (
            <table className="spatial-data-table">
              <thead>
                <tr>
                  <th>TR (ans)</th>
                  <th>Hm0 (m)</th>
                  <th>IC95</th>
                  <th>Étude</th>
                </tr>
              </thead>
              <tbody>
                {selectedCopSite.return_levels.slice(0, 6).map((rl) => (
                  <tr key={rl.return_period_years}>
                    <td className="tabular-nums">T={rl.return_period_years}</td>
                    <td className="tabular-nums">{rl.hs_m.toFixed(2)}</td>
                    <td className="tabular-nums">
                      {rl.ci95_m ? `${rl.ci95_m[0].toFixed(1)}–${rl.ci95_m[1].toFixed(1)}` : "--"}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="spatial-pill-btn"
                        style={{ minHeight: 24, padding: "0 8px" }}
                        onClick={() => handleInjectCopReturnLevel(rl)}
                      >
                        Injecter
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}

export function WorkbenchBathymetryStep() {
  const { state, actions } = useSpatialStudio();
  const { bathymetryPoints, azimutHouleDeg, azimutNormaleOuvrageDeg, bathymetryEval, study } = state;

  const updatePoint = (idx: number, patch: Partial<BathymetryPointDto>) => {
    const next = bathymetryPoints.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    actions.setBathymetryPoints(next);
  };

  const addPoint = () => {
    const last = bathymetryPoints[bathymetryPoints.length - 1] ?? { x_m: 1000, z_fond_zh_m: -15 };
    actions.setBathymetryPoints([
      ...bathymetryPoints,
      { x_m: last.x_m + 200, z_fond_zh_m: Math.min(-2, Number((last.z_fond_zh_m + 2).toFixed(1))) },
    ]);
  };

  const removePoint = (idx: number) => {
    if (bathymetryPoints.length <= 2) return;
    actions.setBathymetryPoints(bathymetryPoints.filter((_, i) => i !== idx));
  };

  return (
    <div className="flex flex-col gap-3">
      <section className="spatial-section-box">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <Compass size={13} aria-hidden />
            Profil Bathymétrique 1D (Large → Pied)
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {BATHY_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="spatial-pill-btn"
              style={{ minHeight: 26, padding: "0 8px" }}
              onClick={() => actions.setBathymetryPoints(preset.points)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="spatial-subgrid-2">
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Azimut houle</span><span>°N</span></span>
            <input
              type="number"
              step="1"
              data-testid="azimut-houle-input"
              className="spatial-input"
              value={azimutHouleDeg}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) actions.setOrientationAngles(v, azimutNormaleOuvrageDeg);
              }}
            />
          </label>
          <label className="spatial-field">
            <span className="spatial-field-label"><span>Normale ouvrage</span><span>°N</span></span>
            <input
              type="number"
              step="1"
              data-testid="azimut-normale-input"
              className="spatial-input"
              value={azimutNormaleOuvrageDeg}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) actions.setOrientationAngles(azimutHouleDeg, v);
              }}
            />
          </label>
        </div>

        <BathymetryChartSvg
          points={bathymetryPoints}
          result={bathymetryEval.result}
          niveauZhM={study.seaState.niveauZhM}
        />

        <div className="flex items-center justify-between">
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Stations (x croissant, z négatif sous ZH)
          </span>
          <button
            type="button"
            className="spatial-pill-btn"
            style={{ minHeight: 24, padding: "0 8px" }}
            onClick={addPoint}
          >
            <Plus size={12} aria-hidden />
            <span>Station</span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          {bathymetryPoints.map((pt, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
              <input
                type="number"
                step="10"
                aria-label={`Station ${idx + 1} distance x (m)`}
                className="spatial-input"
                value={pt.x_m}
                onChange={(e) => updatePoint(idx, { x_m: Number(e.target.value) })}
              />
              <input
                type="number"
                step="0.5"
                aria-label={`Station ${idx + 1} cote fond ZH (m)`}
                className="spatial-input"
                value={pt.z_fond_zh_m}
                onChange={(e) => updatePoint(idx, { z_fond_zh_m: Number(e.target.value) })}
              />
              <button
                type="button"
                aria-label={`Supprimer station ${idx + 1}`}
                className="spatial-rail-btn"
                style={{ width: 28, height: 28 }}
                disabled={bathymetryPoints.length <= 2}
                onClick={() => removePoint(idx)}
              >
                <Trash2 size={12} aria-hidden />
              </button>
            </div>
          ))}
        </div>

        <button
          type="button"
          data-testid="run-bathymetry-btn"
          className="spatial-cta-pill w-full justify-center"
          disabled={bathymetryEval.status === "running"}
          onClick={() => void actions.runBathymetryPropagation(true)}
        >
          <span>
            {bathymetryEval.status === "running"
              ? "Propagation Snell–Shoaling–Goda…"
              : "Propager Large → Pied d'ouvrage"}
          </span>
        </button>

        {bathymetryEval.error && (
          <div className="spatial-mini-note is-warn" role="alert">
            {bathymetryEval.error}
          </div>
        )}

        {bathymetryEval.result && (
          <div className="spatial-mini-note tabular-nums">
            <div>
              <strong>Pied d&apos;ouvrage</strong> : d={bathymetryEval.result.d_pied_m.toFixed(2)} m ·
              Hm0={bathymetryEval.result.hm0_pied_m.toFixed(2)} m · Hmax={bathymetryEval.result.h_max_pied_m.toFixed(2)} m
            </div>
            <div>
              β_pied={bathymetryEval.result.beta_pied_deg.toFixed(1)}° ·
              Tm-1,0={bathymetryEval.result.tm_minus_1_0_s.toFixed(2)} s ·
              Déferlement : {bathymetryEval.result.nb_stations_deferlantes} station(s)
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
