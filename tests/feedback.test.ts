import { describe, it, expect } from "vitest";
import { accuracyReport } from "../lib/feedback/accuracy";
import { insights } from "../lib/feedback/insights";
import { findAndSaveSuggestions, suggestFixes } from "../lib/feedback/misreadFinder";
import { systemPrompt, promptVersion } from "../lib/reader/prompt";
import { postProcess } from "../lib/reader/readReply";
import { MemoryStore } from "../lib/store/memory";
import type { FinalResult, StoredReading } from "../lib/types";
import { makeEvent, makeGuest } from "./helpers";

const fin = (guest_id: string, status: FinalResult["status"], party_size: number): FinalResult =>
  ({ id: guest_id, event_id: "ev-id-1", guest_id, status, party_size, reason: null, created_at: new Date() });
const reading = (wrong: boolean): Omit<StoredReading, "id" | "created_at"> => ({
  message_id: "m", guest_id: "g", reading: { attendance: "yes", plus_ones: 0, dietary: [], plus_one_dietary: [], opt_out: false, confidence: 0.9, evidence: "pescatarian" },
  confidence: 0.9, model: "x", prompt_version: "v", rule_version_id: null, host_marked_wrong: wrong,
});
const mockFetch = (content: string, ok = true) => (async () => ({ ok, json: async () => ({ choices: [{ message: { content } }] }) })) as unknown as typeof fetch;

describe("accuracyReport", () => {
  const g1 = makeGuest(), g2 = makeGuest(), g3 = makeGuest();
  const finals = [fin(g1.id, "ATTENDING", 2), fin(g2.id, "ATTENDING", 1), fin(g3.id, "DECLINED", 0)];
  it("per-guest actuals", () => {
    const r = accuracyReport(finals, [g1, g2, g3], [
      { event_id: "e", guest_id: g1.id, arrived_count: 2, recorded_at: new Date() },
      { event_id: "e", guest_id: g2.id, arrived_count: 0, recorded_at: new Date() },
    ], []);
    expect(r).toMatchObject({ predictedTotal: 3, actualTotal: 2, absError: 1 });
    expect(r.perGuest.map((p) => p.match)).toEqual([true, false, true]);
  });
  it("single total row", () => {
    const r = accuracyReport(finals, [g1, g2, g3], [{ event_id: "e", guest_id: null, arrived_count: 5, recorded_at: new Date() }], []);
    expect(r).toMatchObject({ predictedTotal: 3, actualTotal: 5, absError: 2 });
    expect(r.perGuest[0].match).toBeNull();
  });
  it("returns marked-wrong readings", () => {
    const rs = [{ ...reading(true), id: "1", created_at: new Date() }, { ...reading(false), id: "2", created_at: new Date() }];
    expect(accuracyReport([], [], [], rs).misreads.map((m) => m.id)).toEqual(["1"]);
  });
});

describe("insights", () => {
  it("rates and trend", () => {
    const a = makeGuest({ clarification_sent: true }), b = makeGuest();
    const out = insights([{
      event: makeEvent({ event_code: "EV-01" }), guests: [a, b], finalResults: [fin(a.id, "ATTENDING", 1), fin(b.id, "NO_REPLY", 0)],
      actuals: [{ event_id: "e", guest_id: null, arrived_count: 4, recorded_at: new Date() }],
    }]);
    expect(out.noReplyRate).toBe(0.5);
    expect(out.clarificationRate).toBe(0.5);
    expect(out.absErrorTrend).toEqual([{ event_code: "EV-01", absError: 3 }]);
  });
});

describe("misreadFinder", () => {
  const good = JSON.stringify({ suggestions: [
    { kind: "prompt_addition", text: "Treat 'pescatarian' as other:pescatarian.", rationale: "missed" },
    { kind: "new_dietary_category", text: "Pescatarian", rationale: "common" },
  ] });
  it("saves valid suggestions as suggested, never approved", async () => {
    const store = new MemoryStore();
    await store.saveReading(reading(true));
    const saved = await findAndSaveSuggestions(store, mockFetch(good));
    expect(saved).toHaveLength(2);
    expect((await store.listRuleVersions()).every((r) => r.status === "suggested" && r.approved_at === null)).toBe(true);
    expect(await store.latestApprovedRuleVersion()).toBeNull();
    expect(saved[1].dietary_categories).toContain("pescatarian");
  });
  it("invalid JSON saves nothing", async () => {
    const store = new MemoryStore();
    await store.saveReading(reading(true));
    expect(await findAndSaveSuggestions(store, mockFetch("not json"))).toHaveLength(0);
    expect(await suggestFixes([], "", [], { fetchImpl: mockFetch(good) })).toEqual([]);
    expect(await store.listRuleVersions()).toHaveLength(0);
  });
  it("approval flows into latestApproved and reader prompt/schema", async () => {
    const store = new MemoryStore();
    await store.saveReading(reading(true));
    const [add, rv] = await findAndSaveSuggestions(store, mockFetch(good));
    await store.updateRuleVersion(rv.id, { status: "approved", approved_at: new Date() });
    const latest = await store.latestApprovedRuleVersion();
    expect(latest?.id).toBe(rv.id);
    expect(systemPrompt(latest!.dietary_categories, latest!.prompt)).toContain("pescatarian");
    expect(systemPrompt(undefined, add.prompt)).toContain("Treat 'pescatarian'");
    expect(promptVersion(rv.id)).toContain(rv.id);
    const raw = { ...reading(false).reading, dietary: ["pescatarian"] };
    expect(postProcess(raw, "yes", latest!.dietary_categories).dietary).toEqual(["pescatarian"]);
    expect(postProcess(raw, "yes").evidence).toBe("invalid_model_output");
  });
});
