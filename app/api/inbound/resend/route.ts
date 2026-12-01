import { NextResponse } from "next/server";
import { Webhook } from "svix";
import { getDeps } from "@/lib/deps";
import { fetchReceivedEmail, receivedText } from "@/lib/email/resend";
import { processInbound } from "@/lib/guests/processReply";

export const dynamic = "force-dynamic";

/** Resend inbound webhook (event `email.received`), verified with the Svix signing secret. */
export async function POST(req: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET ?? "";
  if (!secret) return NextResponse.json({ error: "webhook secret not configured" }, { status: 401 });
  const raw = await req.text();
  let evt: { type?: string; data?: { email_id?: string; message_id?: string } };
  try {
    // svix 2.x verify() only throws on a bad signature and returns nothing, so parse the verified body ourselves.
    new Webhook(secret).verify(raw, {
      "svix-id": req.headers.get("svix-id") ?? "",
      "svix-timestamp": req.headers.get("svix-timestamp") ?? "",
      "svix-signature": req.headers.get("svix-signature") ?? "",
    });
    evt = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  if (evt.type !== "email.received" || !evt.data?.email_id) return NextResponse.json({ ignored: true });

  const mail = await fetchReceivedEmail(evt.data.email_id);
  const headers = Object.fromEntries(Object.entries(mail.headers ?? {}).map(([k, v]) => [k, String(v)]));
  const messageId = mail.message_id ?? evt.data.message_id ?? `resend:${evt.data.email_id}`;
  headers["Message-ID"] = messageId; // de-duplicates webhook retries
  const inReplyTo = Object.entries(headers).find(([k]) => k.toLowerCase() === "in-reply-to")?.[1]?.trim();
  const deps = await getDeps();
  const result = await processInbound(deps, {
    from: mail.from, to: mail.to ?? [], subject: mail.subject ?? "", body: receivedText(mail),
    headers, inReplyTo, receivedAt: deps.clock.now(),
  });
  return NextResponse.json(result);
}
