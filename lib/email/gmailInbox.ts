import type { AppDeps } from "../deps";
import { processInbound, TOKEN } from "../guests/processReply";

/**
 * Reads guests' replies from the sending Gmail mailbox (no inbound domain needed).
 * Invites go out with Reply-To mailbox+rsvp-TOKEN@gmail.com, which Gmail delivers to the same inbox.
 * Each tick: list the last 2 days of inbox mail, keep only messages that carry a reply token or answer one
 * of our emails (In-Reply-To / References) and are not stored yet, hand each to processInbound, then mark
 * it read. Anything else in the mailbox is never opened in full and never marked read.
 * Uses the same OAuth client and refresh token as sending (scope https://mail.google.com/).
 */

type Fetch = typeof fetch;
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export function gmailInboxConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return env.EMAIL_PROVIDER === "smtp" && !env.INBOUND_DOMAIN && !!(env.GOOGLE_REFRESH_TOKEN && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export async function gmailAccessToken(env: Record<string, string | undefined>, f: Fetch = fetch): Promise<string> {
  const r = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "", client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: env.GOOGLE_REFRESH_TOKEN ?? "", grant_type: "refresh_token",
    }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (j.error === "invalid_grant") {
    // Google no longer accepts GOOGLE_REFRESH_TOKEN (expired, revoked, or the OAuth app is still in "Testing",
    // where tokens last 7 days). Nothing can be sent or read until it is re-issued.
    throw new Error("gmail token refresh failed (invalid_grant): GOOGLE_REFRESH_TOKEN is expired or revoked; re-run scripts/google-oauth.mjs, update the env var and redeploy");
  }
  if (!j.access_token) throw new Error(`gmail token refresh failed (${j.error ?? `HTTP ${r.status}`})`);
  return j.access_token;
}

/** Parses a Gmail API response, failing with the HTTP status instead of a JSON parse error on an HTML error page. */
export async function gmailJson<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) throw new Error(`gmail ${what} returned HTTP ${res.status}`);
  const text = await res.text();
  try { return JSON.parse(text) as T; } catch { throw new Error(`gmail ${what} returned non-JSON (HTTP ${res.status}): ${text.slice(0, 80)}`); }
}

interface Part { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] }
interface GmailMessage { id: string; internalDate?: string; payload?: Part }

const b64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

export function headerMap(m: GmailMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const h of m.payload?.headers ?? []) out[h.name] = out[h.name] ? `${out[h.name]}, ${h.value}` : h.value;
  return out;
}
const get = (h: Record<string, string>, name: string) => Object.entries(h).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

/** Plain-text body: the first text/plain part, else text/html with tags stripped. */
export function bodyText(p: Part | undefined): string {
  if (!p) return "";
  const find = (q: Part, type: string): string | null => {
    if (q.mimeType === type && q.body?.data) return b64url(q.body.data);
    for (const c of q.parts ?? []) { const t = find(c, type); if (t !== null) return t; }
    return null;
  };
  const plain = find(p, "text/plain");
  if (plain !== null) return plain;
  const html = find(p, "text/html");
  if (html !== null) return html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return p.body?.data ? b64url(p.body.data) : "";
}

const addresses = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ids = (v: string | undefined) => (v ?? "").match(/<[^>]+>/g) ?? [];

/** deferred: messages left for the next tick because this pass ran out of time; only present when > 0. */
export interface PollResult { scanned: number; processed: number; errors: number; deferred?: number }

/**
 * Time budget for one pass. cron-job.org gives up on a request after 30 s, so the inbox read stops starting new
 * messages after this long and leaves the rest (newer mail) for the next tick, a minute later.
 */
export const INBOX_BUDGET_MS = 20_000;
const METADATA_CONCURRENCY = 10;

