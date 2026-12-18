"use client";

import { usePathname } from "next/navigation";
import { useRef } from "react";
import { gsap, MOTION_OK, useGSAP } from "@/lib/gsap";

/** The page shown last. Nothing opens for the first load. */
let shown: string | null = null;

/** Where the last click landed (or, from the keyboard, the link it came from). */
let origin: { x: number; y: number; at: number } | null = null;

if (typeof window !== "undefined") {
  window.addEventListener(
    "click",
    (event) => {
      let { clientX: x, clientY: y } = event;
      if (event.detail === 0 && event.target instanceof Element) {
        const box = (event.target.closest("a, button") ?? event.target).getBoundingClientRect();
        x = box.left + box.width / 2;
        y = box.top + box.height / 2;
      }
      origin = { x, y, at: performance.now() };
    },
    { capture: true, passive: true },
  );
}

/** The part of the site a path belongs to: home, the Arena or the player pages. */
const part = (path: string) => path.split("/")[1] ?? "";

/**
 * Every page after the first opens from the point you clicked: a circle of
 * the new page, edged with a ring of lamp light, that widens past the corners
 * of the screen. The header stays put. Moving between the player pages keeps
 * them still (their own tabs show the change), and nothing moves for reduced
 * motion.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const pathname = usePathname();
  // Where this page was reached from, kept on the instance: Strict Mode runs
  // the effect below a second time, and that run must see the same answer.
  const arrival = useRef<{ path: string; from: string | null } | null>(null);

  useGSAP(
    () => {
      if (arrival.current?.path !== pathname) {
        arrival.current = { path: pathname, from: shown };
        shown = pathname;
      }
      const previous = arrival.current.from;
      const el = page.current;
      const edge = ring.current;
      if (previous === null || part(previous) === part(pathname) || !el || !edge) return;
      if (!window.matchMedia(MOTION_OK).matches) return;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const recent = origin && performance.now() - origin.at < 4000 ? origin : null;
      const x = recent?.x ?? w / 2;
      const y = recent?.y ?? h / 2;
      const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 24;
      const state = { r: 0 };

      const draw = () => {
        const box = el.getBoundingClientRect();
        el.style.clipPath = `circle(${state.r.toFixed(1)}px at ${(x - box.left).toFixed(1)}px ${(y - box.top).toFixed(1)}px)`;
        edge.style.width = edge.style.height = `${(state.r * 2).toFixed(1)}px`;
        edge.style.transform = `translate3d(${(x - state.r).toFixed(1)}px, ${(y - state.r).toFixed(1)}px, 0)`;
      };

      draw();
      gsap
        .timeline({
          onComplete: () => {
            el.style.removeProperty("clip-path");
            gsap.set(edge, { opacity: 0 });
          },
        })
        .to(state, { r: reach, duration: 1.15, ease: "expo.inOut", onUpdate: draw }, 0)
        .fromTo(edge, { opacity: 1 }, { opacity: 0, duration: 0.45, ease: "power1.in" }, 0.75);

      return () => el.style.removeProperty("clip-path");
    },
    { dependencies: [pathname] },
  );

  return (
    <>
      <div ref={page}>{children}</div>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        <span ref={ring} className="portal-ring" />
      </div>
    </>
  );
}
