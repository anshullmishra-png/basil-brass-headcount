import { getDeps } from "@/lib/deps";
import { learningData } from "@/lib/dashboard/learning";
import type { RuleVersion } from "@/lib/types";
import { AdminButton } from "../AdminButton";
import { C, card, h2, pct, pill, Shell, time } from "../ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rules & learning · Basil & Brass Headcount" };

const STATUS = { approved: pill(C.brandSoft, "#1F4238"), suggested: pill("#FFF1CC", "#6B4A00"), rejected: pill(C.soft, C.body) };

function Rule({ r, actions }: { r: RuleVersion; actions?: boolean }) {
  return (
    <article style={{ borderTop: `1px solid ${C.soft}`, padding: "14px 0" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span style={STATUS[r.status]}>{r.status}</span>
        <span style={{ fontSize: 13, color: C.muted }}>{time(r.approved_at ?? r.created_at)}</span>
      </div>
      {r.rationale && <p style={{ margin: "6px 0 0", overflowWrap: "anywhere" }}>{r.rationale}</p>}
      <p style={{ margin: "6px 0 0", fontSize: 13, color: C.body }}>Dietary categories: {r.dietary_categories.join(", ") || "none"}</p>
      {r.prompt && (
        <details style={{ marginTop: 6 }}>
          <summary style={{ cursor: "pointer", fontSize: 13, color: C.brand, minHeight: 32 }}>Extra reading instructions</summary>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13, background: C.bg, padding: 12, borderRadius: 8, margin: "6px 0 0" }}>{r.prompt}</pre>
        </details>
      )}
      {actions && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <AdminButton url={`/api/rules/${r.id}/approve`} label="Approve" primary />
          <AdminButton url={`/api/rules/${r.id}/reject`} label="Reject" />
        </div>
      )}
    </article>
  );
}

