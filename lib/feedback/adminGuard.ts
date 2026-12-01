import { NextResponse } from "next/server";
import { adminPasscodeOk } from "../auth";

/** Returns a 401 response unless the request carries the ADMIN_PASSCODE (x-admin-passcode header), when one is set. */
export function requireAdmin(req: Request): NextResponse | null {
  return adminPasscodeOk(req.headers.get("x-admin-passcode") ?? "")
    ? null : NextResponse.json({ ok: false, message: "Wrong passcode." }, { status: 401 });
}
