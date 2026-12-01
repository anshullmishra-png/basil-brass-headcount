import { describe, expect, it } from "vitest";
import { dietLabel, eventInsights } from "@/lib/dashboard/insights";
import type { Message } from "@/lib/types";
import { makeEvent, makeGuest } from "../helpers";

const t0 = new Date("2026-01-01T10:00:00Z");
const at = (min: number) => new Date(+t0 + min * 60_000);
const reply = (guest_id: string, min: number, extra: Partial<Message> = {}): Message => ({
  id: `m-${guest_id}-${min}`, event_id: "ev-id-1", guest_id, direction: "in", kind: "reply", to_email: null, subject: "Re", body: "",
  provider_id: null, idempotency_key: null, status: "received", sent_at: at(min), matched: true, late: false, in_reply_to: null, ...extra,
});

describe("event insights", () => {
  const e = makeEvent({ venue_capacity: 6, reminder_gap_minutes: 20, rsvp_window_minutes: 60, closes_at: at(60) });
  const a = makeGuest({ state: "YES", plus_ones: 1, replied_at: at(5), dietary: ["vegetarian"], plus_one_dietary: ["gluten_free"] }); // 2 seats
  const b = makeGuest({ state: "YES", plus_ones: 3, replied_at: at(10) }); // 4 seats -> fills to 6
  const c = makeGuest({ state: "YES", plus_ones: 1, replied_at: at(30), dietary: ["vegan"] }); // 2 -> doesn't fit
  const d = makeGuest({ state: "NO", do_not_contact: true });
  const f = makeGuest({ state: "UNCLEAR" });
  const g = makeGuest({ state: "INVITED" });
  const guests = [a, b, c, d, f, g];
  const msgs = [reply(a.id, 5), reply(a.id, 8), reply(b.id, 10), reply(c.id, 30), reply(d.id, 25), reply(f.id, 40), reply(g.id, 70, { late: true })];
  const ins = eventInsights(e, guests, [], msgs, "first_fit", at(45));

  it("capacity: seated vs overflow vs still waiting", () => {
    expect(ins.capacity).toEqual({ capacity: 6, seated: 6, overflow: 2, waiting: 2, free: 0 });
  });
  it("funnel counts guests at each step", () => {
    expect(ins.funnel).toEqual({ invited: 6, replied: 5, coming: 3, seated: 2, notComing: 1, unclear: 1, noReply: 1 });
  });
  it("timeline: one point per guest at their first on-time reply, plus reminder marks", () => {
    expect(ins.timeline.points.map((p) => [(+p.at - +t0) / 60_000, p.count])).toEqual([[5, 1], [10, 2], [25, 3], [30, 4], [40, 5]]);
    expect(ins.timeline.reminders.map((r) => (+r - +t0) / 60_000)).toEqual([20, 40]);
    expect(+ins.timeline.now).toBe(+at(45));
  });
  it("dietary counts only seated people, guests and plus-ones", () => {
    expect(ins.dietary).toEqual([{ need: "gluten_free", count: 1 }, { need: "vegetarian", count: 1 }]);
  });
  it("labels dietary needs for people", () => {
    expect(dietLabel("gluten_free")).toBe("Gluten free");
    expect(dietLabel("other:no garlic")).toBe("Other: no garlic");
  });
  it("after close, uses the saved results and nothing is waiting", () => {
    const closed = { ...e, closed_at: at(60) };
    const results = guests.map((x, i) => ({ id: `r${i}`, event_id: e.id, guest_id: x.id, status: x === a ? "ATTENDING" as const : "DECLINED" as const, party_size: x === a ? 2 : 0, reason: null, created_at: at(60) }));
    const r = eventInsights(closed, guests, results, msgs, "first_fit", at(90));
    expect(r.closed).toBe(true);
    expect(r.capacity).toEqual({ capacity: 6, seated: 2, overflow: 0, waiting: 0, free: 4 });
    expect(+r.timeline.now).toBe(+at(60));
  });
});
