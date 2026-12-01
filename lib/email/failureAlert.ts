/** One job: tell the host when emails for their event failed even after a retry. */
import type { Event, Message } from "../types";
import { sendToHost, type SendDeps } from "./send";
import { sendFailure, type FailedSend } from "./templates";

/** A failed send keeps its row with the key renamed "<key>:failed:<id>"; this returns "<key>". */
export const baseKey = (m: Message) => (m.idempotency_key ?? "").split(":failed:")[0];
const failedAt = (m: Message) => +(m.sent_at ?? 0);

/**
 * Emails that failed at least twice (first try + a retry) with a failure newer than `since`, i.e. not yet reported.
 * Each says whether it has since been delivered.
 */
export function failuresToReport(out: Message[], since: number): FailedSend[] {
  const sent = new Map(out.filter((m) => m.status === "sent" && m.kind !== "send_failure").map((m) => [m.idempotency_key, m]));
  const fails = new Map<string, Message[]>();
  for (const m of out) if (m.status === "failed" && m.kind !== "send_failure") fails.set(baseKey(m), [...(fails.get(baseKey(m)) ?? []), m]);
  return [...fails.entries()]
    .filter(([, ms]) => ms.length >= 2 && Math.max(...ms.map(failedAt)) > since)
    .map(([k, ms]) => ({ kind: ms[0].kind, to: ms[0].to_email ?? "", attempts: ms.length, delivered: sent.has(k) }));
}

/**
 * Sends the host an alert when emails failed even after a retry: at most one per event per hour, each failure reported once.
 * The sending itself keeps retrying every minute (tick). If the alert can't be sent either, it is retried too.
 */
export async function alertHostOfFailures(deps: SendDeps, event: Event): Promise<boolean> {
  const out = await deps.store.listMessages({ eventId: event.id, direction: "out" });
  const lastAlert = Math.max(0, ...out.filter((m) => m.kind === "send_failure" && m.status === "sent").map((m) => +m.sent_at!));
  const failed = failuresToReport(out, lastAlert);
  if (failed.length === 0) return false;
  const hour = Math.floor(+deps.clock.now() / 3_600_000);
  const r = await sendToHost(deps, event, event.host_email, "send_failure", `${event.id}:send_failure:${hour}`, sendFailure(event, failed));
  return r.sent;
}
