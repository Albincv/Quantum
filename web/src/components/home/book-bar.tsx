"use client";

import { useEffect, useState } from "react";
import { cn } from "cn";
import { useAuth } from "@/components/auth-provider";
import { hourLabel, HOURS, hourStates, tonightIsOver, useMinute, useOpenTonight } from "./use-open-tonight";

/**
 * On a phone, once the hero's own button has scrolled away, a bar along the
 * bottom keeps booking one tap away, in reach of the thumb, with tonight's
 * next free hour beside it. It steps aside for the footer, and for any
 * section's own booking button (marked data-dock-hide) while that is on
 * screen, so there is never a second Book under the first.
 */
export function BookBar() {
  const { openBooking } = useAuth();
  const { tonight, loaded } = useOpenTonight();
  const minute = useMinute();
  const states = hourStates(tonight, loaded, minute);
  const next = HOURS.find((_, i) => states[i] === "free");
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const button = document.querySelector("[data-hero-book]");
    const footer = document.querySelector('footer[data-sky="footer"]');
    if (!button) return;
    let past = false;
    const inView = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === button) past = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        else if (entry.isIntersecting) inView.add(entry.target);
        else inView.delete(entry.target);
      }
      setShown(past && inView.size === 0);
    });
    observer.observe(button);
    if (footer) observer.observe(footer);
    document.querySelectorAll("[data-dock-hide]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Toasts rise above the bar while it is up (see the toast stack).
  useEffect(() => {
    const root = document.documentElement;
    if (shown) root.dataset.dock = "";
    else delete root.dataset.dock;
    return () => {
      delete root.dataset.dock;
    };
  }, [shown]);

  const line = !loaded
    ? "checking times"
    : !tonight
      ? "any day, by the hour"
      : next === undefined
        ? `${tonightIsOver(states) ? "is done" : "fully booked"}, tomorrow is open`
        : `next free from ${hourLabel(next)}`;

  return (
    <div
      inert={!shown}
      className={cn(
        "follow-tone no-print fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 transition-[translate,opacity] duration-500 ease-out-expo md:hidden",
        shown ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-[140%] opacity-0",
      )}
    >
      <div className="glass flex items-center gap-3 rounded-full py-1.5 pr-1.5 pl-5">
        <p className="min-w-0 flex-1 truncate text-[0.875rem] leading-tight">
          <span className="font-semibold text-fg">Tonight </span>
          <span className="text-fg-muted">{line}</span>
        </p>
        <button
          type="button"
          onClick={() => openBooking()}
          className="btn-lamp inline-flex h-11 shrink-0 items-center rounded-full px-6 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          Book
        </button>
      </div>
    </div>
  );
}
