import { describe, expect, it, vi } from "vitest";
import { ResendProvider, receivedText } from "@/lib/email/resend";

describe("ResendProvider", () => {
  it("posts the documented fields with Idempotency-Key and custom headers", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: "abc" }), { status: 200 }));
    const p = new ResendProvider("re_test", f as unknown as typeof fetch);
    const r = await p.send({ to: "g@x.com", from: "rsvp@x.com", subject: "[EV-01] Hi", body: "hello", replyTo: "rsvp+tok@in.x", messageId: "<m1@in.x>", idempotencyKey: "g1:invite" });
    expect(r.providerId).toBe("abc");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("g1:invite");
    expect(JSON.parse(init.body as string)).toEqual({ from: "rsvp@x.com", to: ["g@x.com"], subject: "[EV-01] Hi", text: "hello", reply_to: "rsvp+tok@in.x", headers: { "Message-ID": "<m1@in.x>" } });
  });
  it("throws on API error so send.ts marks the message failed", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 }));
    await expect(new ResendProvider("k", f as unknown as typeof fetch).send({ to: "a@b.c", from: "x@y.z", subject: "s", body: "b" })).rejects.toThrow(/403/);
  });
  it("extracts text, falling back to stripped html", () => {
    expect(receivedText({ text: "yes, 2 of us", html: null })).toBe("yes, 2 of us");
    expect(receivedText({ text: "", html: "<p>Yes &amp; my wife</p><br>Thanks" })).toBe("Yes & my wife\n\nThanks");
  });
});
