import { describe, expect, it } from "vitest";
import { llmKey, llmUrl } from "../../lib/reader/llm";

describe("LLM endpoint config", () => {
  it("defaults to OpenRouter and its key", () => {
    expect(llmUrl({})).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(llmKey({ OPENROUTER_API_KEY: "or" })).toBe("or");
  });
  it("uses LLM_BASE_URL and LLM_API_KEY when set (e.g. Gemini)", () => {
    const env = { LLM_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai/", LLM_API_KEY: "g", OPENROUTER_API_KEY: "or" };
    expect(llmUrl(env)).toBe("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    expect(llmKey(env)).toBe("g");
  });
});
