"use client";

import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth-provider";
import { MembershipCard } from "@/components/account/membership-card";
import { LoyaltyStats, TierMeter, TierPerks } from "@/components/account/loyalty-summary";

export function PassModal() {
  const { passOpen, closePass, user, me, openBooking } = useAuth();

  if (!user) return null;

  const tiers = me?.tiers;

  return (
    <Dialog open={passOpen} onOpenChange={(open) => !open && closePass()}>
      <DialogContent className="auto-rows-max sm:max-w-[30rem]">
        <DialogHeader>
          <DialogTitle>Your pass</DialogTitle>
          <DialogDescription>
            Show the code at the desk to check in and collect points.
          </DialogDescription>
        </DialogHeader>

        <MembershipCard user={user} opensOnCode />

        <LoyaltyStats user={user} tiers={tiers} />

        <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-raised/60 p-4">
          <TierMeter user={user} tiers={tiers} />
          <TierPerks me={me} className="border-t border-hairline pt-4" />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            className="sm:flex-1"
            onClick={() => {
              closePass();
              openBooking({ hardwareId: "ps5" });
            }}
          >
            Book the room
          </Button>
          <Button
            nativeButton={false}
            variant="secondary"
            className="sm:flex-1"
            render={<Link href="/player/bookings" onClick={closePass} />}
          >
            My bookings
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
