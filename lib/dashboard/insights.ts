/** One job: the numbers behind the event charts (capacity, funnel, reply timeline, dietary). Pure. */
import { allocate, type Allocation, type AllocationMode } from "../allocate/allocate";
import type { Event, FinalResult, Guest, Message } from "../types";

export interface Capacity {
  capacity: number;
  seated: number;      // seats allocated (guests + plus-ones) - at close, or as if the window closed now
  overflow: number;    // people who said yes but don't fit (waitlisted parties, incl. plus-ones)
  waiting: number;     // guests who haven't given a final answer (each could still add at least one seat)
  free: number;        // seats nobody has claimed
}
export interface Funnel { invited: number; replied: number; coming: number; seated: number; notComing: number; unclear: number; noReply: number }
export interface TimelinePoint { at: Date; count: number }
export interface Timeline { start: Date; end: Date; now: Date; total: number; points: TimelinePoint[]; reminders: Date[] }
export interface DietRow { need: string; count: number }
export interface Insights { closed: boolean; capacity: Capacity; funnel: Funnel; timeline: Timeline; dietary: DietRow[] }

const WAITING = new Set(["PENDING", "INVITED", "AWAITING", "UNCLEAR", "CLARIFY_SENT"]);

export function eventInsights(e: Event, guests: Guest[], results: FinalResult[], messages: Message[], mode: AllocationMode, now: Date): Insights {
  const closed = !!e.closed_at && results.length === guests.length && guests.length > 0;
  const allocation: Map<string, Allocation> = closed
    ? new Map(results.map((r) => [r.guest_id, { status: r.status, party_size: r.party_size }]))
    : allocate(guests, e.venue_capacity, mode);

  // Capacity
  let seated = 0, overflow = 0;
  for (const g of guests) {
    const a = allocation.get(g.id);
    if (a?.status === "ATTENDING") seated += a.party_size;
    if (a?.status === "WAITLISTED") overflow += 1 + Math.max(0, g.plus_ones);
  }
  const waiting = closed ? 0 : guests.filter((g) => WAITING.has(g.state) && !g.do_not_contact).length;
  const free = Math.max(0, e.venue_capacity - seated - waiting);

  // Funnel (guests, not seats)
  const invited = guests.filter((g) => g.state !== "PENDING").length;
  const coming = guests.filter((g) => g.state === "YES").length;
  const notComing = guests.filter((g) => g.state === "NO" || g.state === "OPT_OUT").length;
  const unclear = guests.filter((g) => g.state === "UNCLEAR" || g.state === "CLARIFY_SENT").length;
  const replied = coming + notComing + unclear;
  const seatedGuests = guests.filter((g) => allocation.get(g.id)?.status === "ATTENDING").length;
  const funnel: Funnel = { invited, replied, coming, seated: seatedGuests, notComing, unclear, noReply: Math.max(0, invited - replied) };

  // Timeline: cumulative guests who had replied, by the time of their first on-time reply
  const ids = new Set(guests.map((g) => g.id));
  const first = new Map<string, Date>();
  for (const m of messages) {
    if (m.direction !== "in" || m.kind !== "reply" || m.late || !m.guest_id || !ids.has(m.guest_id) || !m.sent_at) continue;
    const prev = first.get(m.guest_id);
    if (!prev || m.sent_at < prev) first.set(m.guest_id, m.sent_at);
  }
  const times = [...first.values()].sort((a, b) => +a - +b);
  const gap = e.reminder_gap_minutes * 60_000;
  const reminders = [1, 2].map((n) => new Date(+e.t0 + n * gap)).filter((d) => d < e.closes_at);
  const timeline: Timeline = {
    start: e.t0, end: e.closes_at, now: closed ? e.closes_at : new Date(Math.min(+now, +e.closes_at)), total: invited || guests.length,
    points: times.map((at, i) => ({ at, count: i + 1 })), reminders,
  };

  // Dietary needs of the people who are seated (guests + their plus-ones)
  const diet = new Map<string, number>();
  for (const g of guests) {
    if (allocation.get(g.id)?.status !== "ATTENDING") continue;
    for (const d of [...g.dietary, ...g.plus_one_dietary]) diet.set(d, (diet.get(d) ?? 0) + 1);
  }
  const dietary = [...diet.entries()].map(([need, count]) => ({ need, count })).sort((a, b) => b.count - a.count || a.need.localeCompare(b.need));

  return { closed, capacity: { capacity: e.venue_capacity, seated, overflow, waiting, free }, funnel, timeline, dietary };
}

/** "gluten_free" -> "Gluten free", "other:no garlic" -> "Other: no garlic". */
export function dietLabel(need: string): string {
  if (need.startsWith("other:")) return `Other: ${need.slice(6).trim()}`;
  const s = need.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
