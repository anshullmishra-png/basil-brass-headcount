# ADR-0001: Different models per job
**Status:** accepted. **Context:** owner asked not to use one model for everything; cost matters (≈15 events × ~100 replies/month).
**Decision:** reply reader = cheap fast model (`LLM_MODEL`, Gemini Flash); misread finder = stronger reasoning model (`MISREAD_MODEL`); both via OpenRouter, both env-configured. Build work split Opus (design, safety-critical logic) / Sonnet (modules) / Haiku (fixtures, docs).
**Consequence:** reader accuracy is gated by the fixture test on whatever `LLM_MODEL` is set to; changing it requires re-running `npm run test:reader`.
