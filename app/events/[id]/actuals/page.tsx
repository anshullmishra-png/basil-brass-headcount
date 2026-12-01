import { getDeps } from "@/lib/deps";
import { isEventId } from "@/lib/ids";
import { accuracyReport } from "@/lib/feedback/accuracy";
import { Chip, NotFound, Shell, Stats } from "../../../dashboard/ui";
import { ActualsForm, MarkWrong } from "./ActualsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Actual attendance · Basil & Brass Headcount" };

export default async function ActualsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { store } = await getDeps();
  const event = isEventId(id) ? await store.getEvent(id) : null; // random id only, never the event code (see events/[id]/page.tsx)
  if (!event) return <NotFound />;
  const [guests, finals, actuals, readings] = await Promise.all([
    store.listGuests(event.id), store.listFinalResults(event.id), store.listActuals(event.id), store.listReadings({ eventId: event.id }),
  ]);
  const rep = accuracyReport(finals, guests, actuals, readings);
  const code = new Map(guests.map((g) => [g.id, g.guest_code]));
  return (
    <Shell eyebrow={`${event.event_code} · after the event`} title="Who actually came"
      intro={<>Enter the real attendance to see how accurate the headcount was. <a href={`/events/${event.id}`}>Back to the event</a></>}>
      <Stats label="Accuracy" items={[
        ["Headcount sent", String(rep.predictedTotal), "seats allocated at close"],
        ["Actually came", String(rep.actualTotal), "from what you entered"],
        ["Off by", String(rep.absError), rep.absError === 0 ? "spot on" : "people"],
        ["Misreads flagged", String(rep.misreads.length), "used to improve the reader"],
      ]} />

      <div className="split">
        <section aria-labelledby="ent-h" className="card main">
          <h2 id="ent-h">Enter attendance</h2>
          <ActualsForm eventId={event.id} guests={guests.map((g) => ({ id: g.id, label: `${g.guest_code} · ${g.name}` }))} />
        </section>
        <section aria-labelledby="per-h" className="card flush side">
          <div className="card-head"><h2 id="per-h">Per guest</h2></div>
          <div className="table-wrap">
            <table className="t">
              <thead><tr>{["Guest", "Predicted", "Actual", "Match"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>{rep.perGuest.map((p) => (
                <tr key={p.guest_code}>
                  <td>{p.guest_code}</td><td className="num">{p.predicted}</td><td className="num">{p.actual ?? "–"}</td>
                  <td>{p.match === null ? <span className="muted">–</span> : <Chip tone={p.match ? "ok" : "warn"}>{p.match ? "yes" : "no"}</Chip>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      </div>

      <section aria-labelledby="rd-h" className="card" style={{ marginTop: 32 }}>
        <h2 id="rd-h">What the reader understood</h2>
        {readings.length === 0 ? <p className="small">No replies were read for this event.</p> : (
          <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "grid", gap: 10 }}>
            {readings.map((r) => (
              <li key={r.id} className="row" style={{ borderTop: "2px solid var(--cream-2)", paddingTop: 10, justifyContent: "space-between" }}>
                <span><b>{code.get(r.guest_id)}</b> · {r.reading.attendance} +{r.reading.plus_ones} · <i>&ldquo;{r.reading.evidence}&rdquo;</i></span>
                {r.host_marked_wrong ? <Chip tone="bad">marked wrong</Chip> : <MarkWrong readingId={r.id} />}
              </li>
            ))}
          </ul>
        )}
        <p className="tiny muted" style={{ margin: "14px 0 0" }}>Marked misreads feed <a href="/dashboard/rules">Rules &amp; learning</a>.</p>
      </section>
    </Shell>
  );
}
