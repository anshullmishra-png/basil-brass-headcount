#!/usr/bin/env node
/**
 * Post-deploy SMOKE TEST against a running app. Sends only requests that change nothing:
 * page loads and calls with no credentials, which must be refused. Never sends a secret, never creates data, never emails.
 *
 *   node scripts/smoke.mjs https://basil-brass-headcount-ivory.vercel.app
 *   node scripts/smoke.mjs http://localhost:3000
 */
const base = (process.argv[2] ?? process.env.SMOKE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const checks = [
  ["upload page loads", "GET", "/", (r, t) => r.status === 200 && t.includes("Upload guest list")],
  ["input template is downloadable", "GET", "/BasilBrass_Input_Template.xlsx", (r) => r.status === 200],
  ["rules & learning page loads", "GET", "/dashboard/rules", (r) => r.status === 200],
  ["dashboard loads", "GET", "/dashboard", (r) => r.status === 200],
  ["tick refuses a call with no secret", "POST", "/api/tick", (r) => r.status === 401],
  ["tick refuses a wrong secret", "POST", "/api/tick", (r) => r.status === 401, { authorization: "Bearer not-the-secret" }],
  ["upload refuses an empty form", "POST", "/api/upload", (r) => r.status === 400 || r.status === 401, {}, new FormData()],
  ["Postmark inbound refuses a call with no secret", "POST", "/api/inbound", (r) => r.status === 401, { "content-type": "application/json" }, "{}"],
  ["Resend inbound refuses an unsigned call", "POST", "/api/inbound/resend", (r) => r.status === 401, { "content-type": "application/json" }, "{}"],
  // (No unauthenticated POST to /api/rules/suggest: with no ADMIN_PASSCODE set it would really run the misread finder.)
  ["passcode mode is reported", "GET", "/api/admin-mode", (r, t) => r.status === 200 && /"passcodeRequired":(true|false)/.test(t)],
  ["unknown page is a 404", "GET", "/definitely-not-a-page", (r) => r.status === 404],
];

let failed = 0;
for (const [name, method, path, ok, headers = {}, body] of checks) {
  const t0 = Date.now();
  try {
    const r = await fetch(base + path, { method, headers, body, redirect: "manual" });
    const text = await r.text();
    const pass = ok(r, text);
    if (!pass) failed++;
    console.log(`${pass ? "PASS" : "FAIL"}  ${name}  (${method} ${path} -> ${r.status}, ${Date.now() - t0} ms)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}  (${method} ${path} -> ${e.message})`);
  }
}
console.log(`\n${checks.length - failed}/${checks.length} smoke checks passed against ${base}`);
process.exit(failed ? 1 : 0);
