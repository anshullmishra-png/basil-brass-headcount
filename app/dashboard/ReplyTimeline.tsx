"use client";
import { useRef, useState } from "react";

/** 3 · Reply timeline: guests who had replied, over the RSVP window, with reminder and close marks and a crosshair readout. */
const W = 560, H = 200, PAD = { l: 34, r: 14, t: 18, b: 30 };
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function ReplyTimeline({ start, end, now, total, closed, points, reminders }: {
  start: number; end: number; now: number; total: number; closed: boolean; points: [number, number][]; reminders: number[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const span = Math.max(end - start, 1);
  const yMax = Math.max(total, 1);
  const x = (t: number) => PAD.l + ((t - start) / span) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  const countAt = (t: number) => points.filter(([at]) => at <= t).length ? points.filter(([at]) => at <= t).at(-1)![1] : 0;

  // Step line from the start to "now" (or close).
  let d = `M${x(start)},${y(0)}`;
  let prev = 0;
  for (const [at, v] of points) { d += ` H${x(at)} V${y(v)}`; prev = v; }
  d += ` H${x(now)}`;
  const area = `${d} V${y(0)} Z`;
  const ticks = [0, Math.round(yMax / 2), yMax].filter((v, i, a) => a.indexOf(v) === i);
  const marks = [...reminders.map((t, i) => ({ t, label: `Reminder ${i + 1}` })), { t: end, label: "Close" }];
  const replied = prev;

  function move(clientX: number) {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const t = start + ((clientX - r.left) / r.width * W - PAD.l) / (W - PAD.l - PAD.r) * span;
    setHover(Math.min(Math.max(t, start), now));
  }
  const step = span / 60;

  return (
    <section className="card chart-card">
      <h3 className="chart-title">Replies over time</h3>
      <p className="chart-sub"><b>{replied} of {total}</b> guest{total === 1 ? "" : "s"} replied {closed ? "before the window closed" : `so far, ${Math.max(0, Math.round((end - now) / 60000))} min left`}. Reminders go to guests who haven&apos;t replied.</p>
      <div className="chart-body" style={{ position: "relative" }}>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" tabIndex={0}
          aria-label={`Replies over time: ${replied} of ${total} guests replied between ${clock(start)} and ${clock(now)}.`}
          onPointerMove={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setHover((h) => Math.min((h ?? start) + step, now));
            else if (e.key === "ArrowLeft") setHover((h) => Math.max((h ?? now) - step, start));
          }}
          onBlur={() => setHover(null)} style={{ display: "block", touchAction: "pan-y" }}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#ece6d8" strokeWidth={1} />
              <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" className="axis">{v}</text>
            </g>
          ))}
          {marks.map((m) => (
            <g key={m.label}>
              <line x1={x(m.t)} x2={x(m.t)} y1={PAD.t - 6} y2={H - PAD.b} stroke="#c9bfa9" strokeWidth={1} />
              <text x={x(m.t)} y={PAD.t - 8} textAnchor={m.label === "Close" ? "end" : "middle"} className="axis">{m.label}</text>
            </g>
          ))}
          <path d={area} fill="var(--crimson)" opacity={0.1} />
          <path d={d} fill="none" stroke="var(--crimson)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(now)} cy={y(replied)} r={4.5} fill="var(--crimson)" stroke="#fff" strokeWidth={2} />
          <text x={x(start)} y={H - 8} className="axis">{clock(start)}</text>
          <text x={x(end)} y={H - 8} textAnchor="end" className="axis">{clock(end)}</text>
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="var(--ink)" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(countAt(hover))} r={4.5} fill="var(--crimson)" stroke="#fff" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="chart-tip" style={{ left: `${(x(hover) / W) * 100}%` }} role="status">
            <b>{countAt(hover)} replied</b><span>by {clock(hover)}</span>
          </div>
        )}
      </div>
      <details className="chart-table"><summary>Show as table</summary>
        <table className="t"><tbody>
          {points.length === 0 ? <tr><td>No replies yet</td></tr> : points.map(([at, v]) => <tr key={at}><td className="num">{clock(at)}</td><td className="num">{v} replied</td></tr>)}
          {reminders.map((t, i) => <tr key={`r${i}`}><td className="num">{clock(t)}</td><td className="muted">Reminder {i + 1} due</td></tr>)}
          <tr><td className="num">{clock(end)}</td><td className="muted">Window closes</td></tr>
        </tbody></table>
      </details>
    </section>
  );
}
