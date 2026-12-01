"use client";
import { useState } from "react";
import { adminFetch } from "@/lib/adminFetch";

export function ActualsForm({ eventId, guests }: { eventId: string; guests: { id: string; label: string }[] }) {
  const [total, setTotal] = useState("");
  const [per, setPer] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const perGuest = Object.entries(per).filter(([, v]) => v !== "").map(([guest_id, v]) => ({ guest_id, arrived_count: Number(v) }));
    const body = perGuest.length ? { perGuest } : { total: Number(total) };
    const res = await adminFetch(`/api/events/${eventId}/actuals`, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? "Saved" : j.message ?? "Failed");
    if (res.ok) window.location.reload();
  }
  return (
    <div className="stack" style={{ gap: 16, marginTop: 14 }}>
      <label className="field" style={{ maxWidth: 260 }}>
        <span>Total who came</span>
        <input className="input" type="number" min={0} value={total} onChange={(e) => setTotal(e.target.value)} />
      </label>
      <p className="tiny muted" style={{ margin: 0 }}>Or enter per guest (people who came, including their plus-ones). Per-guest counts win over the total.</p>
      <div className="table-wrap">
        <table className="t">
          <tbody>{guests.map((g) => (
            <tr key={g.id}>
              <td>{g.label}</td>
              <td style={{ width: 110 }}><input className="input" aria-label={`Arrived for ${g.label}`} type="number" min={0} value={per[g.id] ?? ""} onChange={(e) => setPer({ ...per, [g.id]: e.target.value })} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="row">
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save attendance"}</button>
        {msg && <span role="status" className="small">{msg}</span>}
      </div>
    </div>
  );
}

export function MarkWrong({ readingId }: { readingId: string }) {
  const [msg, setMsg] = useState("");
  return (
    <button className="btn" style={{ minHeight: 34, padding: "0 12px", fontSize: 11 }} onClick={async () => {
      const res = await adminFetch(`/api/readings/${readingId}/mark-wrong`);
      setMsg(res.ok ? "Marked" : "Failed");
      if (res.ok) window.location.reload();
    }}>Mark wrong{msg ? ` (${msg})` : ""}</button>
  );
}
