import type { Metadata } from "next";
import { RewardsClient } from "@/components/player/rewards-client";

export const metadata: Metadata = {
  title: "Rewards",
  description: "Spend your points, see your vouchers and your points history.",
};

export default function PlayerRewardsPage() {
  return <RewardsClient />;
}
