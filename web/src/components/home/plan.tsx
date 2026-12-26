"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Gamepad2, Minus, Plus } from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/components/auth-provider";
import { useLineReveal } from "@/components/motion/reveal";
import { ringAngle } from "@/components/evening/shapes";
import { evening, HOUR, writeDial } from "@/components/evening/state";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { CLOSE_HOUR, PS5_RATES, TIERS, VR_MAX_TURNS, VR_PRICE_PER_TURN, VR_TURN_MINUTES } from "@/lib/data";
import { formatEnd12, formatTimeRange12, inr } from "@/lib/format";
import { clockLabel, hourLabel, HOURS, hourStates, tonightIsOver, useMinute, useOpenTonight, type HourState } from "./use-open-tonight";

const TOP_DISCOUNT = Math.max(...TIERS.map((t) => t.discount));
const LENGTHS = [1, 2, 3, 4, 5, 6, 7, 8];
const TURNS = Array.from({ length: VR_MAX_TURNS + 1 }, (_, i) => i);
const PLAYERS = PS5_RATES.map((r) => r.players);

const DIAL: Record<HourState, number> = {
  loading: HOUR.unknown,
  unknown: HOUR.unknown,
  taken: HOUR.taken,
  past: HOUR.past,
  free: HOUR.free,
};

/** How far out from the dial's middle its hours sit, as a share of its box:
 *  just outside the ring of points (the scene draws the ring 0.36 of the
 *  box's width across, see evening/scene.ts). */
const HOUR_AT = 45.4;

function hourSpot(i: number): CSSProperties {
  const a = ringAngle(i);
  return { left: `${50 + Math.cos(a) * HOUR_AT}%`, top: `${50 - Math.sin(a) * HOUR_AT}%` };
}

/** A light tick under the thumb (Android), when motion is welcome. */
function buzz() {
  if (!prefersReducedMotion() && "vibrate" in navigator) navigator.vibrate(8);
}

/** A quarter of an hour of VR, k times over, as a filling dial. */
function Quarters({ k }: { k: number }) {
  if (k >= 4) return <circle cx="12" cy="12" r="7" fill="currentColor" />;
  const a = (k / 4) * 2 * Math.PI;
  const x = 12 + Math.sin(a) * 7;
  const y = 12 - Math.cos(a) * 7;
  return <path d={`M12 12 L12 5 A7 7 0 ${k > 2 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`} fill="currentColor" />;
}

