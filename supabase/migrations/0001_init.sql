-- Basil & Brass headcount system: initial schema (COMPONENTS_MAP §3 + docs/data-model.md).
create extension if not exists pgcrypto;

create table rule_versions (
  id uuid primary key default gen_random_uuid(),
  prompt text not null,
  dietary_categories text[] not null default '{}',
  status text not null check (status in ('suggested','approved','rejected')),
  rationale text,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table events (
  id uuid primary key default gen_random_uuid(),
  event_code text not null unique,
  name text not null,
  venue_capacity int not null check (venue_capacity >= 1),
  host_email text not null,
  reminder_gap_minutes int not null check (reminder_gap_minutes > 0),
  rsvp_window_minutes int not null check (rsvp_window_minutes > 0),
  t0 timestamptz not null,
  closes_at timestamptz not null,
  closed_at timestamptz,
  rule_version_id uuid references rule_versions(id),
  created_at timestamptz not null default now()
);
create index events_open_idx on events (closes_at) where closed_at is null;

create table guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  guest_code text not null,
  name text not null,
  email text not null,
  vip boolean not null default false,
  sheet_order int not null,
  reply_token text not null unique,
  state text not null default 'PENDING' check (state in ('PENDING','INVITED','AWAITING','YES','NO','UNCLEAR','CLARIFY_SENT','OPT_OUT')),
  plus_ones int not null default 0,
  dietary text[] not null default '{}',
  plus_one_dietary text[] not null default '{}',
  reminders_sent int not null default 0,
  clarification_sent boolean not null default false,
  do_not_contact boolean not null default false,
  opted_out boolean not null default false,
  replied_at timestamptz,
  outcome_note text,
  unique (event_id, guest_code),
  unique (event_id, email)
);
create index guests_event_idx on guests (event_id, sheet_order);

create table messages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events(id) on delete cascade,
  guest_id uuid references guests(id) on delete set null,
  direction text not null check (direction in ('out','in')),
  kind text not null check (kind in ('invite','reminder','clarification','waitlist','final','escalation','file_error','unmatched_notice','reply','auto_reply')),
  to_email text,
  subject text not null default '',
  body text not null default '',
  provider_id text,
  idempotency_key text unique,
  status text not null check (status in ('queued','sent','failed','received')),
  sent_at timestamptz,
  matched boolean not null default true,
  late boolean not null default false,
  in_reply_to text
);
create index messages_event_idx on messages (event_id);
create index messages_guest_idx on messages (guest_id);
create index messages_provider_idx on messages (provider_id);

create table reply_readings (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages(id) on delete cascade,
  guest_id uuid not null references guests(id) on delete cascade,
  reading jsonb not null,
  confidence numeric not null,
  model text not null,
  prompt_version text not null,
  rule_version_id uuid references rule_versions(id),
  host_marked_wrong boolean not null default false,
  created_at timestamptz not null default now()
);
create index reply_readings_guest_idx on reply_readings (guest_id);

create table final_results (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  guest_id uuid not null references guests(id) on delete cascade,
  status text not null check (status in ('ATTENDING','DECLINED','WAITLISTED','NO_REPLY')),
  party_size int not null,
  reason text,
  created_at timestamptz not null default now()
);
create index final_results_event_idx on final_results (event_id);

create table actuals (
  event_id uuid not null references events(id) on delete cascade,
  guest_id uuid references guests(id) on delete cascade,
  arrived_count int not null check (arrived_count >= 0),
  recorded_at timestamptz not null default now()
);
create index actuals_event_idx on actuals (event_id);

-- Server-side only (service role). Block anon/auth access.
alter table events enable row level security;
alter table guests enable row level security;
alter table messages enable row level security;
alter table reply_readings enable row level security;
alter table final_results enable row level security;
alter table actuals enable row level security;
alter table rule_versions enable row level security;
