/** One job: the dashboard's shared look (colours, card styles) and its header with tabs. */
import type { CSSProperties, ReactNode } from "react";

export const C = { ink: "#1C2321", muted: "#5B6460", body: "#3F4744", line: "#E4E1D8", soft: "#EEEBE3", bg: "#F6F5F0", brand: "#2F5D50", brandSoft: "#E2EFE9" };
export const card: CSSProperties = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 14, padding: 20 };
export const h2: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600 };
export const pill = (bg: string, fg: string): CSSProperties => ({ display: "inline-block", padding: "3px 10px", borderRadius: 99, fontSize: 12, fontWeight: 600, background: bg, color: fg });
export const time = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

const TABS = [{ id: "events", label: "Events", href: "/dashboard" }, { id: "rules", label: "Rules & learning", href: "/dashboard/rules" }] as const;

/** Breaks out of the narrow root layout so the dashboard can use the full width. */
export function Shell({ tab, children }: { tab: (typeof TABS)[number]["id"]; children: ReactNode }) {
  return (
    <div style={{ position: "relative", left: "50%", transform: "translateX(-50%)", width: "min(1240px, calc(100vw - 32px))", color: C.ink, lineHeight: 1.5 }}>
      <header style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px 24px", paddingBottom: 16, borderBottom: `1px solid ${C.line}`, marginBottom: 24 }}>
        <b style={{ fontSize: 18 }}>Basil &amp; Brass <span style={{ fontWeight: 400, color: C.muted, fontSize: 14 }}>Headcount dashboard</span></b>
        <nav aria-label="Dashboard" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {TABS.map((t) => (
            <a key={t.id} href={t.href} aria-current={t.id === tab ? "page" : undefined}
              style={{ minHeight: 40, display: "inline-flex", alignItems: "center", padding: "0 14px", borderRadius: 8, textDecoration: "none", fontWeight: t.id === tab ? 600 : 500, background: t.id === tab ? "#E8EFEC" : "transparent", color: t.id === tab ? "#1F4238" : C.body }}>
              {t.label}
            </a>
          ))}
        </nav>
        <a href="/" style={{ color: C.brand, marginLeft: "auto" }}>Upload guest list</a>
      </header>
      {children}
    </div>
  );
}
