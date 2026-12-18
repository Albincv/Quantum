import type { Metadata } from "next";
import { OverviewClient } from "@/components/player/overview-client";

export const metadata: Metadata = {
  title: "Overview",
  description: "Your Quantum Galaxy pass, points, tier and next session.",
};

export default function PlayerOverviewPage() {
  return <OverviewClient />;
}
