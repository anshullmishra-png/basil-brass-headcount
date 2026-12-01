import { z } from "zod";

export const DIETARY = ["vegetarian", "vegan", "jain", "eggetarian", "gluten_free", "nut_allergy", "dairy_free", "halal"] as const;

/** Schema factory: `categories` lets an approved rule version add dietary categories. */
export function makeReadingSchema(categories: readonly string[] = DIETARY) {
  const diet = z.string().refine((s) => categories.includes(s) || /^other:.+/.test(s), "unknown dietary value");
  return z.object({
  attendance: z.enum(["yes", "no", "unclear"]),
  plus_ones: z.number().int().min(0).max(5),
  dietary: z.array(diet),
  plus_one_dietary: z.array(diet),
  opt_out: z.boolean(),
  confidence: z.number().min(0).max(1),
  evidence: z.string().max(300),
  });
}

export const ReplyReadingSchema = makeReadingSchema();

export const replyReadingJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["attendance", "plus_ones", "dietary", "plus_one_dietary", "opt_out", "confidence", "evidence"],
  properties: {
    attendance: { type: "string", enum: ["yes", "no", "unclear"] },
    plus_ones: { type: "integer", minimum: 0, maximum: 5 },
    dietary: { type: "array", items: { type: "string" } },
    plus_one_dietary: { type: "array", items: { type: "string" } },
    opt_out: { type: "boolean" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    evidence: { type: "string" },
  },
} as const;
