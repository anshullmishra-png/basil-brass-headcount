import { NextResponse } from "next/server";
import { z } from "zod";
import { getDeps } from "@/lib/deps";
import { requireAdmin } from "@/lib/feedback/adminGuard";
import { isEventId } from "@/lib/ids";

const Body = z.object({
  total: z.number().int().min(0).optional(),
  perGuest: z.array(z.object({ guest_id: z.string(), arrived_count: z.number().int().min(0).max(20) })).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const { id } = await params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || (body.data.total === undefined && !body.data.perGuest?.length)) return NextResponse.json({ ok: false, message: "Provide a total or per-guest counts." }, { status: 400 });
  const { store } = await getDeps();
  if (!isEventId(id) || !(await store.getEvent(id))) return NextResponse.json({ ok: false, message: "Event not found." }, { status: 404 });
  const rows = body.data.perGuest?.length
    ? body.data.perGuest.map((p) => ({ event_id: id, guest_id: p.guest_id, arrived_count: p.arrived_count }))
    : [{ event_id: id, guest_id: null, arrived_count: body.data.total! }];
  await store.saveActuals(rows);
  return NextResponse.json({ ok: true });
}
