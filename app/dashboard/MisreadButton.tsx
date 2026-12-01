"use client";
import { useState } from "react";

/** Marks one reply reading as misread (host passcode asked on click). Misreads feed "Find misreads" on Reader rules. */
export function MisreadButton({ readingId, marked }: { readingId: string; marked: boolean }) {
  const [done, setDone] = useState(marked);
  const [msg, setMsg] = useState("");
  if (done) return <span style={{ display: "inline-block", marginTop: 6, fontSize: 12, fontWeight: 600, color: "#8A3B12" }}>Marked as misread</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 6 }}>
      <button type="button" style={{ minHeight: 32, padding: "0 10px", borderRadius: 8, border: "1px solid #D9D5CB", background: "#fff", color: "#3F4744", font: "inherit", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
        onClick={async () => {
          const passcode = window.prompt("Host passcode") ?? "";
          if (!passcode) return;
          const res = await fetch(`/api/readings/${readingId}/mark-wrong`, { method: "POST", headers: { "x-admin-passcode": passcode } });
          const j = await res.json().catch(() => ({}));
          if (res.ok) setDone(true); else setMsg(j.message ?? "Failed");
        }}>Mark as misread</button>
      {msg && <span role="alert" style={{ fontSize: 12, color: "#8A3B12" }}>{msg}</span>}
    </span>
  );
}
