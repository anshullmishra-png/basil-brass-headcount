import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/auth";
import { getDeps, type AppDeps } from "@/lib/deps";
import { gmailInboxConfigured, pollGmailInbox, type PollResult } from "@/lib/email/gmailInbox";
import { tick } from "@/lib/scheduler/tick";

export const dynamic = "force-dynamic";
// Reading several replies with the AI can take a while; allow up to 5 minutes per call.
export const maxDuration = 300;

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
  if (!secret || !m || !safeEqual(m[1], secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const t0 = Date.now();
  const timing = { dbMs: 0, dbCalls: 0, httpMs: 0, httpCalls: 0 };
  const deps = withTiming(await getDeps(), timing);
  const timedFetch = (async (...a: Parameters<typeof fetch>) => {
    const s = Date.now();
    try { return await fetch(...a); } finally { timing.httpMs += Date.now() - s; timing.httpCalls++; }
  }) as typeof fetch;
  let inboxMs = 0;
  // Read replies first (when they arrive in the sending Gmail inbox), so this pass already acts on them.
  let inbox: PollResult | { error: string } | undefined;
  if (gmailInboxConfigured()) {
    const s = Date.now();
    try { inbox = await pollGmailInbox(deps, process.env, timedFetch); } catch (e) { inbox = { error: (e as Error).message }; console.error(`gmail inbox: ${(e as Error).message}`); }
    inboxMs = Date.now() - s;
  }
  const tickStart = Date.now();
  const result = await tick(deps);
  // One line per run, so a slow run shows where its time went (Gmail HTTP calls vs database queries).
  console.log(`tick timing: total=${Date.now() - t0}ms inbox=${inboxMs}ms scheduler=${Date.now() - tickStart}ms`
    + ` gmail_http=${timing.httpMs}ms/${timing.httpCalls} calls db=${timing.dbMs}ms/${timing.dbCalls} queries`
    + (inbox && !("error" in inbox) ? ` scanned=${inbox.scanned} processed=${inbox.processed}${inbox.deferred ? ` deferred=${inbox.deferred}` : ""}` : ""));
  if (result.failed) console.error(`tick: ${result.failed} email(s) failed to send: ${result.lastError}`);
  // Answer 503 when the inbox could not be read or emails could not be sent, so the cron service
  // (cron-job.org) marks the run as failed and can alert, instead of a silent 200. The pass still ran.
  const unhealthy = (inbox && "error" in inbox) || !!result.failed;
  return NextResponse.json({ ...result, ...(inbox ? { inbox } : {}) }, { status: unhealthy ? 503 : 200 });
}
/** Wraps the store so every query's time is added to `t`; everything else is passed through untouched. */
function withTiming(deps: AppDeps, t: { dbMs: number; dbCalls: number }): AppDeps {
  const store = new Proxy(deps.store, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function") return v;
      return async (...a: unknown[]) => {
        const s = Date.now();
        try { return await v.apply(target, a); } finally { t.dbMs += Date.now() - s; t.dbCalls++; }
      };
    },
  });
  return { ...deps, store };
}
export const POST = handle;
export const GET = handle; // Vercel Cron issues GET with Authorization: Bearer $CRON_SECRET
