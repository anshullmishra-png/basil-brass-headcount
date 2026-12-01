import { afterAll, describe, expect, it } from "vitest";
import { Pool } from "@neondatabase/serverless";
import { FakeClock } from "@/lib/clock";
import { FakeProvider } from "@/lib/email/fake";
import { tick } from "@/lib/scheduler/tick";
import { PgStore } from "@/lib/store/postgres";
import type { Store } from "@/lib/store/types";
import type { Guest } from "@/lib/types";

// Runs only when DATABASE_URL is set (vitest.config.ts excludes it otherwise).
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const store = new PgStore(pool);
const stamp = Date.now();
const codes = [`EV-T${stamp}`, `EV-T${stamp}b`];
const ruleIds: string[] = [];

const mk = (i: number, tag: string): Omit<Guest, "id" | "event_id"> => ({
  guest_code: `G00${i}`, name: `Guest ${i}`, email: `g${i}-${tag}@x.test`, vip: i === 3, sheet_order: i, reply_token: `tok-${tag}-${i}-${stamp}`,
  state: "PENDING", plus_ones: 0, dietary: [], plus_one_dietary: [], reminders_sent: 0, clarification_sent: false, do_not_contact: false,
  opted_out: false, replied_at: null, outcome_note: null,
});
const evInput = (code: string, t0: Date) => ({
  event_code: code, name: "PG test", venue_capacity: 10, host_email: "host@x.test", reminder_gap_minutes: 30, rsvp_window_minutes: 120,
  t0, closes_at: new Date(+t0 + 120 * 60_000), closed_at: null, rule_version_id: null,
});

afterAll(async () => {
  // events cascade to guests, messages, readings, final_results, actuals
  await pool.query("delete from events where event_code = any($1)", [codes]);
  if (ruleIds.length) await pool.query("delete from rule_versions where id = any($1)", [ruleIds]);
  await pool.end();
});

describe("PgStore contract", { timeout: 60_000 }, () => {
  it("covers the Store contract", async () => {
    const t0 = new Date("2026-01-01T10:00:00Z");
    // guests given out of order -> listGuests orders by sheet_order
    const { event, guests } = await store.createEvent(evInput(codes[0], t0), [mk(3, "a"), mk(1, "a"), mk(2, "a")]);
    expect(event.t0).toEqual(t0);
    expect(guests.map((g) => g.sheet_order)).toEqual([1, 2, 3]);
    expect((await store.listGuests(event.id)).map((g) => g.sheet_order)).toEqual([1, 2, 3]);
    expect((await store.getEventByCode(codes[0]))?.id).toBe(event.id);
    expect((await store.listOpenEvents()).some((e) => e.id === event.id)).toBe(true);

    // duplicate event_code rejected, and rolled back atomically (no orphan guests)
    await expect(store.createEvent(evInput(codes[0], t0), [mk(1, "dup")])).rejects.toThrow(/duplicate event_code/);
    const dupGuests = await pool.query("select 1 from guests where email like '%-dup@x.test'");
    expect(dupGuests.rows.length).toBe(0);

    // guests
    const g = guests[0];
    const up = await store.updateGuest(g.id, { state: "YES", dietary: ["vegan", "nut-free"], plus_ones: 2, replied_at: t0 });
    expect(up).toMatchObject({ state: "YES", dietary: ["vegan", "nut-free"], plus_ones: 2 });
    expect(up.replied_at).toEqual(t0);
    expect((await store.getGuestByToken(g.reply_token))?.id).toBe(g.id);

    // messages: idempotent claim
    const msg = { event_id: event.id, guest_id: g.id, direction: "out" as const, kind: "invite" as const, to_email: g.email, subject: "s", body: "b",
      provider_id: null, idempotency_key: `t:${stamp}:k`, status: "queued" as const, sent_at: null, matched: true, late: false, in_reply_to: null };
    const first = await store.claimMessage(msg);
    expect(first?.id).toBeTruthy();
    expect(await store.claimMessage(msg)).toBeNull();
    await store.updateMessage(first!.id, { status: "sent", provider_id: `pid-${stamp}`, sent_at: t0 });
    expect((await store.findMessageByProviderId(`pid-${stamp}`))?.status).toBe("sent");
    expect((await store.listMessages({ eventId: event.id, direction: "out" })).length).toBe(1);

    // readings
    const reading = { attendance: "yes" as const, plus_ones: 1, dietary: ["vegan"], plus_one_dietary: [], opt_out: false, confidence: 0.9, evidence: "x" };
    const rd = await store.saveReading({ message_id: first!.id, guest_id: g.id, reading, confidence: 0.9, model: "m", prompt_version: "p", rule_version_id: null, host_marked_wrong: false });
    expect(rd.confidence).toBe(0.9);
    expect(rd.reading).toEqual(reading);
    expect((await store.listReadings({ eventId: event.id })).map((r) => r.id)).toEqual([rd.id]);
    await store.updateReading(rd.id, { host_marked_wrong: true });
    expect((await store.listReadings({ guestId: g.id }))[0].host_marked_wrong).toBe(true);

    // final results + actuals
    await store.saveFinalResults([{ event_id: event.id, guest_id: g.id, status: "ATTENDING", party_size: 3, reason: null }]);
    expect(await store.listFinalResults(event.id)).toHaveLength(1);
    await store.saveActuals([{ event_id: event.id, guest_id: g.id, arrived_count: 2 }]);
    expect((await store.listActuals(event.id))[0].arrived_count).toBe(2);

    // markClosed compare-and-set
    expect(await store.markClosed(event.id, t0)).toBe(true);
    expect(await store.markClosed(event.id, t0)).toBe(false);
    expect((await store.getEvent(event.id))?.closed_at).toEqual(t0);

    // rule versions
    const base = { prompt: "p", dietary_categories: ["vegan"], rationale: null };
    const r1 = await store.saveRuleVersion({ ...base, status: "suggested", approved_at: null });
    const r2 = await store.saveRuleVersion({ ...base, status: "suggested", approved_at: null });
    ruleIds.push(r1.id, r2.id);
    const before = await store.latestApprovedRuleVersion(); // may be a pre-existing row
    await store.updateRuleVersion(r1.id, { status: "approved", approved_at: new Date("2099-01-01T00:00:00Z") });
    await store.updateRuleVersion(r2.id, { status: "approved", approved_at: new Date("2099-06-01T00:00:00Z") });
    expect((await store.latestApprovedRuleVersion())?.id).toBe(r2.id);
    expect((await store.listRuleVersions()).some((r) => r.id === r1.id)).toBe(true);
    void before;
  });

  it("tick invites 3 guests once, then 0", async () => {
    const clock = new FakeClock();
    const { event } = await store.createEvent(evInput(codes[1], clock.now()), [mk(1, "b"), mk(2, "b"), mk(3, "b")]);
    // scope the scheduler to this test's event so real open events are never touched
    const scoped: Store = Object.create(store, { listOpenEvents: { value: async () => (await store.listOpenEvents()).filter((e) => e.id === event.id) } });
    const provider = new FakeProvider();
    const deps = { store: scoped, provider, clock, fromEmail: "from@bb.test", inboundDomain: "in.test", reader: (async () => { throw new Error("unused"); }) as never };
    expect(await tick(deps)).toMatchObject({ invites: 3 });
    expect(await tick(deps)).toMatchObject({ invites: 0 });
    expect((await store.listMessages({ eventId: event.id, direction: "out" })).filter((m) => m.kind === "invite")).toHaveLength(3);
  });
});
