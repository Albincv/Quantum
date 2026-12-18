"use client";

import Image, { type StaticImageData } from "next/image";
import { useRef } from "react";
import { ChevronLeft, Smartphone } from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/components/auth-provider";
import { evening } from "@/components/evening/state";
import { useLineReveal } from "@/components/motion/reveal";
import { GAMES, LOUNGE, VR_MAX_TURNS, VR_PRICE_PER_TURN, VR_TURN_MINUTES } from "@/lib/data";
import screenPhoto from "@/assets/room/screen.jpg";
import seatsPhoto from "@/assets/room/seats.jpg";
import fourPhoto from "@/assets/room/four.jpg";
import vrPhoto from "@/assets/room/vr.jpg";
import drinksPhoto from "@/assets/room/drinks.jpg";
import { useSteps } from "./use-steps";
import { requestTilt, useTilt } from "./use-tilt";

/** "A, B and C". */
function joined(items: string[]) {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const FOUR_PLAYER = GAMES.filter((game) => game.players.endsWith("4")).map((game) => game.title);

type Stop = {
  name: string;
  /** The hotspot's label on the scan. */
  spot: string;
  note: string;
  alt: string;
  photo: StaticImageData;
  /** A soft photo, kept small on a wide screen. */
  small?: boolean;
};

/** In the order the walk visits them: sitting on the sofa facing the screen,
 *  then one turn to the right round the room (the walk's views in
 *  evening/state.ts, its lights in evening/scene.ts). */
const STOPS: Stop[] = [
  {
    name: "The screen wall",
    spot: "Screen",
    note: "The screen hangs over a low unit with the PS5, the controllers and the games. Every game is installed and updated before you arrive.",
    alt: "The screen wall at night, a red car on the screen.",
    photo: screenPhoto,
  },
  {
    name: "The VR corner",
    spot: "VR",
    note: `A play space marked out on the floor beside the screen, with a light on each corner stand. Each turn is ${VR_TURN_MINUTES} minutes for ₹${VR_PRICE_PER_TURN}, up to ${VR_MAX_TURNS} turns a booking.`,
    alt: "A guest in a VR headset, reaching out.",
    photo: vrPhoto,
  },
  {
    name: "Four seats",
    spot: "Seats",
    note: "A U-shaped sofa faces the screen straight on, four seats across its back, with five bean bags round it for whoever is watching.",
    alt: "Friends on the sofa watching a wrestling match.",
    photo: seatsPhoto,
  },
  {
    name: "Drinks",
    spot: "Drinks",
    note: "A snack shelf and a drinks fridge stand along the side wall, so nobody has to leave mid-match.",
    alt: "The drinks fridge, lit in the dark room.",
    photo: drinksPhoto,
    small: true,
  },
  {
    name: "Four controllers",
    spot: "Controllers",
    note: `Four controllers wait on two charging docks beside the PS5. ${joined(FOUR_PLAYER)} take all four at once.`,
    alt: "A race on the screen, split four ways.",
    photo: fourPhoto,
  },
];

/** The whole room, then each stop. */
const STEPS = STOPS.length + 1;

/**
 * Five in the afternoon: a walk round the room, from inside it.
 *
 * A tall section whose stage, one screen high, sticks while you scroll. The
 * camera has just pulled back out of the hero's screen to stand at the
 * room's open side; the scroll walks it round the room at eye level
 * (evening.tsx), resting at each stop, and a scroll that stops between two
 * glides on to the nearer one. The part of the room you are at lights up;
 * the dock below it (beside it, on a wide screen) says what it is and shows
 * the real thing, its photo scanning in. Before the first stop, lights on the
 * scan mark the five stops, and those out of a phone's narrow view become
 * arrows at its edge; a tap goes straight to one. A drag, or tilting a phone,
 * looks round (an iPhone asks first, from the button in the first card).
 */
export function Room() {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { openBooking } = useAuth();
  const { step, go } = useSteps(track, stage, STEPS, { settle: true });
  const tilt = useTilt();
  useLineReveal(root);

  const state = (i: number) => (i === step ? "on" : i < step ? "before" : "after");

  return (
    <section
      ref={root}
      id="room"
      data-sky="room"
      data-orbit
      aria-labelledby="room-title"
      className="tone-dusk chapter-anchor relative"
    >
      <div ref={track} data-walk data-steps={STEPS} className="relative h-[calc(100svh+5*75svh)]">
        <div ref={stage} data-walk-stage className="sticky top-0 flex h-svh flex-col justify-end wide:justify-center">
          {/* The stops' lights on the scan: the scene puts each over its part. */}
          {STOPS.map((stop, i) => (
            <button
              key={stop.name}
              ref={(el) => {
                evening.spots[i] = el;
                return () => {
                  if (evening.spots[i] === el) evening.spots[i] = null;
                };
              }}
              type="button"
              onClick={() => go(i + 1)}
              aria-label={`Walk to ${lower(stop.name)}`}
              className="scene-spot"
            >
              <span aria-hidden="true" className="scene-spot-dot" />
              <ChevronLeft aria-hidden="true" className="scene-spot-arrow" />
              <span aria-hidden="true" className="scene-spot-label">
                {stop.spot}
              </span>
            </button>
          ))}

          {/* The dock: at the thumb's end on a phone, beside the scan on a
              wide screen. It has its own Book button, so the phone's booking
              bar steps aside while it is up (data-dock-hide). */}
          <div
            data-walk-dock
            data-dock-hide
            className="wrap pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-8 wide:pb-0"
          >
            <div className="sky-pane mx-auto max-w-[40rem] rounded-[1.75rem] p-4 ring-1 ring-hairline sm:p-5 wide:mx-0 wide:max-w-[27rem] wide:p-6 xl:max-w-[29rem]">
              {/* Every caption shares one cell, so the dock keeps its height. */}
              <div className="grid">
                <div data-state={state(0)} className="walk-caption col-start-1 row-start-1 flex flex-col">
                  <h2 id="room-title" data-reveal className="text-title">
                    Built for four.
                  </h2>
                  <p className="mt-3 max-w-[40ch] text-[0.9375rem] leading-relaxed text-fg-muted md:text-base wide:mt-5">
                    {LOUNGE.room.size}, four seats facing one screen, a VR corner and a drinks fridge. One group at a time:
                    while you&apos;re booked, the room is yours.
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 pt-3">
                    <p className="text-[0.8125rem] text-fg-subtle">
                      <span className="hidden [:root:has(.evening-canvas[data-ready])_&]:inline">
                        {tilt === "on"
                          ? "Drag or tilt to look round, tap a light, or keep scrolling."
                          : "Drag to look round, tap a light, or keep scrolling."}
                      </span>
                      <span className="[:root:has(.evening-canvas[data-ready])_&]:hidden">Keep scrolling to walk round it.</span>
                    </p>
                    {/* An iPhone lets the page read its tilt only after a tap. */}
                    {tilt === "ask" && step === 0 && (
                      <button
                        type="button"
                        onClick={requestTilt}
                        className="btn-outline relative hidden h-9 items-center gap-2 rounded-full px-3.5 text-[0.8125rem] outline-none after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [:root:has(.evening-canvas[data-ready])_&]:inline-flex"
                      >
                        <Smartphone aria-hidden="true" className="size-3.5 text-lamp-soft" />
                        Tilt to look round
                      </button>
                    )}
                  </div>
                </div>

                <ol aria-label="A walk round the room" className="pointer-events-none col-start-1 row-start-1 grid">
                  {STOPS.map((stop, i) => (
                    <li
                      key={stop.name}
                      data-state={state(i + 1)}
                      className="walk-caption col-start-1 row-start-1 grid grid-cols-[7.25rem_minmax(0,1fr)] gap-4 sm:grid-cols-[10rem_minmax(0,1fr)] wide:grid-cols-1 wide:gap-5"
                    >
                      <figure
                        className={cn(
                          "walk-photo relative min-h-[8.5rem] overflow-hidden rounded-[1rem] bg-ink",
                          "wide:aspect-[3/2] wide:max-h-[32svh] wide:min-h-0 wide:rounded-[1.25rem]",
                          stop.small && "wide:aspect-[4/5] wide:w-44",
                        )}
                      >
                        <Image
                          src={stop.photo}
                          alt={stop.alt}
                          fill
                          placeholder="blur"
                          sizes="(max-aspect-ratio: 85/100) 10rem, 29rem"
                          className={cn("object-cover", stop.small && "object-[36%_50%]")}
                        />
                        <span aria-hidden="true" className="walk-scan" />
                      </figure>
                      <div className="min-w-0">
                        <p className="text-label tnum">
                          {i + 1} of {STOPS.length}
                        </p>
                        <h3 className="mt-1 font-heading text-[1.1875rem] leading-tight font-[420] tracking-[-0.02em] [font-stretch:112%] sm:text-subhead">
                          {stop.name}
                        </h3>
                        <p className="mt-2 text-[0.875rem] leading-[1.55] text-fg-muted md:text-[0.9375rem]">{stop.note}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* How far round the room you are, and the way to book it. */}
              <div className="mt-4 flex items-center gap-4 wide:mt-6">
                <ol aria-hidden="true" className="flex flex-1 gap-1.5">
                  {STOPS.map((stop, i) => (
                    <li key={stop.name} data-on={step > i ? "" : undefined} data-here={step === i + 1 ? "" : undefined} className="walk-seg" />
                  ))}
                </ol>
                <button
                  type="button"
                  onClick={() => openBooking()}
                  className="btn-lamp inline-flex h-11 shrink-0 items-center rounded-full px-6 text-[0.875rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                >
                  Book
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
