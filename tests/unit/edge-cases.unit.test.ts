/**
 * UNIT TESTS (edge cases): single pure functions in isolation, at their boundaries. Complements the existing unit files
 * (allocate, applyReading, contact, reader, report.golden, roster, send).
 */
import { describe, expect, it } from "vitest";
import { allocate } from "@/lib/allocate/allocate";
import { withPrefix } from "@/lib/email/send";
import { cleanReply, HEDGE, isAutoReply } from "@/lib/reader/clean";
import { postProcess } from "@/lib/reader/readReply";
import { finalReport } from "@/lib/report/finalReport";
import { canEmail } from "@/lib/rules/contact";
import { parseWorkbook } from "@/lib/roster/parse";
import { parseVip, validateRoster } from "@/lib/roster/validate";
import { makeEvent, makeGuest } from "../helpers";
import { roster } from "../support";

const validate = (o: Parameters<typeof roster>[0]) => validateRoster(parseWorkbook(roster(o)));
const errorsOf = (o: Parameters<typeof roster>[0]) => { const v = validate(o); return v.ok ? [] : v.errors; };

describe("parseVip", () => {
  it.each([["TRUE", true], [" yes ", true], ["Y", true], ["1", true], ["false", false], ["N", false], ["0", false], ["", false], ["   ", false]])(
    "%j -> %s", (v, want) => expect(parseVip(v as string)).toBe(want));
  it.each(["maybe", "2", "vip", "yes!", "t"])("edge: %j is unclear (null)", (v) => expect(parseVip(v)).toBeNull());
});

describe("validateRoster boundaries", () => {
  it("capacity 1 is the smallest valid venue", () => expect(validate({ capacity: 1 }).ok).toBe(true));
  it.each([[0], [-3], ["10.5"], ["ten"], [""]])("edge: capacity %j is rejected", (c) =>
    expect(errorsOf({ capacity: c })).toContain("Venue capacity must be a whole number above 0."));
  it.each([[0], [-1], ["x"], [""]])("edge: reminder gap %j is rejected", (g) =>
    expect(errorsOf({ gap: g })).toContain("Reminder gap must be a whole number of minutes above 0."));
  it("edge: fractional minutes are rejected (minutes are stored as whole numbers)", () => {
    expect(errorsOf({ gap: 0.5 })).toContain("Reminder gap must be a whole number of minutes above 0.");
    expect(errorsOf({ window: 1.5 })).toContain("RSVP window must be a whole number of minutes above 0.");
  });
  it("edge: a 120-minute window is accepted; 121 is rejected (final headcount must arrive within two hours)", () => {
    expect(validate({ window: 120 }).ok).toBe(true);
    expect(errorsOf({ window: 121 })).toEqual(["The RSVP window must be 120 minutes or less (it is 121), so the final headcount reaches you within two hours."]);
  });
  it("edge: duplicate emails are caught regardless of letter case", () => {
    expect(errorsOf({ guestRows: [["G001", "A", "Same@Example.com", "no"], ["G002", "B", "same@example.com", "no"]] })).toContain("Email Same@Example.com appears twice.");
  });
  it("edge: a blank row in the middle of the guest list is skipped, not an error", () => {
    const v = validate({ guestRows: [["G001", "A", "a@example.com", "no"], ["", "", "", ""], ["G002", "B", "b@example.com", "no"]] });
    expect(v.ok && v.guests.map((g) => g.guest_code)).toEqual(["G001", "G002"]);
  });
  it("edge: a single guest is a valid list", () => expect(validate({ guests: 1 }).ok).toBe(true));
  it("edge: missing guest name is allowed (only id, email, vip are required)", () =>
    expect(validate({ guestRows: [["G001", "", "a@example.com", "no"]] }).ok).toBe(true));
  it("edge: a blank event name is rejected and the host is told (guests would otherwise see a bare event ID)", () => {
    const v = validate({ eventRows: [["EV-09", "", 5, "host@example.com", 10, 60]] });
    expect(v.ok === false && v.errors).toEqual(["The event has no event name."]);
    expect(v.ok === false && v.hostEmail).toBe("host@example.com");
  });
});

describe("parseWorkbook", () => {
  it.each([["empty buffer", Buffer.alloc(0)], ["a PDF", Buffer.from("%PDF-1.4 ...")], ["a CSV", Buffer.from("guest_id,name\nG001,A")], ["random bytes", Buffer.from([0x50, 0x4b, 1, 2, 3])]])(
    "edge: %s is unreadable, never a crash", (_, buf) => expect(parseWorkbook(buf).error).toBe("The file could not be read as an Excel workbook."));
});

