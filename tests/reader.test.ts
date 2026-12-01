import { describe, it, expect } from "vitest";
import fixtures from "./fixtures/replies.json";
import { cleanReply, isAutoReply } from "../lib/reader/clean";
import { postProcess, CONFIDENCE_FLOOR } from "../lib/reader/readReply";
import type { ReplyReading } from "../lib/types";

type Fixture = (typeof fixtures)[number];
const all = fixtures as Fixture[];

const validYes: ReplyReading = {
  attendance: "yes", plus_ones: 0, dietary: [], plus_one_dietary: [], opt_out: false, confidence: 0.95, evidence: "Yes",
};

describe("reply fixtures", () => {
  it("has at least 34 fixtures with unique ids", () => {
    expect(all.length).toBeGreaterThanOrEqual(34);
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
  });

  it.each(all.map((f) => [f.id, f] as const))("%s isAutoReply matches expectation", (_id, f) => {
    expect(isAutoReply(f.subject, f.body, f.headers as Record<string, string>)).toBe(f.expected.auto_reply);
  });
});

describe("cleanReply", () => {
  it("removes quoted history after the 'wrote:' line", () => {
    const fx = all.find((f) => f.id === "R16")!;
    expect(cleanReply(fx.body)).toBe("Sorry, I can't make it this time.");
  });

  it("drops quoted '>' lines even when no 'wrote:' header is present", () => {
    expect(cleanReply("Yes, I'm in.\n> Please confirm\n> by Friday")).toBe("Yes, I'm in.");
  });

  it("removes a '--' signature block", () => {
    const fx = all.find((f) => f.id === "R17")!;
    expect(cleanReply(fx.body)).toBe("Yes, I'll be there. Looking forward to it.");
  });

  it("removes 'Sent from my' mobile footers", () => {
    expect(cleanReply("Yes, see you there.\nSent from my iPhone")).toBe("Yes, see you there.");
  });

  it("normalises CRLF line endings", () => {
    expect(cleanReply("Yes\r\nbringing my wife")).toBe("Yes\nbringing my wife");
  });
});

describe("postProcess", () => {
  it("returns unclear when the model output has the wrong shape", () => {
    const r = postProcess({ attendance: "yes" }, "Yes");
    expect(r.attendance).toBe("unclear");
    expect(r.evidence).toBe("invalid_model_output");
  });

  it("returns unclear when plus_ones is out of range (9)", () => {
    const r = postProcess({ ...validYes, plus_ones: 9 }, "Yes, with 9 guests");
    expect(r.attendance).toBe("unclear");
  });

  it("returns unclear when confidence is below the floor (0.69)", () => {
    expect(CONFIDENCE_FLOOR).toBe(0.7);
    const r = postProcess({ ...validYes, confidence: 0.69 }, "Yes, I'll come");
    expect(r.attendance).toBe("unclear");
  });

  it("returns unclear when the text hedges ('maybe') even if the model said yes", () => {
    const r = postProcess(validYes, "Maybe I'll come");
    expect(r.attendance).toBe("unclear");
  });

  it("keeps a valid, confident yes as yes", () => {
    const r = postProcess(validYes, "Yes, I'll be there");
    expect(r.attendance).toBe("yes");
    expect(r.confidence).toBe(0.95);
  });
});
