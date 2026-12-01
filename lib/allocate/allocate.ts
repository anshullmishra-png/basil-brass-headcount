import type { FinalStatus, Guest } from "../types";

export type AllocationMode = "first_fit" | "strict";
export interface Allocation { status: FinalStatus; party_size: number }
export type AllocGuest = Pick<Guest, "id" | "vip" | "state" | "plus_ones" | "replied_at">;

/** Pure seat allocation (BUILD_PROMPT §7). Throws if capacity would ever be exceeded. */
export function allocate(guests: AllocGuest[], capacity: number, mode: AllocationMode = "first_fit"): Map<string, Allocation> {
  const out = new Map<string, Allocation>();
  const byTime = (a: AllocGuest, b: AllocGuest) => (a.replied_at?.getTime() ?? 0) - (b.replied_at?.getTime() ?? 0);
  const yes = guests.filter((g) => g.state === "YES");
  const ordered = [...yes.filter((g) => g.vip).sort(byTime), ...yes.filter((g) => !g.vip).sort(byTime)];

  let left = capacity;
  let stopped = false;
  for (const g of ordered) {
    const size = 1 + Math.max(0, g.plus_ones);
    if (!stopped && size <= left) {
      out.set(g.id, { status: "ATTENDING", party_size: size });
      left -= size;
    } else {
      out.set(g.id, { status: "WAITLISTED", party_size: 0 });
      if (mode === "strict") stopped = true;
    }
  }
  for (const g of guests) {
    if (out.has(g.id)) continue;
    const replied = g.state === "NO" || g.state === "OPT_OUT" || g.state === "UNCLEAR" || g.state === "CLARIFY_SENT";
    out.set(g.id, { status: replied ? "DECLINED" : "NO_REPLY", party_size: 0 });
  }
  const total = [...out.values()].reduce((s, a) => s + (a.status === "ATTENDING" ? a.party_size : 0), 0);
  if (total > capacity) throw new Error(`allocation exceeded capacity: ${total} > ${capacity}`);
  return out;
}

export function allocationMode(): AllocationMode {
  return process.env.ALLOCATION_MODE === "strict" ? "strict" : "first_fit";
}
