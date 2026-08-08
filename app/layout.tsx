import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trackroom — The 2026 grid, in motion",
  description: "An interactive F1 fan intelligence hub for the 2026 calendar, teams, cars, and drivers.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg"
  },
  openGraph: {
    title: "Trackroom — The 2026 grid, in motion",
    description: "Explore the circuits, machines, and people shaping the 2026 F1 season.",
    type: "website"
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
