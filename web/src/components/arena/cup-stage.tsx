"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "cn";
import { evening } from "@/components/evening/state";
import { startTilt, stopTilt } from "@/components/home/use-tilt";
import { prefersReducedMotion } from "@/lib/gsap";
import { loadArt, type Art } from "./stage/art";
import { onRing, paintStage, shineOf } from "./stage/paint";
import { planOf, type Plan } from "./stage/plan";
import { boutName, boutsOf, freshFrom, hasScore, nameOf, newsOf, pathOf, tellOf, timelineOf, toldKeys, type Bout, type Show, type Timeline } from "./stage/show";

type Mode = "playing" | "held" | "end";
type Target = { key: string; label: string; side?: string; bout?: Bout; x: number; y: number; w: number; h: number };

/** What this visitor has already watched of a cup, so that coming back plays
 *  only what is new. */
const seenKey = (id: string) => `qg-cup:${id}`;
function seenBefore(id: string): Set<string> | null {
  try {
    const kept = window.localStorage.getItem(seenKey(id));
    return kept ? new Set(JSON.parse(kept) as string[]) : null;
  } catch {
    return null;
  }
}
function keepSeen(id: string, keys: string[]) {
  try {
    window.localStorage.setItem(seenKey(id), JSON.stringify(keys));
  } catch {
    // Private windows: it plays from the start again.
  }
}

/** How far along the row of rounds a moment is, 0 to 1: the stops stand evenly. */
function shareOf(line: Timeline, t: number): number {
  const { stops } = line;
  const n = stops.length - 1;
  if (n < 1 || t <= stops[0].at) return 0;
  for (let i = 1; i <= n; i++) {
    if (t < stops[i].at) return (i - 1 + (t - stops[i - 1].at) / (stops[i].at - stops[i - 1].at)) / n;
  }
  // Rounds nobody has played in yet end where the last one does.
  return line.stops.reduce((last, stop, i) => (i === 0 || stop.at > stops[i - 1].at ? i : last), 0) / n;
}

function momentOf(line: Timeline, share: number): number {
  const { stops } = line;
  const n = stops.length - 1;
  if (n < 1) return line.end;
  const at = Math.max(0, Math.min(n, share * n));
  const i = Math.min(n - 1, Math.floor(at));
  return stops[i].at + (stops[i + 1].at - stops[i].at) * (at - i);
}

function boutLabel(bout: Bout): string {
  const what = `${boutName(bout.label)}: ${nameOf(bout.a, "@")} against ${nameOf(bout.b, "@")}`;
  if (bout.state === "live") return `${what}, on now`;
  if (bout.state === "done") return `${what}, ${bout.walkover ? "walkover" : hasScore(bout) ? `${bout.scoreA} to ${bout.scoreB}` : `won by ${nameOf(bout.winner === bout.a?.id ? bout.a : bout.b, "@")}`}`;
  return bout.time ? `${what}, ${bout.time}` : what;
}

/** Something on the canvas that can be tapped, tabbed to and read out. */
function Spot({ label, pressed, x, y, w, h, onTap }: { label: string; pressed?: boolean; x: number; y: number; w: number; h: number; onTap: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={(event) => {
        event.stopPropagation();
        onTap();
      }}
      style={{ left: x - w / 2, top: y - h / 2, width: w, height: h }}
      className="absolute rounded-full outline-none focus-visible:ring-2 focus-visible:ring-focus"
    />
  );
}

/**
 * The cup, as something to watch and to touch. Before the draw its players
 * circle the trophy; the draw deals them to their places; each match sends its
 * winner up a line of light, and the trophy fills. It plays through once, then
 * stays with the cup as it is: a new result plays out in front of whoever has
 * the page open. Drag to turn it, tap a player to see their way through, tap a
 * match to open it, or go back to any round.
 */
