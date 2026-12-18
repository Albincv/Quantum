import type { Metadata } from "next";
import { ReferralsClient } from "@/components/player/referrals-client";

export const metadata: Metadata = {
  title: "Referrals",
  description: "Share your invite code and earn room credit.",
};

export default function PlayerReferralsPage() {
  return <ReferralsClient />;
}
