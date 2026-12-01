import type { ReplyReading } from "../types";
import { cleanReply, HEDGE } from "./clean";
import { promptVersion, systemPrompt, userPrompt } from "./prompt";
import { makeReadingSchema, replyReadingJsonSchema } from "./schema";
import { llmKey, llmUrl } from "./llm";

export interface ReadInput { guestName: string; emailBody: string; isClarificationReply: boolean }
export interface ReadOutput { reading: ReplyReading; model: string; promptVersion: string; raw: string | null }
export type Reader = (input: ReadInput, opts?: { dietaryCategories?: string[]; extraInstructions?: string | null; ruleVersionId?: string | null }) => Promise<ReadOutput>;

export const CONFIDENCE_FLOOR = 0.7;

export const unclearReading = (evidence = ""): ReplyReading => ({
  attendance: "unclear", plus_ones: 0, dietary: [], plus_one_dietary: [], opt_out: false, confidence: 0, evidence,
});

/** Deterministic post-rules applied to any model output (HR-11). */
export function postProcess(rawJson: unknown, cleanedText: string, categories?: readonly string[]): ReplyReading {
  const parsed = makeReadingSchema(categories).safeParse(rawJson);
  if (!parsed.success) return unclearReading("invalid_model_output");
  const r = { ...parsed.data };
  if (r.confidence < CONFIDENCE_FLOOR || HEDGE.test(cleanedText)) {
    r.attendance = "unclear";
  }
  return r;
}

/** OpenAI-compatible LLM call (OpenRouter by default, see llm.ts). Model from LLM_MODEL (ADR-0001). */
export const readReply: Reader = async ({ guestName, emailBody, isClarificationReply }, opts) => {
  const model = process.env.LLM_MODEL || "google/gemini-2.5-flash";
  const text = cleanReply(emailBody);
  const PROMPT_VERSION = promptVersion(opts?.ruleVersionId);
  if (!text) return { reading: unclearReading("empty"), model, promptVersion: PROMPT_VERSION, raw: null };
  let raw: string | null = null;
  try {
    const res = await fetch(llmUrl(), {
      method: "POST",
      headers: { Authorization: `Bearer ${llmKey()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          { role: "system", content: systemPrompt(opts?.dietaryCategories, opts?.extraInstructions) },
          { role: "user", content: userPrompt(guestName, text.slice(0, 4000), isClarificationReply) },
        ],
        response_format: { type: "json_schema", json_schema: { name: "reply_reading", strict: true, schema: replyReadingJsonSchema } },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`llm ${res.status}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    raw = data.choices?.[0]?.message?.content ?? null;
    const json = raw ? JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim()) : null;
    return { reading: postProcess(json, text, opts?.dietaryCategories), model, promptVersion: PROMPT_VERSION, raw };
  } catch {
    return { reading: unclearReading("reader_error"), model, promptVersion: PROMPT_VERSION, raw };
  }
};
