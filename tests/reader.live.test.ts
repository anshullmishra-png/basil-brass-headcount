import { describe, it, expect } from "vitest";
import fixtures from "./fixtures/replies.json";
import { readReply } from "../lib/reader/readReply";
import { isAutoReply } from "../lib/reader/clean";

type Fixture = (typeof fixtures)[number];

const sorted = (xs: string[]) => [...xs].sort();
const same = (a: string[], b: string[]) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** Run `fn` over `items` with at most `n` in flight. */
async function mapPool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

describe.skipIf(process.env.READER_LIVE !== "1")("reader live accuracy (OpenRouter)", () => {
  it("reads every non-auto-reply fixture with >= 95% accuracy", async () => {
    const cases = (fixtures as Fixture[]).filter(
      (f) => !isAutoReply(f.subject, f.body, f.headers as Record<string, string>),
    );

    const results = await mapPool(cases, 4, async (f) => {
      const { reading } = await readReply({
        guestName: f.guestName,
        emailBody: f.body,
        isClarificationReply: f.isClarificationReply,
      });
      const e = f.expected;
      const ok =
        reading.attendance === e.attendance &&
        reading.plus_ones === e.plus_ones &&
        reading.opt_out === e.opt_out &&
        same(reading.dietary, e.dietary) &&
        same(reading.plus_one_dietary, e.plus_one_dietary);
      return { f, reading, ok };
    });

    const misses = results.filter((r) => !r.ok);
    for (const { f, reading } of misses) {
      console.log(
        `MISS ${f.id} "${f.body.slice(0, 60).replace(/\n/g, " ")}"\n` +
          `  expected: ${JSON.stringify(f.expected)}\n` +
          `  got:      ${JSON.stringify({
            attendance: reading.attendance,
            plus_ones: reading.plus_ones,
            dietary: reading.dietary,
            plus_one_dietary: reading.plus_one_dietary,
            opt_out: reading.opt_out,
          })}`,
      );
    }

    const accuracy = (results.length - misses.length) / results.length;
    console.log(
      `Reader accuracy: ${(accuracy * 100).toFixed(1)}% (${results.length - misses.length}/${results.length})`,
    );
    expect(accuracy).toBeGreaterThanOrEqual(0.95);
  }, 180_000);
});
