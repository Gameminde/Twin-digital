import { Cpu } from "lucide-react";
import type { ConnectionState } from "@sbg-ops/types";
import { formatCount, formatHz, formatPercent } from "../../lib/derivedMetrics";
import { formatAge } from "../../lib/channelDisplay";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { NotMeasured } from "./TrustPrimitives";

/**
 * Transport health, entirely from agent counters.
 *
 * `SerialConnectionState` carries `port`, `detectedProtocol`, `bytesReceived`,
 * `linesReceived` and `framesDecoded`, and the previous card read none of them: it printed
 * "COM4", "TSS1" and a hardcoded "LINK INTEGRITY 100.0%" — a link declared perfect by a
 * string literal.
 *
 * Where a figure is not derivable it says so and says why. Decode yield needs a
 * line-delimited protocol; drop rate needs chunk sequence numbers. Reporting 0.00% without
 * them asserts a perfect link on no evidence, which is the worse of the two failures.
 */
export function LinkPanel({ derived, connectionState }: { derived: DerivedTelemetry; connectionState: ConnectionState | null }) {
  const serial = connectionState?.serial;
  const packets = derived.packets;
  const decode = derived.decode;

  return (
    <article className="ops-card link-card">
      <header className="ops-card-head">
        <div>
          <span className="section-kicker">Transport</span>
          <h2>Link and decode</h2>
        </div>
        <Cpu size={15} className="head-icon" aria-hidden />
      </header>

      <dl className="ops-fields">
        <div>
          <dt>Port</dt>
          <dd className="readout">{serial?.port ? serial.port : <NotMeasured reason="No serial port configured" />}</dd>
        </div>
        <div>
          <dt>Protocol</dt>
          <dd>
            {serial && serial.detectedProtocol !== "none" && serial.detectedProtocol !== "unknown"
              ? serial.detectedProtocol.toUpperCase()
              : <NotMeasured reason="No protocol has been detected on this port" />}
          </dd>
        </div>
        <div>
          <dt>Observed rate</dt>
          <dd className="readout">{derived.sampleRateHz === null ? <NotMeasured reason="Needs four samples on one clock" /> : formatHz(derived.sampleRateHz)}</dd>
        </div>
        <div>
          <dt>Arrival age</dt>
          <dd className="readout">{derived.lastSampleAgeMs === null ? <NotMeasured reason="No sample received" /> : formatAge(derived.lastSampleAgeMs)}</dd>
        </div>
        <div>
          <dt>Bytes received</dt>
          <dd className="readout">{serial ? formatCount(serial.bytesReceived) : <NotMeasured />}</dd>
        </div>
        <div>
          <dt>Lines / frames</dt>
          <dd className="readout">
            {serial ? `${formatCount(serial.linesReceived)} / ${formatCount(serial.framesDecoded)}` : <NotMeasured />}
          </dd>
        </div>
        <div>
          <dt title="Decoded frames as a fraction of received lines">Decode yield</dt>
          <dd className="readout">
            {decode
              ? `${formatPercent(decode.ratio)}${decode.rejected > 0 ? ` · ${formatCount(decode.rejected)} rejected` : ""}`
              : <NotMeasured reason="Only meaningful for line-delimited protocols with at least one line received" />}
          </dd>
        </div>
        <div>
          <dt>Samples buffered</dt>
          <dd className="readout">{formatCount(packets.totalSamples)}</dd>
        </div>
        <div className="span-two">
          <dt title="Gaps between host chunk sequence numbers">Dropped samples (transport)</dt>
          <dd className="readout">
            {packets.dropped === null || packets.dropRatio === null
              ? <NotMeasured reason="This transport supplies no chunk sequence numbers, so transport loss is not observable" />
              : `${formatCount(packets.dropped)} of ${formatCount(packets.expected)} expected · ${formatPercent(packets.dropRatio, 2)}`}
          </dd>
        </div>
        <div>
          <dt title="sbgECom frames rejected by the CRC-16 check">CRC rejects</dt>
          <dd className="readout">
            {serial?.crcRejectedFrames === undefined
              ? <NotMeasured reason="Only measured for CRC-framed sbgECom streams" />
              : serial.crcRejectedFrames === 0
                ? "0 · link clean"
                : `${formatCount(serial.crcRejectedFrames)} · wire corruption`}
          </dd>
        </div>
        <div>
          <dt title="Samples missing from gaps in the SBG device clock, against the configured nominal log rate">Dropped samples (device clock)</dt>
          <dd className="readout">
            {serial?.droppedSampleEstimate === null || serial?.droppedSampleEstimate === undefined
              ? <NotMeasured reason="Needs an sbgECom stream and a configured nominal log rate" />
              : serial.droppedSampleEstimate === 0
                ? "0 · no gap in the device timeline"
                : `${formatCount(serial.droppedSampleEstimate)} · device timeline gap`}
          </dd>
        </div>
        <div>
          <dt title="Rate measured from consecutive SBG device timestamps">Device-clock rate</dt>
          <dd className="readout">
            {serial?.deviceSampleRateHz === null || serial?.deviceSampleRateHz === undefined
              ? <NotMeasured reason="Needs two consecutive device timestamps" />
              : formatHz(serial.deviceSampleRateHz)}
          </dd>
        </div>
      </dl>

      {serial?.diagnosis && <p className="inline-note">{serial.diagnosis}</p>}
    </article>
  );
}
