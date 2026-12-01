/** Strip quoted history and signatures before the text goes to the model. */
export function cleanReply(raw: string): string {
  const out: string[] = [];
  for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
    const t = line.trim();
    if (/^On .{3,200}wrote:\s*$/i.test(t) || /^-{2,}\s*Original Message/i.test(t) || /^From:\s.+/i.test(t) && out.length > 0) break;
    if (t === "--" || t === "-- " || /^Sent from my /i.test(t)) break;
    if (t.startsWith(">")) continue;
    out.push(line);
  }
  return out.join("\n").trim();
}

/** Out-of-office / auto-replies count as no reply (not a reply). */
export function isAutoReply(subject: string, body: string, headers: Record<string, string> = {}): boolean {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
  if (h["auto-submitted"] && h["auto-submitted"] !== "no") return true;
  if (h["x-autoreply"] || h["x-autorespond"] || h["precedence"] === "auto_reply") return true;
  const text = `${subject}\n${body}`.toLowerCase();
  return /(out of (the )?office|automatic reply|auto[- ]?reply|autoreply|i am currently away|i'm currently away|on annual leave|limited access to (my )?email)/.test(text);
}

/** Hedge words force "unclear" regardless of what the model said. */
export const HEDGE = /\b(maybe|may be|let me check|probably|not sure|might|perhaps|shayad|dekhta hoon|dekhti hoon|will confirm|tentative)\b/i;
