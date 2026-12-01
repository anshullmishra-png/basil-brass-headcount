import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseWorkbook } from "@/lib/roster/parse";
import { validateRoster } from "@/lib/roster/validate";

describe("official Basil & Brass input template", () => {
  it("parses and validates cleanly", () => {
    const v = validateRoster(parseWorkbook(readFileSync("tests/fixtures/template.xlsx")));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.event).toMatchObject({ event_code: "EV-01", name: "Annual Client Dinner", venue_capacity: 60, host_email: "host@example.com", reminder_gap_minutes: 15, rsvp_window_minutes: 45 });
    expect(v.guests[0]).toMatchObject({ guest_code: "G001", name: "Neha Joshi", email: "neha.joshi@example.com", vip: true });
  });
});
