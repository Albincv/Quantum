"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Loader2, QrCode } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/components/auth-provider";
import { UserAvatar } from "@/components/account/user-avatar";
import { BrandMark } from "@/components/wordmark";
import { isActivePath, PLAYER_NAV } from "./player-nav";

/** Member area frame: sign-in gate, member header and section navigation. */
export function PlayerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { ready, user, openAuth, openPass, openBooking } = useAuth();

  if (!ready) {
    return (
      <div className="flex min-h-[80svh] items-center justify-center pt-(--header-h)">
        <Loader2 aria-label="Loading your account" className="size-5 animate-spin text-screen-soft" />
      </div>
    );
  }

  if (!user) {
    return (
      <section className="relative isolate flex min-h-[86svh] items-center pt-(--header-h)">
        <div aria-hidden="true" className="night-glow absolute inset-0 -z-10" />
        <div className="shell">
          <div className="glass mx-auto flex max-w-md flex-col items-center rounded-3xl p-8 text-center sm:p-10">
            <BrandMark className="size-14" />
            <h1 className="text-title mt-6 text-[2rem]">Sign in to your account</h1>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">
              Your bookings, points, rewards and tournaments are all here.
            </p>
            <div className="mt-8 flex w-full flex-col gap-2">
              <Button onClick={() => openAuth("login")}>Sign in</Button>
              <Button variant="ghost" onClick={() => openAuth("register")}>
                Create free account
              </Button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="relative isolate pt-[calc(var(--header-h)+2.5rem)] pb-24 md:pt-[calc(var(--header-h)+3.5rem)]">
      <div
        aria-hidden="true"
        className="night-glow absolute inset-x-0 top-0 -z-10 h-[32rem]"
      />
      <div className="shell">
        <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-4">
            <UserAvatar avatar={user.avatar} alt="" size={64} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[2.25rem] leading-none font-light tracking-[-0.04em] [font-stretch:120%] sm:text-[3rem]">{user.name}</h1>
                <Badge variant="accent">{user.membership_tier}</Badge>
              </div>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.8125rem]">
                <span className="font-medium text-lamp-soft">@{user.username}</span>
                <span className="text-fg-subtle tnum">Member {user.member_id}</span>
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={openPass}>
              <QrCode />
              Show pass
            </Button>
            <Button size="sm" onClick={() => openBooking({ hardwareId: "ps5" })}>
              Book
            </Button>
          </div>
        </header>

        <nav
          aria-label="Account sections"
          className="no-scrollbar sticky top-(--header-h) z-30 -mx-5 mt-10 overflow-x-auto border-b border-hairline bg-canvas/80 px-5 backdrop-blur-xl md:-mx-8 md:px-8"
        >
          <ul className="flex gap-1 py-2.5">
            {PLAYER_NAV.map((item) => {
              const active = isActivePath(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href} className="shrink-0">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      active
                        ? "bg-fg text-canvas"
                        : "text-fg-muted hover:bg-white/[0.05] hover:text-fg",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Each section rises in when you switch to it. */}
        <div key={pathname} className="mt-10 animate-[rise-in_0.7s_var(--ease-out-expo)_both]">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Shared panel and heading for member pages. */
export function Panel({
  title,
  action,
  className,
  children,
}: {
  title?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("panel rounded-[1.75rem] p-5 sm:p-7", className)}>
      {title || action ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          {title ? <h2 className="text-subhead text-lg">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-hairline-strong px-4 py-10 text-center text-sm leading-relaxed text-fg-muted">
      {children}
    </p>
  );
}

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-white/[0.03]" />
      ))}
    </div>
  );
}
