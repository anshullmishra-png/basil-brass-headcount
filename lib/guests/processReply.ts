import { applyReading } from "./applyReading";
import { sendToGuest, sendToHost, type SendDeps } from "../email/send";
import * as T from "../email/templates";
import { cleanReply, isAutoReply } from "../reader/clean";
import type { Reader } from "../reader/readReply";
import type { Guest, Message } from "../types";

export interface InboundMail {
  from: string; to: string[]; subject: string; body: string;
  headers?: Record<string, string>; inReplyTo?: string; receivedAt: Date;
}
export interface ProcessResult { matched: boolean; guestId?: string; action: string }

/** Matches both reply address styles: rsvp+TOKEN@inbound-domain and mailbox+rsvp-TOKEN@gmail.com (see replyAddress). */
export const TOKEN = /(?:rsvp\+|\+rsvp-)([A-Za-z0-9_-]+)@/i;

function ackKind(g: Guest): T.AckKind | null {
  if (g.state === "YES") return "yes";
  if (g.state === "NO") return g.outcome_note === "unclear_after_clarification" ? "declined_unclear" : "no";
  return null;
}

/** Handles one inbound email: match to a guest, store, read, apply, maybe send the single clarification. Reply text is data only (HR-11). */
export async function processInbound(deps: SendDeps & { reader: Reader }, mail: InboundMail): Promise<ProcessResult> {
  const { store } = deps;
  let guest: Guest | null = null;
  for (const addr of mail.to) {
    const t = TOKEN.exec(addr)?.[1];
    if (t && (guest = await store.getGuestByToken(t))) break;
  }
  let hintEventId: string | null = null;
  if (!guest && mail.inReplyTo) {
    const orig = await store.findMessageByProviderId(mail.inReplyTo);
    if (orig) {
      hintEventId = orig.event_id;
      if (orig.guest_id) guest = await store.getGuest(orig.guest_id);
    }
  }
  const headerId = Object.entries(mail.headers ?? {}).find(([k]) => k.toLowerCase() === "message-id")?.[1];
  const base: Omit<Message, "id" | "kind" | "late" | "matched"> = {
    event_id: guest?.event_id ?? hintEventId, guest_id: guest?.id ?? null, direction: "in", to_email: mail.to[0] ?? null,
    subject: mail.subject, body: mail.body, provider_id: headerId ?? null, idempotency_key: headerId ? `in:${headerId}` : null,
    status: "received", sent_at: mail.receivedAt, in_reply_to: mail.inReplyTo ?? null,
  };
  const auto = isAutoReply(mail.subject, mail.body, mail.headers);

  if (!guest) {
    const m = await store.claimMessage({ ...base, kind: auto ? "auto_reply" : "reply", matched: false, late: false });
    if (!m) return { matched: false, action: "duplicate" };
    const ev = hintEventId ? await store.getEvent(hintEventId) : null;
    if (ev && !auto) {
      await sendToHost(deps, ev, ev.host_email, "unmatched_notice", `${ev.id}:unmatched:${m.id}`, T.unmatchedNotice(mail.from, mail.subject));
    }
    return { matched: false, action: "unmatched" };
  }

  const event = await store.getEvent(guest.event_id);
  if (!event) return { matched: false, action: "unmatched" };
  if (auto) {
    const m = await store.claimMessage({ ...base, kind: "auto_reply", matched: true, late: false });
    return { matched: true, guestId: guest.id, action: m ? "auto_reply" : "duplicate" };
  }
  const late = mail.receivedAt >= event.closes_at || !!event.closed_at;
  const msg = await store.claimMessage({ ...base, kind: "reply", matched: true, late });
  if (!msg) return { matched: true, guestId: guest.id, action: "duplicate" };
  if (late) {
    await sendToGuest(deps, event.id, guest.id, "reply_ack", `${msg.id}:ack`, (e, g) => T.replyAck(e, g, "late"));
    return { matched: true, guestId: guest.id, action: "late" };
  }

  const rv = event.rule_version_id ? (await store.listRuleVersions()).find((r) => r.id === event.rule_version_id) : undefined;
  const out = await deps.reader(
    { guestName: guest.name, emailBody: mail.body, isClarificationReply: guest.clarification_sent },
    { dietaryCategories: rv?.dietary_categories, extraInstructions: rv?.prompt, ruleVersionId: rv?.id },
  );
  await store.saveReading({
    message_id: msg.id, guest_id: guest.id, reading: out.reading, confidence: out.reading.confidence, model: out.model,
    prompt_version: out.promptVersion, rule_version_id: event.rule_version_id, host_marked_wrong: false,
  });
  const { patch, action } = applyReading(guest, out.reading, mail.receivedAt, event.closes_at);
  const updated = await store.updateGuest(guest.id, patch);

  if (action === "send_clarification") {
    const text = cleanReply(mail.body);
    const r = await sendToGuest(deps, event.id, guest.id, "clarification", `${guest.id}:clarification`, (e, g) => T.clarification(e, g, text));
    if (r.sent || r.reason === "duplicate") await store.updateGuest(guest.id, { clarification_sent: true, state: "CLARIFY_SENT" });
  } else {
    // Every other reply gets an acknowledgement of where the guest now stands (send.ts skips it for opted-out guests).
    const ack = ackKind(updated);
    if (ack) await sendToGuest(deps, event.id, guest.id, "reply_ack", `${msg.id}:ack`, (e, g) => T.replyAck(e, g, ack));
  }
  return { matched: true, guestId: guest.id, action };
}
