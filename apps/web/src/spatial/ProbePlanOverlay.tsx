import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Compass, Crosshair, Plus, Trash2, X } from "lucide-react";
import type { SmartProbePlanId } from "./types.js";
import { useSpatialStudio } from "./useSpatialStudioState.js";

const SMART_PLANS: readonly {
  readonly id: SmartProbePlanId;
  readonly label: string;
  readonly subtitle: string;
}[] = [
  { id: "mansard_3", label: "Mansard–Funke (3 sondes)", subtitle: "Auto-calibré Lp · Δx₁₂=0,10 Lp" },
  { id: "zelt_4", label: "Zelt–Skjelbreia (4 sondes)", subtitle: "Moindres carrés 1D robuste" },
  { id: "cerc_pentagon_5", label: "Pentagone CERC (5 sondes 3D)", subtitle: "Spectre directionnel S(f,θ)" },
  { id: "shoaling_line_6", label: "Ligne Propagation (6 sondes)", subtitle: "Large → Pied d'ouvrage" },
  { id: "musoir_6", label: "Profil Musoir & Diffraction", subtitle: "Contournement & réfraction" },
  { id: "ouvrage_complet", label: "Complet (Houle + Pression + Bac)", subtitle: "3 sondes + P1/P2 + Bac crête" },
];

