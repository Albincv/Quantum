"use client";

import { useSyncExternalStore } from "react";
import { evening } from "@/components/evening/state";
import { prefersReducedMotion } from "@/lib/gsap";

/**
 * The phone's tilt, as a small turn of the home page's shapes (and the
 * member pass): up to 0.22 rad sideways and 0.12 rad up and down, measured
 * from however the phone is being held, which it learns again slowly.
 *
 * - "unavailable": no tilt here (a mouse, reduced motion, no sensor, refused).
 * - "ask": an iPhone, which only allows it after a tap (requestTilt).
 * - "waiting": listening, no reading yet (some phones never send one).
 * - "on": readings are coming in.
 *
 * The evening (evening.tsx) starts and stops it with the home page; it
 * writes `evening.look`, which the scene eases toward.
 */
export type TiltStatus = "unavailable" | "ask" | "waiting" | "on";

type PermissionApi = { requestPermission?: () => Promise<"granted" | "denied" | "default"> };

/** The whole turn needs this many degrees of tilt from the resting angle. */
const RANGE = 28;
const YAW = 0.22;
const PITCH = 0.12;
/** How long the resting angle takes to follow a new way of holding the phone (s). */
const SETTLE = 4;
/** Near upright the sideways reading turns unreliable, so it is left out. */
const UPRIGHT = 84;

let status: TiltStatus = "unavailable";
const listeners = new Set<() => void>();
let users = 0;
let listening = false;
let granted = false;
let rest: { x: number; y: number; angle: number } | null = null;
let lastAt = 0;
/** Waiting to see whether readings come without asking (see startTilt). */
let askTimer = 0;

function set(next: TiltStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach((notify) => notify());
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

function permissionApi(): PermissionApi | null {
  if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return null;
  return window.DeviceOrientationEvent as unknown as PermissionApi;
}

function onOrientation(event: DeviceOrientationEvent) {
  if (event.beta === null || event.gamma === null) return;
  // Older iPhones have no screen.orientation, only window.orientation.
  const legacy = (window as unknown as { orientation?: number }).orientation;
  const angle = Math.round(screen.orientation?.angle ?? legacy ?? 0);
  // Sideways (x) and toward you (y), for the way the screen is turned.
  let x = event.gamma;
  let y = event.beta;
  if (angle === 90) {
    x = event.beta;
    y = -event.gamma;
  } else if (angle === 270 || angle === -90) {
    x = -event.beta;
    y = event.gamma;
  } else if (angle === 180) {
    x = -event.gamma;
    y = -event.beta;
  }
  if (Math.abs(angle % 180) === 0 ? Math.abs(event.beta) > UPRIGHT : Math.abs(event.gamma) > UPRIGHT) return;

  const now = performance.now();
  if (!rest || rest.angle !== angle) rest = { x, y, angle };
  else {
    const k = 1 - Math.exp(-Math.min(0.5, (now - lastAt) / 1000) / SETTLE);
    rest.x += (x - rest.x) * k;
    rest.y += (y - rest.y) * k;
  }
  lastAt = now;
  evening.look.yaw = clamp((x - rest.x) / RANGE) * YAW;
  evening.look.pitch = clamp((y - rest.y) / RANGE) * PITCH;
  set("on");
}

function listen() {
  if (listening) return;
  listening = true;
  rest = null;
  window.addEventListener("deviceorientation", onOrientation);
}

function unlisten() {
  if (!listening) return;
  listening = false;
  window.removeEventListener("deviceorientation", onOrientation);
  evening.look.yaw = 0;
  evening.look.pitch = 0;
  rest = null;
}

/** Starts listening where it can, or asks for a tap on an iPhone. */
export function startTilt() {
  users += 1;
  if (users > 1) return;
  const api = permissionApi();
  if (!api || prefersReducedMotion() || !window.matchMedia("(pointer: coarse)").matches) {
    set("unavailable");
    return;
  }
  listen();
  set("waiting");
  // An iPhone sends nothing until asked from a tap; newer Chrome has the same
  // call but sends readings anyway. So listen first, and offer to ask only
  // if nothing has come.
  if (typeof api.requestPermission === "function" && !granted) {
    window.clearTimeout(askTimer);
    askTimer = window.setTimeout(() => {
      if (listening && status === "waiting") set("ask");
    }, 1200);
  }
}

export function stopTilt() {
  users = Math.max(0, users - 1);
  if (users > 0) return;
  window.clearTimeout(askTimer);
  unlisten();
  set("unavailable");
}

/** On an iPhone: ask for the tilt. Call it straight from a tap. */
export function requestTilt() {
  const api = permissionApi();
  if (!api || typeof api.requestPermission !== "function") return;
  api
    .requestPermission()
    .then((answer) => {
      if (answer !== "granted") {
        set("unavailable");
        return;
      }
      granted = true;
      if (users > 0) {
        listen();
        set("waiting");
      }
    })
    .catch(() => set("unavailable"));
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** The tilt's status, for the hint and the button that asks for it. */
export function useTilt() {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => "unavailable" as TiltStatus,
  );
}
