---
stage: LLD
artifact: implementation-plan
status: approved
version: 1
---
# Implementation plan (BUILD_PROMPT §12 milestones)
| M | Work | Owner (model) | Exit test |
|---|---|---|---|
| 1 | Scaffold, types, clock, Store (memory + supabase), migration, FakeProvider | Opus | typecheck |
| 2 | Roster parse/validate, xlsx fixtures, upload page/route, file-error email | Sonnet | `roster.test.ts` |
| 3 | Templates, send.ts, tick, contact rules | Opus (rules) + Sonnet (send/tick) | `contact.test.ts`, `send.test.ts`, `tick.test.ts` |
| 4 | Reader clean/prompt/schema/readReply + 30+ fixtures | Opus (reader) + Haiku (fixtures) | `reader.test.ts` (offline), `reader.live.test.ts` ≥95% |
| 5 | Allocator, report, closeEvent | Opus | `allocate.test.ts`, `report.golden.test.ts` |
| 6 | E2E simulation (60 guests) | Sonnet | `e2e.simulation.test.ts` |
| 7 | Postmark, inbound webhook, cron config | Sonnet | manual dry run (5 inboxes) — operator |
| 8 | v2 feedback loop | Sonnet | `feedback.test.ts` |
