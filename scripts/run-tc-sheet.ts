/**
 * One job: run the test cases from a Basil & Brass test-case workbook (tests/tc/basil-brass-tc.test.ts) and write a copy
 * of the workbook with Status / Actual Result / Notes filled in.
 *   npx tsx scripts/run-tc-sheet.ts <input.xlsx> [output.xlsx ...]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as XLSX from "xlsx";

const [input, ...outputs] = process.argv.slice(2);
if (!input) throw new Error("usage: run-tc-sheet.ts <input.xlsx> [output.xlsx ...]");
const outs = outputs.length ? outputs : [input.replace(/\.xlsx$/i, "_RESULTS.xlsx")];

const dir = mkdtempSync(path.join(tmpdir(), "tc-"));
const notesFile = path.join(dir, "notes.json"), reportFile = path.join(dir, "vitest.json");
try {
  execFileSync("npx", ["vitest", "run", "tests/tc", "--reporter=json", `--outputFile=${reportFile}`], { env: { ...process.env, TC: "1", TC_OUT: notesFile }, stdio: "ignore" });
} catch { /* failing tests exit non-zero; results are still in the report */ }

const report = JSON.parse(readFileSync(reportFile, "utf8"));
const { live, results } = JSON.parse(readFileSync(notesFile, "utf8")) as { live: boolean; results: Record<string, { actual: string; note?: string }> };
const status = new Map<string, { state: string; failure: string; test: string }>();
for (const file of report.testResults) for (const t of file.assertionResults) {
  const id = /TC-\d{3}/.exec(t.title)?.[0];
  if (id) status.set(id, { state: t.status, failure: (t.failureMessages ?? []).join(" ").split("\n")[0].replace(/\x1b\[[0-9;]*m/g, "").slice(0, 300), test: `tests/tc/basil-brass-tc.test.ts › ${t.title}` });
}

const AI = "AI reply reader not run live";
const wb = XLSX.read(readFileSync(input), { type: "buffer" });
const sheet = wb.Sheets["Test Cases"];
const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: "" });
rows[0] = [...rows[0].slice(0, 6), "Status", "Actual Result", "Notes / follow-up", "AI reply reader", "Automated test", "Executed"];
const when = new Date().toISOString().slice(0, 16).replace("T", " ");
const counts: Record<string, number> = {};
for (const r of rows.slice(1)) {
  const id = String(r[0]);
  const s = status.get(id), res = results[id];
  const usesAI = res?.note?.startsWith(AI) ?? false;
  const note = usesAI ? "" : res?.note ?? "";
  const st = !s ? "Not automated" : s.state === "passed" ? (note ? "Pass (see note)" : "Pass") : s.state === "failed" ? "Fail" : "Blocked";
  counts[st] = (counts[st] ?? 0) + 1;
  const actual = res?.actual ?? (s?.state === "skipped" ? "Not run: needs the live AI reply reader (OPENROUTER_API_KEY is only set on Vercel)." : s?.failure ?? "");
  const failNote = s?.state === "failed" ? `Failed check: ${s.failure}` : "";
  r.length = 6;
  r.push(st, actual, [failNote, note].filter(Boolean).join("\n"), usesAI ? "Stand-in (correct reading for this exact text)" : live && res ? "Live" : "Not used", s?.test ?? "", when);
}
const ws = XLSX.utils.aoa_to_sheet(rows);
ws["!cols"] = [9, 16, 30, 50, 55, 9, 15, 80, 60, 22, 45, 17].map((w) => ({ wch: w }));
wb.Sheets["Test Cases"] = ws;

const notes = XLSX.utils.sheet_to_json<string[]>(wb.Sheets["Notes & Assumptions"], { header: 1, defval: "" });
for (const r of notes) if (r[0] === "Execution status") r[1] = `Run ${when}: ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(", ")}. In-memory store and fake email provider (no real emails, no real database). AI reply reader: ${live ? "live" : "stand-in"}.`;
wb.Sheets["Notes & Assumptions"] = XLSX.utils.aoa_to_sheet(notes);

const summary = [["Status", "Count"], ...Object.entries(counts)];
if (!wb.SheetNames.includes("Run Summary")) wb.SheetNames.splice(0, 0, "Run Summary");
wb.Sheets["Run Summary"] = XLSX.utils.aoa_to_sheet([...summary, [], ["Run at", when], ["AI reply reader", live ? "Live" : "Stand-in (no OPENROUTER_API_KEY locally)"], ["Email", "Fake provider: nothing was sent"], ["Database", "In-memory: nothing was stored"]]);

for (const o of outs) writeFileSync(o, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
console.log(Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(" | "));
for (const r of rows.slice(1)) console.log(`${r[0]}  ${String(r[6]).padEnd(16)} ${r[2]}`);
console.log(`\nWritten: ${outs.join(", ")}`);
