"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, MapPin, Printer, QrCode } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BookingSavings } from "@/components/booking/savings";
import { Badge, statusVariant } from "@/components/ui/badge";
import { useAuth } from "@/components/auth-provider";
import { BrandMark } from "@/components/wordmark";
import { fetchQrSvg } from "@/lib/api";
import { LOUNGE } from "@/lib/data";
import {
  buildBookingIcs,
  endTimeFromStart,
  formatDateLabel,
  formatDurationLabel,
  formatTimeRange12,
  inr,
} from "@/lib/format";

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className="text-sm font-medium whitespace-nowrap text-fg tnum">{value}</dd>
    </div>
  );
}

export function TicketModal() {
  const { ticketBooking, closeTicket } = useAuth();
  const [qrSvg, setQrSvg] = useState("");

  useEffect(() => {
    if (!ticketBooking) return;
    let active = true;
    fetchQrSvg(`/api/me/bookings/${ticketBooking.id}/qr`)
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg("");
      });
    return () => {
      active = false;
    };
  }, [ticketBooking]);

  const icsHref = useMemo(() => {
    if (!ticketBooking) return "#";
    const blob = new Blob([buildBookingIcs(ticketBooking)], {
      type: "text/calendar;charset=utf-8",
    });
    return URL.createObjectURL(blob);
  }, [ticketBooking]);

  useEffect(() => {
    return () => {
      if (icsHref.startsWith("blob:")) URL.revokeObjectURL(icsHref);
    };
  }, [icsHref]);

  if (!ticketBooking) return null;

  const endTime = endTimeFromStart(
    ticketBooking.start_time,
    ticketBooking.duration_hours,
  );

  return (
    <Dialog open={Boolean(ticketBooking)} onOpenChange={(o) => !o && closeTicket()}>
      <DialogContent className="sm:max-w-[30rem]">
        <DialogHeader>
          <DialogTitle>You&apos;re booked</DialogTitle>
          <DialogDescription>
            The room is held for your group. Pay at the desk when you arrive.
          </DialogDescription>
        </DialogHeader>

        <article
          data-print-area
          className="overflow-hidden rounded-2xl border border-hairline-strong bg-[linear-gradient(160deg,#18223f_0%,#0b1020_55%,#05070d_100%)] shadow-[0_30px_60px_-30px_rgb(var(--screen-rgb)/0.45)]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-4">
            <span className="flex items-center gap-2 text-xs font-semibold tracking-tight text-fg">
              <BrandMark className="size-6" />
              Quantum Galaxy
            </span>
            <Badge variant={statusVariant(ticketBooking.status)}>{ticketBooking.status}</Badge>
          </div>

          <div className="grid grid-cols-[1fr_auto] items-center gap-5 px-5 py-5">
            <div className="min-w-0">
              <p className="text-xs text-fg-subtle">Reference</p>
              <p className="mt-1 text-lg font-medium tracking-[0.08em] text-fg tnum">
                {ticketBooking.booking_reference}
              </p>
              <p className="mt-3 truncate text-sm text-fg">{ticketBooking.customer_name}</p>
              <p className="truncate text-xs text-fg-muted">
                {ticketBooking.hardware_name}, {ticketBooking.session_type}
              </p>
            </div>
            <div className="grid size-24 place-items-center overflow-hidden rounded-xl bg-white p-1.5 sm:size-28">
              {qrSvg ? (
                <div
                  className="size-full [&>svg]:size-full"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              ) : (
                <QrCode aria-hidden="true" className="size-8 text-black/30" />
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 border-t border-dashed border-hairline-strong px-5 py-4 sm:grid-cols-[repeat(4,auto)] sm:justify-between">
            <Detail label="Date" value={formatDateLabel(ticketBooking.booking_date)} />
            <Detail label="Time" value={formatTimeRange12(ticketBooking.start_time, endTime)} />
            <Detail
              label="Length"
              value={formatDurationLabel(Math.round(ticketBooking.duration_hours * 60))}
            />
            <Detail label="Pay at desk" value={inr(ticketBooking.final_amount)} />
          </dl>
          <BookingSavings booking={ticketBooking} className="border-t border-dashed border-hairline-strong px-5 py-4" />
        </article>

        <p className="text-[0.8125rem] leading-relaxed text-fg-muted">
          Show this code at the desk to check in. You&apos;ll earn{" "}
          <span className="text-fg">+{ticketBooking.points_earned} XP</span> after the session.
        </p>

        <div className="no-print flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer />
              Print
            </Button>
            <Button
              nativeButton={false}
              variant="secondary"
              size="sm"
              render={
                <a
                  href={icsHref}
                  download={`quantum-galaxy-${ticketBooking.booking_reference}.ics`}
                />
              }
            >
              <CalendarPlus />
              Calendar
            </Button>
            <Button
              nativeButton={false}
              variant="secondary"
              size="sm"
              render={<a href={LOUNGE.address.maps} target="_blank" rel="noreferrer" />}
            >
              <MapPin />
              Directions
            </Button>
          </div>
          <Button
            nativeButton={false}
            render={<Link href="/player/bookings" onClick={closeTicket} />}
          >
            View my bookings
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
