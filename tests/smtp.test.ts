import { describe, expect, it, vi } from "vitest";
import { SmtpProvider, smtpOptions } from "@/lib/email/smtp";

describe("SmtpProvider", () => {
  it("sends as the host with Reply-To token and Message-ID", async () => {
    const sendMail = vi.fn(async (m: { messageId?: string }) => ({ messageId: m.messageId }));
    const p = new SmtpProvider({ sendMail } as never);
    const r = await p.send({ to: "g@x.com", from: "Basil & Brass <host@school.co>", subject: "[EV-01] Hi", body: "hello", replyTo: "rsvp+tok@abc.resend.app", messageId: "<m1@abc.resend.app>" });
    expect(r.providerId).toBe("<m1@abc.resend.app>");
    expect(sendMail).toHaveBeenCalledWith({ from: "Basil & Brass <host@school.co>", to: "g@x.com", subject: "[EV-01] Hi", text: "hello", replyTo: "rsvp+tok@abc.resend.app", messageId: "<m1@abc.resend.app>" });
  });
  it("propagates SMTP errors so the send is marked failed and retried", async () => {
    const p = new SmtpProvider({ sendMail: async () => { throw new Error("535 auth failed"); } } as never);
    await expect(p.send({ to: "a@b.c", from: "x@y.z", subject: "s", body: "b" })).rejects.toThrow(/535/);
  });
});

describe("smtpOptions: Google OAuth or App Password", () => {
  const base = { SMTP_USER: "host@acme.com", GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csec" };
  it("uses OAuth2 when a refresh token is set", () => {
    expect(smtpOptions({ ...base, GOOGLE_REFRESH_TOKEN: "rt", SMTP_PASS: "ignored" })).toEqual({
      host: "smtp.gmail.com", port: 465, secure: true,
      auth: { type: "OAuth2", user: "host@acme.com", clientId: "cid", clientSecret: "csec", refreshToken: "rt" },
    });
  });
  it("falls back to the App Password without one", () => {
    expect(smtpOptions({ SMTP_USER: "host@acme.com", SMTP_PASS: "pw", SMTP_PORT: "587" }))
      .toEqual({ host: "smtp.gmail.com", port: 587, secure: false, auth: { user: "host@acme.com", pass: "pw" } });
  });
});
