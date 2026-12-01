import type { ReactNode } from "react";

export const metadata = { title: "Basil & Brass Headcount" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "40px auto", padding: "0 16px", color: "#222" }}>
        {children}
      </body>
    </html>
  );
}