/** Hours as one control you can work with a thumb: fewer, the count, more. */
function HoursStepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const min = LENGTHS[0];
  const max = LENGTHS[LENGTHS.length - 1];
  const step =
    "press grid size-11 place-items-center rounded-full text-fg outline-none ring-1 ring-hairline-strong hover:ring-fg focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-35 disabled:ring-hairline";
  return (
    <div role="group" aria-labelledby="plan-hours-legend">
      <div className="flex items-baseline justify-between gap-4">
        <p id="plan-hours-legend" className="text-[0.9375rem] font-medium text-fg">
          Hours
        </p>
        <span className="text-[0.8125rem] text-fg-subtle">4&nbsp;pm to midnight</span>
      </div>
      <div className="mt-3 flex items-center justify-between rounded-full p-1 ring-1 ring-hairline-strong">
        <button type="button" aria-label="One hour less" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className={step}>
          <Minus aria-hidden="true" className="size-4" />
        </button>
        <output aria-live="polite" className="text-[1.0625rem] font-semibold text-fg tnum">
          {value} {value === 1 ? "hour" : "hours"}
        </output>
        <button type="button" aria-label="One hour more" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className={step}>
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Seven o'clock, night coming down: set your night and see what it costs.
 *
 * Tonight is a dial of points (drawn by the evening's canvas in the box kept
 * here, data-anchor="ring"), its free hours burning amber. The hours round it
 * are buttons: tap a free one to start there, a later one to play until it
 * ends, the start again to clear it; the hours you'd take light up on the
 * ring. Players and VR turns are rows of tokens that light up to your
 * choice. One price for the whole room, which runs to its new figure as you
 * change the plan, with how it adds up underneath.
 *
 * Without the canvas (no WebGL) the dial gives way to a row of start times.
 */
export function Plan() {
  const root = useRef<HTMLElement>(null);
  const { openBooking } = useAuth();
  const { tonight, loaded } = useOpenTonight();
  const minute = useMinute();
  const [players, setPlayers] = useState(2);
  const [hours, setHours] = useState(2);
  const [vrTurns, setVrTurns] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const figure = useRef<HTMLSpanElement>(null);
  const shownTotal = useRef<number | null>(null);
  useLineReveal(root);

  const states = hourStates(tonight, loaded, minute);
  // A start fits when every hour it needs is free and it ends by closing time.
  const fits = HOURS.filter((h, i) => h + hours <= CLOSE_HOUR && states.slice(i, i + hours).every((s) => s === "free"));
  const start = picked !== null && fits.includes(picked) ? picked : null;

  const rate = PS5_RATES.find((r) => r.players === players)?.rate ?? PS5_RATES[0].rate;
  const total = rate * hours + vrTurns * VR_PRICE_PER_TURN;
  const each = Math.round(total / players);

  // The figure counts to the new price (its text node only, so React's copy
  // and the screen reader's stay the final price).
  useLayoutEffect(() => {
    const node = figure.current?.firstChild;
    if (!node) return;
    const from = shownTotal.current ?? total;
    if (from === total || prefersReducedMotion()) {
      shownTotal.current = total;
      node.nodeValue = inr(total);
      return;
    }
    const state = { v: from };
    node.nodeValue = inr(Math.round(from));
    const tween = gsap.to(state, {
      v: total,
      duration: 0.8,
      ease: "expo.out",
      onUpdate: () => {
        shownTotal.current = state.v;
        node.nodeValue = inr(Math.round(state.v));
      },
    });
    return () => {
      tween.kill();
    };
  }, [total]);

  // Tonight on the dial: its hours, and the ones this plan would take.
  const stateKey = states.join(",");
  useEffect(() => {
    writeDial(
      stateKey.split(",").map((s) => DIAL[s as HourState]),
      HOURS.map((h) => (start !== null && h >= start && h < start + hours ? 1 : 0)),
    );
  }, [stateKey, start, hours]);

  useEffect(
    () => () => {
      evening.arc.fill(0);
    },
    [],
  );

  /** How many free hours run on from h, up to closing. */
  const run = (h: number) => {
    let n = 0;
    for (let k = HOURS.indexOf(h); k >= 0 && k < HOURS.length && states[k] === "free"; k++) n++;
    return n;
  };

  // A tap on the dial: the start, a later hour to play until, or the start
  // again to clear it. A new start shortens the night to what fits from it.
  const tapHour = (h: number) => {
    buzz();
    if (start === h) {
      setPicked(null);
      return;
    }
    if (start !== null && h > start && run(start) >= h - start + 1) {
      setHours(h - start + 1);
      return;
    }
    const room = run(h);
    if (room < 1) return;
    if (hours > room) setHours(room);
    setPicked(h);
  };

  const hourName = (h: number) => {
    if (start === h) return `${hourLabel(h)}, your start. Press to clear it`;
    if (start !== null && h > start && run(start) >= h - start + 1) return `Play until ${formatEnd12(clockLabel(h + 1))}`;
    return start !== null ? `Start at ${hourLabel(h)} instead` : `Start at ${hourLabel(h)}`;
  };

  const freeCount = states.filter((s) => s === "free").length;
  const range = start !== null ? formatTimeRange12(clockLabel(start), clockLabel(start + hours)) : null;
  const offline = loaded && !tonight;

  const book = () =>
    openBooking({
      players,
      durationMinutes: hours * 60,
      vrTurns,
      ...(start !== null && tonight ? { date: tonight.date, startTime: clockLabel(start) } : {}),
    });

  return (
    <section
      ref={root}
      id="book"
      data-sky="plan"
      aria-labelledby="plan-title"
      className="relative pt-24 pb-[calc(3rem+env(safe-area-inset-bottom))] md:pt-36 md:pb-40"
    >
      <span id="pricing" aria-hidden="true" className="absolute top-0" />

      <div className="wrap grid gap-y-6 lg:grid-cols-12 lg:items-start lg:gap-x-12">
        <div className="lg:col-span-5">
          <h2 id="plan-title" data-reveal className="text-title">
            Set your night.
          </h2>
          <p className="text-lead mt-5 max-w-[40ch] tall:mt-4 tall:text-[0.9375rem]">
            One price for the whole room, by the hour, not per head. You settle at the desk when you arrive.
          </p>
        </div>

        {/* Tonight's dial. The ring of points is drawn in this box. */}
        <div className="lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1 lg:self-center [:root:has(.evening-canvas[data-failed])_&]:hidden">
          <div className="relative mx-auto w-[min(74vw,20rem)] sm:w-[23rem] lg:w-[min(29rem,38vw)]">
            <div data-anchor="ring" role="group" aria-label="Tonight's hours" className="relative aspect-square w-full">
              {HOURS.map((h, i) => {
                const state = states[i];
                const lit = start !== null && h >= start && h < start + hours;
                const label = h % 12 || 12;
                if (state === "free" && tonight) {
                  return (
                    <button
                      key={h}
                      type="button"
                      aria-pressed={lit}
                      aria-label={hourName(h)}
                      onClick={() => tapHour(h)}
                      data-lit={lit ? "" : undefined}
                      data-start={start === h ? "" : undefined}
                      className="dial-hour"
                      style={hourSpot(i)}
                    >
                      {label}
                    </button>
                  );
                }
                return (
                  <span key={h} data-state={state} className="dial-hour dial-hour-off" style={hourSpot(i)}>
                    <span aria-hidden="true">{label}</span>
                    <span className="sr-only">
                      {hourLabel(h)}, {state === "taken" ? "taken" : state === "past" ? "gone" : state === "unknown" ? "ask the desk" : "checking"}
                    </span>
                  </span>
                );
              })}
              <div aria-live="polite" className="pointer-events-none absolute inset-[24%] grid place-content-center text-center">
                {range ? (
                  <>
                    <span className="text-figure text-[clamp(1.5rem,6.4vw,2.25rem)] leading-none text-fg">{range}</span>
                    <span className="mt-2 text-[0.8125rem] text-fg-muted">
                      {hours} {hours === 1 ? "hour" : "hours"} tonight
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-heading text-[clamp(1.25rem,5.2vw,1.625rem)] leading-tight font-light tracking-[-0.03em] text-fg [font-stretch:118%]">
                      {!loaded ? "Tonight" : offline ? "Any day" : freeCount === 0 ? (tonightIsOver(states) ? "Done for tonight" : "Full tonight") : "Pick a start"}
                    </span>
                    <span className="mt-2 text-[0.8125rem] text-fg-muted">
                      {!loaded
                        ? "Checking the hours"
                        : offline
                          ? "Pick a time when you book"
                          : freeCount === 0
                            ? "Tomorrow is open"
                            : picked !== null
                              ? `${hours} ${hours === 1 ? "hour" : "hours"} from ${hourLabel(picked)} won't fit`
                              : `${freeCount} ${freeCount === 1 ? "hour" : "hours"} free`}
                    </span>
                  </>
                )}
              </div>
            </div>
            <p className="mt-1 text-center text-[0.8125rem] text-fg-subtle">
              {tonight && freeCount > 0 ? "Tap a free hour to start, then a later one to end." : "Free hours light up amber."}
            </p>
          </div>
        </div>

        <div className="plate min-w-0 rounded-[2rem] p-5 md:p-8 lg:col-span-5">
          <div className="flex flex-col gap-7 tall:gap-6">
            {/* Players: four controllers, lit up to how many are playing. */}
            <fieldset>
              <div className="flex items-baseline justify-between gap-4">
                <legend className="text-[0.9375rem] font-medium text-fg">
                  Players <span className="text-fg-muted tnum">{players}</span>
                </legend>
                <span className="text-[0.8125rem] text-fg-subtle">{inr(rate)} an hour</span>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {PLAYERS.map((n, i) => (
                  <label
                    key={n}
                    data-lit={n <= players ? "" : undefined}
                    data-on={n === players ? "" : undefined}
                    className="token"
                    style={{ transitionDelay: `${i * 45}ms` }}
                  >
                    <input
                      type="radio"
                      name="plan-players"
                      value={n}
                      checked={players === n}
                      onChange={() => {
                        buzz();
                        setPlayers(n);
                      }}
                      className="sr-only"
                    />
                    <Gamepad2 aria-hidden="true" className="size-5" />
                    <span className="sr-only">
                      {n} {n === 1 ? "player" : "players"}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <HoursStepper
              value={hours}
              onChange={(n) => {
                buzz();
                setHours(n);
              }}
            />

            {/* VR: none, or up to four quarter hours, filling a dial. */}
            <fieldset>
              <div className="flex items-baseline justify-between gap-4">
                <legend className="text-[0.9375rem] font-medium text-fg">VR turns</legend>
                <span className="text-[0.8125rem] text-fg-subtle">
                  {VR_TURN_MINUTES} min, {inr(VR_PRICE_PER_TURN)} each
                </span>
              </div>
              <div className="mt-3 grid grid-cols-[1.3fr_repeat(4,minmax(0,1fr))] gap-2">
                {TURNS.map((n, i) => (
                  <label
                    key={n}
                    data-lit={n > 0 && n <= vrTurns ? "" : undefined}
                    data-on={n === vrTurns ? "" : undefined}
                    className="token"
                    style={{ transitionDelay: `${i * 45}ms` }}
                  >
                    <input
                      type="radio"
                      name="plan-vr"
                      value={n}
                      checked={vrTurns === n}
                      onChange={() => {
                        buzz();
                        setVrTurns(n);
                      }}
                      className="sr-only"
                    />
                    {n === 0 ? (
                      <span className="text-[0.875rem] font-medium">None</span>
                    ) : (
                      <>
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6">
                          <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.25" />
                          <Quarters k={n} />
                        </svg>
                        <span className="sr-only">
                          {n} {n === 1 ? "turn" : "turns"}, {n * VR_TURN_MINUTES} minutes
                        </span>
                      </>
                    )}
                  </label>
                ))}
              </div>
            </fieldset>

            {/* Without the dial: tonight's starts in a row. */}
            <fieldset className="hidden min-w-0 [:root:has(.evening-canvas[data-failed])_&]:block">
              <legend className="text-[0.9375rem] font-medium text-fg">Start tonight</legend>
              <div
                className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 [mask-image:linear-gradient(to_right,transparent,#000_1.25rem,#000_calc(100%-1.25rem),transparent)] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]"
                aria-live="polite"
              >
                {!loaded ? (
                  <span className="min-w-0 flex-1 text-[0.875rem] text-fg-subtle">Checking tonight&apos;s times.</span>
                ) : offline ? (
                  <span className="min-w-0 flex-1 text-[0.875rem] text-fg-subtle">Live times are offline. Pick a day and time when you book.</span>
                ) : fits.length === 0 ? (
                  <span className="min-w-0 flex-1 text-[0.875rem] text-fg-subtle">
                    Nothing free tonight fits {hours} {hours === 1 ? "hour" : "hours"}. Try fewer, or pick another day when you book.
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-pressed={start === null}
                      onClick={() => setPicked(null)}
                      className={cn(
                        "press h-11 shrink-0 rounded-full px-4 text-[0.875rem] whitespace-nowrap outline-none ring-1 ring-inset focus-visible:ring-2 focus-visible:ring-focus",
                        start === null ? "bg-fg font-semibold text-canvas ring-fg" : "text-fg-muted ring-hairline-strong hover:text-fg",
                      )}
                    >
                      Choose later
                    </button>
                    {fits.map((h) => (
                      <button
                        key={h}
                        type="button"
                        aria-pressed={start === h}
                        onClick={() => setPicked(h)}
                        className={cn(
                          "press h-11 shrink-0 rounded-full px-4 text-[0.875rem] whitespace-nowrap tnum outline-none ring-1 ring-inset focus-visible:ring-2 focus-visible:ring-focus",
                          start === h ? "bg-lamp font-semibold text-on-lamp ring-lamp" : "text-fg ring-hairline-strong hover:ring-lamp",
                        )}
                      >
                        {hourLabel(h)}
                      </button>
                    ))}
                  </>
                )}
              </div>
            </fieldset>
          </div>

          <div className="mt-8 border-t border-hairline pt-6 tall:mt-7">
            <p aria-live="polite">
              <span ref={figure} aria-hidden="true" className="text-figure block text-[3.25rem] leading-none text-fg md:text-[4rem]">
                {inr(total)}
              </span>
              <span className="sr-only">{inr(total)}. </span>
              <span className="mt-3 block text-[0.875rem] text-fg tnum">
                {inr(rate)} × {hours} h
                {vrTurns > 0 && (
                  <>
                    {" "}
                    + {vrTurns} VR {vrTurns === 1 ? "turn" : "turns"} × {inr(VR_PRICE_PER_TURN)}
                  </>
                )}
              </span>
              <span className="mt-1 block text-[0.875rem] text-fg-muted">
                {players === 1 ? "The room to yourself" : `${inr(each)} each, split ${players} ways`}. Members save up to {TOP_DISCOUNT}%.
              </span>
            </p>
            <button
              type="button"
              data-dock-hide
              onClick={book}
              className="btn-lamp mt-6 inline-flex h-14 w-full items-center justify-center rounded-full px-8 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas sm:w-auto"
            >
              {range ? `Book ${range}` : "Choose a time"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
