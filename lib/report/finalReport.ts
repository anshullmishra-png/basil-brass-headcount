import type { Allocation } from "../allocate/allocate";
import type { Guest } from "../types";

export interface ReportInput {
  guests: Guest[]; // any order; sorted by sheet_order here
  allocation: Map<string, Allocation>;
  lateReplies: { guest_code: string; name: string }[];
}

/** Pure. Exact host report body (BUILD_PROMPT §8). */
export function finalReport({ guests, allocation, lateReplies }: ReportInput): string {
  const ordered = [...guests].sort((a, b) => a.sheet_order - b.sheet_order);
  const lines = ordered.map((g) => {
    const a = allocation.get(g.id)!;
    return `${g.guest_code} | ${a.status} | ${a.party_size}`;
  });
  let total = 0;
  const diet = new Map<string, number>();
  for (const g of ordered) {
    const a = allocation.get(g.id)!;
    if (a.status !== "ATTENDING") continue;
    total += a.party_size;
    for (const d of [...g.dietary, ...g.plus_one_dietary]) diet.set(d, (diet.get(d) ?? 0) + 1);
  }
  const dietLines = [...diet.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([k, v]) => `${k}: ${v}`);

  const out = [...lines, "", `Total headcount (including plus-ones): ${total}`, "", "Dietary requirements:", ...(dietLines.length ? dietLines : ["none"])];

  // VIPs get their own section; the per-guest lines above keep the exact §8 format. Written in words (not "| STATUS |")
  // so anything that totals the per-guest lines can't count a VIP twice.
  const vips = ordered.filter((g) => g.vip);
  if (vips.length) {
    out.push("", "VIP guests:");
    for (const g of vips) {
      const a = allocation.get(g.id)!;
      const how = a.status === "ATTENDING" ? `attending, party of ${a.party_size}`
        : a.status === "WAITLISTED" ? "on the waitlist (no seat)"
        : a.status === "DECLINED" ? "not attending"
        : "no reply (escalation email sent)";
      out.push(`- ${g.guest_code} (${g.name}): ${how}`);
    }
  }

  const unclear = ordered.filter((g) => g.outcome_note === "unclear_after_clarification");
  if (lateReplies.length || unclear.length) {
    out.push("", "Notes:");
    for (const l of lateReplies) out.push(`- ${l.guest_code} (${l.name}) replied after the RSVP window closed; the reply was not counted.`);
    for (const g of unclear) out.push(`- ${g.guest_code} (${g.name}) is counted as not attending because their reply was still unclear after a clarification email.`);
  }
  return out.join("\n");
}
