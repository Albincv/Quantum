"use client";

import { useEffect } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { StaffDeskClient } from "@/components/staff/staff-desk-client";

const sans = Geist({ subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], display: "swap" });

/*
 * The customer site has its own type; the staff desk keeps the fonts it was
 * built with. Set on :root (not on <main>) so the desk's dialogs, which portal
 * to <body>, match too. Colours: see `.desk` in globals.css.
 */
const DESK_FONTS = `:root:has(.desk){--font-sans:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-heading:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-mono:${mono.style.fontFamily},ui-monospace,monospace}`;

/** The staff desk runs on its own: no customer header, footer, drawer or booking flow. */
export default function StaffDesk() {
  // The page itself is titled "Page not found" (app/staff/page.tsx).
  useEffect(() => {
    const before = document.title;
    document.title = "Staff Desk · Quantum Galaxy";
    return () => {
      if (document.title.startsWith("Staff Desk")) document.title = before;
    };
  }, []);

  return (
    <main id="main" className="desk min-h-dvh">
      <style>{DESK_FONTS}</style>
      <StaffDeskClient />
    </main>
  );
}
