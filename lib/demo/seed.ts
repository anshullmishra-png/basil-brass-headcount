/**
 * Creates realistic DEMO events (codes DEMO-01…03) so the dashboard can be shown without sending email:
 * demo events never deliver mail (isDemoEvent in lib/email/send.ts); their emails are stored as "sent" only.
 * Two events are mid-RSVP (relative to `now`), one closed a day ago with its final results and emails.
 * Uses the app's own allocation and report code, so the numbers are exactly what the app would produce.
 */
import { randomBytes } from "node:crypto";
import { allocate } from "../allocate/allocate";
import { finalReport } from "../report/finalReport";
import type { Store } from "../store/types";
import type { Guest, Message, ReplyReading } from "../types";

const NAMES = ["Aarav Mehta", "Diya Kapoor", "Kabir Singh", "Ananya Iyer", "Rohan Gupta", "Meera Nair", "Vivaan Shah", "Isha Reddy", "Arjun Malhotra", "Saanvi Joshi",
  "Neha Joshi", "Rahul Verma", "Priya Shah", "Aditya Bose", "Tara Menon", "Karan Chawla", "Zoya Khan", "Nikhil Rao", "Pooja Desai", "Siddharth Jain",
  "Ana Torres", "Luca Romano", "Mei Lin", "Hannah Weber", "Omar Haddad", "Sofia Rossi", "Daniel Kim", "Leila Ahmadi", "Tom Becker", "Yuki Tanaka",
  "Ira Banerjee", "Dev Patel", "Riya Sethi", "Manav Kohli", "Kavya Pillai", "Aryan Bhatt", "Nisha Agarwal", "Varun Sood", "Tanvi Kulkarni", "Harsh Vardhan",
  "Simran Gill", "Arnav Tiwari", "Myra Dutta", "Reyansh Saxena", "Avni Mishra", "Ishaan Bakshi", "Kiara Lobo", "Dhruv Arora", "Sana Qureshi", "Yash Thakur",
  "Aisha Siddiqui", "Parth Ghosh", "Naina Bhalla", "Rudra Pandey", "Mira Fernandes", "Ayaan Merchant", "Jiya Chopra", "Krish Hegde", "Anika Rao", "Vihaan Dhillon"];

type R = { body: string; attendance: "yes" | "no" | "unclear"; plus: number; diet: string[]; pdiet: string[]; opt?: boolean };
const YES: R[] = [
  { body: "Yes, I'll be there! Looking forward to it.", attendance: "yes", plus: 0, diet: [], pdiet: [] },
  { body: "Count me in. Coming with my wife, she's vegetarian.", attendance: "yes", plus: 1, diet: [], pdiet: ["vegetarian"] },
  { body: "Yes please, I'm vegetarian.", attendance: "yes", plus: 0, diet: ["vegetarian"], pdiet: [] },
  { body: "Delighted to attend. I'm gluten-free, if that's okay.", attendance: "yes", plus: 0, diet: ["gluten_free"], pdiet: [] },
  { body: "Haan, main aur mera beta aayenge. Hum dono Jain hain.", attendance: "yes", plus: 1, diet: ["jain"], pdiet: ["jain"] },
  { body: "We'll be there, me plus two colleagues. One of them is vegan.", attendance: "yes", plus: 2, diet: [], pdiet: ["vegan"] },
  { body: "Absolutely, see you then!", attendance: "yes", plus: 0, diet: [], pdiet: [] },
  { body: "Yes, coming with my partner. No special requirements.", attendance: "yes", plus: 1, diet: [], pdiet: [] },
  { body: "I'll come. Please note I have a nut allergy.", attendance: "yes", plus: 0, diet: ["nut_allergy"], pdiet: [] },
  { body: "Yes! Bringing my husband. I'm vegetarian, he eats everything.", attendance: "yes", plus: 1, diet: ["vegetarian"], pdiet: [] },
];
const NO: R[] = [
  { body: "Sorry, I can't make it this time. Have a great evening!", attendance: "no", plus: 0, diet: [], pdiet: [] },
  { body: "Unfortunately I'm travelling that week, so I'll have to pass.", attendance: "no", plus: 0, diet: [], pdiet: [] },
  { body: "Won't be able to join, apologies.", attendance: "no", plus: 0, diet: [], pdiet: [] },
];
const UNCLEAR: R[] = [
  { body: "Maybe, let me check my calendar and get back to you.", attendance: "unclear", plus: 0, diet: [], pdiet: [] },
  { body: "Probably, depends on my flight.", attendance: "unclear", plus: 0, diet: [], pdiet: [] },
];
const OPT: R = { body: "Please stop emailing me about these events.", attendance: "unclear", plus: 0, diet: [], pdiet: [], opt: true };

