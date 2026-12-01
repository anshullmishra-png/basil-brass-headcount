/** UNIT: dashboard Final headcount preview matches what the close sends. */
import { describe, expect, it } from "vitest";
import { finalPreview } from "@/lib/dashboard/finalPreview";
import { tick } from "@/lib/scheduler/tick";
import { finalEmail, makeDeps, replyAs, setupEvent } from "../support";
import type { Event, Guest } from "@/lib/types";

describe("finalPreview", () => {
  it("the preview before close equals the email actually sent at close; after close it shows the sent one", async () => {
    const d = makeDeps();
    const { eventId, guests } = await setupEvent(d, { guests: 3, window: 30 });
    await tick(d);
    await replyAs(d, guests[0], "yes, vegetarian");
    await replyAs(d, guests[1], "no sorry");
    const load = async () => {
      const e = (await d.store.getEvent(eventId))!;
      return finalPreview(e, await d.store.listGuests(eventId), await d.store.listFinalResults(eventId), await d.store.listMessages({ eventId }), "first_fit");
    };
    const before = await load();
    expect(before.mode).toBe("preview");
    d.clock.advanceMinutes(31); await tick(d);
    const after = await load();
    expect(after.mode).toBe("sent");
    expect(after.body).toBe(before.body);
    expect((await finalEmail(d, eventId))!.body).toBe(after.body);
  });
  it("edge: closed but the final email not delivered yet -> built from the saved allocation, marked not sent", () => {
    const e = { event_code: "EV-01", venue_capacity: 5, closed_at: new Date() } as Event;
    const g = { id: "g1", guest_code: "G001", name: "A", sheet_order: 1, dietary: [], plus_one_dietary: [], outcome_note: null } as unknown as Guest;
    const p = finalPreview(e, [g], [{ guest_id: "g1", status: "ATTENDING", party_size: 2 } as never], [], "first_fit");
    expect(p.mode).toBe("not_sent_yet");
    expect(p.body).toContain("G001 | ATTENDING | 2");
    expect(p.body).toContain("Total headcount (including plus-ones): 2");
  });
});
