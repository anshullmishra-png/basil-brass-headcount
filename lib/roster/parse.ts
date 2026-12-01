/** One job: Excel bytes -> raw (text) guest rows and event row. Never throws. */
import * as XLSX from "xlsx";

export interface RawGuest { row: number; guest_id: string; name: string; email: string; vip: string }
export interface RawEvent { event_id: string; event_name: string; venue_capacity: string; host_email: string; reminder_gap_minutes: string; rsvp_window_minutes: string }
export interface ParsedWorkbook {
  guests: RawGuest[]; event: RawEvent | null; eventRows: number; missingSheets: string[]; error?: string;
}
export const UNREADABLE = "The file could not be read as an Excel workbook.";

const norm = (s: string) => s.toLowerCase().replace(/[\s_]+/g, "");
const cell = (v: unknown) => (v == null ? "" : String(v).trim());

function readSheet(wb: XLSX.WorkBook, name: string): string[][] | null {
  const real = wb.SheetNames.find((n) => norm(n) === norm(name));
  if (!real) return null;
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[real], { header: 1, raw: false, defval: "", blankrows: false });
  return rows.map((r) => r.map(cell));
}

function toObjects(rows: string[][], keys: string[]): { row: number; v: Record<string, string> }[] {
  if (rows.length === 0) return [];
  const header = rows[0].map(norm);
  const idx = keys.map((k) => header.indexOf(norm(k)));
  const out: { row: number; v: Record<string, string> }[] = [];
  rows.slice(1).forEach((r, i) => {
    if (r.every((c) => c === "")) return;
    const v: Record<string, string> = {};
    keys.forEach((k, j) => (v[k] = idx[j] >= 0 ? r[idx[j]] ?? "" : ""));
    out.push({ row: i + 2, v });
  });
  return out;
}

export function parseWorkbook(buf: ArrayBuffer | Buffer): ParsedWorkbook {
  try {
    const data = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf;
    const magic = Buffer.from(data.subarray(0, 2)).toString("hex");
    if (magic !== "504b" && magic !== "d0cf") throw new Error("not a workbook"); // xlsx (zip) or legacy xls only
    const wb = XLSX.read(data, { type: "buffer" });
    const missingSheets: string[] = [];
    const g = readSheet(wb, "Guests");
    const e = readSheet(wb, "Event");
    if (!g) missingSheets.push("Guests");
    if (!e) missingSheets.push("Event");
    const guests = g ? toObjects(g, ["guest_id", "name", "email", "vip"]).map((o) => ({ row: o.row, ...o.v }) as RawGuest) : [];
    const evRows = e ? toObjects(e, ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]) : [];
    const event = evRows.length > 0 ? (evRows[0].v as unknown as RawEvent) : null;
    return { guests, event, eventRows: evRows.length, missingSheets };
  } catch {
    return { guests: [], event: null, eventRows: 0, missingSheets: [], error: UNREADABLE };
  }
}