export default async function RulesAndLearning() {
  const { store } = await getDeps();
  const events = await store.listEvents();
  const bundles = await Promise.all(events.map(async (event) => {
    const [guests, results, actuals, readings] = await Promise.all([store.listGuests(event.id), store.listFinalResults(event.id), store.listActuals(event.id), store.listReadings({ eventId: event.id })]);
    return { event, guests, results, actuals, readings };
  }));
  const d = learningData(bundles, await store.listRuleVersions());
  const stats: [string, string, string][] = [
    ["Replies read", String(d.stats.readings), "by the AI reader, all events"],
    ["Marked as misread", String(d.stats.misreads), `${pct(d.stats.misreads, d.stats.readings)}% of replies read`],
    ["Needed a clarification", `${pct(d.stats.clarified, d.stats.guests)}%`, `${d.stats.clarified} of ${d.stats.guests} guests`],
    ["Rule suggestions waiting", String(d.suggested.length), "approve or reject below"],
  ];

  return (
    <Shell tab="rules">
      <h1 style={{ margin: 0, fontSize: 32 }}>Rules &amp; learning</h1>
      <p style={{ margin: "4px 0 20px", color: C.muted, maxWidth: 760 }}>
        How the reader learns: you mark replies it misread → “Find misreads” suggests a rule → nothing changes until you approve it → new events use the latest approved rule.
      </p>

      <section aria-label="Learning summary" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 24 }}>
        {stats.map(([label, value, sub]) => (
          <div key={label} style={card}>
            <div style={{ fontSize: 13, color: C.muted, fontWeight: 500 }}>{label}</div>
            <div style={{ fontSize: 30, fontWeight: 600 }}>{value}</div>
            <div style={{ fontSize: 13, color: C.muted }}>{sub}</div>
          </div>
        ))}
      </section>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 560px", minWidth: 0, display: "grid", gap: 24 }}>
          <section aria-labelledby="mis-h" style={card}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <h2 id="mis-h" style={h2}>Misreads you marked</h2>
              <AdminButton url="/api/rules/suggest" label="Find misreads" primary />
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: C.muted }}>“Find misreads” asks the AI to suggest rule changes from these. Mark misreads from an event's guest list on the <a href="/dashboard">Events</a> tab.</p>
            {d.misreads.length === 0 ? <p style={{ color: C.body }}>None marked yet.</p> : (
              <div style={{ overflowX: "auto", marginTop: 12 }}>
                <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse", fontSize: 14 }}>
                  <thead><tr style={{ textAlign: "left", color: C.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {["Event", "Guest", "Reader understood", "From the reply"].map((h) => <th key={h} scope="col" style={{ padding: "10px 12px 10px 0", fontWeight: 600 }}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {d.misreads.map((m) => (
                      <tr key={m.id} style={{ borderTop: `1px solid ${C.soft}`, verticalAlign: "top" }}>
                        <td style={{ padding: "12px 12px 12px 0" }}>{m.eventCode}</td>
                        <td style={{ padding: "12px 12px 12px 0" }}>{m.guest}</td>
                        <td style={{ padding: "12px 12px 12px 0" }}>{m.read}</td>
                        <td style={{ padding: "12px 0", fontStyle: "italic", color: C.body, overflowWrap: "anywhere" }}>{m.evidence ? `“${m.evidence}”` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="acc-h" style={card}>
            <h2 id="acc-h" style={h2}>Headcount vs who actually came</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: C.muted }}>From the attendance you enter after each event (event page → Enter actual attendance).</p>
            {d.accuracy.length === 0 ? <p style={{ color: C.body }}>No attendance entered yet.</p> : (
              <div style={{ overflowX: "auto", marginTop: 12 }}>
                <table style={{ width: "100%", minWidth: 480, borderCollapse: "collapse", fontSize: 14 }}>
                  <thead><tr style={{ textAlign: "left", color: C.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    {["Event", "Headcount", "Actually came", "Off by"].map((h) => <th key={h} scope="col" style={{ padding: "10px 12px 10px 0", fontWeight: 600 }}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {d.accuracy.map((a) => (
                      <tr key={a.eventId} style={{ borderTop: `1px solid ${C.soft}` }}>
                        <td style={{ padding: "12px 12px 12px 0" }}><a href={`/dashboard?event=${a.eventId}#guests`}>{a.name}</a> <span style={{ color: C.muted, fontSize: 13 }}>{a.eventCode}</span></td>
                        <td style={{ padding: "12px 12px 12px 0", fontVariantNumeric: "tabular-nums" }}>{a.predicted}</td>
                        <td style={{ padding: "12px 12px 12px 0", fontVariantNumeric: "tabular-nums" }}>{a.actual}</td>
                        <td style={{ padding: "12px 0" }}><span style={a.error === 0 ? pill(C.brandSoft, "#1F4238") : pill("#FFF1CC", "#6B4A00")}>{a.error === 0 ? "exact" : `${a.error}`}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside aria-labelledby="rules-h" style={{ ...card, flex: "1 1 360px", minWidth: 0 }}>
          <h2 id="rules-h" style={h2}>Reader rules</h2>
          <h3 style={{ fontSize: 15, margin: "16px 0 0" }}>In use for new events</h3>
          {d.current ? <Rule r={d.current} /> : <p style={{ color: C.body, margin: "6px 0 0" }}>The built-in rules (no approved changes yet).</p>}
          <h3 style={{ fontSize: 15, margin: "20px 0 0" }}>Waiting for you ({d.suggested.length})</h3>
          {d.suggested.length === 0 ? <p style={{ color: C.body, margin: "6px 0 0" }}>No suggestions. Mark misreads, then press “Find misreads”.</p> : d.suggested.map((r) => <Rule key={r.id} r={r} actions />)}
          {d.history.length > 0 && (<>
            <h3 style={{ fontSize: 15, margin: "20px 0 0" }}>History</h3>
            {d.history.map((r) => <Rule key={r.id} r={r} />)}
          </>)}
          <p style={{ margin: "16px 0 0", fontSize: 13, color: C.muted }}>Approving, rejecting and finding misreads need the host passcode, if one is set.</p>
        </aside>
      </div>
    </Shell>
  );
}
