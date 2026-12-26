"use client";

import { useSyncExternalStore } from "react";
import { START_GRACE_MINUTES } from "./data";

/** The venue's clock is 5 hours 30 ahead of UTC all year, wherever the visitor is. */
const VENUE_OFFSET_MINUTES = 330;

/** Minutes since midnight at the venue, for a minute from `useMinute`. */
export const venueMinutes = (minute: number) => (minute + VENUE_OFFSET_MINUTES) % (24 * 60);

const everyHalfMinute = (notify: () => void) => {
  const id = window.setInterval(notify, 30_000);
  // A phone stops the timer while it sleeps, so look again on waking.
  document.addEventListener("visibilitychange", notify);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", notify);
  };
};

/** The current minute, on the client only (null while rendering on the server). */
export function useMinute() {
  return useSyncExternalStore(
    everyHalfMinute,
    () => Math.floor(Date.now() / 60_000),
    () => null,
  );
}

/** Goes up each time an hour stops being one that can be booked, so times are
 *  asked for again then (null while rendering on the server). */
export function useStartTick() {
  return useSyncExternalStore(
    everyHalfMinute,
    () => Math.floor((Date.now() / 60_000 + VENUE_OFFSET_MINUTES - START_GRACE_MINUTES) / 60),
    () => null,
  );
}
