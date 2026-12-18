"use client";

import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/wordmark";
import { useAuth } from "@/components/auth-provider";
import { BookingStudio } from "@/components/booking/booking-studio";

/**
 * Booking takes the whole screen: one question at a time on the left, the
 * evening as it adds up on the right. Opened from anywhere with openBooking().
 */
export function BookingModal() {
  const { bookingOpen, bookingPreset, closeBooking } = useAuth();
  const [keyVersion, setKeyVersion] = useState(0);
  const [prev, setPrev] = useState({ open: bookingOpen, preset: bookingPreset });

  // Start a fresh booking every time the overlay opens or gets a new preset.
  if (prev.open !== bookingOpen || prev.preset !== bookingPreset) {
    setPrev({ open: bookingOpen, preset: bookingPreset });
    if (bookingOpen) setKeyVersion((v) => v + 1);
  }

  const reschedule = bookingPreset?.rescheduleBooking;
  const title = reschedule
    ? `Move ${reschedule.booking_reference}`
    : bookingPreset?.gameTitle
      ? `Book the room for ${bookingPreset.gameTitle}`
      : "Book the room";

  return (
    <Dialog.Root open={bookingOpen} onOpenChange={(open) => !open && closeBooking()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-canvas transition-opacity duration-500 ease-out-expo data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          className={
            "fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-canvas text-fg outline-none " +
            "transition-[opacity,translate] duration-500 ease-out-expo " +
            "data-ending-style:opacity-0 data-starting-style:translate-y-3 data-starting-style:opacity-0"
          }
        >
          {/* The night the evening ends in: the screen's blue from one side, the lamp from the other. */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-[radial-gradient(55%_60%_at_15%_0%,rgb(var(--screen-rgb)/0.13),transparent_70%),radial-gradient(45%_50%_at_100%_100%,rgb(var(--lamp-rgb)/0.07),transparent_70%)]"
          />

          <header className="sticky top-0 z-20 border-b border-hairline bg-canvas/85 backdrop-blur-xl">
            <div className="shell flex h-(--header-h) items-center gap-4">
              <BrandMark className="size-8" />
              <span aria-hidden="true" className="h-5 w-px bg-hairline-strong" />
              <Dialog.Title className="min-w-0 truncate font-sans text-[0.9375rem] font-medium tracking-normal text-fg">
                {title}
              </Dialog.Title>
              <Dialog.Description className="sr-only">
                {reschedule
                  ? "Pick a new date and time. Everything else stays the same."
                  : "Choose your group, any VR turns and a time. One group at a time, paid at the desk when you arrive."}
              </Dialog.Description>
              <Dialog.Close render={<Button variant="ghost" size="sm" className="ml-auto -mr-2" />}>
                Close
                <X />
              </Dialog.Close>
            </div>
          </header>

          <div className="relative">
            <BookingStudio
              key={keyVersion}
              preset={bookingPreset || undefined}
              onDone={closeBooking}
            />
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
