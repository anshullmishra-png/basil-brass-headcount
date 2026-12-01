# Basil & Brass Headcount

Event hosts upload one Excel file; the app emails every guest, reads their free-text replies, and sends the host a final headcount at window close. **The AI reads, the code decides.** The LLM only turns one reply into structured fields. Counting, capacity, seat order, waitlists and do-not-contact rules are plain, tested TypeScript.

## Setup

1. `npm install`
2. `cp .env.example .env.local` and fill in the values (see the table below).
3. Supabase: run `supabase/migrations/0001_init.sql` in the SQL editor (or via the Supabase CLI) to create the initial schema.
4. For local development, leave `EMAIL_PROVIDER=fake`. The app then uses an in-memory store and a fake email provider, so no database or mail account is needed. State lasts only for the life of the dev server process.

## Environment variables

| Variable | Meaning |
|---|---|
| `SUPABASE_URL` | Supabase project URL (used when `EMAIL_PROVIDER` is not `fake`). |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side Supabase key for all state reads and writes. Keep it secret. |
| `OPENROUTER_API_KEY` | Key for the OpenRouter API, which serves both LLM calls by default. |
| `LLM_BASE_URL` | Optional. Any OpenAI-compatible API. For Gemini directly: `https://generativelanguage.googleapis.com/v1beta/openai`. Blank means OpenRouter. |
| `LLM_API_KEY` | Optional. Key for `LLM_BASE_URL`, such as a Gemini API key. Blank means `OPENROUTER_API_KEY`. With Gemini, also set `LLM_MODEL=gemini-3.5-flash`, `LLM_REASONING_EFFORT=none` and `MISREAD_MODEL=gemini-3.1-pro-preview` (Gemini 2.5 models are closed to new users). |
| `LLM_REASONING_EFFORT` | Optional. Sent as `reasoning_effort`; `none` keeps Gemini 3.x replies to about 2 s. |
| `LLM_TIMEOUT_MS` | Optional. Per-call timeout for the reply reader, default 45000. A timeout or server error is retried once. |
| `LLM_MODEL` | Model for the reply reader. Default `google/gemini-2.5-flash`. |
| `MISREAD_MODEL` | Model for the v2 misread finder. Default `anthropic/claude-sonnet-4.5`. |
| `EMAIL_PROVIDER` | `smtp` (Gmail), `resend` or `postmark` for real email; `fake` for local dev and tests. Unset defaults to `fake`. |
| `POSTMARK_TOKEN` | Postmark server token for outbound sends. Used when `EMAIL_PROVIDER=postmark`. |
| `INBOUND_DOMAIN` | Optional. Domain for Reply-To addresses, `rsvp+{token}@INBOUND_DOMAIN`, received by Resend or Postmark. **Leave empty with Gmail:** replies then come back to the sending mailbox as `you+rsvp-{token}@gmail.com` and are read from the inbox each tick. |
| `FROM_EMAIL` | Sender address on all outbound email. Required for real sending; placeholder addresses (example.com) are refused. |
| `CRON_SECRET` | Bearer token that protects `/api/tick`. |
| `INBOUND_WEBHOOK_SECRET` | Shared secret that protects `/api/inbound`. |
| `ADMIN_PASSCODE` | Optional. Shared passcode for the upload page and the v2 feedback routes. **Unset = no passcode:** anyone with the link can upload a guest list, and the app will email it from `FROM_EMAIL`. |
| `ALLOCATION_MODE` | `first_fit` (default) or `strict`. See assumption A-1. |

## Run

- `npm run dev` starts the app at http://localhost:3000.
- Upload page: `/` (asks for `ADMIN_PASSCODE` only when one is set).
- Event status (read-only): `/events/[id]`
- Actuals entry (v2): `/events/[id]/actuals`
- Rule review (v2): `/rules`

## Scheduler

`POST`/`GET /api/tick` runs the invites, reminders and window close. It must be called every minute. Every call is idempotent, so a duplicate call sends nothing new.

- **Vercel:** `vercel.json` already defines a cron that calls `/api/tick` every minute (`* * * * *`). Vercel sends `Authorization: Bearer $CRON_SECRET`. Per-minute cron requires a Vercel Pro plan.
- **Supabase:** alternatively, schedule `pg_cron` with `pg_net` to call `/api/tick` every minute with the header `Authorization: Bearer <CRON_SECRET>`.

