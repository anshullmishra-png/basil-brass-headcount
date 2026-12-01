import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/auth";
import { getDeps } from "@/lib/deps";
import { seedDemo } from "@/lib/demo/seed";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/demo (Authorization: Bearer $CRON_SECRET) creates the DEMO-01..03 events for showing the dashboard.
 * Demo events never deliver email. To remove them: delete from events where event_code like 'DEMO-%' (cascades).
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
  if (!secret || !m || !safeEqual(m[1], secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { store, clock } = await getDeps();
  try {
    return NextResponse.json({ ok: true, events: await seedDemo(store, clock.now()) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 409 });
  }
}
