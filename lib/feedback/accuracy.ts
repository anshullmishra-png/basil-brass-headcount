import type { Actual, FinalResult, Guest, StoredReading } from "../types";

export interface AccuracyReport {
  predictedTotal: number;
  actualTotal: number;
  absError: number;
  perGuest: { guest_code: string; predicted: number; actual: number | null; match: boolean | null }[];
  misreads: StoredReading[];
}

/** Predicted = attending party sizes. Actuals per guest and/or one total row (guest_id null). Pure. */
export function accuracyReport(finalResults: FinalResult[], guests: Guest[], actuals: Actual[], readings: StoredReading[]): AccuracyReport {
  const pred = new Map<string, number>();
  for (const r of finalResults) if (r.status === "ATTENDING") pred.set(r.guest_id, r.party_size);
  const predictedTotal = [...pred.values()].reduce((a, b) => a + b, 0);

  const perGuestActual = new Map<string, number>();
  let totalRow: number | null = null;
  for (const a of actuals) {
    if (a.guest_id) perGuestActual.set(a.guest_id, a.arrived_count);
    else totalRow = a.arrived_count;
  }
  const hasPerGuest = perGuestActual.size > 0;
  const actualTotal = hasPerGuest ? [...perGuestActual.values()].reduce((a, b) => a + b, 0) : (totalRow ?? 0);

  const perGuest = guests.map((g) => {
    const predicted = pred.get(g.id) ?? 0;
    const actual = hasPerGuest ? (perGuestActual.get(g.id) ?? 0) : null;
    return { guest_code: g.guest_code, predicted, actual, match: actual === null ? null : actual === predicted };
  });
  return { predictedTotal, actualTotal, absError: Math.abs(predictedTotal - actualTotal), perGuest, misreads: readings.filter((r) => r.host_marked_wrong) };
}
