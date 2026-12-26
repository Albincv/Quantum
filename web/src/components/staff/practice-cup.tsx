"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Pause, Play, Shuffle } from "lucide-react";
import { CupView } from "@/components/arena/cup-view";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { CUP_GAMES } from "./cups-panel";
import { practiceCup, practiceSteps, type PracticeSetup } from "./practice";

/** As the real cups are named. */
const SHORT: Record<string, string> = { "Mortal Kombat 1": "MK1", "EA FC 26": "FC 26", "Gran Turismo 7": "GT7" };
const PRIZES: Record<string, string> = { "2v2": "₹4,000 prize pool" };

/**
 * The tournament page with a made-up cup in it, to see every stage without
 * touching a real one: players joining, the draw, each match, the champion,
 * and the stories it makes. It lives on this screen only.
 */
export function PracticeCup({ onClose }: { onClose: () => void }) {
  const [game, setGame] = useState<string>(CUP_GAMES[0].game);
  const [entries, setEntries] = useState(8);
  const [seed, setSeed] = useState(1);
  const [at, setAt] = useState(3);
  const [playing, setPlaying] = useState(false);

  const format = CUP_GAMES.find((row) => row.game === game)?.format ?? "1v1";
  const setup = useMemo<PracticeSetup>(
    () => ({ game, title: `${SHORT[game] ?? game} Practice Cup`, prize: PRIZES[format] ?? "₹3,000 prize pool", teams: format === "2v2", entries, seed }),
    [game, format, entries, seed],
  );
  const steps = useMemo(() => practiceSteps(setup), [setup]);
  const last = steps.length - 1;
  const here = Math.min(at, last);
  const step = steps[here];
  const cup = useMemo(() => practiceCup(setup, step), [setup, step]);
  const running = playing && here < last;

  // Time enough to watch each step land: the draw takes the longest.
  useEffect(() => {
    if (!running) return;
    const wait = !step.drawn ? 900 : step.done === 0 && !step.live ? 4200 : step.live ? 1900 : 2100;
    const timer = window.setTimeout(() => setAt(here + 1), wait);
    return () => window.clearTimeout(timer);
  }, [running, here, step]);

  const go = (to: number) => {
    setPlaying(false);
    setAt(Math.max(0, Math.min(last, to)));
  };

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip pb-32">
      <div aria-hidden="true" className="night-glow absolute inset-x-0 top-0 -z-10 h-[60rem]" />
      <div className="wrap relative z-20 pt-4 pb-6">
        <span className="flex items-center gap-2">
          <Button variant="secondary" size="md" onClick={onClose} aria-label="Back to the desk" className="mr-auto max-sm:size-11 max-sm:px-0">
            <ArrowLeft /> <span className="max-sm:hidden">Back to the desk</span>
          </Button>
          <NativeSelect aria-label="Game" value={game} onChange={(event) => setGame(event.target.value)} className="h-11 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 sm:w-44">
            {CUP_GAMES.map((row) => (
              <option key={row.game} value={row.game}>
                {SHORT[row.game] ?? row.game}, {row.format}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={format === "2v2" ? "Teams" : "Players"}
            value={String(entries)}
            onChange={(event) => setEntries(Number(event.target.value))}
            className="h-11 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 sm:w-32"
          >
            {[2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n} {format === "2v2" ? "teams" : "players"}
              </option>
            ))}
          </NativeSelect>
          <Button variant="secondary" size="icon" aria-label="New players and results" title="New players and results" className="size-11" onClick={() => setSeed((n) => n + 1)}>
            <Shuffle />
          </Button>
        </span>
        <p className="mt-3 text-[0.8125rem] text-fg-subtle">Practice cup. Only you can see it, and nothing is saved.</p>
      </div>

      <CupView cup={cup} remember={false} posting />

      <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="glass flex w-full max-w-[26rem] items-center gap-1 rounded-full bg-surface/85 p-1.5">
          <Button variant="ghost" size="icon" aria-label="One step back" disabled={here === 0} onClick={() => go(here - 1)} className="size-11">
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={running ? "Pause" : "Play every step"}
            className="size-11"
            onClick={() => {
              if (running) return setPlaying(false);
              if (here === last) setAt(0);
              setPlaying(true);
            }}
          >
            {running ? <Pause /> : <Play />}
          </Button>
          <p aria-live="polite" className="min-w-0 flex-1 text-center text-sm leading-tight text-fg">
            {step.label}
            <span className="block text-xs text-fg-muted tnum">
              Step {here + 1} of {steps.length}
            </span>
          </p>
          <Button size="md" disabled={here === last} onClick={() => go(here + 1)}>
            Next <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
