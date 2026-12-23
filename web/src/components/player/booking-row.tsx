"use client";

import { CalendarClock, Ticket } from "lucide-react";
import { Badge, statusVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { savingsLine } from "@/components/booking/savings";
import type { ApiBooking } from "@/lib/api";
import { endTimeFromStart, formatDateLabel, formatTime12, formatTimeRange12, inr } from "@/lib/format";

export const ACTIVE_STATUSES = ["Confirmed", "Checked-in"];

/** Upcoming first (soonest at the top). */
export function sortUpcoming(bookings: ApiBooking[]) {
  return bookings
    .filter((b) => ACTIVE_STATUSES.includes(b.status))
    .sort((a, b) =>
      `${a.booking_date} ${a.start_time}`.localeCompare(`${b.booking_date} ${b.start_time}`),
    );
}

export function BookingRow({
  booking,
  busy,
  onTicket,
  onMove,
  onCancel,
}: {
  booking: ApiBooking;
  busy?: boolean;
  onTicket?: () => void;
  onMove?: () => void;
  onCancel?: () => void;
}) {
  const active = ACTIVE_STATUSES.includes(booking.status);
  const confirmed = booking.status === "Confirmed";

  return (
    <li className="flex flex-col gap-4 rounded-xl border border-hairline bg-raised/60 p-4 transition-colors hover:border-hairline-strong sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex min-w-0 items-start gap-4">
        <div className="hidden w-16 shrink-0 flex-col items-center rounded-lg border border-hairline bg-canvas/50 py-2 sm:flex">
          <span className="text-xs text-fg-subtle">
            {formatDateLabel(booking.booking_date).split(" ")[0].replace(",", "")}
          </span>
          <span className="text-figure text-base text-fg">{formatTime12(booking.start_time)}</span>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-[0.9375rem] font-medium text-fg">
              {booking.hardware_name}, {booking.session_type}
            </p>
            <Badge variant={statusVariant(booking.status)}>{booking.status}</Badge>
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-fg-muted tnum">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock aria-hidden="true" className="size-3.5" />
              {formatDateLabel(booking.booking_date)},{" "}
              {formatTimeRange12(booking.start_time, endTimeFromStart(booking.start_time, booking.duration_hours))}
            </span>
            <span>{inr(booking.final_amount)}</span>
            {booking.discount_applied > 0 || booking.bonus_hours ? (
              <span className="text-lamp-soft">{savingsLine(booking)}</span>
            ) : null}
            <span className="text-xs tracking-[0.06em] text-fg-subtle tnum">{booking.booking_reference}</span>
          </p>
        </div>
      </div>

      {(active && onTicket) || (confirmed && (onMove || onCancel)) ? (
        <div className="flex shrink-0 flex-wrap gap-1.5">
          {active && onTicket && (
            <Button variant="secondary" size="sm" onClick={onTicket}>
              <Ticket />
              Ticket
            </Button>
          )}
          {confirmed && onMove && (
            <Button variant="ghost" size="sm" onClick={onMove}>
              Move
            </Button>
          )}
          {confirmed && onCancel && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel} className="text-danger hover:bg-danger/10 hover:text-danger">
              Cancel
            </Button>
          )}
        </div>
      ) : null}
    </li>
  );
}