interface Spec { code: string; name: string; capacity: number; gap: number; window: number; t0: number; closedAfter?: number; guests: number; vips: number; mix: [number, number, number, number]; spread: number }
export const DEMO_SPECS: Spec[] = [
  { code: "DEMO-01", name: "Annual Client Dinner", capacity: 60, gap: 30, window: 120, t0: -70, guests: 48, vips: 4, mix: [0.62, 0.12, 0.06, 0.02], spread: 68 },
  { code: "DEMO-02", name: "Founders' Supper Club", capacity: 20, gap: 30, window: 90, t0: -40, guests: 22, vips: 2, mix: [0.72, 0.09, 0.05, 0], spread: 38 },
  { code: "DEMO-03", name: "Diwali Team Lunch", capacity: 40, gap: 30, window: 120, t0: -1560, closedAfter: 121, guests: 34, vips: 3, mix: [0.7, 0.15, 0.03, 0.03], spread: 110 },
];

export interface DemoSummary { code: string; name: string; guests: number; messages: number; closed: boolean }

/** Inserts the demo events. Refuses if demo events already exist (delete them first). */
export async function seedDemo(store: Store, now: Date): Promise<DemoSummary[]> {
  if ((await store.listEvents()).some((e) => /^DEMO-/i.test(e.event_code))) throw new Error("Demo events already exist. Delete them first.");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const at = (min: number) => new Date(+now + min * 60_000);
  const uid = () => randomBytes(12).toString("hex");
  let nameAt = 0;
  const out: DemoSummary[] = [];

  for (const s of DEMO_SPECS) {
    const closes = s.t0 + s.window;
    const closed = s.closedAfter !== undefined;
    // Plan each guest's reply first, then create the event with the resulting states.
    const plans = Array.from({ length: s.guests }, (_, i) => {
      const name = NAMES[nameAt++ % NAMES.length];
      const [y, n, u, o] = s.mix, roll = rnd();
      const r: R | null = roll < y ? pick(YES) : roll < y + n ? pick(NO) : roll < y + n + u ? pick(UNCLEAR) : roll < y + n + u + o ? OPT : null;
      const base = rnd() < 0.55 ? rnd() * s.gap * 0.8 : rnd() < 0.6 ? s.gap + rnd() * s.gap * 0.7 : 2 * s.gap + rnd() * Math.max(1, s.spread - 2 * s.gap);
      const replyAt = s.t0 + 1 + Math.min(base, s.spread);
      const replied = !!r && (closed || replyAt < 0);
      const state: Guest["state"] = !replied ? "INVITED" : r!.opt ? "OPT_OUT" : r!.attendance === "yes" ? "YES" : r!.attendance === "no" ? "NO" : "CLARIFY_SENT";
      const end = closed ? closes : 0;
      const reminders = [1, 2].filter((k) => s.t0 + k * s.gap < Math.min(end, replied ? replyAt : Infinity)).length;
      return { i, name, r, replyAt, replied, state, reminders };
    });
    const { event, guests } = await store.createEvent(
      { event_code: s.code, name: s.name, venue_capacity: s.capacity, host_email: "host@example.com", reminder_gap_minutes: s.gap, rsvp_window_minutes: s.window,
        t0: at(s.t0), closes_at: at(closes), closed_at: closed ? at(s.t0 + s.closedAfter!) : null, rule_version_id: null },
      plans.map((p) => ({
        guest_code: `G${String(p.i + 1).padStart(3, "0")}`, name: p.name, email: `${p.name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
        vip: p.i < s.vips, sheet_order: p.i, reply_token: randomBytes(16).toString("hex"), state: p.state,
        plus_ones: p.state === "YES" ? p.r!.plus : 0, dietary: p.state === "YES" ? p.r!.diet : [], plus_one_dietary: p.state === "YES" ? p.r!.pdiet : [],
        reminders_sent: p.reminders, clarification_sent: p.state === "CLARIFY_SENT", do_not_contact: p.state === "NO" || p.state === "OPT_OUT",
        opted_out: p.state === "OPT_OUT", replied_at: p.state === "YES" ? at(p.replyAt) : null, outcome_note: null,
      })),
    );

    const rows: Omit<Message, "id">[] = [];
    const readings: { key: string; guestId: string; reading: ReplyReading }[] = [];
    const outMsg = (g: Guest, kind: Message["kind"], min: number, subject: string, key: string, body = `Hi ${g.name},`): void => {
      rows.push({ event_id: event.id, guest_id: g.id, direction: "out", kind, to_email: g.email, subject: `[${s.code}] ${subject}`, body,
        provider_id: `<${uid()}@gmail.com>`, idempotency_key: key, status: "sent", sent_at: at(min), matched: true, late: false, in_reply_to: null });
    };
    for (const [idx, g] of guests.entries()) {
      const p = plans[idx];
      outMsg(g, "invite", s.t0 + 0.3, `You're invited: ${s.name}`, `${g.id}:invite`);
      for (let k = 1; k <= p.reminders; k++) outMsg(g, "reminder", s.t0 + k * s.gap + 0.2, `Reminder: please RSVP for ${s.name}`, `${g.id}:reminder:${k}`);
      if (!p.replied) continue;
      const key = `in:<${uid()}@mail.example.com>`;
      rows.push({ event_id: event.id, guest_id: g.id, direction: "in", kind: "reply", to_email: `rsvp+${g.reply_token}@gmail.com`, subject: `Re: [${s.code}] You're invited: ${s.name}`,
        body: p.r!.body, provider_id: key.slice(3), idempotency_key: key, status: "received", sent_at: at(p.replyAt), matched: true, late: false, in_reply_to: null });
      readings.push({ key, guestId: g.id, reading: { attendance: p.r!.attendance, plus_ones: p.r!.plus, dietary: p.r!.diet, plus_one_dietary: p.r!.pdiet, opt_out: !!p.r!.opt,
        confidence: p.r!.attendance === "unclear" ? 0.55 : 0.97, evidence: p.r!.body.split(/[.!,]/)[0] } as ReplyReading });
      if (p.state === "CLARIFY_SENT") outMsg(g, "clarification", p.replyAt + 1, `Quick check: ${s.name}`, `${g.id}:clarification`);
      else if (p.state !== "OPT_OUT") outMsg(g, "reply_ack", p.replyAt + 1, `We received your reply: ${s.name}`, `${key}:ack`);
    }
    if (s.code === "DEMO-01") {
      const key = `in:<${uid()}@other.example.com>`;
      rows.push({ event_id: event.id, guest_id: null, direction: "in", kind: "reply", to_email: "rsvp@gmail.com", subject: `Re: [${s.code}] You're invited: ${s.name}`,
        body: "Is this the dinner on Friday? My colleague forwarded it.", provider_id: key.slice(3), idempotency_key: key, status: "received", sent_at: at(-12), matched: false, late: false, in_reply_to: null });
    }
    if (closed) {
      const alloc = allocate(guests, s.capacity, "first_fit");
      await store.saveFinalResults(guests.map((g) => ({ event_id: event.id, guest_id: g.id, status: alloc.get(g.id)!.status, party_size: alloc.get(g.id)!.party_size, reason: null })));
      const closeAt = s.t0 + s.closedAfter!;
      for (const g of guests) {
        const a = alloc.get(g.id)!;
        if (a.status === "ATTENDING" && !g.do_not_contact) outMsg(g, "confirmation", closeAt + 0.2, `Your table is confirmed: ${s.name}`, `${g.id}:confirmation`);
        if (a.status === "WAITLISTED" && !g.do_not_contact) outMsg(g, "waitlist", closeAt + 0.2, `You're on the waitlist: ${s.name}`, `${g.id}:waitlist`);
        if (g.vip && a.status === "NO_REPLY") rows.push({ event_id: event.id, guest_id: null, direction: "out", kind: "escalation", to_email: event.host_email, subject: `[${s.code}] ESCALATION [${g.guest_code}]`,
          body: `VIP guest ${g.name} <${g.email}> did not reply before the RSVP window closed for ${s.name}.`, provider_id: `<${uid()}@gmail.com>`, idempotency_key: `${event.id}:escalation:${g.id}`, status: "sent", sent_at: at(closeAt + 0.3), matched: true, late: false, in_reply_to: null });
      }
      rows.push({ event_id: event.id, guest_id: null, direction: "out", kind: "final", to_email: event.host_email, subject: `[${s.code}] Final headcount`,
        body: finalReport({ guests, allocation: alloc, lateReplies: [] }), provider_id: `<${uid()}@gmail.com>`, idempotency_key: `${event.id}:final`, status: "sent", sent_at: at(closeAt + 0.4), matched: true, late: false, in_reply_to: null });
    }

    // Insert in small parallel batches (each insert is one round trip).
    const ids = new Map<string, string>();
    for (let k = 0; k < rows.length; k += 25) {
      const done = await Promise.all(rows.slice(k, k + 25).map((m) => store.claimMessage(m)));
      for (const m of done) if (m?.idempotency_key) ids.set(m.idempotency_key, m.id);
    }
    for (let k = 0; k < readings.length; k += 25) {
      await Promise.all(readings.slice(k, k + 25).map((r) => store.saveReading({
        message_id: ids.get(r.key)!, guest_id: r.guestId, reading: r.reading, confidence: r.reading.confidence, model: "gemini-3.5-flash", prompt_version: "demo", rule_version_id: null, host_marked_wrong: false,
      })));
    }
    out.push({ code: s.code, name: s.name, guests: guests.length, messages: rows.length, closed });
  }
  return out;
}
