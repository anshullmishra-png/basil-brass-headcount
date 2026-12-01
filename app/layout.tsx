import type { ReactNode } from "react";
import { Archivo, Barlow_Condensed, Caveat, Source_Sans_3 } from "next/font/google";
import { getDeps } from "@/lib/deps";
import { Nav } from "./Nav";
import "./globals.css";

const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--ff-display", display: "swap" });
const condensed = Barlow_Condensed({ subsets: ["latin"], weight: ["700", "800"], variable: "--ff-condensed", display: "swap" });
const body = Source_Sans_3({ subsets: ["latin"], variable: "--ff-body", display: "swap" });
const script = Caveat({ subsets: ["latin"], weight: ["700"], variable: "--ff-script", display: "swap" });

// Rendered per request so the "events taking replies" chip is always current.
export const dynamic = "force-dynamic";

export const metadata = { title: "Basil & Brass Headcount", description: "Upload a guest list; we email every guest, read the replies and send you the final headcount." };

/** Number of events still taking replies, for the live chip in the top bar. Never breaks a page. */
async function openEvents(): Promise<number | null> {
  try {
    const { store } = await getDeps();
    return (await store.listOpenEvents()).length;
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const open = await openEvents();
  return (
    <html lang="en" className={`${display.variable} ${condensed.variable} ${body.variable} ${script.variable}`}>
      <body>
        <a href="#main" className="sr-skip">Skip to content</a>
        <header className="topbar">
          <div className="wrap topbar-inner">
            <a href="/" className="badge-logo" aria-label="Basil & Brass Headcount, home">
              <span><small>Headcount</small><b>Basil &amp; Brass</b></span>
            </a>
            {open !== null && (
              <span className={`status-chip${open ? " live" : ""}`} role="status">
                <i aria-hidden="true" />{open ? `${open} event${open === 1 ? "" : "s"} taking replies` : "No events open"}
              </span>
            )}
            <Nav />
          </div>
        </header>
        <div className="stripes" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        <div id="main">{children}</div>
        <footer className="footer">
          <div className="wrap row" style={{ justifyContent: "space-between" }}>
            <span>Basil &amp; Brass Headcount · the AI reads, the code decides.</span>
            <a href="/privacy">Privacy policy</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
