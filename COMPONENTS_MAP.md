# Components Map: Basil & Brass Headcount System

Companion to `BUILD_PROMPT.md`. This maps every component to its lane, its job, and the file or table that implements it.

**Principle:** the AI reads, the code decides. The host decides at three gates (🟧). The system emails only the event's guests and its host.

## 1. Flow (stages run left to right)

```mermaid
flowchart LR
  subgraph TRIGGER[1 · Trigger]
    direction TB
    T1[Host uploads the guest list .xlsx]
    T2[cron-job.org calls /api/tick every minute]
  end
  subgraph INPUT[2 · Input]
    direction TB
    I1[Roster parser reads the Guests and Event sheets]
    I2[File validator collects every error]
    I3[File-error email to host; zero guest emails sent]
  end
  subgraph CONTEXT[3 · Context]
    direction TB
    C1[Scheduler: who is due an invite, reminder or clarification]
    C2[Contact rules: max 2 reminders, max 1 clarification, never re-email a decliner or opt-out]
    C3[Outbound sender: host's Google Workspace SMTP, subject starts with the event ID]
    C4[Guests get invite, reminders or clarification and reply in their own words]
  end
  subgraph PROCESSING[4 · Processing]
    direction TB
    P1[Reply inbox: Resend webhook matches each reply to a guest by token]
    P2[AI reply reader: reply becomes YES, NO, UNCLEAR or OPT_OUT, plus-ones, dietary]
    P3[Guest state updater: first unclear reply gets one clarification email]
    P4[Window close: replies frozen]
    P5[[Seat allocator: VIPs first, then reply order, capacity includes plus-ones]]
    P6[Waitlist email to guests who did not fit]
    P7{{🟧 ESCALATION email to host for each VIP who never replied; host decides}}
    P8[(Final list saved to final_results)]
  end
  subgraph OUTPUT[5 · Output]
    direction TB
    O1["📧 Final headcount email to the host
    Subject: [EV-01] Final headcount
    • one line per guest in sheet order, e.g. G001 | ATTENDING | 2
    • total headcount including plus-ones
    • dietary counts for attending people only
    • notes: late replies not counted; replies still unclear after clarification counted as not attending"]
  end

  T1 --> I1 --> I2
  I2 -- errors --> I3
  I2 -- valid --> C1
  T2 --> C1
  C1 --> C2 --> C3 --> C4 --> P1 --> P2 --> P3
  P3 -- still waiting --> C1
  P3 --> P4 --> P5
  P5 --> P6
  P5 --> P7
  P5 --> P8
  P5 --> O1
```

## 1a. Feedback loop: each event teaches the next one to read replies better

Read top to bottom. Each box says what happens and who does it.

```mermaid
flowchart TB
  F0["📧 The Final headcount email told the host who is coming: the prediction"]
  F1["FEEDBACK · Host: after the event, enters how many people actually came (per guest or one total) on the Actuals page"]
  F2["FEEDBACK · Host: marks each reply the AI read wrongly, e.g. 'might come, will confirm' read as YES"]
  F3["FEEDBACK · App: accuracy report = predicted vs actual headcount, guests who did not match, list of misread replies"]
  F4["IMPROVE · App: insights across all events = no-reply rate, clarification rate, and whether the headcount error is shrinking"]
  F5["IMPROVE · Second AI model (misread finder): studies the misread replies and SUGGESTS a fix, either an extra instruction for the reader or a new dietary category. It never applies anything."]
  F6{{"🟧 IMPROVE · Host: approves or rejects each suggestion on the Rules page"}}
  F7[("IMPROVE · App: the approved fix is saved as a new rule version")]
  F8["NEXT EVENT · App: the new event is pinned to the latest approved rule version, so the AI reply reader uses the improved instructions and dietary categories"]

  F0 --> F1 --> F2 --> F3 --> F4 --> F5 --> F6
  F6 -- approved --> F7 --> F8
  F6 -- rejected: nothing changes --> F8
  F8 -. better readings give a more accurate headcount email .-> F0
```

| Step | What happens | Who | Where |
|---|---|---|---|
| Act | The app predicts the headcount and emails it to the host | App | `lib/close/closeEvent.ts`, `lib/report/finalReport.ts` |
| Signal | Host records actual arrivals and marks replies the AI misread | Host | `app/events/[id]/actuals/page.tsx`, `app/api/readings/[id]/mark-wrong/route.ts` |
| Measure | Predicted vs actual, list of misreads, trend across events | App | `lib/feedback/accuracy.ts`, `lib/feedback/insights.ts` |
| Suggest | A second model proposes reader instructions or new dietary categories; never applies them | AI | `lib/feedback/misreadFinder.ts`, `app/api/rules/suggest/route.ts` |
| Decide | Host approves or rejects each suggestion | Host 🟧 | `app/rules/page.tsx`, `app/api/rules/[id]/approve`, `app/api/rules/[id]/reject` |
| Store | An approved suggestion becomes a rule version | App | `rule_versions` table |
| Apply | The next uploaded event is pinned to the latest approved version; the reader uses it | App | `lib/roster/ingest.ts`, `lib/reader/readReply.ts` |

