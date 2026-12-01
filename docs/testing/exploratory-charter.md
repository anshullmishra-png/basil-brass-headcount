# Exploratory testing: charter and findings

## Charter

**Explore** the headcount flow (upload → invites/reminders → replies → close → Final headcount email → feedback loop)
**with** random and hostile inputs: odd spreadsheets, replies in other languages, prompt-injection text, auto-replies,
changes of mind, replies at the exact close time, email outages, duplicated webhooks, scheduler ticks running several times
**to discover** any way a hard rule (HR-1…HR-12) breaks or the host doesn't get a correct Final headcount email.

**How:** the session is automated in `tests/exploratory/explore.test.ts`. fast-check generates the scenarios, checks every
rule after each one, and when something breaks it shrinks the case to the smallest history that still fails. Run a deeper
session with `npm run test:explore` (1,000 random histories) or `EXPLORE_RUNS=5000 npx vitest run tests/exploratory`.

## Findings

| ID | Found by | What happened | Severity | Status |
|---|---|---|---|---|
| X-1 | Functional tests | **Resend reply webhook crashed on every genuine reply.** `svix` 2.11 `Webhook.verify()` only throws on a bad signature and returns `undefined`; the route read the event from its return value, so every correctly signed `email.received` call threw (500). Guest replies sent through Resend inbound were never processed. | High | Fixed: verify, then `JSON.parse` the raw body (`app/api/inbound/resend/route.ts`). Covered by functional tests. |
| X-2 | Integration tests; the explorer finds it independently when the fix is removed (smallest case: 1 guest, outage on, window closes → "0 final emails") | **An email outage at window close lost the Final headcount email for good.** The event was marked closed before the emails went out, and closed events were never revisited, so the host never got the report. Waitlist and escalation emails were lost the same way. | High | Fixed: `closeEvent` now freezes and allocates once, then `sendCloseEmails` sends from the saved results; each tick retries failed close emails for 24 h. Idempotency keys stop anything being sent twice. |
| X-3 | Explorer (smallest case: "please stop emailing me", then "yes +2", capacity 1) | A guest who opted out and then said yes, but didn't fit, is waitlisted and **gets no waitlist email**, because HR-5 (never email someone who asked to be left alone) beats HR-8 (waitlisted guests get a notice). Correct by the rules, but the guest never learns they have no seat. | Low | **Open question for the product owner.** Current behaviour kept; the explorer's invariant documents it. |
| X-4 | Performance review | Performance is far inside budget with the in-memory store. In production each guest costs Postgres round-trips per tick, so very large events are bound by database latency. | Info | Next step: load test against a staging Neon branch. |

## Areas explored with no problems found

- Random spreadsheets (random cells, numbers, blanks, bad emails, duplicate IDs): always either accepted with one guest per
  non-blank row or rejected with at least one error; never a crash. Random bytes are never mistaken for a workbook.
- Random reply text up to 2,000 characters: cleaning never throws and never makes the text longer.
- Random or malformed model output (wrong types, out-of-range plus-ones, unknown diets, NaN confidence): the reading that
  reaches the app is always schema-valid.
- Prompt-injection replies only ever affect the guest who sent them, and are treated as unclear.
- Repeated ticks, duplicated webhooks and outages in the middle of an event never produce a duplicate email.
