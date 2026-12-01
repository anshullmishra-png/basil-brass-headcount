import { NextResponse } from "next/server";
import { getDeps } from "@/lib/deps";
import { requireAdmin } from "@/lib/feedback/adminGuard";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await params;
  const { store } = await getDeps();
  const rv = (await store.listRuleVersions()).find((r) => r.id === id);
  if (!rv) return NextResponse.json({ ok: false, message: "Rule not found." }, { status: 404 });
  if (rv.status !== "suggested") return NextResponse.json({ ok: false, message: "Only suggested rules can be changed." }, { status: 409 });
  await store.updateRuleVersion(id, { status: "approved", approved_at: new Date() });
  return NextResponse.json({ ok: true });
}
