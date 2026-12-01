import { getDeps } from "@/lib/deps";
import { asGuestFilter, attentionItems, eventRow, filterCounts, GUEST_FILTERS, guestRows, type Attention } from "@/lib/dashboard/summary";
import { isEventId } from "@/lib/ids";
import { allocationMode } from "@/lib/allocate/allocate";
import { finalPreview } from "@/lib/dashboard/finalPreview";
import { eventInsights } from "@/lib/dashboard/insights";
import { EventCharts } from "./charts";
import { MisreadButton } from "./MisreadButton";
import { Chip, pct, Shell, Stats, time, type Tone } from "./ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events · Basil & Brass Headcount" };

const ATT: Record<Attention["kind"], { label: string; tone: Tone }> = {
  escalation: { label: "Escalation", tone: "bad" },
  delivery: { label: "Email not delivered", tone: "warn" },
  unmatched: { label: "Unmatched reply", tone: "info" },
};
const stateTone = (s: string): Tone => (s === "YES" ? "ok" : s === "OPT_OUT" ? "bad" : s === "UNCLEAR" || s === "CLARIFY_SENT" ? "warn" : "neutral");

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ event?: string; show?: string }> }) {
  const sp = await searchParams;
  const { store, clock } = await getDeps();
  const events = (await store.listEvents()).sort((a, b) => +b.created_at - +a.created_at);
  const data = await Promise.all(events.map(async (e) => {
    const [guests, messages, results] = await Promise.all([store.listGuests(e.id), store.listMessages({ eventId: e.id }), store.listFinalResults(e.id)]);
    return { row: eventRow(e, guests, results), attention: attentionItems(e, messages) };
  }));
  const rows = data.map((d) => d.row);
  const attention = data.flatMap((d) => d.attention);
  const open = rows.filter((r) => r.open);
  const invited = open.reduce((n, r) => n + r.guests, 0);
  const replied = open.reduce((n, r) => n + r.replied, 0);
  const now = +clock.now();
  const selected = sp.event && isEventId(sp.event) ? events.find((e) => e.id === sp.event) ?? null : null;
  const filter = asGuestFilter(sp.show);
  const selGuests = selected ? await store.listGuests(selected.id) : [];
  const selRows = selected ? guestRows(selGuests, await store.listReadings({ eventId: selected.id }), filter) : [];
  const preview = selected
    ? finalPreview(selected, selGuests, await store.listFinalResults(selected.id), await store.listMessages({ eventId: selected.id }), allocationMode())
    : null;
  const counts = filterCounts(selGuests);
  const insights = selected
    ? eventInsights(selected, selGuests, await store.listFinalResults(selected.id), await store.listMessages({ eventId: selected.id }), allocationMode(), clock.now())
    : null;

  const stats: [string, string, string][] = [
    ["Open right now", `${open.length}`, `event${open.length === 1 ? "" : "s"} · ${invited} guests invited`],
    ["Replies so far", `${pct(replied, invited)}%`, `${replied} of ${invited} guests, open events`],
    ["Seats confirmed", `${open.reduce((n, r) => n + r.seats, 0)}/${open.reduce((n, r) => n + r.capacity, 0)}`, "guests + plus-ones, open events"],
    ["Needs your attention", String(attention.length), "escalations, delivery problems, unknown replies"],
  ];

  return (
    <Shell eyebrow="Dashboard" title="Events" intro={<>{rows.length} total · the app checks the inbox every minute, so reload to refresh.</>}>
      <Stats items={stats} label="Summary" alertIndex={attention.length ? 3 : undefined} />

      <div className="split">
        <section aria-labelledby="ev-h" className="card flush main">
          <div className="card-head"><h2 id="ev-h">All events</h2><a className="btn" href="/">Upload a new list</a></div>
          {rows.length === 0 ? <p style={{ padding: "0 22px" }}>No events yet. <a href="/">Upload a guest list</a> to start one.</p> : (
            <div className="table-wrap">
              <table className="t" style={{ minWidth: 720 }}>
                <thead><tr>{["Event", "Status", "Replies", "Seats", "Breakdown"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const mins = Math.max(0, Math.round((+r.closesAt - now) / 60000));
                    return (
                      <tr key={r.id}>
                        <td>
                          <a href={`/dashboard?event=${r.id}#glance`} aria-current={selected?.id === r.id ? "true" : undefined} style={{ fontWeight: 700, color: "var(--ink)" }}>{r.name}</a>
                          <div className="tiny muted">{r.code} · {r.guests} guests · <a href={`/events/${r.id}`}>event page</a></div>
                        </td>
                        <td>
                          <Chip tone={r.open ? "ok" : "neutral"}>{r.open ? "Open" : "Closed"}</Chip>
                          <div className="tiny muted" style={{ marginTop: 4 }}>{r.open ? `Closes in ${mins} min` : `Closed ${time(r.closedAt!)}`}</div>
                        </td>
                        <td style={{ minWidth: 150 }}>
                          <div className="tiny num">{r.replied} of {r.guests} ({pct(r.replied, r.guests)}%)</div>
                          <div className="bar" aria-hidden="true"><i style={{ width: `${pct(r.replied, r.guests)}%` }} /></div>
                        </td>
                        <td className="num"><b style={{ fontSize: 18 }}>{r.seats}</b><span className="muted"> / {r.capacity}</span></td>
                        <td className="tiny">{r.coming} coming · {r.notComing} not · {r.unclear} unclear · {r.noReply} no reply</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside aria-labelledby="att-h" className="side stack" style={{ gap: 12 }}>
          <h2 id="att-h" className="h2">Needs your attention</h2>
          {attention.length === 0 && <div className="card"><b>All clear.</b><p className="small muted" style={{ margin: "4px 0 0" }}>No escalations, delivery problems or unknown replies.</p></div>}
          {attention.map((a, i) => (
            <article key={i} className="card">
              <Chip tone={ATT[a.kind].tone}>{ATT[a.kind].label} · {a.code}</Chip>
              <div style={{ fontWeight: 700, overflowWrap: "anywhere", marginTop: 8 }}>{a.title}</div>
              <p className="small" style={{ margin: "4px 0 0" }}>{a.detail} <a href={`/events/${a.eventId}`}>Open event</a></p>
            </article>
          ))}
        </aside>
      </div>

      {selected && insights && (
        <section id="glance" aria-labelledby="glance-h" style={{ marginTop: 32, scrollMarginTop: 100 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <h2 id="glance-h" className="h2" style={{ fontSize: 22 }}>{selected.name} <span className="tiny muted" style={{ fontWeight: 400 }}>{selected.event_code} · at a glance</span></h2>
            <a href={`/events/${selected.id}`} className="small">Event page</a>
          </div>
          <EventCharts ins={insights} />
        </section>
      )}
      {selected && (
        <section id="guests" aria-labelledby="g-h" className="card flush" style={{ marginTop: 32 }}>
          <div className="card-head">
            <h2 id="g-h">Guests · {selected.name} <span className="tiny muted" style={{ fontWeight: 400 }}>{selected.event_code}</span></h2>
            <nav aria-label="Filter guests" className="filters">
              {GUEST_FILTERS.map((f) => (
                <a key={f.id} href={`/dashboard?event=${selected.id}&show=${f.id}#guests`} aria-current={f.id === filter ? "true" : undefined}>{f.label} <span className="num">{counts[f.id]}</span></a>
              ))}
              <a href="/dashboard">Close</a>
            </nav>
          </div>
          {selRows.length === 0 ? <p style={{ padding: "0 22px" }}>No guests in this group.</p> : (
            <div className="table-wrap">
              <table className="t" style={{ minWidth: 820 }}>
                <thead><tr>{["Guest", "Reply", "Party", "Dietary", "Reminders", "What the reader understood"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {selRows.map((g) => (
                    <tr key={g.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{g.name} {g.vip && <span className="chip vip">VIP</span>}</div>
                        <div className="tiny muted">{g.code}</div>
                      </td>
                      <td><Chip tone={stateTone(g.state)}>{g.stateLabel}</Chip></td>
                      <td className="num">{g.party}</td>
                      <td>{g.dietary}</td>
                      <td className="num">{g.reminders}</td>
                      <td style={{ maxWidth: 340 }}>
                        {g.readingId ? (<>
                          <div className="tiny" style={{ fontStyle: "italic", overflowWrap: "anywhere" }}>{g.evidence ? `“${g.evidence}”` : "Reply read"}</div>
                          <MisreadButton readingId={g.readingId} marked={g.markedWrong} />
                        </>) : <span className="tiny muted">No reply yet</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="tiny muted" style={{ margin: 0, padding: "12px 22px", borderTop: "2px solid var(--cream-2)" }}>Misreads you mark are used by <a href="/dashboard/rules">Rules &amp; learning → Find misreads</a> to suggest better reading rules.</p>
        </section>
      )}
      {selected && preview && (
        <section aria-labelledby="fin-h" className="card" style={{ marginTop: 32 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 id="fin-h">Final headcount email</h2>
            <Chip tone={preview.mode === "sent" ? "ok" : preview.mode === "not_sent_yet" ? "warn" : "neutral"}>
              {preview.mode === "sent" ? `Sent ${time(preview.sentAt!)}` : preview.mode === "not_sent_yet" ? "Window closed, email not delivered yet (retrying)" : "Preview: if the window closed now"}
            </Chip>
          </div>
          <p className="tiny muted" style={{ margin: "8px 0 14px" }}>
            {preview.mode === "preview" ? "Goes to you when the RSVP window closes. Seats are allocated from the replies so far, exactly as at close; guests who haven't replied count as NO_REPLY." : `Exactly what was ${preview.mode === "sent" ? "sent to" : "prepared for"} you.`}
          </p>
          <div className="mail">
            <div style={{ fontWeight: 700, marginBottom: 8 }}>{preview.subject}</div>
            <pre>{preview.body}</pre>
          </div>
        </section>
      )}
    </Shell>
  );
}
