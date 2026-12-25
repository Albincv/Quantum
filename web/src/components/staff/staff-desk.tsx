"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Geist, Geist_Mono } from "next/font/google";
import { StaffDeskClient } from "@/components/staff/staff-desk-client";

const PracticeCup = dynamic(() => import("@/components/staff/practice-cup").then((m) => m.PracticeCup), { ssr: false });

const sans = Geist({ subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], display: "swap" });

/*
 * The customer site has its own type; the staff desk keeps the fonts it was
 * built with. Set on :root (not on <main>) so the desk's dialogs, which portal
 * to <body>, match too. Colours: see `.desk` in globals.css.
 */
const DESK_FONTS = `:root:has(.desk){--font-sans:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-heading:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-mono:${mono.style.fontFamily},ui-monospace,monospace}`;

const PRACTICE = "#practice";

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

  // The practice cup takes the desk's place, in the customer site's colours
  // (so without `.desk`). The desk waits behind it as it was, and the phone's
  // own back brings it back.
  const [practice, setPractice] = useState(false);
  const scrolled = useRef(0);
  const opened = useRef(false);
  useEffect(() => {
    const follow = () => {
      const on = window.location.hash === PRACTICE;
      if (!on) opened.current = false;
      setPractice(on);
    };
    follow();
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);
  const openPractice = useCallback(() => {
    scrolled.current = window.scrollY;
    opened.current = true;
    window.history.pushState(null, "", `${window.location.pathname}${PRACTICE}`);
    setPractice(true);
  }, []);
  const closePractice = useCallback(() => {
    if (opened.current) {
      opened.current = false;
      window.history.back();
      return;
    }
    // Reached by its own address, so there is no desk to go back to.
    window.history.replaceState(null, "", window.location.pathname);
    setPractice(false);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: practice ? 0 : scrolled.current, behavior: "instant" });
  }, [practice]);

  return (
    <main id="main" className={practice ? "min-h-dvh" : "desk min-h-dvh"}>
      <style>{DESK_FONTS}</style>
      <div hidden={practice}>
        <StaffDeskClient onPractice={openPractice} />
      </div>
      {practice ? <PracticeCup onClose={closePractice} /> : null}
    </main>
  );
}
