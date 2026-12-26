import { useEffect, useMemo, useState } from "react";
import { pointAt, type SectionPoint } from "./siteProfile.js";

const metres = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 3 });

export function SiteSection({ samples, mark }: {
  samples: SectionPoint[];
  mark: (p: SectionPoint | null) => void;
}) {
  const [fraction, setFraction] = useState(0.5);
  const span = samples[samples.length-1].distance;
  const { low, high, path } = useMemo(() => {
    const levels = samples.map(s => s.level);
    const low = Math.min(...levels), high = Math.max(...levels);
    const path = samples.map(p => {
      const x = 300 * p.distance / span;
      const y = high === low ? 40 : 74 - 68 * (p.level-low)/(high-low);
      return x.toFixed(3) + "," + y.toFixed(3);
    }).join(" ");
    return { low, high, path };
  }, [samples,span]);
  const cursor = useMemo(() => pointAt(samples, fraction * span), [samples, fraction, span]);
  useEffect(() => {
    mark(cursor);
    return () => mark(null);
  }, [cursor, mark]);
  return (
    <div className="site-section" data-testid="site-section">
      <div className="atlas-row"><b>Coupe du maillage</b><span>m ZH</span></div>
      <div className="atlas-row"><span>Min. {metres(low)}</span><span>Max. {metres(high)}</span></div>
      <svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 6H300 M0 40H300 M0 74H300" stroke="#526164" strokeDasharray="3 3" />
        <polyline points={path} stroke="#80e2cf" strokeWidth="2" fill="none" />
        <line x1={300*fraction} x2={300*fraction} y1={0} y2={80} stroke="#fff" />
      </svg>
      <input type="range" aria-label="Position sur la coupe" min="0" max="1" step="0.001"
        aria-valuetext={metres(cursor.distance) + " m"} value={fraction}
        onChange={e => setFraction(Number(e.target.value))} />
      <div className="atlas-row"><span>Distance {metres(cursor.distance)} m</span><strong>{metres(cursor.level)} m ZH</strong></div>
      <div className="atlas-note">X {metres(cursor.point[0])} · Z {metres(cursor.point[1])} m · échelles distinctes</div>
    </div>
  );
}
