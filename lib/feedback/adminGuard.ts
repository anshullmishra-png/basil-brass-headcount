import { NextResponse } from "next/server";
import { safeEqual } from "../auth";

/** Returns a 401 response unless the request carries the ADMIN_PASSCODE (x-admin-passcode header). */
export function requireAdmin(req: Request): NextResponse | null {
  return safeEqual(req.headers.get("x-admin-passcode") ?? "", process.env.ADMIN_PASSCODE ?? "")
    ? null : NextResponse.json({ ok: false, message: "Wrong passcode." }, { status: 401 });
}
