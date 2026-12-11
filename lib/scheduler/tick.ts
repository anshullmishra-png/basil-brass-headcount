import { CLOSE_EMAIL_RETRY_MS, closeEvent, needsCloseRetry, sendCloseEmails } from "../close/closeEvent";
import { alertHostOfFailures } from "../email/failureAlert";
import { sendToGuest, type SendDeps, type SendResult } from "../email/send";
import { cleanReply } from "../reader/clean";
import * as T from "../email/templates";
import { canEmail } from "../rules/contact";

/** failed: guest emails the provider rejected this pass (e.g. a dead Gmail token); only present when > 0. */
export interface TickResult { invites: number; reminders: number; closed: number; failed?: number; lastError?: string }

/** Idempotent scheduler pass (HR-3, HR-4, HR-12). Sends are guarded by canEmail + unique idempotency keys; state updates follow successful sends. */
export async function tick(deps: SendDeps): Promise<TickResult> {
  const out: TickResult = { invites: 0, reminders: 0, closed: 0 };
  const noteFailure = (r: SendResult) => {
    if (r.sent || !r.reason.startsWith("provider_error")) return;
    out.failed = (out.failed ?? 0) + 1;
    out.lastError = r.reason;
  };
  for (const ev of await deps.store.listOpenEvents()) {
    const now = deps.clock.now();
    if (now < ev.closes_at) {
      for (const g0 of await deps.store.listGuests(ev.id)) {
        let g = g0;
        if (canEmail(ev, g, "invite", now).ok) {
          const r = await sendToGuest(deps, ev.id, g.id, "invite", `${g.id}:invite`, T.invite);
          noteFailure(r);
          // "duplicate" = a previous run claimed the key but crashed before the state update: repair it, don't resend.
          if (r.sent || r.reason === "duplicate") {
            g = await deps.store.updateGuest(g.id, { state: "INVITED" });
            if (r.sent) out.invites++;
          }
        }
        const n = g.reminders_sent + 1;
        if (g.state === "INVITED" && canEmail(ev, g, "reminder", deps.clock.now()).ok) {
          const r = await sendToGuest(deps, ev.id, g.id, "reminder", `${g.id}:reminder:${n}`, T.reminder);
          noteFailure(r);
          if (r.sent || r.reason === "duplicate") {
            await deps.store.updateGuest(g.id, { reminders_sent: n });
            if (r.sent) out.reminders++;
          }
        }
        // Retry a clarification whose first send failed (it is normally sent straight away when the unclear reply arrives).
        if (g.state === "UNCLEAR" && canEmail(ev, g, "clarification", deps.clock.now()).ok) {
          const replies = (await deps.store.listMessages({ guestId: g.id, direction: "in" })).filter((m) => m.kind === "reply" && !m.late);
          const text = cleanReply(replies.sort((a, b) => +a.sent_at! - +b.sent_at!).at(-1)?.body ?? "");
          const r = await sendToGuest(deps, ev.id, g.id, "clarification", `${g.id}:clarification`, (e, gg) => T.clarification(e, gg, text));
          noteFailure(r);
          if (r.sent || r.reason === "duplicate") await deps.store.updateGuest(g.id, { clarification_sent: true, state: "CLARIFY_SENT" });
        }
      }
    }
    if (deps.clock.now() >= ev.closes_at && (await closeEvent(deps, ev.id)).closed) out.closed++;
  }
  for (const ev of await deps.store.listEvents()) {
    if (ev.closed_at && +deps.clock.now() - +ev.closed_at > CLOSE_EMAIL_RETRY_MS) continue;
    // Retry close emails (final headcount, waitlist, escalations) that failed during a provider outage at close.
    if (ev.closed_at && (await needsCloseRetry(deps, ev.id, ev.closed_at))) await sendCloseEmails(deps, ev.id);
    // Emails still undelivered after a retry: tell the host (at most once an hour per event).
    await alertHostOfFailures(deps, (await deps.store.getEvent(ev.id))!);
  }
  return out;
}
