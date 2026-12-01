/** One job: the event charts (capacity, funnel, dietary) plus the frame they share. Server-rendered HTML; no chart library. */
import type { ReactNode } from "react";
import { dietLabel, type Insights } from "@/lib/dashboard/insights";
import { ReplyTimeline } from "./ReplyTimeline";

// Validated with the dataviz palette checker (light surface): seated / still waiting / over capacity.
export const SEG = { seated: "#00979b", waiting: "#e3a008", over: "#ef3a16", track: "#ece6d8" } as const;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export function ChartCard({ title, sub, children, table }: { title: string; sub: ReactNode; children: ReactNode; table: ReactNode }) {
  return (
    <section className="card chart-card">
      <h3 className="chart-title">{title}</h3>
      <p className="chart-sub">{sub}</p>
      <div className="chart-body">{children}</div>
      <details className="chart-table"><summary>Show as table</summary>{table}</details>
    </section>
  );
}

/** 1 · Capacity: one tall segmented bar against the venue size, with a capacity marker. */
export function CapacityChart({ c, closed }: { c: Insights["capacity"]; closed: boolean }) {
  const parts = [
    { key: "seated", label: closed ? "Seated" : "Seated if it closed now", value: c.seated, color: SEG.seated, ink: "#fff" },
    { key: "waiting", label: "Still waiting to reply", value: c.waiting, color: SEG.waiting, ink: "#2a1318" },
    { key: "over", label: "Said yes, but over capacity", value: c.overflow, color: SEG.over, ink: "#fff" },
  ].filter((p) => p.value > 0);
  const used = c.seated + c.waiting + c.overflow;
  const scale = Math.max(c.capacity, used, 1);
  const capAt = (c.capacity / scale) * 100;
  const headline = c.overflow > 0
    ? <><b>{c.overflow} over capacity</b>: {c.seated} of {c.capacity} seats are taken and the rest go on the waitlist.</>
    : c.seated + c.waiting > c.capacity
      ? <><b>Could overflow</b>: {c.seated} seated, {c.waiting} still to reply, only {c.capacity - c.seated} seats left.</>
      : <><b>{c.seated} of {c.capacity}</b> seats taken{closed ? "" : `, ${c.waiting} guest${c.waiting === 1 ? "" : "s"} still to reply`}, {c.free} free.</>;
  return (
    <ChartCard title="Seats" sub={headline}
      table={<table className="t"><tbody>
        {[["Venue capacity", c.capacity], ["Seated (guests + plus-ones)", c.seated], ["Still waiting to reply (guests)", c.waiting], ["Over capacity (people)", c.overflow], ["Free seats", c.free]].map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v}</td></tr>)}
      </tbody></table>}>
      <div className="capbar" role="img" aria-label={`Seats: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}; capacity ${c.capacity}`}>
        <div className="capbar-track">
          {parts.map((p) => {
            const w = (p.value / scale) * 100;
            return (
              <div key={p.key} className="capbar-seg" tabIndex={0} title={`${p.label}: ${p.value}`} aria-label={`${p.label}: ${p.value}`}
                style={{ width: `${w}%`, background: p.color, color: p.ink }}>
                {w >= 9 && <span>{p.value}</span>}
              </div>
            );
          })}
        </div>
        <div className="capbar-marker" style={{ left: `${capAt}%` }} aria-hidden="true"><span>Capacity {c.capacity}</span></div>
      </div>
      <ul className="legend">
        {parts.map((p) => <li key={p.key}><i style={{ background: p.color }} />{p.label}</li>)}
        {c.free > 0 && <li><i style={{ background: SEG.track }} />Free</li>}
      </ul>
      <dl className="figs">
        <div><dt>{closed ? "Seated" : "Seated now"}</dt><dd>{c.seated}</dd></div>
        <div><dt>{closed ? "Waitlisted" : "Still to reply"}</dt><dd>{closed ? c.overflow : c.waiting}</dd></div>
        <div><dt>Seats left</dt><dd>{Math.max(0, c.capacity - c.seated)}</dd></div>
      </dl>
    </ChartCard>
  );
}

