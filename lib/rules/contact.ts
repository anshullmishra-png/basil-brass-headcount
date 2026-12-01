import type { Event, Guest, GuestMessageKind } from "../types";

export type ContactDecision = { ok: true } | { ok: false; reason: string };

/** Pure. Decides whether `kind` may be emailed to `guest` at `now`. Re-checked inside send.ts right before every send (HR-5). */
export function canEmail(event: Event, guest: Guest, kind: GuestMessageKind, now: Date): ContactDecision {
  if (guest.event_id !== event.id) return { ok: false, reason: "guest_not_in_event" };
  // A reply always gets one acknowledgement, even after a "no" (which sets do_not_contact to stop reminders).
  // Only an explicit opt-out ("stop emailing me") silences it.
  if (kind === "reply_ack") return guest.opted_out ? { ok: false, reason: "opted_out" } : { ok: true };
  if (guest.do_not_contact) return { ok: false, reason: "do_not_contact" };
  const closed = !!event.closed_at || now >= event.closes_at;
  switch (kind) {
    case "invite":
      if (guest.state !== "PENDING") return { ok: false, reason: "already_invited" };
      if (closed) return { ok: false, reason: "window_closed" };
      return { ok: true };
    case "reminder": {
      if (guest.state !== "INVITED") return { ok: false, reason: "not_awaiting_first_reply" };
      if (guest.reminders_sent >= 2) return { ok: false, reason: "max_reminders" };
      if (closed) return { ok: false, reason: "window_closed" };
      const due = reminderDueAt(event, guest.reminders_sent + 1);
      if (now < due) return { ok: false, reason: "not_due" };
      return { ok: true };
    }
    case "clarification":
      if (guest.clarification_sent) return { ok: false, reason: "clarification_already_sent" };
      if (guest.state !== "UNCLEAR") return { ok: false, reason: "not_unclear" };
      if (closed) return { ok: false, reason: "window_closed" };
      return { ok: true };
    case "waitlist":
    case "confirmation":
      return { ok: true };
  }
}

/** Reminder n (1 or 2) is due at t0 + n × gap. */
export function reminderDueAt(event: Event, n: number): Date {
  return new Date(event.t0.getTime() + n * event.reminder_gap_minutes * 60_000);
}
