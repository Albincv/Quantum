"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode, RotateCw } from "lucide-react";
import { cn } from "cn";
import { PassFace, type PassFaceData } from "@/components/account/membership-card";
import { evening } from "@/components/evening/state";
import { FINE_POINTER, gsap, prefersReducedMotion } from "@/lib/gsap";
import { XP_PER_FIFTH_BOOKING, XP_PER_HOUR } from "@/lib/data";

export type Skin = "rookie" | "gamer" | "elite" | "legend";

/** The furthest the pass leans toward a mouse, or with the phone (degrees). */
const LEAN_Y = 12;
const LEAN_X = 9;
/** A drag the pass's whole width turns it this far before it is let go (degrees). */
const DRAG_TURN = 75;
/** evening.look's full range (use-tilt.ts). */
const LOOK_YAW = 0.22;
const LOOK_PITCH = 0.12;

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

type Drag = {
  id: number;
  x0: number;
  y0: number;
  t0: number;
  dx: number;
  /** Became a sideways drag (a scroll is left to the browser). */
  on: boolean;
  trail: { x: number; t: number }[];
};

/**
 * The member pass on the home page, as a card you can hold. It leans toward
 * a mouse, follows a finger dragged across it, and follows the phone once
 * its tilt is allowed (evening.look). A sideways flick, a tap or "Turn it
 * over" turns it to its back: a member's check-in code, large, or for a guest
 * how XP works. `skin` dresses the face for a tier.
 *
 * One frame loop (GSAP's ticker), running only while the pass is on screen,
 * eases the lean; a turn is a tween of the spin. With reduced motion it
 * neither leans nor spins: a turn is a cut.
 */
