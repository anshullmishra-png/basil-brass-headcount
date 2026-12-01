import { randomUUID } from "node:crypto";
import type { Store } from "./types";
import type { Actual, Event, FinalResult, Guest, Message, RuleVersion, StoredReading } from "../types";

const clone = <T>(x: T): T => structuredClone(x);

export class MemoryStore implements Store {
  events = new Map<string, Event>();
  guests = new Map<string, Guest>();
  messages: Message[] = [];
  readings: StoredReading[] = [];
  results: FinalResult[] = [];
  actuals: Actual[] = [];
  rules: RuleVersion[] = [];

  async createEvent(e: Omit<Event, "id" | "created_at">, gs: Omit<Guest, "id" | "event_id">[]) {
    if ([...this.events.values()].some((x) => x.event_code === e.event_code)) throw new Error(`duplicate event_code ${e.event_code}`);
    const event: Event = { ...clone(e), id: randomUUID(), created_at: new Date() };
    this.events.set(event.id, event);
    const guests = gs.map((g) => ({ ...clone(g), id: randomUUID(), event_id: event.id }));
    guests.forEach((g) => this.guests.set(g.id, g));
    return { event: clone(event), guests: clone(guests) };
  }
  async getEvent(id: string) { const e = this.events.get(id); return e ? clone(e) : null; }
  async getEventByCode(code: string) { const e = [...this.events.values()].find((x) => x.event_code === code); return e ? clone(e) : null; }
  async listEvents() { return clone([...this.events.values()]); }
  async listOpenEvents() { return clone([...this.events.values()].filter((e) => !e.closed_at)); }
  async markClosed(id: string, at: Date) {
    const e = this.events.get(id);
    if (!e || e.closed_at) return false;
    e.closed_at = new Date(at);
    return true;
  }

  async listGuests(eventId: string) {
    return clone([...this.guests.values()].filter((g) => g.event_id === eventId).sort((a, b) => a.sheet_order - b.sheet_order));
  }
  async getGuest(id: string) { const g = this.guests.get(id); return g ? clone(g) : null; }
  async getGuestByToken(t: string) { const g = [...this.guests.values()].find((x) => x.reply_token === t); return g ? clone(g) : null; }
  async updateGuest(id: string, patch: Partial<Guest>) {
    const g = this.guests.get(id);
    if (!g) throw new Error(`no guest ${id}`);
    Object.assign(g, clone(patch));
    return clone(g);
  }

  async claimMessage(m: Omit<Message, "id">) {
    if (m.idempotency_key && this.messages.some((x) => x.idempotency_key === m.idempotency_key)) return null;
    const row: Message = { ...clone(m), id: randomUUID() };
    this.messages.push(row);
    return clone(row);
  }
  async updateMessage(id: string, patch: Partial<Message>) {
    const m = this.messages.find((x) => x.id === id);
    if (m) Object.assign(m, clone(patch));
  }
  async listMessages(f: { eventId?: string; guestId?: string; direction?: "in" | "out" } = {}) {
    return clone(this.messages.filter((m) =>
      (!f.eventId || m.event_id === f.eventId) && (!f.guestId || m.guest_id === f.guestId) && (!f.direction || m.direction === f.direction)));
  }
  async findMessageByProviderId(pid: string) { const m = this.messages.find((x) => x.provider_id === pid); return m ? clone(m) : null; }

  async saveReading(r: Omit<StoredReading, "id" | "created_at">) {
    const row: StoredReading = { ...clone(r), id: randomUUID(), created_at: new Date() };
    this.readings.push(row);
    return clone(row);
  }
  async listReadings(f: { eventId?: string; guestId?: string } = {}) {
    return clone(this.readings.filter((r) =>
      (!f.guestId || r.guest_id === f.guestId) && (!f.eventId || this.guests.get(r.guest_id)?.event_id === f.eventId)));
  }
  async updateReading(id: string, patch: Partial<StoredReading>) { const r = this.readings.find((x) => x.id === id); if (r) Object.assign(r, clone(patch)); }

  async saveFinalResults(rows: Omit<FinalResult, "id" | "created_at">[]) {
    rows.forEach((r) => this.results.push({ ...clone(r), id: randomUUID(), created_at: new Date() }));
  }
  async listFinalResults(eventId: string) { return clone(this.results.filter((r) => r.event_id === eventId)); }

  async saveActuals(rows: Omit<Actual, "recorded_at">[]) { rows.forEach((r) => this.actuals.push({ ...clone(r), recorded_at: new Date() })); }
  async listActuals(eventId: string) { return clone(this.actuals.filter((a) => a.event_id === eventId)); }
  async saveRuleVersion(r: Omit<RuleVersion, "id" | "created_at">) {
    const row: RuleVersion = { ...clone(r), id: randomUUID(), created_at: new Date() };
    this.rules.push(row);
    return clone(row);
  }
  async updateRuleVersion(id: string, patch: Partial<RuleVersion>) { const r = this.rules.find((x) => x.id === id); if (r) Object.assign(r, clone(patch)); }
  async listRuleVersions() { return clone(this.rules); }
  async latestApprovedRuleVersion() {
    const a = this.rules.filter((r) => r.status === "approved" && r.approved_at).sort((x, y) => +y.approved_at! - +x.approved_at!);
    return a[0] ? clone(a[0]) : null;
  }
}
