"use client";

import { useState } from "react";
import { Bell, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, statusVariant } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, ApiError, type ApiBooking, type ApiWaitlistEntry } from "@/lib/api";
import { formatDateLabel, formatDurationLabel, formatStampLabel12, formatTime12 } from "@/lib/format";
import { ACTIVE_STATUSES, BookingRow, sortUpcoming } from "./booking-row";
import { EmptyState, LoadingRows, Panel } from "./player-shell";
import { useMemberResource } from "./use-member-resource";

function WaitlistRow({
  entry,
  busy,
  onLeave,
  onBook,
}: {
  entry: ApiWaitlistEntry;
  busy: boolean;
  onLeave: () => void;
  onBook: () => void;
}) {
  const open = ["Waiting", "Offered"].includes(entry.status);
  const offered = entry.status === "Offered";
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-hairline bg-raised/60 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[0.9375rem] font-medium text-fg tnum">
            {formatDateLabel(entry.booking_date)}, {entry.start_time ? formatTime12(entry.start_time) : "any time"}
          </p>
          <Badge variant={offered ? "success" : statusVariant(entry.status)}>
            {offered ? "Room free" : entry.status}
          </Badge>
        </div>
        <p className="mt-1 text-[0.8125rem] text-fg-muted">
          {entry.hardware_id === "vr" ? "VR" : "PS5"} for {formatDurationLabel(entry.duration_minutes)}
          {offered && entry.expires_at ? `. Book before ${formatStampLabel12(entry.expires_at)}` : ""}
        </p>
      </div>
      {open && (
        <div className="flex shrink-0 gap-1.5">
          {offered && (
            <Button size="sm" onClick={onBook}>
              Book now
            </Button>
          )}
          <Button variant="ghost" size="sm" disabled={busy} onClick={onLeave}>
            Leave
          </Button>
        </div>
      )}
    </li>
  );
}

export function BookingsClient() {
  const { me, refreshMe, openBooking, openTicket, notify } = useAuth();
  const bookings = useMemberResource<ApiBooking[]>("/api/me/bookings");
  const [busyId, setBusyId] = useState("");
  const [confirming, setConfirming] = useState<ApiBooking | null>(null);

  async function handleCancelBooking(id: string) {
    setBusyId(id);
    try {
      await apiFetch(`/api/bookings/${id}/cancel`, { method: "POST" });
      await refreshMe();
      bookings.reload();
      notify("Booking cancelled.");
      setConfirming(null);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Could not cancel the booking.", "error");
    } finally {
      setBusyId("");
    }
  }

  async function handleCancelWaitlist(id: string) {
    setBusyId(id);
    try {
      await apiFetch(`/api/waitlist/${id}/cancel`, { method: "POST" });
      await refreshMe();
      notify("Removed from the waitlist.");
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Could not leave the waitlist.", "error");
    } finally {
      setBusyId("");
    }
  }

  const all = bookings.data ?? [];
  const upcoming = sortUpcoming(all);
  const past = all.filter((b) => !ACTIVE_STATUSES.includes(b.status));
  const waitlist = me?.waitlist ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Upcoming"
        action={
          <Button size="sm" onClick={() => openBooking({ hardwareId: "ps5" })}>
            Book again
          </Button>
        }
      >
        {bookings.loading && !bookings.data ? (
          <LoadingRows rows={2} />
        ) : bookings.error && !bookings.data ? (
          <EmptyState>{bookings.error}</EmptyState>
        ) : upcoming.length === 0 ? (
          <EmptyState>No upcoming sessions. Book one and it shows up here.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-2">
            {upcoming.map((b) => (
              <BookingRow
                key={b.id}
                booking={b}
                busy={busyId === b.id}
                onTicket={() => openTicket(b)}
                onMove={() => openBooking({ rescheduleBooking: b })}
                onCancel={() => setConfirming(b)}
              />
            ))}
          </ul>
        )}
      </Panel>

      {waitlist.length > 0 && (
        <Panel title="Waitlist">
          <p className="-mt-2 mb-4 flex items-center gap-2 text-xs text-fg-muted">
            <Bell aria-hidden="true" className="size-3.5 text-screen-soft" />
            We message you when the room frees up. Offers are held for 2 hours.
          </p>
          <ul className="flex flex-col gap-2">
            {waitlist.map((w) => (
              <WaitlistRow
                key={w.id}
                entry={w}
                busy={busyId === w.id}
                onLeave={() => void handleCancelWaitlist(w.id)}
                onBook={() =>
                  openBooking({
                    // VR is now added to a PS5 booking, so an older VR-only
                    // entry comes back as a PS5 hour with one VR turn.
                    ...(w.hardware_id === "vr"
                      ? { vrTurns: 1, durationMinutes: 60 }
                      : { durationMinutes: w.duration_minutes }),
                    date: w.booking_date,
                    startTime: w.start_time || undefined,
                  })
                }
              />
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="History">
        {bookings.loading && !bookings.data ? (
          <LoadingRows rows={2} />
        ) : past.length === 0 ? (
          <EmptyState>Finished and cancelled sessions appear here.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-2">
            {past.map((b) => (
              <BookingRow key={b.id} booking={b} />
            ))}
          </ul>
        )}
      </Panel>

      <Dialog open={Boolean(confirming)} onOpenChange={(open) => !open && setConfirming(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Cancel this booking?</DialogTitle>
            <DialogDescription>
              {confirming
                ? `${confirming.hardware_name} on ${formatDateLabel(confirming.booking_date)} at ${formatTime12(confirming.start_time)}. The slot goes back on sale straight away.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              disabled={!confirming || busyId === confirming.id}
              onClick={() => confirming && void handleCancelBooking(confirming.id)}
            >
              {confirming && busyId === confirming.id ? <Loader2 className="animate-spin" /> : "Cancel booking"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
