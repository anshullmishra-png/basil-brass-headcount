import { getDeps } from "@/lib/deps";
import { learningData } from "@/lib/dashboard/learning";
import type { RuleVersion } from "@/lib/types";
import { AdminButton } from "../AdminButton";
import { Chip, pct, Shell, Stats, time, type Tone } from "../ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Rules & learning · Basil & Brass Headcount" };

const STATUS: Record<RuleVersion["status"], Tone> = { approved: "ok", suggested: "warn", rejected: "neutral" };

function Rule({ r, actions }: { r: RuleVersion; actions?: boolean }) {
  return (
    <article style={{ borderTop: "2px solid var(--cream-2)", padding: "14px 0" }}>
      <div className="row" style={{ gap: 8 }}>
        <Chip tone={STATUS[r.status]}>{r.status}</Chip>
        <span className="tiny muted">{time(r.approved_at ?? r.created_at)}</span>
      </div>
      {r.rationale && <p style={{ margin: "8px 0 0", overflowWrap: "anywhere" }}>{r.rationale}</p>}
      <p className="tiny" style={{ margin: "6px 0 0" }}>Dietary categories: {r.dietary_categories.join(", ") || "none"}</p>
      {r.prompt && (
        <details style={{ marginTop: 6 }}>
          <summary className="tiny">Extra reading instructions</summary>
          <div className="mail" style={{ marginTop: 6 }}><pre>{r.prompt}</pre></div>
        </details>
      )}
      {actions && (
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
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
    ["Suggestions waiting", String(d.suggested.length), "approve or reject them on the right"],
  ];

  return (
    <Shell eyebrow="Dashboard" title={<>Rules &amp;<br />learning</>}
      intro="How the reader learns: you mark replies it misread → “Find misreads” suggests a rule → nothing changes until you approve it → new events use the latest approved rule.">
      <Stats items={stats} label="Learning summary" />

      <div className="split">
        <div className="main stack">
          <section aria-labelledby="mis-h" className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 id="mis-h">Misreads you marked</h2>
              <AdminButton url="/api/rules/suggest" label="Find misreads" primary />
            </div>
            <p className="tiny muted" style={{ margin: "8px 0 0" }}>“Find misreads” asks the AI to suggest rule changes from these. Mark misreads from an event's guest list on the <a href="/dashboard">Events</a> page.</p>
            {d.misreads.length === 0 ? <p>None marked yet.</p> : (
              <div className="table-wrap" style={{ marginTop: 12 }}>
                <table className="t" style={{ minWidth: 640 }}>
                  <thead><tr>{["Event", "Guest", "Reader understood", "From the reply"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody>
                    {d.misreads.map((m) => (
                      <tr key={m.id}>
                        <td>{m.eventCode}</td>
                        <td>{m.guest}</td>
                        <td>{m.read}</td>
                        <td style={{ fontStyle: "italic", overflowWrap: "anywhere" }}>{m.evidence ? `“${m.evidence}”` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="acc-h" className="card">
            <h2 id="acc-h">Headcount vs who came</h2>
            <p className="tiny muted" style={{ margin: "8px 0 0" }}>From the attendance you enter after each event (event page → Enter actual attendance).</p>
            {d.accuracy.length === 0 ? <p>No attendance entered yet.</p> : (
              <div className="table-wrap" style={{ marginTop: 12 }}>
                <table className="t" style={{ minWidth: 480 }}>
                  <thead><tr>{["Event", "Headcount", "Actually came", "Off by"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                  <tbody>
                    {d.accuracy.map((a) => (
                      <tr key={a.eventId}>
                        <td><a href={`/dashboard?event=${a.eventId}#guests`}>{a.name}</a> <span className="tiny muted">{a.eventCode}</span></td>
                        <td className="num">{a.predicted}</td>
                        <td className="num">{a.actual}</td>
                        <td><Chip tone={a.error === 0 ? "ok" : "warn"}>{a.error === 0 ? "exact" : `${a.error}`}</Chip></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside aria-labelledby="rules-h" className="card side">
          <h2 id="rules-h">Reader rules</h2>
          <h3 className="h3">In use for new events</h3>
          {d.current ? <Rule r={d.current} /> : <p className="small" style={{ margin: "6px 0 0" }}>The built-in rules (no approved changes yet).</p>}
          <h3 className="h3">Waiting for you ({d.suggested.length})</h3>
          {d.suggested.length === 0 ? <p className="small" style={{ margin: "6px 0 0" }}>No suggestions. Mark misreads, then press “Find misreads”.</p> : d.suggested.map((r) => <Rule key={r.id} r={r} actions />)}
          {d.history.length > 0 && (<>
            <h3 className="h3">History</h3>
            {d.history.map((r) => <Rule key={r.id} r={r} />)}
          </>)}
        </aside>
      </div>
    </Shell>
  );
}
