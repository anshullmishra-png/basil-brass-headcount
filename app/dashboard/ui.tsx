/** One job: the dashboard's shared bits (page header, stat tiles, status chips, formatting). Styles live in app/globals.css. */
import type { ReactNode } from "react";

export const time = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
export const Chip = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`chip ${tone}`}>{children}</span>;

/** Page header in the big display type, plus the page body. */
export function Shell({ eyebrow, title, intro, children }: { eyebrow: string; title: ReactNode; intro?: ReactNode; children: ReactNode }) {
  return (
    <main className="wrap" style={{ paddingBottom: 64 }}>
      <header className="page-head">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display" style={{ color: "var(--crimson)" }}>{title}</h1>
        {intro && <p className="muted">{intro}</p>}
      </header>
      {children}
    </main>
  );
}

export function Stats({ items, label, alertIndex }: { items: [string, string, string][]; label: string; alertIndex?: number }) {
  return (
    <section aria-label={label} className="grid-stats" style={{ marginBottom: 32 }}>
      {items.map(([l, v, s], i) => (
        <div key={l} className={`tile${i === alertIndex ? " alert" : ""}`}>
          <div className="label">{l}</div>
          <div className="value num">{v}</div>
          <div className="sub">{s}</div>
        </div>
      ))}
    </section>
  );
}

export function NotFound() {
  return (
    <Shell eyebrow="Hmm" title="Event not found" intro="This link doesn't match an event. Event pages open from the link shown after upload, or from the dashboard.">
      <a className="btn primary" href="/dashboard">Go to the dashboard</a>
    </Shell>
  );
}
