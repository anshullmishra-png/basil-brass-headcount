# Basil & Brass Headcount

**An AI RSVP agent for event hosts.** Upload one Excel guest list; the app emails every guest, reads their free-text replies with an LLM, answers each one, chases the silent ones, and sends the host a final, capacity-safe headcount when the RSVP window closes.

> **The AI reads, the code decides.** The model only turns one email into structured fields. Counting, seating, capacity, waitlists and who may be emailed are plain, tested TypeScript.

**Live app:** https://basil-brass-headcount-ivory.vercel.app · **Stack:** Next.js 15 · TypeScript · Neon Postgres · Gemini · Gmail API · Vercel · **332 automated tests**

![Upload page](docs/screenshots/upload.jpg)

---

## Contents

- [The problem](#the-problem)
- [What it does](#what-it-does)
- [Key product decisions](#key-product-decisions)
- [Features](#features)
- [Dashboard and analytics](#dashboard-and-analytics)
- [Quality and evaluation](#quality-and-evaluation)
- [Metrics to track](#metrics-to-track)
- [Architecture](#architecture)
- [Run it locally](#run-it-locally)
- [Deploy](#deploy)
- [Configuration](#configuration)
- [Testing](#testing)
- [Assumptions and trade-offs](#assumptions-and-trade-offs)
- [Roadmap](#roadmap)
- [Documentation](#documentation)

---

## The problem

Basil & Brass runs hosted dinners. The headcount was wrong for **about one event in three**, and each miss cost **₹40–60k** in over-ordered catering (see [`docs/requirements.md`](docs/requirements.md)). The causes were mundane:

- Replies arrive as free text ("me + 2, one's Jain"), spread across inboxes, and get tallied by hand.
- Nobody chases the guests who don't reply.
- Plus-ones and dietary needs get lost between the reply and the kitchen.
- When too many people say yes, there's no fair, consistent rule for who gets a seat.

**Users:** the **host** (uploads the list, gets the final count, decides on VIP follow-ups) and the **guests** (email only, no app, no login).

**Goal:** a correct headcount in the host's inbox within two hours of upload, with zero manual tallying.

## What it does

```mermaid
flowchart LR
    A[Host uploads<br/>Excel sheet] --> B[Validate every row<br/>all errors at once]
    B -->|valid| C[Email each guest<br/>personal invite]
    B -->|invalid| X[Host gets one email<br/>listing every problem]
    C --> D[Guest replies<br/>in plain English or Hinglish]
    D --> E[Gmail inbox read<br/>every minute]
    E --> F[LLM reads the reply<br/>yes/no · plus-ones · dietary · opt-out]
    F --> G{Clear?}
    G -->|yes / no| H[Reply acknowledged]
    G -->|unclear| I[One clarifying question]
    C -.no reply.-> R[Up to 2 reminders]
    H --> J[Window closes]
    I --> J
    R --> J
    J --> K[Code allocates seats<br/>VIPs first, then reply order]
    K --> L[Table confirmations<br/>and waitlist emails]
    K --> M[Final headcount<br/>to the host]
    K --> N[Escalation for each<br/>silent VIP]
```

1. **Upload.** The host uploads `Guests` + `Event` sheets ([template](public/BasilBrass_Input_Template.xlsx)). Every error in the file is reported at once; nothing is sent until the file is valid.
2. **Invite.** Each guest gets a personal email whose Reply-To carries a private token, so every reply is matched to the right guest.
3. **Read.** Every minute the app reads new replies from the host's Gmail. An LLM turns each reply into `attendance`, `plus_ones`, `dietary`, `plus_one_dietary`, `opt_out`, with a confidence score and the phrase it relied on.
4. **Answer.** Every reply gets a reply: a confirmation of what was understood, one clarifying question if it was unclear, or a polite note if it came too late.
5. **Chase.** Guests who haven't replied get up to two reminders.
6. **Close.** At the deadline, deterministic code seats guests (VIPs first, then in reply order) without ever exceeding capacity, emails confirmations and waitlist notices, escalates silent VIPs to the host, and sends the host the final headcount with dietary totals.

## Key product decisions

| Decision | Why | Trade-off accepted |
|---|---|---|
| **AI reads, code decides** | LLMs are good at messy language and bad at arithmetic and rules. Keeping seating, capacity and contact rules in plain code makes them testable, auditable and impossible to "hallucinate". | More engineering up front than "ask the model for the headcount". |
| **When unsure, ask, don't guess** | A wrong "yes" costs a plate; a wrong "no" costs a guest. Low confidence (< 0.7) or hedge words ("maybe", "probably") become *unclear* and trigger exactly one clarification. Still unclear → counted as not attending, and the host is told why. | Slightly more email for genuinely ambiguous guests. |
| **Every reply gets an answer** | Guests trust a system that confirms what it heard ("2 people, vegetarian noted"). It also lets a guest catch a misread themselves. | One extra email per reply. Explicit opt-outs get nothing. |
| **VIPs are seated first and never silently dropped** | The host cares most about a handful of people. A VIP who hasn't replied by the close triggers a separate escalation email, and the final report lists every VIP's outcome. | A late VIP can push a non-VIP to the waitlist, by design. |
| **Human-in-the-loop learning** | The host marks replies the AI misread; a stronger model proposes rule changes; **nothing changes until the host approves**. New events use the latest approved rules. | Slower than auto-tuning, but no silent drift. |
| **Gmail instead of an inbound email domain** | Replies come back to the host's own Gmail as `you+rsvp-<token>@gmail.com`, so a host needs no domain, DNS or email vendor. | Gmail's sending limit (~500/day) caps event size; a provider like Resend is supported for larger events. |
| **Fail safe on AI errors** | A failed or slow AI call is retried once before a reply is treated as unclear, so an API hiccup never sends a guest a confusing "we didn't understand" email. | Up to ~90 s extra latency in the rare retry case. |
| **Demo mode** | Events coded `DEMO-…` behave exactly like real ones but never deliver email, so the product can be shown with realistic data safely. | Codes starting with `DEMO-` are reserved. |

## Features

**Guest communication**
- Personal invites, up to two reminders to non-repliers only, one clarification for unclear replies
- An acknowledgement for every reply, table confirmations and waitlist notices at close
- Opt-outs ("stop emailing me") are honoured immediately and permanently
- Replies understood in English and Hinglish ("Haan, main aur mera beta aayenge")
- Duplicate-safe: every email has an idempotency key, so retries and overlapping runs never double-send

**Host experience**
- One-file upload with drag-and-drop, row-level validation and a downloadable template
- Final headcount email in an exact, machine-readable format, plus dietary totals, a VIP section and notes on late or unclear replies
- Escalation email for each VIP who stayed silent
- Delivery alerts if an email keeps failing; failed sends retry automatically

**Dashboard** ([details below](#dashboard-and-analytics))
- All events with reply progress, seats and attention items
- Per-event charts: seats vs capacity, RSVP funnel, replies over time, dietary needs
- Guest list with filters, VIP badges and "what the AI understood" for every reply
- Rules & learning: misreads, suggested rule changes, approval history, headcount vs actual attendance

**Reliability and safety**
- Scheduler is idempotent: running it twice in the same minute sends nothing new
- Real sending refuses placeholder addresses; reply text is treated strictly as data, never as instructions to the model
- Optional host passcode for uploads and rule approvals

## Dashboard and analytics

![Events dashboard](docs/screenshots/dashboard.jpg)

Opening an event shows four charts, each built to answer one question the host actually asks:

| Chart | Question it answers |
|---|---|
| **Seats**: segmented bar against a capacity marker | *Are we going to overbook?* Seated, still waiting, over capacity and free, if the window closed right now. |
| **RSVP funnel**: invited → replied → coming → seated | *Where are people dropping off?* |
| **Replies over time**: with reminder and close markers | *Are the reminders working, and is it worth waiting?* Hover for a readout. |
| **Dietary needs**: seated people only, plus-ones included | *What does the kitchen need?* |

![Event charts](docs/screenshots/event-charts.jpg)

The charts are server-rendered SVG/HTML with no chart library. Their colours were checked with a colour-blindness validator, and every chart has a "Show as table" view and keyboard support.

## Quality and evaluation

| What | How | Result |
|---|---|---|
| Business rules | 332 automated tests: unit, integration, acceptance (one per hard rule), end-to-end simulation of a 60-guest event, exploratory runs over random event histories | All passing |
| AI reply reader | Labelled set of 36 real-world style replies (`tests/fixtures/replies.json`): plus-ones, dietary needs, Hinglish, quoted threads, signatures, opt-outs | `gemini-3.5-flash`: **36/36 correct**, ~2 s per reply. Release gate: ≥ 95% |
| Model choice | Compared Gemini models on the same set | `gemini-3.8-flash` was equally accurate but often took 30+ s per reply, so the faster model was chosen |
| Live system | 11 post-deploy smoke checks, plus a full end-to-end run through real Gmail (invite → reply → AI reading → acknowledgement → table confirmation → final headcount) | Passing |

## Metrics to track

| Metric | Why it matters | Where |
|---|---|---|
| **Headcount error** (final count vs who actually came) | The north-star metric: the original problem | Built in: enter actuals after the event, see *Rules & learning → Headcount vs who came* |
| **Reply rate** before close | Unanswered guests are the biggest source of error | Built in: dashboard and funnel |
| **Reminder lift** | Replies in the window after each reminder | Built in: replies-over-time chart |
| **Clarification rate** | How often the AI wasn't sure; too high means the invite wording or rules need work | Built in: Rules & learning |
| **Misread rate** | Replies the host marked as wrong; drives the learning loop | Built in: Rules & learning |
| Cost per event | LLM and email cost per guest | To add: token usage logging |

## Architecture

```
app/                    Next.js pages + API routes
  page.tsx              upload
  dashboard/            events, charts, rules & learning
  events/[id]/          event page, actual attendance
  api/tick              every-minute scheduler (cron)
  api/upload            Excel ingest
  api/inbound*          Postmark / Resend webhooks (optional)
  api/demo              creates DEMO-… events
lib/
  roster/               Excel parsing and validation
  reader/               LLM reply reader: prompt, schema, OpenAI-compatible client
  allocate/             seat allocation (pure)
  guests/               applying a reading to a guest (pure) + inbound processing
  scheduler/ close/     invites, reminders, close
  email/                templates, send guard, Gmail SMTP + inbox reader, Resend, Postmark
  report/               final headcount report (pure)
  dashboard/            numbers behind the dashboard and charts (pure)
  feedback/             misread finder, accuracy report
  store/                Postgres (Neon), Supabase and in-memory stores
supabase/migrations/    database schema
tests/                  unit → acceptance → e2e → exploratory
```

**Runtime:** Vercel (Next.js) · Neon Postgres · Gmail (OAuth) for sending and reading replies · Gemini through its OpenAI-compatible API · cron-job.org calling `/api/tick` every minute.

**Models**

| Job | Default | Why |
|---|---|---|
| Reply reader (every reply) | `gemini-3.5-flash`, reasoning off | High volume; it only fills a small JSON schema. Accurate and ~2 s per reply. |
| Misread finder (rare) | `gemini-3.1-pro-preview` | Low volume, reasoning-heavy. It only *suggests* rule changes; the host approves. |

The model client speaks the OpenAI-compatible API, so OpenRouter, Gemini or any compatible provider can be swapped in with environment variables. Any model change must re-pass `npm run test:reader`.

## Run it locally

```bash
npm install
cp .env.example .env.local     # leave EMAIL_PROVIDER=fake
npm run dev                    # http://localhost:3000
```

With `EMAIL_PROVIDER=fake` and no `DATABASE_URL`, the app uses an in-memory store and a fake mailbox: no database, email account or API key needed. Try `npm run simulate` to run a whole 60-guest event on a fake clock in seconds.

## Deploy

1. **Database:** create a Neon (or any Postgres) database, set `DATABASE_URL`, and run `npm run migrate` to apply `supabase/migrations/*.sql`.
2. **Gmail sending and replies:**
   1. In Google Cloud, create an OAuth client of type **Desktop app**, enable the **Gmail API**, and publish the consent screen.
   2. Put `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `SMTP_USER` in `.env.local`.
   3. Run `node --env-file=.env.local scripts/google-oauth.mjs` and approve access; it saves `GOOGLE_REFRESH_TOKEN`.
   4. Set `EMAIL_PROVIDER=smtp` and `FROM_EMAIL`, and leave `INBOUND_DOMAIN` empty.
3. **AI:** set `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_REASONING_EFFORT` and `MISREAD_MODEL` (see [Configuration](#configuration)).
4. **Host:** deploy to Vercel with these variables.
5. **Scheduler:** call `POST /api/tick` every minute with `Authorization: Bearer $CRON_SECRET`. cron-job.org works on Vercel's free plan (Vercel's own per-minute cron needs a Pro plan).
6. **Demo data (optional):** `POST /api/demo` with the same bearer token creates three `DEMO-` events that never send email. Remove them with `delete from events where event_code like 'DEMO-%'`.
7. **Alerts:** in cron-job.org, turn on **Notify on failure** for the tick job. `/api/tick` returns **503** when Gmail can't be read or an email can't be sent, so a broken token reaches you within minutes.

### When Gmail stops working (`invalid_grant`)

If the logs show `gmail token refresh failed (invalid_grant)` and `/api/tick` returns 503, Google has revoked `GOOGLE_REFRESH_TOKEN`. No email is sent or read until it is replaced.

**Most common cause: the Google account's password was changed.** Google then revokes every refresh token with Gmail access. This happened on 10 Dec 2026. Other causes: access removed at [myaccount.google.com/permissions](https://myaccount.google.com/permissions), the token unused for 6 months, or the consent screen left in *Testing* (tokens expire after 7 days; keep it *In production*).

**Fix (about 5 minutes, no code change):**
1. In this folder, run `node --env-file=.env.local scripts/google-oauth.mjs`, open the printed link if no browser opens, sign in as the sending address and approve. The new token is saved in `.env.local`.
2. In Vercel → Project → Settings → Environment Variables, replace `GOOGLE_REFRESH_TOKEN` (Production) with the new value.
3. Redeploy production; environment changes apply only to new deployments.
4. Check: no more `invalid_grant` in the Vercel logs, and cron-job.org shows 200 again.

**After every Google password change, repeat these steps.** A spare "backup" token does not help: a password change revokes all of the account's Gmail tokens at once.

## Configuration

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (Neon). Without it, the in-memory store is used. |
| `EMAIL_PROVIDER` | `smtp` (Gmail), `resend`, `postmark` or `fake` (default, for local dev and tests). |
| `FROM_EMAIL`, `SMTP_USER` | Sending Gmail address. Placeholder addresses are refused. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | Gmail OAuth, for sending and for reading replies. |
| `INBOUND_DOMAIN` | Leave empty with Gmail: replies come back as `you+rsvp-<token>@gmail.com`. Set it only with Resend or Postmark inbound. |
| `LLM_BASE_URL`, `LLM_API_KEY` | Any OpenAI-compatible API. Gemini: `https://generativelanguage.googleapis.com/v1beta/openai`. Blank = OpenRouter with `OPENROUTER_API_KEY`. |
| `LLM_MODEL`, `MISREAD_MODEL` | Reader and misread-finder models (see [Models](#architecture)). |
| `LLM_REASONING_EFFORT` | `none` keeps Gemini 3.x replies to about 2 s. |
| `LLM_TIMEOUT_MS` | Reader timeout per call, default 45000; a timeout or server error is retried once. |
| `CRON_SECRET` | Bearer token for `/api/tick` and `/api/demo`. |
| `ADMIN_PASSCODE` | Optional host passcode for uploads and rule approvals. Unset = no passcode. |
| `ALLOCATION_MODE` | `first_fit` (default) or `strict`; see assumption A-1. |
| `INBOUND_WEBHOOK_SECRET`, `RESEND_*`, `POSTMARK_TOKEN` | Only for the optional Resend or Postmark integrations. |

See [`.env.example`](.env.example) for the full list.

## Testing

| Command | What it runs |
|---|---|
| `npm test` | The full offline suite (332 tests, no network) |
| `npm run test:acceptance` | One Given/When/Then test per business rule (HR-1 … HR-12) |
| `npm run test:explore` | 1,000 random event histories, checking that no hard rule ever breaks |
| `npm run test:reader` | Live AI accuracy on the labelled reply set; gate ≥ 95% |
| `npm run simulate` | A 60-guest event end to end on a fake clock |
| `npm run smoke:live -- <url>` | 11 safe post-deploy checks against a running app |
| `npm run typecheck` | TypeScript |

Test plans, test cases and 30+ sample Excel sheets (valid and broken) are in [`docs/testing/`](docs/testing).

## Assumptions and trade-offs

- **A-1 First-fit seating.** Guests are seated VIPs first, then in reply order. A smaller party later in the list may take seats a larger party couldn't fit. `ALLOCATION_MODE=strict` stops at the first party that doesn't fit instead.
- **A-2 Still unclear after one clarification = not attending**, and the host is told why in the report.
- **A-3** Re-uploading an existing event code is rejected.
- **A-4** The latest reply wins: a later "yes" after a "no" counts. An explicit opt-out is permanent.
- **A-5** An opt-out that also says "yes, I'll come" still counts as attending, but the guest gets no more email.
- **A-6** The RSVP window is at most 120 minutes, so the final headcount reaches the host within two hours.

## Roadmap

- **Cost tracking:** log tokens and emails per event to show cost per guest.
- **Guest self-service link:** let a guest change their answer without email, keeping the same rules.
- **Smarter reminder timing:** learn from the replies-over-time data when reminders work best.
- **Multi-host accounts:** one login per host instead of a shared passcode.
- **WhatsApp channel:** the same reader and rules, over WhatsApp, where many Indian guests actually reply.

## Documentation

| Document | Contents |
|---|---|
| [`docs/requirements.md`](docs/requirements.md) | Problem, users, functional requirements, hard rules |
| [`BUILD_PROMPT.md`](BUILD_PROMPT.md) | Full product spec, including the exact report format |
| [`docs/architecture/HLD.md`](docs/architecture/HLD.md), [`LLD.md`](docs/architecture/LLD.md) | High- and low-level design |
| [`docs/data-model.md`](docs/data-model.md) | Data model |
| [`docs/decisions/ADR-0001-model-mix.md`](docs/decisions/ADR-0001-model-mix.md) | Why two models |
| [`docs/security/threat-model.md`](docs/security/threat-model.md) | Threat model, including prompt injection in replies |
| [`docs/verification-report.md`](docs/verification-report.md) | How each hard rule is verified |
| [`docs/testing/`](docs/testing) | Test plan, exploratory charter, test sheets |
