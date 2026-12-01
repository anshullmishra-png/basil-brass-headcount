/** One job: the numbers and lists on the dashboard's Rules & learning tab. Pure. */
import { accuracyReport } from "../feedback/accuracy";
import type { Actual, Event, FinalResult, Guest, RuleVersion, StoredReading } from "../types";

export interface MisreadRow { id: string; eventCode: string; guest: string; read: string; evidence: string; when: Date }
export interface AccuracyRow { eventId: string; eventCode: string; name: string; predicted: number; actual: number; error: number }
export interface EventBundle { event: Event; guests: Guest[]; results: FinalResult[]; actuals: Actual[]; readings: StoredReading[] }

const describe = (r: StoredReading["reading"]) =>
  r.opt_out ? "asked to stop emails"
    : r.attendance === "yes" ? `coming${r.plus_ones ? `, +${r.plus_ones}` : ""}${r.dietary.length + r.plus_one_dietary.length ? `, ${[...r.dietary, ...r.plus_one_dietary].join(", ")}` : ""}`
    : r.attendance === "no" ? "not coming" : "unclear";

export function learningData(bundles: EventBundle[], rules: RuleVersion[]) {
  const misreads: MisreadRow[] = [];
  let readings = 0, clarified = 0, guests = 0;
  const accuracy: AccuracyRow[] = [];
  for (const b of bundles) {
    const byId = new Map(b.guests.map((g) => [g.id, g]));
    guests += b.guests.length;
    clarified += b.guests.filter((g) => g.clarification_sent).length;
    readings += b.readings.length;
    for (const r of b.readings.filter((r) => r.host_marked_wrong)) {
      const g = byId.get(r.guest_id);
      misreads.push({ id: r.id, eventCode: b.event.event_code, guest: g ? `${g.guest_code} ${g.name}` : "Unknown guest", read: describe(r.reading), evidence: r.reading.evidence, when: r.created_at });
    }
    if (b.actuals.length) {
      const a = accuracyReport(b.results, b.guests, b.actuals, []);
      accuracy.push({ eventId: b.event.id, eventCode: b.event.event_code, name: b.event.name, predicted: a.predictedTotal, actual: a.actualTotal, error: a.absError });
    }
  }
  const byNewest = (x: RuleVersion, y: RuleVersion) => +y.created_at - +x.created_at;
  const approved = rules.filter((r) => r.status === "approved").sort((x, y) => +(y.approved_at ?? y.created_at) - +(x.approved_at ?? x.created_at));
  return {
    stats: { readings, misreads: misreads.length, guests, clarified },
    misreads: misreads.sort((x, y) => +y.when - +x.when),
    accuracy,
    current: approved[0] ?? null,
    suggested: rules.filter((r) => r.status === "suggested").sort(byNewest),
    history: rules.filter((r) => r.status !== "suggested" && r.id !== approved[0]?.id).sort(byNewest),
  };
}
