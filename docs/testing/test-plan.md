# Test plan: Basil & Brass Headcount System

Covers every test type in Atlassian's [types of software testing](https://www.atlassian.com/continuous-delivery/software-testing/types-of-software-testing):
unit, integration, functional, end-to-end, acceptance, performance, smoke, and exploratory. Each type below says what it checks,
where it lives, how to run it, and which edge cases it covers.

All suites use an in-memory store, a fake email provider and a fake clock unless noted, so they never touch the real database,
never send real email and never call the LLM.

## Results (2026-12-01)

| Type | Command | Tests | Result |
|---|---|---|---|
| Smoke (local) | `npm run test:smoke` | 11 | ✅ all pass |
| Smoke (live deploy) | `npm run smoke:live -- https://your-app.vercel.app` | 10 checks | Not yet run against your deploy |
| Unit | `npm run test:unit` | 149 | ✅ all pass |
| Integration | `npm run test:integration` | 41 | ✅ all pass |
| Functional | `npm run test:functional` | 45 | ✅ all pass |
| End-to-end | `npm run test:e2e` | 10 | ✅ all pass |
| Acceptance | `npm run test:acceptance` | 21 | ✅ all pass |
| Performance | `npm run test:perf` | 7 | ✅ all pass, every test < 60 ms against budgets of 0.5–5 s |
| Exploratory | `npm run test:explore` | 5 properties × 1,000 random runs | ✅ all pass |
| Everything (default) | `npm test` | 282 | ✅ all pass; `npm run typecheck` clean |

`npm test` runs every suite except performance (`PERF=1`) and the live LLM reader test (`READER_LIVE=1`, costs money).
The Postgres contract test runs only when `DATABASE_URL` is set.

Testing found two real bugs, now fixed (details in [exploratory-charter.md](exploratory-charter.md)):
1. **Resend reply webhook crashed on every genuine reply** (`svix` 2.x `verify()` no longer returns the payload). Fixed in `app/api/inbound/resend/route.ts`.
2. **An email outage at window close lost the Final headcount email for good**, plus any waitlist and escalation emails. Fixed: `lib/close/closeEvent.ts` + `lib/scheduler/tick.ts` retry failed close emails for 24 hours.

## How the test cases are designed

| Technique | What it means here | Example |
|---|---|---|
| Equivalence classes | Split inputs into groups the app should treat the same; test one of each | VIP spellings that mean yes / no / unclear |
| Boundary values | Test exactly on, just below and just above every limit | capacity 0 / 1; window 120 / 121 min; reminder at gap − 1 min / at gap |
| Error guessing | Inputs a real host is likely to get wrong | CSV renamed to .xlsx, duplicate email in another case, blank row |
| Requirement-based (Given/When/Then) | One test per hard rule HR-1…HR-12 and per output | HR-8 VIP first; the Final headcount email text |
| State transitions | A guest's state as replies arrive | unclear → clarification → yes; yes → no → yes; opt-out after yes |
| Fault injection | Make a dependency fail on purpose | email outage at invite time and at window close |
| Property-based / random | Generate hundreds of random inputs and check rules always hold | random event histories, random sheets, random model output |

## Test sheets (the Excel files the tests upload)

All 38 guest-list sheets are exported as real files in [`sheets/`](sheets/), with a catalogue in
`sheets/00-test-sheets-catalogue.xlsx` (what each sheet tests, the design technique, the expected result, and the actual
result from the real validator). Regenerate them with `npx tsx scripts/export-test-sheets.ts`.

- **S01–S13 valid:** typical list, the official template, 1 guest, capacity 1, window 120/121, decimals, blank row, no name, blank event name, every VIP spelling, odd header case, 2,000 guests.
- **S20–S37 invalid:** missing sheet, no guests, missing guest email, no host email, many bad values, capacity 0/−3/10.5/text/blank, gap 0/text, duplicate email in another case, unclear VIP values, several errors at once, two event rows, CSV renamed to .xlsx, 2,000 rows of errors.
- **S40–S46 scenarios:** valid lists used to run a whole event: capacity with plus-ones, VIP first, silent VIPs, the final email, the same person in two events, the 60-guest end-to-end event.

The exploratory suite also generates hundreds of random sheets on every run; those are not saved.

## 1. Unit tests: one function at a time

**Where:** `tests/unit/edge-cases.unit.test.ts`, plus `allocate`, `applyReading`, `contact`, `reader`, `report.golden`, `roster`, `send`, `template` in `tests/`.

| Area | Edge cases |
|---|---|
| VIP parsing | `TRUE`, ` yes `, `Y`, `1`, blank → false; `maybe`, `2`, `vip`, `yes!` → error |
| Roster validation | capacity 1 (min) ok; 0, −3, 10.5, text, blank rejected; gap 0/−1/text rejected; fractional minutes ok; window 120 no warning, 121 warns; duplicate email in different case; blank middle row skipped; single guest; no name allowed; event name falls back to ID; every error collected at once |
| File reading | empty file, PDF, CSV, truncated zip → "could not be read", never a crash |
| Seat allocation | identical reply times keep sheet order; empty list; VIP party too big is waitlisted; capacity 0; never splits a party; strict vs first-fit; property: total ≤ capacity always |
| Final report | dietary ties sorted A–Z; plus-one diets counted; notes only when needed; exact golden text |
| Subject prefix | missing event code → `[UNKNOWN]`; already prefixed → unchanged |
| Contact rules | reminder at gap − 1 min not due, at gap due; nothing but waitlist at closes_at; max 2 reminders; do-not-contact blocks all |
| Reply cleaning | empty, whitespace-only, quoted-only, CRLF, signatures; auto-reply headers (`Auto-Submitted`, `Precedence`) and text; hedge words whole-word only (`might` vs `mighty`); model "yes" on a hedged reply forced to unclear |

