"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "cn";
import { prefersReducedMotion } from "@/lib/gsap";

/**
 * A venue stamp ("YYYY-MM-DD HH:MM") as a moment on this device's clock,
 * the way the rest of the site reads the venue's times. Null if unreadable.
 */
export function stampTime(stamp: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(stamp ?? "");
  if (!m) return null;
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)).getTime();
  return Number.isNaN(at) ? null : at;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** One digit on a strip of 0 to 9, which rolls to its new value. */
function Digit({ value }: { value: number }) {
  return (
    <span className="roll-digit">
      <span className="roll-strip" style={{ "--d": value } as CSSProperties}>
        {DIGITS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </span>
    </span>
  );
}

function Unit({ value, label, className }: { value: number; label: string; className?: string }) {
  const text = String(value).padStart(2, "0");
  return (
    <span className={cn("inline-flex items-end", className)}>
      {/* Keyed from the right, so the ones keep rolling when a ten drops off. */}
      {[...text].map((c, i) => (
        <Digit key={text.length - i} value={Number(c)} />
      ))}
      {/* Lifted onto the digits' baseline: they sit in clipped boxes, whose baseline is their foot. */}
      <span className="mb-[0.3em] ml-[0.1em] text-[0.36em] leading-none font-normal tracking-normal text-fg-subtle">{label}</span>
    </span>
  );
}

/**
 * The time left to `to` (ms), in rolling digits under a small `label`. It
 * only ticks while it is on screen: each second, or each minute with reduced
 * motion (which leaves the seconds off). Visual only: the start is written
 * out beside it. Once the time has come, it shows `after` instead.
 */
export function Countdown({
  to,
  label,
  after,
  className,
  digitsClassName,
}: {
  to: number;
  label?: string;
  after?: ReactNode;
  /** The outer box (spacing). */
  className?: string;
  /** The digits' size and colour. */
  digitsClassName?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const every = prefersReducedMotion() ? 60_000 : 1000;
    let timer = 0;
    const stop = () => {
      window.clearTimeout(timer);
      timer = 0;
    };
    // On the second (or minute), so every unit turns together; done at zero.
    const run = () => {
      const at = Date.now();
      setNow(at);
      timer = at >= to ? 0 : window.setTimeout(run, every - (at % every));
    };
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) stop();
      else if (!timer) run();
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      stop();
    };
  }, [to]);

  const left = now === null ? null : Math.max(0, to - now);
  const t = left ?? 0;
  const days = Math.floor(t / 86_400_000);
  const hours = Math.floor(t / 3_600_000) % 24;
  const minutes = Math.floor(t / 60_000) % 60;
  const seconds = Math.floor(t / 1000) % 60;

  return (
    <div ref={box} className={className}>
      {left === 0 && after ? (
        after
      ) : (
        <div aria-hidden="true" className={cn("transition-opacity duration-700", left === null && "opacity-0")}>
          {label ? <p className="text-label">{label}</p> : null}
          <div className={cn("text-figure mt-2 flex flex-wrap items-baseline gap-x-[0.3em] leading-none", digitsClassName)}>
            {days > 0 ? <Unit value={days} label="d" /> : null}
            <Unit value={hours} label="h" />
            <Unit value={minutes} label="m" />
            <Unit value={seconds} label="s" className="motion-reduce:hidden" />
          </div>
        </div>
      )}
    </div>
  );
}
