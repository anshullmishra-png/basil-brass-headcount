import { describe, expect, it } from "vitest";
import { seedDemo } from "@/lib/demo/seed";
import { eventInsights } from "@/lib/dashboard/insights";
import { tick } from "@/lib/scheduler/tick";
import { makeDeps } from "./support";

describe("demo seed", () => {
  it("creates two open and one closed demo event with replies, readings and results, and the scheduler delivers nothing", async () => {
    const d = makeDeps();
    const summary = await seedDemo(d.store, d.clock.now());
    expect(summary.map((s) => [s.code, s.closed])).toEqual([["DEMO-01", false], ["DEMO-02", false], ["DEMO-03", true]]);
    const events = await d.store.listEvents();
    for (const e of events) {
      const guests = await d.store.listGuests(e.id);
      const ins = eventInsights(e, guests, await d.store.listFinalResults(e.id), await d.store.listMessages({ eventId: e.id }), "first_fit", d.clock.now());
      expect(ins.funnel.replied).toBeGreaterThan(0);
      expect(ins.timeline.points.length).toBeGreaterThan(0);
      expect(ins.capacity.seated).toBeLessThanOrEqual(e.venue_capacity);
    }
    expect((await d.store.listReadings({})).length).toBeGreaterThan(40);
    // Run the open events through to close: everything is recorded, nothing is delivered.
    for (let i = 0; i < 130; i++) { d.clock.advanceMinutes(1); await tick(d); }
    expect((await d.store.listOpenEvents()).length).toBe(0);
    expect(d.provider.sent).toHaveLength(0);
    await expect(seedDemo(d.store, d.clock.now())).rejects.toThrow(/already exist/);
  });
});
