/** Shared test harness: roster builder, in-memory deps, a keyword stub reader, and helpers to drive an event. No network. */
import * as XLSX from "xlsx";
import { FakeClock } from "@/lib/clock";
import { FakeProvider } from "@/lib/email/fake";
import type { SendDeps } from "@/lib/email/send";
import { processInbound } from "@/lib/guests/processReply";
import type { Reader } from "@/lib/reader/readReply";
import { ingestRoster } from "@/lib/roster/ingest";
import { MemoryStore } from "@/lib/store/memory";
import type { Guest, Message, ReplyReading } from "@/lib/types";

export type Cell = string | number | boolean;
export const GUEST_HEADER: Cell[] = ["guest_id", "name", "email", "vip"];
export const EVENT_HEADER: Cell[] = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

export interface RosterOpts {
  guests?: number; vips?: number[]; code?: string; capacity?: Cell; host?: string; gap?: Cell; window?: Cell;
  guestRows?: Cell[][]; eventRows?: Cell[][]; sheets?: Record<string, Cell[][]>;
}

export const guestRows = (n: number, vips: number[] = []): Cell[][] =>
  Array.from({ length: n }, (_, i) => [`G${String(i + 1).padStart(3, "0")}`, `Guest ${i + 1}`, `guest${i + 1}@example.com`, vips.includes(i + 1) ? "TRUE" : "FALSE"]);

/** Builds an .xlsx buffer. `sheets` replaces the default Guests/Event sheets entirely. */
export function roster(o: RosterOpts = {}): Buffer {
  const sheets = o.sheets ?? {
    Guests: [GUEST_HEADER, ...(o.guestRows ?? guestRows(o.guests ?? 5, o.vips ?? []))],
    Event: [EVENT_HEADER, ...(o.eventRows ?? [[o.code ?? "EV-01", "Test Dinner", o.capacity ?? 10, o.host ?? "host@example.com", o.gap ?? 20, o.window ?? 90]])],
  };
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export const reading = (p: Partial<ReplyReading> = {}): ReplyReading => ({
  attendance: "unclear", plus_ones: 0, dietary: [], plus_one_dietary: [], opt_out: false, confidence: 0.95, evidence: "", ...p,
});

/**
 * Keyword stub for the AI reader so tests are deterministic:
 *  "stop" -> opt-out (attending only if it also says "yes"); "no"/"can't" -> no; "maybe"/"not sure" or anything unknown -> unclear;
 *  "yes" -> yes, with "+N" plus-ones and dietary words (vegetarian, vegan, jain, gluten_free, halal) for the guest
 *  and "partner:<diet>" for the plus-one.
 */
export const stubReader: Reader = async ({ emailBody }) => {
  const b = emailBody.toLowerCase();
  const diets = ["vegetarian", "vegan", "jain", "gluten_free", "halal"];
  let r: ReplyReading;
  if (/\bstop\b/.test(b)) r = reading({ attendance: /\byes\b/.test(b) ? "yes" : "no", opt_out: true });
  else if (/\b(maybe|not sure)\b/.test(b)) r = reading({ attendance: "unclear" });
  else if (/\byes\b/.test(b)) {
    const plus = Number(/\+(\d+)/.exec(b)?.[1] ?? 0);
    const partner = /partner:(\w+)/.exec(b)?.[1];
    const own = diets.filter((d) => new RegExp(`(^|[^:])\\b${d}\\b`).test(b));
    r = reading({ attendance: "yes", plus_ones: plus, dietary: own, plus_one_dietary: partner ? [partner] : [] });
  } else if (/\b(no|can't)\b/.test(b)) r = reading({ attendance: "no" });
  else r = reading({ attendance: "unclear" });
  return { reading: r, model: "stub", promptVersion: "test", raw: null };
};

export type TestDeps = SendDeps & { reader: Reader; store: MemoryStore; provider: FakeProvider; clock: FakeClock };

export function makeDeps(reader: Reader = stubReader): TestDeps {
  return { store: new MemoryStore(), provider: new FakeProvider(), clock: new FakeClock(), fromEmail: "host@example.com", inboundDomain: "in.test", reader };
}

/** Uploads a roster and returns the created event's guests. Throws if the roster is rejected. */
export async function setupEvent(deps: TestDeps, o: RosterOpts = {}): Promise<{ eventId: string; guests: Guest[] }> {
  const res = await ingestRoster(deps, roster(o));
  if (!res.ok || !res.eventId) throw new Error(`roster rejected: ${res.errors.join("; ")}`);
  return { eventId: res.eventId, guests: await deps.store.listGuests(res.eventId) };
}

export const replyAs = (deps: TestDeps, g: Guest, body: string, extra: { subject?: string; headers?: Record<string, string> } = {}) =>
  processInbound(deps, { from: g.email, to: [`rsvp+${g.reply_token}@in.test`], subject: extra.subject ?? "Re: invitation", body, headers: extra.headers, receivedAt: deps.clock.now() });

export const sentOut = async (deps: TestDeps, eventId?: string): Promise<Message[]> =>
  (await deps.store.listMessages({ eventId, direction: "out" })).filter((m) => m.status === "sent");

export const finalEmail = async (deps: TestDeps, eventId: string) => (await sentOut(deps, eventId)).find((m) => m.kind === "final");
