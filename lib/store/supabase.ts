import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Store } from "./types";
import type { Actual, Event, FinalResult, Guest, Message, RuleVersion, StoredReading } from "../types";

const DATE_KEYS = new Set(["t0", "closes_at", "closed_at", "created_at", "replied_at", "sent_at", "approved_at", "recorded_at"]);

/** Date -> ISO string for writes (undefined keys dropped so partial patches work). */
function toRow(o: object): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) r[k] = v instanceof Date ? v.toISOString() : v;
  return r;
}
/** timestamptz string -> Date for reads. */
function fromRow<T>(row: Record<string, unknown> | null): T {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row ?? {})) r[k] = DATE_KEYS.has(k) && typeof v === "string" ? new Date(v) : v;
  return r as T;
}
const rows = <T>(data: unknown): T[] => ((data ?? []) as Record<string, unknown>[]).map((x) => fromRow<T>(x));
function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`supabase ${what}: ${res.error.message}`);
  return res.data;
}

export class SupabaseStore implements Store {
  constructor(private db: SupabaseClient) {}
  static fromEnv() {
    return new SupabaseStore(createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }));
  }

  async createEvent(e: Omit<Event, "id" | "created_at">, gs: Omit<Guest, "id" | "event_id">[]) {
    const event = fromRow<Event>(must(await this.db.from("events").insert(toRow(e)).select().single(), "createEvent"));
    try {
      const guests = rows<Guest>(must(await this.db.from("guests").insert(gs.map((g) => ({ ...toRow(g), event_id: event.id }))).select(), "createGuests"));
      guests.sort((a, b) => a.sheet_order - b.sheet_order);
      return { event, guests };
    } catch (err) {
      await this.db.from("events").delete().eq("id", event.id);
      throw err;
    }
  }
  async getEvent(id: string) {
    const d = must(await this.db.from("events").select().eq("id", id).maybeSingle(), "getEvent");
    return d ? fromRow<Event>(d) : null;
  }
  async getEventByCode(code: string) {
    const d = must(await this.db.from("events").select().eq("event_code", code).maybeSingle(), "getEventByCode");
    return d ? fromRow<Event>(d) : null;
  }
  async listEvents() { return rows<Event>(must(await this.db.from("events").select().order("created_at"), "listEvents")); }
  async listOpenEvents() { return rows<Event>(must(await this.db.from("events").select().is("closed_at", null).order("created_at"), "listOpenEvents")); }
  async markClosed(id: string, at: Date) {
    const d = must(await this.db.from("events").update({ closed_at: at.toISOString() }).eq("id", id).is("closed_at", null).select(), "markClosed");
    return (d?.length ?? 0) > 0;
  }

  async listGuests(eventId: string) { return rows<Guest>(must(await this.db.from("guests").select().eq("event_id", eventId).order("sheet_order"), "listGuests")); }
  async getGuest(id: string) {
    const d = must(await this.db.from("guests").select().eq("id", id).maybeSingle(), "getGuest");
    return d ? fromRow<Guest>(d) : null;
  }
  async getGuestByToken(token: string) {
    const d = must(await this.db.from("guests").select().eq("reply_token", token).maybeSingle(), "getGuestByToken");
    return d ? fromRow<Guest>(d) : null;
  }
  async updateGuest(id: string, patch: Partial<Guest>) {
    return fromRow<Guest>(must(await this.db.from("guests").update(toRow(patch)).eq("id", id).select().single(), "updateGuest"));
  }

  async claimMessage(m: Omit<Message, "id">) {
    const res = await this.db.from("messages").insert(toRow(m)).select().single();
    if (res.error) {
      if (res.error.code === "23505") return null; // unique idempotency_key violation
      throw new Error(`supabase claimMessage: ${res.error.message}`);
    }
    return fromRow<Message>(res.data);
  }
  async updateMessage(id: string, patch: Partial<Message>) { must(await this.db.from("messages").update(toRow(patch)).eq("id", id), "updateMessage"); }
  async listMessages(f: { eventId?: string; guestId?: string; direction?: "in" | "out" } = {}) {
    let q = this.db.from("messages").select();
    if (f.eventId) q = q.eq("event_id", f.eventId);
    if (f.guestId) q = q.eq("guest_id", f.guestId);
    if (f.direction) q = q.eq("direction", f.direction);
    return rows<Message>(must(await q.order("sent_at", { nullsFirst: true }).order("id"), "listMessages"));
  }
  async findMessageByProviderId(pid: string) {
    const d = must(await this.db.from("messages").select().eq("provider_id", pid).limit(1).maybeSingle(), "findMessageByProviderId");
    return d ? fromRow<Message>(d) : null;
  }

  async saveReading(r: Omit<StoredReading, "id" | "created_at">) {
    return fromRow<StoredReading>(must(await this.db.from("reply_readings").insert(toRow(r)).select().single(), "saveReading"));
  }
  async listReadings(f: { eventId?: string; guestId?: string } = {}) {
    let q = this.db.from("reply_readings").select();
    if (f.guestId) q = q.eq("guest_id", f.guestId);
    if (f.eventId) {
      const ids = (await this.listGuests(f.eventId)).map((g) => g.id);
      if (!ids.length) return [];
      q = q.in("guest_id", ids);
    }
    return rows<StoredReading>(must(await q.order("created_at"), "listReadings"));
  }
  async updateReading(id: string, patch: Partial<StoredReading>) { must(await this.db.from("reply_readings").update(toRow(patch)).eq("id", id), "updateReading"); }

  async saveFinalResults(rs: Omit<FinalResult, "id" | "created_at">[]) {
    if (rs.length) must(await this.db.from("final_results").insert(rs.map(toRow)), "saveFinalResults");
  }
  async listFinalResults(eventId: string) { return rows<FinalResult>(must(await this.db.from("final_results").select().eq("event_id", eventId), "listFinalResults")); }

  async saveActuals(rs: Omit<Actual, "recorded_at">[]) {
    if (rs.length) must(await this.db.from("actuals").insert(rs.map(toRow)), "saveActuals");
  }
  async listActuals(eventId: string) { return rows<Actual>(must(await this.db.from("actuals").select().eq("event_id", eventId), "listActuals")); }
  async saveRuleVersion(r: Omit<RuleVersion, "id" | "created_at">) {
    return fromRow<RuleVersion>(must(await this.db.from("rule_versions").insert(toRow(r)).select().single(), "saveRuleVersion"));
  }
  async updateRuleVersion(id: string, patch: Partial<RuleVersion>) { must(await this.db.from("rule_versions").update(toRow(patch)).eq("id", id), "updateRuleVersion"); }
  async listRuleVersions() { return rows<RuleVersion>(must(await this.db.from("rule_versions").select().order("created_at"), "listRuleVersions")); }
  async latestApprovedRuleVersion() {
    const d = must(await this.db.from("rule_versions").select().eq("status", "approved").not("approved_at", "is", null).order("approved_at", { ascending: false }).limit(1).maybeSingle(), "latestApprovedRuleVersion");
    return d ? fromRow<RuleVersion>(d) : null;
  }
}
