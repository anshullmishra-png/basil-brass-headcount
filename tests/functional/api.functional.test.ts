/**
 * FUNCTIONAL TESTS: each API route is called through its real handler (request in, response out) and checked against
 * what the spec says it must do. Dependencies are swapped for in-memory fakes, so no database or email is touched.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Webhook } from "svix";
import { makeDeps, roster, setupEvent, sentOut, type TestDeps } from "../support";

const h = vi.hoisted(() => ({ deps: null as unknown as TestDeps, received: null as unknown as Record<string, unknown> }));
vi.mock("@/lib/deps", () => ({ getDeps: async () => h.deps }));
vi.mock("@/lib/email/resend", async (orig) => ({ ...(await orig<typeof import("@/lib/email/resend")>()), fetchReceivedEmail: async () => h.received }));

import { POST as upload } from "@/app/api/upload/route";
import { GET as tickGet, POST as tickPost } from "@/app/api/tick/route";
import { POST as inboundPostmark } from "@/app/api/inbound/route";
import { POST as inboundResend } from "@/app/api/inbound/resend/route";
import { POST as actuals } from "@/app/api/events/[id]/actuals/route";
import { POST as markWrong } from "@/app/api/readings/[id]/mark-wrong/route";
import { POST as approve } from "@/app/api/rules/[id]/approve/route";
import { POST as reject } from "@/app/api/rules/[id]/reject/route";
import { POST as suggest } from "@/app/api/rules/suggest/route";

const PASS = "test-passcode", CRON = "cron-secret", INBOUND = "inbound-secret";
const RESEND_SECRET = "whsec_" + Buffer.from("0123456789abcdef0123456789abcdef").toString("base64");
const URL0 = "http://localhost";

beforeEach(() => {
  h.deps = makeDeps();
  vi.stubEnv("ADMIN_PASSCODE", PASS);
  vi.stubEnv("CRON_SECRET", CRON);
  vi.stubEnv("INBOUND_WEBHOOK_SECRET", INBOUND);
  vi.stubEnv("RESEND_WEBHOOK_SECRET", RESEND_SECRET);
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const admin = (path: string, body?: unknown, pass = PASS) =>
  new Request(`${URL0}${path}`, { method: "POST", headers: { "x-admin-passcode": pass, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

function uploadReq(file: Blob | null, passcode: string | null = PASS) {
  const fd = new FormData();
  if (passcode !== null) fd.set("passcode", passcode);
  if (file) fd.set("file", new File([file], "guests.xlsx"));
  return new Request(`${URL0}/api/upload`, { method: "POST", body: fd });
}
const xlsx = (o = {}) => new Blob([new Uint8Array(roster(o))]);

describe("POST /api/upload", () => {
  it("valid file + right passcode: creates the event, sends nothing yet", async () => {
    const res = await upload(uploadReq(xlsx({ guests: 3 })));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json).toMatchObject({ ok: true, errors: [] });
    expect(await h.deps.store.getEvent(json.eventId)).not.toBeNull();
    expect(h.deps.provider.sent).toHaveLength(0);
  });
  it("wrong passcode: 401, nothing created", async () => {
    const res = await upload(uploadReq(xlsx(), "nope"));
    expect(res.status).toBe(401);
    expect(await h.deps.store.listEvents()).toHaveLength(0);
  });
  it("edge: passcode of a different length is rejected, not crashed", async () => {
    expect((await upload(uploadReq(xlsx(), PASS + "x"))).status).toBe(401);
    expect((await upload(uploadReq(xlsx(), ""))).status).toBe(401);
  });
  it("edge: with no ADMIN_PASSCODE configured, uploads need no passcode", async () => {
    vi.stubEnv("ADMIN_PASSCODE", "");
    const res = await upload(uploadReq(xlsx(), ""));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
  it("edge: no file chosen -> 400", async () => {
    expect((await upload(uploadReq(null))).status).toBe(400);
  });
  it("edge: body is not a form -> 400", async () => {
    const res = await upload(new Request(`${URL0}/api/upload`, { method: "POST", body: "plain text", headers: { "content-type": "text/plain" } }));
    expect(res.status).toBe(400);
  });
  it("edge: file over 2 MB -> 413", async () => {
    const res = await upload(uploadReq(new Blob([new Uint8Array(2 * 1024 * 1024 + 1)])));
    expect(res.status).toBe(413);
  });
  it("edge: a file of exactly 2 MB is accepted for reading (then rejected as not a workbook)", async () => {
    const json = await (await upload(uploadReq(new Blob([new Uint8Array(2 * 1024 * 1024)])))).json();
    expect(json.ok).toBe(false);
    expect(json.errors).toEqual(["The file could not be read as an Excel workbook."]);
  });
  it("invalid file with a host email: errors go to the host by email, guests get nothing", async () => {
    const json = await (await upload(uploadReq(xlsx({ capacity: 0 })))).json();
    expect(json).toMatchObject({ ok: false, showOnPage: false });
    expect(h.deps.provider.sent.map((e) => e.to)).toEqual(["host@example.com"]);
  });
  it("invalid file with no usable host email: errors are shown on the page, no email at all", async () => {
    const json = await (await upload(uploadReq(xlsx({ host: "" })))).json();
    expect(json).toMatchObject({ ok: false, showOnPage: true });
    expect(h.deps.provider.sent).toHaveLength(0);
  });
  it("edge: uploading the same event code twice is refused", async () => {
    await upload(uploadReq(xlsx()));
    const json = await (await upload(uploadReq(xlsx()))).json();
    expect(json.ok).toBe(false);
    expect(json.errors).toEqual(["Event EV-01 already exists."]);
  });
});

describe("/api/tick (cron)", () => {
  const req = (auth?: string, method = "POST") => new Request(`${URL0}/api/tick`, { method, headers: auth ? { authorization: auth } : {} });
  it("right Bearer secret: runs the scheduler and returns counts", async () => {
    await setupEvent(h.deps, { guests: 4 });
    const res = await tickPost(req(`Bearer ${CRON}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ invites: 4, reminders: 0, closed: 0 });
  });
  it("emails failing at the provider (e.g. a dead Gmail token): 503 so the cron service flags the run", async () => {
    await setupEvent(h.deps, { guests: 2 });
    h.deps.provider.failAll = true;
    const res = await tickPost(req(`Bearer ${CRON}`));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ invites: 0, failed: 2, lastError: "provider_error: fake provider failure" });
  });
  it("Gmail inbox token rejected: 503 with the reason, and the scheduler pass still runs", async () => {
    await setupEvent(h.deps, { guests: 1 });
    vi.stubEnv("EMAIL_PROVIDER", "smtp");
    vi.stubEnv("INBOUND_DOMAIN", "");
    vi.stubEnv("GOOGLE_CLIENT_ID", "i"); vi.stubEnv("GOOGLE_CLIENT_SECRET", "s"); vi.stubEnv("GOOGLE_REFRESH_TOKEN", "dead");
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })) as typeof fetch;
    try {
      const res = await tickPost(req(`Bearer ${CRON}`));
      expect(res.status).toBe(503);
      const json = await res.json();
      expect(json.invites).toBe(1);
      expect(json.inbox.error).toMatch(/invalid_grant.*GOOGLE_REFRESH_TOKEN is expired or revoked/);
    } finally { globalThis.fetch = realFetch; vi.unstubAllEnvs(); }
  });
  it("GET works the same way (Vercel-style cron)", async () => {
    expect((await tickGet(req(`Bearer ${CRON}`, "GET"))).status).toBe(200);
  });
  it.each([
    ["no header", undefined],
    ["wrong secret", "Bearer wrong"],
    ["wrong scheme", `Basic ${CRON}`],
    ["lower-case scheme", `bearer ${CRON}`],
    ["empty bearer", "Bearer "],
  ])("edge: %s -> 401 and nothing is sent", async (_, auth) => {
    await setupEvent(h.deps, { guests: 2 });
    expect((await tickPost(req(auth))).status).toBe(401);
    expect(h.deps.provider.sent).toHaveLength(0);
  });
  it("edge: CRON_SECRET unset -> 401 even for 'Bearer ' + empty", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await tickPost(req("Bearer "))).status).toBe(401);
  });
});

describe("POST /api/inbound (Postmark-style webhook)", () => {
  const payload = (to: string, body: string, messageId = "m-1") => ({ From: "guest1@example.com", To: to, Subject: "Re: invitation", TextBody: body, MessageID: messageId, Headers: [] });
  const req = (body: unknown, opts: { query?: string; auth?: string } = {}) =>
    new Request(`${URL0}/api/inbound${opts.query ?? ""}`, { method: "POST", headers: { "content-type": "application/json", ...(opts.auth ? { authorization: opts.auth } : {}) }, body: JSON.stringify(body) });

  it("secret in the query: reply is matched and applied", async () => {
    const { guests } = await setupEvent(h.deps, { guests: 2 });
    const res = await inboundPostmark(req(payload(`rsvp+${guests[0].reply_token}@in.test`, "yes +1"), { query: `?secret=${INBOUND}` }));
    expect(await res.json()).toMatchObject({ matched: true, action: "none" }); // "none" = applied, no follow-up email needed
    expect((await h.deps.store.getGuest(guests[0].id))!.plus_ones).toBe(1);
  });
  it("Basic auth with the secret as password is accepted", async () => {
    const { guests } = await setupEvent(h.deps);
    const auth = "Basic " + Buffer.from(`postmark:${INBOUND}`).toString("base64");
    expect((await inboundPostmark(req(payload(`rsvp+${guests[0].reply_token}@in.test`, "yes"), { auth }))).status).toBe(200);
  });
  it.each([["no secret", {}], ["wrong query secret", { query: "?secret=bad" }], ["wrong basic password", { auth: "Basic " + Buffer.from("u:bad").toString("base64") }]])(
    "edge: %s -> 401", async (_, opts) => {
      expect((await inboundPostmark(req(payload("rsvp+x@in.test", "yes"), opts))).status).toBe(401);
    });
  it("edge: unknown token is stored as unmatched and changes no guest", async () => {
    await setupEvent(h.deps);
    expect(await (await inboundPostmark(req(payload("rsvp+doesnotexist@in.test", "yes"), { query: `?secret=${INBOUND}` }))).json()).toMatchObject({ matched: false, action: "unmatched" });
  });
  it("edge: the same webhook delivered twice is processed once", async () => {
    const { guests } = await setupEvent(h.deps);
    const p = payload(`rsvp+${guests[0].reply_token}@in.test`, "maybe");
    await inboundPostmark(req(p, { query: `?secret=${INBOUND}` }));
    expect(await (await inboundPostmark(req(p, { query: `?secret=${INBOUND}` }))).json()).toMatchObject({ action: "duplicate" });
    expect((await sentOut(h.deps)).filter((m) => m.kind === "clarification")).toHaveLength(1);
  });
});

describe("POST /api/inbound/resend (signed webhook)", () => {
  function signed(evt: unknown, secret = RESEND_SECRET) {
    const raw = JSON.stringify(evt), id = "msg_1", ts = new Date();
    const sig = new Webhook(secret).sign(id, ts, raw);
    return new Request(`${URL0}/api/inbound/resend`, { method: "POST", body: raw, headers: { "svix-id": id, "svix-timestamp": String(Math.floor(+ts / 1000)), "svix-signature": sig } });
  }
  it("valid signature + email.received: fetches the email and applies the reply", async () => {
    const { guests } = await setupEvent(h.deps);
    h.received = { from: guests[1].email, to: [`rsvp+${guests[1].reply_token}@in.test`], subject: "Re: invitation", text: "yes, vegan", headers: {}, message_id: "<r-1@mail>" };
    const json = await (await inboundResend(signed({ type: "email.received", data: { email_id: "e1" } }))).json();
    expect(json).toMatchObject({ matched: true, action: "none" });
    expect((await h.deps.store.getGuest(guests[1].id))!.dietary).toEqual(["vegan"]);
  });
  it("edge: signature made with another secret -> 401", async () => {
    const other = "whsec_" + Buffer.from("ffffffffffffffffffffffffffffffff").toString("base64");
    expect((await inboundResend(signed({ type: "email.received", data: { email_id: "e1" } }, other))).status).toBe(401);
  });
  it("edge: missing signature headers -> 401", async () => {
    expect((await inboundResend(new Request(`${URL0}/x`, { method: "POST", body: "{}" }))).status).toBe(401);
  });
  it("edge: secret not configured -> 401", async () => {
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");
    expect((await inboundResend(signed({ type: "email.received", data: { email_id: "e1" } }))).status).toBe(401);
  });
  it("edge: other event types are acknowledged and ignored", async () => {
    expect(await (await inboundResend(signed({ type: "email.sent", data: { email_id: "e1" } }))).json()).toEqual({ ignored: true });
    expect(await (await inboundResend(signed({ type: "email.received", data: {} }))).json()).toEqual({ ignored: true });
  });
});

describe("POST /api/events/[id]/actuals", () => {
  it("records a single total", async () => {
    const { eventId } = await setupEvent(h.deps);
    expect((await actuals(admin(`/api/events/${eventId}/actuals`, { total: 7 }), params(eventId))).status).toBe(200);
    expect(await h.deps.store.listActuals(eventId)).toMatchObject([{ guest_id: null, arrived_count: 7 }]);
  });
  it("records per-guest counts", async () => {
    const { eventId, guests } = await setupEvent(h.deps);
    await actuals(admin("/", { perGuest: [{ guest_id: guests[0].id, arrived_count: 2 }] }), params(eventId));
    expect(await h.deps.store.listActuals(eventId)).toMatchObject([{ guest_id: guests[0].id, arrived_count: 2 }]);
  });
  it("edge: a total of 0 is valid (nobody came)", async () => {
    const { eventId } = await setupEvent(h.deps);
    expect((await actuals(admin("/", { total: 0 }), params(eventId))).status).toBe(200);
  });
  it.each([["empty body", {}], ["negative total", { total: -1 }], ["fractional total", { total: 2.5 }], ["per-guest over 20", { perGuest: [{ guest_id: "x", arrived_count: 21 }] }], ["empty per-guest list", { perGuest: [] }]])(
    "edge: %s -> 400", async (_, body) => {
      const { eventId } = await setupEvent(h.deps);
      expect((await actuals(admin("/", body), params(eventId))).status).toBe(400);
    });
  it("edge: unknown event -> 404; wrong passcode -> 401", async () => {
    expect((await actuals(admin("/", { total: 1 }), params("nope"))).status).toBe(404);
    expect((await actuals(admin("/", { total: 1 }, "bad"), params("nope"))).status).toBe(401);
  });
});

describe("POST /api/readings/[id]/mark-wrong", () => {
  it("flags the reading; unknown id 404; no passcode 401", async () => {
    const { guests } = await setupEvent(h.deps);
    const { processInbound } = await import("@/lib/guests/processReply");
    await processInbound(h.deps, { from: guests[0].email, to: [`rsvp+${guests[0].reply_token}@in.test`], subject: "Re", body: "yes", receivedAt: h.deps.clock.now() });
    const [r] = await h.deps.store.listReadings();
    expect((await markWrong(admin("/"), params(r.id))).status).toBe(200);
    expect((await h.deps.store.listReadings())[0].host_marked_wrong).toBe(true);
    expect((await markWrong(admin("/"), params("missing"))).status).toBe(404);
    expect((await markWrong(admin("/", undefined, ""), params(r.id))).status).toBe(401);
  });
});

describe("rules: suggest / approve / reject", () => {
  const suggestion = () => h.deps.store.saveRuleVersion({ prompt: "Treat 'count me out' as no.", rationale: "host marked a misread", dietary_categories: ["vegetarian"], status: "suggested", approved_at: null });
  it("approve turns a suggestion into the version the next event uses", async () => {
    const rv = await suggestion();
    expect((await approve(admin("/"), params(rv.id))).status).toBe(200);
    expect((await h.deps.store.latestApprovedRuleVersion())!.id).toBe(rv.id);
    const { eventId } = await setupEvent(h.deps);
    expect((await h.deps.store.getEvent(eventId))!.rule_version_id).toBe(rv.id);
  });
  it("reject leaves no approved version", async () => {
    const rv = await suggestion();
    expect((await reject(admin("/"), params(rv.id))).status).toBe(200);
    expect(await h.deps.store.latestApprovedRuleVersion()).toBeNull();
  });
  it("edge: approving or rejecting twice -> 409; unknown id -> 404; no passcode -> 401", async () => {
    const rv = await suggestion();
    await approve(admin("/"), params(rv.id));
    expect((await approve(admin("/"), params(rv.id))).status).toBe(409);
    expect((await reject(admin("/"), params(rv.id))).status).toBe(409);
    expect((await approve(admin("/"), params("missing"))).status).toBe(404);
    expect((await reject(admin("/", undefined, "x"), params(rv.id))).status).toBe(401);
  });
  it("edge: suggest with no misread replies saves nothing and calls no model", async () => {
    const res = await suggest(admin("/"));
    expect(await res.json()).toEqual({ ok: true, saved: 0 });
  });
});
