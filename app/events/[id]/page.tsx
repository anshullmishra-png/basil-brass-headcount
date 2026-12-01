import { getDeps } from "@/lib/deps";
import { allocationMode } from "@/lib/allocate/allocate";
import { eventInsights } from "@/lib/dashboard/insights";
import { EventCharts } from "../../dashboard/charts";
import { isEventId } from "@/lib/ids";
import { Chip, NotFound, Shell, Stats, time, type Tone } from "../../dashboard/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event · Basil & Brass Headcount" };

const KIND: Record<string, string> = {
  invite: "Invite", reminder: "Reminder", clarification: "Clarification", reply_ack: "Reply acknowledged", confirmation: "Table confirmed",
  waitlist: "Waitlist", final: "Final headcount", escalation: "Escalation", file_error: "File error", unmatched_notice: "Unmatched notice", send_failure: "Delivery alert",
};
const finalTone = (s?: string): Tone => (s === "ATTENDING" ? "ok" : s === "WAITLISTED" ? "warn" : s === "DECLINED" ? "neutral" : s === "NO_REPLY" ? "bad" : "neutral");
const STATE_LABEL: Record<string, string> = { PENDING: "Not invited yet", INVITED: "No reply", AWAITING: "No reply", YES: "Coming", NO: "Not coming", UNCLEAR: "Unclear", CLARIFY_SENT: "Asked to clarify", OPT_OUT: "Opted out" };
const sendTone = (s: string): Tone => (s === "sent" ? "ok" : s === "failed" ? "bad" : "warn");

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { store, clock } = await getDeps();
  // Only the event's random id (the link the host gets after upload) opens this page. The event code (EV-01) is in every
  // guest email subject, so looking events up by code would let a guest see the whole guest list.
  const event = isEventId(id) ? await store.getEvent(id) : null;
  if (!event) return <NotFound />;
  const [guests, messages, results] = await Promise.all([store.listGuests(event.id), store.listMessages({ eventId: event.id }), store.listFinalResults(event.id)]);
  const byGuest = new Map(results.map((r) => [r.guest_id, r]));
  const outbound = messages.filter((m) => m.direction === "out").sort((a, b) => +(a.sent_at ?? 0) - +(b.sent_at ?? 0));
  const inbound = messages.filter((m) => m.direction === "in").sort((a, b) => +(a.sent_at ?? 0) - +(b.sent_at ?? 0));
  const replied = guests.filter((g) => ["YES", "NO", "OPT_OUT"].includes(g.state)).length;
  const seats = results.filter((r) => r.status === "ATTENDING").reduce((n, r) => n + r.party_size, 0);

  return (
    <Shell eyebrow={`${event.event_code} · ${event.closed_at ? "closed" : "taking replies"}`} title={event.name}
      intro={<>Window closes {time(event.closes_at)}{event.closed_at ? ` · closed ${time(event.closed_at)}` : ""} · <a href={`/dashboard?event=${event.id}#guests`}>open on the dashboard</a> · <a href={`/events/${event.id}/actuals`}>enter actual attendance</a></>}>
      <Stats label="Event summary" items={[
        ["Guests", String(guests.length), `${guests.filter((g) => g.vip).length} VIP`],
        ["Replied", String(replied), `of ${guests.length} guests`],
        ["Seats", `${seats}/${event.venue_capacity}`, event.closed_at ? "allocated at close" : "allocated when the window closes"],
        ["Emails sent", String(outbound.filter((m) => m.status === "sent").length), `${inbound.length} replies received`],
      ]} />

      <EventCharts ins={eventInsights(event, guests, results, messages, allocationMode(), clock.now())} />

      <section aria-labelledby="g-h" className="card flush">
        <div className="card-head"><h2 id="g-h">Guests</h2></div>
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 760 }}>
            <thead><tr>{["Guest", "Reply", "+1", "Reminders", "Final", "Seats"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {guests.map((g) => {
                const r = byGuest.get(g.id);
                return (
                  <tr key={g.id}>
                    <td><b>{g.name}</b> {g.vip && <span className="chip vip">VIP</span>}<div className="tiny muted">{g.guest_code}</div></td>
                    <td><Chip tone={g.state === "YES" ? "ok" : g.state === "OPT_OUT" ? "bad" : g.state === "UNCLEAR" || g.state === "CLARIFY_SENT" ? "warn" : "neutral"}>{STATE_LABEL[g.state] ?? g.state}</Chip>{g.do_not_contact && <div className="tiny muted" style={{ marginTop: 4 }}>no more emails</div>}</td>
                    <td className="num">{g.plus_ones}</td>
                    <td className="num">{g.reminders_sent}</td>
                    <td>{r ? <Chip tone={finalTone(r.status)}>{r.status}</Chip> : <span className="muted">–</span>}</td>
                    <td className="num">{r?.party_size ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="split" style={{ marginTop: 32 }}>
        <section aria-labelledby="out-h" className="card flush main">
          <div className="card-head"><h2 id="out-h">Emails sent ({outbound.length})</h2></div>
          {outbound.length === 0 ? <p style={{ padding: "0 22px" }}>Nothing sent yet. Invites go out within a minute of upload.</p> : (
            <div className="table-wrap">
              <table className="t" style={{ minWidth: 560 }}>
                <thead><tr>{["When", "What", "To", "Status"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {outbound.map((m) => (
                    <tr key={m.id}>
                      <td className="tiny num" style={{ whiteSpace: "nowrap" }}>{m.sent_at ? time(m.sent_at) : "queued"}</td>
                      <td><b>{KIND[m.kind] ?? m.kind}</b><div className="tiny muted" style={{ overflowWrap: "anywhere" }}>{m.subject}</div></td>
                      <td className="tiny" style={{ overflowWrap: "anywhere" }}>{m.to_email}</td>
                      <td><Chip tone={sendTone(m.status)}>{m.status}</Chip></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section aria-labelledby="in-h" className="card side">
          <h2 id="in-h">Replies ({inbound.length})</h2>
          {inbound.length === 0 ? <p className="small">No replies yet.</p> : (
            <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "grid", gap: 10 }}>
              {inbound.map((m) => (
                <li key={m.id} style={{ borderTop: "2px solid var(--cream-2)", paddingTop: 10 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <Chip tone={m.kind === "auto_reply" ? "neutral" : "info"}>{m.kind === "auto_reply" ? "Auto-reply" : "Reply"}</Chip>
                    {m.late && <Chip tone="warn">late</Chip>}
                    {!m.matched && <Chip tone="bad">unmatched</Chip>}
                  </div>
                  <div className="tiny" style={{ marginTop: 4, overflowWrap: "anywhere" }}>{m.subject}</div>
                  {m.sent_at && <div className="tiny muted">{time(m.sent_at)}</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  );
}
