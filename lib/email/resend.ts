import type { EmailProvider, OutboundEmail } from "./provider";

/** Resend REST API (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendProvider implements EmailProvider {
  name = "resend" as const;
  constructor(private apiKey = process.env.RESEND_API_KEY ?? "", private fetchImpl: typeof fetch = fetch) {}

  async send(e: OutboundEmail): Promise<{ providerId: string }> {
    const headers: Record<string, string> = {};
    if (e.messageId) headers["Message-ID"] = e.messageId; // used to match replies via In-Reply-To
    if (e.inReplyTo) headers["In-Reply-To"] = e.inReplyTo;
    const res = await this.fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        ...(e.idempotencyKey ? { "Idempotency-Key": e.idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify({ from: e.from, to: [e.to], subject: e.subject, text: e.body, ...(e.replyTo ? { reply_to: e.replyTo } : {}), headers }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok || !data.id) throw new Error(`resend ${res.status}: ${data.message ?? "send failed"}`);
    return { providerId: data.id };
  }
}

export interface ResendReceived {
  from: string; to: string[]; subject: string; text: string | null; html: string | null;
  headers: Record<string, string>; message_id: string | null;
}

/** Webhooks carry metadata only; the body is fetched here (GET /emails/receiving/{id}). */
export async function fetchReceivedEmail(id: string, apiKey = process.env.RESEND_API_KEY ?? "", fetchImpl: typeof fetch = fetch): Promise<ResendReceived> {
  const res = await fetchImpl(`https://api.resend.com/emails/receiving/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`resend receiving ${res.status}`);
  return (await res.json()) as ResendReceived;
}

/** Plain text from a received email: prefer text, else strip HTML. */
export function receivedText(r: Pick<ResendReceived, "text" | "html">): string {
  if (r.text && r.text.trim()) return r.text;
  return (r.html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}
