export type GuestState = "PENDING" | "INVITED" | "AWAITING" | "YES" | "NO" | "UNCLEAR" | "CLARIFY_SENT" | "OPT_OUT";
export type FinalStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";
export type GuestMessageKind = "invite" | "reminder" | "clarification" | "waitlist" | "reply_ack" | "confirmation";
export type HostMessageKind = "final" | "escalation" | "file_error" | "unmatched_notice" | "send_failure";
export type MessageKind = GuestMessageKind | HostMessageKind | "reply" | "auto_reply";

export interface Event {
  id: string;
  event_code: string; // "EV-01"
  name: string;
  venue_capacity: number;
  host_email: string;
  reminder_gap_minutes: number;
  rsvp_window_minutes: number;
  t0: Date;
  closes_at: Date;
  closed_at: Date | null;
  rule_version_id: string | null;
  created_at: Date;
}

export interface Guest {
  id: string;
  event_id: string;
  guest_code: string; // "G001"
  name: string;
  email: string;
  vip: boolean;
  sheet_order: number;
  reply_token: string;
  state: GuestState;
  plus_ones: number;
  dietary: string[];
  plus_one_dietary: string[];
  reminders_sent: number;
  clarification_sent: boolean;
  do_not_contact: boolean;
  opted_out: boolean;
  replied_at: Date | null;
  outcome_note: string | null;
}

export interface Message {
  id: string;
  event_id: string | null;
  guest_id: string | null;
  direction: "out" | "in";
  kind: MessageKind;
  to_email: string | null;
  subject: string;
  body: string;
  provider_id: string | null;
  idempotency_key: string | null;
  status: "queued" | "sent" | "failed" | "received";
  sent_at: Date | null;
  matched: boolean;
  late: boolean;
  in_reply_to: string | null;
}

export interface ReplyReading {
  attendance: "yes" | "no" | "unclear";
  plus_ones: number;
  dietary: string[];
  plus_one_dietary: string[];
  opt_out: boolean;
  confidence: number;
  evidence: string;
}

export interface StoredReading {
  id: string;
  message_id: string;
  guest_id: string;
  reading: ReplyReading;
  confidence: number;
  model: string;
  prompt_version: string;
  rule_version_id: string | null;
  host_marked_wrong: boolean;
  created_at: Date;
}

export interface FinalResult {
  id: string;
  event_id: string;
  guest_id: string;
  status: FinalStatus;
  party_size: number;
  reason: string | null;
  created_at: Date;
}

export interface Actual { event_id: string; guest_id: string | null; arrived_count: number; recorded_at: Date }
export interface RuleVersion {
  id: string; prompt: string; dietary_categories: string[];
  status: "suggested" | "approved" | "rejected"; rationale: string | null; approved_at: Date | null; created_at: Date;
}
