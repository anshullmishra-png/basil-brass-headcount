import { describe, expect, it } from "vitest";
import { applyReading } from "../lib/guests/applyReading";
import type { Guest, ReplyReading } from "../lib/types";
import { makeGuest } from "./helpers";

const closes = new Date("2026-01-01T15:00:00Z");
const t = (h: number) => new Date(Date.UTC(2026, 0, 1, h));
const rd = (o: Partial<ReplyReading>): ReplyReading => ({ attendance: "yes", plus_ones: 0, dietary: [], plus_one_dietary: [], opt_out: false, confidence: 0.9, evidence: "x", ...o });
const run = (g: Guest, r: ReplyReading, at = t(11)) => { const a = applyReading(g, r, at, closes); return { ...a, g: { ...g, ...a.patch } as Guest }; };

describe("applyReading", () => {
  it("yes sets replied_at, plus-ones, dietary", () => {
    const { g, action } = run(makeGuest({ state: "INVITED" }), rd({ plus_ones: 2, dietary: ["vegan"], plus_one_dietary: ["jain", "halal", "vegan"] }));
    expect(action).toBe("none");
    expect(g.state).toBe("YES");
    expect(g.plus_ones).toBe(2);
    expect(g.replied_at).toEqual(t(11));
    expect(g.plus_one_dietary).toEqual(["jain", "halal"]);
  });
  it("yes then no; no then yes clears dnc", () => {
    const a = run(makeGuest({ state: "INVITED" }), rd({}), t(10));
    const b = run(a.g, rd({ attendance: "no" }), t(11));
    expect(b.g.state).toBe("NO");
    expect(b.g.do_not_contact).toBe(true);
    expect(b.g.plus_ones).toBe(0);
    const c = run(b.g, rd({ plus_ones: 1 }), t(12));
    expect(c.g.state).toBe("YES");
    expect(c.g.do_not_contact).toBe(false);
    expect(c.g.replied_at).toEqual(t(12));
  });
  it("opt-out never cleared by later yes", () => {
    const a = run(makeGuest({ state: "INVITED" }), rd({ attendance: "no", opt_out: true }));
    expect(a.g.opted_out).toBe(true);
    const b = run(a.g, rd({}), t(12));
    expect(b.g.state).toBe("YES");
    expect(b.g.opted_out).toBe(true);
    expect(b.g.do_not_contact).toBe(true);
  });
  it("unclear first -> send_clarification", () => {
    const r = run(makeGuest({ state: "INVITED" }), rd({ attendance: "unclear" }));
    expect(r.action).toBe("send_clarification");
    expect(r.g.state).toBe("UNCLEAR");
  });
  it("unclear after clarification -> NO + dnc + note", () => {
    const r = run(makeGuest({ state: "UNCLEAR", clarification_sent: true }), rd({ attendance: "unclear" }));
    expect(r.action).toBe("none");
    expect(r.g.state).toBe("NO");
    expect(r.g.do_not_contact).toBe(true);
    expect(r.g.outcome_note).toBe("unclear_after_clarification");
  });
  it("unclear after a definitive answer -> no change", () => {
    for (const state of ["YES", "NO"] as const) {
      const r = run(makeGuest({ state }), rd({ attendance: "unclear" }));
      expect(r.patch).toEqual({});
      expect(r.action).toBe("none");
    }
  });
  it("late -> action late, empty patch", () => {
    const r = run(makeGuest({ state: "INVITED" }), rd({}), closes);
    expect(r).toMatchObject({ action: "late", patch: {} });
  });
});
