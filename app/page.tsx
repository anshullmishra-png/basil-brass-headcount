"use client";
import { useEffect, useState } from "react";

type Res = { ok: boolean; errors: string[]; warnings: string[]; eventId?: string; showOnPage?: boolean; message?: string };

export default function Home() {
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  // Ask for the passcode only when the server has one set (ADMIN_PASSCODE).
  const [needCode, setNeedCode] = useState(false);
  useEffect(() => { fetch("/api/admin-mode").then((r) => r.json()).then((j) => setNeedCode(!!j.passcodeRequired)).catch(() => setNeedCode(true)); }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch("/api/upload", { method: "POST", body: new FormData(e.currentTarget) });
      setRes(await r.json());
    } catch {
      setRes({ ok: false, errors: ["Upload failed. Please try again."], warnings: [] });
    }
    setBusy(false);
  }

  return (
    <main>
      <h1>Upload guest list</h1>
      <p><a href="/dashboard">Open the dashboard</a> to see all your events.</p>
      <p><a href="/BasilBrass_Input_Template.xlsx" download>Download the input template (.xlsx)</a>: fill in the Guests and Event sheets, then upload it here.</p>
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        {needCode && <label>Passcode<br /><input name="passcode" type="password" required style={{ width: "100%", padding: 8 }} /></label>}
        <label>Excel file (.xlsx)<br /><input name="file" type="file" accept=".xlsx,.xls" required /></label>
        <button disabled={busy} style={{ padding: 10 }}>{busy ? "Uploading..." : "Upload"}</button>
      </form>
      {res && (
        <section style={{ marginTop: 24 }}>
          {res.ok && <p>Event created. <a href={`/events/${res.eventId}`}>View event</a></p>}
          {!res.ok && res.message && <p style={{ color: "#b00" }}>{res.message}</p>}
          {!res.ok && !res.showOnPage && res.errors.length > 0 && <p>The host has been emailed the problems below.</p>}
          {res.errors.length > 0 && <ul style={{ color: "#b00" }}>{res.errors.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          {res.warnings.length > 0 && <ul style={{ color: "#a60" }}>{res.warnings.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        </section>
      )}
    </main>
  );
}
