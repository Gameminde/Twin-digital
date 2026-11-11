import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { AttitudeSample } from "@sbg-ops/types";
import {
  isAbsoluteWallClock,
  sampleClock,
  sampleClockMs,
  samplesInClockWindow
} from "../lib/scientificTime.js";
import { Download, Maximize2, Minimize2, Pause, Play, Table2, LineChart } from "lucide-react";
import { MOTION_CHANNELS, type ChannelDescriptor, type ChannelKey } from "../lib/channelDisplay.js";
import {
  buildSeries,
  formatChannel,
  formatTick,
  nearestPoint,
  resolveScale,
  type ScaleMode,
  type TracePoint,
  type TraceScale,
  type TraceSeries
} from "../lib/traceSeries.js";
import { traceCanvasPixelRatio } from "../lib/traceRenderProfile.js";
import { axisColor, readVizTokens, type VizTokens } from "../lib/vizTokens.js";
import { useThemeSignal } from "../lib/useThemeMode.js";
import { useDistanceUnit } from "../lib/unitPreference";
import type { DistanceUnit } from "../lib/units";

/**
 * Motion traces — six small multiples, one per degree of freedom.
 *
 * Three things were wrong here beyond styling. It plotted four of the six measured
 * channels, so surge and sway were recorded but never shown. Every colour was a
 * hardcoded light-mode hex, which is why the plots could not follow a theme. And there
 * was no hover layer at all, so an operator could see a spike and had no way to ask
 * when it happened or how big it was.
 *
 * Hue encodes the body axis, so roll and surge are the same blue: they are both X. The
 * pairing is the point — a facet's identity comes from its title, unit and â†»/â†”/â†• glyph,
 * never from hue alone, which is what makes three hues enough for six facets.
 */

/** A time cursor shared by all six facets, so one hover reads the same instant everywhere. */
interface Cursor {
  ms: number;
  /** Which facet the pointer or focus is in; only that one draws a tooltip. */
  facet: ChannelKey;
}

