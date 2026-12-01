/** UNIT: Rules & learning tab data. */
import { describe, expect, it } from "vitest";
import { learningData } from "@/lib/dashboard/learning";
import type { Actual, Event, FinalResult, Guest, RuleVersion, StoredReading } from "@/lib/types";

const ev = { id: "e1", event_code: "EV-01", name: "Dinner" } as Event;
const guests = [
  { id: "g1", guest_code: "G001", name: "Asha", clarification_sent: true },
  { id: "g2", guest_code: "G002", name: "Ben", clarification_sent: false },
] as Guest[];
const rd = (id: string, guest_id: string, wrong: boolean, reading: Partial<StoredReading["reading"]>) =>
  ({ id, guest_id, host_marked_wrong: wrong, created_at: new Date(1), reading: { attendance: "yes", plus_ones: 0, dietary: [], plus_one_dietary: [], opt_out: false, evidence: "", ...reading } } as StoredReading);
const rule = (id: string, status: RuleVersion["status"], at: number) => ({ id, status, created_at: new Date(at), approved_at: status === "approved" ? new Date(at) : null } as RuleVersion);

describe("learningData", () => {
  const readings = [rd("r1", "g1", true, { plus_ones: 1, dietary: ["vegan"], evidence: "me and my partner" }), rd("r2", "g2", false, {})];
  const results = [{ guest_id: "g1", status: "ATTENDING", party_size: 2 }, { guest_id: "g2", status: "ATTENDING", party_size: 1 }] as FinalResult[];
  const actuals = [{ guest_id: null, arrived_count: 5 }] as Actual[];
  const d = learningData([{ event: ev, guests, results, actuals, readings }], [rule("a", "approved", 1), rule("b", "approved", 3), rule("s", "suggested", 4), rule("x", "rejected", 2)]);

  it("counts readings, misreads and clarifications; describes what the reader understood", () => {
    expect(d.stats).toEqual({ readings: 2, misreads: 1, guests: 2, clarified: 1 });
    expect(d.misreads[0]).toMatchObject({ eventCode: "EV-01", guest: "G001 Asha", read: "coming, +1, vegan", evidence: "me and my partner" });
  });
  it("headcount vs actual attendance per event", () => {
    expect(d.accuracy).toEqual([{ eventId: "e1", eventCode: "EV-01", name: "Dinner", predicted: 3, actual: 5, error: 2 }]);
  });
  it("current rule = latest approved; suggestions waiting; the rest is history", () => {
    expect(d.current?.id).toBe("b");
    expect(d.suggested.map((r) => r.id)).toEqual(["s"]);
    expect(d.history.map((r) => r.id)).toEqual(["x", "a"]);
  });
  it("edge: no events, no rules", () => {
    const e = learningData([], []);
    expect(e).toMatchObject({ stats: { readings: 0, misreads: 0, guests: 0, clarified: 0 }, current: null, suggested: [], history: [], accuracy: [] });
  });
});
