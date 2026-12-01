---
stage: HLD
status: approved
version: 1
---
# High-level design
```
Upload page ─► /api/upload ─► roster/parse ─► roster/validate ─┬─ errors ─► email/send(file_error) ─► host
                                                                 └─ ok ─► Store (event, guests) 
cron ─► /api/tick (CRON_SECRET) ─► scheduler/tick: invites, reminders, close
mail provider ─► /api/inbound ─► guests/processReply ─► reader/readReply (LLM via OpenRouter) ─► guests/applyReading ─► (clarification)
close/closeEvent ─► allocate (pure) ─► report/finalReport ─► email/send (waitlist, escalation, final)
```
- **Layers:** route handlers (thin) → services (`scheduler`, `close`, `guests`) → pure logic (`allocate`, `rules/contact`, `report`, `roster`) → ports (`Store`, `EmailProvider`, `Clock`, `Reader`).
- **Ports/adapters:** `Store` = Supabase | Memory; `EmailProvider` = Postmark | Fake; `Clock` = system | fake; `Reader` = OpenRouter LLM | stub.
- **Single send path:** every outbound email goes through `email/send.ts`, which (1) checks recipient allowlist (event's guests + host only — HR-1), (2) re-checks `canEmail` at send time (HR-5), (3) prefixes `[EV-ID]` (HR-10), (4) claims the idempotency key (HR-12).

## Model mix (ADR-0001)
Different models for different jobs, each from its own env var:
| Job | Env | Default |
|---|---|---|
| Reply reader (high volume, cheap, JSON schema) | `LLM_MODEL` | `google/gemini-2.5-flash` |
| Misread finder (v2, rare, reasoning) | `MISREAD_MODEL` | `anthropic/claude-sonnet-4.5` |
Both via OpenRouter. Build-time: design + core logic by Opus; module builds by Sonnet; fixtures/docs by Haiku.
