"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useSmoothScroll } from "@/components/smooth-scroll";
import { prefersReducedMotion, ScrollTrigger } from "@/lib/gsap";

/**
 * A scene played in steps as the page scrolls: a tall track with a stage
 * one screen high inside it, which sticks to the top of the screen (CSS
 * sticky) while the track goes by. The scroll between the stage sticking and
 * letting go is shared evenly between the steps, the first at the top.
 *
 * Returns the step the scroll is on, which changes halfway between two (so
 * the words swap there), and `go(i)`, which glides to step i. With `settle`,
 * a scroll that comes to rest between two steps glides on to the nearer one
 * (ScrollTrigger waits for any finger to lift); never with reduced motion.
 * `onProgress` hears the scroll's exact place, 0 to 1, without a render.
 */
export function useSteps(
  track: RefObject<HTMLElement | null>,
  stage: RefObject<HTMLElement | null>,
  steps: number,
  { settle = false, onProgress }: { settle?: boolean; onProgress?: (progress: number) => void } = {},
) {
  const [step, setStep] = useState(0);
  const trigger = useRef<ScrollTrigger | null>(null);
  const progress = useRef(onProgress);
  const { scrollTo, gliding } = useSmoothScroll();

  useEffect(() => {
    progress.current = onProgress;
  });

  useEffect(() => {
    const el = track.current;
    const pinned = stage.current;
    if (!el || !pinned) return;
    const last = Math.max(1, steps - 1);
    const read = (self: ScrollTrigger) => {
      setStep(Math.round(self.progress * last));
      progress.current?.(self.progress);
    };
    const made = ScrollTrigger.create({
      trigger: el,
      start: "top top",
      end: () => `+=${Math.max(1, el.offsetHeight - pinned.offsetHeight)}`,
      onUpdate: read,
      onRefresh: read,
    });
    trigger.current = made;
    read(made);

    const onEnd = () => {
      // A glide passing through is going somewhere else: a slow phone can miss
      // enough frames of it to look like the scroll came to rest here.
      if (!settle || gliding() || prefersReducedMotion() || !made.isActive) return;
      const s = made.progress * last;
      const part = s - Math.floor(s);
      if (part < 0.2 || part > 0.8) return;
      scrollTo(made.start + (Math.round(s) / last) * (made.end - made.start), { duration: 0.7 });
    };
    ScrollTrigger.addEventListener("scrollEnd", onEnd);
    return () => {
      ScrollTrigger.removeEventListener("scrollEnd", onEnd);
      made.kill();
      trigger.current = null;
    };
  }, [track, stage, steps, settle, scrollTo, gliding]);

  const go = useCallback(
    (i: number, duration = 1.2) => {
      const made = trigger.current;
      if (!made) return;
      const last = Math.max(1, steps - 1);
      const to = made.start + (Math.max(0, Math.min(last, i)) / last) * (made.end - made.start);
      scrollTo(to, prefersReducedMotion() ? { immediate: true } : { duration });
    },
    [steps, scrollTo],
  );

  return { step, go };
}