The loop changes only how replies are **read**. Counting, capacity and seat order stay fixed, tested code.

## 2. Components by stage

| # | Component | Lane | Stage | Does | Implemented in |
|---|---|---|---|---|---|
| 1 | Upload page | Host | Trigger | Passcode, file input, shows errors if there is no host email | `app/page.tsx`, `app/api/upload/route.ts` |
| 2 | Roster parser | App | Input | Reads the `Guests` and `Event` sheets, normalises headers and VIP values | `lib/roster/parse.ts` |
| 3 | File validator | App | Input | Collects every error; if any, emails the host and sends nothing to guests | `lib/roster/validate.ts` |
| 4 | File-error email | Host | Input | Lists what is wrong | `lib/email/templates.ts#fileError` |
| 5 | Scheduler (tick) | App | Context | Every minute: due invites, reminders, clarifications, window close; retries any email that failed (clarifications too; close emails up to 24 h after close) | `app/api/tick/route.ts`, `lib/scheduler/tick.ts` |
| 5a | External cron | cron-job.org | Trigger | Calls `POST /api/tick` every minute with `Authorization: Bearer CRON_SECRET` (Vercel Hobby allows only daily crons). Unauthorised calls get 401. | cron-job.org job (outside the repo) |
| 6 | Contact rules | App | Context | `canEmail(guest, kind)`: do-not-contact, ≤2 reminders, ≤1 clarification, before close | `lib/rules/contact.ts` |
| 7 | Outbound sender | Email | Context | Re-checks `canEmail` at send time; sends only to this event's guests and host; `[EV-ID]` subject; Reply-To token | `lib/email/send.ts`, `lib/email/provider.ts`; sends via `lib/email/smtp.ts` (host's Google Workspace account) |
| 8 | Guest emails | Guests | Context | Invite, reminder, clarification | `lib/email/templates.ts` |
| 9 | Reply inbox | Email | Processing | Webhook; matches the reply to a guest by token; stores raw text; skips auto-replies | `app/api/inbound/resend/route.ts` (Resend `email.received`, Svix-signed; body fetched via API); `app/api/inbound/route.ts` (Postmark, alternative) |
| 10 | Reply reader | AI | Processing | One reply becomes a `ReplyReading` (schema-checked, confidence) | `lib/reader/readReply.ts`, `lib/reader/prompt.ts` |
| 11 | Guest state updater | App | Processing | Applies the reading: YES / NO / UNCLEAR / OPT_OUT, sets `do_not_contact` | `lib/guests/applyReading.ts` |
| 12 | Window close job | App | Processing | Freezes replies, runs the allocator and saves results once; then sends waitlist, escalation and final emails (safe to retry after an email outage) | `lib/close/closeEvent.ts` |
| 13 | Seat allocator | App | Processing | Pure function: VIPs first, reply order, first-fit, capacity assert | `lib/allocate/allocate.ts` |
| 14 | Waitlist notice | Guests | Processing | Clear "no seat yet" email to guests who did not fit | `lib/email/templates.ts#waitlist` |
| 15 | ESCALATION email 🟧 | Host | Processing | One per VIP with no reply: `[EV-01] ESCALATION [G004]`. The VIP is not counted; the host decides what to do | `lib/email/templates.ts#escalation` |
| 15a | Delivery-problem email 🟧 | Host | Processing | When an email still fails after a retry: `[EV-01] Email delivery problem` listing each one and whether it was delivered later; at most one per event per hour | `lib/email/failureAlert.ts`, `lib/email/templates.ts#sendFailure` |
| 16 | **Final headcount email** | Host | **Output** | The only output. `[EV-01] Final headcount`: one `G001 \| ATTENDING \| 2` line per guest in sheet order, total including plus-ones, dietary counts for attending people, notes for late or still-unclear replies | `lib/report/finalReport.ts`, sent by `lib/close/closeEvent.ts` |
| 17 | Actuals form | Host | Feedback | Enter who actually came; mark replies the AI misread | `app/events/[id]/actuals/page.tsx`, `app/api/readings/[id]/mark-wrong/route.ts` (v2) |
| 18 | Accuracy report | App | Feedback | Predicted vs actual, misreads flagged by the host | `lib/feedback/accuracy.ts` (v2) |
| 19 | Insights | App | Improve | Across events: no-reply rate, clarification rate, error trend | `lib/feedback/insights.ts` (v2) |
| 20 | Misread finder | AI | Improve | Suggests reader-instruction and dietary-category fixes; never applies them | `lib/feedback/misreadFinder.ts` (v2) |
| 21 | Approve gate 🟧 | Host | Improve | Accept or reject each suggestion; an approved one becomes the rule version the next event's reader uses | `app/rules/page.tsx` (v2) |

## 3. Data model (Neon Postgres; migrations in `supabase/migrations/`, run with `npm run migrate`)

