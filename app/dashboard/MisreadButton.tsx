"use client";
import { useState } from "react";
import { adminFetch } from "@/lib/adminFetch";

/** Marks one reply reading as misread (host passcode asked only if one is set). Misreads feed "Find misreads" on Rules & learning. */
export function MisreadButton({ readingId, marked }: { readingId: string; marked: boolean }) {
  const [done, setDone] = useState(marked);
  const [msg, setMsg] = useState("");
  if (done) return <span className="chip bad" style={{ marginTop: 6 }}>Marked as misread</span>;
  return (
    <span className="row" style={{ gap: 8, marginTop: 6 }}>
      <button type="button" className="btn" style={{ minHeight: 34, padding: "0 12px", fontSize: 11 }}
        onClick={async () => {
          const res = await adminFetch(`/api/readings/${readingId}/mark-wrong`);
          const j = await res.json().catch(() => ({}));
          if (res.ok) setDone(true); else setMsg(j.message ?? "Failed");
        }}>Mark as misread</button>
      {msg && <span role="alert" className="tiny" style={{ color: "var(--bad-fg)" }}>{msg}</span>}
    </span>
  );
}