export function CupStage({
  show,
  inviting = false,
  remember = true,
  onSeat,
  onBout,
  className,
}: {
  show: Show;
  /** The next free place asks to be taken. */
  inviting?: boolean;
  /** Coming back plays only what is new since. */
  remember?: boolean;
  onSeat?: () => void;
  onBout?: (bout: Bout) => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const halo = useRef<HTMLSpanElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [art, setArt] = useState<Art | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("playing");
  const [round, setRound] = useState(0);
  const [beat, setBeat] = useState(0);

  const line = useMemo(() => timelineOf(show), [show]);
  const plan = useMemo<Plan | null>(() => (size ? planOf(show.levels, show.teams, size.w, size.h) : null), [size, show.levels, show.teams]);
  const avatars = useMemo(() => [...new Set(show.sides.flatMap((side) => side.avatars))].sort().join(","), [show]);
  // A side that has left the cup can't stay picked out.
  const picked = focus && show.sides.some((side) => side.id === focus) ? focus : null;

  /** What the painting loop reads; none of it needs React. */
  const play = useRef({ t: 0, until: Infinity, running: true, pace: 1.15, spin: 0, push: 0, aim: { yaw: 0, pitch: 0 }, look: { yaw: 0, pitch: 0 }, dragging: false, started: false });
  const now = useRef({ show, line, plan, art, focus: picked, inviting });
  useEffect(() => {
    now.current = { show, line, plan, art, focus: picked, inviting };
  }, [show, line, plan, art, picked, inviting]);

  useEffect(() => {
    let wanted = true;
    void loadArt(avatars ? avatars.split(",") : []).then((ready) => {
      if (wanted) setArt(ready);
    });
    return () => {
      wanted = false;
    };
  }, [avatars]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize((was) => (was && was.w === width && was.h === height ? was : { w: width, h: height }));
    });
    watch.observe(el);
    startTilt();
    return () => {
      watch.disconnect();
      stopTilt();
    };
  }, []);

  // News of the cup: whatever is new to this visitor plays, the rest is there.
  const told = useRef<Set<string> | null>(null);
  const seats = useRef<{ known: Set<string> | null; at: Map<string, number> }>({ known: null, at: new Map() });
  useEffect(() => {
    const s = seats.current;
    if (s.known) for (const side of show.sides) if (!s.known.has(side.id)) s.at.set(side.id, performance.now());
    s.known = new Set(show.sides.map((side) => side.id));
  }, [show]);
  useEffect(() => {
    const p = play.current;
    const keys = toldKeys(line);
    const before = told.current ?? (remember ? seenBefore(show.id) : null);
    told.current = new Set(keys);
    if (remember) keepSeen(show.id, keys);
    p.until = Infinity;
    if (prefersReducedMotion()) p.t = line.end;
    else if (before) {
      const from = Math.min(freshFrom(line, before), line.end);
      // A cup that is over always gives its winner their moment.
      p.t = Math.max(0, p.started || !show.champion ? from : Math.min(from, line.beats[line.beats.length - 1].at));
      p.pace = 1;
    }
  }, [line, show, remember]);

  useEffect(() => {
    const el = canvas.current;
    const frame = box.current;
    if (!el || !frame) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const still = prefersReducedMotion();
    let raf = 0;
    let last = 0;
    let seen = false;
    let skipped = false;
    let was = "";

    const tick = (ms: number) => {
      raf = requestAnimationFrame(tick);
      const { show: s, line: l, plan: at, art: a, focus: f, inviting: ask } = now.current;
      if (!at || !a) return;
      const p = play.current;
      const dt = last ? Math.min(0.05, (ms - last) / 1000) : 0;
      const goal = Math.min(l.end, p.until);
      const moving = p.running && p.t < goal;
      // At rest, every second frame is plenty, and kinder to a phone.
      const busy = moving || p.dragging || Math.abs(p.push) > 0.02;
      if (!busy && !still && (skipped = !skipped)) return;
      last = ms;
      if (moving) {
        p.started = true;
        p.t = Math.min(goal, p.t + dt * p.pace);
      }
      if (!p.dragging) {
        p.spin += p.push * dt;
        p.push *= Math.exp(-dt * 2.2);
        // Let go, it turns slowly back to face you.
        p.spin -= (p.spin - Math.round(p.spin / (Math.PI * 2)) * Math.PI * 2) * (1 - Math.exp(-dt * 0.9));
      }
      const ease = 1 - Math.exp(-dt * 7);
      p.look.yaw += (p.aim.yaw + evening.look.yaw * 1.6 - p.look.yaw) * ease;
      p.look.pitch += (p.aim.pitch + evening.look.pitch - p.look.pitch) * ease;

      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(at.w * ratio), Math.round(at.h * ratio)];
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, at.w, at.h);
      if (halo.current) {
        const { fill, crown } = shineOf({ show: s, line: l, t: p.t });
        const shine = (0.16 + fill * 0.36 + crown * 0.48 + (still ? 0 : Math.sin(ms / 600) * 0.02)).toFixed(2);
        if (halo.current.style.opacity !== shine) halo.current.style.opacity = shine;
      }
      paintStage(ctx, {
        show: s,
        plan: at,
        line: l,
        art: a,
        t: p.t,
        clock: still ? 2 : ms / 1000,
        look: { yaw: p.look.yaw + p.spin, pitch: p.look.pitch },
        focus: f,
        points: at.tall ? 2300 : 3800,
        dot: Math.max(1.2, at.cup.h * 0.0056),
        inviting: ask,
        since: still ? undefined : (id) => (performance.now() - (seats.current.at.get(id) ?? -1e6)) / 1000,
      });

      const share = shareOf(l, p.t);
      if (track.current) track.current.style.transform = `scaleX(${share.toFixed(4)})`;
      if (slider.current && document.activeElement !== slider.current) slider.current.value = String(Math.round(share * 1000));
      // React hears only when something it shows has changed.
      const nextMode: Mode = p.t >= l.end - 0.001 ? "end" : moving ? "playing" : "held";
      const nextRound = Math.max(0, l.stops.findLastIndex((stop, i) => (i === 0 ? true : p.t > l.stops[i - 1].at + 0.05)));
      const nextBeat = Math.max(0, l.beats.findLastIndex((b) => b.at < p.t - 0.01));
      const key = `${nextMode} ${nextRound} ${nextBeat}`;
      if (key !== was) {
        was = key;
        setMode(nextMode);
        setRound(nextRound);
        setBeat(nextBeat);
      }
    };
    const wake = () => {
      const on = seen && !document.hidden;
      if (on && !raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      } else if (!on && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      wake();
    }, { threshold: 0.12 });
    watch.observe(frame);
    document.addEventListener("visibilitychange", wake);
    return () => {
      watch.disconnect();
      document.removeEventListener("visibilitychange", wake);
      cancelAnimationFrame(raf);
    };
  }, []);

  const goTo = useCallback((from: number, until: number, pace = 1) => {
    const p = play.current;
    p.pace = pace;
    if (prefersReducedMotion()) {
      p.t = Math.min(until, now.current.line.end);
      p.until = until;
      return;
    }
    p.t = from;
    p.until = until;
    p.running = true;
  }, []);

  /** Picks a side out, or lets it go. Their way is shown on the cup as it is
   *  now, wherever the telling had got to. */
  const pick = useCallback(
    (id: string) => {
      if (id !== picked) {
        const p = play.current;
        p.until = Infinity;
        p.t = line.end;
      }
      setFocus(id === picked ? null : id);
    },
    [picked, line],
  );

  /* ------------------------------------------------ turning it */

  const drag = useRef<{ id: number; x: number; at: number; far: boolean } | null>(null);
  const down = (event: ReactPointerEvent) => {
    drag.current = { id: event.pointerId, x: event.clientX, at: event.timeStamp, far: false };
  };
  const move = (event: ReactPointerEvent) => {
    const p = play.current;
    const d = drag.current;
    if (d && d.id === event.pointerId && (event.buttons || event.pointerType === "touch")) {
      const dx = event.clientX - d.x;
      if (!d.far && Math.abs(dx) < 7) return;
      if (!d.far) {
        d.far = true;
        p.dragging = true;
        box.current?.setPointerCapture(event.pointerId);
      }
      const turn = (dx / (box.current?.clientWidth ?? 390)) * 5;
      p.spin += turn;
      const dt = Math.max(8, event.timeStamp - d.at) / 1000;
      p.push = Math.max(-9, Math.min(9, turn / dt));
      d.x = event.clientX;
      d.at = event.timeStamp;
    } else if (event.pointerType === "mouse" && box.current) {
      const r = box.current.getBoundingClientRect();
      p.aim = { yaw: ((event.clientX - r.left) / r.width - 0.5) * 0.7, pitch: ((event.clientY - r.top) / r.height - 0.5) * 0.22 };
    }
  };
  const dragged = useRef(false);
  const up = () => {
    dragged.current = Boolean(drag.current?.far);
    drag.current = null;
    play.current.dragging = false;
  };

  /** A tap on the stage itself: on the circle, a player or a free place. */
  const tap = (event: React.MouseEvent) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (show.phase !== "open" || !plan || !box.current) {
      setFocus(null);
      return;
    }
    const r = box.current.getBoundingClientRect();
    const [x, y] = [event.clientX - r.left, event.clientY - r.top];
    const p = play.current;
    const n = Math.max(show.seats, show.sides.length);
    let best: { i: number; far: number } | null = null;
    for (let i = 0; i < n; i++) {
      const spot = onRing(plan, i, n, event.timeStamp / 1000, (p.look.yaw + p.spin) * 1.4);
      const far = Math.hypot(spot.x - x, spot.y - y);
      if (far < Math.max(26, spot.r * 1.25) && (!best || far < best.far)) best = { i, far };
    }
    if (!best) return setFocus(null);
    const side = show.sides[best.i];
    if (side) pick(side.id);
    else if (inviting) onSeat?.();
  };

  /** Every first-round place and every match, as something to tap. */
  const spots = useMemo<Target[]>(() => {
    if (!plan || !show.size) return [];
    const sides = show.rounds[0].bouts.flatMap((bout) =>
      [bout.a, bout.b].flatMap((side, s): Target[] => {
        if (!side) return [];
        const place = plan.places[0][bout.no * 2 + s];
        const d = Math.max(44, place.r * 2 + 10);
        return [{ key: side.id, label: `${nameOf(side, "@")}: their way through the cup`, side: side.id, x: place.x, y: place.y, w: d, h: d }];
      }),
    );
    const matches = boutsOf(show).flatMap((bout): Target[] => {
      if (bout.state === "bye" || (!bout.a && !bout.b)) return [];
      const joint = plan.joints[bout.round][bout.no];
      return [{ key: bout.id, label: boutLabel(bout), bout, x: joint.x, y: joint.y, w: Math.max(64, joint.w), h: Math.max(44, joint.h) }];
    });
    return [...sides, ...matches];
  }, [plan, show]);
  const press = (spot: Target) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (spot.side) pick(spot.side);
    else if (spot.bout) onBout?.(spot.bout);
  };

  const playable = line.stops.length > 0;
  const news = picked ? pathOf(show, picked) : playable && mode !== "end" ? tellOf(show, line.beats[Math.min(beat, line.beats.length - 1)]) : newsOf(show);
  const glowR = plan ? Math.round(plan.cup.h * 1.7) : 0;

  return (
    <div className={className}>
      <div
        ref={box}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => (play.current.aim = { yaw: 0, pitch: 0 })}
        onClick={tap}
        className={cn(
          "relative cursor-grab touch-pan-y select-none active:cursor-grabbing",
          show.phase === "open"
            ? "h-[clamp(18rem,44svh,28rem)] lg:h-[clamp(26rem,62svh,36rem)]"
            : show.levels === 3
              ? "h-[clamp(34rem,calc(100svh-12rem),43rem)] lg:h-[clamp(34rem,calc(100svh-15rem),46rem)]"
              : "h-[clamp(29rem,calc(100svh-14rem),38rem)] lg:h-[clamp(32rem,calc(100svh-15rem),44rem)]",
        )}
      >
        <span
          ref={halo}
          aria-hidden="true"
          style={plan ? { width: glowR * 2, height: glowR * 2, left: plan.cup.x - glowR, top: plan.cup.y - plan.cup.h * 0.1 - glowR } : undefined}
          className="cup-halo pointer-events-none absolute opacity-0"
        />
        <canvas ref={canvas} aria-hidden="true" className={cn("absolute inset-0 size-full transition-opacity duration-700", art ? "opacity-100" : "opacity-0")} />
        {/* The canvas can't be read or tabbed through: these can. */}
        {spots.map((spot) => (
          <Spot key={spot.key} label={spot.label} pressed={spot.side ? picked === spot.side : undefined} x={spot.x} y={spot.y} w={spot.w} h={spot.h} onTap={() => press(spot)} />
        ))}
      </div>

      <p aria-live={mode === "end" || picked ? "polite" : "off"} className={cn("relative mx-auto mt-4 max-w-[34rem] px-5 text-center text-[0.9375rem] leading-normal text-balance text-fg-muted", playable && "min-h-[3em]")}>
        {news}
      </p>

      {playable ? (
        <div className="relative mx-auto mt-3 flex w-full max-w-[34rem] items-start gap-4 px-5">
          <button
            type="button"
            onClick={() => {
              const p = play.current;
              setFocus(null);
              if (mode === "playing") p.until = p.t;
              else if (mode === "held") goTo(p.t, Infinity);
              else goTo(0, Infinity, 1.15);
            }}
            aria-label={mode === "playing" ? "Pause" : mode === "held" ? "Play on" : "Watch the cup from the start"}
            className="press grid size-11 shrink-0 place-items-center rounded-full bg-white/[0.06] text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus [&_svg]:size-4"
          >
            {mode === "playing" ? <Pause /> : mode === "held" ? <Play /> : <RotateCcw />}
          </button>
          <div className="relative min-w-0 flex-1 pt-[1.3125rem]">
            <span aria-hidden="true" className="relative block h-0.5 rounded-full bg-hairline-strong">
              <span ref={track} className="absolute inset-0 origin-left scale-x-0 rounded-full bg-lamp" />
            </span>
            <input
              ref={slider}
              type="range"
              min={0}
              max={1000}
              step={10}
              defaultValue={0}
              aria-label="Go back through the cup"
              onChange={(event) => {
                const p = play.current;
                p.t = Math.min(line.end, momentOf(line, Number(event.target.value) / 1000));
                p.until = p.t >= line.end - 0.01 ? Infinity : p.t;
              }}
              onPointerUp={(event) => event.currentTarget.blur()}
              className="cup-scrub absolute inset-x-0 top-0 h-11 w-full"
            />
            <ol className="relative flex justify-between">
              {line.stops.map((stop, i) => (
                <li key={stop.label} className={cn("flex w-0 flex-col items-center", i === 0 && "items-start", i === line.stops.length - 1 && "items-end")}>
                  <span
                    aria-hidden="true"
                    className={cn("-mt-[0.3125rem] size-2 rounded-full transition-colors duration-300", i <= round && stop.open ? "bg-lamp" : "bg-[#3a4152]")}
                  />
                  <button
                    type="button"
                    disabled={!stop.open}
                    onClick={() => {
                      setFocus(null);
                      goTo(i ? line.stops[i - 1].at : 0, i === line.stops.length - 1 || stop.at >= line.end - 0.01 ? Infinity : stop.at);
                    }}
                    className={cn(
                      "min-h-9 px-1 pt-1.5 text-[0.75rem] whitespace-nowrap outline-none focus-visible:underline disabled:opacity-45",
                      i === round ? "text-fg" : "text-fg-subtle",
                    )}
                  >
                    {stop.label}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : null}
    </div>
  );
}
