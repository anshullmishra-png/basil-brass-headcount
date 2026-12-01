import { getDeps } from "@/lib/deps";
import { isEventId } from "@/lib/ids";

export const dynamic = "force-dynamic";

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { store } = await getDeps();
  // Only the event's random id (the link the host gets after upload) opens this page. The event code (EV-01) is in every
  // guest email subject, so looking events up by code would let a guest see the whole guest list.
  const event = isEventId(id) ? await store.getEvent(id) : null;
  if (!event) return <main><h1>Event not found</h1></main>;
  const [guests, messages, results] = await Promise.all([store.listGuests(event.id), store.listMessages({ eventId: event.id }), store.listFinalResults(event.id)]);
  const byGuest = new Map(results.map((r) => [r.guest_id, r]));
  const outbound = messages.filter((m) => m.direction === "out");
  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 960, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>[{event.event_code}] {event.name}</h1>
      <p>
        Capacity {event.venue_capacity} · window closes {event.closes_at.toISOString()} · {event.closed_at ? `closed ${event.closed_at.toISOString()}` : "open"}
      </p>
      <h2>Guests</h2>
      <table cellPadding={6} style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead><tr><th align="left">ID</th><th align="left">Name</th><th align="left">VIP</th><th align="left">State</th><th align="left">+1</th><th align="left">Reminders</th><th align="left">Final</th><th align="left">Seats</th></tr></thead>
        <tbody>
          {guests.map((g) => {
            const r = byGuest.get(g.id);
            return (
              <tr key={g.id} style={{ borderTop: "1px solid #ddd" }}>
                <td>{g.guest_code}</td><td>{g.name}</td><td>{g.vip ? "VIP" : ""}</td><td>{g.state}{g.do_not_contact ? " (DNC)" : ""}</td>
                <td>{g.plus_ones}</td><td>{g.reminders_sent}</td><td>{r?.status ?? "-"}</td><td>{r?.party_size ?? "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h2>Emails sent ({outbound.length})</h2>
      <ul>
        {outbound.map((m) => (<li key={m.id}>{m.sent_at?.toISOString() ?? m.status} · {m.kind} · to {m.to_email} · {m.subject} [{m.status}]</li>))}
      </ul>
      <h2>Replies received ({messages.length - outbound.length})</h2>
      <ul>
        {messages.filter((m) => m.direction === "in").map((m) => (<li key={m.id}>{m.kind}{m.late ? " (late)" : ""}{m.matched ? "" : " (unmatched)"} · {m.subject}</li>))}
      </ul>
    </main>
  );
}
