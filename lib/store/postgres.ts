import { Pool, type PoolClient } from "@neondatabase/serverless";
import type { Store } from "./types";
import type { Actual, Event, FinalResult, Guest, Message, RuleVersion, StoredReading } from "../types";

type Row = Record<string, unknown>;
type Q = Pick<Pool, "query">;

const ident = (k: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(k)) throw new Error(`bad column ${k}`);
  return `"${k}"`;
};
const defined = (o: object) => Object.entries(o).filter(([, v]) => v !== undefined);
/** jsonb needs explicit stringification; arrays/dates pass through as text[]/timestamptz. */
const val = (k: string, v: unknown) => (k === "reading" ? JSON.stringify(v) : v);

function fix<T>(r: Row): T {
  if (typeof r.confidence === "string") r.confidence = Number(r.confidence);
  return r as T;
}
const fixAll = <T>(rs: Row[]) => rs.map((r) => fix<T>(r));

async function insert<T>(db: Q, table: string, o: object, opts: { conflict?: string } = {}): Promise<T | null> {
  const e = defined(o);
  const sql = `insert into ${table} (${e.map(([k]) => ident(k)).join(",")}) values (${e.map((_, i) => `$${i + 1}`).join(",")})` +
    `${opts.conflict ? ` on conflict (${opts.conflict}) do nothing` : ""} returning *`;
  const res = await db.query(sql, e.map(([k, v]) => val(k, v)));
  return res.rows[0] ? fix<T>(res.rows[0]) : null;
}
async function update(db: Q, table: string, id: string, patch: object): Promise<Row | null> {
  const e = defined(patch);
  if (!e.length) return (await db.query(`select * from ${table} where id=$1`, [id])).rows[0] ?? null;
  const res = await db.query(
    `update ${table} set ${e.map(([k], i) => `${ident(k)}=$${i + 2}`).join(",")} where id=$1 returning *`,
    [id, ...e.map(([k, v]) => val(k, v))],
  );
  return res.rows[0] ?? null;
}

export class PgStore implements Store {
  constructor(private pool: Pool) {}
  static fromEnv() { return new PgStore(new Pool({ connectionString: process.env.DATABASE_URL })); }
  async end() { await this.pool.end(); }

  private one = async <T>(sql: string, p: unknown[]) => { const r = (await this.pool.query(sql, p)).rows[0]; return r ? fix<T>(r) : null; };
  private many = async <T>(sql: string, p: unknown[] = []) => fixAll<T>((await this.pool.query(sql, p)).rows);

  async createEvent(e: Omit<Event, "id" | "created_at">, gs: Omit<Guest, "id" | "event_id">[]) {
    const c: PoolClient = await this.pool.connect();
    try {
      await c.query("BEGIN");
      const event = (await insert<Event>(c, "events", e))!;
      const guests: Guest[] = [];
      for (const g of gs) guests.push((await insert<Guest>(c, "guests", { ...g, event_id: event.id }))!);
      await c.query("COMMIT");
      guests.sort((a, b) => a.sheet_order - b.sheet_order);
      return { event, guests };
    } catch (err) {
      await c.query("ROLLBACK").catch(() => {});
      const x = err as { code?: string; constraint?: string };
      if (x.code === "23505" && x.constraint?.includes("event_code")) throw new Error(`duplicate event_code ${e.event_code}`);
      throw err;
    } finally {
      c.release();
    }
  }
  getEvent(id: string) { return this.one<Event>("select * from events where id=$1", [id]); }
  getEventByCode(code: string) { return this.one<Event>("select * from events where event_code=$1", [code]); }
  listEvents() { return this.many<Event>("select * from events order by created_at"); }
  listOpenEvents() { return this.many<Event>("select * from events where closed_at is null order by created_at"); }
  async markClosed(id: string, at: Date) {
    const r = await this.pool.query("update events set closed_at=$2 where id=$1 and closed_at is null returning id", [id, at]);
    return r.rows.length > 0;
  }

  listGuests(eventId: string) { return this.many<Guest>("select * from guests where event_id=$1 order by sheet_order", [eventId]); }
  getGuest(id: string) { return this.one<Guest>("select * from guests where id=$1", [id]); }
  getGuestByToken(t: string) { return this.one<Guest>("select * from guests where reply_token=$1", [t]); }
  async updateGuest(id: string, patch: Partial<Guest>) {
    const r = await update(this.pool, "guests", id, patch);
    if (!r) throw new Error(`no guest ${id}`);
    return r as unknown as Guest;
  }

  claimMessage(m: Omit<Message, "id">) { return insert<Message>(this.pool, "messages", m, { conflict: "idempotency_key" }); }
  async updateMessage(id: string, patch: Partial<Message>) { await update(this.pool, "messages", id, patch); }
  listMessages(f: { eventId?: string; guestId?: string; direction?: "in" | "out" } = {}) {
    const w: string[] = [], p: unknown[] = [];
    if (f.eventId) { p.push(f.eventId); w.push(`event_id=$${p.length}`); }
    if (f.guestId) { p.push(f.guestId); w.push(`guest_id=$${p.length}`); }
    if (f.direction) { p.push(f.direction); w.push(`direction=$${p.length}`); }
    return this.many<Message>(`select * from messages ${w.length ? `where ${w.join(" and ")}` : ""} order by sent_at nulls first, id`, p);
  }
  findMessageByProviderId(pid: string) { return this.one<Message>("select * from messages where provider_id=$1 limit 1", [pid]); }

  async saveReading(r: Omit<StoredReading, "id" | "created_at">) { return (await insert<StoredReading>(this.pool, "reply_readings", r))!; }
  listReadings(f: { eventId?: string; guestId?: string } = {}) {
    const w: string[] = [], p: unknown[] = [];
    if (f.guestId) { p.push(f.guestId); w.push(`guest_id=$${p.length}`); }
    if (f.eventId) { p.push(f.eventId); w.push(`guest_id in (select id from guests where event_id=$${p.length})`); }
    return this.many<StoredReading>(`select * from reply_readings ${w.length ? `where ${w.join(" and ")}` : ""} order by created_at`, p);
  }
  async updateReading(id: string, patch: Partial<StoredReading>) { await update(this.pool, "reply_readings", id, patch); }

  async saveFinalResults(rs: Omit<FinalResult, "id" | "created_at">[]) { for (const r of rs) await insert(this.pool, "final_results", r); }
  listFinalResults(eventId: string) { return this.many<FinalResult>("select * from final_results where event_id=$1", [eventId]); }

  async saveActuals(rs: Omit<Actual, "recorded_at">[]) { for (const r of rs) await insert(this.pool, "actuals", r); }
  listActuals(eventId: string) { return this.many<Actual>("select * from actuals where event_id=$1", [eventId]); }

  async saveRuleVersion(r: Omit<RuleVersion, "id" | "created_at">) { return (await insert<RuleVersion>(this.pool, "rule_versions", r))!; }
  async updateRuleVersion(id: string, patch: Partial<RuleVersion>) { await update(this.pool, "rule_versions", id, patch); }
  listRuleVersions() { return this.many<RuleVersion>("select * from rule_versions order by created_at"); }
  latestApprovedRuleVersion() {
    return this.one<RuleVersion>("select * from rule_versions where status='approved' and approved_at is not null order by approved_at desc limit 1", []);
  }
}
