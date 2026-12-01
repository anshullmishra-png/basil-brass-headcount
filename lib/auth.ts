import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time string comparison (hashes first so lengths don't leak). Empty secret never matches. */
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

/** The host passcode is optional: with no ADMIN_PASSCODE set, host-only actions are open to anyone. */
export function adminPasscodeRequired(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.ADMIN_PASSCODE;
}
export function adminPasscodeOk(given: string, env: Record<string, string | undefined> = process.env): boolean {
  return !adminPasscodeRequired(env) || safeEqual(given, env.ADMIN_PASSCODE ?? "");
}
