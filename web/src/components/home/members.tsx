"use client";

import { useLayoutEffect, useRef } from "react";
import { QrCode } from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/components/auth-provider";
import { evening } from "@/components/evening/state";
import { useLineReveal } from "@/components/motion/reveal";
import { gsap, prefersReducedMotion } from "@/lib/gsap";
import { setText } from "@/lib/set-text";
import { TIERS, XP_PER_FIFTH_BOOKING, XP_PER_HOUR } from "@/lib/data";
import { PassCard } from "@/components/account/membership-card";
import { skinOf, SKINS } from "@/components/account/pass-art";
import { useMemberQr } from "@/components/account/use-member-qr";
import { useSteps } from "./use-steps";

/**
 * Nine o'clock: membership, as a level-up. A tall section whose stage sticks
 * while you scroll through the four tiers, one step each: the pass changes
 * its material, the discount and the XP it takes count up, and the stars behind
 * brighten once. The pass itself can be turned over (membership-card.tsx), and a
 * tier on the rail is a tap away. A member sees their own name and code on
 * it, "You're here" under their tier, and "Preview" on any other.
 */
export function Members() {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const offFigure = useRef<HTMLSpanElement>(null);
  const xpFigure = useRef<HTMLSpanElement>(null);
  const figures = useRef({ off: 0, xp: 0 });
  const lastStep = useRef<number | null>(null);
  const { ready, user, openAuth, openPass } = useAuth();
  const { step, go } = useSteps(track, stage, TIERS.length, {
    settle: true,
    onProgress: (progress) => {
      if (line.current) line.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      if (marker.current) marker.current.style.transform = `translateX(${(progress * 100).toFixed(2)}%)`;
    },
  });
  useLineReveal(root);

  const qrSvg = useMemberQr(user?.id ?? null);

  // A new tier: its figures count up from the last, and the stars brighten.
  useLayoutEffect(() => {
    const now = figures.current;
    const to = { off: TIERS[step].discount, xp: TIERS[step].xp };
    const write = () => {
      setText(offFigure.current, String(Math.round(now.off)));
      setText(xpFigure.current, Math.round(now.xp).toLocaleString("en-IN"));
    };
    const moved = lastStep.current !== null && lastStep.current !== step;
    lastStep.current = step;
    if (!moved || prefersReducedMotion()) {
      Object.assign(now, to);
      write();
      return;
    }
    evening.pulse = 1;
    write();
    const tween = gsap.to(now, { ...to, duration: 0.9, ease: "power3.out", onUpdate: write });
    return () => {
      tween.kill();
    };
  }, [step]);

  const tier = TIERS[step];
  const mine = user ? TIERS.findIndex((t) => t.name === user.membership_tier) : -1;

  return (
    <section ref={root} id="membership" data-sky="members" aria-labelledby="members-title" className="chapter-anchor relative">
      <div className="wrap pt-28 md:pt-40">
        <h2 id="members-title" data-reveal className="text-title max-w-[12ch]">
          Your hours add up.
        </h2>
        <p className="text-lead mt-5 max-w-[42ch] md:mt-6">
          Every hour you play earns {XP_PER_HOUR} XP, and every fifth visit adds {XP_PER_FIFTH_BOOKING} more. XP sets your
          tier, and your tier takes money off every booking.
        </p>
      </div>

      <div ref={track} className="relative h-[calc(100svh+3*80svh)]">
        <div
          ref={stage}
          className="sticky top-0 flex h-svh flex-col justify-center pt-(--header-h) pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-10"
        >
          <div className="wrap grid w-full grid-cols-1 gap-y-6 short:gap-y-4 wide:grid-cols-12 wide:items-center wide:gap-x-10">
            <PassCard
              size={cn(
                "w-[max(13rem,min(86vw,24rem,calc((100svh-28rem)*1.586)))]",
                "md:w-[max(13rem,min(70vw,28rem,calc((100svh-28rem)*1.586)))]",
                "wide:w-[min(32rem,40vw,calc((100svh-9rem)*1.586))]",
              )}
              skins={SKINS}
              className="wide:col-span-6 wide:col-start-7 wide:row-start-1"
              skin={skinOf(tier.name)}
              guest={!user}
              preview={mine >= 0 && mine !== step}
              face={
                user
                  ? { name: user.name, handle: user.username, tier: tier.name, memberId: user.member_id, qrSvg }
                  : { name: "Your name", tier: tier.name, qrSvg: "" }
              }
            />

            <div className="min-w-0 wide:col-span-5 wide:col-start-1 wide:row-start-1">
              {/* What this tier gives; screen readers hear it on the rail below. */}
              <div aria-hidden="true">
                <p
                  key={tier.name}
                  className="stretch-in font-heading text-[1.75rem] leading-none font-[320] tracking-[-0.04em] [font-stretch:120%] short:hidden md:text-[2.25rem] wide:text-[clamp(2.5rem,0.75rem+3vw,4.25rem)]"
                >
                  {tier.name}
                </p>
                <div className="mt-4 flex items-center gap-4 short:mt-0 wide:mt-6 wide:gap-5">
                  <p className="text-figure shrink-0 text-[3.25rem] leading-[0.85] text-lamp wide:text-[clamp(3.5rem,1rem+3.6vw,5.75rem)]">
                    <span ref={offFigure}>0</span>%
                  </p>
                  <p className="max-w-[21ch] text-[0.9375rem] leading-snug text-fg-muted short:max-w-none short:text-[0.8125rem] wide:text-[1.0625rem]">
                    {step === 0 ? (
                      "off as a Rookie, where everyone starts."
                    ) : (
                      <>
                        off every booking, from{" "}
                        <span ref={xpFigure} className="text-fg tnum">
                          0
                        </span>{" "}
                        XP.
                      </>
                    )}
                    <span className="hidden text-fg short:inline"> {tier.perk}</span>
                  </p>
                </div>
                {/* Two lines are kept for it, so the rail below stays put. */}
                <p key={tier.perk} className="stretch-in mt-4 min-h-[2.75em] max-w-[36ch] text-[0.9375rem] leading-snug text-fg short:hidden wide:mt-6 wide:text-[1.0625rem]">
                  {tier.perk}
                </p>
              </div>

              {/* The tiers in a row; the marker rides the scroll between them. */}
              <div className="tier-rail mt-7 short:mt-5 wide:mt-10">
                <span ref={line} aria-hidden="true" className="tier-line" />
                <span ref={marker} aria-hidden="true" className="tier-track">
                  <span className="tier-marker" />
                </span>
                <ol aria-label="Member tiers" className="relative grid grid-cols-4">
                  {TIERS.map((t, i) => (
                    <li key={t.name} className="flex">
                      <button
                        type="button"
                        onClick={() => go(i)}
                        aria-current={i === step ? "step" : undefined}
                        data-on={i <= step ? "" : undefined}
                        className="tier-stop flex w-full flex-col items-center rounded-xl px-0.5 pb-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        <span aria-hidden="true" className="tier-dot" />
                        <span className="tier-stop-name mt-3 text-[0.8125rem] leading-tight font-medium">{t.name}</span>
                        <span className="sr-only">
                          {t.discount === 0 ? ", no discount, where everyone starts" : `, ${t.discount}% off every booking, from ${t.xp} XP`}. {t.perk}
                        </span>
                        {i === mine ? (
                          <span className="mt-1 text-[0.75rem] leading-tight text-lamp-soft">You&apos;re here</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ol>
              </div>

              <div className={cn("mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 short:mt-5 wide:mt-10", !ready && "invisible")}>
                {user ? (
                  <button
                    type="button"
                    onClick={openPass}
                    className="btn-outline inline-flex h-12 items-center gap-2.5 rounded-full px-7 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <QrCode aria-hidden="true" className="size-4" />
                    Show my pass
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openAuth("register")}
                    className="btn-lamp inline-flex h-12 items-center rounded-full px-7 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas"
                  >
                    Create a free account
                  </button>
                )}
                <p className="max-w-[30ch] text-[0.8125rem] text-fg-subtle short:hidden">
                  {user ? "Your pass, with your check-in code." : "Sign up and this pass carries your name and your check-in code."}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
