import type { Actual, Event, FinalResult, Guest } from "../types";
import { accuracyReport } from "./accuracy";

export interface EventData { event: Event; guests: Guest[]; finalResults: FinalResult[]; actuals: Actual[]; clarificationsSent?: number }
export interface Insights {
  noReplyRate: number; // NO_REPLY finals / guests, across events
  clarificationRate: number; // guests who got a clarification / guests
  absErrorTrend: { event_code: string; absError: number }[]; // only events with actuals
}

const rate = (n: number, d: number) => (d === 0 ? 0 : n / d);

export function insights(events: EventData[]): Insights {
  let guests = 0, noReply = 0, clar = 0;
  const trend: Insights["absErrorTrend"] = [];
  for (const e of events) {
    guests += e.guests.length;
    noReply += e.finalResults.filter((r) => r.status === "NO_REPLY").length;
    clar += e.guests.filter((g) => g.clarification_sent).length;
    if (e.actuals.length) trend.push({ event_code: e.event.event_code, absError: accuracyReport(e.finalResults, e.guests, e.actuals, []).absError });
  }
  return { noReplyRate: rate(noReply, guests), clarificationRate: rate(clar, guests), absErrorTrend: trend };
}
