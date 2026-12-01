import { describe, expect, it } from "vitest";
import { isDemoEvent } from "@/lib/email/send";
import { tick } from "@/lib/scheduler/tick";
import { makeDeps, replyAs, sentOut, setupEvent } from "./support";

describe("demo events never send real email", () => {
  it("recognises DEMO- codes only", () => {
    expect(isDemoEvent("DEMO-01")).toBe(true);
    expect(isDemoEvent("demo-x")).toBe(true);
    expect(isDemoEvent("EV-01")).toBe(false);
    expect(isDemoEvent(null)).toBe(false);
  });

  it("a whole demo event runs (invites, replies, acks, close) with every email recorded and none delivered", async () => {
    const d = makeDeps();
    const { eventId, guests } = await setupEvent(d, { code: "DEMO-01", guests: 3, capacity: 10, vips: [1] });
    await tick(d);
    await replyAs(d, guests[0], "yes +1 vegetarian");
    await replyAs(d, guests[1], "no, sorry");
    for (let i = 0; i < 90; i++) { d.clock.advanceMinutes(1); await tick(d); }
    const kinds = (await sentOut(d, eventId)).map((m) => m.kind);
    expect(kinds).toEqual(expect.arrayContaining(["invite", "reply_ack", "reminder", "confirmation", "final"]));
    expect(d.provider.sent).toHaveLength(0);
  });

  it("normal events still send", async () => {
    const d = makeDeps();
    await setupEvent(d, { code: "EV-01", guests: 2 });
    await tick(d);
    expect(d.provider.sent).toHaveLength(2);
  });
});
