/**
 * INTEGRATION: a failed email is retried every minute; if it still fails after a retry, the host is told
 * (at most one alert per event per hour); a failed clarification is retried by the scheduler.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { tick } from "@/lib/scheduler/tick";
import type { OutboundEmail } from "@/lib/email/provider";
import { makeDeps, replyAs, sentOut, setupEvent, type TestDeps } from "../support";

let d: TestDeps;
/** Make sends to these addresses fail until cleared. */
let blocked: Set<string>;
beforeEach(() => {
  d = makeDeps();
  blocked = new Set();
  const send = d.provider.send.bind(d.provider);
  d.provider.send = (async (e: OutboundEmail) => { if (blocked.has(e.to)) throw new Error("mailbox unavailable"); return send(e); }) as typeof d.provider.send;
});
const alerts = async (eventId: string) => (await sentOut(d, eventId)).filter((m) => m.kind === "send_failure");
const minute = async (n = 1) => { for (let i = 0; i < n; i++) { d.clock.advanceMinutes(1); await tick(d); } };

describe("failed emails: retry, then tell the host", () => {
  it("a one-off failure that succeeds on the retry does NOT alert the host", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 2 });
    blocked.add(guests[0].email);
    await tick(d);
    blocked.clear();
    await minute();
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "invite")).toHaveLength(2);
    expect(await alerts(eventId)).toEqual([]);
  });

  it("still failing after a retry: host gets one alert naming the email and recipient; sending keeps retrying", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 3 });
    blocked.add(guests[1].email);
    await tick(d);       // attempt 1 fails
    await minute();      // attempt 2 fails -> alert
    const [a] = await alerts(eventId);
    expect(a.to_email).toBe("host@example.com");
    expect(a.subject).toBe("[EV-01] Email delivery problem");
    expect(a.body).toContain(`- Invitation to ${guests[1].email}: failed 2 times, still not delivered`);
    expect(a.body).toContain("We keep retrying automatically every minute until the RSVP window closes.");
    blocked.clear();
    await minute();
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "invite").map((m) => m.to_email)).toContain(guests[1].email);
  });

  it("the whole provider down (host mailbox too): after recovery the host is still told, with each email marked delivered", async () => {
    const { eventId } = await setupEvent(d, { guests: 2 });
    d.provider.failAll = true;
    await tick(d); await minute();
    d.provider.failAll = false;
    await minute();
    const a = await alerts(eventId);
    expect(a).toHaveLength(1);
    expect(a[0].body).toContain("failed 2 times, delivered on a later retry");
    expect(a[0].body).toContain("Everything has now been delivered; no action is needed.");
    await minute(90);
    expect(await alerts(eventId)).toHaveLength(1);
  });

  it("an outage lasting an hour sends at most one alert per hour, not one per minute", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 2, window: 120, gap: 100 });
    blocked.add(guests[0].email);
    await tick(d);
    await minute(59);
    const firstHour = (await alerts(eventId)).length;
    await minute(60);
    expect(firstHour).toBe(1);
    expect((await alerts(eventId)).length).toBe(2);
  });

  it("once the email goes through, alerts stop", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1, window: 120, gap: 100 });
    blocked.add(guests[0].email);
    await tick(d); await minute();
    blocked.clear();
    await minute(90);
    expect((await alerts(eventId)).length).toBe(1);
  });

  it("if the host's own mailbox is down too, the alert is retried and delivered when it recovers", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1, window: 120, gap: 100 });
    blocked.add(guests[0].email); blocked.add("host@example.com");
    await tick(d); await minute(3);
    expect(await alerts(eventId)).toEqual([]);
    blocked.delete("host@example.com");
    await minute();
    expect((await alerts(eventId)).length).toBe(1);
  });

  it("a final headcount email that fails because the host mailbox is down is delivered exactly once when it recovers", async () => {
    const { eventId } = await setupEvent(d, { guests: 1, window: 30 });
    await tick(d);
    blocked.add("host@example.com");
    await minute(35);
    blocked.delete("host@example.com");
    await minute();
    const kinds = (await sentOut(d, eventId)).filter((m) => m.to_email === "host@example.com").map((m) => m.kind);
    expect(kinds).toContain("final");
    expect(kinds.filter((k) => k === "final")).toHaveLength(1);
  });
});

describe("failed clarification is retried", () => {
  it("the clarification fails when the unclear reply arrives, and the next tick sends it once, quoting the reply", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    blocked.add(guests[0].email);
    await replyAs(d, guests[0], "maybe, will check my diary");
    blocked.clear();
    await minute(); await minute();
    const clar = (await sentOut(d, eventId)).filter((m) => m.kind === "clarification");
    expect(clar).toHaveLength(1);
    expect(clar[0].body).toContain("> maybe, will check my diary");
    expect((await d.store.getGuest(guests[0].id))!.state).toBe("CLARIFY_SENT");
  });
  it("no clarification retry after the guest opted out or the window closed", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 2, window: 30 });
    await tick(d);
    blocked.add(guests[0].email); blocked.add(guests[1].email);
    await replyAs(d, guests[0], "maybe");
    await replyAs(d, guests[1], "maybe");
    blocked.clear();
    await replyAs(d, guests[0], "stop emailing me");
    d.clock.advanceMinutes(30); await tick(d); await minute();
    const clar = (await sentOut(d, eventId)).filter((m) => m.kind === "clarification");
    expect(clar).toEqual([]);
  });
});
