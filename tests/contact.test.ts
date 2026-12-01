import { describe, expect, it } from "vitest";
import { canEmail, reminderDueAt } from "../lib/rules/contact";
import { makeEvent, makeGuest } from "./helpers";

const ev = makeEvent(); // t0 10:00, gap 60, closes 15:00
const min = (m: number) => new Date(ev.t0.getTime() + m * 60_000);
const why = (r: ReturnType<typeof canEmail>) => (r.ok ? "ok" : r.reason);

describe("canEmail", () => {
  it("invite", () => {
    expect(why(canEmail(ev, makeGuest({ event_id: ev.id }), "invite", min(0)))).toBe("ok");
    expect(why(canEmail(ev, makeGuest({ event_id: ev.id, state: "INVITED" }), "invite", min(0)))).toBe("already_invited");
    expect(why(canEmail(ev, makeGuest({ event_id: ev.id }), "invite", min(300)))).toBe("window_closed");
  });
  it("reminder due times", () => {
    const g1 = makeGuest({ event_id: ev.id, state: "INVITED", reminders_sent: 0 });
    expect(reminderDueAt(ev, 1)).toEqual(min(60));
    expect(reminderDueAt(ev, 2)).toEqual(min(120));
    expect(why(canEmail(ev, g1, "reminder", min(59)))).toBe("not_due");
    expect(why(canEmail(ev, g1, "reminder", min(60)))).toBe("ok");
    const g2 = { ...g1, reminders_sent: 1 };
    expect(why(canEmail(ev, g2, "reminder", min(119)))).toBe("not_due");
    expect(why(canEmail(ev, g2, "reminder", min(120)))).toBe("ok");
  });
  it("max 2 reminders, wrong state, closed", () => {
    const g = makeGuest({ event_id: ev.id, state: "INVITED", reminders_sent: 2 });
    expect(why(canEmail(ev, g, "reminder", min(200)))).toBe("max_reminders");
    expect(why(canEmail(ev, { ...g, reminders_sent: 0, state: "YES" }, "reminder", min(200)))).toBe("not_awaiting_first_reply");
    expect(why(canEmail(ev, { ...g, reminders_sent: 0 }, "reminder", min(300)))).toBe("window_closed");
    expect(why(canEmail(makeEvent({ closed_at: min(10) }), { ...g, reminders_sent: 0 }, "reminder", min(100)))).toBe("window_closed");
  });
  it("clarification", () => {
    const g = makeGuest({ event_id: ev.id, state: "UNCLEAR" });
    expect(why(canEmail(ev, g, "clarification", min(10)))).toBe("ok");
    expect(why(canEmail(ev, { ...g, clarification_sent: true }, "clarification", min(10)))).toBe("clarification_already_sent");
    expect(why(canEmail(ev, { ...g, state: "INVITED" }, "clarification", min(10)))).toBe("not_unclear");
    expect(why(canEmail(ev, g, "clarification", min(300)))).toBe("window_closed");
  });
  it("waitlist ok after close; do_not_contact blocks all kinds; other event blocked", () => {
    const g = makeGuest({ event_id: ev.id, state: "YES" });
    expect(why(canEmail(ev, g, "waitlist", min(400)))).toBe("ok");
    for (const k of ["invite", "reminder", "clarification", "waitlist"] as const)
      expect(why(canEmail(ev, { ...g, do_not_contact: true }, k, min(10)))).toBe("do_not_contact");
    expect(why(canEmail(ev, makeGuest({ event_id: "other" }), "waitlist", min(10)))).toBe("guest_not_in_event");
  });
});
