"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/components/auth-provider";
import { evening } from "@/components/evening/state";
import { useLineReveal } from "@/components/motion/reveal";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { GAMES, type Game } from "@/lib/data";
import { GameArt } from "./game-art";
import { GameTitle } from "./game-title";
import { POSTERS } from "./posters";
import { signFor } from "./signs";

const COUNT = GAMES.length;
const mod = (n: number, m: number) => ((n % m) + m) % m;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Where a card sits in the deck: the front, the two fanned behind it, and
 *  the rest out of sight. Kept in step with .deck-card[data-depth] in
 *  globals.css, which places them before the script runs. */
type Pose = { xPercent: number; x: number; y: number; rotation: number; scale: number; autoAlpha: number };
const POSES: Pose[] = [
  { xPercent: 0, x: 0, y: 0, rotation: 0, scale: 1, autoAlpha: 1 },
  { xPercent: 12, x: 0, y: 4, rotation: 5, scale: 0.93, autoAlpha: 1 },
  { xPercent: 23, x: 0, y: 12, rotation: 10, scale: 0.86, autoAlpha: 1 },
];
const FAR: Pose = { xPercent: 28, x: 0, y: 20, rotation: 13, scale: 0.8, autoAlpha: 0 };
/** How far the front card leans (degrees), and how long it takes to get there (s). */
const LEAN = { x: 7, y: 9, ease: 0.22 };
/** Where the last card waits to be pulled back in from the left. */
const IN_LEFT: Pose = { xPercent: -95, x: 0, y: 0, rotation: -12, scale: 0.96, autoAlpha: 0 };
const poseAt = (depth: number) => POSES[depth] ?? FAR;
const depthName = (depth: number) => (depth < POSES.length ? String(depth) : "far");

function between(a: Pose, b: Pose, t: number): Pose {
  const m = (p: number, q: number) => p + (q - p) * t;
  return {
    xPercent: m(a.xPercent, b.xPercent),
    x: m(a.x, b.x),
    y: m(a.y, b.y),
    rotation: m(a.rotation, b.rotation),
    scale: m(a.scale, b.scale),
    autoAlpha: m(a.autoAlpha, b.autoAlpha),
  };
}

/** The frame of particles re-forms in a game's colour, sweeping in from `dir`
 *  (evening/scene.ts eases them over). */
function showSign(slug: string, dir: 1 | -1) {
  const chosen = signFor(slug);
  if (evening.sign.index === chosen.index) return;
  evening.sign.index = chosen.index;
  evening.sign.rgb = chosen.sign.rgb;
  evening.sign.dir = dir;
  evening.sign.serial += 1;
}

/** A light tick under the thumb (Android), when motion is welcome. */
function buzz() {
  if (!prefersReducedMotion() && "vibrate" in navigator) navigator.vibrate(8);
}

type Drag = { id: number; x: number; y: number; lastX: number; lastT: number; vx: number; on: boolean };

/**
 * Six o'clock, the dusk going violet: pick the game.
 *
 * The library as a deck of posters, each a picture of what the game is about
 * with its title across it (game-art.tsx, game-title.tsx). The front card leans to a mouse, to the phone's tilt or,
 * left alone, slowly by itself, and a light crosses it as it does. Throw it
 * aside (or flick it) for the next game, drag the other way to pull the last
 * one back, or use the arrows or the arrow keys. Round the deck the
 * evening's points stand as a frame of light, which re-forms in the front
 * game's colour from the side the deck moved, and the section's light with it. A tap on the front card, or
 * the button under the deck, books the room for that game.
 */
