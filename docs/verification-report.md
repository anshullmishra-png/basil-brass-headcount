---
stage: VERIFICATION
artifact: verification-report
status: draft (awaiting owner review)
version: 1
date: 2026-11-30
---
# Verification report

**Results:** `npm test`: 10 files, 129 tests pass · `tsc --noEmit` clean · `next build` succeeds · live smoke test (fake email): upload → 10 invites; 2nd tick → 0; tick without secret → 401; bad file → all 7 errors returned and host emailed.

## Hard rules → tests
| Rule | Test(s) | Status |
|---|---|---|
| HR-1 email only guests + host | `send.test.ts` (recipient_not_allowed), `tick.test.ts`, `e2e` recipient scan | ✅ |
| HR-2 bad file → nothing sent | `roster.test.ts` (0 guests, 0 guest messages) | ✅ |
| HR-3 one invite per guest | `tick.test.ts`, `e2e` (exactly 60) | ✅ |
| HR-4 ≤2 reminders, unreplied, timed, none after close | `contact.test.ts`, `tick.test.ts`, `e2e` | ✅ |
| HR-5 never re-email declined/opted-out, checked at send | `send.test.ts` (dnc flipped before send), `tick.test.ts`, `e2e` time scan | ✅ |
| HR-6 ≤1 clarification; still unclear = not attending | `applyReading.test.ts`, `tick.test.ts`, `e2e` | ✅ |
| HR-7 capacity incl. plus-ones | `allocate.test.ts` (fast-check property), `e2e` (= 50 of 50) | ✅ |
| HR-8 VIPs first, reply order, waitlist email | `allocate.test.ts` (+ property), `e2e` | ✅ |
| HR-9 silent VIP → NO_REPLY + ESCALATION | `e2e` | ✅ |
| HR-10 `[EV-ID]` subject prefix | `send.test.ts`, `tick.test.ts`, `e2e` | ✅ |
| HR-11 reply is untrusted; schema + confidence | `reader.test.ts` (postProcess), injection fixtures, `e2e` | ✅ offline + live |
| HR-12 idempotent tick | `tick.test.ts`, `e2e` (extra tick adds 0), smoke test | ✅ |

## Done-means (BUILD_PROMPT §13)
- [x] All 12 hard rules have passing tests
- [x] Reply-reader fixture accuracy ≥ 95%: `google/gemini-2.5-flash`, prompt `reader-v1` 94.4% (34/36; two pure opt-outs read as "no") → prompt `reader-v2` clarifies opt-out ≠ attendance answer → **100% (36/36) on 3 consecutive runs** (2026-11-30)
- [x] E2E simulation passes with exact (golden) report format
- [x] Bad file sends zero guest emails
- [x] `/api/tick` twice sends no duplicates
- [x] README explains setup, env vars, simulation, assumptions

## Not verified (needs operator)
- SupabaseStore + migration against a real Supabase project.
- Postmark send + inbound webhook (milestone 7 dry run with 5 test inboxes); Postmark field names not re-checked against current docs.
- v2 pages in a browser; misread finder against the real `MISREAD_MODEL`.