export function PassStage({
  face,
  guest = false,
  skin,
  preview = false,
  className,
}: {
  face: PassFaceData;
  guest?: boolean;
  skin: Skin;
  /** The skin isn't the member's own tier: say so. */
  preview?: boolean;
  className?: string;
}) {
  const hold = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const turnRef = useRef<((dir: 1 | -1) => void) | null>(null);
  const [back, setBack] = useState(false);

  useEffect(() => {
    const el = hold.current;
    const body = card.current;
    if (!el || !body) return;
    const reduced = prefersReducedMotion();
    const fine = window.matchMedia(FINE_POINTER);
    const m = { flip: 0, rx: 0, ry: 0 };
    let turns = 0;
    let hover: { x: number; y: number } | null = null;
    let drag: Drag | null = null;
    let spin: ReturnType<typeof gsap.to> | null = null;
    let painted = "";

    const paint = () => {
      const transform = `rotateX(${m.rx.toFixed(2)}deg) rotateY(${(m.ry + m.flip).toFixed(2)}deg)`;
      if (transform === painted) return;
      painted = transform;
      body.style.transform = transform;
      // The sheen and the foils slide with the lean.
      body.style.setProperty("--sx", (30 + m.ry * 3).toFixed(1));
      body.style.setProperty("--sy", Math.max(0, m.rx * -4).toFixed(1));
    };

    const turn = (dir: 1 | -1) => {
      turns += dir;
      setBack(turns % 2 !== 0);
      spin?.kill();
      if (reduced) {
        m.flip = turns * 180;
        paint();
        return;
      }
      // The drag's lean becomes part of the turn, so nothing jumps.
      m.flip += m.ry;
      m.ry = 0;
      spin = gsap.to(m, { flip: turns * 180, duration: 1, ease: "power3.out", onUpdate: paint });
    };
    turnRef.current = turn;

    const frame = () => {
      let tx = 0;
      let ty = 0;
      let ease = 0.1;
      if (drag?.on) {
        ty = clamp1(drag.dx / el.clientWidth) * DRAG_TURN;
        ease = 0.35;
      } else if (hover) {
        ty = (hover.x - 0.5) * 2 * LEAN_Y;
        tx = (hover.y - 0.5) * -2 * LEAN_X;
      } else {
        ty = clamp1(evening.look.yaw / LOOK_YAW) * -LEAN_Y;
        tx = clamp1(evening.look.pitch / LOOK_PITCH) * LEAN_X;
      }
      const k = 1 - Math.pow(1 - ease, gsap.ticker.deltaRatio(60));
      m.rx += (tx - m.rx) * k;
      m.ry += (ty - m.ry) * k;
      paint();
    };

    const down = (event: PointerEvent) => {
      if (drag || (event.pointerType === "mouse" && event.button !== 0)) return;
      const at = { x: event.clientX, t: event.timeStamp };
      drag = { id: event.pointerId, x0: event.clientX, y0: event.clientY, t0: event.timeStamp, dx: 0, on: false, trail: [at] };
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && fine.matches && !reduced) {
        const box = el.getBoundingClientRect();
        hover = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
      }
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x0;
      const dy = event.clientY - drag.y0;
      if (!drag.on) {
        // Up and down is the page scrolling: leave it be.
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          drag = null;
          return;
        }
        if (Math.abs(dx) < 8) return;
        drag.on = true;
        el.setPointerCapture(event.pointerId);
      }
      drag.dx = dx;
      drag.trail.push({ x: event.clientX, t: event.timeStamp });
      while (drag.trail.length > 2 && event.timeStamp - drag.trail[0].t > 100) drag.trail.shift();
    };
    const up = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const done = drag;
      drag = null;
      const away: 1 | -1 = turns % 2 !== 0 ? -1 : 1;
      if (!done.on) {
        // A tap.
        const still = Math.hypot(event.clientX - done.x0, event.clientY - done.y0) < 10;
        if (still && event.timeStamp - done.t0 < 500) turn(away);
        return;
      }
      const from = done.trail[0];
      const vx = (event.clientX - from.x) / Math.max(16, event.timeStamp - from.t);
      const flick = Math.abs(vx) > 0.45;
      if (flick || Math.abs(done.dx) > el.clientWidth * 0.28) turn((flick ? vx : done.dx) > 0 ? 1 : -1);
      // Otherwise the frame loop eases it back.
    };
    const cancel = (event: PointerEvent) => {
      if (drag && event.pointerId === drag.id) drag = null;
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType === "mouse") hover = null;
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("pointerleave", leave);

    let running = false;
    const watch = new IntersectionObserver(([entry]) => {
      if (reduced) return;
      if (entry.isIntersecting && !running) gsap.ticker.add(frame);
      else if (!entry.isIntersecting && running) gsap.ticker.remove(frame);
      running = entry.isIntersecting;
    });
    watch.observe(el);

    return () => {
      watch.disconnect();
      gsap.ticker.remove(frame);
      spin?.kill();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("pointerleave", leave);
      turnRef.current = null;
      body.style.transform = "";
    };
  }, []);

  return (
    <div className={cn("flex flex-col items-center", className)}>
      <div
        ref={hold}
        className={cn(
          "@container cursor-pointer touch-pan-y select-none [perspective:1400px] [-webkit-tap-highlight-color:transparent]",
          "w-[max(13rem,min(86vw,24rem,calc((100svh-28rem)*1.586)))]",
          "md:w-[max(13rem,min(70vw,28rem,calc((100svh-28rem)*1.586)))]",
          "wide:w-[min(32rem,40vw,calc((100svh-9rem)*1.586))]",
        )}
      >
        <div ref={card} data-skin={skin} className="pass-3d">
          <PassFace
            face={face}
            guest={guest}
            vars={false}
            inert={back}
            aria-hidden={back || undefined}
            className="pass-front will-change-auto"
          >
            <span aria-hidden="true" data-on={skin === "gamer" ? "" : undefined} className="pass-skin pass-skin-gamer" />
            <span aria-hidden="true" data-on={skin === "elite" ? "" : undefined} className="pass-skin pass-skin-elite" />
            <span aria-hidden="true" data-on={skin === "legend" ? "" : undefined} className="pass-skin pass-skin-legend" />
          </PassFace>

          <div inert={!back} aria-hidden={!back || undefined} className="pass-back">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -z-10 opacity-60 [background-image:radial-gradient(rgb(255_255_255/0.5)_0.6px,transparent_1.1px)] [background-size:11px_11px] [mask-image:radial-gradient(90%_90%_at_5%_100%,#000,transparent_75%)]"
            />
            <span aria-hidden="true" className="pass-sheen" />
            {guest ? (
              <div className="flex h-full flex-col justify-between p-5 sm:p-6">
                <p className="text-[0.8125em] font-semibold tracking-[-0.01em] [font-stretch:110%]">How XP works</p>
                <ul className="grid gap-1.5 sm:gap-2.5">
                  <li className="flex items-baseline gap-3">
                    <span className="text-figure w-[2.4em] shrink-0 text-[1.375em] leading-none text-[#ffd39e] sm:text-[1.75em]">
                      +{XP_PER_HOUR}
                    </span>
                    <span className="text-[0.8125em] leading-snug text-white/75">XP for every hour you play</span>
                  </li>
                  <li className="flex items-baseline gap-3">
                    <span className="text-figure w-[2.4em] shrink-0 text-[1.375em] leading-none text-[#ffd39e] sm:text-[1.75em]">
                      +{XP_PER_FIFTH_BOOKING}
                    </span>
                    <span className="text-[0.8125em] leading-snug text-white/75">XP more on every fifth visit</span>
                  </li>
                </ul>
                <p className="text-[0.75em] text-white/55">Added at the desk when your session ends.</p>
              </div>
            ) : (
              <div className="flex h-full items-center gap-4 p-4 sm:gap-5 sm:p-5">
                <div className="grid aspect-square h-[min(100%,8.5em)] shrink-0 place-items-center overflow-hidden rounded-2xl bg-white p-2 sm:h-[min(100%,10em)]">
                  {face.qrSvg ? (
                    <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: face.qrSvg }} />
                  ) : (
                    <QrCode aria-hidden="true" className="size-10 text-black/30" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[0.9375em] leading-snug font-semibold [font-stretch:110%] sm:text-[1.0625em]">
                    Show this at the desk to check in.
                  </p>
                  <p className="mt-2 text-[0.75em] leading-relaxed text-white/60">
                    {XP_PER_HOUR} XP an hour, {XP_PER_FIFTH_BOOKING} more every fifth visit.
                  </p>
                  {face.memberId ? <p className="mt-2 text-[0.75em] tracking-[0.08em] text-white/60 tnum">{face.memberId}</p> : null}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 flex min-h-11 items-center gap-3 short:mt-3">
        <button
          type="button"
          onClick={() => turnRef.current?.(back ? -1 : 1)}
          className="btn-outline inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.875rem] outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          {back ? "Turn it back" : "Turn it over"}
        </button>
        {preview ? (
          <span className="rounded-full bg-white/[0.07] px-3 py-1.5 text-[0.75rem] font-medium text-fg-muted ring-1 ring-white/15">
            Preview<span className="sr-only"> of the {face.tier} pass</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}
