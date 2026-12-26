"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Geist, Geist_Mono } from "next/font/google";
import { StaffDeskClient } from "@/components/staff/staff-desk-client";

const PracticeCup = dynamic(() => import("@/components/staff/practice-cup").then((m) => m.PracticeCup), { ssr: false });
const CupShow = dynamic(() => import("@/components/staff/cup-show").then((m) => m.CupShow), { ssr: false });

const sans = Geist({ subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], display: "swap" });

/*
 * The customer site has its own type; the staff desk keeps the fonts it was
 * built with. Set on :root (not on <main>) so the desk's dialogs, which portal
 * to <body>, match too. Colours: see `.desk` in globals.css.
 */
const DESK_FONTS = `:root:has(.desk){--font-sans:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-heading:${sans.style.fontFamily},ui-sans-serif,system-ui,sans-serif;--font-mono:${mono.style.fontFamily},ui-monospace,monospace}`;

/** What can stand in the desk's place, by the address's hash. */
type Front = { kind: "practice" } | { kind: "cup"; id: string; share: boolean };

function readFront(): Front | null {
  const hash = window.location.hash.slice(1);
  if (hash === "practice") return { kind: "practice" };
  const said = new URLSearchParams(hash);
  const id = said.get("cup");
  return id ? { kind: "cup", id, share: said.has("share") } : null;
}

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

  // The practice cup, or a real one to watch and share, takes the desk's
  // place in the customer site's colours (so without `.desk`). The desk waits
  // behind it as it was, and the phone's own back brings it back.
  const [front, setFront] = useState<Front | null>(null);
  const away = front !== null;
  const scrolled = useRef(0);
  const opened = useRef(false);
  useEffect(() => {
    const follow = () => {
      const next = readFront();
      if (!next) opened.current = false;
      setFront(next);
    };
    follow();
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);
  const open = useCallback((hash: string) => {
    scrolled.current = window.scrollY;
    opened.current = true;
    window.history.pushState(null, "", `${window.location.pathname}#${hash}`);
    setFront(readFront());
  }, []);
  const openPractice = useCallback(() => open("practice"), [open]);
  const openCup = useCallback((id: string, share: boolean) => open(`cup=${encodeURIComponent(id)}${share ? "&share" : ""}`), [open]);
  const close = useCallback(() => {
    if (opened.current) {
      opened.current = false;
      window.history.back();
      return;
    }
    // Reached by its own address, so there is no desk to go back to.
    window.history.replaceState(null, "", window.location.pathname);
    setFront(null);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: away ? 0 : scrolled.current, behavior: "instant" });
  }, [away]);

  return (
    <main id="main" className={away ? "min-h-dvh" : "desk min-h-dvh"}>
      <style>{DESK_FONTS}</style>
      <div hidden={away}>
        <StaffDeskClient onPractice={openPractice} onCup={openCup} />
      </div>
      {front?.kind === "practice" ? <PracticeCup onClose={close} /> : null}
      {front?.kind === "cup" ? <CupShow key={front.id} id={front.id} share={front.share} onClose={close} /> : null}
    </main>
  );
}
