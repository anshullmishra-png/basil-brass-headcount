import { randomUUID } from "node:crypto";
import type { EmailProvider, OutboundEmail } from "./provider";

/** Test/simulation provider. Records every email in `sent`; set `failNext`/`failAll` to simulate outages. */
export class FakeProvider implements EmailProvider {
  name = "fake" as const;
  sent: OutboundEmail[] = [];
  failAll = false;
  failNext = 0;
  async send(e: OutboundEmail) {
    if (this.failAll || this.failNext > 0) {
      if (this.failNext > 0) this.failNext--;
      throw new Error("fake provider failure");
    }
    this.sent.push({ ...e });
    return { providerId: randomUUID() };
  }
}
