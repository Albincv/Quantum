"use client";

import { useRef, type CSSProperties } from "react";
import { ArrowDown } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { SmoothLink } from "@/components/smooth-scroll";
import { gsap, MOTION_OK, useGSAP } from "@/lib/gsap";
import { clockLabel, hourLabel, HOURS, hourStates, useMinute, useOpenTonight } from "./use-open-tonight";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * Four in the afternoon, at dusk: the room's screen, up close.
 *
 * The screen is drawn by the evening's canvas behind the page, as a field of
 * blue dots, with the low unit under it: its games, the console and the
 * controllers. The box marked data-anchor="screen" is where the camera frames
 * it: from the top of a tall screen, leaving room below for the unit and the
 * way in; the whole of it on a wide one. On the first visit of a session it
 * switches on like a television. A tap sends a ring through its dots
 * (data-ripple), a mouse parts them, and tilting a phone moves the eye a
 * little round it.
 *
 * The words are the screen's picture. Their layer is pinned while the hero
 * scrolls away, and the camera pulls back out of the screen into the room
 * for the walk (evening.tsx): the words shrink with the screen and fade
 * (scene.ts moves data-words). Book and tonight's start hours, a row of
 * windows lit where the hour is free, scroll away as usual; the chip by the
 * Book button books the next free hour.
 */
export function Hero() {
  const root = useRef<HTMLElement>(null);
  const { openBooking } = useAuth();
  const { tonight, loaded } = useOpenTonight();
  const minute = useMinute();
  const states = hourStates(tonight, loaded, minute);
  const freeCount = states.filter((s) => s === "free").length;
  const nextFree = HOURS.find((_, i) => states[i] === "free");

  const book = (h: number) => {
    if (tonight) openBooking({ date: tonight.date, startTime: clockLabel(h), durationMinutes: 60 });
  };

  const summary = !loaded
    ? "Checking tonight's times."
    : !tonight
      ? "Live times are offline. You can still book any day."
      : freeCount === 0
        ? "Fully booked tonight. Tomorrow is open."
        : `${freeCount} ${freeCount === 1 ? "hour" : "hours"} free, the next from ${hourLabel(nextFree ?? HOURS[0])}.`;

  // Leaving: the way in drifts up a little faster than the page and fades;
  // the note beside the screen fades where it stands. Only wrappers move: the
  // rows' own opening animation holds their transform.
  useGSAP(
    () => {
      const el = root.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: { trigger: el, start: "top top", end: "bottom top", scrub: true, invalidateOnRefresh: true },
        });
        gsap.utils.toArray<HTMLElement>("[data-drift]", el).forEach((item) => {
          tl.to(item, { y: () => -window.innerHeight * 0.12, duration: 1 }, 0);
          tl.to(item, { opacity: 0, duration: 0.3 }, 0.06);
        });
        gsap.utils.toArray<HTMLElement>("[data-fade]", el).forEach((item) => {
          tl.to(item, { opacity: 0, duration: 0.12 }, 0.02);
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} data-sky="hero" data-ripple aria-labelledby="hero-title" className="hero tone-dusk relative">
      {/* Pinned while the camera pulls back out of the screen. */}
      <div data-hero-pin className="sticky top-0 h-svh">
        <div data-anchor="screen" className="hero-screen">
          {/* Without WebGL the screen's dots are drawn here instead. */}
          <div aria-hidden="true" className="hero-screen-dots" />
          <div data-words className="hero-words">
            <h1 id="hero-title" className="text-screen-hero">
              <span className="block">
                <span className="stretch-in" style={step(0)}>
                  The room
                </span>
              </span>
              <span className="block pl-[0.6em]">
                <span className="stretch-in" style={step(1)}>
                  is yours
                </span>
              </span>
              <span className="block">
                <span className="stretch-in" style={step(2)}>
                  tonight.
                </span>
              </span>
            </h1>
            <p className="rise-in text-screen-lead mt-[clamp(0.75rem,5cqh,1.75rem)] max-w-[36ch]" style={step(0)}>
              A private PS5 and VR room in Changanassery. Up to four players, booked by the hour from 4&nbsp;pm to midnight.
            </p>
          </div>
        </div>

        {/* What the dots are, for anyone wondering. */}
        <p
          data-fade
          aria-hidden="true"
          className="rise-in pointer-events-none absolute top-[calc(var(--header-h)+0.75rem)] right-10 hidden max-w-[15rem] text-right text-[0.8125rem] leading-snug text-fg-subtle lg:wide:block"
          style={step(3)}
        >
          The room&rsquo;s screen, up close. Scroll to step back into the room.
        </p>
      </div>

      {/* The way in, at the foot of the first screen. On a short phone only
          the Book row fits above the fold; tonight's hours start at it. */}
      <div className="hero-foot">
        <div data-drift className="wrap pb-5 wide:flex wide:items-end wide:justify-between wide:gap-10 wide:pb-7">
          <div className="rise-in flex flex-wrap items-center gap-3 wide:gap-4" style={step(1)}>
            <button
              type="button"
              data-hero-book
              onClick={() => openBooking()}
              className="btn-lamp inline-flex h-14 items-center rounded-full px-8 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
            >
              Book tonight
            </button>
            {/* Tonight's next free hour, one tap from booked. */}
            {nextFree !== undefined && tonight && (
              <button
                type="button"
                onClick={() => book(nextFree)}
                className="btn-outline inline-flex h-11 items-center gap-2.5 rounded-full pr-4.5 pl-4 text-[0.9375rem] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span aria-hidden="true" className="live-dot size-2 rounded-full bg-lamp text-lamp" />
                Free at {hourLabel(nextFree)}
                <span className="sr-only">, book that hour</span>
              </button>
            )}
            <SmoothLink
              href="/#room"
              className="group ml-2 hidden h-11 items-center gap-2 rounded-full text-[0.9375rem] font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus lg:wide:inline-flex"
            >
              See the room
              <ArrowDown aria-hidden="true" className="size-4 transition-transform duration-500 ease-out-expo group-hover:translate-y-1" />
            </SmoothLink>
          </div>

          {/* Tonight, four in the afternoon to midnight: a row of windows, lit
              where the hour is free. On a phone the hours read as numbers, the
              evening round them says pm. */}
          <div
            className="rise-in mt-5 border-t border-hairline-strong pt-4 wide:mt-0 wide:w-[32rem] wide:shrink-0 wide:border-t-0 wide:pt-0"
            style={step(2)}
          >
            <p aria-live="polite" className="text-[0.9375rem] leading-snug">
              <span className="font-semibold">Tonight. </span>
              <span className="text-fg-muted">{summary}</span>
            </p>
            <ol aria-label="Start times tonight" className="mt-3 grid grid-cols-8 gap-1 sm:gap-1.5">
              {HOURS.map((h, i) => {
                const state = states[i];
                const shown = hourLabel(h);
                const pane = (
                  <span aria-hidden="true" data-state={state} className="hour-window">
                    <span className="sm:hidden">{h % 12 || 12}</span>
                    <span className="hidden sm:inline">{shown}</span>
                  </span>
                );
                return (
                  <li key={h}>
                    {state === "free" && tonight ? (
                      <button
                        type="button"
                        onClick={() => book(h)}
                        aria-label={`Book tonight from ${shown}`}
                        className="group press grid h-11 w-full place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        {pane}
                      </button>
                    ) : (
                      <div className="grid h-11 place-items-center">
                        {pane}
                        <span className="sr-only">
                          {shown},{" "}
                          {state === "taken" ? "taken" : state === "past" ? "gone" : state === "unknown" ? "ask the desk" : "checking"}
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
