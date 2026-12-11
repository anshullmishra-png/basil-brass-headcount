/**
 * Every reply gets an answer ("revert back"), seated guests get a table confirmation at close,
 * real sending never uses placeholder addresses, and replies can be read from the sending Gmail inbox.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { realAddresses } from "@/lib/deps";
import { bodyText, pollGmailInbox } from "@/lib/email/gmailInbox";
import { processInbound } from "@/lib/guests/processReply";
import { tick } from "@/lib/scheduler/tick";
import { makeDeps, replyAs, sentOut, setupEvent, type TestDeps } from "./support";

let d: TestDeps;
beforeEach(() => { d = makeDeps(); });
const WINDOW = 90;
async function toClose() { for (let i = 0; i < WINDOW; i++) { d.clock.advanceMinutes(1); await tick(d); } }
const to = async (email: string, eventId: string) => (await sentOut(d, eventId)).filter((m) => m.to_email === email);

describe("every reply gets an answer", () => {
  it("a yes is acknowledged with the party size and dietary needs, and confirmed at close", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 2, capacity: 10 });
    await tick(d);
    await replyAs(d, guests[0], "yes +1 vegetarian partner:vegan");
    const ack = (await to(guests[0].email, eventId)).find((m) => m.kind === "reply_ack")!;
    expect(ack.body).toContain("2 people in total");
    expect(ack.body).toContain("vegetarian, vegan");
    await toClose();
    const conf = (await to(guests[0].email, eventId)).filter((m) => m.kind === "confirmation");
    expect(conf).toHaveLength(1);
    expect(conf[0].subject).toContain("Your table is confirmed");
    expect(conf[0].body).toContain("confirmed for 2 people");
  });

  it("a no is acknowledged once and gets nothing after that", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    await replyAs(d, guests[0], "no, can't make it");
    await toClose();
    const kinds = (await to(guests[0].email, eventId)).map((m) => m.kind);
    expect(kinds).toEqual(["invite", "reply_ack"]);
    expect((await to(guests[0].email, eventId))[1].body).toContain("won't be able to come");
  });

  it("an unclear reply gets the clarification; a second unclear reply is acknowledged as not attending", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    await replyAs(d, guests[0], "maybe");
    expect((await to(guests[0].email, eventId)).map((m) => m.kind)).toEqual(["invite", "clarification"]);
    await replyAs(d, guests[0], "not sure yet");
    const last = (await to(guests[0].email, eventId)).at(-1)!;
    expect(last.kind).toBe("reply_ack");
    expect(last.body).toContain("noted you as not attending");
  });

  it("an opt-out gets no acknowledgement", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    await replyAs(d, guests[0], "stop emailing me");
    await toClose();
    expect((await to(guests[0].email, eventId)).map((m) => m.kind)).toEqual(["invite"]);
  });

  it("a reply after RSVPs close is acknowledged as too late", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    await toClose();
    await replyAs(d, guests[0], "yes");
    const last = (await to(guests[0].email, eventId)).at(-1)!;
    expect(last.kind).toBe("reply_ack");
    expect(last.body).toContain("have already closed");
  });

  it("a guest on the waitlist gets the waitlist email, not a confirmation", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 2, capacity: 1 });
    await tick(d);
    await replyAs(d, guests[0], "yes");
    await replyAs(d, guests[1], "yes");
    await toClose();
    expect((await to(guests[0].email, eventId)).map((m) => m.kind)).toContain("confirmation");
    const second = (await to(guests[1].email, eventId)).map((m) => m.kind);
    expect(second).toContain("waitlist");
    expect(second).not.toContain("confirmation");
  });

  it("the same reply processed twice is acknowledged once", async () => {
    const { eventId, guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    const headers = { "Message-ID": "<r1@guest>" };
    await replyAs(d, guests[0], "yes", { headers });
    await replyAs(d, guests[0], "yes", { headers });
    expect((await to(guests[0].email, eventId)).filter((m) => m.kind === "reply_ack")).toHaveLength(1);
  });
});

describe("no placeholder addresses in real sending", () => {
  it("refuses a missing or placeholder FROM_EMAIL", () => {
    expect(() => realAddresses({})).toThrow(/FROM_EMAIL/);
    expect(() => realAddresses({ FROM_EMAIL: "headcount@example.com" })).toThrow(/FROM_EMAIL/);
    expect(() => realAddresses({ FROM_EMAIL: "me@gmail.com", INBOUND_DOMAIN: "inbound.example.com" })).toThrow(/INBOUND_DOMAIN/);
  });
  it("with no inbound domain, replies come back to the sending Gmail as mailbox+rsvp-TOKEN", () => {
    const a = realAddresses({ FROM_EMAIL: "Host.Name@gmail.com", SMTP_USER: "host.name@gmail.com" });
    expect(a.replyAddress!("abc123")).toBe("host.name+rsvp-abc123@gmail.com");
    expect(a.inboundDomain).toBe("gmail.com");
  });
  it("with an inbound domain, the rsvp+TOKEN@domain style is kept", () => {
    const a = realAddresses({ FROM_EMAIL: "me@acme.co", INBOUND_DOMAIN: "in.acme.co" });
    expect(a.replyAddress).toBeUndefined();
    expect(a.inboundDomain).toBe("in.acme.co");
  });
  it("invites carry the Gmail reply address, and a reply to it is matched to the guest", async () => {
    const addr = realAddresses({ FROM_EMAIL: "host@gmail.com" });
    d.fromEmail = addr.fromEmail;
    d.replyAddress = addr.replyAddress;
    const { guests } = await setupEvent(d, { guests: 1 });
    await tick(d);
    const invite = d.provider.sent.find((m) => m.to === guests[0].email)!;
    expect(invite.replyTo).toBe(`host+rsvp-${guests[0].reply_token}@gmail.com`);
    expect(invite.messageId).toMatch(/@gmail\.com>$/);
    const r = await processInbound(d, { from: guests[0].email, to: [`host+rsvp-${guests[0].reply_token}@gmail.com`], subject: "Re", body: "yes", receivedAt: d.clock.now() });
    expect(r).toMatchObject({ matched: true, guestId: guests[0].id });
  });
});

describe("reading replies from the Gmail inbox", () => {
  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  it("processes RSVP replies, leaves other mail untouched", async () => {
    const addr = realAddresses({ FROM_EMAIL: "host@gmail.com" });
    d.fromEmail = addr.fromEmail;
    d.replyAddress = addr.replyAddress;
    const { eventId, guests } = await setupEvent(d, { guests: 2 });
    await tick(d);
    const invite2 = d.provider.sent.find((m) => m.to === guests[1].email)!;
    const msgs: Record<string, { headers: [string, string][]; body: string }> = {
      // reply to the plus address
      a: { headers: [["To", `host+rsvp-${guests[0].reply_token}@gmail.com`], ["From", guests[0].email], ["Subject", "Re: invite"], ["Message-ID", "<a@x>"]], body: "yes" },
      // reply sent to the plain address, matched by In-Reply-To
      b: { headers: [["To", "host@gmail.com"], ["From", guests[1].email], ["Subject", "Re: invite"], ["Message-ID", "<b@x>"], ["In-Reply-To", invite2.messageId!]], body: "no, sorry" },
      // a copy of our own outgoing invite (self-sent): not a reply, must be skipped
      d: { headers: [["To", guests[1].email], ["From", "host@gmail.com"], ["Subject", "[EV-01] You're invited"], ["Message-ID", invite2.messageId!]], body: "invite" },
      // unrelated personal mail
      c: { headers: [["To", "host@gmail.com"], ["From", "friend@x.com"], ["Subject", "dinner?"], ["Message-ID", "<c@x>"]], body: "hi" },
    };
    const calls: string[] = [];
    const f = (async (url: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      const json = (v: unknown) => new Response(JSON.stringify(v));
      if (url.startsWith("https://oauth2.googleapis.com/token")) return json({ access_token: "t" });
      if (url.includes("/messages?")) return json({ messages: [{ id: "d" }, { id: "c" }, { id: "b" }, { id: "a" }] });
      const id = /messages\/(\w+)/.exec(url)![1];
      if (url.endsWith("/modify")) return json({});
      const m = msgs[id];
      return json({ id, internalDate: String(+d.clock.now()), payload: { mimeType: "text/plain", headers: m.headers.map(([name, value]) => ({ name, value })), body: { data: b64(m.body) } } });
    }) as unknown as typeof fetch;
    const res = await pollGmailInbox(d, { GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" }, f);
    expect(res).toEqual({ scanned: 4, processed: 2, errors: 0 });
    expect((await d.store.getGuest(guests[0].id))!.state).toBe("YES");
    expect((await d.store.getGuest(guests[1].id))!.state).toBe("NO");
    expect(calls.filter((c) => /messages\/[cd](\?format=full|\/modify)/.test(c))).toEqual([]);
    expect(calls.filter((c) => c.endsWith("/modify"))).toHaveLength(2);
    // The next tick sees the same (now read) messages again: nothing is processed or acknowledged twice.
    expect(await pollGmailInbox(d, { GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" }, f)).toEqual({ scanned: 4, processed: 0, errors: 0 });
    expect((await sentOut(d, eventId)).filter((m) => m.kind === "reply_ack")).toHaveLength(2);
  });

  const env = { GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" };
  it("fetches message headers in parallel (at most 10 at a time)", async () => {
    let inFlight = 0, peak = 0;
    const f = (async (url: string) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) return new Response(JSON.stringify({ access_token: "t" }));
      if (url.includes("/messages?")) return new Response(JSON.stringify({ messages: Array.from({ length: 25 }, (_, i) => ({ id: `m${i}` })) }));
      inFlight++; peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return new Response(JSON.stringify({ id: "x", payload: { headers: [{ name: "To", value: "friend@x.com" }] } }));
    }) as unknown as typeof fetch;
    expect(await pollGmailInbox(d, env, f)).toEqual({ scanned: 25, processed: 0, errors: 0 });
    expect(peak).toBe(10);
  });

  it("stops starting new messages when the time budget is used up and reports the rest as deferred", async () => {
    const f = (async (url: string) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) return new Response(JSON.stringify({ access_token: "t" }));
      if (url.includes("/messages?")) return new Response(JSON.stringify({ messages: [{ id: "c" }, { id: "b" }, { id: "a" }] }));
      return new Response(JSON.stringify({ id: "x", payload: { headers: [{ name: "To", value: "friend@x.com" }] } }));
    }) as unknown as typeof fetch;
    let t = 0;
    const clock = () => (t += 10); // start=10; checks at 20 and 30 are inside the 25 ms budget, 40 is past it
    expect(await pollGmailInbox(d, env, f, 25, clock)).toEqual({ scanned: 2, processed: 0, errors: 0, deferred: 1 });
  });

  it("a rejected refresh token fails with a message that says how to fix it", async () => {
    const f = (async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })) as unknown as typeof fetch;
    await expect(pollGmailInbox(d, env, f)).rejects.toThrow(/invalid_grant.*re-run scripts\/google-oauth\.mjs/);
  });

  it("an HTML error page from the Gmail API is reported by HTTP status, not as a JSON parse error", async () => {
    const f = (async (url: string) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) return new Response(JSON.stringify({ access_token: "t" }));
      if (url.includes("/messages?")) return new Response(JSON.stringify({ messages: [{ id: "a" }] }));
      return new Response("<!DOCTYPE html><html>Service Unavailable</html>", { status: 503 });
    }) as unknown as typeof fetch;
    const errs: string[] = [];
    const orig = console.error; console.error = (m: string) => { errs.push(m); };
    try { expect(await pollGmailInbox(d, env, f)).toEqual({ scanned: 1, processed: 0, errors: 1 }); } finally { console.error = orig; }
    expect(errs).toEqual(["gmail inbox: message a failed: gmail metadata returned HTTP 503"]);
  });

  it("reads the text part, or strips HTML when there is none", () => {
    const b64 = (s: string) => Buffer.from(s).toString("base64url");
    expect(bodyText({ mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: b64("<p>no</p>") } }, { mimeType: "text/plain", body: { data: b64("yes please") } }] })).toBe("yes please");
    expect(bodyText({ mimeType: "text/html", body: { data: b64("<div>Yes &amp; +1<br>thanks</div>") } })).toBe("Yes & +1\nthanks");
  });
});