/** Runs fn over items with at most `limit` in flight; results keep the input order, failures included. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try { out[i] = { status: "fulfilled", value: await fn(items[i]) }; } catch (reason) { out[i] = { status: "rejected", reason }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function pollGmailInbox(deps: AppDeps, env: Record<string, string | undefined> = process.env, f: Fetch = fetch,
  budgetMs = INBOX_BUDGET_MS, wallClock: () => number = Date.now): Promise<PollResult> {
  const started = wallClock();
  const token = await gmailAccessToken(env, f);
  const auth = { Authorization: `Bearer ${token}` };
  // Read or unread: Gmail may mark mail as read on its own (e.g. a message to yourself). Replies already stored
  // are skipped by Message-ID below. No "-from:me": a guest may share the host's mailbox (e.g. a self-test);
  // our own outgoing mail never carries a token in To or an In-Reply-To of ours, so it is skipped too.
  const q = encodeURIComponent("in:inbox newer_than:2d");
  const list = await gmailJson<{ messages?: { id: string }[] }>(await f(`${API}/messages?maxResults=50&q=${q}`, { headers: auth }), "list");
  const out: PollResult = { scanned: 0, processed: 0, errors: 0 };

  // Oldest first, so a guest's replies are applied in the order they were sent.
  const ids_ = (list.messages ?? []).reverse();
  // Headers are fetched in parallel (each Gmail call takes ~0.5 s; 40 of them in a row took ~20 s).
  // Messages are still handled one at a time, oldest first, below.
  const metas = await mapLimit(ids_, METADATA_CONCURRENCY, ({ id }) =>
    f(`${API}/messages/${id}?format=metadata&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Delivered-To&metadataHeaders=X-Original-To&metadataHeaders=In-Reply-To&metadataHeaders=References&metadataHeaders=Message-ID`, { headers: auth })
      .then((r) => gmailJson<GmailMessage>(r, "metadata")));
  for (const [i, { id }] of ids_.entries()) {
    if (wallClock() - started >= budgetMs) { out.deferred = ids_.length - i; break; }
    out.scanned++;
    try {
      const m = metas[i];
      if (m.status === "rejected") throw m.reason;
      const meta = m.value;
      const mh = headerMap(meta);
      const recipients = [...addresses(get(mh, "To")), ...addresses(get(mh, "Cc")), ...addresses(get(mh, "Delivered-To")), ...addresses(get(mh, "X-Original-To"))];
      const hasToken = recipients.some((a) => TOKEN.test(a));
      let inReplyTo = ids(get(mh, "In-Reply-To"))[0];
      let ours = false;
      for (const ref of [...ids(get(mh, "In-Reply-To")), ...ids(get(mh, "References")).reverse()]) {
        if (await deps.store.findMessageByProviderId(ref)) { ours = true; inReplyTo = ref; break; }
      }
      if (!hasToken && !ours) continue; // not an RSVP reply: leave it alone
      const messageId = get(mh, "Message-ID")?.trim() || `gmail:${id}`;
      if (await deps.store.findMessageByProviderId(messageId)) continue; // already processed on an earlier tick

      const full = await gmailJson<GmailMessage>(await f(`${API}/messages/${id}?format=full`, { headers: auth }), "message");
      const h = headerMap(full);
      h["Message-ID"] = messageId; // de-duplicates re-reads
      await processInbound(deps, {
        from: get(h, "From") ?? "", to: recipients.map((a) => a.replace(/^.*<([^>]+)>.*$/, "$1")), subject: get(h, "Subject") ?? "",
        body: bodyText(full.payload), headers: h, inReplyTo, receivedAt: full.internalDate ? new Date(Number(full.internalDate)) : deps.clock.now(),
      });
      await gmailJson(await f(`${API}/messages/${id}/modify`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ removeLabelIds: ["UNREAD"] }) }), "mark-read");
      out.processed++;
    } catch (e) {
      out.errors++;
      console.error(`gmail inbox: message ${id} failed: ${(e as Error).message}`);
    }
  }
  return out;
}
