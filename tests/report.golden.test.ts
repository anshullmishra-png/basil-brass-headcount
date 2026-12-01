import { describe, expect, it } from "vitest";
import { finalReport } from "../lib/report/finalReport";
import type { Allocation } from "../lib/allocate/allocate";
import { makeGuest } from "./helpers";

const mk = () => {
  const g1 = makeGuest({ id: "r1", guest_code: "G001", sheet_order: 1, dietary: ["vegetarian"], plus_one_dietary: ["jain", "vegetarian"] });
  const g2 = makeGuest({ id: "r2", guest_code: "G002", sheet_order: 2, dietary: ["vegan"] });
  const g3 = makeGuest({ id: "r3", guest_code: "G003", sheet_order: 3, dietary: ["nut_allergy"] }); // waitlisted: not counted
  const g4 = makeGuest({ id: "r4", guest_code: "G004", sheet_order: 4 });
  const g5 = makeGuest({ id: "r5", guest_code: "G005", sheet_order: 5, name: "Zed", outcome_note: "unclear_after_clarification" });
  const allocation = new Map<string, Allocation>([
    ["r1", { status: "ATTENDING", party_size: 3 }], ["r2", { status: "ATTENDING", party_size: 1 }],
    ["r3", { status: "WAITLISTED", party_size: 0 }], ["r4", { status: "NO_REPLY", party_size: 0 }], ["r5", { status: "DECLINED", party_size: 0 }],
  ]);
  return { guests: [g5, g3, g1, g4, g2], allocation }; // shuffled
};

describe("finalReport golden", () => {
  it("with notes", () => {
    const { guests, allocation } = mk();
    const text = finalReport({ guests, allocation, lateReplies: [{ guest_code: "G004", name: "Late Larry" }] });
    expect(text).toBe(
`G001 | ATTENDING | 3
G002 | ATTENDING | 1
G003 | WAITLISTED | 0
G004 | NO_REPLY | 0
G005 | DECLINED | 0

Total headcount (including plus-ones): 4

Dietary requirements:
vegetarian: 2
jain: 1
vegan: 1

Notes:
- G004 (Late Larry) replied after the RSVP window closed; the reply was not counted.
- G005 (Zed) is counted as not attending because their reply was still unclear after a clarification email.`);
  });
  it("no notes, no dietary", () => {
    const g = makeGuest({ id: "x", guest_code: "G001", sheet_order: 1 });
    const text = finalReport({ guests: [g], allocation: new Map([["x", { status: "ATTENDING", party_size: 1 }]]), lateReplies: [] });
    expect(text).toBe(`G001 | ATTENDING | 1\n\nTotal headcount (including plus-ones): 1\n\nDietary requirements:\nnone`);
  });
});
