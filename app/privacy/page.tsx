export const metadata = { title: "Privacy policy · Basil & Brass Headcount" };

export default function PrivacyPage() {
  return (
    <main className="narrow prose" style={{ padding: "34px 0 64px" }}>
      <p className="eyebrow">The small print</p>
      <h1 className="display" style={{ color: "var(--crimson)", fontSize: "clamp(38px, 6vw, 72px)" }}>Privacy policy</h1>
      <p>Basil &amp; Brass Headcount helps an event host collect RSVPs. This page explains what it does with personal data.</p>

      <h2 className="h2">What we collect</h2>
      <ul>
        <li>The guest list the host uploads: guest names, email addresses and VIP flags.</li>
        <li>Guests&apos; email replies, and the structured reading of each reply (attending or not, plus-ones, dietary needs).</li>
        <li>The event details and the final headcount.</li>
      </ul>

      <h2 className="h2">How we use it</h2>
      <ul>
        <li>To send each guest an invitation, reminders and a final confirmation, and to send the host the final headcount.</li>
        <li>Reply text is sent to an AI model (Google Gemini) only to turn the reply into structured fields.</li>
        <li>Data is not sold, shared for advertising or used for any other purpose.</li>
      </ul>

      <h2 className="h2">Gmail access</h2>
      <p>
        If the host connects a Gmail account, the app uses Google OAuth only to send these RSVP emails from that address.
        It does not read, store or share the contents of the mailbox. The use of information received from Google APIs follows the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.
      </p>

      <h2 className="h2">Storage and deletion</h2>
      <p>Data is stored in the app&apos;s database and kept only as long as the host needs it for the event. A guest who replies asking to stop receiving emails is not contacted again. To have your data deleted, contact the event host or the address below.</p>

      <h2 className="h2">Contact</h2>
      <p>Questions about this policy: <a href="mailto:anshullmishra@gmail.com">anshullmishra@gmail.com</a>.</p>
    </main>
  );
}
