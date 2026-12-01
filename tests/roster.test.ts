import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../lib/clock";
import { ingestRoster } from "../lib/roster/ingest";
import { parseWorkbook } from "../lib/roster/parse";
import { parseVip, validateRoster } from "../lib/roster/validate";
import { MemoryStore } from "../lib/store/memory";

const fx = (n: string) => readFileSync(`tests/fixtures/${n}`);
const check = (n: string) => validateRoster(parseWorkbook(fx(n)));
const errs = (n: string) => { const r = check(n); return r.ok ? [] : r.errors; };
function book(guests: string[][], event: string[][], gName = "Guests", eName = "Event") {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(guests), gName);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(event), eName);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
const EH = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];
const ev = ["EV-09", "X", "5", "h@example.com", "10", "60"];

function mkDeps() {
  const store = new MemoryStore();
  const provider = { name: "fake" as const, send: async () => ({ providerId: "x" }) };
  return { store, provider, clock: new FakeClock(), fromEmail: "from@x.com", inboundDomain: "in.x.com" };
}

describe("validate", () => {
  it("valid file", () => {
    const r = check("valid.xlsx");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.guests).toHaveLength(10);
      expect(r.guests.filter((g) => g.vip)).toHaveLength(2);
      expect(r.event.event_code).toBe("EV-01");
      expect(r.guests[3].sheet_order).toBe(3);
    }
  });
  it("missing sheet", () => expect(errs("missing-sheet.xlsx")).toEqual(['Sheet "Event" is missing.']));
  it("empty guests", () => expect(errs("empty-guests.xlsx")).toEqual(["The guest list is empty."]));
  it("no email", () => expect(errs("no-email.xlsx")).toEqual(["Guest G002 has no email address."]));
  it("no host returns null hostEmail", () => {
    const r = check("no-host.xlsx");
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.errors).toEqual(["The event has no host email."]); expect(r.hostEmail).toBeNull(); }
  });
  it("collects every error", () => {
    const r = check("bad-values.xlsx");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.hostEmail).toBe("host@example.com");
    expect(r.errors).toEqual(expect.arrayContaining([
      "The event has no event ID.",
      "Venue capacity must be a whole number above 0.",
      "RSVP window must be a whole number of minutes above 0.",
      'Guest G004 has an invalid email: "abc@".',
      'Guest G010 has an unclear VIP value: "maybe".',
      "Guest ID G001 appears twice.",
      "Email a@example.com appears twice.",
    ]));
  });
  it("reminder gap error", () => {
    const e = [...ev]; e[4] = "0";
    const r = validateRoster(parseWorkbook(book([["guest_id", "name", "email", "vip"], ["G1", "A", "a@x.com", ""]], [EH, e])));
    expect(r.ok === false && r.errors).toEqual(["Reminder gap must be a whole number of minutes above 0."]);
  });
  it("invalid host and guest with no id", () => {
    const e = [...ev]; e[3] = "nope";
    const r = validateRoster(parseWorkbook(book([["guest_id", "name", "email", "vip"], ["", "A", "a@x.com", ""]], [EH, e])));
    expect(r.ok === false && r.errors).toEqual(['The event has an invalid host email: "nope".', "Guest on row 2 has no guest ID."]);
  });
  it("event must have exactly one row", () => {
    const g = [["guest_id", "name", "email", "vip"], ["G1", "A", "a@x.com", ""]];
    expect(validateRoster(parseWorkbook(book(g, [EH, ev, ev]))).ok).toBe(false);
    const r = validateRoster(parseWorkbook(book(g, [EH])));
    expect(r.ok === false && r.errors).toEqual(["The Event sheet must have exactly one row."]);
  });
  it("header and sheet-name normalisation, trimming", () => {
    const g = [[" GUEST_ID ", "Name", "E mail".replace(" ", ""), "VIP"], [" G1 ", " A ", " a@x.com ", " yes "]];
    const e = [["Event ID", "event name", "Venue Capacity", "HOST_EMAIL", "reminder gap minutes", "RSVP_Window_Minutes"], [" EV-09 ", "X", " 5 ", " h@example.com ", "10", "60"]];
    const r = validateRoster(parseWorkbook(book(g, e, " guests ", "EVENT")));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.guests[0]).toMatchObject({ guest_code: "G1", name: "A", email: "a@x.com", vip: true }); expect(r.event.venue_capacity).toBe(5); }
  });
  it("vip parsing", () => {
    for (const t of ["TRUE", "y", "Yes", "1", "true"]) expect(parseVip(t)).toBe(true);
    for (const f of ["FALSE", "N", "no", "0", ""]) expect(parseVip(f)).toBe(false);
    expect(parseVip("maybe")).toBeNull();
  });
  it("rejects a window over 120 minutes; 120 is allowed", () => {
    const e = [...ev]; e[5] = "180";
    const r = validateRoster(parseWorkbook(book([["guest_id", "name", "email", "vip"], ["G1", "A", "a@x.com", ""]], [EH, e])));
    expect(r.ok === false && r.errors).toEqual(["The RSVP window must be 120 minutes or less (it is 180), so the final headcount reaches you within two hours."]);
    e[5] = "120";
    const r2 = validateRoster(parseWorkbook(book([["guest_id", "name", "email", "vip"], ["G1", "A", "a@x.com", ""]], [EH, e])));
    expect(r2.ok && r2.warnings).toEqual([]);
  });
  it("garbage file", () => {
    const r = validateRoster(parseWorkbook(Buffer.from("not a workbook at all")));
    expect(r.ok === false && r.errors).toEqual(["The file could not be read as an Excel workbook."]);
  });
});

