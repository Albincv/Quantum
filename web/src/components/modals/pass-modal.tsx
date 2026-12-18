"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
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
import { LoyaltyStats, TierMeter } from "@/components/account/loyalty-summary";
import { fetchQrSvg } from "@/lib/api";
import { tierStatus } from "@/lib/tiers";

export function PassModal() {
  const { passOpen, closePass, user, me, openBooking } = useAuth();
  const [qrSvg, setQrSvg] = useState("");

  useEffect(() => {
    if (!passOpen || !user) return;
    let active = true;
    fetchQrSvg("/api/me/qr")
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg("");
      });
    return () => {
      active = false;
    };
  }, [passOpen, user]);

  if (!user) return null;

  const tiers = me?.tiers;
  const perks = tierStatus(user, tiers).meta?.perks ?? [];

  return (
    <Dialog open={passOpen} onOpenChange={(open) => !open && closePass()}>
      <DialogContent className="sm:max-w-[30rem]">
        <DialogHeader>
          <DialogTitle>Your pass</DialogTitle>
          <DialogDescription>
            Show the code at the desk to check in and collect points.
          </DialogDescription>
        </DialogHeader>

        <MembershipCard user={user} qrSvg={qrSvg} tilt />

        <LoyaltyStats user={user} tiers={tiers} />

        <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-raised/60 p-4">
          <TierMeter user={user} tiers={tiers} />
          {perks.length > 0 && (
            <ul className="flex flex-col gap-2 border-t border-hairline pt-4">
              {perks.map((perk) => (
                <li key={perk} className="flex items-start gap-2.5 text-[0.8125rem] text-fg-muted">
                  <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-screen-soft" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          )}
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
