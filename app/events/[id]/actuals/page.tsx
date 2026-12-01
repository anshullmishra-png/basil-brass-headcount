import { getDeps } from "@/lib/deps";
import { isEventId } from "@/lib/ids";
import { accuracyReport } from "@/lib/feedback/accuracy";
import { ActualsForm, MarkWrong } from "./ActualsForm";

export const dynamic = "force-dynamic";

export default async function ActualsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { store } = await getDeps();
  const event = isEventId(id) ? await store.getEvent(id) : null; // random id only, never the event code (see events/[id]/page.tsx)
  if (!event) return <main><h1>Event not found</h1></main>;
  const [guests, finals, actuals, readings] = await Promise.all([
    store.listGuests(event.id), store.listFinalResults(event.id), store.listActuals(event.id), store.listReadings({ eventId: event.id }),
  ]);
  const rep = accuracyReport(finals, guests, actuals, readings);
  const code = new Map(guests.map((g) => [g.id, g.guest_code]));
  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 960, margin: "2rem auto", padding: "0 1rem" }}>
      <h1>[{event.event_code}] Actual attendance</h1>
      <ActualsForm eventId={event.id} guests={guests.map((g) => ({ id: g.id, label: `${g.guest_code} ${g.name}` }))} />
      <h2>Accuracy</h2>
      <p>Predicted {rep.predictedTotal} · actual {rep.actualTotal} · absolute error {rep.absError}</p>
      <table cellPadding={4}>
        <thead><tr><th align="left">Guest</th><th>Predicted</th><th>Actual</th><th>Match</th></tr></thead>
        <tbody>{rep.perGuest.map((p) => (<tr key={p.guest_code}><td>{p.guest_code}</td><td>{p.predicted}</td><td>{p.actual ?? "-"}</td><td>{p.match === null ? "-" : p.match ? "yes" : "no"}</td></tr>))}</tbody>
      </table>
      <h2>Readings</h2>
      <ul>
        {readings.map((r) => (
          <li key={r.id}>{code.get(r.guest_id)} · {r.reading.attendance} +{r.reading.plus_ones} · &ldquo;{r.reading.evidence}&rdquo; {r.host_marked_wrong ? <b>(marked wrong)</b> : <MarkWrong readingId={r.id} />}</li>
        ))}
      </ul>
      <p>Misreads flagged: {rep.misreads.length}. <a href="/dashboard/rules">Go to Rules &amp; learning</a></p>
    </main>
  );
}
