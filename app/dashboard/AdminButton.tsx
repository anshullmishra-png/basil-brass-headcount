"use client";
import { useState } from "react";

/** A button that POSTs to a host-only route, asking for the host passcode on click, then reloads. */
export function AdminButton({ url, label, primary = false }: { url: string; label: string; primary?: boolean }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <button type="button" disabled={busy}
        style={{ minHeight: 44, padding: "0 16px", borderRadius: 10, font: "inherit", fontWeight: 600, cursor: "pointer", border: "1px solid #2F5D50", background: primary ? "#2F5D50" : "#fff", color: primary ? "#fff" : "#2F5D50" }}
        onClick={async () => {
          const passcode = window.prompt("Host passcode") ?? "";
          if (!passcode) return;
          setBusy(true);
          const res = await fetch(url, { method: "POST", headers: { "x-admin-passcode": passcode } });
          const j = await res.json().catch(() => ({}));
          setBusy(false);
          if (!res.ok) return setMsg(j.message ?? "Failed");
          if (typeof j.saved === "number") setMsg(j.saved ? `${j.saved} suggestion${j.saved > 1 ? "s" : ""} added` : "No suggestions this time");
          setTimeout(() => window.location.reload(), typeof j.saved === "number" ? 1200 : 0);
        }}>{busy ? "Working…" : label}</button>
      {msg && <span role="status" style={{ fontSize: 13, color: "#3F4744" }}>{msg}</span>}
    </span>
  );
}