export function ProbePlanOverlay({
  forceVisible = false,
}: {
  readonly forceVisible?: boolean;
} = {}) {
  const { state, actions } = useSpatialStudio();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [clickPlaceMode, setClickPlaceMode] = useState<boolean>(false);

  if (!forceVisible && !state.probePlanOpen) return null;

  const { basin, probes, selectedProbeId, probeSpacing, study } = state;
  const len = basin.lengthM > 0 ? basin.lengthM : 36.3;
  const wid = basin.widthM > 0 ? basin.widthM : 26.0;
  const halfW = wid * 0.5;
  const betaRad = (study.seaState.betaDeg * Math.PI) / 180;

  const W = 420;
  const H = 210;
  const padL = 36;
  const padR = 22;
  const padT = 22;
  const padB = 26;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const sx = (xBasinM: number) => padL + (Math.max(0, Math.min(len, xBasinM)) / len) * innerW;
  const sy = (zBasinM: number) => padT + ((zBasinM + halfW) / Math.max(0.2, wid)) * innerH;

  const clientToBasin = (clientX: number, clientY: number): { x: number; z: number } | null => {
    const el = svgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const px = ((clientX - rect.left) / Math.max(1, rect.width)) * W;
    const py = ((clientY - rect.top) / Math.max(1, rect.height)) * H;
    const xFrac = Math.max(0.02, Math.min(0.98, (px - padL) / innerW));
    const yFrac = Math.max(0.04, Math.min(0.96, (py - padT) / innerH));
    const xBasin = Number((xFrac * len).toFixed(2));
    const zBasin = wid <= 1.8 ? 0 : Number(((yFrac - 0.5) * wid).toFixed(2));
    return { x: xBasin, z: zBasin };
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingId) return;
    const pt = clientToBasin(e.clientX, e.clientY);
    if (!pt) return;
    actions.updateProbe(draggingId, { xBasinM: pt.x, zBasinM: pt.z });
  };

  const handleSvgPointerUp = () => {
    if (draggingId) setDraggingId(null);
  };

  const handleSvgClick = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!clickPlaceMode || draggingId || !selectedProbeId) return;
    const pt = clientToBasin(e.clientX, e.clientY);
    if (!pt) return;
    actions.updateProbe(selectedProbeId, { xBasinM: pt.x, zBasinM: pt.z });
  };

  const structX = Math.max(2.4, len - Math.min(5.8, Math.max(2.2, len * 0.17)));
  const absorberX = Math.max(structX + 1.2, len - Math.min(len * 0.22, 3.5));
  const selectedProbe = probes.find((p) => p.id === selectedProbeId) ?? probes[0] ?? null;
  const resistiveOrdered = probes
    .filter((p) => p.typeCapteur.kind === "sonde_resistive")
    .slice()
    .sort((a, b) => a.xBasinM - b.xBasinM);
  const resistiveCount = resistiveOrdered.length;

  return (
    <section
      data-testid="probe-plan-overlay"
      className="spatial-probe-plan-card spatial-glass"
      aria-label="Plan de Sondes interactif 2D et 3D"
    >
      <div className="spatial-inspector-head">
        <div className="flex items-center gap-2">
          <Compass size={15} aria-hidden />
          <h2 className="spatial-inspector-title">Plan de Sondes Interactif (2D / 3D)</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="spatial-pill-btn"
            style={{ minHeight: 26, padding: "0 8px" }}
            onClick={() => {
              actions.setSceneViewMode("basin");
              actions.setActiveCameraPreset("top_probes");
            }}
          >
            Vue Bassin 3D
          </button>
          {!forceVisible && (
            <button
              type="button"
              aria-label="Fermer le plan de sondes"
              className="spatial-rail-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => actions.setProbePlanOpen(false)}
            >
              <X size={14} aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {SMART_PLANS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`smart-plan-btn-${preset.id}`}
            className="spatial-section-box text-left cursor-pointer hover:border-[var(--accent-primary)] transition-colors"
            style={{ padding: "7px 8px", gap: 2 }}
            onClick={() => actions.applySmartProbePlan(preset.id)}
          >
            <span className="text-xs font-semibold">{preset.label}</span>
            <span className="text-xs" style={{ color: "var(--text-secondary)", fontSize: "var(--text-2xs)" }}>
              {preset.subtitle}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span style={{ color: "var(--text-secondary)" }}>
            Glissez une sonde sur le plan 2D (ou directement dans la 3D) — {len.toFixed(1)} × {wid.toFixed(1)} m
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="probe-click-place-toggle"
              className={`spatial-pill-btn${clickPlaceMode ? " active" : ""}`}
              style={{ minHeight: 24, padding: "0 8px" }}
              onClick={() => setClickPlaceMode((v) => !v)}
            >
              <Crosshair size={12} aria-hidden />
              <span>{clickPlaceMode ? "Clic actif" : "Placer au clic"}</span>
            </button>
            <button
              type="button"
              className="spatial-pill-btn"
              style={{ minHeight: 24, padding: "0 8px" }}
              onClick={actions.addProbe}
            >
              <Plus size={12} aria-hidden />
              <span>Sonde</span>
            </button>
          </div>
        </div>

        <svg
          ref={svgRef}
          data-testid="probe-plan-2d-map"
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] select-none"
          role="img"
          aria-label="Vue en plan 2D interactive du bassin et du réseau de sondes"
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerLeave={handleSvgPointerUp}
          onPointerDown={handleSvgClick}
        >
          {/* Basin perimeter */}
          <rect
            x={padL}
            y={padT}
            width={innerW}
            height={innerH}
            fill="rgba(14, 116, 144, 0.14)"
            stroke="var(--border-default)"
            strokeWidth={1.5}
          />
          {/* Useful test vein */}
          <rect
            x={sx(len * 0.08)}
            y={padT + innerH * 0.08}
            width={Math.max(10, sx(absorberX) - sx(len * 0.08))}
            height={innerH * 0.84}
            fill="none"
            stroke="var(--accent-primary)"
            strokeOpacity={0.35}
            strokeDasharray="4 3"
          />
          {/* Wavemaker paddles at X=0 */}
          <rect x={padL - 5} y={padT} width={5} height={innerH} fill="#0284c7" />
          {/* Absorber beach */}
          <rect
            x={sx(absorberX)}
            y={padT}
            width={Math.max(4, padL + innerW - sx(absorberX))}
            height={innerH}
            fill="rgba(100, 116, 139, 0.38)"
          />
          {/* Coastal structure footprint */}
          <rect
            x={sx(structX - Math.min(2.2, len * 0.06))}
            y={padT + innerH * 0.14}
            width={Math.max(12, (Math.min(3.0, len * 0.09) / len) * innerW)}
            height={innerH * 0.72}
            rx={3}
            fill="rgba(148, 163, 184, 0.55)"
            stroke="#cbd5e1"
            strokeWidth={1.2}
          />
          {/* Incident wave direction arrow */}
          <line
            x1={padL + 16}
            y1={padT + innerH * 0.5}
            x2={padL + 16 + Math.cos(betaRad) * 44}
            y2={padT + innerH * 0.5 + Math.sin(betaRad) * 44}
            stroke="#38bdf8"
            strokeWidth={2}
          />
          <text x={padL + 18} y={padT + 14} fontSize={10} fill="#38bdf8">
            Batteur (β={study.seaState.betaDeg.toFixed(0)}°)
          </text>
          <text x={sx(structX)} y={padT + 14} textAnchor="middle" fontSize={10} fill="var(--text-secondary)">
            Ouvrage
          </text>

          {/* Spacing dimension lines between consecutive resistive probes */}
          {resistiveOrdered.map((p, idx) => {
            if (idx === resistiveOrdered.length - 1) return null;
            const next = resistiveOrdered[idx + 1];
            const dx = Math.abs(next.xBasinM - p.xBasinM);
            const x1 = sx(p.xBasinM);
            const y1 = sy(p.zBasinM);
            const x2 = sx(next.xBasinM);
            const y2 = sy(next.zBasinM);
            return (
              <g key={`dx-${p.id}-${next.id}`}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={probeSpacing.hasSingularityRisk ? "#ef4444" : "#10b981"}
                  strokeWidth={1.6}
                  strokeDasharray="3 2"
                />
                <text
                  x={(x1 + x2) * 0.5}
                  y={(y1 + y2) * 0.5 - 8}
                  textAnchor="middle"
                  fontSize={9.5}
                  fill={probeSpacing.hasSingularityRisk ? "#fca5a5" : "#6ee7b7"}
                >
                  {dx.toFixed(2)}m
                </text>
              </g>
            );
          })}

          {/* Interactive draggable sensor markers */}
          {probes.map((probe) => {
            const cx = sx(probe.xBasinM);
            const cy = sy(probe.zBasinM);
            const isSel = probe.id === selectedProbeId;
            const fill =
              probe.typeCapteur.kind === "capteur_pression_wall"
                ? "#38bdf8"
                : probe.typeCapteur.kind === "bac_franchissement"
                  ? "#10b981"
                  : isSel
                    ? "#f59e0b"
                    : "#22d3ee";
            return (
              <g
                key={probe.id}
                style={{ cursor: "grab" }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  actions.setSelectedProbeId(probe.id);
                  setDraggingId(probe.id);
                }}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSel ? 8.5 : 6.5}
                  fill={fill}
                  stroke="#0f172a"
                  strokeWidth={1.5}
                />
                <text
                  x={cx}
                  y={cy + 18}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={isSel ? "700" : "500"}
                  fill="var(--text-primary)"
                >
                  {probe.id}
                </text>
              </g>
            );
          })}

          {/* Axis ticks */}
          <text x={padL} y={H - 7} fontSize={10} fill="var(--text-secondary)">X=0 m</text>
          <text x={padL + innerW * 0.5} y={H - 7} textAnchor="middle" fontSize={10} fill="var(--text-secondary)">
            X={(len * 0.5).toFixed(1)} m
          </text>
          <text x={padL + innerW} y={H - 7} textAnchor="end" fontSize={10} fill="var(--text-secondary)">
            X={len.toFixed(1)} m
          </text>
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div
          className={`spatial-mini-note flex-1 tabular-nums${probeSpacing.hasOverlap || probeSpacing.hasSingularityRisk ? " is-warn" : ""}`}
          style={{ padding: "6px 9px" }}
        >
          <strong>Mansard–Funke ({resistiveCount} sondes)</strong> :{" "}
          {probeSpacing.messages.length > 0
            ? probeSpacing.messages.join(" · ")
            : "Espacements non singuliers vérifiés (sin² kₓΔx ≥ 0,08)"}
        </div>

        {selectedProbe && (
          <div className="flex items-center gap-1.5 tabular-nums">
            <span className="spatial-inspector-tag">
              {selectedProbe.id} : X={selectedProbe.xBasinM.toFixed(2)} m · Y={selectedProbe.zBasinM.toFixed(2)} m
            </span>
            <button
              type="button"
              aria-label={`Supprimer la sonde ${selectedProbe.id}`}
              className="spatial-rail-btn"
              style={{ width: 26, height: 26 }}
              disabled={selectedProbe.typeCapteur.kind === "sonde_resistive" && resistiveCount <= 3}
              onClick={() => actions.removeProbe(selectedProbe.id)}
            >
              <Trash2 size={12} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
