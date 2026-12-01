import * as XLSX from "xlsx";
import { mkdirSync, writeFileSync } from "node:fs";

const dir = "tests/fixtures";
mkdirSync(dir, { recursive: true });
type Row = (string | number)[];
const GH: Row = ["guest_id", "name", "email", "vip"];
const EH: Row = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];
const goodEvent: Row = ["EV-01", "Spring Dinner", 8, "host@example.com", 10, 60];

function write(name: string, sheets: Record<string, Row[]>) {
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n);
  writeFileSync(`${dir}/${name}`, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}
const guests = (n: number, vips: number[] = []): Row[] =>
  Array.from({ length: n }, (_, i) => [`G${String(i + 1).padStart(3, "0")}`, `Guest ${i + 1}`, `guest${i + 1}@example.com`, vips.includes(i + 1) ? "TRUE" : "FALSE"]);

write("valid.xlsx", { Guests: [GH, ...guests(10, [1, 2])], Event: [EH, goodEvent] });
write("missing-sheet.xlsx", { Guests: [GH, ...guests(3)] });
write("empty-guests.xlsx", { Guests: [GH], Event: [EH, goodEvent] });
write("no-email.xlsx", { Guests: [GH, ["G001", "A", "a@example.com", "no"], ["G002", "B", "", "no"]], Event: [EH, goodEvent] });
write("no-host.xlsx", { Guests: [GH, ...guests(3)], Event: [EH, ["EV-02", "Dinner", 8, "", 10, 60]] });
write("bad-values.xlsx", {
  Guests: [GH, ["G001", "A", "a@example.com", "no"], ["G001", "B", "b@example.com", "no"], ["G003", "C", "a@example.com", "no"],
    ["G004", "D", "abc@", "no"], ["G010", "E", "e@example.com", "maybe"]],
  Event: [EH, ["", "Dinner", 0, "host@example.com", 10, -5]],
});
