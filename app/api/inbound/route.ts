import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/auth";
import { getDeps } from "@/lib/deps";
import { processInbound } from "@/lib/guests/processReply";

export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = process.env.INBOUND_WEBHOOK_SECRET ?? "";
  if (!secret) return false;
  const q = new URL(req.url).searchParams.get("secret");
  if (q && safeEqual(q, secret)) return true;
  const basic = /^Basic (.+)$/.exec(req.headers.get("authorization") ?? "");
  if (basic) {
    const decoded = Buffer.from(basic[1], "base64").toString("utf8");
    const pass = decoded.slice(decoded.indexOf(":") + 1);
    return safeEqual(pass, secret) || safeEqual(decoded, secret);
  }
  return false;
}

interface PostmarkInbound {
  From?: string; To?: string; OriginalRecipient?: string; Subject?: string; TextBody?: string; MessageID?: string;
  ToFull?: { Email: string }[]; Headers?: { Name: string; Value: string }[];
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = (await req.json()) as PostmarkInbound;
  const headers: Record<string, string> = {};
  for (const h of p.Headers ?? []) headers[h.Name] = h.Value;
  const lower = (n: string) => Object.entries(headers).find(([k]) => k.toLowerCase() === n)?.[1];
  const to = [
    ...(p.ToFull ?? []).map((t) => t.Email),
    ...(p.To ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    ...(p.OriginalRecipient ? [p.OriginalRecipient] : []),
  ];
  const deps = await getDeps();
  const result = await processInbound(deps, {
    from: p.From ?? "", to, subject: p.Subject ?? "", body: p.TextBody ?? "",
    headers: { ...headers, ...(lower("message-id") || !p.MessageID ? {} : { "Message-ID": `<${p.MessageID}>` }) },
    inReplyTo: lower("in-reply-to")?.trim(), receivedAt: deps.clock.now(),
  });
  return NextResponse.json(result);
}