describe("ingest", () => {
  it("invalid file with host: one file_error, no guests", async () => {
    const d = mkDeps();
    const r = await ingestRoster(d, fx("no-email.xlsx"));
    expect(r.ok).toBe(false);
    expect(r.showOnPage).toBe(false);
    const msgs = await d.store.listMessages();
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ kind: "file_error", to_email: "host@example.com" });
    expect(msgs[0].subject.startsWith("[EV-01]")).toBe(true);
    expect(await d.store.listEvents()).toHaveLength(0);
    // re-upload of same file is idempotent
    await ingestRoster(d, fx("no-email.xlsx"));
    expect(await d.store.listMessages()).toHaveLength(1);
  });
  it("UNKNOWN prefix when event id missing", async () => {
    const d = mkDeps();
    await ingestRoster(d, fx("bad-values.xlsx"));
    const msgs = await d.store.listMessages();
    expect(msgs).toHaveLength(1);
    expect(msgs[0].subject.startsWith("[UNKNOWN]")).toBe(true);
  });
  it("no host: nothing sent, shown on page", async () => {
    const d = mkDeps();
    const r = await ingestRoster(d, fx("no-host.xlsx"));
    expect(r.showOnPage).toBe(true);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(await d.store.listMessages()).toHaveLength(0);
    expect(await d.store.listEvents()).toHaveLength(0);
  });
  it("valid: creates event and guests, sends nothing", async () => {
    const d = mkDeps();
    const r = await ingestRoster(d, fx("valid.xlsx"));
    expect(r.ok).toBe(true);
    const e = (await d.store.getEvent(r.eventId!))!;
    expect(e.closes_at.getTime() - e.t0.getTime()).toBe(60 * 60_000);
    expect(e.closed_at).toBeNull();
    const gs = await d.store.listGuests(e.id);
    expect(gs).toHaveLength(10);
    expect(gs.every((g) => g.state === "PENDING" && g.reply_token.length === 32)).toBe(true);
    expect(new Set(gs.map((g) => g.reply_token)).size).toBe(10);
    expect(await d.store.listMessages()).toHaveLength(0);
  });
  it("duplicate event code rejected", async () => {
    const d = mkDeps();
    await ingestRoster(d, fx("valid.xlsx"));
    const r = await ingestRoster(d, fx("valid.xlsx"));
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual(["Event EV-01 already exists."]);
    expect(await d.store.listEvents()).toHaveLength(1);
    expect(await d.store.listMessages()).toHaveLength(1);
  });
});
