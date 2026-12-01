import { NextResponse } from "next/server";
import { adminPasscodeRequired } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Tells the upload page whether to ask for a passcode. Reveals nothing else. */
export function GET() {
  return NextResponse.json({ passcodeRequired: adminPasscodeRequired() });
}
