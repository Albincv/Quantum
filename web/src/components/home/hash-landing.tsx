"use client";

import { useEffect } from "react";
import { useSmoothScroll } from "@/components/smooth-scroll";
import { ScrollTrigger } from "@/lib/gsap";

/** How long after arriving a late change above the section (tonight's
 *  hours, the cup's details) still brings the reader back to it. */
const SETTLE_MS = 4000;

/** What the reader does to take the page over. */
const TAKE_OVER = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/**
 * Arriving on "/#book" from another page: land once the sticky sections have
 * their height, and stay landed while content above it still arrives (the
 * cup grows when its details load), until the reader moves the page.
 */
export function HashLanding() {
  const { scrollTo } = useSmoothScroll();
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const main = document.getElementById("main");
    let landed = false;
    let done = false;
    let frame = 0;

    const land = () => {
      const target = document.getElementById(id);
      if (!target || done) return;
      if (!landed) ScrollTrigger.refresh();
      scrollTo(target, { immediate: true });
      landed = true;
    };
    const timer = window.setTimeout(land, 120);

    // The page above changed height: land again, once a frame.
    const resized = new ResizeObserver(() => {
      if (!landed || done) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(land);
    });
    if (main) resized.observe(main);

    const finish = () => {
      if (done) return;
      done = true;
      resized.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(cap);
      for (const type of TAKE_OVER) window.removeEventListener(type, finish);
    };
    for (const type of TAKE_OVER) window.addEventListener(type, finish, { passive: true });
    const cap = window.setTimeout(finish, SETTLE_MS);

    return () => {
      window.clearTimeout(timer);
      finish();
    };
  }, [scrollTo]);
  return null;
}
