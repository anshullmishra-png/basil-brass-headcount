import { NextResponse } from "next/server";
import { getDeps } from "@/lib/deps";
import { requireAdmin } from "@/lib/feedback/adminGuard";
import { findAndSaveSuggestions } from "@/lib/feedback/misreadFinder";

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { store } = await getDeps();
  const saved = await findAndSaveSuggestions(store);
  return NextResponse.json({ ok: true, saved: saved.length });
}
