"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu } from "lucide-react";
import { cn } from "cn";
import { Wordmark } from "@/components/wordmark";
import { useAuth } from "@/components/auth-provider";
import { UserAvatar } from "@/components/account/user-avatar";
import { SmoothLink } from "@/components/smooth-scroll";
import { MobileMenu } from "@/components/mobile-menu";

const NAV = [
  { href: "/#room", label: "Room" },
  { href: "/#games", label: "Games" },
  { href: "/#pricing", label: "Prices" },
  { href: "/#membership", label: "Members" },
  { href: "/arena", label: "Arena", tour: "arena" },
  { href: "/#visit", label: "Visit" },
] as const;

/**
 * The top bar: the name, the places on the page, your account and Book. It
 * has no bar of its own; a veil of the sky behind it keeps it legible, and
 * on the home page it takes the light of the section under it (follow-tone).
 */
export function SiteHeader() {
  const pathname = usePathname();
  const { ready, user, openAuth, openDrawer, openBooking } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [down, setDown] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      // Out of the way while you read down; back as soon as you scroll up.
      if (Math.abs(y - last) > 6) {
        setDown(y > last && y > 200);
        last = y;
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const home = pathname === "/";
  // Only the home page tucks it away: the player pages pin their tabs under it.
  const tucked = home && down && !menuOpen;

  return (
    <header
      className={cn(
        "follow-tone no-print pointer-events-none fixed inset-x-0 top-0 z-50 transition-transform duration-700 ease-out-expo",
        tucked && "-translate-y-full has-[:focus-visible]:translate-y-0",
      )}
    >
      {/* The veil: the page's own colour, fading down, once the page has moved. */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 top-0 h-[150%] bg-[linear-gradient(to_bottom,var(--color-canvas)_40%,transparent)] backdrop-blur-md [mask-image:linear-gradient(to_bottom,#000_55%,transparent)] transition-opacity duration-500",
          scrolled || !home ? "opacity-95" : "opacity-0",
        )}
      />

      <div className="wrap pointer-events-auto relative flex h-(--header-h) items-center gap-4">
        {/* Signed in, a phone has no room for the name beside three buttons. */}
        <Wordmark preload className={user ? "max-[409px]:[&>span]:hidden" : undefined} />

        <nav aria-label="Primary" className="ml-auto hidden items-center gap-1 lg:flex">
          {NAV.map((item) => {
            const active = !item.href.includes("#") && pathname.startsWith(item.href);
            return (
              <SmoothLink
                key={item.href}
                href={item.href}
                data-tour={"tour" in item ? item.tour : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative rounded-full px-3.5 py-2 text-[0.875rem] font-medium outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-focus",
                  active ? "text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {item.label}
                {active ? <span aria-hidden="true" className="absolute inset-x-3.5 -bottom-0.5 h-px bg-fg" /> : null}
              </SmoothLink>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-6">
          {user ? (
            <button
              type="button"
              onClick={openDrawer}
              data-tour="profile"
              aria-label={`Open account for @${user.username}`}
              className="flex h-11 items-center gap-2 rounded-full pr-1 pl-1 outline-none ring-1 ring-hairline-strong transition-colors hover:ring-fg focus-visible:ring-2 focus-visible:ring-focus sm:pr-3.5"
            >
              <UserAvatar avatar={user.avatar} alt="" size={32} />
              <span className="hidden max-w-[9rem] truncate text-[0.8125rem] font-medium text-fg sm:block">@{user.username}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuth("login")}
              className={cn(
                "hidden h-11 items-center rounded-full px-4 text-[0.875rem] font-medium text-fg outline-none transition-colors hover:bg-fg/[0.07] focus-visible:ring-2 focus-visible:ring-focus sm:inline-flex",
                !ready && "invisible",
              )}
            >
              Sign in
            </button>
          )}

          <button
            type="button"
            data-tour="book"
            onClick={() => openBooking()}
            className="btn-lamp inline-flex h-11 items-center rounded-full px-5 text-[0.875rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            Book
          </button>

          <button
            type="button"
            ref={menuButton}
            aria-label="Open menu"
            data-tour="menu"
            onClick={() => setMenuOpen(true)}
            className="grid size-11 place-items-center rounded-full text-fg outline-none ring-1 ring-hairline-strong transition-colors hover:ring-fg focus-visible:ring-2 focus-visible:ring-focus lg:hidden"
          >
            <Menu aria-hidden="true" className="size-[1.125rem]" />
          </button>
        </div>
      </div>

      <MobileMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        nav={NAV}
        signedIn={Boolean(user)}
        onAccount={() => (user ? openDrawer() : openAuth("login"))}
        onBook={() => openBooking()}
        returnFocus={menuButton}
      />
    </header>
  );
}
