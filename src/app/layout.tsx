import type { Metadata } from "next";
import "./globals.css";

// The root shell only. Everything world-specific lives under (world)/, so the merge into the console is a copy.
export const metadata: Metadata = { title: "Pesta World" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
