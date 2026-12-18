"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth-provider";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

const STORAGE_PREFIX = "qg_onboarded:";

type Step = {
  /** CSS selectors tried in order; the first visible match is highlighted. */
  targets: string[];
  title: string;
  body: string;
};

const STEPS: Step[] = [
  {
    targets: ['[data-tour="profile"]'],
    title: "Your account lives here",
    body: "Tap your avatar to edit your handle, show your pass, check points and open your bookings.",
  },
  {
    targets: ['[data-tour="book"]'],
    title: "Book the room",
    body: "One screen: how many of you, how long, VR if you like, then a free time. The whole room is yours for the session.",
  },
  {
    targets: ['[data-tour="arena"]', '[data-tour="menu"]'],
    title: "Monthly tournaments",
    body: "Join the cup, follow the bracket and see the hall of fame in the Arena.",
  },
];

type Box = { top: number; left: number; width: number; height: number };

const PAD = 6;
const GAP = 14;
const CARD_W = 320;

function storageKey(userId: number | string) {
  return `${STORAGE_PREFIX}${userId}`;
}

function hasSeenTour(userId: number | string) {
  try {
    return Boolean(window.localStorage.getItem(storageKey(userId)));
  } catch {
    return true;
  }
}

function markTourSeen(userId: number | string) {
  try {
    window.localStorage.setItem(storageKey(userId), new Date().toISOString());
  } catch {
    // Storage blocked: the tour may show again next visit, which is harmless.
  }
}

function findTarget(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(selector);
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return node;
    }
  }
  return null;
}

function measure(selectors: string[]): Box | null {
  const node = findTarget(selectors);
  if (!node) return null;
  const rect = node.getBoundingClientRect();
  return {
    top: rect.top - PAD,
    left: rect.left - PAD,
    width: rect.width + PAD * 2,
    height: rect.height + PAD * 2,
  };
}

/**
 * First sign-in walkthrough. Spotlights the account button, Book and the Arena,
 * then fades away. Seen-state is kept per member in this browser.
 */
