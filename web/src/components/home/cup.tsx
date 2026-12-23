"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "cn";
import { useLineReveal } from "@/components/motion/reveal";
import { apiFetch, type TournamentSummary, type TournamentsResponse } from "@/lib/api";
import { cupWhen, inr } from "@/lib/format";
import { Countdown, stampTime } from "./countdown";

/** The most seats a bracket is drawn for; past it the seats stand in rows. */
const MAX_BRACKET = 16;
/** The most seats drawn at all; a bigger cup still reads from the count below them. */
const MAX_SEATS = 32;
/** The bracket's height in its own units; it is 100 wide. */
const BRACKET_H = 34;

type Line = { d: string; level: number };

const n3 = (v: number) => +v.toFixed(3);

/**
 * A single-elimination bracket for `seats` (a power of two): a line up from
 * each seat to its match, and on, round by round, to the trophy above. Every
 * line starts where its player comes in, so drawn in order they climb.
 */
function bracketLines(seats: number): Line[] {
  const rounds = Math.log2(seats);
  const rise = BRACKET_H / (rounds + 0.5);
  const lines: Line[] = [];
  let xs = Array.from({ length: seats }, (_, i) => ((i + 0.5) * 100) / seats);
  for (let level = 0; level < rounds; level++) {
    const y = n3(BRACKET_H - level * rise);
    const up = n3(BRACKET_H - (level + 1) * rise);
    const next: number[] = [];
    for (let i = 0; i < xs.length; i += 2) {
      const mid = (xs[i] + xs[i + 1]) / 2;
      lines.push({ d: `M${n3(xs[i])} ${y}V${up}H${n3(mid)}`, level });
      lines.push({ d: `M${n3(xs[i + 1])} ${y}V${up}H${n3(mid)}`, level });
      next.push(mid);
    }
    xs = next;
  }
  // The winner's line runs on under the trophy's foot.
  lines.push({ d: `M${n3(xs[0])} ${n3(BRACKET_H - rounds * rise)}V-4`, level: rounds });
  return lines;
}

const isBracket = (seats: number) => seats >= 2 && seats <= MAX_BRACKET && (seats & (seats - 1)) === 0;

/**
 * Ten o'clock: the cup that is on. The particles become the trophy in the
 * space kept for it (data-anchor="cup"), and the bracket climbs to it from the
 * seats, lit where a player or a team has taken one. Beside it: the time left
 * to the start, if the desk has set one to count down to, the facts, and the
 * way in. With no cup on, the trophy waits for the next one.
 */
