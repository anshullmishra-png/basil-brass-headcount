import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { allocate } from "../lib/allocate/allocate";
import { makeGuest } from "./helpers";

const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 10, m));
const yes = (id: string, m: number, plus = 0, vip = false) => makeGuest({ id, state: "YES", plus_ones: plus, vip, replied_at: at(m) });

describe("allocate", () => {
  it("VIPs first by replied_at, then non-VIPs", () => {
    const gs = [yes("n1", 1), yes("v2", 5, 0, true), yes("v1", 3, 0, true), yes("n2", 2)];
    const r = allocate(gs, 2);
    expect(r.get("v1")!.status).toBe("ATTENDING");
    expect(r.get("v2")!.status).toBe("ATTENDING");
    expect(r.get("n1")!.status).toBe("WAITLISTED");
    expect(r.get("n2")!.status).toBe("WAITLISTED");
  });
  it("first-fit keeps walking: smaller later party seated", () => {
    const gs = [yes("a", 1), yes("big", 2, 3), yes("small", 3)]; // sizes 1,4,1; cap 3
    const r = allocate(gs, 3, "first_fit");
    expect(r.get("a")!.status).toBe("ATTENDING");
    expect(r.get("big")).toEqual({ status: "WAITLISTED", party_size: 0 });
    expect(r.get("small")).toEqual({ status: "ATTENDING", party_size: 1 });
  });
  it("strict mode stops at first that does not fit", () => {
    const gs = [yes("a", 1), yes("big", 2, 3), yes("small", 3)];
    const r = allocate(gs, 3, "strict");
    expect(r.get("small")!.status).toBe("WAITLISTED");
    expect(r.get("big")!.status).toBe("WAITLISTED");
  });
  it("never splits a party", () => {
    const r = allocate([yes("p", 1, 2)], 2);
    expect(r.get("p")).toEqual({ status: "WAITLISTED", party_size: 0 });
  });
  it("party size is 1 + plus_ones", () => {
    expect(allocate([yes("p", 1, 2)], 3).get("p")).toEqual({ status: "ATTENDING", party_size: 3 });
  });
  it("DECLINED for NO/OPT_OUT/UNCLEAR, NO_REPLY otherwise", () => {
    const gs = ["NO", "OPT_OUT", "UNCLEAR", "PENDING", "INVITED", "AWAITING"].map((s) => makeGuest({ id: s, state: s as never }));
    const r = allocate(gs, 5);
    for (const s of ["NO", "OPT_OUT", "UNCLEAR"]) expect(r.get(s)).toEqual({ status: "DECLINED", party_size: 0 });
    for (const s of ["PENDING", "INVITED", "AWAITING"]) expect(r.get(s)).toEqual({ status: "NO_REPLY", party_size: 0 });
  });
  it("zero capacity waitlists everyone who said yes", () => {
    expect(allocate([yes("a", 1)], 0).get("a")!.status).toBe("WAITLISTED");
  });

  const guestArb = fc.record({
    vip: fc.boolean(), plus: fc.integer({ min: 0, max: 5 }), m: fc.integer({ min: 0, max: 100 }),
    state: fc.constantFrom("YES", "YES", "YES", "NO", "UNCLEAR", "PENDING", "OPT_OUT", "INVITED"),
  });
  const build = (arr: { vip: boolean; plus: number; m: number; state: string }[]) =>
    arr.map((a, i) => makeGuest({ id: `p${i}`, vip: a.vip, plus_ones: a.plus, state: a.state as never, replied_at: a.state === "YES" ? at(a.m) : null }));

  it("property: ATTENDING sum <= capacity and never throws (both modes)", () => {
    fc.assert(fc.property(fc.array(guestArb, { maxLength: 30 }), fc.integer({ min: 0, max: 40 }), fc.constantFrom("first_fit", "strict"), (arr, cap, mode) => {
      const gs = build(arr);
      const r = allocate(gs, cap, mode as never);
      const sum = [...r.values()].reduce((s, a) => s + (a.status === "ATTENDING" ? a.party_size : 0), 0);
      expect(sum).toBeLessThanOrEqual(cap);
      expect(r.size).toBe(gs.length);
    }));
  });
  it("property: no VIP waitlisted while non-VIP of equal/larger size attends (first_fit)", () => {
    fc.assert(fc.property(fc.array(guestArb, { maxLength: 30 }), fc.integer({ min: 0, max: 40 }), (arr, cap) => {
      const gs = build(arr);
      const r = allocate(gs, cap, "first_fit");
      const size = (g: (typeof gs)[number]) => 1 + g.plus_ones;
      for (const v of gs.filter((g) => g.vip && r.get(g.id)!.status === "WAITLISTED"))
        for (const n of gs.filter((g) => !g.vip && r.get(g.id)!.status === "ATTENDING")) expect(size(n)).toBeLessThan(size(v));
    }));
  });
});
