import { beforeEach, describe, expect, it } from "vitest";
import { FakeClock } from "../lib/clock";
import { sendToGuest, sendToHost, withPrefix, type SendDeps } from "../lib/email/send";
import type { EmailProvider, OutboundEmail } from "../lib/email/provider";
import { MemoryStore } from "../lib/store/memory";
import type { Event, Guest } from "../lib/types";
import { makeEvent, makeGuest } from "./helpers";

let store: MemoryStore, calls: OutboundEmail[], fail: boolean, deps: SendDeps, ev: Event, g: Guest;
const render = () => ({ subject: "Hello", body: "Body" });

beforeEach(async () => {
  store = new MemoryStore(); calls = []; fail = false;
  const provider: EmailProvider = { name: "fake", async send(e) { calls.push(e); if (fail) throw new Error("boom"); return { providerId: "p1" }; } };
  deps = { store, provider, clock: new FakeClock(new Date("2026-01-01T10:00:00Z")), fromEmail: "from@x.com", inboundDomain: "in.x.com" };
  const { id: _i, created_at: _c, ...e } = makeEvent({ t0: new Date("2026-01-01T10:00:00Z"), closes_at: new Date("2026-01-01T15:00:00Z") });
  const { id: _gi, event_id: _ge, ...gu } = makeGuest();
  const r = await store.createEvent(e, [gu]);
  ev = r.event; g = r.guests[0];
});

describe("send", () => {
  it("prefixes subject exactly once", async () => {
    expect(withPrefix("EV-01", "[EV-01] Hi")).toBe("[EV-01] Hi");
    const r = await sendToGuest(deps, ev.id, g.id, "invite", "k1", () => ({ subject: "[EV-01] Hello", body: "b" }));
    expect(r.sent).toBe(true);
    expect(calls[0].subject).toBe("[EV-01] Hello");
  });
  it("adds prefix and reply-to, marks sent", async () => {
    const r = await sendToGuest(deps, ev.id, g.id, "invite", "k1", render);
    expect(r.sent).toBe(true);
    expect(calls[0].subject).toBe("[EV-01] Hello");
    expect(calls[0].to).toBe(g.email);
    expect(calls[0].replyTo).toBe(`rsvp+${g.reply_token}@in.x.com`);
    expect(store.messages[0].status).toBe("sent");
  });
  it("duplicate idempotency key -> duplicate, provider called once", async () => {
    await sendToGuest(deps, ev.id, g.id, "invite", "dup", render);
    const r = await sendToGuest(deps, ev.id, g.id, "invite", "dup", render);
    expect(r).toEqual({ sent: false, reason: "duplicate" });
    expect(calls).toHaveLength(1);
  });
  it("guest from another event -> recipient_not_allowed", async () => {
    const { id: _i, created_at: _c, ...e2 } = makeEvent({ event_code: "EV-02" });
    const { id: _gi, event_id: _ge, ...gu } = makeGuest();
    const other = await store.createEvent(e2, [gu]);
    const r = await sendToGuest(deps, ev.id, other.guests[0].id, "invite", "k", render);
    expect(r).toEqual({ sent: false, reason: "recipient_not_allowed" });
    expect(calls).toHaveLength(0);
  });
  it("sendToHost to non-host address -> recipient_not_allowed; host ok", async () => {
    const bad = await sendToHost(deps, ev, "evil@x.com", "final", "h1", render());
    expect(bad).toEqual({ sent: false, reason: "recipient_not_allowed" });
    expect(calls).toHaveLength(0);
    const ok = await sendToHost(deps, ev, ev.host_email.toUpperCase(), "final", "h2", render());
    expect(ok.sent).toBe(true);
  });
  it("do_not_contact set right before send -> not sent", async () => {
    await store.updateGuest(g.id, { do_not_contact: true });
    const r = await sendToGuest(deps, ev.id, g.id, "invite", "k", render);
    expect(r).toEqual({ sent: false, reason: "do_not_contact" });
    expect(calls).toHaveLength(0);
  });
  it("provider throwing -> message failed", async () => {
    fail = true;
    const r = await sendToGuest(deps, ev.id, g.id, "invite", "k", render);
    expect(r.sent).toBe(false);
    expect(store.messages[0].status).toBe("failed");
  });
});
