import type { Actual, Event, FinalResult, Guest, Message, RuleVersion, StoredReading } from "../types";

/** Persistence port. Supabase in prod, memory in tests/simulation. */
export interface Store {
  createEvent(e: Omit<Event, "id" | "created_at">, guests: Omit<Guest, "id" | "event_id">[]): Promise<{ event: Event; guests: Guest[] }>;
  getEvent(id: string): Promise<Event | null>;
  getEventByCode(code: string): Promise<Event | null>;
  listEvents(): Promise<Event[]>;
  listOpenEvents(): Promise<Event[]>;
  /** Compare-and-set: sets closed_at only if null. Returns false if already closed. */
  markClosed(eventId: string, at: Date): Promise<boolean>;

  listGuests(eventId: string): Promise<Guest[]>; // ordered by sheet_order
  getGuest(id: string): Promise<Guest | null>;
  getGuestByToken(token: string): Promise<Guest | null>;
  updateGuest(id: string, patch: Partial<Guest>): Promise<Guest>;

  /** Inserts a message row. If idempotency_key already exists, returns null and inserts nothing. */
  claimMessage(m: Omit<Message, "id">): Promise<Message | null>;
  updateMessage(id: string, patch: Partial<Message>): Promise<void>;
  listMessages(filter?: { eventId?: string; guestId?: string; direction?: "in" | "out" }): Promise<Message[]>;
  findMessageByProviderId(providerId: string): Promise<Message | null>;

  saveReading(r: Omit<StoredReading, "id" | "created_at">): Promise<StoredReading>;
  listReadings(filter?: { eventId?: string; guestId?: string }): Promise<StoredReading[]>;
  updateReading(id: string, patch: Partial<StoredReading>): Promise<void>;

  saveFinalResults(rows: Omit<FinalResult, "id" | "created_at">[]): Promise<void>;
  listFinalResults(eventId: string): Promise<FinalResult[]>;

  saveActuals(rows: Omit<Actual, "recorded_at">[]): Promise<void>;
  listActuals(eventId: string): Promise<Actual[]>;
  saveRuleVersion(r: Omit<RuleVersion, "id" | "created_at">): Promise<RuleVersion>;
  updateRuleVersion(id: string, patch: Partial<RuleVersion>): Promise<void>;
  listRuleVersions(): Promise<RuleVersion[]>;
  latestApprovedRuleVersion(): Promise<RuleVersion | null>;
}
