"use client";

import type { CSSProperties, RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import { cn } from "cn";
import { MembershipCard } from "@/components/account/membership-card";
import { SmoothLink } from "@/components/smooth-scroll";
import { Wordmark } from "@/components/wordmark";
import type { ApiUser } from "@/lib/api";
import { LOUNGE } from "@/lib/data";

type NavItem = { href: string; label: string };

/**
 * The phone menu: night comes down over the page. The places are set large
 * and wide, one under the other; booking and the account sit at the bottom,
 * within reach of a thumb. A member sees their pass first, which turns over to
 * their check-in code, and the places in two columns under it.
 */
export function MobileMenu({
  open,
  onOpenChange,
  nav,
  user,
  onAccount,
  onBook,
  returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nav: readonly NavItem[];
  /** The member, once signed in. */
  user: ApiUser | null;
  onAccount: () => void;
  onBook: () => void;
  /** Where focus goes when the menu closes: the button that opened it. */
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const close = () => onOpenChange(false);
  const step = (i: number) => ({ "--i": i }) as CSSProperties;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Popup
          finalFocus={returnFocus}
          className="menu-sheet fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-canvas text-fg outline-none"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_40%_at_100%_0%,rgb(var(--screen-rgb)/0.16),transparent_70%),radial-gradient(80%_35%_at_0%_100%,rgb(var(--lamp-rgb)/0.14),transparent_70%)]"
          />
          <Dialog.Title className="sr-only">Menu</Dialog.Title>

          {/* On the same line as the header, so the close button lands where the menu button was. */}
          <div className="wrap relative flex h-(--header-h) shrink-0 items-center justify-between">
            <Wordmark />
            <Dialog.Close
              aria-label="Close menu"
              className="grid size-11 place-items-center rounded-full text-fg outline-none ring-1 ring-hairline-strong focus-visible:ring-2 focus-visible:ring-focus"
            >
              <XIcon aria-hidden="true" className="size-[1.125rem]" />
            </Dialog.Close>
          </div>

          {user ? (
            <section aria-label="Membership pass" className="wrap menu-item relative mt-auto pt-4" style={step(0)}>
              <MembershipCard user={user} control={false} size="w-full max-w-[24rem]" />
              <p className="mt-3 text-center text-[0.8125rem] text-fg-subtle">Tap your pass for your check-in code.</p>
            </section>
          ) : null}

          <nav aria-label="Mobile" className={cn("wrap relative", user ? "my-auto py-5" : "mt-auto pt-10")}>
            <ul className={user ? "grid grid-flow-col grid-cols-2 grid-rows-3" : "flex flex-col"}>
              {nav.map((item, i) => (
                <li key={item.href} className="menu-item" style={step(i)}>
                  <SmoothLink
                    href={item.href}
                    onClick={close}
                    className={cn(
                      "flex items-center leading-none font-light tracking-[-0.045em] text-fg outline-none transition-colors [font-stretch:125%] hover:text-lamp-soft focus-visible:text-lamp-soft",
                      user ? "min-h-12 text-[1.75rem]" : "min-h-14 text-[2.625rem]",
                    )}
                  >
                    {item.label}
                  </SmoothLink>
                </li>
              ))}
            </ul>
          </nav>

          <div
            className={cn(
              "wrap menu-item relative grid shrink-0 gap-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]",
              user ? "grid-cols-[1.4fr_1fr] pt-0" : "pt-10",
            )}
            style={step(nav.length)}
          >
            <button
              type="button"
              onClick={() => {
                close();
                onBook();
              }}
              className="btn-lamp inline-flex h-14 items-center justify-center rounded-full px-6 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              Book the room
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                onAccount();
              }}
              className={cn(
                "btn-outline inline-flex items-center justify-center rounded-full px-4 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus",
                user ? "h-14" : "h-12",
              )}
            >
              {user ? "Your account" : "Sign in or create an account"}
            </button>
            <p
              className={cn(
                "flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[0.8125rem] text-fg-subtle",
                user ? "col-span-2 mt-1" : "mt-4",
              )}
            >
              <span className="tnum">Open {LOUNGE.hours[0].value}</span>
              <a href={LOUNGE.phoneHref} className="text-fg-muted tnum underline-offset-4 hover:underline">
                {LOUNGE.phone}
              </a>
            </p>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
