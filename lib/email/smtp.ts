import nodemailer, { type Transporter } from "nodemailer";
import type { EmailProvider, OutboundEmail } from "./provider";

/**
 * SMTP sender (Google Workspace / Gmail: smtp.gmail.com:465).
 * Signs in with Google OAuth when GOOGLE_REFRESH_TOKEN is set (see scripts/google-oauth.mjs), else with SMTP_PASS (an App Password).
 * Used so mail is sent AS the host's own address, which the domain's SPF/DKIM already authorise.
 * Replies still come back through Resend inbound via the Reply-To rsvp+token@INBOUND_DOMAIN.
 */
export function smtpOptions(env: Record<string, string | undefined> = process.env) {
  const port = Number(env.SMTP_PORT || 465);
  const auth = env.GOOGLE_REFRESH_TOKEN
    ? { type: "OAuth2" as const, user: env.SMTP_USER, clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, refreshToken: env.GOOGLE_REFRESH_TOKEN }
    : { user: env.SMTP_USER, pass: env.SMTP_PASS };
  return { host: env.SMTP_HOST || "smtp.gmail.com", port, secure: port === 465, auth };
}

export class SmtpProvider implements EmailProvider {
  name = "smtp" as const;
  private transport: Pick<Transporter, "sendMail">;
  constructor(transport?: Pick<Transporter, "sendMail">) {
    this.transport = transport ?? nodemailer.createTransport(smtpOptions());
  }
  async send(e: OutboundEmail): Promise<{ providerId: string }> {
    const info = await this.transport.sendMail({
      from: e.from, to: e.to, subject: e.subject, text: e.body,
      ...(e.replyTo ? { replyTo: e.replyTo } : {}),
      ...(e.messageId ? { messageId: e.messageId } : {}),
      ...(e.inReplyTo ? { inReplyTo: e.inReplyTo } : {}),
    });
    return { providerId: info.messageId ?? e.messageId ?? "" };
  }
}
