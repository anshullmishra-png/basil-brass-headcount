/** One job: the Final headcount email for the dashboard: the one actually sent, or what it would say if the window closed now. Pure. */
import { allocate, type Allocation, type AllocationMode } from "../allocate/allocate";
import { finalReport } from "../report/finalReport";
import type { Event, FinalResult, Guest, Message } from "../types";

export interface FinalPreview { mode: "sent" | "not_sent_yet" | "preview"; subject: string; body: string; sentAt: Date | null }

export function finalPreview(e: Event, guests: Guest[], results: FinalResult[], messages: Message[], mode: AllocationMode): FinalPreview {
  const subject = `[${e.event_code}] Final headcount`;
  const sent = messages.find((m) => m.direction === "out" && m.kind === "final" && m.status === "sent");
  if (sent) return { mode: "sent", subject: sent.subject, body: sent.body, sentAt: sent.sent_at };
  const lateIds = new Set(messages.filter((m) => m.direction === "in" && m.late && m.kind === "reply" && m.guest_id).map((m) => m.guest_id!));
  const lateReplies = guests.filter((g) => lateIds.has(g.id)).map((g) => ({ guest_code: g.guest_code, name: g.name }));
  // Closed: the saved allocation (the email is still being retried). Open: allocate the replies so far, like the close will.
  const closed = !!e.closed_at && results.length === guests.length;
  const allocation = closed
    ? new Map<string, Allocation>(results.map((r) => [r.guest_id, { status: r.status, party_size: r.party_size }]))
    : allocate(guests, e.venue_capacity, mode);
  return { mode: closed ? "not_sent_yet" : "preview", subject, body: finalReport({ guests, allocation, lateReplies }), sentAt: null };
}
