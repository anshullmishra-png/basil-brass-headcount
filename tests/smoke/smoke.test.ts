/**
 * SMOKE TESTS: a quick "does it basically work?" check to run first, before the longer suites (and after every deploy,
 * via scripts/smoke.mjs against the live URL). If any of these fail, nothing else is worth running.
 */
import { describe, expect, it, vi } from "vitest";
import { tick } from "@/lib/scheduler/tick";
import { finalEmail, makeDeps, replyAs, setupEvent } from "../support";

vi.mock("@/lib/deps", () => ({ getDeps: async () => makeDeps() }));

const ROUTES: [string, string[]][] = [
  ["@/app/api/upload/route", ["POST"]],
  ["@/app/api/tick/route", ["GET", "POST"]],
  ["@/app/api/inbound/route", ["POST"]],
  ["@/app/api/inbound/resend/route", ["POST"]],
  ["@/app/api/events/[id]/actuals/route", ["POST"]],
  ["@/app/api/readings/[id]/mark-wrong/route", ["POST"]],
  ["@/app/api/rules/suggest/route", ["POST"]],
  ["@/app/api/rules/[id]/approve/route", ["POST"]],
  ["@/app/api/rules/[id]/reject/route", ["POST"]],
];

describe("smoke", () => {
  it.each(ROUTES)("%s loads and exports its handlers", async (path, methods) => {
    const mod = await import(/* @vite-ignore */ path);
    for (const m of methods) expect(typeof mod[m]).toBe("function");
  });

  it("protected endpoints refuse a request with no credentials", async () => {
    vi.stubEnv("CRON_SECRET", "s"); vi.stubEnv("ADMIN_PASSCODE", "p");
    const { POST: tickPost } = await import("@/app/api/tick/route");
    const { POST: suggest } = await import("@/app/api/rules/suggest/route");
    expect((await tickPost(new Request("http://x/api/tick", { method: "POST" }))).status).toBe(401);
    expect((await suggest(new Request("http://x/api/rules/suggest", { method: "POST" }))).status).toBe(401);
  });

  it("critical path: upload -> invite -> reply -> close -> the host gets the Final headcount email", async () => {
    const d = makeDeps();
    const { eventId, guests } = await setupEvent(d, { guests: 2, window: 30 });
    expect((await tick(d)).invites).toBe(2);
    await replyAs(d, guests[0], "yes +1");
    d.clock.advanceMinutes(30);
    expect((await tick(d)).closed).toBe(1);
    const final = await finalEmail(d, eventId);
    expect(final?.to_email).toBe("host@example.com");
    expect(final?.body.startsWith("G001 | ATTENDING | 2\nG002 | NO_REPLY | 0")).toBe(true);
  });
});