export function TelemetryGraphs({
  samples,
  focused = false,
  onFocusToggle
}: {
  samples: AttitudeSample[];
  focused?: boolean;
  onFocusToggle?: () => void;
}) {
  const [windowSec, setWindowSec] = useState(30);
  const [scaleMode, setScaleMode] = useState<ScaleMode>("auto");
  const [paused, setPaused] = useState(false);
  const [tableView, setTableView] = useState(false);
  const [cursor, setCursor] = useState<Cursor | null>(null);

  const frozenRef = useRef<AttitudeSample[]>([]);
  const visibleSamples = paused ? frozenRef.current : samples;
  // Whether these samples carry a real wall-clock epoch or a relative/offset clock.
  // Computed once from the newest sample's basis and shared by the table and every
  // tooltip, so a device-relative stream never renders a fabricated 1970 time.
  const absoluteClock = useMemo(() => {
    if (visibleSamples.length === 0) return false;
    return isAbsoluteWallClock(sampleClock(visibleSamples[visibleSamples.length - 1]).basis);
  }, [visibleSamples]);
  const traceEntries = useMemo(
    () => MOTION_CHANNELS
      .map((channel) => ({ channel, series: buildSeries(visibleSamples, channel, windowSec) }))
      .filter((entry): entry is { channel: ChannelDescriptor; series: TraceSeries } => entry.series !== null),
    [visibleSamples, windowSec]
  );

  useEffect(() => {
    if (!paused) frozenRef.current = samples;
  }, [samples, paused]);

  const togglePause = () => {
    if (!paused) frozenRef.current = samples;
    setPaused((value) => !value);
  };

  // A cursor pinned to a timestamp that has scrolled out of the window would report a
  // value from outside the plot, so it is dropped when the window or the data changes.
  useEffect(() => setCursor(null), [windowSec, tableView]);
  useEffect(() => {
    if (cursor && !traceEntries.some(({ channel }) => channel.key === cursor.facet)) setCursor(null);
  }, [cursor, traceEntries]);

  const clearCursor = useCallback((facet: ChannelKey) => {
    setCursor((current) => (current?.facet === facet ? null : current));
  }, []);

  return (
    <div className="telemetry-panel">
      <div className="telemetry-toolbar">
        <div>
          <span className="section-kicker">Motion traces</span>
          <h3>Traces</h3>
        </div>
        <div className="plot-actions">
          <label>
            Window
            <select value={windowSec} onChange={(event) => setWindowSec(Number(event.target.value))}>
              <option value={10}>10 s</option>
              <option value={30}>30 s</option>
              <option value={60}>60 s</option>
            </select>
          </label>
          <label>
            Scale
            <select value={scaleMode} onChange={(event) => setScaleMode(event.target.value as ScaleMode)}>
              <option value="auto">Auto</option>
              <option value="fixed">Fixed</option>
            </select>
          </label>
          <button type="button" onClick={togglePause} aria-pressed={paused} aria-label={paused ? "Resume traces" : "Pause traces"} title={paused ? "Resume traces" : "Pause traces"}>
            {paused ? <Play size={13} aria-hidden /> : <Pause size={13} aria-hidden />}
          </button>
          <button type="button" onClick={() => setTableView((value) => !value)} aria-pressed={tableView} aria-label={tableView ? "Show plots" : "Show table"} title={tableView ? "Show plots" : "Show table"}>
            {tableView ? <LineChart size={13} aria-hidden /> : <Table2 size={13} aria-hidden />}
          </button>
          {onFocusToggle && (
            <button type="button" onClick={onFocusToggle} aria-pressed={focused} aria-label={focused ? "Restore traces" : "Expand traces"} title={focused ? "Restore traces" : "Expand traces"}>
              {focused ? <Minimize2 size={13} aria-hidden /> : <Maximize2 size={13} aria-hidden />}
            </button>
          )}
          <button type="button" onClick={() => exportCsv(samples)} aria-label="Export traces CSV" title="Export traces CSV">
            <Download size={13} aria-hidden />
          </button>
        </div>
      </div>

      {paused && (
        <p className="trace-frozen-note" role="status">
          Paused — showing the buffer as of the pause. Acquisition and recording are unaffected.
        </p>
      )}

      {tableView ? (
        <TraceTable samples={visibleSamples} windowSec={windowSec} channels={traceEntries.map(({ channel }) => channel)} />
      ) : (
        <div className={`plots-grid ${focused ? "grid-matrix" : "grid-strip"}`}>
          {traceEntries.length === 0 && <div className="empty-state">No measured motion traces in the last {windowSec} s.</div>}
          {traceEntries.map(({ channel, series }) => (
            <ChannelPlot
              key={channel.key}
              channel={channel}
              series={series}
              windowSec={windowSec}
              scaleMode={scaleMode}
              cursor={cursor}
              absoluteClock={absoluteClock}
              onCursorChange={setCursor}
              onCursorClear={clearCursor}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Facet padding, chosen from the measured width.
 *
 * Six facets across a 168px-tall strip leaves each one about 150px wide, and a 44px
 * label gutter would spend a third of that on two tick labels. Below the threshold the
 * facet becomes a full-bleed shape-over-time trace and the numbers are read from its
 * header, the cursor tooltip, or the table view — rather than drawing labels that
 * overlap. Expanding to the matrix layout crosses back over the threshold, so the same
 * facet gains its axis labels when there is room for them.
 *
 * One function serves the drawing, the pointer mapping and the tooltip, because three
 * different notions of where the plot area starts is how a crosshair ends up offset
 * from the value it claims to mark.
 */
function padFor(width: number): { left: number; right: number; top: number; bottom: number; compact: boolean } {
  const compact = width < 210;
  return compact
    ? { left: 6, right: 6, top: 4, bottom: 4, compact }
    : { left: 44, right: 10, top: 10, bottom: 16, compact };
}

function ChannelPlot({
  channel,
  series,
  windowSec,
  scaleMode,
  cursor,
  absoluteClock,
  onCursorChange,
  onCursorClear
}: {
  channel: ChannelDescriptor;
  series: TraceSeries;
  windowSec: number;
  scaleMode: ScaleMode;
  cursor: Cursor | null;
  absoluteClock: boolean;
  onCursorChange: (cursor: Cursor) => void;
  onCursorClear: (facet: ChannelKey) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeSignal = useThemeSignal();
  const distanceUnit = useDistanceUnit();
  const [canvasWidth, setCanvasWidth] = useState(0);
  const scale = useMemo(() => resolveScale(series, channel, scaleMode), [series, channel, scaleMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const render = () => {
      setCanvasWidth((current) => (current === canvas.clientWidth ? current : canvas.clientWidth));
      draw(canvas, series, scale, channel, readVizTokens(canvas), cursor?.ms, distanceUnit);
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [series, scale, channel, cursor?.ms, themeSignal]);

  const cursorPoint = cursor ? nearestPoint(series.points, cursor.ms) : null;

  /** Pointer x â†’ the timestamp under it, in the same coordinate space the canvas draws in. */
  const timeAt = useCallback(
    (clientX: number): number | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const pad = padFor(rect.width);
      const plotWidth = Math.max(1, rect.width - pad.left - pad.right);
      const ratio = (clientX - rect.left - pad.left) / plotWidth;
      return series.start + Math.min(1, Math.max(0, ratio)) * (series.end - series.start);
    },
    [series]
  );

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const ms = timeAt(event.clientX);
    if (ms !== null) onCursorChange({ ms, facet: channel.key });
  };

  /**
   * Keyboard parity for the hover layer.
   *
   * Arrows step point to point rather than by pixel, so the cursor always sits on a real
   * sample and the tooltip reports a measurement rather than an interpolation.
   */
  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (series.points.length === 0) return;
    const currentIndex = cursorPoint ? cursorPoint.index : series.points.length - 1;
    let nextIndex = currentIndex;
    if (event.key === "ArrowLeft") nextIndex = currentIndex - 1;
    else if (event.key === "ArrowRight") nextIndex = currentIndex + 1;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = series.points.length - 1;
    else if (event.key === "Escape") {
      onCursorClear(channel.key);
      return;
    } else return;
    event.preventDefault();
    const clamped = Math.min(series.points.length - 1, Math.max(0, nextIndex));
    onCursorChange({ ms: series.points[clamped].t, facet: channel.key });
  };

  /*
    The header carries identity plus source state, and no live numeric value.
    A measured layout probe found the p–p pill that used to sit here clipped by 10–28px in
    every facet at strip width — `Latest 0.010 mp–p 0.024` with the unit swallowed and the
    figure cut mid-digit, which reads as a different value rather than as a truncation. The
    fix is removal, not a smaller font: ExtremaPanel already reports peak-to-peak for all six
    channels over the same analysis window, so the pill was duplicating a number it could not
    fit. Identity may truncate here; a figure may not.
  */
  return (
    <figure className="plot">
      <figcaption className="plot-header">
        <span className="plot-legend">
          <i className={`axis-swatch axis-${channel.axis}`} aria-hidden />
          <span aria-hidden>{channel.glyph}</span>
          {channel.label}
          <small>{channel.unit === "°" ? "deg" : "m"}</small>
        </span>
        <span className="plot-meta" title={`${series.count} samples in this trace window`}>
          {series.count} pts
        </span>
      </figcaption>

      <div className="plot-canvas-wrap">
        <canvas
          ref={canvasRef}
          tabIndex={0}
          role="img"
          aria-label={ariaLabel(channel, series, windowSec, distanceUnit)}
          onPointerMove={onPointerMove}
          onPointerLeave={() => onCursorClear(channel.key)}
          onFocus={() => {
            if (series.points.length) onCursorChange({ ms: series.points[series.points.length - 1].t, facet: channel.key });
          }}
          onBlur={() => onCursorClear(channel.key)}
          onKeyDown={onKeyDown}
        />
        {cursor?.facet === channel.key && cursorPoint && (
          <TraceTooltip point={cursorPoint.point} channel={channel} series={series} pad={padFor(canvasWidth)} absoluteClock={absoluteClock} />
        )}
      </div>
    </figure>
  );
}

/**
 * The tooltip is positioned in percent of the plot area rather than in pixels so it
 * tracks a resize without a second measurement pass, and it flips side at the midpoint
 * so it never leaves the facet.
 */
function TraceTooltip({
  point,
  channel,
  series,
  pad,
  absoluteClock
}: {
  point: TracePoint;
  channel: ChannelDescriptor;
  series: TraceSeries;
  pad: { left: number; right: number };
  /** True only when the underlying clock is a real wall-clock epoch. */
  absoluteClock: boolean;
}) {
  const distanceUnit = useDistanceUnit();
  const ratio = (point.t - series.start) / Math.max(1, series.end - series.start);
  const pastMiddle = ratio > 0.5;
  // A device-relative or host-monotonic clock is NOT an epoch. Rendering it through
  // `new Date(...)` prints 1970-01-01T00:00:04.321Z, i.e. a fabricated time of day for
  // a stream that has none. Elapsed-from-window-start is the honest representation.
  const timeText = absoluteClock
    ? new Date(point.t).toISOString().slice(11, 23)
    : `+${((point.t - series.start) / 1000).toFixed(2)} s`;
  return (
    <div
      className={`trace-tooltip ${pastMiddle ? "flip" : ""}`}
      style={{ left: `calc(${pad.left}px + ${ratio} * (100% - ${pad.left + pad.right}px))` }}
      role="status"
    >
      <strong className="readout">{formatChannel(point.v, channel, distanceUnit)}</strong>
      <span className="readout">{timeText}</span>
      <small>
        {channel.label} · {channel.unit === "°" ? "degrees" : "metres"}
      </small>
    </div>
  );
}

/** The table view: the same window, as numbers. Also the documented relief for light-mode aqua. */
function TraceTable({
  samples,
  windowSec,
  channels
}: {
  samples: AttitudeSample[];
  windowSec: number;
  channels: readonly ChannelDescriptor[];
}) {
  const distanceUnit = useDistanceUnit();
  const rows = useMemo(() => {
    if (samples.length === 0) return { rows: [], absolute: false, originMs: 0 };
    const reference = samples[samples.length - 1];
    const referenceClock = sampleClock(reference);
    // One family AND one clock domain, so a mid-run timing-basis switch cannot silently
    // widen this table from the declared window to the whole buffer.
    const inWindow = samplesInClockWindow(samples, reference, windowSec);
    // At 40 Hz a 30 s window is 1200 rows; showing every 25th keeps the table readable
    // while stating the stride, so nobody reads it as the full record.
    const stride = Math.max(1, Math.ceil(inWindow.length / 48));
    const kept = inWindow.filter((_, index) => index % stride === 0);
    const absolute = isAbsoluteWallClock(referenceClock.basis);
    const originMs = absolute
      ? referenceClock.ms - windowSec * 1000
      : (inWindow[0] ? sampleClock(inWindow[0]).ms : referenceClock.ms);
    return { rows: kept.map((sample) => ({ sample, stride })), absolute, originMs };
  }, [samples, windowSec]);

  if (rows.rows.length === 0) {
    return <div className="empty-state">No samples in the last {windowSec} s.</div>;
  }

  if (channels.length === 0) {
    return <div className="empty-state">No measured motion channels in the last {windowSec} s.</div>;
  }

  // A device-relative or host-monotonic clock is NOT a wall clock: rendering it through
  // `new Date(ms).toISOString()` printed 1970-01-01T00:00:04.321Z for a TSS1 run under a
  // column headed "UTC". Elapsed time is the honest representation of a relative clock.
  const clockLabel = rows.absolute ? "Sample clock (UTC)" : "Elapsed from window start";
  const renderClock = (sample: AttitudeSample) => {
    const ms = sampleClockMs(sample);
    if (!Number.isFinite(ms)) return "--";
    if (rows.absolute) return new Date(ms).toISOString().slice(11, 23);
    const elapsedS = (ms - rows.originMs) / 1000;
    return `+${elapsedS.toFixed(3)} s`;
  };

  return (
    <div className="trace-table-wrap">
      <table className="trace-table">
        <caption>
          Every {rows.rows[0].stride === 1 ? "sample" : `${rows.rows[0].stride}${ordinal(rows.rows[0].stride)} sample`} in the last {windowSec} s.
          Values are as measured; blanks mean the channel had no source.
          {rows.absolute ? "" : " The source clock is device-relative, so elapsed time is shown rather than a UTC wall clock."}
        </caption>
        <thead>
          <tr>
            <th scope="col">{clockLabel}</th>
            {channels.map((channel) => (
              <th scope="col" key={channel.key}>
                <span className={`axis-swatch axis-${channel.axis}`} aria-hidden />
                {channel.label}
                <small>{channel.unit === "°" ? "°" : distanceUnit}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.rows.map(({ sample }) => (
            <tr key={`${sampleClockMs(sample)}-${sample.hostChunkSampleIndex ?? ""}`}>
              <th scope="row" className="readout">
                {renderClock(sample)}
              </th>
              {channels.map((channel) => {
                const value = sample[channel.key];
                return (
                  <td key={channel.key} className="readout">
                    {typeof value === "number" && Number.isFinite(value) ? formatChannel(value, channel, distanceUnit) : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ==========================================================================
   Drawing
   ========================================================================== */

function draw(
  canvas: HTMLCanvasElement,
  series: TraceSeries | null,
  scale: TraceScale,
  channel: ChannelDescriptor,
  tokens: VizTokens,
  cursorMs: number | undefined,
  distanceUnit: DistanceUnit
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width <= 1 || height <= 1) return;

  const dpr = traceCanvasPixelRatio(window.devicePixelRatio || 1);
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = tokens.surface;
  ctx.fillRect(0, 0, width, height);

  const pad = padFor(width);
  const plotWidth = Math.max(1, width - pad.left - pad.right);
  const plotHeight = Math.max(1, height - pad.top - pad.bottom);
  const mono = "10px 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

  // Recessive grid: horizontal only. Vertical lines competed with the trace for
  // attention while adding nothing — the time axis is labelled, not measured off.
  ctx.strokeStyle = tokens.gridMajor;
  ctx.lineWidth = 1;
  for (let index = 0; index <= 4; index++) {
    const y = Math.round(pad.top + (plotHeight * index) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
  }

  if (!series) {
    ctx.fillStyle = tokens.inkMuted;
    ctx.font = mono;
    ctx.textAlign = "left";
    ctx.fillText("no source", pad.left + 6, pad.top + plotHeight / 2);
    return;
  }

  const xOf = (t: number) => pad.left + ((t - series.start) / Math.max(1, series.end - series.start)) * plotWidth;
  const range = Math.max(1e-9, scale.max - scale.min);
  const yOf = (value: number) => pad.top + (1 - (value - scale.min) / range) * plotHeight;

  // Zero line, solid. It was dashed, which read as an annotation; equilibrium is a
  // measured reference, so it is drawn as one — one step darker than the grid.
  if (!scale.circular && scale.min < 0 && scale.max > 0) {
    ctx.strokeStyle = tokens.axisRule;
    ctx.lineWidth = 1;
    const zeroY = Math.round(yOf(0)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, zeroY);
    ctx.lineTo(width - pad.right, zeroY);
    ctx.stroke();
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.left, pad.top - 1, plotWidth, plotHeight + 2);
  ctx.clip();
  ctx.strokeStyle = axisColor(tokens, channel.axis);
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let index = 0; index < series.points.length; index++) {
    const point = series.points[index];
    const previous = index > 0 ? series.points[index - 1] : undefined;
    // A compass reading crossing north jumps 359 â†’ 1; joining those would draw a
    // vertical stroke across the whole facet for a motion of two degrees.
    const wrapped = scale.circular && previous !== undefined && Math.abs(point.v - previous.v) > 180;
    // A dropout is not a measurement. Joining across one draws a straight ramp between
    // two real samples with nothing in between, and because the extent is computed
    // pre-decimation the amplitude stays honest, which makes the invented shape more
    // believable rather than less. Break the path instead so the gap reads as a gap.
    const medianDt = series.medianDtMs ?? null;
    const gap =
      previous !== undefined &&
      medianDt !== null &&
      medianDt > 0 &&
      point.t - previous.t > medianDt * 2.5;
    if (index === 0 || wrapped || gap) ctx.moveTo(xOf(point.t), yOf(point.v));
    else ctx.lineTo(xOf(point.t), yOf(point.v));
  }
  ctx.stroke();
  ctx.restore();

  // Axis labels: the extremes of the scale, plus the window span. A compact facet has
  // no gutter to put them in, so it omits them rather than overprinting the trace — the
  // header, the cursor tooltip and the table view all still carry the numbers.
  if (!pad.compact) {
    ctx.fillStyle = tokens.inkMuted;
    ctx.font = mono;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(formatTick(scale.max, channel, distanceUnit), pad.left - 6, pad.top + 4);
    ctx.fillText(formatTick(scale.min, channel, distanceUnit), pad.left - 6, height - pad.bottom - 4);

    ctx.textAlign = "left";
    ctx.fillText(`−${Math.round((series.end - series.start) / 1000)} s`, pad.left + 2, height - pad.bottom + 7);
    ctx.textAlign = "right";
    ctx.fillText("now", width - pad.right, height - pad.bottom + 7);
  }

  if (cursorMs === undefined) return;
  const hit = nearestPoint(series.points, cursorMs);
  if (!hit) return;

  const cursorX = Math.round(xOf(hit.point.t)) + 0.5;
  ctx.strokeStyle = tokens.inkMuted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cursorX, pad.top);
  ctx.lineTo(cursorX, height - pad.bottom);
  ctx.stroke();

  // A 2px surface ring keeps the marker legible where it lands on the trace itself.
  const cursorY = yOf(hit.point.v);
  ctx.fillStyle = tokens.surface;
  ctx.beginPath();
  ctx.arc(xOf(hit.point.t), cursorY, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = axisColor(tokens, channel.axis);
  ctx.beginPath();
  ctx.arc(xOf(hit.point.t), cursorY, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Why a facet is empty, when the reason is known.
 *
 * TSS1 carries no heading field, so "no source" for yaw under TSS1 is the protocol
 * working correctly rather than a fault — worth saying, because the operator's next
 * move differs.
 */
function ariaLabel(channel: ChannelDescriptor, series: TraceSeries, windowSec: number, distanceUnit: DistanceUnit): string {
  return (
    `${channel.label} over the last ${windowSec} seconds, ${series.count} samples. ` +
    `Minimum ${formatChannel(series.min, channel, distanceUnit)}, maximum ${formatChannel(series.max, channel, distanceUnit)}. ` +
    `Focus this plot and use the arrow keys to read individual samples, or switch to the table view.`
  );
}

function ordinal(value: number): string {
  const rem100 = value % 100;
  if (rem100 >= 11 && rem100 <= 13) return "th";
  if (value % 10 === 1) return "st";
  if (value % 10 === 2) return "nd";
  if (value % 10 === 3) return "rd";
  return "th";
}

/* ==========================================================================
   Export
   ========================================================================== */

function utcIsoFromMicroseconds(timestampUs: number): string {
  const wholeMs = Math.floor(timestampUs / 1000);
  const microRemainder = Math.abs(Math.trunc(timestampUs - wholeMs * 1000));
  return new Date(wholeMs).toISOString().replace(
    /\.\d{3}Z$/,
    `.${String(wholeMs % 1000).padStart(3, "0")}${String(microRemainder).padStart(3, "0")}Z`
  );
}

const EXPORT_COLUMNS = [
  "timestampUtcIso",
  "timestampUs",
  "timestampSource",
  "sampleSequence",
  "hostTimestampMs",
  "hostUtcIso",
  "hostMonotonicMs",
  "hostChunkSequence",
  "hostChunkSampleIndex",
  "hostChunkSampleCount",
  "deviceTimestampUs",
  "deviceTimestampExtendedUs",
  "deviceTimeEpoch",
  "deviceUtcTimestampMs",
  "deviceUtcTimestampUs",
  "deviceUtcAccurate",
  "scientificUtcIso",
  "scientificTimestampUs",
  "timingBasis",
  "timingQuality",
  "source",
  "originalSource",
  "rollDeg",
  "pitchDeg",
  "yawDeg",
  "heaveM",
  "surgeM",
  "swayM",
  "heavePeriodSec",
  "accelXMps2",
  "accelYMps2",
  "accelZMps2",
  "velXMps",
  "velYMps",
  "velZMps",
  "quality",
  "status",
  "raw"
] as const;

/**
 * Buffer export. It writes the whole buffer, not the visible window or the decimated
 * series — a file that silently dropped the peaks the operator was looking at would be
 * worse than no export.
 */
function exportCsv(samples: AttitudeSample[]): void {
  if (samples.length === 0) return;
  const rows = samples.map((sample) => {
    const timestampUs = sample.scientificTimestampUs ?? Math.round(sample.hostTimestampMs * 1000);
    const timestampSource = sample.scientificTimestampUs !== undefined ? (sample.timingBasis ?? "scientific") : "host-receive";
    const sampleSequence =
      sample.hostChunkSequence !== undefined
        ? sample.hostChunkSampleIndex !== undefined
          ? `${sample.hostChunkSequence}:${sample.hostChunkSampleIndex}`
          : String(sample.hostChunkSequence)
        : "";
    return [
      utcIsoFromMicroseconds(timestampUs),
      timestampUs,
      timestampSource,
      sampleSequence,
      sample.hostTimestampMs,
      new Date(sample.hostTimestampMs).toISOString(),
      sample.hostMonotonicMs ?? "",
      sample.hostChunkSequence ?? "",
      sample.hostChunkSampleIndex ?? "",
      sample.hostChunkSampleCount ?? "",
      sample.deviceTimestampUs ?? "",
      sample.deviceTimestampExtendedUs ?? "",
      sample.deviceTimeEpoch ?? "",
      sample.deviceUtcTimestampMs ?? "",
      sample.deviceUtcTimestampUs ?? "",
      sample.deviceUtcAccurate === undefined ? "" : sample.deviceUtcAccurate ? 1 : 0,
      sample.scientificTimestampUs !== undefined ? utcIsoFromMicroseconds(sample.scientificTimestampUs) : "",
      sample.scientificTimestampUs ?? "",
      sample.timingBasis ?? "",
      sample.timingQuality ?? "",
      sample.source,
      sample.originalSource ?? "",
      sample.rollDeg ?? "",
      sample.pitchDeg ?? "",
      sample.yawDeg ?? "",
      sample.heaveM ?? "",
      sample.surgeM ?? "",
      sample.swayM ?? "",
      sample.heavePeriodSec ?? "",
      sample.accelXMps2 ?? "",
      sample.accelYMps2 ?? "",
      sample.accelZMps2 ?? "",
      sample.velXMps ?? "",
      sample.velYMps ?? "",
      sample.velZMps ?? "",
      sample.quality,
      `"${(sample.status ?? "").replace(/"/g, '""')}"`,
      `"${(sample.raw ?? "").replace(/"/g, '""')}"`
    ].join(",");
  });
  const csv = `${EXPORT_COLUMNS.join(",")}\n${rows.join("\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `sbg-telemetry-buffer-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
