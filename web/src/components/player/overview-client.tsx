"use client";

import Link from "next/link";
import { Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth-provider";
import { MembershipCard } from "@/components/account/membership-card";
import { LoyaltyStats, TierMeter, TierPerks } from "@/components/account/loyalty-summary";
import type { ApiBooking } from "@/lib/api";
import { inr } from "@/lib/format";
import { BookingRow, sortUpcoming } from "./booking-row";
import { EmptyState, LoadingRows, Panel } from "./player-shell";
import { useMemberResource } from "./use-member-resource";

export function OverviewClient() {
  const { user, me, openBooking, openTicket } = useAuth();
  const bookings = useMemberResource<ApiBooking[]>("/api/me/bookings");

  if (!user) return null;

  const upcoming = sortUpcoming(bookings.data ?? []);
  const next = upcoming[0];
  const promotions = me?.promotions ?? [];

  const glance = [
    { label: "Visits", value: user.total_visits.toLocaleString("en-IN") },
    { label: "Hours played", value: `${user.hours_played}` },
    { label: "Spent", value: inr(user.lifetime_spending) },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
      <div className="flex flex-col gap-4">
        <MembershipCard user={user} />
        <LoyaltyStats user={user} tiers={me?.tiers} />
        <Panel>
          <TierMeter user={user} tiers={me?.tiers} />
          <TierPerks me={me} className="mt-5 border-t border-hairline pt-5" />
        </Panel>
      </div>

      <div className="flex flex-col gap-4">
        <Panel
          title="Next session"
          action={
            upcoming.length > 1 ? (
              <Link
                href="/player/bookings"
                className="inline-flex min-h-9 items-center text-[0.8125rem] text-screen-soft underline-offset-4 transition-colors hover:text-fg hover:underline"
              >
                See all {upcoming.length} upcoming
              </Link>
            ) : null
          }
        >
          {bookings.loading && !bookings.data ? (
            <LoadingRows rows={1} />
          ) : next ? (
            <ul>
              <BookingRow
                booking={next}
                onTicket={() => openTicket(next)}
                onMove={() => openBooking({ rescheduleBooking: next })}
              />
            </ul>
          ) : (
            <div className="flex flex-col items-start gap-4 rounded-xl border border-dashed border-hairline-strong p-5">
              <p className="text-sm text-fg-muted">Nothing booked yet.</p>
              <Button size="sm" onClick={() => openBooking({ hardwareId: "ps5" })}>
                Book the room
              </Button>
            </div>
          )}
        </Panel>

        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline">
          {glance.map((item) => (
            <div key={item.label} className="flex flex-col gap-1 bg-surface p-4 sm:p-5">
              <dt className="text-xs text-fg-subtle">{item.label}</dt>
              <dd className="text-figure text-2xl leading-tight text-fg">{item.value}</dd>
            </div>
          ))}
        </dl>

        <Panel title="From the lounge">
          {promotions.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {promotions.map((p) => (
                <li key={p.id} className="flex gap-3 rounded-xl border border-hairline bg-raised/60 p-4">
                  <Megaphone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-screen-soft" />
                  <div>
                    <p className="text-sm font-medium text-fg">{p.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-fg-muted">{p.message}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>No announcements right now.</EmptyState>
          )}
        </Panel>
      </div>
    </div>
  );
}
