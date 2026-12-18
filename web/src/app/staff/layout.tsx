import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

export const metadata: Metadata = {
  title: "Staff Desk",
  description: "Quantum Galaxy lounge operations desk.",
  robots: { index: false, follow: false },
};

const sans = Geist({ subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], display: "swap" });

/*
 * The customer site moved to Hubot Sans and Mona Sans; the staff desk keeps
 * the fonts it was built with. Set on :root (not on <main>) so the desk's
 * dialogs, which portal to <body>, match too. Colours: see `.desk` in globals.css.
 */
const DESK_FONTS = `:root:has(.desk){--font-sans:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-heading:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-mono:${mono.style.fontFamily},ui-monospace,monospace}`;

/** The staff desk runs on its own: no customer header, footer, drawer or booking flow. */
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="desk min-h-dvh">
      <style>{DESK_FONTS}</style>
      {children}
    </main>
  );
}