```sql
events(
  id uuid pk, event_code text unique,          -- "EV-01"
  name text, venue_capacity int, host_email text,
  reminder_gap_minutes int, rsvp_window_minutes int,
  t0 timestamptz, closes_at timestamptz, closed_at timestamptz null,
  rule_version_id uuid null, created_at timestamptz
)
guests(
  id uuid pk, event_id fk, guest_code text,     -- "G001"
  name text, email text, vip bool, sheet_order int,
  reply_token text unique,
  state text,                                   -- PENDING | INVITED | AWAITING | YES | NO | UNCLEAR | CLARIFY_SENT | OPT_OUT
  plus_ones int default 0, dietary text[], plus_one_dietary text[],
  reminders_sent int default 0, clarification_sent bool default false,
  do_not_contact bool default false,
  replied_at timestamptz null,                  -- time of the reply that set final YES
  unique(event_id, guest_code), unique(event_id, email)
)
messages(
  id uuid pk, event_id fk, guest_id fk null,
  direction text,                               -- out | in
  kind text,                                    -- invite | reminder | clarification | waitlist | final | escalation | file_error | reply
  subject text, body text, provider_id text,
  idempotency_key text unique,                  -- e.g. "{guest_id}:reminder:2"
  sent_at timestamptz, matched bool default true
)
reply_readings(
  id uuid pk, message_id fk, guest_id fk,
  reading jsonb, confidence numeric, model text, prompt_version text,
  host_marked_wrong bool default false, created_at timestamptz
)
final_results(
  id uuid pk, event_id fk, guest_id fk,
  status text,                                  -- ATTENDING | DECLINED | WAITLISTED | NO_REPLY
  party_size int, reason text, created_at timestamptz
)
actuals(event_id fk, guest_id fk null, arrived_count int, recorded_at timestamptz)   -- v2
rule_versions(id uuid pk, prompt text, dietary_categories text[], status text, approved_at timestamptz)  -- v2
```

`messages.idempotency_key` being unique is what makes the tick safe to run twice.

## 3a. Deployment

| Piece | Service |
|---|---|
| App + API | Vercel (Hobby) — https://basil-brass-headcount-ivory.vercel.app |
| Database | Neon Postgres (`DATABASE_URL`) |
| Scheduler | cron-job.org → `/api/tick` every minute |
| Send email | Host's Google Workspace SMTP (`EMAIL_PROVIDER=smtp`) — sent as the host's own address |
| Receive replies | Resend inbound (`*.resend.app`) → `/api/inbound/resend` |
| LLM | OpenRouter: reader `LLM_MODEL`, misread finder `MISREAD_MODEL` |

## 4. Repo layout

```
app/
  page.tsx                      upload
  api/upload/route.ts
  api/inbound/route.ts          email webhook
  api/tick/route.ts             cron, CRON_SECRET
  events/[id]/page.tsx          read-only status (guests, states, emails sent)
  events/[id]/actuals/page.tsx  v2
  rules/page.tsx                v2
lib/
  clock.ts                      now(), injectable
  db.ts
  roster/{parse,validate}.ts
  rules/contact.ts
  scheduler/tick.ts
  email/{provider,postmark,fake,send,templates}.ts
  reader/{readReply,prompt,schema,clean}.ts
  guests/applyReading.ts
  allocate/allocate.ts
  close/closeEvent.ts
  report/finalReport.ts
  feedback/{accuracy,insights,misreadFinder}.ts   v2
supabase/migrations/
tests/
  fixtures/{valid,missing-sheet,empty-guests,no-email,no-host}.xlsx
  fixtures/replies.json
  roster.test.ts  contact.test.ts  reader.test.ts
  allocate.test.ts  report.golden.test.ts  e2e.simulation.test.ts
scripts/simulate-event.ts
```

## 5. Hard rule → enforcing component → test

| Rule | Enforced by | Test |
|---|---|---|
| Email only this event's guests and host | The sender rejects any other recipient | `send.test.ts` rejects other recipients |
| Event page never opens by event code (no passcode; only the random link the host gets on upload) | `app/events/[id]/page.tsx` + `lib/ids.ts` | TC-049 |
| Bad file sends nothing | `validate.ts` runs before any guest is created | `roster.test.ts`: guest message count = 0 |
| ≤ 2 reminders, unreplied only | `contact.ts` + idempotency key | `contact.test.ts` over a fake clock |
| Declined or opted out are never emailed | `contact.ts` re-checked inside `send.ts` | Reply "no", then advance the clock: zero sends |
| ≤ 1 clarification; still unclear = not attending | `applyReading.ts` | Two unclear replies give DECLINED |
| Capacity incl. plus-ones | `allocate.ts` assert | Property-based test |
| VIPs first, then reply order | `allocate.ts` sort | `allocate.test.ts` |
| Silent VIP: escalation, not counted | `closeEvent.ts` | E2E asserts the `[EV-01] ESCALATION [G004]` subject |
| `[EV-ID]` prefix on every subject | `send.ts` adds it | Every outbound subject matches `^\[EV-` |
| Reply text is untrusted | `prompt.ts` + `schema.ts` + confidence floor | The injection fixture stays unchanged |
| Idempotent tick | Unique `idempotency_key`, `closed_at` guard | Run the tick twice: same message count |
