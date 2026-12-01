---
stage: DATA_MODEL
status: approved
version: 1
---
# Data model
Exactly COMPONENTS_MAP §3, plus:
- `guests.outcome_note text null` — e.g. `unclear_after_clarification` (drives report notes).
- `messages.status text` — `queued | sent | failed`; `messages.to_email text`; `messages.in_reply_to text`; `messages.late bool` (inbound after close).
- `messages.kind` adds `auto_reply`, `unmatched_notice`.
- `reply_readings.rule_version_id uuid null`.

Migration: `supabase/migrations/0001_init.sql`. The same shape is implemented in-memory by `lib/store/memory.ts` (tests, simulation) behind the `Store` interface (`lib/store/types.ts`), so all rules are tested without a database.
**Idempotency:** `messages.idempotency_key unique`; `Store.claimMessage()` returns `false` on conflict → nothing sent.
Keys: `{guestId}:invite`, `{guestId}:reminder:{n}`, `{guestId}:clarification`, `{guestId}:waitlist`, `{eventId}:final`, `{eventId}:escalation:{guestId}`, `{eventId}:file_error`.
