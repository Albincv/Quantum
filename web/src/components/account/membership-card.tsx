"use client";

import { useEffect, useRef, useState } from "react";
import { QrCode, RotateCw } from "lucide-react";
import { cn } from "cn";
import { evening } from "@/components/evening/state";
import type { ApiUser } from "@/lib/api";
import { XP_PER_FIFTH_BOOKING, XP_PER_HOUR } from "@/lib/data";
import { FINE_POINTER, gsap, prefersReducedMotion } from "@/lib/gsap";
import { PassArt, skinOf, type Skin } from "./pass-art";
import { useMemberQr } from "./use-member-qr";

export type PassFaceData = {
  name: string;
  handle?: string;
  tier: string;
  memberId?: string;
  /** The check-in code on the back; empty while it loads. */
  qrSvg?: string;
};

/** The furthest the pass leans toward a mouse, or with the phone (degrees). */
const LEAN_Y = 12;
const LEAN_X = 9;
/** With no hand on it the pass sways this much, so its material shows (degrees). */
const SWAY_Y = 5;
const SWAY_X = 2.5;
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
 * The pass, as a card you can hold: the one card, wherever one appears. It
 * leans toward a mouse, follows a finger dragged across it, and follows the
 * phone once its tilt is allowed (evening.look). A sideways flick, a tap or
 * "Turn it over" turns it to its back: a member's check-in code, large, or for
 * a guest how XP works. It is as wide as `size` makes it, and everything on it
 * scales with that.
 *
 * `skin` is the tier's material; a new one, from `skins`, swings the pass a
 * little and sends the light across it. `opensOnCode` turns it over by itself
 * as it arrives.
 *
 * One frame loop (GSAP's ticker), running only while the pass is on screen,
 * eases the lean; a turn is a tween of the spin. With reduced motion it
 * neither leans, sways nor spins: a turn is a cut.
 */
export function PassCard({
  face,
  guest = false,
  skin = skinOf(face.tier),
  skins = [skin],
  preview = false,
  opensOnCode = false,
  control = true,
  size = "w-full",
  className,
}: {
  face: PassFaceData;
  guest?: boolean;
  skin?: Skin;
  /** Every material it may change to. */
  skins?: readonly Skin[];
  /** The skin isn't the member's own tier: say so. */
  preview?: boolean;
  opensOnCode?: boolean;
  /** The button under it that turns it over. */
  control?: boolean;
  /** Classes that set its width. */
  size?: string;
  className?: string;
}) {
  const hold = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const turnRef = useRef<((dir: 1 | -1) => void) | null>(null);
  const showRef = useRef<(() => void) | null>(null);
  const shown = useRef(skin);
  const [back, setBack] = useState(false);
  const [near, setNear] = useState(false);

  // The four materials are pictures: fetch them a screen or two ahead.
  useEffect(() => {
    const el = hold.current;
    if (!el) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setNear(true);
        watch.disconnect();
      },
      { rootMargin: "200% 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (shown.current === skin) return;
    shown.current = skin;
    showRef.current?.();
  }, [skin]);

  useEffect(() => {
    const el = hold.current;
    const body = card.current;
    if (!el || !body) return;
    const reduced = prefersReducedMotion();
    const fine = window.matchMedia(FINE_POINTER);
    const m = { flip: 0, rx: 0, ry: 0, glint: 0 };
    let turns = 0;
    let hover: { x: number; y: number } | null = null;
    let drag: Drag | null = null;
    let spin: ReturnType<typeof gsap.to> | null = null;
    let sweep: ReturnType<typeof gsap.to> | null = null;
    let painted = "";
    // The light moves over the materials only; on the whole card it would
    // restyle its words and its code on every frame too.
    // Only over the one that shows, and the last one while the new comes in.
    const materials = body.getElementsByClassName("pass-art");
    const seenAt = new Map<Element, number>();

    const paint = () => {
      const transform = `rotateX(${m.rx.toFixed(2)}deg) rotateY(${(m.ry + m.flip).toFixed(2)}deg)`;
      const lx = (Math.max(-2, Math.min(2, m.ry / LEAN_Y)) + m.glint).toFixed(3);
      if (transform + lx === painted) return;
      painted = transform + lx;
      body.style.transform = transform;
      // The light moves over the material with the lean.
      const ly = (-m.rx / LEAN_X).toFixed(3);
      const at = performance.now();
      for (const el of materials) {
        if (el.classList.contains("pass-art-back")) continue;
        if (el.hasAttribute("data-on")) seenAt.set(el, at);
        else if (at - (seenAt.get(el) ?? -Infinity) > 1000) continue;
        (el as HTMLElement).style.setProperty("--lx", lx);
        (el as HTMLElement).style.setProperty("--ly", ly);
      }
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

    showRef.current = () => {
      if (reduced) return;
      m.ry -= 16;
      sweep?.kill();
      m.glint = -1.6;
      sweep = gsap.to(m, { glint: 0, duration: 1.5, ease: "power2.out" });
    };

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
        const t = gsap.ticker.time;
        ty = clamp1(evening.look.yaw / LOOK_YAW) * -LEAN_Y + Math.sin(t * 0.7) * SWAY_Y;
        tx = clamp1(evening.look.pitch / LOOK_PITCH) * LEAN_X + Math.cos(t * 0.53) * SWAY_X;
        ease = 0.06;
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
      sweep?.kill();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("pointerleave", leave);
      turnRef.current = null;
      showRef.current = null;
      body.style.transform = "";
    };
  }, []);

  // Shown to be scanned: the face first, then the code.
  useEffect(() => {
    if (!opensOnCode) return;
    const id = window.setTimeout(() => turnRef.current?.(1), prefersReducedMotion() ? 0 : 550);
    return () => window.clearTimeout(id);
  }, [opensOnCode]);

  return (
    <div className={cn("flex flex-col items-center", className)}>
      <div
        ref={hold}
        className={cn(
          "@container cursor-pointer touch-pan-y select-none [perspective:1400px] [-webkit-tap-highlight-color:transparent]",
          size,
        )}
      >
        <div ref={card} data-pass={skin} className="pass-3d">
          {/* The code is on the back, so the front is all material. Every word
              keeps to the left; the right is the material's. */}
          <div inert={back} aria-hidden={back || undefined} className="pass-front pass-shadow">
            {skins.map((s) => (
              <PassArt key={s} skin={s} on={s === skin} load={near} />
            ))}
            <div className="flex h-full flex-col justify-between p-6">
              <span className="flex items-center gap-2.5 text-[0.8125em] font-medium tracking-[-0.01em] [font-stretch:112%]">
                <span aria-hidden="true" className="pass-mark size-7" />
                Quantum Galaxy
              </span>
              <div className="min-w-0 max-w-[80%]">
                <p className="pass-tier w-fit text-[0.875em] leading-snug font-semibold tracking-[-0.005em] [font-stretch:114%]">{face.tier}</p>
                <p
                  className={cn(
                    "mt-1 truncate pb-[0.12em] text-[1.75em] leading-[1.08] font-light tracking-[-0.04em] [font-stretch:120%]",
                    guest && "opacity-65",
                  )}
                >
                  {face.name}
                </p>
                {face.handle || face.memberId ? (
                  <p className="mt-1.5 flex gap-x-3 text-[0.75em]">
                    {face.handle ? <span className="truncate font-medium text-(--pass-soft)">@{face.handle}</span> : null}
                    {face.memberId ? <span className="shrink-0 tracking-[0.06em] opacity-65 tnum">{face.memberId}</span> : null}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div inert={!back} aria-hidden={!back || undefined} className="pass-back pass-shadow">
            <PassArt skin={skin} load={near} still className="pass-art-back" />
            {guest ? (
              <div className="flex h-full flex-col justify-between p-6">
                <p className="text-[0.8125em] font-semibold tracking-[-0.01em] [font-stretch:110%]">How XP works</p>
                <ul className="grid gap-2.5">
                  <li className="flex items-baseline gap-3">
                    <span className="text-figure w-[2.4em] shrink-0 text-[1.75em] leading-none text-(--pass-soft)">
                      +{XP_PER_HOUR}
                    </span>
                    <span className="text-[0.8125em] leading-snug text-white/75">XP for every hour you play</span>
                  </li>
                  <li className="flex items-baseline gap-3">
                    <span className="text-figure w-[2.4em] shrink-0 text-[1.75em] leading-none text-(--pass-soft)">
                      +{XP_PER_FIFTH_BOOKING}
                    </span>
                    <span className="text-[0.8125em] leading-snug text-white/75">XP more on every fifth visit</span>
                  </li>
                </ul>
                <p className="text-[0.75em] text-white/55">Added at the desk when your session ends.</p>
              </div>
            ) : (
              <div className="flex h-full items-center gap-5 p-5">
                <div className="grid aspect-square h-[min(100%,10em)] shrink-0 place-items-center overflow-hidden rounded-2xl bg-(--pass-tile) p-2">
                  {face.qrSvg ? (
                    <div className="size-full [&>svg]:size-full [&>svg]:mix-blend-multiply" dangerouslySetInnerHTML={{ __html: face.qrSvg }} />
                  ) : (
                    <QrCode aria-hidden="true" className="size-10 text-black/30" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[1.0625em] leading-snug font-semibold [font-stretch:110%]">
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

      {control || preview ? (
        <div className="mt-4 flex min-h-11 items-center gap-3 short:mt-3">
          {control ? (
          <button
            type="button"
            onClick={() => turnRef.current?.(back ? -1 : 1)}
            className="btn-outline inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.875rem] outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <RotateCw aria-hidden="true" className="size-4" />
            {back ? "Turn it back" : "Turn it over"}
          </button>
          ) : null}
          {preview ? (
            <span className="rounded-full bg-white/[0.07] px-3 py-1.5 text-[0.75rem] font-medium text-fg-muted ring-1 ring-white/15">
              Preview<span className="sr-only"> of the {face.tier} pass</span>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A member's own pass, with their check-in code on its back. */
export function MembershipCard({ user, ...rest }: { user: ApiUser } & Omit<React.ComponentProps<typeof PassCard>, "face" | "guest">) {
  const qrSvg = useMemberQr(user.id);
  return (
    <PassCard
      face={{ name: user.name, handle: user.username, tier: user.membership_tier, memberId: user.member_id, qrSvg }}
      {...rest}
    />
  );
}