/** 2 · Funnel: invited → replied → coming → seated (guests), with where the rest went. */
export function FunnelChart({ f }: { f: Insights["funnel"] }) {
  const steps = [
    { label: "Invited", value: f.invited, note: "" },
    { label: "Replied", value: f.replied, note: `${f.noReply} no reply yet` },
    { label: "Coming", value: f.coming, note: `${f.notComing} not coming · ${f.unclear} unclear` },
    { label: "Seated", value: f.seated, note: f.coming - f.seated > 0 ? `${f.coming - f.seated} waitlisted` : "" },
  ];
  const max = Math.max(f.invited, 1);
  return (
    <ChartCard title="RSVP funnel" sub={<><b>{pct(f.replied, f.invited)}%</b> of invited guests have replied; <b>{f.coming}</b> {f.coming === 1 ? "is" : "are"} coming.</>}
      table={<table className="t"><tbody>{steps.map((s) => <tr key={s.label}><td>{s.label}</td><td className="num">{s.value}</td><td className="tiny muted">{s.note}</td></tr>)}</tbody></table>}>
      <div className="hbars">
        {steps.map((s) => (
          <div key={s.label} className="hbar-row">
            <span className="hbar-label">{s.label}</span>
            <div className="hbar-lane">
              <div className="hbar" tabIndex={0} title={`${s.label}: ${s.value} (${pct(s.value, f.invited)}% of invited)`}
                style={{ width: `${(s.value / max) * 100}%`, background: "var(--crimson)" }} />
              <span className="hbar-value num">{s.value}<small> · {pct(s.value, f.invited)}%</small></span>
            </div>
            {s.note && <span className="hbar-note">{s.note}</span>}
          </div>
        ))}
      </div>
    </ChartCard>
  );
}

/** 4 · Dietary: what the kitchen needs, for seated people only. */
export function DietaryChart({ rows, seated }: { rows: Insights["dietary"]; seated: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ChartCard title="Dietary needs" sub={rows.length ? <>For the <b>{seated}</b> people seated (guests and plus-ones). Everyone else: no special needs.</> : "No dietary needs among the people seated so far."}
      table={<table className="t"><tbody>{rows.length ? rows.map((r) => <tr key={r.need}><td>{dietLabel(r.need)}</td><td className="num">{r.count}</td></tr>) : <tr><td>None</td></tr>}</tbody></table>}>
      {rows.length === 0 ? <p className="chart-empty">Nothing to prepare yet.</p> : (
        <div className="hbars">
          {rows.map((r) => (
            <div key={r.need} className="hbar-row">
              <span className="hbar-label">{dietLabel(r.need)}</span>
              <div className="hbar-lane">
                <div className="hbar" tabIndex={0} title={`${dietLabel(r.need)}: ${r.count}`} style={{ width: `${(r.count / max) * 100}%`, background: SEG.seated }} />
                <span className="hbar-value num">{r.count}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </ChartCard>
  );
}

/** The four charts for one event. */
export function EventCharts({ ins }: { ins: Insights }) {
  return (
    <div className="chart-grid" aria-label="Event at a glance">
      <CapacityChart c={ins.capacity} closed={ins.closed} />
      <FunnelChart f={ins.funnel} />
      <ReplyTimeline
        start={+ins.timeline.start} end={+ins.timeline.end} now={+ins.timeline.now} total={ins.timeline.total} closed={ins.closed}
        points={ins.timeline.points.map((p) => [+p.at, p.count] as [number, number])} reminders={ins.timeline.reminders.map((d) => +d)} />
      <DietaryChart rows={ins.dietary} seated={ins.capacity.seated} />
    </div>
  );
}
