"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronRight, LogOut, Pencil, QrCode } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/components/auth-provider";
import { MembershipCard } from "@/components/account/membership-card";
import { LoyaltyStats, TierMeter } from "@/components/account/loyalty-summary";
import { ProfileForm } from "@/components/account/profile-form";
import { UserAvatar } from "@/components/account/user-avatar";
import { isActivePath, PLAYER_NAV } from "@/components/player/player-nav";

/** Account slide-over: profile, pass, points and the member pages. */
export function ProfileDrawer() {
  const { user, me, drawerOpen, closeDrawer, openPass, openBooking, logout } = useAuth();
  const pathname = usePathname();
  const [editing, setEditing] = useState(false);

  if (!user) return null;

  const nav = PLAYER_NAV;

  return (
    <Sheet
      open={drawerOpen}
      onOpenChange={(open) => {
        if (!open) {
          closeDrawer();
          setEditing(false);
        }
      }}
    >
      <SheetContent side="right" className="no-print">
        <header className="flex items-center gap-3.5 border-b border-hairline px-6 pt-6 pb-5 pr-14">
          <UserAvatar avatar={user.avatar} alt="" size={48} />
          <div className="min-w-0">
            <SheetTitle className="truncate text-lg">{user.name}</SheetTitle>
            <SheetDescription className="truncate text-[0.8125rem] font-medium text-lamp-soft">
              @{user.username}
            </SheetDescription>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-6">
          <section aria-label="Membership pass" className="flex flex-col gap-3">
            <MembershipCard user={user} control={false} />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="sm" onClick={openPass}>
                <QrCode />
                Show pass
              </Button>
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={editing}
                onClick={() => setEditing((value) => !value)}
              >
                <Pencil />
                {editing ? "Close editor" : "Edit profile"}
              </Button>
            </div>
          </section>

          {editing && (
            <section
              aria-label="Edit profile"
              className="mt-4 rounded-2xl border border-hairline bg-raised/70 p-4"
            >
              <ProfileForm
                compact
                onSaved={() => setEditing(false)}
                onCancel={() => setEditing(false)}
              />
            </section>
          )}

          <section aria-label="Loyalty" className="mt-8 flex flex-col gap-4">
            <h3 className="text-sm font-medium text-fg-subtle">Points and tier</h3>
            <LoyaltyStats user={user} tiers={me?.tiers} />
            <TierMeter user={user} tiers={me?.tiers} />
          </section>

          <nav aria-label="Your account" className="mt-8">
            <h3 className="mb-2 text-sm font-medium text-fg-subtle">Your account</h3>
            <ul className="-mx-2 flex flex-col">
              {nav.map((item) => {
                const Icon = item.icon;
                const active = isActivePath(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={closeDrawer}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex min-h-12 items-center gap-3 rounded-xl px-2 py-2 text-[0.9375rem] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus",
                        active
                          ? "bg-white/[0.07] text-fg"
                          : "text-fg-muted hover:bg-white/[0.04] hover:text-fg",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-9 place-items-center rounded-lg border transition-colors",
                          active
                            ? "border-fg/30 bg-fg/[0.08] text-fg"
                            : "border-hairline text-fg-subtle group-hover:border-fg/25 group-hover:text-fg",
                        )}
                      >
                        <Icon className="size-4" />
                      </span>
                      <span className="flex-1">{item.label}</span>
                      <ChevronRight className="size-4 text-fg-subtle transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>

        <footer className="flex gap-2 border-t border-hairline px-6 py-5">
          <Button
            className="flex-1"
            onClick={() => openBooking({ hardwareId: "ps5" })}
          >
            Book the room
          </Button>
          <Button variant="ghost" onClick={() => void logout()}>
            <LogOut />
            Sign out
          </Button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
