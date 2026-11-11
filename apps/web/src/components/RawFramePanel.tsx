import { useEffect, useRef, useState } from "react";
import type { AttitudeSample } from "@sbg-ops/types";
import { Pause, Play, Terminal } from "lucide-react";

export function RawFramePanel({ samples }: { samples: AttitudeSample[] }) {
  const ref = useRef<HTMLDivElement>(null); const [paused, setPaused] = useState(false); const snapshotRef = useRef<AttitudeSample[]>([]);
  const visible = paused ? snapshotRef.current : samples.slice(-80);
  useEffect(() => { if (!paused) snapshotRef.current = samples.slice(-80); if (ref.current && !paused) ref.current.scrollTop = ref.current.scrollHeight; }, [samples, paused]);
  const toggle = () => { if (!paused) snapshotRef.current = samples.slice(-80); setPaused((value) => !value); };
  return <section className="panel surface-panel raw-panel"><div className="panel-heading"><div><span className="section-kicker">RAW TELEMETRY</span><h3>Frame inspector</h3></div><button className="icon-action" onClick={toggle}>{paused ? <Play size={15} /> : <Pause size={15} />}{paused ? "Resume" : "Pause"}</button></div><div className="terminal" ref={ref}>{visible.length === 0 ? <div className="terminal-empty"><Terminal size={18} />Waiting for decoded telemetry frames…</div> : visible.map((sample,index) => <div className="terminal-line" key={`${sample.hostTimestampMs}-${index}`}><time>{new Date(sample.hostTimestampMs).toISOString().split("T")[1].slice(0,12)}</time><span className="source-chip">{sample.source}</span><code>{sample.raw || "[decoded sample — raw payload empty]"}</code></div>)}</div></section>;
}
