import { defineConfig } from "vitest/config";
import path from "node:path";
import { existsSync } from "node:fs";
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile?.(".env.local");
const hasDb = !!process.env.DATABASE_URL;
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } }, // tsconfig keeps jsx "preserve" for Next.js; tests that render pages need it compiled
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: { include: ["tests/**/*.test.ts"], exclude: [...(process.env.TC === "1" ? [] : ["tests/tc/**"]), ...(process.env.PERF === "1" ? [] : ["tests/**/*.perf.test.ts"]), ...(process.env.READER_LIVE === "1" ? [] : ["tests/**/*.live.test.ts"]), ...(hasDb ? [] : ["tests/**/*.pg.test.ts"])] },
});
