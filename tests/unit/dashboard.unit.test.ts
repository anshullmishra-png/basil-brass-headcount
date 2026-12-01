/** UNIT: dashboard numbers and attention items. */
import { describe, expect, it } from "vitest";
import { asGuestFilter, attentionItems, eventRow, filterCounts, guestRows } from "@/lib/dashboard/summary";
import type { Event, FinalResult, Guest, Message, StoredReading } from "@/lib/types";

const ev = (closed = false) => ({ id: "e1", event_code: "EV-01", name: "Dinner", venue_capacity: 10, closes_at: new Date(), closed_at: closed ? new Date() : null } as Event);
const g = (state: Guest["state"], plus_ones = 0) => ({ state, plus_ones } as Guest);
const msg = (p: Partial<Message>) => ({ direction: "out", matched: true, subject: "", to_email: "a@x.com", ...p } as Message);

describe("eventRow", () => {
  const guests = [g("YES", 2), g("YES"), g("NO"), g("OPT_OUT"), g("CLARIFY_SENT"), g("INVITED"), g("AWAITING")];
  it("open event: seats from replies (guest + plus-ones); every state counted once", () => {
    const r = eventRow(ev(), guests, []);
    expect(r).toMatchObject({ open: true, guests: 7, replied: 5, seats: 4, coming: 2, notComing: 2, unclear: 1, noReply: 2 });
  });
  it("closed event: seats from the final allocation, not the replies", () => {
    const res = [{ status: "ATTENDING", party_size: 3 }, { status: "WAITLISTED", party_size: 2 }] as FinalResult[];
    expect(eventRow(ev(true), guests, res).seats).toBe(3);
  });
  it("edge: no guests", () => { expect(eventRow(ev(), [], [])).toMatchObject({ guests: 0, replied: 0, seats: 0 }); });
});

describe("attentionItems", () => {
  it("lists escalations, undelivered emails and unmatched replies; a failure later delivered is not listed", () => {
    const items = attentionItems(ev(), [
      msg({ kind: "escalation", status: "sent", subject: "[EV-01] VIP G006 never replied" }),
      msg({ kind: "invite", status: "failed", idempotency_key: "k1:failed:1" }),
      msg({ kind: "invite", status: "failed", idempotency_key: "k1:failed:2" }),
      msg({ kind: "invite", status: "failed", idempotency_key: "k2:failed:3" }),
      msg({ kind: "invite", status: "sent", idempotency_key: "k2" }),
      msg({ kind: "send_failure", status: "failed", idempotency_key: "k3:failed:4" }),
      msg({ direction: "in", kind: "reply", matched: false, subject: "Re: invite" }),
    ]);
    expect(items.map((i) => i.kind)).toEqual(["escalation", "delivery", "unmatched"]);
    expect(items[0].title).toBe("VIP G006 never replied");
    expect(items[1].detail).toContain("Failed 2 times");
  });
});

describe("guestRows (filters + misread)", () => {
  const G = (id: string, state: Guest["state"], extra: Partial<Guest> = {}) =>
    ({ id, guest_code: id, name: id, vip: false, state, plus_ones: 0, dietary: [], plus_one_dietary: [], reminders_sent: 0, ...extra } as Guest);
  const guests = [G("G1", "YES", { plus_ones: 1, dietary: ["vegetarian"], plus_one_dietary: ["vegan"] }), G("G2", "CLARIFY_SENT"), G("G3", "INVITED"), G("G4", "NO"), G("G5", "OPT_OUT")];
  const rd = (id: string, guest_id: string, at: number, evidence: string, wrong = false) =>
    ({ id, guest_id, created_at: new Date(at), host_marked_wrong: wrong, reading: { evidence } } as unknown as StoredReading);
  const readings = [rd("r1", "G1", 1, "old reply"), rd("r2", "G1", 2, "Yes, +1", true), rd("r3", "G4", 1, "can't make it")];

  it("each filter shows the right guests; counts match", () => {
    expect(guestRows(guests, readings, "coming").map((g) => g.id)).toEqual(["G1"]);
    expect(guestRows(guests, readings, "waiting").map((g) => g.id)).toEqual(["G2", "G3"]);
    expect(guestRows(guests, readings, "out").map((g) => g.id)).toEqual(["G4", "G5"]);
    expect(filterCounts(guests)).toEqual({ all: 5, coming: 1, waiting: 2, out: 2 });
  });
  it("uses the latest reading per guest, carries its misread flag; no reply -> no button", () => {
    const [g1, , g3] = guestRows(guests, readings, "all");
    expect(g1).toMatchObject({ readingId: "r2", evidence: "Yes, +1", markedWrong: true, party: "2", dietary: "vegetarian, vegan" });
    expect(g3).toMatchObject({ readingId: null, party: "—" });
  });
  it("edge: unknown filter in the URL falls back to all", () => {
    expect(asGuestFilter("nonsense")).toBe("all");
    expect(asGuestFilter(undefined)).toBe("all");
  });
});
