"use client";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Upload", match: (p: string) => p === "/" },
  { href: "/dashboard", label: "Events", match: (p: string) => p === "/dashboard" || p.startsWith("/events") },
  { href: "/dashboard/rules", label: "Rules & learning", match: (p: string) => p.startsWith("/dashboard/rules") },
];

export function Nav() {
  const path = usePathname() ?? "/";
  return (
    <nav className="nav" aria-label="Main">
      {LINKS.map((l) => (
        <a key={l.href} href={l.href} aria-current={l.match(path) ? "page" : undefined}>{l.label}</a>
      ))}
    </nav>
  );
}