export function Cup() {
  const root = useRef<HTMLElement>(null);
  const art = useRef<HTMLDivElement>(null);
  /** null while no cup is on, or none could be loaded. */
  const [cup, setCup] = useState<TournamentSummary | null>(null);
  const [drawn, setDrawn] = useState(false);
  useLineReveal(root, cup?.id);

  useEffect(() => {
    let active = true;
    apiFetch<TournamentsResponse>("/api/tournaments")
      .then((res) => {
        // The server puts the cup that matters most first: live, then the soonest.
        if (active) setCup(res.tournaments?.[0] ?? null);
      })
      .catch(() => {
        if (active) setCup(null);
      });
    return () => {
      active = false;
    };
  }, []);

  // The bracket draws itself up toward the trophy the first time it is seen.
  useEffect(() => {
    const el = art.current;
    if (!el) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setDrawn(true);
        watch.disconnect();
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const teams = cup?.team_size === 2;
  const capacity = cup?.capacity ?? 0;
  const seated = cup?.entries ?? 0;
  const seatsLeft = Math.max(0, capacity - seated);
  const seatWord = teams ? "teams" : "seats";
  const lit = cup?.status === "Live" || Boolean(cup?.registration_open);

  const facts = cup
    ? [
        cupWhen(cup),
        { label: "Format", value: teams ? `2v2, ${capacity} teams` : `1v1, ${capacity} players` },
        { label: "Entry", value: cup.entry_fee > 0 ? `${inr(cup.entry_fee)}${teams ? " a player" : ""}` : "Free" },
        { label: "Prize", value: cup.prize },
      ]
    : [];

  const start = cup?.countdown ? stampTime(cup.starts_at) : null;
  const waiting = start !== null && (cup?.status === "Open" || cup?.status === "Closed");
  const shown = Math.min(capacity, MAX_SEATS);
  const bracketed = isBracket(capacity);
  const lines = bracketed ? bracketLines(capacity) : [];
  const top = bracketed ? Math.log2(capacity) : -1;
  const entering = Boolean(cup?.registration_open) && !cup?.joined;

  return (
    <section
      ref={root}
      id="arena"
      data-sky="cup"
      aria-labelledby="cup-title"
      className="chapter-anchor relative pt-24 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pt-36 md:pb-40"
    >
      <div className="wrap grid grid-cols-1 wide:grid-cols-12 wide:gap-x-10">
        <p className="inline-flex items-center gap-2.5 text-[0.875rem] text-fg-muted wide:col-span-6 wide:row-start-1 wide:self-end">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", lit ? "live-dot bg-lamp text-lamp" : "bg-fg-subtle")} />
          {cup ? `${cup.game}, ${cup.status_label.toLowerCase()}` : "The cup"}
        </p>

        {/* The trophy's space, the bracket and the seats. */}
        <div ref={art} className="mt-4 wide:col-span-6 wide:col-start-7 wide:row-span-2 wide:row-start-1 wide:mt-0 wide:self-center">
          <div
            data-anchor="cup"
            aria-hidden="true"
            className="h-[30svh] min-h-44 w-full wide:h-[min(46svh,28rem)] [:root:has(.evening-canvas[data-failed])_&]:hidden"
          />
          {cup ? (
            <div
              role="progressbar"
              aria-label={teams ? "Teams entered" : "Seats taken"}
              aria-valuemin={0}
              aria-valuemax={capacity}
              aria-valuenow={Math.min(seated, capacity)}
              aria-valuetext={`${seated} of ${capacity} ${seatWord} taken`}
              className="mx-auto w-full max-w-[26rem]"
            >
              {bracketed ? (
                <svg
                  aria-hidden="true"
                  viewBox={`0 0 100 ${BRACKET_H}`}
                  data-drawn={drawn ? "" : undefined}
                  className="cup-bracket block w-full overflow-visible"
                >
                  {lines.map((line) => (
                    <path
                      key={line.d}
                      d={line.d}
                      pathLength={1}
                      data-top={line.level === top ? "" : undefined}
                      style={{ "--lvl": line.level } as CSSProperties}
                    />
                  ))}
                </svg>
              ) : null}
              <ol
                aria-hidden="true"
                className={cn("grid", bracketed ? "mt-1.5" : "gap-y-3")}
                style={{ gridTemplateColumns: `repeat(${bracketed ? capacity : Math.min(shown, 8)}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: shown }, (_, i) => (
                  <li key={i} className="flex justify-center gap-1.5">
                    {/* A light for each player on the side. */}
                    <span className="cup-seat" data-taken={i < seated ? "" : undefined} />
                    {teams ? <span className="cup-seat" data-taken={i < seated ? "" : undefined} /> : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>

        <div className="mt-12 wide:col-span-6 wide:row-start-2 wide:mt-6">
          {/* A new element for a new name: the old one's lines may be split already. */}
          <h2 key={cup?.id ?? "none"} id="cup-title" data-reveal className="text-display max-w-[11ch]">
            {cup?.title ?? "The next cup is on its way."}
          </h2>

          {waiting && start !== null ? (
            <Countdown
              to={start}
              label="Starts in"
              after={<p className="text-[1.0625rem] text-fg">Starting any minute.</p>}
              className="mt-8"
              digitsClassName="text-[2.75rem] text-fg sm:text-[3.25rem] wide:text-[clamp(3rem,1rem+2.6vw,4.25rem)]"
            />
          ) : cup?.status === "Live" ? (
            <p className="mt-8 inline-flex items-center gap-2.5 text-[1.0625rem] text-fg">
              <span aria-hidden="true" className="live-dot size-2 rounded-full bg-lamp text-lamp" />
              Live now{cup.current_round ? `, ${cup.current_round}` : ""}
            </p>
          ) : cup?.champion ? (
            <p className="mt-8 text-[1.0625rem] text-fg">Won by {cup.champion}</p>
          ) : null}

          {cup ? (
            <>
              <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 md:mt-12">
                {facts.map((fact) => (
                  <div key={fact.label} className="min-w-0">
                    <dt className="text-label">{fact.label}</dt>
                    <dd className="mt-1.5 text-[1.0625rem] text-fg tnum">{fact.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-8 max-w-[44ch] text-[0.875rem] text-fg-muted tnum">
                {seated} of {capacity} {seatWord} {teams ? "in" : "taken"}
                {cup.registration_open ? `, ${seatsLeft} left` : ""}.
                {waiting ? " Check-in closes 15 minutes before the start." : ""}
              </p>
            </>
          ) : (
            <p className="text-lead mt-8 max-w-[38ch]">
              It&apos;s announced here and on Instagram. Past winners are up in the Arena.
            </p>
          )}

          <Link
            href="/arena"
            className="group btn-outline mt-8 inline-flex h-12 items-center gap-2 rounded-full px-7 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {entering ? "Enter the cup" : "Open the Arena"}
            <ArrowUpRight
              aria-hidden="true"
              className="size-4 transition-transform duration-500 ease-out-expo group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          </Link>
        </div>
      </div>
    </section>
  );
}
