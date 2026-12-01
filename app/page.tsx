"use client";
import { useEffect, useRef, useState } from "react";

type Res = { ok: boolean; errors: string[]; warnings: string[]; eventId?: string; showOnPage?: boolean; message?: string };

const RIBBON = ["Upload the sheet", "We email everyone", "AI reads the replies", "Code counts the seats", "You get the headcount"];

export default function Home() {
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Ask for the passcode only when the server has one set (ADMIN_PASSCODE).
  const [needCode, setNeedCode] = useState(false);
  useEffect(() => { fetch("/api/admin-mode").then((r) => r.json()).then((j) => setNeedCode(!!j.passcodeRequired)).catch(() => setNeedCode(true)); }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setRes(null);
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
      <section className="hero">
        <div className="wrap">
          <p className="eyebrow" style={{ color: "var(--saffron)" }}>RSVPs · plus-ones · dietary needs</p>
          <h1 className="display">Headcount,<br /><em>sorted.</em></h1>
          <p className="lead">Upload one Excel sheet. We email every guest, read their replies, answer each one, and send you the final headcount when the window closes.</p>
          <span className="hero-tag">One sheet. Zero chasing.</span>
        </div>
      </section>
      <div className="wave" aria-hidden="true" />
      <div className="ribbon" aria-hidden="true">
        <div className="ribbon-track">
          {[...RIBBON, ...RIBBON].map((t, i) => (<span key={i}>{t} <span className="star">✱</span></span>))}
        </div>
      </div>

      <section className="narrow" style={{ marginTop: 56 }} aria-labelledby="up-h">
        <div className="stamp">
          <div className="stamp-inner">
            <p className="eyebrow">Step one</p>
            <h2 id="up-h" className="display" style={{ fontSize: "clamp(30px, 5vw, 48px)", color: "var(--crimson)" }}>Upload guest list</h2>
            <p className="muted" style={{ margin: "10px 0 22px" }}>
              Use the <a href="/BasilBrass_Input_Template.xlsx" download>input template (.xlsx)</a>: fill in the Guests and Event sheets, then drop it here.
            </p>
            <form onSubmit={submit} className="stack" style={{ gap: 18 }}>
              <label
                className={`drop${over ? " over" : ""}`}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                  e.preventDefault(); setOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f && fileRef.current) { const dt = new DataTransfer(); dt.items.add(f); fileRef.current.files = dt.files; setFileName(f.name); }
                }}
              >
                <input ref={fileRef} name="file" type="file" accept=".xlsx,.xls" required onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
                <strong>{fileName ? "Ready to go" : "Drop your sheet here"}</strong>
                <span className="small muted">{fileName ? fileName : "or click to choose an .xlsx file (max 2 MB)"}</span>
              </label>
              {needCode && (
                <label className="field">
                  <span>Host passcode</span>
                  <input className="input" name="passcode" type="password" required autoComplete="current-password" />
                </label>
              )}
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="small muted">Invites go out within a minute.</span>
                <button className="btn primary big" disabled={busy}>{busy ? "Uploading…" : "Upload & send invites"}</button>
              </div>
            </form>

            {res && (
              <div className="stack" style={{ gap: 10, marginTop: 22 }} role="status">
                {res.ok && (
                  <div className="notice ok">
                    <b>Event created.</b> Invites go out within a minute. <a href={`/dashboard?event=${res.eventId}#glance`}>Follow the replies on the dashboard</a> · <a href={`/events/${res.eventId}`}>event page</a>
                  </div>
                )}
                {!res.ok && res.message && <div className="notice bad">{res.message}</div>}
                {res.errors.length > 0 && (
                  <div className="notice bad">
                    <b>{res.showOnPage ? "Please fix these and upload again:" : "Nothing was sent. The host has been emailed these problems:"}</b>
                    <ul>{res.errors.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  </div>
                )}
                {res.warnings.length > 0 && (
                  <div className="notice warn"><b>Heads up:</b><ul>{res.warnings.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="teal-band" aria-labelledby="how-h">
        <div className="wrap">
          <p className="eyebrow">How it works</p>
          <h2 id="how-h" className="display" style={{ fontSize: "clamp(34px, 6vw, 72px)", marginBottom: 28 }}>Four steps,<br />no chasing.</h2>
          <ol className="steps" style={{ padding: 0, margin: 0 }}>
            <li><b>Invite</b>Every guest on the sheet gets a personal email, with up to two gentle reminders.</li>
            <li><b>Read</b>The AI turns each free-text reply into yes / no, plus-ones and dietary needs.</li>
            <li><b>Answer</b>Every reply gets a reply back. Unclear ones get one clarifying question.</li>
            <li><b>Seat</b>At close, plain code allocates seats (VIPs first) and emails you the headcount.</li>
          </ol>
        </div>
      </section>
    </main>
  );
}
