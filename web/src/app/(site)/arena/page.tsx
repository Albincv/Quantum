import type { Metadata } from "next";
import { ArenaClient } from "@/components/arena/arena-client";

export const metadata: Metadata = {
  title: "Arena",
  description:
    "Monthly PS5 cups at Quantum Galaxy, Changanassery: live bracket, players, hall of fame and rules.",
};

export default function ArenaPage() {
  return <ArenaClient />;
}
