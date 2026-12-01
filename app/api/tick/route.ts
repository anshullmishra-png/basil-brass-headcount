import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/auth";
import { getDeps } from "@/lib/deps";
import { tick } from "@/lib/scheduler/tick";

export const dynamic = "force-dynamic";

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
  if (!secret || !m || !safeEqual(m[1], secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await tick(await getDeps()));
}
export const POST = handle;
export const GET = handle; // Vercel Cron issues GET with Authorization: Bearer $CRON_SECRET
