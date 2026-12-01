import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/auth";
import { getDeps } from "@/lib/deps";
import { gmailInboxConfigured, pollGmailInbox, type PollResult } from "@/lib/email/gmailInbox";
import { tick } from "@/lib/scheduler/tick";

export const dynamic = "force-dynamic";
// Reading several replies with the AI can take a while; allow up to 5 minutes per call.
export const maxDuration = 300;

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
  if (!secret || !m || !safeEqual(m[1], secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const deps = await getDeps();
  // Read replies first (when they arrive in the sending Gmail inbox), so this pass already acts on them.
  let inbox: PollResult | { error: string } | undefined;
  if (gmailInboxConfigured()) {
    try { inbox = await pollGmailInbox(deps); } catch (e) { inbox = { error: (e as Error).message }; console.error(`gmail inbox: ${(e as Error).message}`); }
  }
  return NextResponse.json({ ...(await tick(deps)), ...(inbox ? { inbox } : {}) });
}
export const POST = handle;
export const GET = handle; // Vercel Cron issues GET with Authorization: Bearer $CRON_SECRET
