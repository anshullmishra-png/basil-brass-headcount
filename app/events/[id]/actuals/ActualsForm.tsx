"use client";
import { useState } from "react";
import { adminFetch } from "@/lib/adminFetch";

export function ActualsForm({ eventId, guests }: { eventId: string; guests: { id: string; label: string }[] }) {
  const [total, setTotal] = useState("");
  const [per, setPer] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  async function save() {
    const perGuest = Object.entries(per).filter(([, v]) => v !== "").map(([guest_id, v]) => ({ guest_id, arrived_count: Number(v) }));
    const body = perGuest.length ? { perGuest } : { total: Number(total) };
    const res = await adminFetch(`/api/events/${eventId}/actuals`, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Saved" : j.message ?? "Failed");
    if (res.ok) window.location.reload();
  }
  return (
    <div>
      <p>Total arrived (used if no per-guest counts): <input type="number" min={0} value={total} onChange={(e) => setTotal(e.target.value)} /></p>
      <table>
        <tbody>{guests.map((g) => (<tr key={g.id}><td>{g.label}</td><td><input type="number" min={0} style={{ width: 60 }} value={per[g.id] ?? ""} onChange={(e) => setPer({ ...per, [g.id]: e.target.value })} /></td></tr>))}</tbody>
      </table>
      <button onClick={save}>Save actuals</button> {msg}
    </div>
  );
}

export function MarkWrong({ readingId }: { readingId: string }) {
  const [msg, setMsg] = useState("");
  return (
    <button onClick={async () => {
      const res = await adminFetch(`/api/readings/${readingId}/mark-wrong`);
      setMsg(res.ok ? "Marked" : "Failed");
      if (res.ok) window.location.reload();
    }}>Mark wrong{msg ? ` (${msg})` : ""}</button>
  );
}
