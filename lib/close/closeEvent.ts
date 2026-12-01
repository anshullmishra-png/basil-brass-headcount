import { allocate, allocationMode, type Allocation } from "../allocate/allocate";
import { sendToGuest, sendToHost, type SendDeps } from "../email/send";
import * as T from "../email/templates";
import { finalReport } from "../report/finalReport";

/** How long after close the tick keeps retrying close emails that failed to send (e.g. provider outage). */
export const CLOSE_EMAIL_RETRY_MS = 24 * 60 * 60_000;

/**
 * Window close (BUILD_PROMPT §8). Freezing + allocation happen exactly once (markClosed is compare-and-set, results saved once);
 * the close emails are sent by sendCloseEmails, which is safe to repeat because every send has an idempotency key.
 */
export async function closeEvent(deps: SendDeps, eventId: string): Promise<{ closed: boolean }> {
  const now = deps.clock.now();
  const event = await deps.store.getEvent(eventId);
  if (!event || now < event.closes_at) return { closed: false };
  if (!(await deps.store.markClosed(eventId, now))) return { closed: false }; // already closed → replies frozen

  const guests = await deps.store.listGuests(eventId);
  const allocation = allocate(guests, event.venue_capacity, allocationMode());
  await deps.store.saveFinalResults(guests.map((g) => ({
    event_id: eventId, guest_id: g.id, status: allocation.get(g.id)!.status, party_size: allocation.get(g.id)!.party_size, reason: g.outcome_note,
  })));
  await sendCloseEmails(deps, eventId);
  return { closed: true };
}

/**
 * Sends the waitlist notices, one ESCALATION per silent VIP, and the Final headcount email, from the saved final results.
 * Already-sent emails are skipped by their idempotency keys; failed ones are retried. Returns true once the final email is sent.
 */
export async function sendCloseEmails(deps: SendDeps, eventId: string): Promise<boolean> {
  const event = await deps.store.getEvent(eventId);
  if (!event?.closed_at) return false;
  const guests = await deps.store.listGuests(eventId);
  const allocation = new Map<string, Allocation>((await deps.store.listFinalResults(eventId)).map((r) => [r.guest_id, { status: r.status, party_size: r.party_size }]));
  if (guests.some((g) => !allocation.has(g.id))) return false;
  const used = [...allocation.values()].reduce((s, a) => s + (a.status === "ATTENDING" ? a.party_size : 0), 0);

  for (const g of guests) {
    const status = allocation.get(g.id)!.status;
    if (status === "WAITLISTED") await sendToGuest(deps, eventId, g.id, "waitlist", `${g.id}:waitlist`, T.waitlist);
    if (status === "ATTENDING") {
      const size = allocation.get(g.id)!.party_size;
      await sendToGuest(deps, eventId, g.id, "confirmation", `${g.id}:confirmation`, (e, gg) => T.confirmation(e, gg, size));
    }
  }
  for (const g of guests) {
    if (g.vip && allocation.get(g.id)!.status === "NO_REPLY") {
      await sendToHost(deps, event, event.host_email, "escalation", `${eventId}:escalation:${g.id}`, T.escalation(event, g, event.venue_capacity - used));
    }
  }
  const inbound = await deps.store.listMessages({ eventId, direction: "in" });
  const lateIds = new Set(inbound.filter((m) => m.late && m.kind === "reply" && m.guest_id).map((m) => m.guest_id!));
  const lateReplies = guests.filter((g) => lateIds.has(g.id)).map((g) => ({ guest_code: g.guest_code, name: g.name }));
  const body = finalReport({ guests, allocation, lateReplies });
  const r = await sendToHost(deps, event, event.host_email, "final", `${eventId}:final`, T.finalHeadcount(body));
  return r.sent || r.reason === "duplicate";
}

/** True when a closed event still has close emails that never went out and is within the retry period. */
export async function needsCloseRetry(deps: SendDeps, eventId: string, closedAt: Date): Promise<boolean> {
  if (+deps.clock.now() - +closedAt > CLOSE_EMAIL_RETRY_MS) return false;
  const out = await deps.store.listMessages({ eventId, direction: "out" });
  const sentKeys = new Set(out.filter((m) => m.status === "sent").map((m) => m.idempotency_key));
  // a failed send keeps its row with the key renamed to "<key>:failed:<id>"; it's resolved once "<key>" was sent
  const unresolved = out.some((m) => m.status === "failed" && ["final", "waitlist", "confirmation", "escalation"].includes(m.kind)
    && !sentKeys.has((m.idempotency_key ?? "").split(":failed:")[0]));
  return unresolved || !out.some((m) => m.kind === "final" && m.status === "sent");
}
