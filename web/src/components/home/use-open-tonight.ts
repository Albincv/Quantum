"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { apiFetch, type OpenTonightResponse } from "@/lib/api";
import { CLOSE_HOUR, OPEN_HOUR } from "@/lib/data";
import { formatTime12 } from "@/lib/format";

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
 * GET /api/open-tonight: one-hour PS5 start times still free today.
 * `loaded` turns true once the request settles, whether it worked or not.
 */
export function useOpenTonight() {
  const [tonight, setTonight] = useState<OpenTonightResponse | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    load().then((res) => {
      if (!active) return;
      setTonight(res);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return { tonight, loaded };
}

/** The current minute, on the client only (null while rendering on the server). */
export function useMinute() {
  return useSyncExternalStore(
    (notify) => {
      const id = window.setInterval(notify, 30_000);
      return () => window.clearInterval(id);
    },
    () => Math.floor(Date.now() / 60_000),
    () => null,
  );
}

/** Each start hour's state tonight, from the live times and the clock. */
export function hourStates(tonight: OpenTonightResponse | null, loaded: boolean, minute: number | null) {
  const free = new Set(tonight?.slots ?? []);
  const now = minute === null ? null : new Date(minute * 60_000);
  const hourNow = now ? now.getHours() + now.getMinutes() / 60 : null;
  return HOURS.map((h): HourState => {
    if (!loaded) return "loading";
    if (!tonight) return "unknown";
    if (free.has(clockLabel(h))) return "free";
    if (hourNow !== null && h + 1 <= hourNow) return "past";
    return "taken";
  });
}
