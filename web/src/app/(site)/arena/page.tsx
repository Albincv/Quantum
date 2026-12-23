import type { Metadata } from "next";
import { ArenaClient } from "@/components/arena/arena-client";

export const metadata: Metadata = {
  title: "Arena",
  description:
    "PS5 cups at Quantum Galaxy, Changanassery, 1v1 and 2v2: live bracket, players, hall of fame and rules.",
};

export default function ArenaPage() {
  return <ArenaClient />;
}