## Inbound email

**Gmail (no domain needed).** With `EMAIL_PROVIDER=smtp`, the Google OAuth variables set and `INBOUND_DOMAIN` empty, invites set `Reply-To: you+rsvp-{token}@gmail.com`. Each `/api/tick` call reads unread inbox mail through the Gmail API (enable the Gmail API in the Google Cloud project), processes only messages that carry a reply token or answer one of the app's emails, and marks those read. Other mail is not opened or changed.

**Every reply gets an answer.** A yes is acknowledged with the party size and dietary needs, a no with a short thank-you, an unclear reply with the single clarification, a second unclear reply as not attending, and a late reply as too late. Seated guests get a table confirmation at close; waitlisted guests get the waitlist email. Opted-out guests get nothing.

**Postmark / Resend:**

1. In Postmark, set the inbound webhook URL to `https://<your-host>/api/inbound?secret=$INBOUND_WEBHOOK_SECRET`.
2. Outbound invites set `Reply-To: rsvp+{guest_token}@INBOUND_DOMAIN`, so each reply is matched to its guest. Replies with no matching token are stored as unmatched and the host is told. Auto-replies are ignored.

## Tests

- `npm test` runs the full offline suite (Vitest). Live LLM tests are excluded.
- `npm run test:reader` runs the reply-reader accuracy check against the live model. It needs `OPENROUTER_API_KEY`. **Gate: at least 95%** on the fixture set in `tests/fixtures/replies.json`.
- `npm run typecheck` runs the TypeScript check.

## Simulation

`npm run simulate` runs `scripts/simulate-event.ts`: a 60-guest event (EV-07) over a fake clock, with scripted replies, an in-memory store and fake email. It needs no network and asserts on every email sent. It covers capacity overflow, a silent VIP, a "maybe" that becomes a yes, a "maybe" that stays unclear, and an opt-out.

## Models

| Job | Env var | Default | Why this model |
|---|---|---|---|
| Reply reader (every reply) | `LLM_MODEL` | `google/gemini-2.5-flash` | High volume and low cost. It only has to return a small JSON object. |
| Misread finder (v2, rare) | `MISREAD_MODEL` | `anthropic/claude-sonnet-4.5` | Low volume, reasoning-heavy work. It only suggests changes, and the host approves them. |

Changing `LLM_MODEL` requires re-running `npm run test:reader`.

## Documentation

- `docs/requirements.md`: requirements, hard rules and assumptions
- `docs/data-model.md`: data model
- `docs/architecture/HLD.md`: high-level design
- `docs/architecture/LLD.md`: low-level design
- `docs/security/threat-model.md`: threat model
- `docs/implementation-plan.md`: implementation plan
- `docs/decisions/ADR-0001-model-mix.md`: model mix decision
- `docs/verification-report.md`: verification report

## Assumptions to confirm with the owner

Two come from the brief and need a decision first:

- **A-1 First-fit allocation.** Guests are seated in order (VIPs first, then reply time), and a smaller party later in the list may take a seat that a larger party could not fill. The alternative is `strict` (stop at the first party that does not fit). Set with `ALLOCATION_MODE=first_fit|strict`. Default is `first_fit`.
- **A-2 Still unclear after clarification is `DECLINED`.** A guest whose reply is still unclear after one clarifying email is counted as not attending and is marked do-not-contact.

Then:

- **A-3** Re-uploading an existing `event_id` is rejected (`Event EV-01 already exists.`).
- **A-4** A later YES after a NO clears do-not-contact (latest reply wins). An explicit opt-out never clears it.
- **A-5** `plus_one_dietary` holds one entry per plus-one who has that need.
- **A-6** An opt-out with a clear "yes, I'll come" still counts as attending, but the guest gets no further email, including the waitlist email.

## Pre-launch checklist

- [ ] Postmark dry run with 5 test inboxes (invite, reminder, clarification, waitlist, final report and escalation all arrive, and the replies match).
- [ ] Live reader accuracy run: `npm run test:reader` reports at least 95% with the production `LLM_MODEL`.