## 2. Integration tests: modules working together

**Where:** `tests/integration/edge-cases.integration.test.ts`, plus `tick`, `feedback`, `resend`, `smtp`, `store.pg` in `tests/`.

| Area | Edge cases |
|---|---|
| Two events at once | the same person invited to both; each reply changes only its own event; each event gets its own final email at its own close time |
| Email outages | outage during invites: nobody marked invited, retried once; outage at close: final email still delivered; one failed waitlist email retried with nothing sent twice; retries stop 24 h after close |
| Reply routing | `RSVP+` upper case; token not the first recipient; reply to another guest's token updates the token owner; out-of-office doesn't stop reminders; reply after close is late and doesn't change the sent report; yes → no → yes counts the latest answer |
| Feedback data | `final_results` has one row per guest, matching the email |

## 3. Functional tests: each API route against the spec

**Where:** `tests/functional/api.functional.test.ts`. Real route handlers, with `getDeps` swapped for in-memory fakes.

| Route | Edge cases |
|---|---|
| `POST /api/upload` | right passcode ok; wrong, empty, different-length passcode → 401; passcode not configured → 401; no file → 400; not a form → 400; > 2 MB → 413; exactly 2 MB accepted then "not a workbook"; bad file emails the host only; no host email → errors shown on page; duplicate event code |
| `/api/tick` | right Bearer → counts; GET works; no header, wrong secret, `Basic`, lower-case `bearer`, empty bearer → 401 with nothing sent; `CRON_SECRET` unset → 401 |
| `POST /api/inbound` | query secret; Basic auth; no/wrong secret → 401; unknown token stored unmatched; same webhook twice processed once |
| `POST /api/inbound/resend` | valid signature applies the reply; signature from another secret, missing headers, secret unset → 401; other event types ignored |
| `POST /api/events/[id]/actuals` | total, per-guest, total 0; empty, negative, fractional, > 20 per guest, empty list → 400; unknown event → 404; wrong passcode → 401 |
| `POST /api/readings/[id]/mark-wrong` | flags reading; 404; 401 |
| Rules suggest / approve / reject | approve feeds the next event; reject leaves none approved; second approve/reject → 409; 404; 401; suggest with no misreads calls no model |

## 4. End-to-end tests: one whole event, start to finish

**Where:** `tests/e2e.simulation.test.ts` (event EV-07: 60 guests, 100 simulated minutes, scripted replies including injection, opt-out, auto-reply, late reply, change of mind). Checks 60 invites, reminder limits, no email after decline, clarifications, waitlist, escalation, capacity, and the final report against golden text.

## 5. Acceptance tests: does it meet the business requirements?

**Where:** `tests/acceptance/requirements.acceptance.test.ts`. One Given/When/Then test per hard rule HR-1…HR-12, the
Final headcount email (the system's only output), and the feedback loop. Edge cases: second reminder falling after close;
opt-out after yes keeps the seat; unclear → clarify → yes counts; capacity filled exactly; party bigger than the venue;
two silent VIPs; injection attempt; tick run 3× per minute gives identical email; nobody replies; reply at exactly closes_at.

## 6. Performance tests

**Where:** `tests/performance/load.perf.test.ts` (run with `npm run test:perf`). Budgets are several times the measured time, to catch regressions without flaking.

| Scenario | Budget | Measured |
|---|---|---|
| Allocate 20,000 guests | 500 ms | ~14 ms |
| Final report for 20,000 guests | 500 ms | ~14 ms |
| Parse + validate a 2,000-guest upload | 3 s | ~54 ms |
| 2,000 rows full of errors (> 4,000 messages) | 3 s | ~34 ms |
| First tick, 1,000 guests (1,000 invites); idle tick after | 5 s / 1 s | ~56 ms |
| 500 replies, then the close tick (350 waitlist emails) | 5 s each | ~54 ms |
| 10 open events × 100 guests in one tick | 5 s | ~58 ms |

**Limit:** these measure our code with the in-memory store. In production every guest costs a few Postgres round-trips per
tick, so database latency, not our code, sets the real ceiling. A load test against a staging Neon branch is the next step.

## 7. Smoke tests

**Local** (`tests/smoke/smoke.test.ts`): every API route loads and exports its handlers; protected routes refuse anonymous
calls; the critical path (upload → invite → reply → close → host gets the Final headcount email) works.

**Live** (`scripts/smoke.mjs`): run after each deploy. It sends only requests that change nothing: page loads and calls with
no credentials, which must be refused. 10/10 passed against production on 2026-12-01.

## 8. Exploratory testing

**Where:** `tests/exploratory/explore.test.ts` (automated) and [exploratory-charter.md](exploratory-charter.md) (charter and findings).
fast-check generates random event histories (1–12 guests, random VIPs, capacity, timings, replies including injections,
emoji, Hindi, 5,000-character text, auto-replies, outages, repeated ticks) and checks every hard rule after each one. It also
throws random sheet contents, random bytes, random reply text and random model output at the system.
