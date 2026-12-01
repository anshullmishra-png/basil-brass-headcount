import type { Event, Guest } from "../types";

/** Subjects are WITHOUT the [EV-ID] prefix; send.ts adds it (HR-10). */
export interface Rendered { subject: string; body: string }

export const invite = (e: Event, g: Guest): Rendered => ({
  subject: `You're invited: ${e.name}`,
  body: `Hi ${g.name},\n\nWe'd love to have you at ${e.name}.\n\nJust reply to this email and tell us:\n1. Are you coming?\n2. Are you bringing anyone, and how many?\n3. Any dietary requirements (for you or your guests)?\n\nWarm regards,\nBasil & Brass`,
});

export const reminder = (e: Event, g: Guest): Rendered => ({
  subject: `Reminder: please RSVP for ${e.name}`,
  body: `Hi ${g.name},\n\nA gentle reminder: could you let us know if you're coming to ${e.name}? A one-line reply is perfect: yes or no, how many people, and any dietary needs.\n\nThank you,\nBasil & Brass`,
});

export const clarification = (e: Event, g: Guest, unclearText: string): Rendered => ({
  subject: `Quick check: ${e.name}`,
  body: `Hi ${g.name},\n\nThanks for your reply. We weren't quite sure what you meant:\n\n> ${unclearText.trim().slice(0, 300).replace(/\n/g, "\n> ")}\n\nCould you reply with a clear yes or no, and the total number of people (including you)?\n\nThank you,\nBasil & Brass`,
});

export const waitlist = (e: Event, g: Guest): Rendered => ({
  subject: `You're on the waitlist: ${e.name}`,
  body: `Hi ${g.name},\n\nThank you for replying. ${e.name} is now full, so you don't have a seat yet. You're on the waitlist, and we'll email you if a seat opens up.\n\nWarm regards,\nBasil & Brass`,
});

export const fileError = (errors: string[]): Rendered => ({
  subject: `Guest list problem: nothing has been sent`,
  body: `We couldn't use the guest list you uploaded, so no emails have been sent to any guest.\n\nPlease fix the following and upload it again:\n\n${errors.map((x) => `- ${x}`).join("\n")}`,
});

export const finalHeadcount = (body: string): Rendered => ({ subject: `Final headcount`, body });

export const escalation = (e: Event, g: Guest, seatsRemaining: number): Rendered => ({
  subject: `ESCALATION [${g.guest_code}]`,
  body: `VIP guest ${g.name} <${g.email}> did not reply before the RSVP window closed for ${e.name}.\n\nThey have NOT been counted in the final headcount.\nSeats remaining: ${seatsRemaining}\n\nPlease decide whether to follow up with them personally.`,
});

export const unmatchedNotice = (from: string, subject: string): Rendered => ({
  subject: `Unmatched reply received`,
  body: `We received a reply we couldn't match to any guest.\n\nFrom: ${from}\nSubject: ${subject}\n\nIt has been stored but not counted. Please check it manually.`,
});

export interface FailedSend { kind: string; to: string; attempts: number; delivered: boolean }
const KIND_LABEL: Record<string, string> = {
  invite: "Invitation", reminder: "Reminder", clarification: "Clarification", waitlist: "Waitlist notice",
  final: "Final headcount", escalation: "Escalation", unmatched_notice: "Unmatched-reply notice",
};
export const sendFailure = (e: Event, failed: FailedSend[]): Rendered => {
  const pending = failed.filter((f) => !f.delivered);
  return {
    subject: `Email delivery problem`,
    body: `Some emails for ${e.name} failed to send, even after retrying:\n\n${failed.map((f) => `- ${KIND_LABEL[f.kind] ?? f.kind} to ${f.to}: failed ${f.attempts} times, ${f.delivered ? "delivered on a later retry" : "still not delivered"}`).join("\n")}\n\n${pending.length
      ? `We keep retrying automatically every minute${e.closed_at ? " for 24 hours after the RSVP window closed" : " until the RSVP window closes"}. If this continues, please check the email account or contact these guests directly.`
      : "Everything has now been delivered; no action is needed."}`,
  };
};
