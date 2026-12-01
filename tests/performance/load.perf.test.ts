/**
 * PERFORMANCE TESTS: does the system stay fast enough under heavy but realistic load?
 * Budgets are deliberately generous (several times the measured time on a laptop) so they catch real regressions
 * (e.g. an accidental O(n²)) without flaking. Run with `npm run test:perf`. Uses the in-memory store, so these measure
 * our code, not the network or database.
 *
 * Why these budgets: the tick runs every minute on a serverless function, so one tick must finish well inside a minute;
 * an upload is a single HTTP request, so parse + validate must finish in a few seconds.
 */
import { describe, expect, it } from "vitest";
import { allocate } from "@/lib/allocate/allocate";
import { finalReport } from "@/lib/report/finalReport";
import { parseWorkbook } from "@/lib/roster/parse";
import { validateRoster } from "@/lib/roster/validate";
import { tick } from "@/lib/scheduler/tick";
import { makeGuest } from "../helpers";
import { makeDeps, replyAs, roster, sentOut, setupEvent } from "../support";

async function timed<T>(fn: () => Promise<T> | T): Promise<{ ms: number; result: T }> {
  const t = performance.now();
  const result = await fn();
  return { ms: performance.now() - t, result };
}

describe("allocation and report at scale", () => {
  const N = 20_000;
  const guests = Array.from({ length: N }, (_, i) => makeGuest({
    sheet_order: i, vip: i % 50 === 0, state: i % 3 === 0 ? "NO" : "YES", plus_ones: i % 4,
    replied_at: new Date(Date.UTC(2026, 0, 1, 10, 0, i % 3600)), dietary: i % 5 === 0 ? ["vegetarian"] : [],
  }));
  it(`allocates ${N.toLocaleString()} guests in under 500 ms and never exceeds capacity`, async () => {
    const { ms, result } = await timed(() => allocate(guests, 15_000));
    const total = [...result.values()].reduce((s, a) => s + (a.status === "ATTENDING" ? a.party_size : 0), 0);
    expect(total).toBeLessThanOrEqual(15_000);
    expect(ms).toBeLessThan(500);
  });
  it(`builds the final report for ${N.toLocaleString()} guests in under 500 ms`, async () => {
    const allocation = allocate(guests, 15_000);
    const { ms, result } = await timed(() => finalReport({ guests, allocation, lateReplies: [] }));
    expect(result.split("\n").filter((l) => l.startsWith("G")).length).toBe(N);
    expect(ms).toBeLessThan(500);
  });
});

describe("upload: parse + validate a large guest sheet", () => {
  it("2,000 guests (well under the 2 MB upload limit) in under 3 s", async () => {
    const buf = roster({ guests: 2_000, vips: [1, 2, 3] });
    expect(buf.length).toBeLessThan(2 * 1024 * 1024);
    const { ms, result } = await timed(() => validateRoster(parseWorkbook(buf)));
    expect(result.ok).toBe(true);
    expect(ms).toBeLessThan(3_000);
  });
  it("edge: a 2,000-row sheet full of errors still reports every error quickly", async () => {
    const rows = Array.from({ length: 2_000 }, (_, i) => ["G001", `N${i}`, `bad-email-${i}`, "maybe"]);
    const { ms, result } = await timed(() => validateRoster(parseWorkbook(roster({ guestRows: rows }))));
    expect(!result.ok && result.errors.length).toBeGreaterThan(4_000);
    expect(ms).toBeLessThan(3_000);
  });
});

describe("scheduler and replies under load", () => {
  it("first tick for a 1,000-guest event sends 1,000 invites in under 5 s; an idle tick right after takes under 1 s", async () => {
    const d = makeDeps();
    const { eventId } = await setupEvent(d, { guests: 1_000, capacity: 800 });
    const first = await timed(() => tick(d));
    expect(first.result.invites).toBe(1_000);
    expect(first.ms).toBeLessThan(5_000);
    const idle = await timed(() => tick(d));
    expect(idle.result).toEqual({ invites: 0, reminders: 0, closed: 0 });
    expect(idle.ms).toBeLessThan(1_000);
    expect((await sentOut(d, eventId)).length).toBe(1_000);
  });
  it("500 replies processed in under 5 s, then the close tick (allocate + waitlist + report) in under 5 s", async () => {
    const d = makeDeps();
    const { eventId, guests } = await setupEvent(d, { guests: 500, capacity: 300, window: 60 });
    await tick(d);
    const replies = await timed(async () => { for (const g of guests) await replyAs(d, g, "yes +1"); });
    expect(replies.ms).toBeLessThan(5_000);
    d.clock.advanceMinutes(60);
    const close = await timed(() => tick(d));
    expect(close.result.closed).toBe(1);
    expect(close.ms).toBeLessThan(5_000);
    const out = await sentOut(d, eventId);
    expect(out.filter((m) => m.kind === "waitlist").length).toBe(350); // 150 couples fit in 300 seats
    expect(out.filter((m) => m.kind === "final")).toHaveLength(1);
  });
  it("10 events open at once (100 guests each): one tick handles them all in under 5 s", async () => {
    const d = makeDeps();
    for (let i = 1; i <= 10; i++) await setupEvent(d, { code: `EV-${String(i).padStart(2, "0")}`, guests: 100 });
    const { ms, result } = await timed(() => tick(d));
    expect(result.invites).toBe(1_000);
    expect(ms).toBeLessThan(5_000);
  });
});
