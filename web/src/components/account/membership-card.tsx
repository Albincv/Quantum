"use client";

import { useRef, type ComponentPropsWithoutRef, type CSSProperties, type ReactNode, type Ref } from "react";
import { QrCode } from "lucide-react";
import { cn } from "cn";
import { BrandMark } from "@/components/wordmark";
import { FINE_POINTER, MOTION_OK, gsap, useGSAP } from "@/lib/gsap";
import type { ApiUser } from "@/lib/api";

export type PassFaceData = {
  name: string;
  handle?: string;
  tier: string;
  memberId?: string;
  /** undefined: no code block. "": a placeholder while it loads (or for a guest). */
  qrSvg?: string;
};

/**
 * The member pass's face: a night-blue card with a field of points like the
 * sky after midnight, the member's check-in code on a white tile. `children`
 * go over its background and under its words (the home page's skins). With
 * `vars` off, the sheen's position comes from a parent's --sx and --sy.
 * Other attributes (inert, aria-hidden) go on its outer element.
 *
 * Its words are sized in em from --pass-em (default 1rem) and its corners
 * from --pass-radius, so a parent can scale the whole card with its width
 * (the home page's stage); unset, it is the same card everywhere.
 */
export function PassFace({
  face,
  guest = false,
  vars = true,
  className,
  children,
  ref,
  ...rest
}: {
  face: PassFaceData;
  guest?: boolean;
  vars?: boolean;
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
} & Omit<ComponentPropsWithoutRef<"div">, "style" | "className" | "children">) {
  return (
    <div
      {...rest}
      ref={ref}
      style={vars ? ({ "--sx": "30", "--sy": "0" } as CSSProperties) : undefined}
      className={cn(
        "relative isolate aspect-[1.586/1] w-full overflow-hidden rounded-[var(--pass-radius,1.5rem)] [font-size:var(--pass-em,1rem)] text-[#edf0f5] will-change-transform",
        "bg-[linear-gradient(150deg,#141c33_0%,#0b1020_48%,#06080f_100%)]",
        "shadow-[0_50px_90px_-40px_rgb(0_0_0/0.9),inset_0_0_0_1px_rgb(255_255_255/0.1),inset_0_1px_0_rgb(255_255_255/0.16)]",
        className,
      )}
    >
      {/* After midnight: a field of points, densest toward the top right. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-70 [background-image:radial-gradient(rgb(255_255_255/0.5)_0.6px,transparent_1.1px)] [background-size:11px_11px] [mask-image:radial-gradient(90%_90%_at_95%_0%,#000,transparent_75%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-1/3 -left-1/4 -z-10 size-[80%] rounded-full bg-[radial-gradient(closest-side,rgb(var(--lamp-rgb)/0.32),transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/3 -right-1/4 -z-10 size-[80%] rounded-full bg-[radial-gradient(closest-side,rgb(var(--screen-rgb)/0.3),transparent)]"
      />
      {children}
      <span aria-hidden="true" className="pass-sheen" />

      <div className="flex h-full flex-col justify-between p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <span className="flex items-center gap-2 text-[0.8125em] font-semibold tracking-[-0.01em] [font-stretch:110%]">
            <BrandMark className="size-7" />
            Quantum Galaxy
          </span>
          <span className="rounded-full bg-white/[0.08] px-2.5 py-1 text-[0.6875em] font-medium text-[#ffd39e] ring-1 ring-white/15">
            {face.tier}
          </span>
        </div>

        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p
              className={cn(
                "truncate text-[1.5em] leading-none font-light tracking-[-0.04em] [font-stretch:120%] sm:text-[1.875em]",
                guest && "text-white/55",
              )}
            >
              {face.name}
            </p>
            {face.handle ? <p className="mt-2 truncate text-[0.8125em] font-medium text-[#b8ceff]">@{face.handle}</p> : null}
            {face.memberId ? <p className="mt-3 text-[0.75em] tracking-[0.08em] text-white/60 tnum">{face.memberId}</p> : null}
          </div>

          {face.qrSvg !== undefined ? (
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1.5 sm:size-24">
              {face.qrSvg ? (
                <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: face.qrSvg }} />
              ) : (
                <QrCode aria-hidden="true" className="size-8 text-black/30" />
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * The member pass. With `tilt`, it leans toward the pointer and a sheen of
 * lamp and screen light follows (fine pointers, motion allowed).
 */
function Pass({ face, tilt, guest = false, className }: { face: PassFaceData; tilt: boolean; guest?: boolean; className?: string }) {
  const card = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const el = card.current;
      if (!tilt || !el) return;
      const mm = gsap.matchMedia();
      mm.add(`${MOTION_OK} and ${FINE_POINTER}`, () => {
        gsap.set(el, { transformPerspective: 1000 });
        const ease = { duration: 0.8, ease: "power3.out" };
        const rotX = gsap.quickTo(el, "rotationX", ease);
        const rotY = gsap.quickTo(el, "rotationY", ease);
        const sx = gsap.quickTo(el, "--sx", ease);
        const sy = gsap.quickTo(el, "--sy", ease);
        const move = (event: PointerEvent) => {
          const box = el.getBoundingClientRect();
          const px = (event.clientX - box.left) / box.width;
          const py = (event.clientY - box.top) / box.height;
          rotY((px - 0.5) * 16);
          rotX((py - 0.5) * -12);
          sx(px * 100);
          sy(py * 100);
        };
        const leave = () => {
          rotX(0);
          rotY(0);
          sx(30);
          sy(0);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerleave", leave);
        return () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerleave", leave);
        };
      });
      return () => mm.revert();
    },
    { scope: card, dependencies: [tilt] },
  );

  return <PassFace ref={card} face={face} guest={guest} className={className} />;
}

/** A member's pass. Pass `qrSvg` (string) to show the QR block; "" shows a placeholder while it loads. */
export function MembershipCard({
  user,
  qrSvg,
  tilt = false,
  className,
}: {
  user: ApiUser;
  qrSvg?: string;
  tilt?: boolean;
  className?: string;
}) {
  return (
    <Pass
      tilt={tilt}
      className={className}
      face={{ name: user.name, handle: user.username, tier: user.membership_tier, memberId: user.member_id, qrSvg }}
    />
  );
}

/** The pass as a guest sees it: their name and code arrive with an account. */
export function GuestCard({ tilt = false, className }: { tilt?: boolean; className?: string }) {
  return <Pass guest tilt={tilt} className={className} face={{ name: "Your name here", tier: "Rookie", qrSvg: "" }} />;
}