export function Games() {
  const root = useRef<HTMLElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const frontRef = useRef(0);
  const flying = useRef(new Set<HTMLElement>());
  const drag = useRef<Drag | null>(null);
  const dragged = useRef(false);
  /** Where the mouse is over the deck (−1 to 1 each way), if it is. */
  const hover = useRef<{ x: number; y: number } | null>(null);
  const [front, setFront] = useState(0);
  /** The pictures wait until the section is close. */
  const [near, setNear] = useState(false);
  const { openBooking } = useAuth();
  useLineReveal(root);

  const game = GAMES[front];
  const sign = signFor(game.slug).sign;

  /** Every card to its place for the current front (those in flight finish first). */
  const layout = (instant = false) => {
    const reduced = instant || prefersReducedMotion();
    cards.current.forEach((card, i) => {
      if (!card || flying.current.has(card)) return;
      const pose = poseAt(mod(i - frontRef.current, COUNT));
      if (reduced) gsap.set(card, pose);
      else gsap.to(card, { ...pose, duration: 0.75, ease: "expo.out", overwrite: "auto" });
    });
  };

  /** A new front card: the deck, the light round it and in the section follow. */
  const choose = (next: number, dir: 1 | -1) => {
    const i = mod(next, COUNT);
    if (i === frontRef.current) return;
    const hadFocus = deck.current?.contains(document.activeElement) ?? false;
    frontRef.current = i;
    setFront(i);
    showSign(GAMES[i].slug, dir);
    buzz();
    layout();
    if (hadFocus) requestAnimationFrame(() => cards.current[i]?.focus({ preventScroll: true }));
  };

  /** The front card is thrown off to one side and goes to the back. */
  const throwFront = (side: -1 | 1) => {
    const card = cards.current[frontRef.current];
    if (card && !prefersReducedMotion()) {
      flying.current.add(card);
      gsap.killTweensOf(card);
      gsap.set(card, { zIndex: 50 });
      gsap.to(card, {
        x: side * (card.offsetWidth * 1.3 + 40),
        y: -12,
        rotation: side * 16,
        autoAlpha: 0,
        duration: 0.5,
        ease: "power2.in",
        onComplete: () => {
          flying.current.delete(card);
          gsap.set(card, { ...poseAt(mod(cards.current.indexOf(card) - frontRef.current, COUNT)), clearProps: "zIndex" });
        },
      });
    }
    choose(frontRef.current + 1, 1);
  };

  /** The last card comes back in from the left, over the front one (from
   *  where a drag has left it, or from just off the deck). Once it is the
   *  front, its data-depth keeps it on top. */
  const pullBack = (fromDrag = false) => {
    const i = mod(frontRef.current - 1, COUNT);
    const card = cards.current[i];
    if (card) {
      flying.current.delete(card);
      gsap.killTweensOf(card);
      if (!fromDrag) gsap.set(card, IN_LEFT);
      gsap.set(card, { clearProps: "zIndex" });
    }
    choose(i, -1);
  };

  const next = () => throwFront(-1);
  const prev = () => pullBack();

  // The first card's light, also after coming back from another page.
  useEffect(() => {
    showSign(GAMES[0].slug, 1);
    layout(true);
    const all = cards.current;
    return () => {
      all.forEach((card) => card && gsap.killTweensOf(card));
    };
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin: "150% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The front card's lean and the light on it, while the deck is on screen.
  useEffect(() => {
    const el = deck.current;
    if (!el || prefersReducedMotion()) return;
    const lean = { x: 0, y: 0 };
    let leaning: HTMLElement | null = null;
    let running = false;
    /** The lean belongs to the front card: written on the deck, it would
     *  restyle all ten of them on every frame. */
    const level = () => {
      for (const name of ["--lx", "--ly", "--rx", "--ry"]) leaning?.style.removeProperty(name);
      leaning = null;
    };
    const tick = (time: number, delta: number) => {
      const d = drag.current;
      const at = hover.current;
      let x = Math.sin(time * 0.62) * 0.42 + evening.look.yaw * 4.5;
      let y = Math.sin(time * 0.47 + 1) * 0.3 + evening.look.pitch * 6;
      if (d?.on) x = clamp((d.lastX - d.x) / 130, -1, 1);
      else if (at) ({ x, y } = at);
      const k = 1 - Math.exp(-delta / 1000 / LEAN.ease);
      lean.x += (clamp(x, -1, 1) - lean.x) * k;
      lean.y += (clamp(y, -1, 1) - lean.y) * k;
      const card = cards.current[frontRef.current];
      if (card !== leaning) {
        level();
        leaning = card;
      }
      if (!card) return;
      card.style.setProperty("--lx", lean.x.toFixed(4));
      card.style.setProperty("--ly", lean.y.toFixed(4));
      card.style.setProperty("--ry", `${(lean.x * LEAN.y).toFixed(3)}deg`);
      card.style.setProperty("--rx", `${(-lean.y * LEAN.x).toFixed(3)}deg`);
    };
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === running) return;
      running = entry.isIntersecting;
      if (running) gsap.ticker.add(tick);
      else gsap.ticker.remove(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      gsap.ticker.remove(tick);
      level();
    };
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragged.current = false;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastT: event.timeStamp, vx: 0, on: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse") {
      const box = event.currentTarget.getBoundingClientRect();
      hover.current = {
        x: clamp(((event.clientX - box.left) / box.width) * 2 - 1, -1, 1),
        y: clamp(((event.clientY - box.top) / box.height) * 2 - 1, -1, 1),
      };
    }
    const d = drag.current;
    if (!d || event.pointerId !== d.id) return;
    const dx = event.clientX - d.x;
    if (!d.on) {
      const dy = event.clientY - d.y;
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        drag.current = null;
        return;
      }
      if (Math.abs(dx) < 8) return;
      d.on = true;
      dragged.current = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Already gone; the moves still arrive.
      }
    }
    const dt = Math.max(1, event.timeStamp - d.lastT);
    d.vx = d.vx * 0.4 + ((event.clientX - d.lastX) / dt) * 0.6;
    d.lastX = event.clientX;
    d.lastT = event.timeStamp;

    const i = frontRef.current;
    const card = cards.current[i];
    if (!card) return;
    const w = card.offsetWidth;
    const behind = cards.current[mod(i + 1, COUNT)];
    const last = cards.current[mod(i - 1, COUNT)];
    gsap.killTweensOf([card, behind, last].filter((el): el is HTMLButtonElement => el !== null));
    if (last) flying.current.delete(last);
    if (dx < 0) {
      // Throwing: the front card leans and lifts; the next one comes up a little.
      gsap.set(card, { ...POSES[0], x: dx, y: -Math.min(10, -dx * 0.04), rotation: clamp(dx / w, -1, 1) * 10, scale: 1.02 });
      if (behind) gsap.set(behind, between(POSES[1], POSES[0], Math.min(1, -dx / (w * 0.6)) * 0.4));
      if (last) gsap.set(last, FAR);
    } else {
      // Pulling back: the last card follows the finger in from the left.
      const t = Math.min(1, dx / (w * 0.9));
      gsap.set(card, { ...POSES[0], x: dx * 0.18, rotation: t * 2 });
      if (behind) gsap.set(behind, POSES[1]);
      if (last) gsap.set(last, { ...between(IN_LEFT, POSES[0], t * 0.8), zIndex: 45 });
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    // The click a drag ends with is not a tap on the card; the next one is.
    window.setTimeout(() => {
      dragged.current = false;
    }, 60);
    const dx = event.clientX - d.x;
    const w = cards.current[frontRef.current]?.offsetWidth ?? 280;
    const flick = Math.abs(d.vx) > 0.5 && Math.sign(d.vx) === Math.sign(dx) && event.timeStamp - d.lastT < 90;
    if (dx < 0 && (dx < -w * 0.25 || flick)) throwFront(-1);
    else if (dx > 0 && (dx > w * 0.25 || flick)) pullBack(true);
    else {
      // Not far enough: everything springs back.
      const last = cards.current[mod(frontRef.current - 1, COUNT)];
      if (last) gsap.set(last, { clearProps: "zIndex" });
      layout();
    }
  };

  const onPointerCancel = () => {
    if (drag.current?.on) layout();
    drag.current = null;
    dragged.current = false;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      prev();
    }
  };

  const book = (g: Game) => openBooking({ gameTitle: g.title, players: g.recommendedPlayers });

  return (
    <section
      ref={root}
      id="games"
      data-sky="games"
      aria-labelledby="games-title"
      className="games-light tone-dusk relative overflow-x-clip pt-24 pb-28 md:pt-36 md:pb-36 lg:pb-40 tall:pb-[calc(6rem+env(safe-area-inset-bottom))]"
      style={{ "--accent": `rgb(${sign.rgb.join(" ")})` } as CSSProperties}
    >
      <div className="wrap grid gap-y-8 lg:grid-cols-12 lg:items-center lg:gap-x-10">
        <div className="lg:col-span-5">
          <h2 id="games-title" data-reveal className="text-title">
            Ten games and more, ready when you are.
          </h2>
          <p className="text-lead mt-5 max-w-[38ch] tall:mt-4 tall:text-[0.9375rem] short:hidden">
            Every game is installed and updated before you arrive. Throw a card aside for the next one; tap the one in
            front to book it.
          </p>
        </div>

        <div className="lg:col-span-7 lg:row-span-2">
          {/* The deck, with the box its frame of light forms in. */}
          <div className="relative mx-auto w-[min(68vw,17.5rem)] sm:w-[19rem] lg:w-[21rem]">
            <div aria-hidden="true" data-anchor="sign" className="pointer-events-none absolute -inset-x-[13%] -inset-y-[9%]" />
            <div
              ref={deck}
              role="group"
              aria-roledescription="carousel"
              aria-label="Games"
              onKeyDown={onKeyDown}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onPointerLeave={() => {
                hover.current = null;
              }}
              className="deck relative aspect-[3/4] w-full cursor-grab touch-pan-y select-none active:cursor-grabbing"
            >
              {GAMES.map((g, i) => {
                const depth = mod(i - front, COUNT);
                const isFront = depth === 0;
                const s = signFor(g.slug).sign;
                const poster = Boolean(POSTERS[g.slug]);
                return (
                  <button
                    key={g.slug}
                    ref={(el) => {
                      cards.current[i] = el;
                    }}
                    type="button"
                    tabIndex={isFront ? 0 : -1}
                    aria-hidden={isFront ? undefined : true}
                    aria-label={isFront ? `Book the room for ${g.title}` : undefined}
                    data-depth={depthName(depth)}
                    data-front={isFront ? "" : undefined}
                    onClick={() => {
                      if (dragged.current) {
                        dragged.current = false;
                        return;
                      }
                      if (isFront) book(g);
                      else if (depth === COUNT - 1) prev();
                      else choose(i, 1);
                    }}
                    className="deck-card rounded-[1.5rem] text-left text-[#edf0f5] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
                    style={{ "--card-accent": `rgb(${s.rgb.join(" ")})` } as CSSProperties}
                  >
                    <span className="deck-face">
                      <GameArt slug={g.slug} load={near && (depth < 3 || depth === COUNT - 1)} lit={isFront || depth === 1} />
                      <span className={cn("deck-words flex flex-col justify-between", poster && "p-[4.5%]")}>
                        <span className="deck-genre self-start">{poster ? null : g.genre}</span>
                        <span className="block">
                          {/* A real poster carries its own title. */}
                          {poster ? null : <GameTitle slug={g.slug} title={g.title} />}
                          <span className="mt-4 flex items-center justify-between gap-3 text-[0.8125rem] text-[#c9cfdb]">
                            <span className={cn("tnum", poster && "deck-label")}>{g.play}</span>
                            <span className={cn("deck-tap font-semibold text-[#edf0f5]", poster && "deck-label")}>Tap to book</span>
                          </span>
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-5 lg:col-span-5 lg:items-start">
          <div className="flex w-full max-w-[22rem] items-center justify-between gap-3 lg:max-w-none lg:justify-start lg:gap-5">
            <button
              type="button"
              aria-label="Previous game"
              onClick={prev}
              className="btn-outline grid size-12 shrink-0 place-items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
            </button>
            <ol aria-hidden="true" className="flex items-center gap-1.5">
              {GAMES.map((g, i) => (
                <li key={g.slug} className={cn("deck-dot", i === front && "deck-dot-on")} />
              ))}
            </ol>
            <button
              type="button"
              aria-label="Next game"
              onClick={next}
              className="btn-outline grid size-12 shrink-0 place-items-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <ArrowRight aria-hidden="true" className="size-4" />
            </button>
          </div>
          <p aria-live="polite" className="text-center text-[0.9375rem] text-fg-muted lg:text-left">
            <span className="font-medium text-fg">{game.title}</span>. {game.genre}, {game.play}.
          </p>
          <button
            type="button"
            data-dock-hide
            onClick={() => book(game)}
            className="btn-lamp inline-flex h-12 max-w-full items-center rounded-full px-7 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
          >
            <span className="truncate">Book for {game.title}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
