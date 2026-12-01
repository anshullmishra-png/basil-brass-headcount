---
stage: REQUIREMENTS
status: approved (derived from BUILD_PROMPT.md, COMPONENTS_MAP.md)
version: 1
---
# Requirements: Basil & Brass Headcount System

**Problem:** headcount wrong for ~1 in 3 events; each error costs ₹40–60k in over-ordered catering.
**Users:** event host (uploads, receives reports, decides at gates); guests (email only). No one else is contacted.

## Functional
| ID | Requirement |
|---|---|
| FR-1 | Host uploads one .xlsx (`Guests`, `Event` sheets) behind `ADMIN_PASSCODE`. |
| FR-2 | Validate, collecting all errors (BUILD_PROMPT §4). Errors → host email; no valid host → shown on page. |
| FR-3 | Valid file: create event, `t0=now`, `closes_at=t0+window`, queue one invite per guest. Reject if window > 120 min (the final headcount must reach the host within two hours); event name is required; minutes are whole numbers. |
| FR-4 | Reminders at `t0+gap`, `t0+2·gap`, unreplied only, before close; max 2. |
| FR-5 | Inbound replies matched by `rsvp+{token}@` (fallback In-Reply-To); unmatched stored, host told; auto-replies ignored. |
| FR-6 | LLM reads each reply → `ReplyReading` (zod-checked). Invalid/conf<0.7/hedge words → unclear. |
| FR-7 | First unclear → one clarification. Second unclear → not attending (DECLINED), do-not-contact. |
| FR-8 | At close: allocate (VIPs first, reply order, first-fit; flag `ALLOCATION_MODE`), waitlist emails, one ESCALATION per silent VIP, one Final headcount report, save results. |
| FR-9 | Status page per event (read-only). |
| FR-10 (v2) | Actuals entry, accuracy report, misread finder suggestions, host approval → `rule_versions`. |

## Hard rules
HR-1…HR-12 exactly as BUILD_PROMPT §2. Each has a named test (see `docs/verification-report.md`).

## Non-functional
- AI reads, code decides: all counting/ordering/limits are pure tested TS.
- Every tick idempotent (unique `idempotency_key`, `closed_at` guard).
- Whole event simulable in seconds via injectable clock + FakeProvider + in-memory store.
- Reply-reader fixture accuracy ≥ 95% (≥ 30 fixtures).

## Assumptions to confirm with owner
- A-1 First-fit allocation (vs strict order) — `ALLOCATION_MODE=first_fit|strict`.
- A-2 Still-unclear after clarification is reported as `DECLINED`.
- A-3 Re-uploading an existing `event_id` is rejected (`Event EV-01 already exists.`).
- A-4 A later YES after a NO clears do-not-contact (latest reply wins); an explicit opt-out never clears it.
- A-5 `plus_one_dietary` holds one entry per plus-one who has that need.
- A-6 Opt-out with a clear "yes, I'll come" still counts as attending, but they get no further email (incl. waitlist).

## Out of scope
SMS/WhatsApp, other vendor integrations, guest web forms, payments, multi-org, user accounts, dashboards beyond accuracy.
