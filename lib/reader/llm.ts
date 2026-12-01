/**
 * Where the two LLM calls go. Any OpenAI-compatible chat-completions API works.
 * Default: OpenRouter. For Google Gemini directly, set
 *   LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
 *   LLM_API_KEY=<Gemini API key>, LLM_MODEL=gemini-3.5-flash, LLM_REASONING_EFFORT=none, MISREAD_MODEL=gemini-3.1-pro-preview
 */
export function llmUrl(env: Record<string, string | undefined> = process.env): string {
  return `${(env.LLM_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/$/, "")}/chat/completions`;
}
export function llmKey(env: Record<string, string | undefined> = process.env): string {
  return env.LLM_API_KEY || env.OPENROUTER_API_KEY || "";
}
