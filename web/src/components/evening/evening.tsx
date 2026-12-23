"use client";

import { useEffect, useRef } from "react";
import { startTilt, stopTilt } from "@/components/home/use-tilt";
import { SmoothLink } from "@/components/smooth-scroll";
import { formatTime12 } from "@/lib/format";
import { gsap, prefersReducedMotion, ScrollTrigger } from "@/lib/gsap";
import { setText } from "@/lib/set-text";
import { evening, lensFor, SKY, STAGE, type SkyKey } from "./state";
import type { EveningScene } from "./scene";

type Rgb = [number, number, number];

function hex(value: string): Rgb {
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function rgba(a: number[], b: number[], t: number) {
  const c = a.map((v, i) => lerp(v, b[i], t));
  return c.length === 4
    ? `rgb(${c[0].toFixed(0)} ${c[1].toFixed(0)} ${c[2].toFixed(0)} / ${c[3].toFixed(3)})`
    : `rgb(${c[0].toFixed(0)} ${c[1].toFixed(0)} ${c[2].toFixed(0)})`;
}

/** What shows the sky's own colour, by class. As the page moves: panes, and the
 *  fixed things that follow the section under them. Then the members' dots,
 *  which only their own section shows, and the dusk sections, which take it
 *  for the gap round a focused button: those can wait for the scroll to rest. */
const SKY_USERS = ["sky-pane", "follow-tone"];
const SKY_DOTS = ["tier-dot"];
const SKY_RESTS = ["tone-dusk"];

/** "7:40 pm" from a decimal hour; 24 reads as 12:00 am. */
function clock(hour: number) {
  const total = Math.round(hour * 60) % (24 * 60);
  return formatTime12(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`, "always");
}

type Measured = { key: SkyKey; top: number; bottom: number }[];

/** The walk round the room: a tall track whose stage, one screen high,
 *  sticks to the top while the track goes by. Where the track starts on the
 *  page, the scroll from one stop to the next, and how many steps there are
 *  (the room as a whole, then each stop). */
type Walk = { top: number; step: number; steps: number };

/** A box a section keeps for its shape, on the page. */
type Box = { left: number; top: number; width: number; height: number };

const ANCHORS = ["sign", "ring", "cup"] as const;

const TALL = "(max-aspect-ratio: 85/100)";

/** How long each stop of the walk holds still, at each end of the scroll
 *  between two stops (a share of it), so the camera rests at every stop. */
const HOLD = 0.225;

/** A drag looks round the room a little faster than the finger moves, so a
 *  thumb's sweep turns the head by more than the view is wide. */
const TURN_GAIN = 1.25;

/** Where a drag on the room, or a tap on the hero, may not start:
 *  the controls. With a mouse, text is left for selecting. */
const NOT_ORBIT = "a,button,input,select,textarea,label,summary,[role='button'],[data-no-orbit]";
const TEXT = "p,h1,h2,h3,li";

/** Anything that hurries the opening to its end. */
const SKIP_ON = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/** The rail's chapters: each section by its hour, as the header names it. */
const CHAPTERS: { key: SkyKey; href: string; name: string }[] = [
  { key: "room", href: "/#room", name: "The room" },
  { key: "games", href: "/#games", name: "Games" },
  { key: "plan", href: "/#pricing", name: "Prices" },
  { key: "members", href: "/#membership", name: "Members" },
  { key: "cup", href: "/#arena", name: "The cup" },
  { key: "visit", href: "/#visit", name: "Visit" },
];

/**
 * The home page's evening. As you scroll, the sky goes from four in the
 * afternoon to midnight, the header follows the light, and one cloud of
 * points behind the page becomes, in turn, the sun over the water, the room,
 * each game's sign, tonight's hours, the stars, the cup and the galaxy.
 *
 * Reads every element marked data-sky (in page order); the box the hero
 * keeps for the sun (data-anchor="sun"), which sets as the hero scrolls away
 * while its points become the room; the walk round the room (data-walk, its stage data-walk-stage and dock
 * data-walk-dock), whose scroll moves the camera from stop to stop; and the
 * boxes the games, plan and cup sections keep for their shapes
 * (data-anchor="sign|ring|cup"). A sideways drag on a section marked
 * data-orbit looks round the room; a tap on one marked data-ripple sends a
 * ring through the points.
 */
export function Evening() {
  const host = useRef<HTMLDivElement>(null);
  const horizon = useRef<HTMLDivElement>(null);
  const clockText = useRef<HTMLSpanElement>(null);
  const clockDot = useRef<HTMLSpanElement>(null);
  const ticks = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    const reduced = prefersReducedMotion();
    let sections: Measured = [];
    let walk: Walk | null = null;
    /** Where the room is whole: as the walk's stage arrives. */
    let enterEnd = 0;
    const boxes: Record<(typeof ANCHORS)[number], Box | null> = { sign: null, ring: null, cup: null };
    let scene: EveningScene | null = null;
    /** The height of the canvas: the screen's, and on a phone the tallest it
     *  gets, so its toolbar coming and going changes nothing (.evening-canvas). */
    const tallest = () => host.current?.clientHeight || window.innerHeight;
    let vh = tallest();
    let vw = root.clientWidth || window.innerWidth;
    /** How far the page scrolls, kept by measure(): reading it in update()
     *  would make the browser lay the page out again on every frame. */
    let scrollMax = 1;
    let lastClock = "";
    let lastUnder = "";
    // The sky's colours as last written: a value is written only when it
    // changes. Written on <html>, --sky would be inherited by every element
    // and restyle the whole page each time, which a phone feels as a stutter,
    // so it goes to the page's ground and to the few things that show it. The
    // glow's colours are only the horizon's, and are written there.
    const byClass = (names: string[]) => names.map((name) => document.getElementsByClassName(name));
    const [skyUsers, skyDots, skyRests] = [SKY_USERS, SKY_DOTS, SKY_RESTS].map(byClass);
    const giveSky = (to: HTMLCollectionOf<Element>[]) => {
      for (const users of to) for (const el of users) (el as HTMLElement).style.setProperty("--sky", sky);
    };
    let sky = "";
    let skyKept = "";
    const keepSky = () => {
      if (skyKept === sky) return;
      skyKept = sky;
      giveSky(skyDots);
      giveSky(skyRests);
    };
    const paintGround = (value: string, members: boolean) => {
      if (sky === value) return;
      sky = value;
      root.style.backgroundColor = value;
      giveSky(skyUsers);
      if (members) giveSky(skyDots);
    };
    const glow = horizon.current ?? root;
    const skyVars: Record<string, string> = {};
    const paintGlow = (name: string, value: string) => {
      if (skyVars[name] === value) return;
      skyVars[name] = value;
      glow.style.setProperty(name, value);
    };
    /** The scroll clock is for wide screens; a phone never shows it. */
    let railShown = true;
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const themeBefore = themeMeta?.getAttribute("content");
    const tall = window.matchMedia(TALL);

    // The opening plays in full on the first visit of a session, from the
    // top of the page; anything you do hurries it to its end.
    let seen = true;
    try {
      seen = sessionStorage.getItem("qg-opened") === "1";
    } catch {
      // Storage is off: no opening.
    }
    evening.intro = !seen && !reduced && window.scrollY < vh * 0.5;
    evening.skipIntro = false;
    const markOpened = window.setTimeout(() => {
      try {
        sessionStorage.setItem("qg-opened", "1");
      } catch {
        // Storage is off.
      }
    }, 600);
    const skip = () => {
      evening.skipIntro = true;
      for (const type of SKIP_ON) window.removeEventListener(type, skip);
    };
    for (const type of SKIP_ON) window.addEventListener(type, skip, { passive: true });

    // Tilting a phone turns the shapes a little (iPhones ask first, from the hero).
    startTilt();

    const measure = () => {
      vh = tallest();
      vw = root.clientWidth || window.innerWidth;
      const y = window.scrollY;
      sections = Array.from(document.querySelectorAll<HTMLElement>("[data-sky]"))
        .filter((el) => (el.dataset.sky ?? "") in SKY)
        .map((el) => {
          const box = el.getBoundingClientRect();
          return { key: el.dataset.sky as SkyKey, top: box.top + y, bottom: box.bottom + y };
        });

      // The walk: its stage sticks while the track scrolls by, one step of
      // scroll a stop. Its views are centred in the space its dock's card
      // leaves: above the card on a tall screen, beside it on a wide one.
      walk = null;
      evening.view.x = 0;
      evening.view.y = 0;
      const track = document.querySelector<HTMLElement>("[data-walk]");
      const stage = track?.querySelector<HTMLElement>("[data-walk-stage]");
      if (track && stage && track.offsetParent !== null) {
        const steps = Math.max(2, Number(track.dataset.steps) || 6);
        const box = track.getBoundingClientRect();
        const stageBox = stage.getBoundingClientRect();
        walk = {
          top: box.top + y,
          step: Math.max(1, (box.height - stageBox.height) / (steps - 1)),
          steps,
        };
        const card = stage.querySelector<HTMLElement>("[data-walk-dock] .sky-pane");
        if (card) {
          const c = card.getBoundingClientRect();
          if (tall.matches) evening.view.y = clamp01((c.top - stageBox.top) / vh) > 0.2 ? 1 - (c.top - stageBox.top) / vh : 0;
          else evening.view.x = clamp01((c.right - stageBox.left) / vw) < 0.7 ? (c.right - stageBox.left) / vw : 0;
        }
      }
      enterEnd = walk ? Math.max(vh * 0.4, walk.top - vh * 0.1) : (sections.find((s) => s.key === "hero")?.bottom ?? vh);

      // The hero's sun: where its box is with the page at the top. The sun
      // sets on the scroll, so it doesn't also move with the page.
      evening.anchors.sun = null;
      const sun = document.querySelector<HTMLElement>('[data-anchor="sun"]');
      if (sun && sun.offsetParent !== null) {
        const b = sun.getBoundingClientRect();
        if (b.height > 24) evening.anchors.sun = { x: (b.left + b.width / 2) / vw, y: (b.top + y + b.height / 2) / vh, w: b.width / vh, h: b.height / vh };
      }

      // The boxes the sections keep for their shapes.
      for (const key of ANCHORS) {
        const el = document.querySelector<HTMLElement>(`[data-anchor="${key}"]`);
        if (el && el.offsetParent !== null) {
          const b = el.getBoundingClientRect();
          boxes[key] = { left: b.left, top: b.top + y, width: b.width, height: b.height };
        } else boxes[key] = null;
      }

      // Each chapter's tick sits where the clock's dot will be once you are there.
      scrollMax = Math.max(1, root.scrollHeight - vh);
      railShown = (clockDot.current?.getClientRects().length ?? 0) > 0;
      CHAPTERS.forEach((chapter, i) => {
        const tick = ticks.current[i];
        const section = sections.find((s) => s.key === chapter.key);
        if (tick && section) tick.style.top = `${(clamp01(section.top / scrollMax) * 100).toFixed(2)}%`;
      });
    };

    const update = () => {
      if (!sections.length) return;
      const y = window.scrollY;
      const focus = y + vh * 0.55;
      const band = vh * 0.36;

      // Which section the eye is on, and how far it has blended into the next.
      let i = 0;
      while (i < sections.length - 1 && focus >= sections[i + 1].top) i++;
      let from = i;
      let to = i;
      let t = 0;
      const next = sections[i + 1];
      const prev = sections[i - 1];
      if (next && focus > next.top - band) {
        to = i + 1;
        t = clamp01((focus - (next.top - band)) / (2 * band));
      } else if (prev && focus < sections[i].top + band) {
        from = i - 1;
        t = clamp01((focus - (sections[i].top - band)) / (2 * band));
      }
      const a = SKY[sections[from].key];
      const b = SKY[sections[to].key];
      const e = smooth(t);

      paintGround(rgba(hex(a.sky), hex(b.sky), e), sections[from].key === "members" || sections[to].key === "members");
      paintGlow("--horizon", rgba(a.horizon, b.horizon, e));
      paintGlow("--zenith", rgba(a.zenith, b.zenith, e));
      paintGlow("--sun", rgba(a.sun, b.sun, e));

      // The header, and the browser's own bar, follow the section under them.
      const under = sections.find((s) => y + 36 >= s.top && y + 36 < s.bottom) ?? sections[0];
      const tone = SKY[under.key].tone;
      if (root.dataset.tone !== tone) root.dataset.tone = tone;
      if (under.key !== lastUnder) {
        lastUnder = under.key;
        themeMeta?.setAttribute("content", SKY[under.key].sky);
      }

      evening.from = a.stage;
      evening.to = b.stage;
      evening.mix = a.stage === b.stage ? 0 : t;
      evening.glow = lerp(a.glow, b.glow, e);
      evening.dim = lerp(a.dim, b.dim, e);
      const ia = hex(a.ink);
      const ib = hex(b.ink);
      evening.ink = [lerp(ia[0], ib[0], e), lerp(ia[1], ib[1], e), lerp(ia[2], ib[2], e)];

      // The way in: as the hero scrolls away the sun sets, and as it goes its
      // points fly to their places in the room, where the screen comes on
      // (the scene cuts from one to the other at the middle with reduced
      // motion).
      const enter = clamp01(y / Math.max(1, enterEnd));
      evening.enter = enter;
      evening.set = clamp01(enter / 0.66);
      evening.lights = reduced ? (enter < 0.5 ? 0 : 1) : smooth(clamp01((enter - 0.66) / 0.28));
      if (enter < 1) {
        evening.from = STAGE.sun;
        evening.to = STAGE.room;
        evening.mix = clamp01((enter - 0.08) / 0.86);
      }

      // On into the games, the same way back: the camera goes up close to
      // the screen as the room's points pour back into it, then the screen's
      // dots become the first game's sign. They stay the room's crisp dots
      // until then, and turn to points of light (unseen) on the way.
      let exit = 0;
      if (evening.from === STAGE.room && evening.to === STAGE.dust) {
        exit = clamp01(t / 0.5);
        if (t < 0.5) {
          evening.to = STAGE.screen;
          evening.mix = exit;
        } else {
          evening.from = STAGE.screen;
          evening.mix = (t - 0.5) / 0.5;
        }
        const late = smooth(clamp01((t - 0.5) / 0.5));
        evening.glow = lerp(a.glow, b.glow, late);
        evening.dim = lerp(a.dim, b.dim, late);
        evening.ink = [lerp(ia[0], ib[0], late), lerp(ia[1], ib[1], late), lerp(ia[2], ib[2], late)];
      }
      evening.exit = exit;

      // The walk. While its stage is stuck, each step of scroll moves the
      // camera on one stop, resting at each for a while; with reduced motion
      // it cuts at the middle instead. The lights on the room show once the
      // room has formed, until the first stop.
      let rp = 0;
      let spots = 0;
      if (walk) {
        const last = walk.steps - 1;
        const s = (y - walk.top) / walk.step;
        const c = Math.max(0, Math.min(last, s));
        if (reduced) rp = Math.round(c);
        else {
          const j = Math.min(last - 1, Math.floor(c));
          rp = j + smooth(clamp01((c - j - HOLD) / (1 - 2 * HOLD)));
        }
        spots = (1 - clamp01(s / 0.35)) * smooth(clamp01((enter - 0.82) / 0.18));
      }
      evening.rp = Math.min(5, rp);
      evening.spotsShow = spots;

      // Where each kept box is on screen now.
      for (const key of ANCHORS) {
        const box = boxes[key];
        evening.anchors[key] = box
          ? {
              x: (box.left + box.width / 2) / vw,
              y: (box.top - y + box.height / 2) / vh,
              w: box.width / vh,
              h: box.height / vh,
            }
          : null;
      }

      // The sky's glow is the sun's: it sinks with it, then waits where the
      // room's screen lights up.
      const sunBox = evening.anchors.sun;
      if (sunBox) {
        const rest = tall.matches ? [50, 30] : [70, 56];
        const over = smooth(clamp01((enter - 0.45) / 0.55));
        const at = [sunBox.x * 100, (sunBox.y + sunBox.h * 0.6 * evening.set) * 100].map((v, k) => lerp(v, rest[k], over));
        paintGlow("--sun-at", `${at[0].toFixed(1)}% ${at[1].toFixed(1)}%`);
      }

      // The scroll clock: the evening's hour at this point of the page.
      if (!railShown) return;
      const here = sections[i];
      const after = sections[i + 1];
      const within = clamp01((focus - here.top) / Math.max(1, (after?.top ?? here.bottom) - here.top));
      const hour = lerp(SKY[here.key].hour, after ? SKY[after.key].hour : SKY[here.key].hour + 0.99, within);
      const text = clock(Math.min(hour, 24));
      if (text !== lastClock && clockText.current) {
        setText(clockText.current, text);
        lastClock = text;
      }
      if (clockDot.current) clockDot.current.style.transform = `translateY(${(clamp01(y / scrollMax) * 100).toFixed(2)}%)`;
    };

    measure();
    update();
    keepSky();
    ScrollTrigger.addEventListener("scrollEnd", keepSky);
    const trigger = ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: update,
      onRefresh: () => {
        measure();
        update();
      },
    });

    // Content that grows after load (live times, the cup) moves the sections.
    const main = document.getElementById("main");
    const resized = new ResizeObserver(() => {
      measure();
      update();
    });
    if (main) resized.observe(main);
    // A phone's toolbar coming and going is a resize too, one that leaves the
    // canvas and the page as they were: nothing to do.
    let resizeFrame = 0;
    const onResize = () => {
      if (tallest() === vh && (root.clientWidth || window.innerWidth) === vw) return;
      scene?.resize();
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        measure();
        update();
      });
    };
    window.addEventListener("resize", onResize);
    const onTall = () => {
      measure();
      update();
    };
    tall.addEventListener("change", onTall);

    // Where the pointer is, for the points that part round it.
    const aim = (event: PointerEvent) => {
      evening.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      evening.pointer.y = -((event.clientY / vh) * 2 - 1);
      evening.pointer.seen = true;
    };

    // Drag to look round the room. A sideways drag that starts on a section
    // marked data-orbit turns the view with it; an upright one scrolls.
    if (sessionStorage.getItem("qg-turned")) root.dataset.turned = "";
    type Drag = { id: number; el: Element; x: number; y: number; from: number; last: number; at: number; v: number; on: boolean };
    let drag: Drag | null = null;

    const onDown = (event: PointerEvent) => {
      // A finger lands where it touches, rather than sweeping in from the last one.
      if (event.pointerType !== "mouse") {
        aim(event);
        evening.pointer.snap = true;
      }
      if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(NOT_ORBIT)) return;
      // A tap on the hero sends a ring out through its points.
      if (target.closest("[data-ripple]")) {
        evening.ripple.x = (event.clientX / window.innerWidth) * 2 - 1;
        evening.ripple.y = -((event.clientY / vh) * 2 - 1);
        evening.ripple.at = performance.now();
      }
      const orbit = target.closest("[data-orbit]");
      if (!orbit) return;
      if (event.pointerType === "mouse" && target.closest(TEXT)) return;
      drag = {
        id: event.pointerId,
        el: orbit,
        x: event.clientX,
        y: event.clientY,
        from: evening.turn.yaw,
        last: event.clientX,
        at: event.timeStamp,
        v: 0,
        on: false,
      };
    };

    const onMove = (event: PointerEvent) => {
      aim(event);
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      if (!drag.on) {
        const dy = event.clientY - drag.y;
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          drag = null;
          return;
        }
        if (Math.abs(dx) < 8) return;
        drag.on = true;
        drag.x = event.clientX;
        drag.from = evening.turn.yaw;
        evening.turn.held = true;
        evening.turn.spin = 0;
        // Keep the drag through the edge of the window.
        try {
          drag.el.setPointerCapture(event.pointerId);
        } catch {
          // The pointer has already gone; the window still hears the rest.
        }
        if (root.dataset.turned === undefined) {
          root.dataset.turned = "";
          sessionStorage.setItem("qg-turned", "1");
        }
      }
      // The room follows the finger: a drag across the window turns the head
      // by about as much as the view is wide.
      const aspect = window.innerWidth / Math.max(1, vh);
      const across = 2 * Math.atan(Math.tan((lensFor(aspect) * Math.PI) / 360) * aspect);
      const perPx = (across * TURN_GAIN) / Math.max(320, window.innerWidth);
      evening.turn.yaw = drag.from + (event.clientX - drag.x) * perPx;
      evening.turn.at = performance.now();
      const dt = Math.max(1, event.timeStamp - drag.at);
      drag.v = drag.v * 0.5 + (((event.clientX - drag.last) * perPx) / (dt / 1000)) * 0.5;
      drag.last = event.clientX;
      drag.at = event.timeStamp;
      if (event.pointerType === "mouse") window.getSelection()?.removeAllRanges();
    };

    const onUp = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        // The finger lifts: nothing is left parting the points.
        evening.pointer.seen = false;
        evening.pointer.snap = true;
      }
      if (!drag || event.pointerId !== drag.id) return;
      if (drag.on) {
        evening.turn.held = false;
        // A flick keeps spinning; a drag that came to rest before letting go doesn't.
        const resting = event.timeStamp - drag.at > 90;
        evening.turn.spin = resting ? 0 : Math.max(-9, Math.min(9, drag.v));
        evening.turn.at = performance.now();
      }
      drag = null;
    };

    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });

    // The particles load after everything else.
    let cancelled = false;
    let tick: ((time: number, delta: number) => void) | null = null;
    const el = host.current;
    if (el) {
      const small = window.matchMedia("(max-width: 767px)").matches || (navigator.hardwareConcurrency ?? 8) <= 4;
      import("./scene")
        .then(({ createScene }) => (cancelled ? null : createScene(el, { count: small ? 12000 : 22000, reduced })))
        .then((made) => {
          if (!made) return;
          if (cancelled) {
            made.dispose();
            return;
          }
          scene = made;
          let first = true;
          tick = (_time, delta) => {
            scene?.frame(delta / 1000);
            if (first) {
              first = false;
              el.dataset.ready = "";
            }
          };
          gsap.ticker.add(tick);
        })
        // No WebGL: the page reads the same without the particles (the plan
        // section swaps its dial for a row of start times).
        .catch(() => {
          if (!cancelled) el.dataset.failed = "";
        });
    }

    return () => {
      cancelled = true;
      trigger.kill();
      ScrollTrigger.removeEventListener("scrollEnd", keepSky);
      resized.disconnect();
      window.clearTimeout(markOpened);
      for (const type of SKIP_ON) window.removeEventListener(type, skip);
      stopTilt();
      cancelAnimationFrame(resizeFrame);
      window.removeEventListener("resize", onResize);
      tall.removeEventListener("change", onTall);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      evening.turn.held = false;
      evening.spotsShow = 0;
      evening.anchors.sun = null;
      evening.anchors.sign = null;
      evening.anchors.ring = null;
      evening.anchors.cup = null;
      delete root.dataset.turned;
      if (tick) gsap.ticker.remove(tick);
      scene?.dispose();
      delete root.dataset.tone;
      root.style.removeProperty("background-color");
      for (const users of [...skyUsers, ...skyDots, ...skyRests]) for (const el of users) (el as HTMLElement).style.removeProperty("--sky");
      glow.style.removeProperty("--horizon");
      glow.style.removeProperty("--zenith");
      glow.style.removeProperty("--sun");
      glow.style.removeProperty("--sun-at");
      if (themeMeta && themeBefore) themeMeta.setAttribute("content", themeBefore);
    };
  }, []);

  return (
    <>
      <div ref={horizon} aria-hidden="true" className="sky-horizon" />
      <div ref={host} aria-hidden="true" className="evening-canvas" />
      {/* The evening's clock: where on the page you are, as the hour, with a
          tick for each chapter that takes you there. */}
      <div className="clock-rail follow-tone pointer-events-none fixed top-1/2 right-5 z-30 hidden h-[42vh] -translate-y-1/2 lg:block xl:right-7">
        <span aria-hidden="true" className="absolute inset-y-0 right-0 w-px bg-hairline-strong" />
        <nav aria-label="Chapters" className="absolute inset-0">
          <ol>
            {CHAPTERS.map((chapter, i) => (
              <li
                key={chapter.key}
                ref={(el) => {
                  ticks.current[i] = el;
                }}
                className="absolute right-0 -translate-y-1/2"
              >
                <SmoothLink
                  href={chapter.href}
                  className="group pointer-events-auto relative flex h-7 w-11 items-center justify-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <span
                    aria-hidden="true"
                    className="h-px w-2 bg-fg-muted transition-[width,background-color] duration-300 group-hover:w-3.5 group-hover:bg-fg group-focus-visible:w-3.5"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-full mr-1.5 flex -translate-y-1/2 items-baseline gap-2 whitespace-nowrap opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
                    <span className="text-[0.8125rem] font-medium text-fg">{chapter.name}</span>
                    <span className="text-[0.75rem] text-fg-muted tnum">{formatTime12(`${SKY[chapter.key].hour}:00`)}</span>
                  </span>
                </SmoothLink>
              </li>
            ))}
          </ol>
        </nav>
        <span ref={clockDot} aria-hidden="true" className="absolute inset-x-0 top-0 block h-full">
          <span className="rail-time absolute top-0 right-0 flex -translate-y-1/2 items-center gap-2.5 transition-opacity duration-300">
            <span ref={clockText} className="text-[0.75rem] font-medium tracking-[0.01em] whitespace-nowrap text-fg-muted tnum [font-stretch:112%]">
              4:00 pm
            </span>
            <span className="mr-[-3px] size-[7px] rounded-full bg-fg" />
          </span>
        </span>
      </div>
    </>
  );
}
