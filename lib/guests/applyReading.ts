import type { Guest, ReplyReading } from "../types";

export type ReplyAction = "none" | "send_clarification" | "late";
export interface ApplyResult { patch: Partial<Guest>; action: ReplyAction }

/** Pure. How one reading changes one guest (LLD "Reply processing"). */
export function applyReading(guest: Guest, r: ReplyReading, receivedAt: Date, closesAt: Date): ApplyResult {
  if (receivedAt >= closesAt) return { patch: {}, action: "late" };
  const patch: Partial<Guest> = {};
  const optedOut = guest.opted_out || r.opt_out;
  if (r.opt_out) Object.assign(patch, { opted_out: true, do_not_contact: true });

  if (r.attendance === "yes") {
    Object.assign(patch, {
      state: "YES", plus_ones: r.plus_ones, dietary: r.dietary, plus_one_dietary: r.plus_one_dietary.slice(0, r.plus_ones),
      replied_at: receivedAt, do_not_contact: optedOut, outcome_note: null,
    });
    return { patch, action: "none" };
  }
  if (r.attendance === "no") {
    Object.assign(patch, { state: "NO", plus_ones: 0, dietary: [], plus_one_dietary: [], replied_at: null, do_not_contact: true, outcome_note: null });
    return { patch, action: "none" };
  }
  // unclear
  if (r.opt_out) { patch.state = guest.state === "YES" ? "YES" : "OPT_OUT"; return { patch, action: "none" }; }
  if (guest.state === "YES" || guest.state === "NO" || guest.state === "OPT_OUT") return { patch, action: "none" }; // latest DEFINITIVE wins
  if (!guest.clarification_sent) { patch.state = "UNCLEAR"; return { patch, action: optedOut ? "none" : "send_clarification" }; }
  Object.assign(patch, { state: "NO", do_not_contact: true, outcome_note: "unclear_after_clarification" });
  return { patch, action: "none" };
}
