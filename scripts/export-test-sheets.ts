/**
 * One job: write every guest-list sheet the tests upload as a real .xlsx (docs/testing/sheets/), plus a catalogue workbook
 * listing what each sheet tests, the expected result, and the ACTUAL result from running it through the real parser and
 * validator. Run: npx tsx scripts/export-test-sheets.ts
 */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { parseWorkbook } from "../lib/roster/parse";
import { validateRoster } from "../lib/roster/validate";
import { guestRows, roster, type RosterOpts } from "../tests/support";

const OUT = "docs/testing/sheets";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

type Expect = "ACCEPTED" | "ACCEPTED + WARNING" | "REJECTED (host emailed)" | "REJECTED (shown on page)";
interface Case { id: string; file: string; group: string; technique: string; tests: string; expect: Expect; usedIn: string; opts?: RosterOpts; fixture?: string; raw?: Buffer }

const EH = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];
const ev = (o: Partial<Record<"code" | "name" | "cap" | "host" | "gap" | "win", string | number>> = {}) =>
  [[o.code ?? "EV-01", o.name ?? "Test Dinner", o.cap ?? 10, o.host ?? "host@example.com", o.gap ?? 20, o.win ?? 90]];

const CASES: Case[] = [
  // ---- Valid sheets (equivalence class: valid input) ----
  { id: "S01", file: "S01-valid-10-guests-2-vips.xlsx", group: "Valid", technique: "Equivalence class (valid)", tests: "Typical clean list: 10 guests, G001 and G002 are VIPs, capacity 8", expect: "ACCEPTED", usedIn: "roster.test.ts", fixture: "valid.xlsx" },
  { id: "S02", file: "S02-official-input-template.xlsx", group: "Valid", technique: "Real-world sample", tests: "The downloadable Basil & Brass template, exactly as a host gets it", expect: "ACCEPTED", usedIn: "template.test.ts", fixture: "template.xlsx" },
  { id: "S03", file: "S03-single-guest.xlsx", group: "Valid", technique: "Boundary value (minimum guests = 1)", tests: "Smallest possible guest list", expect: "ACCEPTED", usedIn: "edge-cases.unit.test.ts, acceptance", opts: { guests: 1 } },
  { id: "S04", file: "S04-capacity-1.xlsx", group: "Valid", technique: "Boundary value (minimum capacity = 1)", tests: "Smallest valid venue", expect: "ACCEPTED", usedIn: "edge-cases.unit.test.ts", opts: { capacity: 1 } },
  { id: "S05", file: "S05-window-120-minutes.xlsx", group: "Valid", technique: "Boundary value (limit, on the line)", tests: "RSVP window exactly 120 min: accepted", expect: "ACCEPTED", usedIn: "edge-cases.unit.test.ts", opts: { window: 120 } },
  { id: "S06", file: "S06-window-121-minutes.xlsx", group: "Invalid", technique: "Boundary value (limit, just over)", tests: "RSVP window 121 min: rejected (final headcount must arrive within two hours)", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { window: 121 } },
  { id: "S07", file: "S07-fractional-minutes.xlsx", group: "Invalid", technique: "Equivalence class (decimals)", tests: "Reminder gap 0.5 min, window 1.5 min: rejected, minutes must be whole numbers", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { gap: 0.5, window: 1.5 } },
  { id: "S08", file: "S08-blank-row-in-middle.xlsx", group: "Valid", technique: "Edge case (messy data)", tests: "Empty row between G001 and G002 is skipped", expect: "ACCEPTED", usedIn: "edge-cases.unit.test.ts", opts: { guestRows: [["G001", "A", "a@example.com", "no"], ["", "", "", ""], ["G002", "B", "b@example.com", "no"]] } },
  { id: "S09", file: "S09-guest-without-name.xlsx", group: "Valid", technique: "Edge case (optional field empty)", tests: "Name is optional; only ID, email and VIP are required", expect: "ACCEPTED", usedIn: "edge-cases.unit.test.ts", opts: { guestRows: [["G001", "", "a@example.com", "no"]] } },
  { id: "S10", file: "S10-event-name-blank.xlsx", group: "Invalid", technique: "Equivalence class (required field)", tests: "Blank event name: rejected and the host is told", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { eventRows: ev({ code: "EV-09", name: "", cap: 5, gap: 10, win: 60 }) } },
  { id: "S11", file: "S11-vip-value-variants.xlsx", group: "Valid", technique: "Equivalence classes (all accepted VIP spellings)", tests: "VIP written as TRUE, yes, Y, 1, false, N, 0 and blank", expect: "ACCEPTED", usedIn: "edge-cases.unit.test.ts (parseVip)",
    opts: { guestRows: ["TRUE", " yes ", "Y", "1", "false", "N", "0", ""].map((v, i) => [`G00${i + 1}`, `Guest ${i + 1}`, `g${i + 1}@example.com`, v]) } },
  { id: "S12", file: "S12-headers-in-different-case.xlsx", group: "Valid", technique: "Edge case (formatting)", tests: "Sheet names 'guests'/'EVENT', headers 'Guest ID', ' EMAIL ', 'VIP' with spaces and capitals",
    expect: "ACCEPTED", usedIn: "roster.test.ts", opts: { sheets: { guests: [["Guest ID", "Name", " EMAIL ", "VIP"], ...guestRows(3)], EVENT: [["Event ID", "Event Name", "Venue Capacity", "Host Email", "Reminder Gap Minutes", "RSVP Window Minutes"], ...ev()] } } },
  { id: "S13", file: "S13-2000-guests.xlsx", group: "Valid", technique: "Performance / volume", tests: "2,000 guests, 3 VIPs (under the 2 MB upload limit)", expect: "ACCEPTED", usedIn: "load.perf.test.ts", opts: { guests: 2000, vips: [1, 2, 3] } },

  // ---- Invalid sheets (equivalence class: invalid input) ----
  { id: "S20", file: "S20-missing-event-sheet.xlsx", group: "Invalid", technique: "Equivalence class (structure)", tests: "Only the Guests sheet; no Event sheet (so no host email)", expect: "REJECTED (shown on page)", usedIn: "roster.test.ts", fixture: "missing-sheet.xlsx" },
  { id: "S21", file: "S21-empty-guest-list.xlsx", group: "Invalid", technique: "Boundary value (0 guests)", tests: "Header row only, no guests", expect: "REJECTED (host emailed)", usedIn: "roster.test.ts", fixture: "empty-guests.xlsx" },
  { id: "S22", file: "S22-guest-missing-email.xlsx", group: "Invalid", technique: "Equivalence class (required field)", tests: "G002 has no email", expect: "REJECTED (host emailed)", usedIn: "roster.test.ts", fixture: "no-email.xlsx" },
  { id: "S23", file: "S23-no-host-email.xlsx", group: "Invalid", technique: "Equivalence class (required field)", tests: "Event has no host email, so errors can only be shown on the page", expect: "REJECTED (shown on page)", usedIn: "roster.test.ts, functional", fixture: "no-host.xlsx" },
  { id: "S24", file: "S24-many-bad-values.xlsx", group: "Invalid", technique: "Error guessing (all errors at once)", tests: "Duplicate ID, duplicate email, bad email 'abc@', VIP 'maybe', no event ID, capacity 0, window -5", expect: "REJECTED (host emailed)", usedIn: "roster.test.ts", fixture: "bad-values.xlsx" },
  { id: "S25", file: "S25-capacity-0.xlsx", group: "Invalid", technique: "Boundary value (capacity just below minimum)", tests: "Capacity 0", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts, functional", opts: { capacity: 0 } },
  { id: "S26", file: "S26-capacity-negative.xlsx", group: "Invalid", technique: "Equivalence class (negative)", tests: "Capacity -3", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { capacity: -3 } },
  { id: "S27", file: "S27-capacity-decimal.xlsx", group: "Invalid", technique: "Equivalence class (not a whole number)", tests: "Capacity 10.5", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { capacity: "10.5" } },
  { id: "S28", file: "S28-capacity-text.xlsx", group: "Invalid", technique: "Equivalence class (wrong type)", tests: "Capacity 'ten'", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { capacity: "ten" } },
  { id: "S29", file: "S29-capacity-blank.xlsx", group: "Invalid", technique: "Equivalence class (missing)", tests: "Capacity left empty", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { capacity: "" } },
  { id: "S30", file: "S30-reminder-gap-0.xlsx", group: "Invalid", technique: "Boundary value (gap = 0)", tests: "Reminder gap 0 minutes", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { gap: 0 } },
  { id: "S31", file: "S31-reminder-gap-text.xlsx", group: "Invalid", technique: "Equivalence class (wrong type)", tests: "Reminder gap 'x'", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { gap: "x" } },
  { id: "S32", file: "S32-duplicate-email-different-case.xlsx", group: "Invalid", technique: "Edge case (case-insensitive duplicate)", tests: "Same@Example.com and same@example.com", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts", opts: { guestRows: [["G001", "A", "Same@Example.com", "no"], ["G002", "B", "same@example.com", "no"]] } },
  { id: "S33", file: "S33-unclear-vip-values.xlsx", group: "Invalid", technique: "Equivalence class (invalid VIP spellings)", tests: "VIP written as maybe, 2, vip, yes!", expect: "REJECTED (host emailed)", usedIn: "edge-cases.unit.test.ts (parseVip)", opts: { guestRows: ["maybe", "2", "vip", "yes!"].map((v, i) => [`G00${i + 1}`, `Guest ${i + 1}`, `g${i + 1}@example.com`, v]) } },
  { id: "S34", file: "S34-hr2-several-errors.xlsx", group: "Invalid", technique: "Acceptance (HR-2: bad file sends nothing)", tests: "Capacity 0, gap -1, duplicate ID, bad email, VIP 'maybe'", expect: "REJECTED (host emailed)", usedIn: "requirements.acceptance.test.ts", opts: { capacity: 0, gap: -1, guestRows: [["G001", "A", "a@example.com", "maybe"], ["G001", "B", "bad@", "no"]] } },
  { id: "S35", file: "S35-two-event-rows.xlsx", group: "Invalid", technique: "Equivalence class (structure)", tests: "Event sheet has two rows", expect: "REJECTED (host emailed)", usedIn: "roster.test.ts", opts: { eventRows: [...ev(), ...ev({ code: "EV-02" })] } },
  { id: "S36", file: "S36-csv-renamed-to-xlsx.xlsx", group: "Invalid", technique: "Error guessing (wrong file type)", tests: "A CSV file renamed to .xlsx", expect: "REJECTED (shown on page)", usedIn: "edge-cases.unit.test.ts", raw: Buffer.from("guest_id,name,email,vip\nG001,A,a@example.com,no\n") },
  { id: "S37", file: "S37-2000-rows-all-errors.xlsx", group: "Invalid", technique: "Performance / volume (errors)", tests: "2,000 rows, every one with the same ID, a bad email and VIP 'maybe'", expect: "REJECTED (host emailed)", usedIn: "load.perf.test.ts",
    opts: { guestRows: Array.from({ length: 2000 }, (_, i) => ["G001", `N${i}`, `bad-email-${i}`, "maybe"]) } },

  // ---- Scenario sheets: valid lists used to run a whole event (acceptance / integration) ----
  { id: "S40", file: "S40-hr7-capacity-7-six-couples.xlsx", group: "Scenario", technique: "Acceptance (HR-7 capacity incl. plus-ones)", tests: "6 guests each bring +1, capacity 7: only 3 couples fit", expect: "ACCEPTED", usedIn: "requirements.acceptance.test.ts", opts: { guests: 6, capacity: 7 } },
  { id: "S41", file: "S41-hr8-vip-first.xlsx", group: "Scenario", technique: "Acceptance (HR-8 VIPs first)", tests: "3 guests, G003 is VIP, capacity 2: late VIP still gets a seat", expect: "ACCEPTED", usedIn: "requirements.acceptance.test.ts", opts: { guests: 3, vips: [3], capacity: 2 } },
  { id: "S42", file: "S42-hr9-two-silent-vips.xlsx", group: "Scenario", technique: "Acceptance (HR-9 escalations)", tests: "G001 and G002 are VIPs who never reply: 2 escalation emails", expect: "ACCEPTED", usedIn: "requirements.acceptance.test.ts", opts: { guests: 3, vips: [1, 2] } },
  { id: "S43", file: "S43-final-email-output.xlsx", group: "Scenario", technique: "Acceptance (the Final headcount email)", tests: "5 guests, capacity 4: attending, declined, waitlisted and no-reply all appear in the email", expect: "ACCEPTED", usedIn: "requirements.acceptance.test.ts", opts: { guests: 5, capacity: 4 } },
  { id: "S44", file: "S44-same-person-event-1.xlsx", group: "Scenario", technique: "Integration (two events at once)", tests: "EV-01 with Asha; paired with S45", expect: "ACCEPTED", usedIn: "edge-cases.integration.test.ts", opts: { code: "EV-01", guestRows: [["G001", "Asha", "asha@example.com", "no"]] } },
  { id: "S45", file: "S45-same-person-event-2.xlsx", group: "Scenario", technique: "Integration (two events at once)", tests: "EV-02 with the same Asha: her replies must not cross events", expect: "ACCEPTED", usedIn: "edge-cases.integration.test.ts", opts: { code: "EV-02", guestRows: [["G001", "Asha", "asha@example.com", "no"]] } },
  { id: "S46", file: "S46-end-to-end-ev07-60-guests.xlsx", group: "Scenario", technique: "End-to-end (full simulated event)", tests: "EV-07 Autumn Gala: 60 guests, G001-G006 VIPs, capacity 50, gap 20, window 90", expect: "ACCEPTED", usedIn: "e2e.simulation.test.ts",
    opts: { code: "EV-07", guestRows: guestRows(60, [1, 2, 3, 4, 5, 6]), eventRows: ev({ code: "EV-07", name: "Autumn Gala", cap: 50, gap: 20, win: 90 }) } },
];

const index: (string | number)[][] = [["ID", "File", "Group", "Design technique", "What it tests", "Guests in sheet", "Expected", "Actual (real validator)", "Errors / warnings the host sees", "Match?", "Used in"]];
for (const c of CASES) {
  const buf = c.fixture ? readFileSync(`tests/fixtures/${c.fixture}`) : c.raw ?? roster(c.opts);
  if (c.fixture) copyFileSync(`tests/fixtures/${c.fixture}`, `${OUT}/${c.file}`); else writeFileSync(`${OUT}/${c.file}`, buf);
  const p = parseWorkbook(buf);
  const v = validateRoster(p);
  const actual: Expect = v.ok ? (v.warnings.length ? "ACCEPTED + WARNING" : "ACCEPTED") : v.hostEmail ? "REJECTED (host emailed)" : "REJECTED (shown on page)";
  const msgs = v.ok ? v.warnings : v.errors;
  const shown = msgs.length > 6 ? [...msgs.slice(0, 6), `... and ${msgs.length - 6} more`] : msgs;
  index.push([c.id, c.file, c.group, c.technique, c.tests, p.guests.length, c.expect, actual, shown.join("\n") || "-", actual === c.expect ? "✅" : "❌", c.usedIn]);
}

const wb = XLSX.utils.book_new();
const sheet = XLSX.utils.aoa_to_sheet(index);
sheet["!cols"] = [6, 40, 9, 38, 60, 8, 24, 24, 70, 7, 34].map((w) => ({ wch: w }));
XLSX.utils.book_append_sheet(wb, sheet, "Test sheets");
writeFileSync(`${OUT}/00-test-sheets-catalogue.xlsx`, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

const bad = index.slice(1).filter((r) => r[9] !== "✅");
console.log(`${CASES.length} sheets written to ${OUT}/ (+ 00-test-sheets-catalogue.xlsx). Mismatches: ${bad.length}`);
for (const r of index.slice(1)) console.log(`${r[0]} ${String(r[9])} ${String(r[7]).padEnd(25)} ${r[4]}`);