describe("allocate boundaries", () => {
  const t = (m: number) => new Date(Date.UTC(2026, 0, 1, 10, m));
  it("edge: identical reply times keep sheet order (stable)", () => {
    const gs = [makeGuest({ state: "YES", replied_at: t(5) }), makeGuest({ state: "YES", replied_at: t(5) })];
    const a = allocate(gs, 1);
    expect(gs.map((g) => a.get(g.id)!.status)).toEqual(["ATTENDING", "WAITLISTED"]);
  });
  it("edge: an empty guest list allocates nothing", () => expect(allocate([], 10).size).toBe(0));
  it("edge: a VIP who said yes but doesn't fit is waitlisted like anyone else", () => {
    const vip = makeGuest({ vip: true, state: "YES", plus_ones: 3, replied_at: t(1) });
    expect(allocate([vip], 2).get(vip.id)).toEqual({ status: "WAITLISTED", party_size: 0 });
  });
});

describe("finalReport formatting", () => {
  it("edge: dietary counts tie -> alphabetical; plus-one diets counted", () => {
    const a = makeGuest({ sheet_order: 1, state: "YES", dietary: ["vegan"], plus_one_dietary: ["jain"], plus_ones: 1 });
    const b = makeGuest({ sheet_order: 2, state: "YES", dietary: ["halal"] });
    const alloc = new Map([[a.id, { status: "ATTENDING" as const, party_size: 2 }], [b.id, { status: "ATTENDING" as const, party_size: 1 }]]);
    expect(finalReport({ guests: [b, a], allocation: alloc, lateReplies: [] }).split("\n").slice(-3)).toEqual(["halal: 1", "jain: 1", "vegan: 1"]);
  });
});

describe("withPrefix", () => {
  it("edge: no event code -> [UNKNOWN]; already prefixed -> unchanged; different event prefix is still added", () => {
    expect(withPrefix(null, "Hi")).toBe("[UNKNOWN] Hi");
    expect(withPrefix("EV-01", "[EV-01] Hi")).toBe("[EV-01] Hi");
    expect(withPrefix("EV-01", "[EV-02] Hi")).toBe("[EV-01] [EV-02] Hi");
  });
});

describe("canEmail time boundaries", () => {
  const ev = makeEvent({ reminder_gap_minutes: 60 });
  const at = (m: number) => new Date(+ev.t0 + m * 60_000);
  it("edge: reminder 1 is not due one minute before the gap, is due exactly at it", () => {
    const g = makeGuest({ state: "INVITED" });
    expect(canEmail(ev, g, "reminder", at(59)).ok).toBe(false);
    expect(canEmail(ev, g, "reminder", at(60)).ok).toBe(true);
  });
  it("edge: nothing but waitlist can be sent exactly at closes_at", () => {
    const g = makeGuest({ state: "INVITED" });
    expect(canEmail(ev, g, "reminder", ev.closes_at).ok).toBe(false);
    expect(canEmail(ev, makeGuest(), "invite", ev.closes_at).ok).toBe(false);
  });
});

describe("reply cleaning and auto-reply detection", () => {
  it("edge: empty and whitespace-only replies clean to empty", () => {
    expect(cleanReply("")).toBe("");
    expect(cleanReply("  \n \r\n ")).toBe("");
  });
  it("edge: a reply that is only quoted history cleans to empty", () => expect(cleanReply("> yes\n> plus one")).toBe(""));
  it.each([
    ["Auto-Submitted header", "Re: hi", "thanks", { "Auto-Submitted": "auto-replied" }, true],
    ["Auto-Submitted: no", "Re: hi", "yes", { "Auto-Submitted": "no" }, false],
    ["Precedence auto_reply", "Re", "x", { Precedence: "auto_reply" }, true],
    ["out of office text", "Re", "I am out of the office until Monday", {}, true],
    ["a normal yes", "Re: invitation", "Yes, see you there", {}, false],
  ])("edge: %s", (_, s, b, h, want) => expect(isAutoReply(s, b, h)).toBe(want));
  it("edge: hedge words are matched as whole words only", () => {
    expect(HEDGE.test("I might come")).toBe(true);
    expect(HEDGE.test("mighty fine, yes")).toBe(false);
  });
  it("edge: the model saying yes to a hedged reply is overridden to unclear", () => {
    const r = postProcess({ attendance: "yes", plus_ones: 0, dietary: [], plus_one_dietary: [], opt_out: false, confidence: 0.99, evidence: "" }, "probably yes");
    expect(r.attendance).toBe("unclear");
  });
});
