"use client";

import { useEffect, useState } from "react";
import { apiFetch, type OpenTonightResponse } from "@/lib/api";
import { CLOSE_HOUR, OPEN_HOUR, START_GRACE_MINUTES } from "@/lib/data";
import { formatTime12 } from "@/lib/format";
import { useMinute, useStartTick, venueMinutes } from "@/lib/clock";

export { useMinute };

/** The start hours, 16:00 to 23:00. */
export const HOURS = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i);
/** An hour as the API and the booking flow use it: 16 → "16:00". */
export const clockLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
/** An hour as the page shows it: 16 → "4 pm". */
export const hourLabel = (h: number) => formatTime12(clockLabel(h));

export type HourState = "loading" | "unknown" | "free" | "taken" | "past";

/** One request for the whole page, shared by every section that asks within a minute. */
let cached: { at: number; promise: Promise<OpenTonightResponse | null> } | null = null;

function load() {
  if (cached && Date.now() - cached.at < 60_000) return cached.promise;
  const promise = apiFetch<OpenTonightResponse>("/api/open-tonight").catch(() => null);
  cached = { at: Date.now(), promise };
  return promise;
}

/**
 * GET /api/open-tonight: one-hour PS5 start times still free today, asked for
 * again each time an hour stops being one. `loaded` turns true once the first
 * request settles, whether it worked or not.
 */
export function useOpenTonight() {
  const [tonight, setTonight] = useState<OpenTonightResponse | null>(null);
  const [loaded, setLoaded] = useState(false);
  const tick = useStartTick();

  useEffect(() => {
    if (tick === null) return;
    let active = true;
    load().then((res) => {
      if (!active) return;
      // Asking again and failing leaves the times that were there.
      setTonight((prev) => res ?? prev);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [tick]);

  return { tonight, loaded };
}

/** Each start hour's state tonight, from the live times and the clock. */
export function hourStates(tonight: OpenTonightResponse | null, loaded: boolean, minute: number | null) {
  const free = new Set(tonight?.slots ?? []);
  const now = minute === null ? null : venueMinutes(minute);
  return HOURS.map((h): HourState => {
    if (!loaded) return "loading";
    if (!tonight) return "unknown";
    if (now !== null && now >= h * 60 + START_GRACE_MINUTES) return "past";
    return free.has(clockLabel(h)) ? "free" : "taken";
  });
}

/** The last start has gone, which is not the same as being fully booked. */
export const tonightIsOver = (states: HourState[]) => states[states.length - 1] === "past";
