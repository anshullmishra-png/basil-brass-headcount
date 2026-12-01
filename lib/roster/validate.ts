/** One job: pure validation + normalisation of a parsed roster. Collects every error. */
import type { ParsedWorkbook } from "./parse";

export interface NormEvent { event_code: string; name: string; venue_capacity: number; host_email: string; reminder_gap_minutes: number; rsvp_window_minutes: number }
export interface NormGuest { guest_code: string; name: string; email: string; vip: boolean; sheet_order: number }
export type RosterValidation =
  | { ok: true; event: NormEvent; guests: NormGuest[]; warnings: string[] }
  | { ok: false; errors: string[]; hostEmail: string | null };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isEmail = (s: string) => EMAIL.test(s);

export function parseVip(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (s === "") return false;
  if (["true", "y", "yes", "1"].includes(s)) return true;
  if (["false", "n", "no", "0"].includes(s)) return false;
  return null;
}

/** The owner needs the final headcount within two hours of upload, so longer RSVP windows are rejected. */
export const MAX_WINDOW_MINUTES = 120;
/** Whole minutes above 0 (the database stores minutes as integers). */
const posInt = (s: string) => (/^\d+$/.test(s.trim()) && Number(s) > 0 ? Number(s) : null);

export function validateRoster(p: ParsedWorkbook): RosterValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (p.error) return { ok: false, errors: [p.error], hostEmail: null };
  for (const s of ["Guests", "Event"]) if (p.missingSheets.includes(s)) errors.push(`Sheet "${s}" is missing.`);

  let hostEmail: string | null = null;
  let ev: NormEvent | null = null;
  if (!p.missingSheets.includes("Event")) {
    if (p.eventRows !== 1 || !p.event) {
      errors.push("The Event sheet must have exactly one row.");
      if (p.event && isEmail(p.event.host_email)) hostEmail = p.event.host_email;
    } else {
      const e = p.event;
      const before = errors.length;
      if (!e.event_id) errors.push("The event has no event ID.");
      if (!e.event_name) errors.push("The event has no event name.");
      if (!e.host_email) errors.push("The event has no host email.");
      else if (!isEmail(e.host_email)) errors.push(`The event has an invalid host email: "${e.host_email}".`);
      else hostEmail = e.host_email;
      const cap = Number(e.venue_capacity);
      if (!/^\d+$/.test(e.venue_capacity) || cap < 1) errors.push("Venue capacity must be a whole number above 0.");
      const gap = posInt(e.reminder_gap_minutes);
      if (gap === null) errors.push("Reminder gap must be a whole number of minutes above 0.");
      const win = posInt(e.rsvp_window_minutes);
      if (win === null) errors.push("RSVP window must be a whole number of minutes above 0.");
      else if (win > MAX_WINDOW_MINUTES) errors.push(`The RSVP window must be ${MAX_WINDOW_MINUTES} minutes or less (it is ${win}), so the final headcount reaches you within two hours.`);
      if (errors.length === before) {
        ev = { event_code: e.event_id, name: e.event_name, venue_capacity: cap, host_email: e.host_email, reminder_gap_minutes: gap!, rsvp_window_minutes: win! };
      }
    }
  }

  const guests: NormGuest[] = [];
  if (!p.missingSheets.includes("Guests")) {
    if (p.guests.length === 0) errors.push("The guest list is empty.");
    const ids = new Map<string, number>();
    const emails = new Map<string, number>();
    p.guests.forEach((g, i) => {
      const label = g.guest_id;
      if (!label) errors.push(`Guest on row ${g.row} has no guest ID.`);
      else ids.set(label, (ids.get(label) ?? 0) + 1);
      const who = label || `on row ${g.row}`;
      const lead = label ? `Guest ${label}` : `Guest ${who}`;
      if (!g.email) errors.push(`${lead} has no email address.`);
      else if (!isEmail(g.email)) errors.push(`${lead} has an invalid email: "${g.email}".`);
      else emails.set(g.email.toLowerCase(), (emails.get(g.email.toLowerCase()) ?? 0) + 1);
      const vip = parseVip(g.vip);
      if (vip === null) errors.push(`${lead} has an unclear VIP value: "${g.vip}".`);
      guests.push({ guest_code: g.guest_id, name: g.name, email: g.email, vip: vip === true, sheet_order: i });
    });
    for (const [id, n] of ids) if (n > 1) errors.push(`Guest ID ${id} appears twice.`);
    const firstSeen = new Map<string, string>();
    p.guests.forEach((g) => { const k = g.email.toLowerCase(); if (!firstSeen.has(k)) firstSeen.set(k, g.email); });
    for (const [k, n] of emails) if (n > 1) errors.push(`Email ${firstSeen.get(k)} appears twice.`);
  }

  if (errors.length > 0 || !ev) return { ok: false, errors, hostEmail };
  return { ok: true, event: ev, guests, warnings };
}
