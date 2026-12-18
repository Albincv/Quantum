"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Flip } from "gsap/Flip";
import { SplitText } from "gsap/SplitText";
import { useGSAP } from "@gsap/react";

// Registered once for the whole app. GSAP only ever runs inside useGSAP
// (a client-side layout effect), never during the server render.
if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, Flip, SplitText, useGSAP);
}

/** Media query for "motion is welcome". Decorative motion only runs under it. */
export const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/** Hover-capable pointer: pointer-follow effects skip touch screens. */
export const FINE_POINTER = "(hover: hover) and (pointer: fine)";

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export { gsap, ScrollTrigger, Flip, SplitText, useGSAP };
