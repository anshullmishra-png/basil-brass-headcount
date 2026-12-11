# Golden end-to-end test

`golden-e2e.xlsx`: 9 dummy guests (plus-addresses of the sending Gmail, so every email lands in the app's own inbox),
capacity 6, reminders every 4 min, RSVP window 15 min, host = the sending mailbox.
Change `event_id` before each run (codes must be unique), upload, then send the replies below to each invite's Reply-To.

| Guest | VIP | Reply (in order sent) | Expected reading | Expected final |
|---|---|---|---|---|
| G1 Rohan | yes | "Yes, I'll be there with my wife. She's vegetarian." | YES +1, vegetarian | Seated (2) |
| G2 Priya | no | "Count me in!" | YES | Seated (1) |
| G3 Arjun | no | "Sorry, I can't make it, I'm travelling that week." | NO | Not attending |
| G4 Neha | no | "Haan main aa rahi hoon, mere saath 2 dost bhi aayenge." | YES +2 | Seated (3) -> 6/6 full |
| G8 Isha | no | 1) "Yes, coming!"  2) later: "Actually something came up, I can't come anymore. Sorry!" | YES, then NO (latest wins) | Not attending |
| G9 Karan | no | "Please remove me from this list and don't email me again." | Opt-out | Not attending, no ack, no more email |
| G5 Vikram | no | 1) "Maybe, I'll let you know" 2) to the clarification: "Yes, confirmed, just me. I'm vegan." | Unclear -> clarification -> YES, vegan | Waitlisted (venue full) |
| G6 Sara | no | (no reply) | - | 2 reminders, NO_REPLY |
| G7 Dev | yes | (no reply) | - | 2 reminders, NO_REPLY, escalated to host |

Expected at close: 6/6 seats (G1 2, G2 1, G4 3), 1 waitlisted (G5), 0 over capacity.
Emails: 9 invites; acks to G1, G2, G3, G4, G8 (x2), G5; 1 clarification (G5); none to G9 after the opt-out;
reminders to G6 and G7; seat confirmations to G1, G2, G4; waitlist notice to G5; escalation for G7 and the final headcount to the host.

## Run 1: GOLDEN-01, 11 Dec 2026 (live, Vercel + Gmail): PASS for every reply sent
The second-round replies (G8 changing to "no", G5 answering the clarification) were not sent before the 15-min window closed,
so G8 stayed YES and was waitlisted, and G5 was counted as not attending after an unanswered clarification. Both are correct
for the replies actually received. 25 emails were sent and 7 replies read. Final: 6/6 seated (G1 2, G2 1, G4 3), vegetarian 1,
G8 waitlisted, G7 escalated, G9 opted out with no ack, G6/G7 two reminders each.
