import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = {
  title: "Page not found",
};

/** An hour the 12-hour clock doesn't have, and the way back. */
export default function NotFound() {
  return (
    <main id="main" className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-canvas text-fg">
      <div aria-hidden="true" className="not-found-sky pointer-events-none absolute inset-0 -z-10" />
      <div className="wrap flex h-(--header-h) shrink-0 items-center">
        <Wordmark />
      </div>

      <div className="wrap flex flex-1 flex-col justify-center gap-10 py-16">
        <p aria-hidden="true" className="stretch-in clock-face">
          13<span className="clock-colon">:</span>00<span className="clock-suffix">pm</span>
        </p>
        <div className="rise-in flex max-w-[34rem] flex-col gap-4">
          <h1 className="text-title">This hour doesn&apos;t exist.</h1>
          <p className="text-lead">
            The room is open from 4&nbsp;pm to midnight, and the page you followed isn&apos;t here. It may have moved, or
            the link may be mistyped.
          </p>
        </div>
        <div className="rise-in flex flex-wrap gap-3" style={{ "--i": 2 } as CSSProperties}>
          <Link
            href="/"
            className="btn-lamp inline-flex h-12 items-center rounded-full px-6 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            Back to the home page
          </Link>
          <Link
            href="/#book"
            className="btn-outline inline-flex h-12 items-center rounded-full px-6 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Plan a night
          </Link>
        </div>
      </div>
    </main>
  );
}