export function OnboardingTour() {
  const { ready, user, authOpen, bookingOpen, ticketBooking, passOpen, drawerOpen, tourOpen, openTour, closeTour } = useAuth();
  // The ticket, the pass or the account drawer on screen: the tour waits its turn.
  const busy = authOpen || bookingOpen || ticketBooking !== null || passOpen || drawerOpen;
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  // Stays true through the fade-out after the tour closes, then unmounts.
  const [present, setPresent] = useState(false);
  const nextRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const spotPlaced = useRef(false);

  if (tourOpen && !present) setPresent(true);
  // Signed out mid-fade: drop the overlay instead of waiting on a tween that never ran.
  if (!tourOpen && present && !user) setPresent(false);

  const userId = user?.id ?? null;

  // Open automatically once per member, once nothing else is open (a new
  // member's first ticket comes first).
  useEffect(() => {
    if (!ready || userId === null || busy || tourOpen) return;
    if (hasSeenTour(userId)) return;
    const timer = window.setTimeout(() => {
      setIndex(0);
      openTour();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [ready, userId, busy, tourOpen, openTour]);

  const step = STEPS[Math.min(index, STEPS.length - 1)];

  const update = useCallback(() => {
    setBox(measure(step.targets));
    setViewport({ width: window.innerWidth, height: window.innerHeight });
  }, [step]);

  useEffect(() => {
    if (!tourOpen) return;
    // Measure after layout settles, then follow resizes and scrolls.
    const frame = window.requestAnimationFrame(update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update);
    };
  }, [tourOpen, update]);

  useEffect(() => {
    if (tourOpen) nextRef.current?.focus({ preventScroll: true });
  }, [tourOpen, index]);

  const finish = useCallback(() => {
    if (userId !== null) markTourSeen(userId);
    closeTour();
  }, [userId, closeTour]);

  useEffect(() => {
    if (!tourOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tourOpen, finish]);

  // Overlay: fades in when the tour opens, and fades out cleanly on dismissal
  // before it unmounts.
  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      if (tourOpen) {
        gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: "expo.out", overwrite: true });
        return;
      }
      gsap.to(root, {
        autoAlpha: 0,
        duration: prefersReducedMotion() ? 0.15 : 0.35,
        ease: "power2.out",
        overwrite: true,
        onComplete: () => {
          setPresent(false);
          setIndex(0);
          setBox(null);
          spotPlaced.current = false;
        },
      });
    },
    { dependencies: [tourOpen, present] },
  );

  // Spotlight: jumps into place the first time, then glides between targets.
  useGSAP(
    () => {
      const spot = spotRef.current;
      if (!box || !spot) {
        spotPlaced.current = false;
        return;
      }
      if (!spotPlaced.current || prefersReducedMotion()) {
        gsap.set(spot, { ...box });
        spotPlaced.current = true;
        return;
      }
      gsap.to(spot, { ...box, duration: 0.45, ease: "expo.out", overwrite: true });
    },
    { dependencies: [box] },
  );

  // Each step's card rises in.
  useGSAP(
    () => {
      const card = cardRef.current;
      if (!card || !tourOpen) return;
      if (prefersReducedMotion()) {
        gsap.fromTo(card, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.15, overwrite: true });
        return;
      }
      gsap.fromTo(card, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "expo.out", overwrite: true });
    },
    { dependencies: [index, present, tourOpen] },
  );

  const isLast = index >= STEPS.length - 1;

  const next = () => {
    if (isLast) {
      finish();
      return;
    }
    setIndex((value) => value + 1);
  };

  if (!present || !user) return null;

  // Place the card under the target, or above it when there is no room below.
  let cardStyle: React.CSSProperties;
  if (box && viewport.width > 0) {
    // Keep to the page's own gutter (the wrap's padding) so the card lines up with the header.
    const edge = viewport.width >= 768 ? 40 : 16;
    const width = Math.min(CARD_W, viewport.width - edge * 2);
    const left = Math.min(Math.max(edge, box.left + box.width / 2 - width / 2), viewport.width - width - edge);
    const below = box.top + box.height + GAP;
    const fitsBelow = below + 220 < viewport.height;
    cardStyle = fitsBelow ? { top: below, left, width } : { bottom: viewport.height - box.top + GAP, left, width };
  } else {
    cardStyle = {
      top: "50%",
      left: "50%",
      width: Math.min(CARD_W, (viewport.width || CARD_W + 32) - 32),
      transform: "translate(-50%, -50%)",
    };
  }

  return (
    <div ref={rootRef} className="no-print invisible fixed inset-0 z-[110]">
      {/* Click-catcher. Clicking outside the card does nothing, so a stray tap does not skip the tour. */}
      <div className="absolute inset-0" aria-hidden="true" />

      {box ? (
        <div
          ref={spotRef}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full ring-1 ring-lamp/70"
          style={{ boxShadow: "0 0 0 9999px rgb(var(--night-rgb) / 0.78), 0 0 44px 6px rgb(var(--lamp-rgb) / 0.35)" }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-[rgb(4_3_9/0.76)]" />
      )}

      {/* The outer box is placed by React; the inner card is what GSAP moves,
          so the two never fight over `transform`. */}
      <div className="absolute" style={cardStyle}>
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tour-title"
          aria-describedby="tour-body"
          className="glass rounded-2xl p-5"
        >
          <div className="flex items-start justify-between gap-4">
            <p className="text-xs text-fg-subtle tnum">
              Step {index + 1} of {STEPS.length}
            </p>
            <button
              type="button"
              onClick={finish}
              aria-label="Skip intro"
              className="-mt-2 -mr-2 grid size-9 place-items-center rounded-full text-fg-subtle transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
            >
              <X className="size-4" />
            </button>
          </div>
          <h2 id="tour-title" className="text-subhead mt-2">
            {step.title}
          </h2>
          <p id="tour-body" className="mt-2 text-sm leading-relaxed text-fg-muted">
            {step.body}
          </p>
          <div className="mt-5 flex items-center justify-between gap-3">
            <div className="flex gap-1.5" aria-hidden="true">
              {STEPS.map((item, i) => (
                <span
                  key={item.title}
                  className={
                    i === index
                      ? "h-1 w-5 rounded-full bg-lamp transition-[width,background-color] duration-300"
                      : "h-1 w-1.5 rounded-full bg-white/20 transition-[width,background-color] duration-300"
                  }
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              {!isLast ? (
                <Button variant="ghost" size="sm" onClick={finish}>
                  Skip
                </Button>
              ) : null}
              <Button ref={nextRef} size="sm" onClick={next}>
                {isLast ? "Got it" : "Next"}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
