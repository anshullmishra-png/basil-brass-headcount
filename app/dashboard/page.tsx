import { getDeps } from "@/lib/deps";
import { asGuestFilter, attentionItems, eventRow, filterCounts, GUEST_FILTERS, guestRows, type Attention } from "@/lib/dashboard/summary";
import { isEventId } from "@/lib/ids";
import { allocationMode } from "@/lib/allocate/allocate";
import { finalPreview } from "@/lib/dashboard/finalPreview";
import { MisreadButton } from "./MisreadButton";
import { C, card, h2, pct, pill, Shell, time } from "./ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard · Basil & Brass Headcount" };

const ATT: Record<Attention["kind"], { label: string; bg: string; fg: string }> = {
  escalation: { label: "Escalation", bg: "#FBE9D9", fg: "#8A3B12" },
  delivery: { label: "Email not delivered", bg: "#FFF1CC", fg: "#6B4A00" },
  unmatched: { label: "Unmatched reply", bg: "#E6EEF6", fg: "#2B5C8A" },
};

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

  const stats: [string, string, string][] = [
    ["Open right now", `${open.length} event${open.length === 1 ? "" : "s"}`, `${invited} guests invited`],
    ["Replies so far", `${pct(replied, invited)}%`, `${replied} of ${invited} guests, open events`],
    ["Seats confirmed", `${open.reduce((n, r) => n + r.seats, 0)} / ${open.reduce((n, r) => n + r.capacity, 0)}`, "guests + plus-ones, open events"],
    ["Needs your attention", String(attention.length), "escalations, delivery problems, unknown replies"],
  ];

  return (
    <Shell tab="events">
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: 20 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 32 }}>Events</h1>
          <p style={{ margin: "4px 0 0", color: C.muted }}>{rows.length} total · reload to refresh (the app checks every minute)</p>
        </div>
      </div>

      <section aria-label="Summary" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 24 }}>
        {stats.map(([label, value, sub], i) => (
          <div key={label} style={{ ...card, ...(i === 3 && attention.length ? { background: "#FFF6E3", borderColor: "#E9D7AE" } : {}) }}>
            <div style={{ fontSize: 13, color: C.muted, fontWeight: 500 }}>{label}</div>
            <div style={{ fontSize: 30, fontWeight: 600 }}>{value}</div>
            <div style={{ fontSize: 13, color: C.muted }}>{sub}</div>
          </div>
        ))}
      </section>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
        <section aria-labelledby="ev-h" style={{ ...card, padding: 0, flex: "999 1 560px", minWidth: 0 }}>
          <h2 id="ev-h" style={{ ...h2, padding: "18px 20px", borderBottom: `1px solid ${C.soft}` }}>All events</h2>
          {rows.length === 0 ? <p style={{ padding: "0 20px", color: C.body }}>No events yet. <a href="/">Upload a guest list</a> to start one.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse", fontSize: 14 }}>
                <thead><tr style={{ textAlign: "left", color: C.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {["Event", "Status", "Replies", "Seats", "Breakdown"].map((h) => <th key={h} scope="col" style={{ padding: "12px 16px", fontWeight: 600 }}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const mins = Math.max(0, Math.round((+r.closesAt - now) / 60000));
                    return (
                      <tr key={r.id} style={{ borderTop: `1px solid ${C.soft}`, verticalAlign: "top" }}>
                        <td style={{ padding: "14px 16px" }}>
                          <a href={`/dashboard?event=${r.id}#guests`} aria-current={selected?.id === r.id ? "true" : undefined} style={{ fontWeight: 600, color: C.ink }}>{r.name}</a>
                          <div style={{ fontSize: 13, color: C.muted }}>{r.code} · {r.guests} guests · <a href={`/events/${r.id}`}>event page</a></div>
                        </td>
                        <td style={{ padding: "14px 16px" }}>
                          <span style={r.open ? pill(C.brandSoft, "#1F4238") : pill(C.soft, C.body)}>{r.open ? "Open" : "Closed"}</span>
                          <div style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>{r.open ? `Closes in ${mins} min` : `Closed ${time(r.closedAt!)}`}</div>
                        </td>
                        <td style={{ padding: "14px 16px", minWidth: 140 }}>
                          <div style={{ fontSize: 13 }}>{r.replied} of {r.guests} ({pct(r.replied, r.guests)}%)</div>
                          <div aria-hidden="true" style={{ height: 6, background: C.soft, borderRadius: 99, marginTop: 6 }}><div style={{ height: 6, borderRadius: 99, background: C.brand, width: `${pct(r.replied, r.guests)}%` }} /></div>
                        </td>
                        <td style={{ padding: "14px 16px", fontVariantNumeric: "tabular-nums" }}><b>{r.seats}</b><span style={{ color: C.muted }}> / {r.capacity}</span></td>
                        <td style={{ padding: "14px 16px", fontSize: 13, color: C.body }}>{r.coming} coming · {r.notComing} not · {r.unclear} unclear · {r.noReply} no reply</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside aria-labelledby="att-h" style={{ flex: "1 1 320px", minWidth: 0, display: "grid", gap: 12 }}>
          <h2 id="att-h" style={h2}>Needs your attention</h2>
          {attention.length === 0 && <p style={{ ...card, margin: 0, color: C.body }}>Nothing right now.</p>}
          {attention.map((a, i) => (
            <article key={i} style={card}>
              <div style={{ ...pill(ATT[a.kind].bg, ATT[a.kind].fg), marginBottom: 6 }}>{ATT[a.kind].label} · {a.code}</div>
              <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{a.title}</div>
              <p style={{ margin: "4px 0 0", fontSize: 14, color: C.body }}>{a.detail} <a href={`/events/${a.eventId}`}>Open event</a></p>
            </article>
          ))}
        </aside>
      </div>

      {selected && (
        <section id="guests" aria-labelledby="g-h" style={{ ...card, padding: 0, marginTop: 24 }}>
          <div style={{ padding: "18px 20px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, borderBottom: `1px solid ${C.soft}` }}>
            <h2 id="g-h" style={h2}>Guests · {selected.name} <span style={{ color: C.muted, fontWeight: 400, fontSize: 15 }}>{selected.event_code}</span></h2>
            <nav aria-label="Filter guests" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {GUEST_FILTERS.map((f) => {
                const on = f.id === filter;
                return (
                  <a key={f.id} href={`/dashboard?event=${selected.id}&show=${f.id}#guests`} aria-current={on ? "true" : undefined}
                    style={{ minHeight: 36, display: "inline-flex", alignItems: "center", padding: "0 14px", borderRadius: 99, fontSize: 13, fontWeight: 600, textDecoration: "none", border: `1px solid ${on ? C.brand : "#D9D5CB"}`, background: on ? C.brand : "#fff", color: on ? "#fff" : C.body }}>
                    {f.label} {counts[f.id]}
                  </a>
                );
              })}
              <a href="/dashboard" style={{ minHeight: 36, display: "inline-flex", alignItems: "center", padding: "0 8px", fontSize: 13 }}>Close</a>
            </nav>
          </div>
          {selRows.length === 0 ? <p style={{ padding: "0 20px", color: C.body }}>No guests in this group.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 820, borderCollapse: "collapse", fontSize: 14 }}>
                <thead><tr style={{ textAlign: "left", color: C.muted, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {["Guest", "Reply", "Party", "Dietary", "Reminders", "What the reader understood"].map((h) => <th key={h} scope="col" style={{ padding: "12px 16px", fontWeight: 600 }}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {selRows.map((g) => (
                    <tr key={g.id} style={{ borderTop: `1px solid ${C.soft}`, verticalAlign: "top" }}>
                      <td style={{ padding: "14px 16px" }}>
                        <div style={{ fontWeight: 600 }}>{g.name} {g.vip && <span style={{ ...pill(C.ink, "#fff"), fontSize: 11, padding: "1px 7px" }}>VIP</span>}</div>
                        <div style={{ fontSize: 13, color: C.muted }}>{g.code}</div>
                      </td>
                      <td style={{ padding: "14px 16px" }}><span style={g.state === "YES" ? pill(C.brandSoft, "#1F4238") : g.state === "OPT_OUT" ? pill("#FBE9D9", "#8A3B12") : g.state === "UNCLEAR" || g.state === "CLARIFY_SENT" ? pill("#FFF1CC", "#6B4A00") : pill(C.soft, C.body)}>{g.stateLabel}</span></td>
                      <td style={{ padding: "14px 16px", fontVariantNumeric: "tabular-nums" }}>{g.party}</td>
                      <td style={{ padding: "14px 16px" }}>{g.dietary}</td>
                      <td style={{ padding: "14px 16px", fontVariantNumeric: "tabular-nums" }}>{g.reminders}</td>
                      <td style={{ padding: "14px 16px", maxWidth: 340 }}>
                        {g.readingId ? (<>
                          <div style={{ fontSize: 13, color: C.body, fontStyle: "italic", overflowWrap: "anywhere" }}>{g.evidence ? `“${g.evidence}”` : "Reply read"}</div>
                          <MisreadButton readingId={g.readingId} marked={g.markedWrong} />
                        </>) : <span style={{ fontSize: 13, color: C.muted }}>No reply yet</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p style={{ margin: 0, padding: "12px 20px", fontSize: 13, color: C.muted, borderTop: `1px solid ${C.soft}` }}>Misreads you mark are used by <a href="/dashboard/rules">Rules &amp; learning → Find misreads</a> to suggest better reading rules. Marking one needs the host passcode, if one is set.</p>
        </section>
      )}
      {selected && preview && (
        <section aria-labelledby="fin-h" style={{ ...card, marginTop: 24 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
            <h2 id="fin-h" style={h2}>Final headcount email</h2>
            <span style={preview.mode === "sent" ? pill(C.brandSoft, "#1F4238") : preview.mode === "not_sent_yet" ? pill("#FFF1CC", "#6B4A00") : pill(C.soft, C.body)}>
              {preview.mode === "sent" ? `Sent ${time(preview.sentAt!)}` : preview.mode === "not_sent_yet" ? "Window closed, email not delivered yet (retrying)" : "Preview: if the window closed now"}
            </span>
          </div>
          <p style={{ margin: "4px 0 12px", fontSize: 13, color: C.muted }}>
            {preview.mode === "preview" ? `Goes to you when the RSVP window closes. Seats are allocated from the replies so far, exactly as at close; guests who haven't replied count as NO_REPLY.` : `Exactly what was ${preview.mode === "sent" ? "sent to" : "prepared for"} you.`}
          </p>
          <div style={{ background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10, padding: 16 }}>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>{preview.subject}</div>
            <pre style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13, lineHeight: 1.6 }}>{preview.body}</pre>
          </div>
        </section>
      )}
    </Shell>
  );
}
