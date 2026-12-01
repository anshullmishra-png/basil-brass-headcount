import { systemClock } from "./clock";
import { FakeProvider } from "./email/fake";
import { PostmarkProvider } from "./email/postmark";
import { ResendProvider } from "./email/resend";
import { SmtpProvider } from "./email/smtp";
import type { SendDeps } from "./email/send";
import { readReply, type Reader } from "./reader/readReply";
import { MemoryStore } from "./store/memory";
import { PgStore } from "./store/postgres";
import type { Store } from "./store/types";
import { SupabaseStore } from "./store/supabase";

export type AppDeps = SendDeps & { reader: Reader };

// Local-dev singletons so state survives across requests in one server process.
let memStore: MemoryStore | undefined;
let pgStore: PgStore | undefined;
let fakeProvider: FakeProvider | undefined;

export async function getDeps(): Promise<AppDeps> {
  const fake = (process.env.EMAIL_PROVIDER ?? "fake") === "fake";
  const store: Store = process.env.DATABASE_URL ? (pgStore ??= PgStore.fromEnv())
    : process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? SupabaseStore.fromEnv()
    : (memStore ??= new MemoryStore());
  const provider = fake ? (fakeProvider ??= new FakeProvider()) : process.env.EMAIL_PROVIDER === "smtp" ? new SmtpProvider() : process.env.EMAIL_PROVIDER === "resend" ? new ResendProvider() : new PostmarkProvider();
  if (fake) {
    return {
      store, provider, clock: systemClock, reader: readReply,
      fromEmail: process.env.FROM_EMAIL ?? "headcount@example.com",
      inboundDomain: process.env.INBOUND_DOMAIN ?? "inbound.example.com",
    };
  }
  const { fromEmail, inboundDomain, replyAddress } = realAddresses(process.env);
  return { store, provider, clock: systemClock, reader: readReply, fromEmail, inboundDomain, replyAddress };
}

/**
 * Real sending never uses placeholder addresses. FROM_EMAIL is required. Replies come back either to
 * rsvp+TOKEN@INBOUND_DOMAIN (an inbound provider such as Resend) or, with no INBOUND_DOMAIN, to the
 * sending mailbox itself as mailbox+rsvp-TOKEN@domain (Gmail delivers "+" addresses to the same inbox;
 * the tick reads them via the Gmail API).
 */
export function realAddresses(env: Record<string, string | undefined>) {
  const fromEmail = env.FROM_EMAIL?.trim();
  if (!fromEmail || !fromEmail.includes("@") || /@(example\.(com|org|net)|.*\.test)$/i.test(fromEmail)) {
    throw new Error("FROM_EMAIL must be set to a real sending address when EMAIL_PROVIDER is not 'fake'.");
  }
  const domain = env.INBOUND_DOMAIN?.trim();
  if (domain) {
    if (/(^|\.)example\.(com|org|net)$/i.test(domain)) throw new Error("INBOUND_DOMAIN is a placeholder; set a real domain or leave it empty to receive replies in the sending mailbox.");
    return { fromEmail, inboundDomain: domain, replyAddress: undefined };
  }
  const mailbox = (env.SMTP_USER?.trim() || fromEmail).toLowerCase();
  const [local, host] = mailbox.split("@");
  const base = local.split("+")[0];
  return { fromEmail, inboundDomain: host, replyAddress: (token: string) => `${base}+rsvp-${token}@${host}` };
}
