"use client";
import { useState } from "react";
import { adminFetch } from "@/lib/adminFetch";

/** A button that POSTs to a host-only route (asking for the host passcode only if one is set), then reloads. */
export function AdminButton({ url, label, primary = false }: { url: string; label: string; primary?: boolean }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <span className="row" style={{ gap: 8 }}>
      <button type="button" disabled={busy} className={`btn${primary ? " primary" : ""}`}
        onClick={async () => {
          setBusy(true);
          const res = await adminFetch(url);
          const j = await res.json().catch(() => ({}));
          setBusy(false);
          if (!res.ok) return setMsg(j.message ?? "Failed");
          if (typeof j.saved === "number") setMsg(j.saved ? `${j.saved} suggestion${j.saved > 1 ? "s" : ""} added` : "No suggestions this time");
          setTimeout(() => window.location.reload(), typeof j.saved === "number" ? 1200 : 0);
        }}>{busy ? "Working…" : label}</button>
      {msg && <span role="status" className="tiny">{msg}</span>}
    </span>
  );
}
