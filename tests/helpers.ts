import type { Event, Guest } from "../lib/types";

let n = 0;
export function makeEvent(o: Partial<Event> = {}): Event {
  const t0 = new Date("2026-01-01T10:00:00Z");
  return {
    id: "ev-id-1", event_code: "EV-01", name: "Test Dinner", venue_capacity: 10, host_email: "host@example.com",
    reminder_gap_minutes: 60, rsvp_window_minutes: 300, t0, closes_at: new Date(t0.getTime() + 300 * 60_000),
    closed_at: null, rule_version_id: null, created_at: t0, ...o,
  };
}

export function makeGuest(o: Partial<Guest> = {}): Guest {
  n++;
  return {
    id: `g-id-${n}`, event_id: "ev-id-1", guest_code: `G${String(n).padStart(3, "0")}`, name: `Guest ${n}`, email: `guest${n}@example.com`,
    vip: false, sheet_order: n, reply_token: `tok${n}`, state: "PENDING", plus_ones: 0, dietary: [], plus_one_dietary: [],
    reminders_sent: 0, clarification_sent: false, do_not_contact: false, opted_out: false, replied_at: null, outcome_note: null, ...o,
  };
}
