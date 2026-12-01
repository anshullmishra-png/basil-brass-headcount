/** One job: validate an uploaded roster and either create the event + guests or tell the host why not. Sends no guest email. */
import { createHash, randomBytes } from "node:crypto";
import type { SendDeps } from "../email/send";
import { sendToHost } from "../email/send";
import { fileError } from "../email/templates";
import { parseWorkbook } from "./parse";
import { validateRoster } from "./validate";

export interface IngestResult { ok: boolean; errors: string[]; warnings: string[]; eventId?: string; showOnPage: boolean }

export async function ingestRoster(deps: SendDeps, buf: ArrayBuffer | Buffer): Promise<IngestResult> {
  const bytes = buf instanceof ArrayBuffer ? Buffer.from(buf) : buf;
  const parsed = parseWorkbook(bytes);
  const v = validateRoster(parsed);
  const code = parsed.event?.event_id || null;
  let errors: string[] = v.ok ? [] : v.errors;
  let hostEmail = v.ok ? v.event.host_email : v.hostEmail;
  const warnings = v.ok ? v.warnings : [];

  if (v.ok && (await deps.store.getEventByCode(v.event.event_code))) errors = [`Event ${v.event.event_code} already exists.`];

  if (errors.length > 0) {
    if (!hostEmail) return { ok: false, errors, warnings, showOnPage: true };
    const hash = createHash("sha256").update(bytes).digest("hex");
    await sendToHost(deps, null, hostEmail, "file_error", `file_error:${code ?? "UNKNOWN"}:${hash}`, fileError(errors), code);
    return { ok: false, errors, warnings, showOnPage: false };
  }
  if (!v.ok) throw new Error("unreachable");

  const t0 = deps.clock.now();
  const rv = await deps.store.latestApprovedRuleVersion();
  const { event } = await deps.store.createEvent(
    {
      event_code: v.event.event_code, name: v.event.name, venue_capacity: v.event.venue_capacity, host_email: v.event.host_email,
      reminder_gap_minutes: v.event.reminder_gap_minutes, rsvp_window_minutes: v.event.rsvp_window_minutes,
      t0, closes_at: new Date(t0.getTime() + v.event.rsvp_window_minutes * 60_000), closed_at: null, rule_version_id: rv?.id ?? null,
    },
    v.guests.map((g) => ({
      guest_code: g.guest_code, name: g.name, email: g.email, vip: g.vip, sheet_order: g.sheet_order,
      reply_token: randomBytes(16).toString("hex"), state: "PENDING" as const, plus_ones: 0, dietary: [], plus_one_dietary: [],
      reminders_sent: 0, clarification_sent: false, do_not_contact: false, opted_out: false, replied_at: null, outcome_note: null,
    })),
  );
  return { ok: true, errors: [], warnings, eventId: event.id, showOnPage: false };
}
