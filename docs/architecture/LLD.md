---
stage: LLD
status: approved
version: 1
---
# Low-level design
## Core types (`lib/types.ts`)
`GuestState = PENDING|INVITED|AWAITING|YES|NO|UNCLEAR|CLARIFY_SENT|OPT_OUT`, `FinalStatus = ATTENDING|DECLINED|WAITLISTED|NO_REPLY`, `Event`, `Guest`, `Message`, `ReplyReading`, `FinalResult`.

## Contact rules (`lib/rules/contact.ts`) — pure
`canEmail(event, guest, kind, now) → {ok, reason}`
- all guest kinds: `!guest.do_not_contact`
- `invite`: state PENDING
- `reminder`: state INVITED (no reply yet), `reminders_sent < 2`, `now < closes_at`, due at `t0 + (reminders_sent+1)·gap`
- `clarification`: `!clarification_sent`, state UNCLEAR, `now < closes_at`
- `waitlist`: event closed (allowed after close)
Host kinds (`final`, `escalation`, `file_error`, `unmatched_notice`) always ok.

## Reply processing (`lib/guests/applyReading.ts`) — pure: `(guest, reading, receivedAt, closesAt) → {patch, action}`
1. Received after close → store, `late=true`, no change.
2. `opt_out` → `do_not_contact=true` (A-6: attendance yes still counts).
3. yes → state YES, plus_ones/dietary set, `replied_at=receivedAt`, clear dnc unless opted out (A-4).
4. no → state NO, dnc=true, plus_ones 0.
5. unclear: if guest already has a definitive answer (YES/NO) → no change. Else if `!clarification_sent` → state UNCLEAR, action `send_clarification`. Else → state NO, dnc=true, `outcome_note=unclear_after_clarification`.
Pure opt-out without attendance → state OPT_OUT.

## Reader (`lib/reader/*`)
`clean.ts` strips quoted lines (`>`), "On … wrote:", signatures (`-- `, "Sent from"), and detects auto-replies. `prompt.ts` (PROMPT_VERSION). `schema.ts` zod. `readReply` calls OpenRouter `response_format: json_schema`, then post-rules: invalid/conf<0.7/hedge regex (`maybe|let me check|probably|not sure|might`) → unclear; plus_ones clamped 0..5.

## Allocator (`lib/allocate/allocate.ts`) — pure, as BUILD_PROMPT §7, `mode: "first_fit"|"strict"`, throws if over capacity.

## Report (`lib/report/finalReport.ts`) — pure; lines in sheet order; total; dietary counts (attending guests + plus-one entries) sorted by count desc then name; Notes only when late replies or unclear-after-clarification exist.

## Scheduler (`lib/scheduler/tick.ts`) — `tick(deps)`: for each open event: send due invites, due reminders; if `now ≥ closes_at && !closed_at` → `closeEvent`. Close sets `closed_at` via compare-and-set (`Store.markClosed` returns false if already closed).
