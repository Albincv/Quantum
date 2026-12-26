"use client";

import { useRef, type CSSProperties } from "react";
import { ArrowDown } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { SmoothLink } from "@/components/smooth-scroll";
import { gsap, MOTION_OK, useGSAP } from "@/lib/gsap";
import { clockLabel, hourLabel, HOURS, hourStates, tonightIsOver, useMinute, useOpenTonight } from "./use-open-tonight";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/**
 * Dusk: the sun low over the water, three words, and the way in.
 *
 * The sun is drawn by the evening's canvas behind the page, in the box marked
 * data-anchor="sun": a disc of dots, and its light on the water under it. A
 * tap sends a ring through it (data-ripple) and a mouse parts its dots. As the
 * page scrolls the words rise and the sun sets, and its points come together
 * as the room, whose screen lights up (evening.tsx). The hero is half a screen
 * taller than the window to leave the sunset room to happen.
 *
 * One button books any time tonight, and on a wide screen the sun's light
 * leads down to it; the line beside it takes the next free hour.
 */
export function Hero() {
  const root = useRef<HTMLElement>(null);
  const { openBooking } = useAuth();
  const { tonight, loaded } = useOpenTonight();
  const minute = useMinute();
  const states = hourStates(tonight, loaded, minute);
  const nextFree = HOURS.find((_, i) => states[i] === "free");

  // Leaving: the headline goes up a little faster than the page, and all of
  // it has faded by the time the sun's points start to move. Only wrappers
  // move: the opening animation holds the rows' own transforms.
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
        tl.to("[data-rise]", { y: () => -window.innerHeight * 0.1, duration: 0.5 }, 0);
        tl.to("[data-rise]", { opacity: 0, duration: 0.2 }, 0.16);
        tl.to("[data-fade]", { opacity: 0, duration: 0.14 }, 0.06);
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} data-sky="hero" data-ripple aria-labelledby="hero-title" className="hero tone-dusk relative">
      <div aria-hidden="true" data-anchor="sun" className="hero-sun" />

      <div className="hero-words wrap">
        <div data-rise>
          <h1 id="hero-title" className="text-hero">
            <span className="stretch-in" style={step(0)}>
              Tonight
            </span>{" "}
            <span className="stretch-in" style={step(1)}>
              is yours.
            </span>
          </h1>
        </div>

        <div data-fade className="hero-way-in">
          <p className="rise-in max-w-[34ch] text-[1.0625rem] leading-relaxed text-fg-muted wide:text-[1.125rem]" style={step(1)}>
            A private PS5 and VR room in Changanassery for you and up to three friends.
          </p>
          <div className="rise-in relative flex flex-wrap items-center gap-x-6 gap-y-2" style={step(2)}>
            <button
              type="button"
              data-hero-book
              onClick={() => openBooking()}
              className="btn-lamp inline-flex h-14 items-center rounded-full px-8 text-[1rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
            >
              Book tonight
            </button>
            {/* Tonight's next free hour, one tap from booked. */}
            {nextFree !== undefined && tonight ? (
              <button
                type="button"
                onClick={() => openBooking({ date: tonight.date, startTime: clockLabel(nextFree), durationMinutes: 60 })}
                className="hero-aside group inline-flex h-11 items-center gap-2.5 rounded-full text-[1rem] text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
              >
                <span aria-hidden="true" className="live-dot size-2 rounded-full bg-lamp text-lamp" />
                <span className="border-b border-hairline-strong pb-0.5 transition-colors duration-300 group-hover:border-lamp">
                  Free at {hourLabel(nextFree)}
                </span>
                <span className="sr-only">, book that hour</span>
              </button>
            ) : loaded && tonight ? (
              <p className="hero-aside text-[1rem] leading-[2.75rem] text-fg-muted">
                {tonightIsOver(states) ? "Done for tonight." : "Full tonight."} Tomorrow is open.
              </p>
            ) : null}
          </div>
          <SmoothLink
            href="/#room"
            aria-label="See the room"
            className="rise-in group hidden size-14 place-items-center justify-self-end rounded-full border border-hairline-strong text-fg transition-colors duration-300 outline-none hover:border-fg/60 focus-visible:ring-2 focus-visible:ring-focus lg:wide:grid"
            style={step(3)}
          >
            <ArrowDown aria-hidden="true" className="size-5 transition-transform duration-500 ease-out-expo group-hover:translate-y-1" />
          </SmoothLink>
        </div>
      </div>
    </section>
  );
}
