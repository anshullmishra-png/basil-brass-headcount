import { randomUUID } from "node:crypto";
import type { Clock } from "../clock";
import { canEmail } from "../rules/contact";
import type { Store } from "../store/types";
import type { Event, Guest, GuestMessageKind, HostMessageKind, Message } from "../types";
import type { EmailProvider } from "./provider";
import type { Rendered } from "./templates";

export interface SendDeps {
  store: Store; provider: EmailProvider; clock: Clock; fromEmail: string; inboundDomain: string;
  /** Reply-To for a guest's token. Unset: rsvp+TOKEN@inboundDomain. With Gmail: mailbox+rsvp-TOKEN@gmail.com (see replyAddress in deps.ts). */
  replyAddress?: (token: string) => string;
}
export type SendResult = { sent: true; message: Message } | { sent: false; reason: string };

/** Events whose code starts with DEMO- are for showing the dashboard: their emails are stored as sent but never delivered. */
export const isDemoEvent = (code: string | null | undefined) => !!code && /^DEMO-/i.test(code);

export function withPrefix(eventCode: string | null, subject: string): string {
  const tag = `[${eventCode ?? "UNKNOWN"}]`;
  return subject.startsWith(tag) ? subject : `${tag} ${subject}`;
}

/** The ONLY way a guest is emailed. Re-reads the guest and re-checks contact rules right before sending (HR-5). */
export async function sendToGuest(
  deps: SendDeps, eventId: string, guestId: string, kind: GuestMessageKind, idempotencyKey: string, render: (e: Event, g: Guest) => Rendered,
): Promise<SendResult> {
  const event = await deps.store.getEvent(eventId);
  const guest = await deps.store.getGuest(guestId);
  if (!event || !guest) return { sent: false, reason: "not_found" };
  if (guest.event_id !== event.id) return { sent: false, reason: "recipient_not_allowed" }; // HR-1
  const now = deps.clock.now();
  const d = canEmail(event, guest, kind, now);
  if (!d.ok) return { sent: false, reason: d.reason };
  const r = render(event, guest);
  const replyTo = deps.replyAddress ? deps.replyAddress(guest.reply_token) : `rsvp+${guest.reply_token}@${deps.inboundDomain}`;
  return deliver(deps, event, guest.id, guest.email, kind, idempotencyKey, r, replyTo);
}

/** The ONLY way the host is emailed. Recipient is always the event's host_email (or, for file errors, the validated host). */
export async function sendToHost(
  deps: SendDeps, event: Event | null, hostEmail: string, kind: HostMessageKind, idempotencyKey: string, r: Rendered, eventCode?: string | null,
): Promise<SendResult> {
  if (event && event.host_email.toLowerCase() !== hostEmail.toLowerCase()) return { sent: false, reason: "recipient_not_allowed" };
  return deliver(deps, event, null, hostEmail, kind, idempotencyKey, r, undefined, eventCode);
}

async function deliver(
  deps: SendDeps, event: Event | null, guestId: string | null, to: string, kind: Message["kind"], key: string, r: Rendered, replyTo?: string, eventCode?: string | null,
): Promise<SendResult> {
  const subject = withPrefix(event?.event_code ?? eventCode ?? null, r.subject);
  // Message-ID on the sender's own domain, so replies' In-Reply-To can be matched back to this message.
  const messageId = `<${randomUUID()}@${deps.fromEmail.split("@")[1] || deps.inboundDomain}>`;
  const claimed = await deps.store.claimMessage({
    event_id: event?.id ?? null, guest_id: guestId, direction: "out", kind, to_email: to, subject, body: r.body,
    provider_id: messageId, idempotency_key: key, status: "queued", sent_at: null, matched: true, late: false, in_reply_to: null,
  });
  if (!claimed) return { sent: false, reason: "duplicate" }; // HR-12
  try {
    // Demo events (code DEMO-…) are recorded like real ones but never leave the app.
    if (!isDemoEvent(event?.event_code ?? eventCode)) {
      await deps.provider.send({ to, from: deps.fromEmail, subject, body: r.body, replyTo, messageId, idempotencyKey: key });
    }
    const sent_at = deps.clock.now();
    await deps.store.updateMessage(claimed.id, { status: "sent", sent_at });
    return { sent: true, message: { ...claimed, status: "sent", sent_at } };
  } catch (err) {
    // release the key so the next tick can retry; keep the row for audit
    // sent_at on a failed row = when the attempt was made (used to report failures to the host once)
    await deps.store.updateMessage(claimed.id, { status: "failed", sent_at: deps.clock.now(), idempotency_key: `${key}:failed:${claimed.id}` });
    return { sent: false, reason: `provider_error: ${(err as Error).message}` };
  }
}
