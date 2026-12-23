"use client";

import { useRef, type RefObject } from "react";
import { FINE_POINTER, gsap, MOTION_OK, ScrollTrigger, SplitText, useGSAP } from "@/lib/gsap";

/**
 * Headings marked `data-reveal` open the first time they come into view:
 * each line rises out of its mask while Archivo's width axis stretches it
 * from narrow to its set width. Lines re-split when the width or the fonts
 * change, without playing again. Nothing moves for reduced motion.
 *
 * The scroll trigger lives outside SplitText's onSplit on purpose: a re-split
 * can land in the middle of a ScrollTrigger refresh (fonts finishing while a
 * link jumps down the page), and creating a trigger there breaks GSAP.
 *
 * Pass `version` when a heading is replaced after the page opens: a new
 * value sets the headings up again.
 */
export function useLineReveal(scope: RefObject<HTMLElement | null>, version?: string) {
  useGSAP(
    () => {
      const root = scope.current;
      if (!root) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const made = gsap.utils.toArray<HTMLElement>("[data-reveal]", root).map((el) => {
          const wide = parseFloat(getComputedStyle(el).fontStretch) || 100;
          const narrow = Math.max(62, wide - 48);
          let played = false;
          let split: SplitText | null = null;
          // Splitting every heading on the page at once was the biggest block
          // of work while the page opens, so each one splits a screen before
          // it arrives (or on the spot, when a link jumps straight to it).
          const prepare = () => {
            split ??= SplitText.create(el, {
              type: "lines",
              mask: "lines",
              linesClass: "reveal-line",
              autoSplit: true,
              // Fresh lines wait below their masks until the heading plays, and
              // sit in place once it has.
              onSplit: (self) => {
                // The masks reach a little below the line, so a "g" keeps its tail.
                gsap.set(self.masks, { paddingBottom: "0.16em", marginBottom: "-0.16em" });
                gsap.set(self.lines, played ? { yPercent: 0, "--w": wide } : { yPercent: 125, "--w": narrow });
              },
            });
            return split;
          };
          const near = ScrollTrigger.create({ trigger: el, start: "top bottom+=100%", onEnter: prepare });
          const trigger = ScrollTrigger.create({
            trigger: el,
            start: "top 88%",
            // Not once: true. A trigger that kills itself while the page opens
            // already scrolled past it (a /#section link) breaks ScrollTrigger.
            onEnter: () => {
              if (played) return;
              const lines = prepare().lines;
              played = true;
              gsap.to(lines, {
                yPercent: 0,
                "--w": wide,
                duration: 1.35,
                ease: "expo.out",
                stagger: 0.085,
                overwrite: true,
              });
            },
          });
          return () => {
            near.kill();
            trigger.kill();
            split?.revert();
          };
        });
        return () => made.forEach((undo) => undo());
      });
      return () => mm.revert();
    },
    { scope, dependencies: [version], revertOnUpdate: true },
  );
}

/**
 * The label slides up and a copy rolls in from below on hover. Put it inside
 * an element with the `group` class; screen readers read the label once.
 */
export function RollText({ children }: { children: string }) {
  return (
    <span className="relative inline-flex overflow-hidden">
      <span className="block transition-transform duration-500 ease-out-expo group-hover:-translate-y-full group-focus-visible:-translate-y-full">
        {children}
      </span>
      <span
        aria-hidden="true"
        className="absolute inset-0 block translate-y-full transition-transform duration-500 ease-out-expo group-hover:translate-y-0 group-focus-visible:translate-y-0"
      >
        {children}
      </span>
    </span>
  );
}

/** A button that leans toward the pointer while it is near (fine pointers, motion allowed). */
export function useMagnetic<T extends HTMLElement>(strength = 0.28) {
  const ref = useRef<T>(null);
  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add(`${MOTION_OK} and ${FINE_POINTER}`, () => {
        const x = gsap.quickTo(el, "x", { duration: 0.7, ease: "power3" });
        const y = gsap.quickTo(el, "y", { duration: 0.7, ease: "power3" });
        const move = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          x((e.clientX - (r.left + r.width / 2)) * strength);
          y((e.clientY - (r.top + r.height / 2)) * strength);
        };
        const leave = () => {
          x(0);
          y(0);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerleave", leave);
        return () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerleave", leave);
        };
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return ref;
}
