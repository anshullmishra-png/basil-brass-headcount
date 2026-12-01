import type { FakeClock } from "@/lib/clock";
import { beforeAll, describe, expect, it } from "vitest";
import { runSimulation, type Simulation } from "@/scripts/simulate-event";
import { tick } from "@/lib/scheduler/tick";

const GOLDEN = `G001 | ATTENDING | 3
G002 | ATTENDING | 2
G003 | ATTENDING | 1
G004 | ATTENDING | 1
G005 | DECLINED | 0
G006 | NO_REPLY | 0
G007 | ATTENDING | 2
G008 | ATTENDING | 2
G009 | ATTENDING | 2
G010 | ATTENDING | 2
G011 | ATTENDING | 2
G012 | ATTENDING | 2
G013 | ATTENDING | 2
G014 | ATTENDING | 2
G015 | ATTENDING | 2
G016 | ATTENDING | 2
G017 | ATTENDING | 2
G018 | ATTENDING | 2
G019 | ATTENDING | 2
G020 | ATTENDING | 2
G021 | ATTENDING | 2
G022 | ATTENDING | 2
G023 | ATTENDING | 2
G024 | ATTENDING | 2
G025 | ATTENDING | 2
G026 | ATTENDING | 2
G027 | ATTENDING | 2
G028 | WAITLISTED | 0
G029 | WAITLISTED | 0
G030 | WAITLISTED | 0
G031 | ATTENDING | 1
G032 | DECLINED | 0
G033 | DECLINED | 0
G034 | DECLINED | 0
G035 | NO_REPLY | 0
G036 | NO_REPLY | 0
G037 | DECLINED | 0
G038 | DECLINED | 0
G039 | NO_REPLY | 0
G040 | NO_REPLY | 0
G041 | NO_REPLY | 0
G042 | NO_REPLY | 0
G043 | NO_REPLY | 0
G044 | NO_REPLY | 0
G045 | NO_REPLY | 0
G046 | NO_REPLY | 0
G047 | NO_REPLY | 0
G048 | NO_REPLY | 0
G049 | NO_REPLY | 0
G050 | NO_REPLY | 0
G051 | NO_REPLY | 0
G052 | NO_REPLY | 0
G053 | NO_REPLY | 0
G054 | NO_REPLY | 0
G055 | NO_REPLY | 0
G056 | NO_REPLY | 0
G057 | NO_REPLY | 0
G058 | NO_REPLY | 0
G059 | NO_REPLY | 0
G060 | NO_REPLY | 0

Total headcount (including plus-ones): 50

Dietary requirements:
vegetarian: 15
gluten-free: 7
vegan: 1

VIP guests:
- G001 (Guest 1): attending, party of 3
- G002 (Guest 2): attending, party of 2
- G003 (Guest 3): attending, party of 1
- G004 (Guest 4): attending, party of 1
- G005 (Guest 5): not attending
- G006 (Guest 6): no reply (escalation email sent)

Notes:
- G036 (Guest 36) replied after the RSVP window closed; the reply was not counted.
- G032 (Guest 32) is counted as not attending because their reply was still unclear after a clarification email.`;

let sim: Simulation;
beforeAll(async () => { sim = await runSimulation(); });
const code = (email: string) => `G${email.match(/guest(\d+)@/)![1].padStart(3, "0")}`;
const guestEmail = (n: number) => `guest${n}@example.com`;
const kind = (k: string) => sim.sent.filter((e) => e.kind === k);

describe("EV-07 end-to-end simulation", () => {
  it("sends exactly 60 invites, one per guest", () => {
    expect(kind("invite").length).toBe(60);
    expect(new Set(kind("invite").map((e) => e.to)).size).toBe(60);
  });

  it("no guest gets more than 2 reminders, none at or after close", () => {
    const per = new Map<string, number>();
    for (const e of kind("reminder")) {
      per.set(e.to, (per.get(e.to) ?? 0) + 1);
      expect(e.at < sim.closesAt).toBe(true);
    }
    expect(Math.max(...per.values())).toBe(2);
  });

  it("never emails a guest after they declined or opted out", () => {
    // G005 declined @min 7, G034 declined @min 12, G033 opted out @min 25, G038 said no @min 32.
    const cut: Record<number, number> = { 5: 7, 34: 12, 33: 25, 38: 32 };
    for (const [n, min] of Object.entries(cut)) {
      const limit = new Date(sim.closesAt.getTime() - 90 * 60_000 + Number(min) * 60_000);
      const after = sim.sent.filter((e) => e.to === guestEmail(Number(n)) && e.at > limit);
      expect(after, `G${n}`).toEqual([]);
    }
  });

  it("exactly one clarification per clarified guest (G004, G032, G037)", () => {
    const c = kind("clarification");
    expect(c.length).toBe(3);
    expect(c.map((e) => code(e.to)).sort()).toEqual(["G004", "G032", "G037"]);
  });

  it("one final headcount and one escalation for the silent VIP", () => {
    expect(sim.sent.filter((e) => e.subject === "[EV-07] Final headcount").length).toBe(1);
    const esc = sim.sent.filter((e) => e.subject.startsWith("[EV-07] ESCALATION"));
    expect(esc.map((e) => e.subject)).toEqual(["[EV-07] ESCALATION [G006]"]);
    expect(sim.report).toContain("G006 | NO_REPLY | 0");
  });

  it("waitlist emails go exactly to WAITLISTED guests", () => {
    const waitlisted = sim.report.split("\n").filter((l) => l.includes("| WAITLISTED |")).map((l) => l.split(" ")[0]);
    expect(waitlisted).toEqual(["G028", "G029", "G030"]);
    expect(kind("waitlist").map((e) => code(e.to)).sort()).toEqual(waitlisted);
  });

  it("subjects are prefixed and recipients are guests or the host", () => {
    const emails = new Set([sim.hostEmail, ...sim.guests.map((g) => g.email)]);
    for (const e of sim.sent) {
      expect(e.subject.startsWith("[EV-07]")).toBe(true);
      expect(emails.has(e.to)).toBe(true);
    }
  });

  it("attending total never exceeds capacity", () => {
    const total = sim.report.split("\n").filter((l) => l.includes("| ATTENDING |")).reduce((s, l) => s + Number(l.split(" | ")[2]), 0);
    expect(total).toBeLessThanOrEqual(50);
  });

  it("final report matches the golden text", () => {
    expect(sim.report).toBe(GOLDEN);
  });

  it("an extra tick after close sends nothing", async () => {
    const before = sim.provider.sent.length;
    (sim.deps.clock as FakeClock).advanceMinutes(5);
    await tick(sim.deps);
    expect(sim.provider.sent.length).toBe(before);
  });
});
