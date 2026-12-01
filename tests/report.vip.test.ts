import { describe, expect, it } from "vitest";
import { finalReport } from "@/lib/report/finalReport";
import type { Allocation } from "@/lib/allocate/allocate";
import { makeGuest } from "./helpers";

describe("final headcount: VIP section", () => {
  const g = (id: string, code: string, name: string, vip: boolean, order: number) => makeGuest({ id, guest_code: code, name, vip, sheet_order: order });
  const guests = [g("a", "G001", "Neha Joshi", true, 0), g("b", "G002", "Ravi", false, 1), g("c", "G003", "Mei", true, 2), g("d", "G004", "Ana", true, 3), g("e", "G005", "Luca", true, 4)];
  const allocation = new Map<string, Allocation>([
    ["a", { status: "ATTENDING", party_size: 2 }], ["b", { status: "ATTENDING", party_size: 1 }],
    ["c", { status: "NO_REPLY", party_size: 0 }], ["d", { status: "WAITLISTED", party_size: 0 }], ["e", { status: "DECLINED", party_size: 0 }],
  ]);
  const body = finalReport({ guests, allocation, lateReplies: [] });

  it("lists every VIP and their outcome, in sheet order", () => {
    expect(body).toContain([
      "VIP guests:",
      "- G001 (Neha Joshi): attending, party of 2",
      "- G003 (Mei): no reply (escalation email sent)",
      "- G004 (Ana): on the waitlist (no seat)",
      "- G005 (Luca): not attending",
    ].join("\n"));
    expect(body).not.toContain("Ravi)");
  });

  it("keeps the exact one-line-per-guest format, and VIP lines can't be mistaken for them", () => {
    const guestLines = body.split("\n").filter((l) => /^G\d+ \| /.test(l));
    expect(guestLines).toEqual(["G001 | ATTENDING | 2", "G002 | ATTENDING | 1", "G003 | NO_REPLY | 0", "G004 | WAITLISTED | 0", "G005 | DECLINED | 0"]);
    expect(body.split("\n").filter((l) => l.includes("| ATTENDING |"))).toHaveLength(2);
  });

  it("has no VIP section when there are no VIPs", () => {
    const plain = finalReport({ guests: [guests[1]], allocation, lateReplies: [] });
    expect(plain).not.toContain("VIP guests:");
  });
});
