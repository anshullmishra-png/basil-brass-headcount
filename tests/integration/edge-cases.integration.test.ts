/**
 * INTEGRATION TESTS (edge cases): several modules working together (store + sender + scheduler + close job + reply
 * processing) in situations the existing tick/feedback integration tests don't cover.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { processInbound } from "@/lib/guests/processReply";
import { tick } from "@/lib/scheduler/tick";
import { finalEmail, makeDeps, replyAs, sentOut, setupEvent, type TestDeps } from "../support";

let d: TestDeps;
beforeEach(() => { d = makeDeps(); });
const close = async (minutes = 90) => { d.clock.advanceMinutes(minutes); await tick(d); };

describe("two events running at the same time", () => {
  it("the same person invited to both: each reply only changes the event its token belongs to", async () => {
    const shared = [["G001", "Asha", "asha@example.com", "no"]];
    const a = await setupEvent(d, { code: "EV-01", guestRows: shared });
    const b = await setupEvent(d, { code: "EV-02", guestRows: shared });
    await tick(d);
    await replyAs(d, a.guests[0], "yes");
    await replyAs(d, b.guests[0], "no, can't");
    expect((await d.store.getGuest(a.guests[0].id))!.state).toBe("YES");
    expect((await d.store.getGuest(b.guests[0].id))!.state).toBe("NO");
  });
  it("each event gets its own final email, with its own prefix, at its own close time", async () => {
    await setupEvent(d, { code: "EV-01", window: 30 });
    d.clock.advanceMinutes(10);
    await setupEvent(d, { code: "EV-02", window: 30 });
    await tick(d);
    d.clock.advanceMinutes(20); await tick(d);
    expect(d.provider.sent.filter((e) => e.subject.endsWith("Final headcount")).map((e) => e.subject)).toEqual(["[EV-01] Final headcount"]);
    d.clock.advanceMinutes(10); await tick(d);
    expect(d.provider.sent.filter((e) => e.subject.endsWith("Final headcount")).map((e) => e.subject)).toEqual(["[EV-01] Final headcount", "[EV-02] Final headcount"]);
  });
});

describe("email outages", () => {
  it("an outage during invites: nobody is marked invited, and the next tick sends the invites once", async () => {
    const { eventId } = await setupEvent(d, { guests: 3 });
    d.provider.failAll = true;
    await tick(d);
    expect((await d.store.listGuests(eventId)).every((g) => g.state === "PENDING")).toBe(true);
    d.provider.failAll = false;
    d.clock.advanceMinutes(1); await tick(d); await tick(d);
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "invite")).toHaveLength(3);
  });
  it("an outage exactly when the window closes: the final email to the host is still delivered on a later tick", async () => {
    const { eventId } = await setupEvent(d, { guests: 2 });
    await tick(d);
    d.clock.advanceMinutes(90);
    d.provider.failAll = true;
    await tick(d);
    d.provider.failAll = false;
    d.clock.advanceMinutes(1); await tick(d);
    d.clock.advanceMinutes(1); await tick(d);
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "final")).toHaveLength(1);
  });
  it("one failed waitlist email at close is retried; after that nothing is ever sent twice", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 3, vips: [3], capacity: 1 });
    await tick(d);
    await replyAs(d, guests[0], "yes"); d.clock.advanceMinutes(1); await replyAs(d, guests[1], "yes");
    d.clock.advanceMinutes(90);
    d.provider.failNext = 1; // the first close email (G002's waitlist notice) fails
    await tick(d);
    for (let i = 0; i < 5; i++) { d.clock.advanceMinutes(1); await tick(d); }
    const kinds = (await sentOut(d, eventId)).filter((m) => ["waitlist", "escalation", "final"].includes(m.kind)).map((m) => `${m.kind}:${m.to_email}`).sort();
    expect(kinds).toEqual(["escalation:host@example.com", "final:host@example.com", `waitlist:${guests[1].email}`]);
  });
  it("retries stop 24 hours after close", async () => {
    const { eventId } = await setupEvent(d, { guests: 1 });
    await tick(d);
    d.clock.advanceMinutes(90);
    d.provider.failAll = true;
    await tick(d);
    d.clock.advanceMinutes(24 * 60 + 1);
    d.provider.failAll = false;
    await tick(d);
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "final")).toHaveLength(0);
  });
});

describe("reply routing edge cases", () => {
  it("token match is case-insensitive on 'RSVP+' and works when the token address is not the first recipient", async () => {
    const { guests } = await setupEvent(d);
    const r = await processInbound(d, { from: guests[0].email, to: ["someone@else.test", `RSVP+${guests[0].reply_token}@in.test`], subject: "Re", body: "yes", receivedAt: d.clock.now() });
    expect(r).toMatchObject({ matched: true, guestId: guests[0].id });
  });
  it("a reply to another guest's token updates the token owner, never the sender address", async () => {
    const { guests } = await setupEvent(d, { guests: 2 });
    await processInbound(d, { from: guests[1].email, to: [`rsvp+${guests[0].reply_token}@in.test`], subject: "Re", body: "yes", receivedAt: d.clock.now() });
    expect((await d.store.getGuest(guests[0].id))!.state).toBe("YES");
    expect((await d.store.getGuest(guests[1].id))!.state).toBe("PENDING");
  });
  it("an out-of-office reply does not stop reminders", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1, gap: 20 });
    await tick(d);
    await replyAs(d, guests[0], "I am out of the office", { subject: "Automatic reply: invitation" });
    d.clock.advanceMinutes(20); await tick(d);
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "reminder")).toHaveLength(1);
  });
  it("a reply after the close job has run is stored as late and does not change the sent report", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d); await close();
    const before = (await finalEmail(d, eventId))!.body;
    expect(await replyAs(d, guests[0], "yes")).toMatchObject({ action: "late" });
    await tick(d);
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "final")).toHaveLength(1);
    expect((await finalEmail(d, eventId))!.body).toBe(before);
  });
  it("a guest can change their mind: yes, then no, then yes -> latest definitive answer counts", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    await replyAs(d, guests[0], "yes"); await replyAs(d, guests[0], "no, can't"); await replyAs(d, guests[0], "yes +1");
    await close();
    expect((await finalEmail(d, eventId))!.body.split("\n")[0]).toBe("G001 | ATTENDING | 2");
  });
});

describe("final results are stored for the feedback loop", () => {
  it("final_results has one row per guest matching the email", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 3, capacity: 1 });
    await tick(d);
    await replyAs(d, guests[0], "yes"); d.clock.advanceMinutes(1); await replyAs(d, guests[1], "yes");
    await close();
    const rows = await d.store.listFinalResults(eventId);
    expect(rows.map((r) => `${r.status}:${r.party_size}`)).toEqual(["ATTENDING:1", "WAITLISTED:0", "NO_REPLY:0"]);
  });
});
