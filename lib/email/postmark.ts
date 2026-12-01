import type { EmailProvider, OutboundEmail } from "./provider";

/** Postmark single-email API: POST https://api.postmarkapp.com/email (docs: postmarkapp.com/developer/api/email-api). */
export class PostmarkProvider implements EmailProvider {
  name = "postmark" as const;
  constructor(private token: string = process.env.POSTMARK_TOKEN ?? "") {}
  async send(e: OutboundEmail) {
    const Headers: { Name: string; Value: string }[] = [];
    if (e.messageId) Headers.push({ Name: "Message-ID", Value: e.messageId });
    if (e.inReplyTo) Headers.push({ Name: "In-Reply-To", Value: e.inReplyTo });
    const res = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", "X-Postmark-Server-Token": this.token },
      body: JSON.stringify({ From: e.from, To: e.to, Subject: e.subject, TextBody: e.body, ReplyTo: e.replyTo, Headers }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as { ErrorCode?: number; Message?: string; MessageID?: string };
    if (!res.ok || (data.ErrorCode ?? 0) !== 0) throw new Error(`postmark ${res.status} ${data.ErrorCode ?? ""} ${data.Message ?? ""}`.trim());
    return { providerId: data.MessageID ?? e.messageId ?? "" };
  }
}
