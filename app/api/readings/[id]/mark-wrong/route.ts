import { NextResponse } from "next/server";
import { getDeps } from "@/lib/deps";
import { requireAdmin } from "@/lib/feedback/adminGuard";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await params;
  const { store } = await getDeps();
  if (!(await store.listReadings()).some((r) => r.id === id)) return NextResponse.json({ ok: false, message: "Reading not found." }, { status: 404 });
  await store.updateReading(id, { host_marked_wrong: true });
  return NextResponse.json({ ok: true });
}
